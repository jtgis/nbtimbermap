/* ==========================================================================
   analysis.js - Area, volume and stand summaries for one parcel or polygon
   ========================================================================== */

const TimberAnalysis = (function () {
    'use strict';

    const C = TimberConfig;

    // ---- Queries ----

    // Features of a layer that touch a GeoJSON geometry, as [{ attr, geom }]
    function queryFeatures(url, geometry) {
        return new Promise((resolve, reject) => {
            L.esri.query({ url })
                .intersects(geometry)
                .fields(['*'])
                .returnGeometry(true)
                .limit(2000)
                .run((err, fc) => {
                    if (err) return reject(err);
                    resolve(((fc && fc.features) || [])
                        .filter(f => f.geometry)
                        .map(f => ({ attr: f.properties || {}, geom: f.geometry })));
                });
        });
    }

    // ---- Geometry helpers (turf 6.5) ----

    function toFeature(g) {
        if (!g) return null;
        return g.type === 'Feature' ? g : turf.feature(g);
    }

    function areaHa(g) {
        return g ? turf.area(g) / 10000 : 0;
    }

    function safeIntersect(a, b) {
        try { return turf.intersect(toFeature(a), toFeature(b)); } catch (e) { return null; }
    }

    function safeDifference(a, b) {
        try { return turf.difference(toFeature(a), toFeature(b)); } catch (e) { return toFeature(a); }
    }

    function safeUnion(a, b) {
        if (!a) return toFeature(b);
        if (!b) return toFeature(a);
        try { return turf.union(toFeature(a), toFeature(b)) || toFeature(a); } catch (e) { return toFeature(a); }
    }

    /**
     * Clip features to the area of interest. Each piece is cut away from the
     * pieces before it, so overlapping polygons (for example stands repeated
     * along the edge of two inventory regions) are never counted twice.
     */
    function clipNoOverlap(aoi, features) {
        const pieces = [];
        let covered = null;
        features.forEach(f => {
            let piece = safeIntersect(aoi, f.geom);
            if (!piece) return;
            if (covered) piece = safeDifference(piece, covered);
            if (!piece) return;
            const ha = areaHa(piece);
            if (ha <= 0) return;
            pieces.push({ attr: f.attr, geom: piece, ha });
            covered = safeUnion(covered, piece);
        });
        return { pieces, union: covered, ha: covered ? areaHa(covered) : 0 };
    }

    // ---- Raster statistics ----

    function toEsriPolygon(geom) {
        const g = geom.type === 'Feature' ? geom.geometry : geom;
        const rings = [];
        if (g.type === 'Polygon') g.coordinates.forEach(r => rings.push(r));
        else if (g.type === 'MultiPolygon') g.coordinates.forEach(p => p.forEach(r => rings.push(r)));
        return { rings, spatialReference: { wkid: 4326 } };
    }

    // Shrink a polygon by half a pixel; keep the original if it collapses
    function insetForStats(geom) {
        try {
            const b = turf.buffer(toFeature(geom), -C.EDGE_BUFFER_M, { units: 'meters' });
            if (b && b.geometry && areaHa(b) > 0) return b;
        } catch (e) { /* fall through */ }
        return toFeature(geom);
    }

    async function statsMean(imageUrl, geom) {
        const body = new URLSearchParams({
            f: 'json',
            geometryType: 'esriGeometryPolygon',
            geometry: JSON.stringify(toEsriPolygon(geom))
        });
        const res = await fetch(imageUrl + '/computeStatisticsHistograms', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const json = await res.json();
        const s = json && json.statistics && json.statistics[0];
        if (!s || !(s.count > 0) || !isFinite(s.mean)) return null;
        return Number(s.mean);
    }

    /**
     * Mean pixel value of an EFI raster inside a polygon. The polygon is
     * first shrunk by half a pixel; if that leaves no pixels (small or thin
     * pieces), the whole polygon is used instead. Returns null when the
     * raster has no data there.
     */
    async function rasterMean(imageUrl, geom) {
        try {
            const inset = insetForStats(geom);
            let v = await statsMean(imageUrl, inset);
            if (v == null && inset !== geom) v = await statsMean(imageUrl, geom);
            return v;
        } catch (e) {
            console.warn('Raster statistics failed:', imageUrl, e);
            return null;
        }
    }

    // ---- Stand attributes ----

    function num(v) {
        const n = Number(v);
        return v == null || v === '' || !isFinite(n) ? null : n;
    }

    // Layer-1 species mix of a stand as [{ code, share }] with shares summing to 1
    function speciesMix(attr) {
        const parts = [];
        for (let i = 1; i <= 5; i++) {
            const code = attr['L1S' + i];
            const pr = num(attr['L1PR' + i]);
            if (code && String(code).trim() && pr > 0) parts.push({ code: String(code).trim().toUpperCase(), pr });
        }
        const sum = parts.reduce((a, p) => a + p.pr, 0);
        return sum > 0 ? parts.map(p => ({ code: p.code, share: p.pr / sum })) : [];
    }

    function cordsFor(code, m3) {
        if (!code) {
            // No species recorded: use the midpoint of the two factors
            return m3 * (C.CORDS_PER_SOLID_M3.softwood + C.CORDS_PER_SOLID_M3.hardwood) / 2;
        }
        return m3 * C.CORDS_PER_SOLID_M3[C.speciesGroup(code)];
    }

    // ---- Main summary ----

    /**
     * Summarise a parcel or drawn polygon (GeoJSON Polygon/MultiPolygon in
     * WGS84). onProgress(text) reports the current step.
     */
    async function summarize(geometry, onProgress = () => {}) {
        const aoi = toFeature(geometry);
        const parcelHa = areaHa(aoi);
        const notes = [];
        const errors = [];

        onProgress('Reading forest stands, wetlands and non-forest areas…');
        const [standLists, wetFeats, nonFeats] = await Promise.all([
            Promise.all(C.URLS.FOREST.map(u => queryFeatures(u, aoi.geometry).catch(err => {
                errors.push('Forest stands could not be read from one inventory region.');
                console.warn(u, err);
                return [];
            }))),
            queryFeatures(C.URLS.WETLAND, aoi.geometry).catch(() => { errors.push('Wetlands could not be read.'); return []; }),
            queryFeatures(C.URLS.NON_FOREST, aoi.geometry).catch(() => { errors.push('Non-forest areas could not be read.'); return []; })
        ]);

        const stands = clipNoOverlap(aoi, standLists.flat());
        const wet = clipNoOverlap(aoi, wetFeats);
        const non = clipNoOverlap(aoi, nonFeats);

        // ---- Volume by stand piece ----
        onProgress(`Reading merchantable volume for ${stands.pieces.length} stand piece${stands.pieces.length === 1 ? '' : 's'}…`);
        let efiCount = 0, invCount = 0, noVolCount = 0;
        const volumes = await TimberUtils.mapLimit(stands.pieces, 4, async piece => {
            let vha = await rasterMean(C.URLS.EFI.NMV, piece.geom);
            if (vha != null) { efiCount++; return vha; }
            vha = num(piece.attr.L1VOL);
            if (vha != null) { invCount++; return vha; }
            noVolCount++;
            return null;
        });

        const bySpecies = {};
        let totalM3 = 0;
        stands.pieces.forEach((piece, i) => {
            const vha = volumes[i];
            if (vha == null) return;
            const m3 = vha * piece.ha;
            totalM3 += m3;
            const mix = speciesMix(piece.attr);
            if (!mix.length) {
                bySpecies[''] = (bySpecies[''] || 0) + m3;
            } else {
                mix.forEach(({ code, share }) => {
                    bySpecies[code] = (bySpecies[code] || 0) + m3 * share;
                });
            }
        });

        const species = Object.entries(bySpecies).map(([code, m3]) => ({
            code,
            name: C.speciesName(code),
            group: code ? C.speciesGroup(code) : 'unknown',
            m3,
            cords: cordsFor(code, m3),
            share: totalM3 > 0 ? m3 / totalM3 : 0
        })).sort((a, b) => b.m3 - a.m3);
        const totalCords = species.reduce((a, s) => a + s.cords, 0);

        // ---- Stand metrics over the forested part ----
        onProgress('Reading basal area, heights and diameters…');
        const metrics = { ba: null, mba: null, lh: null, ht100: null, qmd: null, mqmd: null };
        if (stands.union) {
            const E = C.URLS.EFI;
            const keys = ['ba', 'mba', 'lh', 'ht100', 'qmd', 'mqmd'];
            const urls = [E.BA, E.MBA, E.LH, E.HT100, E.QMD, E.MQMD];
            const vals = await Promise.all(urls.map(u => rasterMean(u, stands.union)));
            keys.forEach((k, i) => { metrics[k] = vals[i]; });
        }

        // ---- Notes ----
        if (!stands.pieces.length) {
            notes.push('No forest inventory stands cover this area, so no volume is shown.');
        }
        if (invCount) {
            notes.push(`${invCount} small stand piece${invCount === 1 ? '' : 's'} had no EFI pixels, so the stand's inventory volume (L1VOL) was used.`);
        }
        if (noVolCount) {
            notes.push(`${noVolCount} stand piece${noVolCount === 1 ? '' : 's'} had no volume data and ${noVolCount === 1 ? 'is' : 'are'} left out of the totals.`);
        }

        const acres = ha => ha * C.HA_TO_ACRES;
        const forestHa = stands.ha;
        return {
            parcelHa,
            forestHa,
            wetHa: wet.ha,
            nonHa: non.ha,
            standPieces: stands.pieces.length,
            efiCount, invCount,
            species,
            totalM3,
            totalCords,
            m3PerHaParcel: parcelHa > 0 ? totalM3 / parcelHa : null,
            m3PerHaForest: forestHa > 0 ? totalM3 / forestHa : null,
            cordsPerAcParcel: parcelHa > 0 ? totalCords / acres(parcelHa) : null,
            cordsPerAcForest: forestHa > 0 ? totalCords / acres(forestHa) : null,
            metrics,
            notes,
            errors
        };
    }

    return { summarize, queryFeatures, speciesMix, clipNoOverlap, cordsFor };
})();
