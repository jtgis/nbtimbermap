/* ==========================================================================
   utils.js - Shared helpers
   ========================================================================== */

const TimberUtils = (function () {
    'use strict';

    // Make outside text safe to put inside an HTML string
    function escapeHtml(text) {
        return String(text == null ? '' : text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    const nf = {};
    function fmt(n, decimals = 1) {
        if (n == null || !isFinite(n)) return '—';
        if (!nf[decimals]) {
            nf[decimals] = new Intl.NumberFormat('en-CA', {
                minimumFractionDigits: decimals, maximumFractionDigits: decimals
            });
        }
        return nf[decimals].format(n);
    }

    const money = new Intl.NumberFormat('en-CA', {
        style: 'currency', currency: 'CAD', currencyDisplay: 'narrowSymbol',
        minimumFractionDigits: 2, maximumFractionDigits: 2
    });
    function fmtMoney(n) {
        const v = Number(n);
        if (n == null || n === '' || !isFinite(v)) return '—';
        return money.format(v);
    }

    /**
     * Format an ArcGIS date (epoch milliseconds at UTC midnight) as
     * "October 4, 2021". UTC getters are used on purpose: local getters
     * would show the day before in Atlantic time.
     */
    function fmtDate(v) {
        if (v == null || v === '') return '—';
        const d = new Date(typeof v === 'number' ? v : String(v));
        if (isNaN(d)) return '—';
        return d.toLocaleDateString('en-CA', {
            year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC'
        });
    }

    function showToast(message, duration = 4000) {
        const el = document.getElementById('toast');
        if (!el) return;
        el.textContent = message;
        el.classList.remove('toast-hidden');
        clearTimeout(el._timer);
        el._timer = setTimeout(() => el.classList.add('toast-hidden'), duration);
    }

    function debounce(fn, ms) {
        let t;
        return function (...args) {
            clearTimeout(t);
            t = setTimeout(() => fn.apply(this, args), ms);
        };
    }

    // Run async jobs with at most `limit` running at once; keeps order
    async function mapLimit(items, limit, fn) {
        const out = new Array(items.length);
        let next = 0;
        async function worker() {
            while (next < items.length) {
                const i = next++;
                out[i] = await fn(items[i], i);
            }
        }
        const workers = [];
        for (let k = 0; k < Math.min(limit, items.length); k++) workers.push(worker());
        await Promise.all(workers);
        return out;
    }

    return { escapeHtml, fmt, fmtMoney, fmtDate, showToast, debounce, mapLimit };
})();
