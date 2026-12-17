/* ==========================================================================
   app.js - Start-up and UI wiring
   ========================================================================== */

(function () {
    'use strict';

    let mode = 'parcel';     // 'parcel' (tap a parcel) or 'draw' (draw an area)
    let runId = 0;           // newer summaries cancel older ones

    document.addEventListener('DOMContentLoaded', () => {
        const map = TimberMap.init();
        TimberReport.init();
        TimberSearch.init(feature => summarizeParcel(feature));

        setupSplashScreen();
        setupLeftControls();
        setupLayersPanel();
        setupBottomBar();
        setupModals();
        setupKeyboard();

        // Parcels on by default, as in the original tool
        TimberMap.toggleOverlay('parcels', true);

        map.on('click', e => {
            if (mode === 'parcel' && !TimberMap.isDrawing()) identifyParcel(e.latlng);
        });

        document.getElementById('report-close').addEventListener('click', clearAll);
        setMode('parcel');
    });

    // ---- Splash ----

    function setupSplashScreen() {
        const splash = document.getElementById('splash-screen');
        if (!splash) return;
        const enterBtn = document.getElementById('splash-enter');
        enterBtn.focus();
        splash.addEventListener('keydown', e => trapFocus(e, splash));
        enterBtn.addEventListener('click', () => {
            splash.classList.add('hidden');
            setTimeout(() => splash.remove(), 500);
        });
    }

    // ---- Selecting an area ----

    function identifyParcel(latlng) {
        const map = TimberMap.getMap();
        if (map.getZoom() < 12) {
            TimberUtils.showToast('Zoom in closer to pick a parcel.');
            return;
        }
        L.esri.query({ url: TimberConfig.URLS.PAN_LAYER })
            .intersects(latlng)
            .fields(['*'])
            .returnGeometry(true)
            .limit(5)
            .run((err, fc) => {
                if (err) { TimberUtils.showToast('The parcel service is not answering. Please try again.'); return; }
                const feats = (fc && fc.features) || [];
                if (!feats.length) { TimberUtils.showToast('No parcel here.'); return; }
                // If parcels overlap at this point, take the smallest one
                feats.sort((a, b) => turf.area(a) - turf.area(b));
                summarizeParcel(feats[0]);
            });
    }

    function summarizeParcel(feature) {
        const p = feature.properties || {};
        const title = p.Pan ? `PAN ${p.Pan}` : 'Parcel';
        runSummary(feature.geometry, title, p.Location || '', p);
    }

    function summarizeDrawn(feature) {
        runSummary(feature.geometry, 'Drawn area', '', null);
        // Stay in draw mode so another area can be drawn straight away
        if (mode === 'draw') TimberMap.startDrawing(summarizeDrawn);
    }

    async function runSummary(geometry, title, subtitle, parcel) {
        if (!geometry || (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon')) {
            TimberUtils.showToast('That shape is not an area.');
            return;
        }
        const id = ++runId;
        TimberMap.showSelection(geometry);
        togglePanel('layers-panel', false);
        TimberReport.showLoading(title, subtitle, 'Starting…');
        try {
            const summary = await TimberAnalysis.summarize(geometry, step => {
                if (id === runId) TimberReport.setStep(step);
            });
            if (id !== runId) return;
            TimberReport.render(title, subtitle, parcel, summary, geometry);
        } catch (err) {
            console.error(err);
            if (id === runId) TimberReport.showError('The summary could not be made. One of the government services may be down; please try again shortly.');
        }
    }

    function clearAll() {
        runId++;
        TimberMap.clearSelection();
        TimberReport.close();
        TimberSearch.clear();
    }

    // ---- Mode (parcel / draw) ----

    function setMode(next) {
        mode = next;
        document.getElementById('bb-parcel').classList.toggle('active', mode === 'parcel');
        document.getElementById('bb-draw').classList.toggle('active', mode === 'draw');
        document.getElementById('bb-hint').textContent = mode === 'parcel'
            ? 'Tap a parcel or search by PAN'
            : 'Tap to add points, tap the first point to finish';
        document.getElementById('map').classList.toggle('drawing', mode === 'draw');
        if (mode === 'draw') TimberMap.startDrawing(summarizeDrawn);
        else TimberMap.stopDrawing();
    }

    // ---- Left controls ----

    function setupLeftControls() {
        document.getElementById('btn-reset').addEventListener('click', () => TimberMap.resetView());
        document.getElementById('btn-zoom-in').addEventListener('click', () => TimberMap.zoomIn());
        document.getElementById('btn-zoom-out').addEventListener('click', () => TimberMap.zoomOut());
        document.getElementById('btn-layers').addEventListener('click', () => togglePanel('layers-panel'));
        document.getElementById('btn-locate').addEventListener('click', () => {
            if (!('geolocation' in navigator)) return;
            navigator.geolocation.getCurrentPosition(
                pos => TimberMap.getMap().flyTo([pos.coords.latitude, pos.coords.longitude], 15, { duration: 0.8 }),
                () => TimberUtils.showToast('Location not available', 3000)
            );
        });
    }

    // ---- Layers panel ----

    function setupLayersPanel() {
        document.getElementById('layers-close').addEventListener('click', () => togglePanel('layers-panel', false));
        setupCollapsible('toggle-basemap', 'basemap-section');
        setupCollapsible('toggle-forest', 'forest-section');
        setupCollapsible('toggle-lidar', 'lidar-section');

        document.querySelectorAll('input[name="basemap"]').forEach(r =>
            r.addEventListener('change', () => TimberMap.switchBasemap(r.value)));
        document.querySelectorAll('[data-layer]').forEach(chk =>
            chk.addEventListener('change', () => TimberMap.toggleOverlay(chk.dataset.layer, chk.checked)));
    }

    function togglePanel(panelId, open) {
        const panel = document.getElementById(panelId);
        if (typeof open === 'boolean') panel.classList.toggle('hidden', !open);
        else panel.classList.toggle('hidden');
    }

    function setupCollapsible(headerId, sectionId) {
        const header = document.getElementById(headerId);
        const section = document.getElementById(sectionId);
        if (!header || !section) return;
        header.addEventListener('click', () => {
            header.classList.toggle('collapsed');
            section.classList.toggle('collapsed-content');
        });
    }

    // ---- Bottom bar ----

    function setupBottomBar() {
        document.getElementById('bb-parcel').addEventListener('click', () => setMode('parcel'));
        document.getElementById('bb-draw').addEventListener('click', () => setMode(mode === 'draw' ? 'parcel' : 'draw'));
        document.getElementById('bb-clear').addEventListener('click', clearAll);
        document.getElementById('bb-help').addEventListener('click', () => openModal('help-modal'));
    }

    // ---- Modals ----

    let lastFocus = null;

    function openModal(id) {
        lastFocus = document.activeElement;
        const m = document.getElementById(id);
        m.classList.remove('hidden');
        const btn = m.querySelector('.modal-close');
        if (btn) btn.focus();
    }

    function closeModal(id) {
        document.getElementById(id).classList.add('hidden');
        if (lastFocus && lastFocus.focus) lastFocus.focus();
    }

    function setupModals() {
        document.querySelectorAll('.modal-close').forEach(b =>
            b.addEventListener('click', () => closeModal(b.dataset.close)));
        document.querySelectorAll('.modal-overlay').forEach(o => {
            o.addEventListener('click', e => { if (e.target === o) closeModal(o.id); });
            o.addEventListener('keydown', e => trapFocus(e, o));
        });
    }

    function trapFocus(e, container) {
        if (e.key !== 'Tab') return;
        const f = container.querySelectorAll('a[href], button:not([disabled]), input, [tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }

    function setupKeyboard() {
        document.addEventListener('keydown', e => {
            if (e.key !== 'Escape') return;
            const modal = document.querySelector('.modal-overlay:not(.hidden)');
            if (modal) { closeModal(modal.id); return; }
            if (document.getElementById('splash-screen')) return;
            if (mode === 'draw') { setMode('parcel'); return; }
            const layers = document.getElementById('layers-panel');
            if (!layers.classList.contains('hidden')) { togglePanel('layers-panel', false); return; }
            if (TimberReport.isOpen()) clearAll();
        });
    }
})();
