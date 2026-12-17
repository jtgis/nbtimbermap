/* ==========================================================================
   map.js - Leaflet map, basemaps, overlays, place labels and selection
   ========================================================================== */

const TimberMap = (function () {
    'use strict';

    const U = () => TimberConfig.URLS;

    let map = null;
    const baseLayers = {};
    let currentBase = 'imagery';
    const overlays = {};
    let selectionLayer = null;
    let drawHandler = null;

    const NB_CENTER = [46.7, -66.2];
    const NB_BOUNDS = [[44.0, -69.5], [48.5, -62.0]];
    const STAND_LABEL_MIN_ZOOM = 15;

    // ---- Raster colour ramps (ArcGIS rendering rules) ----

    function ramp(from, to) {
        return { type: 'algorithmic', algorithm: 'esriHSVAlgorithm', fromColor: from, toColor: to };
    }

    function colormap(colorRamp, stretch) {
        return {
            rasterFunction: 'Colormap',
            rasterFunctionArguments: {
                ColorRamp: colorRamp,
                Raster: {
                    rasterFunction: 'Stretch',
                    rasterFunctionArguments: Object.assign({ StretchType: 5, DRA: true, UseGamma: false }, stretch || {}),
                    outputPixelType: 'U8',
                    variableName: 'Raster'
                }
            }
        };
    }

    const RULES = {
        dsm: colormap({ type: 'multipart', colorRamps: [
            ramp([70, 120, 70, 255], [181, 101, 29, 255]),
            ramp([181, 101, 29, 255], [160, 160, 160, 255]),
            ramp([160, 160, 160, 255], [255, 255, 255, 255])
        ] }),
        hillshade: colormap(ramp([0, 0, 0, 255], [255, 255, 255, 255])),
        slope: colormap({ type: 'multipart', colorRamps: [
            ramp([216, 242, 182, 255], [102, 189, 99, 255]),
            ramp([102, 189, 99, 255], [255, 255, 178, 255]),
            ramp([255, 255, 178, 255], [254, 178, 76, 255]),
            ramp([254, 178, 76, 255], [240, 59, 32, 255]),
            ramp([240, 59, 32, 255], [128, 0, 128, 255])
        ] }, { Min: [0], Max: [90], DRA: false }),
        chm: colormap(ramp([0, 170, 0, 255], [255, 0, 0, 255])),
        dtw: colormap({ type: 'multipart', colorRamps: [
            ramp([0, 0, 139, 255], [135, 206, 235, 255]),
            ramp([135, 206, 235, 255], [223, 239, 255, 255]),
            ramp([223, 239, 255, 255], [255, 255, 255, 255])
        ] })
    };

    // ---- Init ----

    function init() {
        map = L.map('map', {
            center: NB_CENTER,
            zoom: 7,
            minZoom: 5,
            maxZoom: 19,
            zoomControl: false
        });
        map.fitBounds(NB_BOUNDS);

        map.createPane('nbBoundaryPane').style.zIndex = 405;
        map.createPane('selectionPane').style.zIndex = 450;
        map.createPane('cityLabelsPane').style.zIndex = 650;

        baseLayers.street = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>',
            maxZoom: 19, maxNativeZoom: 19, crossOrigin: true
        });
        baseLayers.imagery = L.tileLayer(
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            attribution: '&copy; Esri', maxZoom: 19, maxNativeZoom: 18, crossOrigin: true
        });
        baseLayers.imagery.addTo(map);

        fetchNBBoundary();
        addCityLabels();
        buildOverlays();

        selectionLayer = L.geoJSON(null, {
            pane: 'selectionPane',
            style: { color: '#fbbf24', weight: 3, fillColor: '#fbbf24', fillOpacity: 0.18 },
            interactive: false
        }).addTo(map);

        return map;
    }

    // ---- Overlays ----

    function buildOverlays() {
        const u = U();

        overlays.parcels = L.esri.dynamicMapLayer({ url: u.PAN_SERVICE, layers: [0], opacity: 0.85, minZoom: 12 });

        // Forest stands: three regional layers plus stand labels at close zoom
        const standLabels = L.layerGroup();
        const standGroup = L.layerGroup();
        u.FOREST.forEach(url => {
            const fl = L.esri.featureLayer({
                url,
                minZoom: TimberConfig.STANDS_MIN_ZOOM,
                fields: ['OBJECTID', 'STDLAB', 'L1S1', 'L1PR1', 'L1S2', 'L1PR2', 'L1S3', 'L1PR3', 'L1S4', 'L1PR4', 'L1S5', 'L1PR5'],
                simplifyFactor: 0.35,
                precision: 6,
                style: () => ({ color: '#4ade80', weight: 1.2, fillColor: '#22c55e', fillOpacity: 0.08 }),
                interactive: false
            });
            fl.on('createfeature', e => addStandLabel(standLabels, e.feature));
            fl.on('removefeature', e => removeStandLabel(standLabels, e.feature));
            standGroup.addLayer(fl);
        });
        overlays.stands = L.layerGroup([standGroup]);
        overlays.stands._labels = standLabels;
        map.on('zoomend', () => refreshStandLabels());

        overlays.wetland = L.esri.featureLayer({
            url: u.WETLAND, minZoom: 12, simplifyFactor: 0.35, precision: 6, interactive: false,
            style: () => ({ color: '#38bdf8', weight: 1, fillColor: '#0ea5e9', fillOpacity: 0.25 })
        });
        overlays.nonforest = L.esri.featureLayer({
            url: u.NON_FOREST, minZoom: 12, simplifyFactor: 0.35, precision: 6, interactive: false,
            style: () => ({ color: '#f472b6', weight: 1, fillColor: '#ec4899', fillOpacity: 0.2 })
        });

        overlays.dem = L.esri.imageMapLayer({ url: u.DEM, opacity: 1 });
        overlays.dsm = L.esri.imageMapLayer({ url: u.DSM, opacity: 0.9, renderingRule: RULES.dsm });
        overlays.hillshade = L.esri.imageMapLayer({ url: u.HILLSHADE, opacity: 1, renderingRule: RULES.hillshade });
        overlays.slope = L.esri.imageMapLayer({ url: u.SLOPE, opacity: 0.85, renderingRule: RULES.slope });
        overlays.chm = L.esri.imageMapLayer({ url: u.CHM, opacity: 0.9, renderingRule: RULES.chm });
        overlays.dtw = L.esri.imageMapLayer({ url: u.DTW, opacity: 0.85, renderingRule: RULES.dtw });
    }

    function standLabelHtml(p) {
        const mix = [];
        for (let i = 1; i <= 5; i++) {
            const s = p['L1S' + i], pr = Number(p['L1PR' + i]);
            if (s && pr > 0) mix.push(`${s} ${Math.round(pr)}%`);
        }
        const esc = TimberUtils.escapeHtml;
        return `<div class="stand-label">${p.STDLAB ? `<b>${esc(p.STDLAB)}</b>` : ''}${mix.length ? `<span>${esc(mix.join(' · '))}</span>` : ''}</div>`;
    }

    function addStandLabel(group, feature) {
        if (!feature || !feature.geometry) return;
        let pt;
        try { pt = turf.pointOnFeature(feature).geometry.coordinates; } catch (e) { return; }
        const m = L.marker([pt[1], pt[0]], {
            icon: L.divIcon({ className: 'stand-label-icon', html: standLabelHtml(feature.properties || {}), iconSize: null }),
            interactive: false,
            keyboard: false
        });
        m._fid = feature.id;
        group.addLayer(m);
    }

    function removeStandLabel(group, feature) {
        group.eachLayer(m => { if (m._fid === feature.id) group.removeLayer(m); });
    }

    function refreshStandLabels() {
        const st = overlays.stands;
        if (!st) return;
        const show = map.hasLayer(st) && map.getZoom() >= STAND_LABEL_MIN_ZOOM;
        if (show && !map.hasLayer(st._labels)) st._labels.addTo(map);
        if (!show && map.hasLayer(st._labels)) map.removeLayer(st._labels);
    }

    function toggleOverlay(key, visible) {
        const layer = overlays[key];
        if (!layer) return;
        if (visible) layer.addTo(map); else map.removeLayer(layer);
        if (key === 'stands') refreshStandLabels();
        if (key === 'parcels' || key === 'stands') bringSelectionToFront();
    }

    function isOverlayOn(key) {
        return !!overlays[key] && map.hasLayer(overlays[key]);
    }

    // ---- NB outline ----

    async function fetchNBBoundary() {
        try {
            const geojson = await (await fetch(U().NB_OUTLINE)).json();
            L.geoJSON(geojson, {
                pane: 'nbBoundaryPane',
                style: { color: '#0b0f19', weight: 3, fill: false, opacity: 0.8 },
                interactive: false
            }).addTo(map);
        } catch (err) {
            console.warn('NB boundary fetch failed:', err);
        }
    }

    // ---- City / town labels (same list as the other nbapps.ca maps) ----

    const CITY_DATA = [
        ['Moncton', 46.0878, -64.7782, 79000], ['Saint John', 45.2733, -66.0633, 69000],
        ['Fredericton', 45.9636, -66.6431, 63000], ['Dieppe', 46.0842, -64.6877, 28500],
        ['Riverview', 46.0617, -64.8052, 20500], ['Miramichi', 47.0281, -65.5019, 17500],
        ['Quispamsis', 45.4319, -65.9469, 19500], ['Edmundston', 47.3730, -68.3251, 16000],
        ['Rothesay', 45.3830, -65.9965, 12000], ['Bathurst', 47.6186, -65.6517, 12000],
        ['Oromocto', 45.8491, -66.4828, 9500], ['Shediac', 46.2197, -64.5403, 7000],
        ['Campbellton', 48.0075, -66.6731, 6700], ['Sackville', 45.8960, -64.3688, 5500],
        ['Grand Bay-Westfield', 45.3629, -66.2306, 5200], ['Woodstock', 46.1527, -67.6016, 5200],
        ['Grand Falls', 47.0469, -67.7394, 5200], ['Memramcook', 46.0020, -64.5480, 5000],
        ['Tracadie', 47.5081, -64.9117, 4800], ['St. Stephen', 45.1942, -67.2756, 4500],
        ['Hampton', 45.5322, -65.8332, 4400], ['Sussex', 45.7221, -65.5060, 4300],
        ['Caraquet', 47.7943, -64.9386, 4200], ['Dalhousie', 48.0658, -66.3737, 2900],
        ['Shippagan', 47.7400, -64.7078, 2700], ['Bouctouche', 46.4711, -64.7400, 2400],
        ['Minto', 46.1480, -66.0840, 2400], ['Cap-Pelé', 46.2260, -64.2750, 2400],
        ['Saint-Quentin', 47.5120, -67.3920, 2100], ['St. Andrews', 45.0730, -67.0530, 2100],
        ['Perth-Andover', 46.7372, -67.7089, 1600], ['Florenceville-Bristol', 46.4448, -67.6170, 1600],
        ['Neguac', 47.2420, -65.0580, 1500], ['St. George', 45.1290, -66.8270, 1500],
        ['Petit-Rocher', 47.7900, -65.7130, 1400], ['Bas-Caraquet', 47.7860, -64.9730, 1400],
        ['Richibucto', 46.6770, -64.8710, 1300], ['Saint-Léonard', 47.1640, -67.9250, 1300],
        ['Hillsborough', 45.9190, -64.7630, 1300], ['Rogersville', 46.7370, -65.4380, 1200],
        ['Chipman', 46.1680, -65.8820, 1200], ['McAdam', 45.5940, -67.3250, 1100],
        ['Plaster Rock', 46.9108, -67.3949, 1100], ['Nackawic', 45.9960, -67.2510, 950],
        ['Hartland', 46.2990, -67.5150, 950], ['Kedgwick', 47.6450, -67.3430, 950],
        ['Blacks Harbour', 45.0520, -66.7880, 900], ['Rexton', 46.6490, -64.8750, 830],
        ['Doaktown', 46.5550, -66.1180, 800]
    ];

    function getCityZoomThreshold(pop) {
        if (pop >= 50000) return 6;
        if (pop >= 15000) return 7;
        if (pop >= 5000) return 8;
        if (pop >= 2000) return 9;
        return 10;
    }

    const cityMarkers = [];

    function addCityLabels() {
        CITY_DATA.forEach(([name, lat, lng, pop]) => {
            const marker = L.marker([lat, lng], {
                icon: L.divIcon({ className: 'city-marker-icon', iconSize: [0, 0] }),
                pane: 'cityLabelsPane',
                interactive: false,
                keyboard: false
            });
            marker.bindTooltip(`<span class="city-label">${name}</span>`,
                { permanent: true, direction: 'top', className: 'city-label-tooltip', offset: [0, 2] });
            marker._cityPop = pop;
            marker._cityThreshold = getCityZoomThreshold(pop);
            cityMarkers.push(marker);
        });
        map.on('moveend', updateCityVisibility);
        updateCityVisibility();
    }

    function updateCityVisibility() {
        const zoom = map.getZoom();
        // Hide town names once parcels are on screen; they get in the way
        const visible = cityMarkers.filter(m => {
            if (zoom >= m._cityThreshold && zoom < 14) return true;
            if (map.hasLayer(m)) map.removeLayer(m);
            return false;
        });
        visible.sort((a, b) => b._cityPop - a._cityPop);
        const placed = [];
        visible.forEach(m => {
            const pt = map.latLngToContainerPoint(m.getLatLng());
            if (placed.some(o => pt.distanceTo(o) < 80)) {
                if (map.hasLayer(m)) map.removeLayer(m);
            } else {
                if (!map.hasLayer(m)) m.addTo(map);
                placed.push(pt);
            }
        });
    }

    // ---- Selection ----

    function showSelection(geojson, fit = true) {
        selectionLayer.clearLayers();
        selectionLayer.addData(geojson);
        bringSelectionToFront();
        if (fit) {
            const b = selectionLayer.getBounds();
            if (b.isValid()) map.flyToBounds(b.pad(0.15), { duration: 0.6, maxZoom: 17, paddingBottomRight: panelPadding() });
        }
    }

    // Leave room on the right for the report panel on wide screens
    function panelPadding() {
        return window.innerWidth > 900 ? [400, 0] : [0, 0];
    }

    function bringSelectionToFront() {
        if (selectionLayer) selectionLayer.bringToFront();
    }

    function clearSelection() {
        if (selectionLayer) selectionLayer.clearLayers();
    }

    // ---- Drawing (leaflet-draw handler, no toolbar) ----

    function startDrawing(onDone) {
        stopDrawing();
        drawHandler = new L.Draw.Polygon(map, {
            showArea: true,
            metric: ['ha', 'm'],
            allowIntersection: false,
            shapeOptions: { color: '#fbbf24', weight: 3, fillOpacity: 0.15 }
        });
        map.once(L.Draw.Event.CREATED, e => {
            drawHandler = null;
            onDone(e.layer.toGeoJSON());
        });
        drawHandler.enable();
    }

    function stopDrawing() {
        if (drawHandler) { drawHandler.disable(); drawHandler = null; }
        map.off(L.Draw.Event.CREATED);
    }

    function isDrawing() { return !!drawHandler; }

    // ---- Basic controls ----

    function switchBasemap(key) {
        if (!baseLayers[key] || key === currentBase) return;
        map.removeLayer(baseLayers[currentBase]);
        baseLayers[key].addTo(map);
        currentBase = key;
    }

    function resetView() { if (map) map.flyToBounds(NB_BOUNDS, { duration: 0.6 }); }
    function zoomIn() { if (map) map.zoomIn(); }
    function zoomOut() { if (map) map.zoomOut(); }

    return {
        init, toggleOverlay, isOverlayOn, switchBasemap, resetView, zoomIn, zoomOut,
        showSelection, clearSelection, startDrawing, stopDrawing, isDrawing,
        getMap: () => map
    };
})();
