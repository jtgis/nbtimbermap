/* ==========================================================================
   report.js - The parcel report panel and its PDF export
   ========================================================================== */

const TimberReport = (function () {
    'use strict';

    const U = TimberUtils;
    const C = TimberConfig;
    const esc = U.escapeHtml;

    let panel, body, titleEl, subEl, exportBtn;
    let current = null;     // { title, subtitle, parcel, summary, geometry }

    function init() {
        panel = document.getElementById('report-panel');
        body = document.getElementById('report-body');
        titleEl = document.getElementById('report-title');
        subEl = document.getElementById('report-subtitle');
        exportBtn = document.getElementById('report-export');
        exportBtn.addEventListener('click', exportPdf);
    }

    function open() { panel.classList.remove('hidden'); panel.setAttribute('aria-hidden', 'false'); }
    function close() { panel.classList.add('hidden'); panel.setAttribute('aria-hidden', 'true'); }
    function isOpen() { return !panel.classList.contains('hidden'); }

    function setHeader(title, subtitle) {
        titleEl.textContent = title;
        subEl.textContent = subtitle || '';
        subEl.hidden = !subtitle;
    }

    function showLoading(title, subtitle, step) {
        current = null;
        exportBtn.disabled = true;
        setHeader(title, subtitle);
        body.innerHTML = `<div class="report-loading"><div class="spinner-ring"></div><p id="report-step">${esc(step || 'Working…')}</p></div>`;
        open();
    }

    function setStep(text) {
        const el = document.getElementById('report-step');
        if (el) el.textContent = text;
    }

    function showError(message) {
        exportBtn.disabled = true;
        body.innerHTML = `<p class="report-error">${esc(message)}</p>`;
    }

    // ---- Formatting helpers ----

    const ha = v => `${U.fmt(v, 2)} ha`;
    const ac = v => `${U.fmt(v * C.HA_TO_ACRES, 2)} ac`;
    const pct = (part, whole) => (whole > 0 ? `${U.fmt(part / whole * 100, 0)}%` : '—');

    function areaRow(label, v, whole) {
        return `<tr><th>${label}</th><td>${ha(v)}</td><td>${ac(v)}</td><td class="muted">${whole != null ? pct(v, whole) : ''}</td></tr>`;
    }

    function kv(label, value) {
        return `<tr><th>${label}</th><td>${esc(value == null || value === '' ? '—' : value)}</td></tr>`;
    }

    function metric(v, unit, d = 1) {
        return v == null ? '—' : `${U.fmt(v, d)} ${unit}`;
    }

    // Property fields from a PAN feature, as [label, value] pairs
    function propertyRows(p) {
        const ay = Number(p.Assess_Yr);
        const ta = [p.TA_Code, p.TA_Desc].filter(v => v != null && v !== '').join(' – ');
        return [
            ['PAN', p.Pan],
            ['Location', p.Location],
            ['Description', p.Descript],
            ['Taxing authority', ta],
            ['Assessment year', isFinite(ay) && ay ? String(ay) : ''],
            ['Assessed value', U.fmtMoney(p.Assess_Val)],
            ['Tax levy', U.fmtMoney(p.Tax_Levy)],
            [isFinite(ay) && ay ? `Tax levy (${ay - 1})` : 'Previous tax levy', U.fmtMoney(p.Tax_Levy_Prev)],
            ['Last sale date', U.fmtDate(p.Trans_Date)],
            ['Last sale amount', U.fmtMoney(p.Sale_Val)]
        ];
    }

    function metricRows(m) {
        return [
            ['Basal area', metric(m.ba, 'm²/ha')],
            ['Merch. basal area', metric(m.mba, 'm²/ha')],
            ['Lorey’s height', metric(m.lh, 'm')],
            ['Height of thickest 100', metric(m.ht100, 'm')],
            ['Quadratic mean diameter', metric(m.qmd, 'cm')],
            ['Merch. quadratic mean diameter', metric(m.mqmd, 'cm')]
        ];
    }

    function volume(m3, cords) {
        return `${U.fmt(m3, 0)} m³ <span class="muted">(${U.fmt(cords, 1)} cords)</span>`;
    }

    function perArea(m3ha, cordsAc) {
        if (m3ha == null) return '—';
        return `${U.fmt(m3ha, 1)} m³/ha <span class="muted">(${U.fmt(cordsAc, 2)} cords/ac)</span>`;
    }

    // ---- Render ----

    function render(title, subtitle, parcel, summary, geometry) {
        current = { title, subtitle, parcel, summary, geometry };
        setHeader(title, subtitle);
        const s = summary;
        let html = '';

        html += `<section class="report-section">
            <h4>Area</h4>
            <table class="report-table">
                ${areaRow('Total', s.parcelHa, null)}
                ${areaRow('Forested', s.forestHa, s.parcelHa)}
                ${areaRow('Wetland', s.wetHa, s.parcelHa)}
                ${areaRow('Non-forest', s.nonHa, s.parcelHa)}
            </table>
        </section>`;

        if (parcel) {
            html += `<section class="report-section">
                <h4>Property</h4>
                <table class="report-table kv">${propertyRows(parcel).map(([l, v]) => kv(l, v)).join('')}</table>
            </section>`;
        }

        html += `<section class="report-section">
            <h4>Net merchantable volume</h4>
            <div class="report-big">
                <div><span class="big-val">${U.fmt(s.totalM3, 0)}</span><span class="big-lbl">m³</span></div>
                <div><span class="big-val">${U.fmt(s.totalCords, 1)}</span><span class="big-lbl">cords</span></div>
            </div>
            <table class="report-table">
                <tr><th>Per area, whole parcel</th><td>${perArea(s.m3PerHaParcel, s.cordsPerAcParcel)}</td></tr>
                <tr><th>Per area, forested part</th><td>${perArea(s.m3PerHaForest, s.cordsPerAcForest)}</td></tr>
            </table>
        </section>`;

        if (s.species.length) {
            html += `<section class="report-section">
                <h4>Volume by species</h4>
                <table class="report-table species">
                    ${s.species.map(sp => `<tr>
                        <th>${esc(sp.name)} <span class="muted">${sp.code ? esc(sp.code) + ' · ' : ''}${U.fmt(sp.share * 100, 0)}%</span></th>
                        <td>${volume(sp.m3, sp.cords)}</td></tr>`).join('')}
                </table>
            </section>`;
        }

        html += `<section class="report-section">
            <h4>Stand averages (forested part)</h4>
            <table class="report-table kv">${metricRows(s.metrics).map(([l, v]) => `<tr><th>${l}</th><td>${esc(v)}</td></tr>`).join('')}</table>
        </section>`;

        const msgs = [...new Set(s.errors)].map(e => `<li class="warn">${esc(e)}</li>`)
            .concat(s.notes.map(n => `<li>${esc(n)}</li>`));
        if (msgs.length) html += `<section class="report-section"><ul class="report-notes">${msgs.join('')}</ul></section>`;

        html += `<p class="report-method">Volumes are Enhanced Forest Inventory estimates of net merchantable (solid) wood, averaged over each stand inside the area. Cords are a 128 ft³ stacked cord (3.62 m³), converted with 1.60 (softwood) and 1.75 (hardwood) stacked m³ per solid m³. Estimates only; a cruise is needed for a sale.</p>`;

        body.innerHTML = html;
        exportBtn.disabled = false;
        open();
    }

    // ---- PDF export ----

    async function captureMap() {
        if (typeof html2canvas === 'undefined') return null;
        try {
            const el = document.getElementById('map');
            const canvas = await html2canvas(el, {
                useCORS: true,
                logging: false,
                scale: 1.5,
                backgroundColor: '#1a1a2e',
                ignoreElements: n => n.classList && (n.classList.contains('leaflet-control-container'))
            });
            return canvas.toDataURL('image/jpeg', 0.9);
        } catch (e) {
            console.warn('Map capture failed:', e);
            return null;
        }
    }

    async function exportPdf() {
        if (!current || !window.jspdf) return;
        const btn = exportBtn;
        btn.disabled = true;
        btn.textContent = 'Preparing PDF…';
        document.body.classList.add('exporting');
        try {
            const { title, subtitle, parcel, summary: s } = current;
            const { jsPDF } = window.jspdf;
            const pdf = new jsPDF({ unit: 'pt', format: 'letter' });
            const W = pdf.internal.pageSize.getWidth();
            const H = pdf.internal.pageSize.getHeight();
            const M = 48;
            let y = M;

            const plain = v => String(v).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
            const ensure = need => { if (y + need > H - M) { pdf.addPage(); y = M; } };
            const heading = t => {
                ensure(40);
                y += 10;
                pdf.setFont('helvetica', 'bold').setFontSize(11).setTextColor(100, 116, 139);
                pdf.text(t.toUpperCase(), M, y);
                y += 6;
                pdf.setDrawColor(226, 232, 240).line(M, y, W - M, y);
                y += 14;
            };
            const row = (label, value) => {
                const lines = pdf.splitTextToSize(plain(value), W - M * 2 - 200);
                ensure(14 * lines.length + 2);
                pdf.setFont('helvetica', 'normal').setFontSize(10).setTextColor(71, 85, 105);
                pdf.text(plain(label), M, y);
                pdf.setTextColor(15, 23, 42);
                pdf.text(lines, M + 200, y);
                y += 14 * lines.length;
            };

            pdf.setFont('helvetica', 'bold').setFontSize(20).setTextColor(15, 23, 42);
            pdf.text(title, M, y + 6);
            y += 24;
            if (subtitle) {
                pdf.setFont('helvetica', 'normal').setFontSize(11).setTextColor(100, 116, 139);
                pdf.text(subtitle, M, y);
                y += 16;
            }
            pdf.setFontSize(9).setTextColor(148, 163, 184);
            pdf.text(`timber.nbapps.ca · ${new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })}`, M, y);
            y += 14;

            const img = await captureMap();
            if (img) {
                const mapEl = document.getElementById('map');
                const ratio = mapEl.clientHeight / mapEl.clientWidth;
                const w = W - M * 2;
                const h = Math.min(w * ratio, 330);
                const drawW = h / ratio;
                pdf.addImage(img, 'JPEG', M + (w - drawW) / 2, y, drawW, h);
                y += h + 10;
            }

            heading('Area');
            row('Total', `${ha(s.parcelHa)}  (${ac(s.parcelHa)})`);
            row('Forested', `${ha(s.forestHa)}  (${ac(s.forestHa)})  ${pct(s.forestHa, s.parcelHa)}`);
            row('Wetland', `${ha(s.wetHa)}  (${ac(s.wetHa)})  ${pct(s.wetHa, s.parcelHa)}`);
            row('Non-forest', `${ha(s.nonHa)}  (${ac(s.nonHa)})  ${pct(s.nonHa, s.parcelHa)}`);

            if (parcel) {
                heading('Property');
                propertyRows(parcel).forEach(([l, v]) => row(l, v || '—'));
            }

            heading('Net merchantable volume');
            row('Total', `${U.fmt(s.totalM3, 0)} m³  (${U.fmt(s.totalCords, 1)} cords)`);
            row('Per area, whole parcel', perArea(s.m3PerHaParcel, s.cordsPerAcParcel));
            row('Per area, forested part', perArea(s.m3PerHaForest, s.cordsPerAcForest));

            if (s.species.length) {
                heading('Volume by species');
                s.species.forEach(sp => row(`${sp.name} (${U.fmt(sp.share * 100, 0)}%)`,
                    `${U.fmt(sp.m3, 0)} m³  (${U.fmt(sp.cords, 1)} cords)`));
            }

            heading('Stand averages (forested part)');
            metricRows(s.metrics).forEach(([l, v]) => row(l, v));

            const msgs = [...new Set(s.errors)].concat(s.notes);
            if (msgs.length) {
                heading('Notes');
                msgs.forEach(n => row('•', n));
            }

            ensure(60);
            y += 12;
            pdf.setFont('helvetica', 'normal').setFontSize(8).setTextColor(148, 163, 184);
            const method = plain(document.querySelector('.report-method').textContent)
                + ' Unofficial; data from the Government of New Brunswick and Service New Brunswick.';
            pdf.text(pdf.splitTextToSize(method, W - M * 2), M, y);

            const name = (parcel && parcel.Pan ? 'PAN_' + parcel.Pan : 'drawn_area').replace(/[^\w-]+/g, '_');
            pdf.save(`nbtimbermap_${name}.pdf`);
        } catch (e) {
            console.error('PDF export failed', e);
            U.showToast('The PDF could not be made. Please try again.');
        } finally {
            document.body.classList.remove('exporting');
            btn.disabled = false;
            btn.textContent = 'Export PDF';
        }
    }

    return { init, showLoading, setStep, showError, render, open, close, isOpen };
})();
