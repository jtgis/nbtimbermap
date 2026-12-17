/* ==========================================================================
   search.js - Find a parcel by PAN or civic location
   ========================================================================== */

const TimberSearch = (function () {
    'use strict';

    let input, list, clearBtn;
    let items = [];
    let active = -1;
    let seq = 0;
    let onPick = () => {};

    function init(pickHandler) {
        onPick = pickHandler;
        input = document.getElementById('search-input');
        list = document.getElementById('search-results');
        clearBtn = document.getElementById('search-clear');

        input.addEventListener('input', TimberUtils.debounce(run, 250));
        input.addEventListener('keydown', onKey);
        input.addEventListener('focus', () => { if (items.length) show(true); });
        clearBtn.addEventListener('click', () => { clear(); input.focus(); });
        list.addEventListener('click', e => {
            const el = e.target.closest('[data-idx]');
            if (el) pick(Number(el.dataset.idx));
        });
        document.addEventListener('click', e => {
            if (!e.target.closest('.search-box')) show(false);
        });
    }

    function clear() {
        seq++;
        input.value = '';
        items = [];
        list.innerHTML = '';
        show(false);
        clearBtn.hidden = true;
    }

    function show(on) { list.classList.toggle('hidden', !on); }

    // Only digits, letters, spaces and a few separators reach the WHERE clause
    function cleanTerm(raw) {
        return raw.toUpperCase().replace(/[^A-Z0-9 .,\-#/]/g, '').trim();
    }

    function run() {
        const term = cleanTerm(input.value);
        clearBtn.hidden = !input.value;
        if (term.length < 3) { items = []; list.innerHTML = ''; show(false); return; }
        const mySeq = ++seq;
        const where = `UPPER(Pan) LIKE '${term}%' OR UPPER(Location) LIKE '%${term}%'`;
        L.esri.query({ url: TimberConfig.URLS.PAN_LAYER })
            .where(where)
            .fields(['OBJECTID', 'Pan', 'Location', 'TA_Desc'])
            .returnGeometry(false)
            .limit(40)
            .run((err, fc) => {
                if (mySeq !== seq) return;
                if (err) { render([], 'Search is not available right now.'); return; }
                const found = ((fc && fc.features) || []).map(f => ({
                    oid: f.properties.OBJECTID,
                    pan: f.properties.Pan,
                    location: f.properties.Location,
                    ta: f.properties.TA_Desc
                }));
                // PAN matches first, then locations that start with the term
                const rank = it => (String(it.pan || '').startsWith(term) ? 0
                    : String(it.location || '').toUpperCase().startsWith(term) ? 1 : 2);
                found.sort((a, b) => rank(a) - rank(b));
                render(found.slice(0, 12), 'No parcels found.');
            });
    }

    function render(found, emptyText) {
        items = found;
        active = -1;
        const esc = TimberUtils.escapeHtml;
        list.innerHTML = found.length
            ? found.map((it, i) => `
                <li class="search-item" data-idx="${i}" role="option">
                    <span class="search-pan">${esc(it.pan || '—')}</span>
                    <span class="search-loc">${esc(it.location || '')}${it.ta ? ` <em>${esc(it.ta)}</em>` : ''}</span>
                </li>`).join('')
            : `<li class="search-empty">${esc(emptyText)}</li>`;
        show(true);
    }

    function onKey(e) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            if (!items.length) return;
            e.preventDefault();
            active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
            list.querySelectorAll('.search-item').forEach((n, i) => n.classList.toggle('active', i === active));
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (items.length) pick(active >= 0 ? active : 0);
        } else if (e.key === 'Escape') {
            show(false);
        }
    }

    function pick(i) {
        const it = items[i];
        if (!it) return;
        input.value = it.pan || it.location || '';
        show(false);
        L.esri.query({ url: TimberConfig.URLS.PAN_LAYER })
            .where(`OBJECTID = ${Number(it.oid)}`)
            .fields(['*'])
            .returnGeometry(true)
            .run((err, fc) => {
                if (err || !fc || !fc.features || !fc.features.length) {
                    TimberUtils.showToast('Could not load that parcel.');
                    return;
                }
                onPick(fc.features[0]);
            });
    }

    return { init, clear };
})();
