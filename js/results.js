/* STAnly – design result tables, beam detail drawing and printable calculation report. */
(function (root) {
  'use strict';
  const SQ = (root.SQ = root.SQ || {});
  const M = SQ.model;

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const f1 = (x) => (x === undefined || x === null || !isFinite(x) ? '–' : Math.abs(x) < 0.05 ? '0.0' : (+x).toFixed(1));
  const f0 = (x) => (x === undefined || x === null || !isFinite(x) ? '–' : Math.round(x).toString());
  const pill = (ok, txt) => `<span class="pill ${ok ? 'ok' : 'bad'}">${txt || (ok ? 'OK' : 'FAIL')}</span>`;

  function codeName(code) { return code === 'EC2' ? 'EN 1992-1-1 (Eurocode 2)' : code === 'ACI318' ? 'ACI 318-19 (SI)' : 'BS 8110-1:1997'; }

  function beamRows(project, an, floor, clickable) {
    const rows = [];
    const beams = M.onFloor(project.beams, floor.id).sort((a, b) => a.mark - b.mark);
    for (const b of beams) {
      const r = an.beams[b.id], d = an.design.beams[b.id];
      const lab = `${M.label(project, b)}`;
      const name = clickable ? `<span class="link" data-beam="${b.id}">${esc(lab)}</span>` : esc(lab);
      if (!r || r.error || !d) {
        rows.push(`<tr><td>${name}</td><td>${b.b}x${b.h}</td><td colspan="9">${esc((r && r.error) || 'Not analysed')}</td><td>${pill(false)}</td></tr>`);
        continue;
      }
      d.spans.forEach((s, i) => {
        rows.push(`<tr>
          ${i === 0 ? `<td rowspan="${d.spans.length}">${name}</td><td rowspan="${d.spans.length}">${b.b}x${b.h}</td>` : ''}
          <td>${s.index}${s.type === 'cantilever' ? ' (cant.)' : ''}<br><small>${esc(s.from)}–${esc(s.to)}</small></td>
          <td class="num">${s.length.toFixed(2)}</td>
          <td class="num">${f1(s.MhogL)}</td><td class="num">${f1(s.Msag)}</td><td class="num">${f1(s.MhogR)}</td>
          <td class="num">${f1(Math.max(s.VL, s.VR))}</td>
          <td>${s.topL.bars.text}${s.topR.bars.text !== s.topL.bars.text ? ` / ${s.topR.bars.text}` : ''}</td>
          <td>${s.bot.bars.text}</td><td>${s.links.text}</td>
          <td>${pill(s.ok)}${s.notes.length ? `<ul class="msgs">${s.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}</td>
        </tr>`);
      });
    }
    return rows.join('');
  }

  function renderResults(app, el) {
    const p = app.project, an = app.analysis;
    if (!an) {
      el.innerHTML = `<div class="empty-results">No results yet.<br>Build the model in the Plan tab, then run <b>Analysis → Analyse &amp; Design</b> (F5).<br><br><button class="btn primary" id="run-now">Analyse &amp; Design now</button></div>`;
      el.querySelector('#run-now').onclick = () => app.runAnalysis();
      return;
    }
    const s = an.summary;
    const floors = M.floorsSorted(p).reverse();
    let h = `<div class="results">
      <h2>Analysis &amp; Design Results</h2>
      ${app.stale ? '<p class="pill warn">The model has changed since this analysis – re-run (F5) to update.</p>' : ''}
      <div class="cards">
        <div class="card"><div class="v">${s.members}</div><div class="l">Members designed</div></div>
        <div class="card"><div class="v" style="color:#6fe08a">${s.ok}</div><div class="l">Pass</div></div>
        <div class="card"><div class="v" style="color:${s.fail ? '#ff8f88' : '#6fe08a'}">${s.fail}</div><div class="l">Fail / error</div></div>
        <div class="card"><div class="v">${esc(p.settings.grade)}</div><div class="l">${codeName(an.code)}</div></div>
        <div class="card"><div class="v">${esc(an.factors.ulsText)}</div><div class="l">${an.frame ? `3D frame · ${an.frame.combos.length} combinations` : 'ULS combination (pattern loaded)'}${an.customFormulas.length ? ` · ${an.customFormulas.length} custom formula(s)` : ''}</div></div>
      </div>
      <div><button class="btn" id="btn-report">Open printable report</button></div>`;
    if (an.errors.length || an.warnings.length) {
      h += `<h3>Messages</h3><ul class="msgs">${an.errors.map((m) => `<li class="err">${esc(m)}</li>`).join('')}${an.warnings.map((m) => `<li class="warn">${esc(m)}</li>`).join('')}</ul>`;
    }
    if (an.frame) h += `<h3>3D frame analysis</h3>${frameBlock(an)}`;
    if (an.seismic) h += `<h3>Seismic analysis – ${an.seismic.code === 'EC8' ? 'EN 1998-1 (EC8)' : 'ASCE 7-22'}</h3>${seismicBlock(an)}`;
    for (const f of floors) {
      h += `<h3>${esc(f.name)} – beams (${esc(f.beamPrefix)}), level ${(+f.level).toFixed(2)} m</h3>
      <table class="rt"><tr><th>Beam</th><th>Size</th><th>Span</th><th>L (m)</th><th>M left kNm</th><th>M span kNm</th><th>M right kNm</th><th>V max kN</th><th>Top bars</th><th>Bottom bars</th><th>Links</th><th>Status</th></tr>
      ${beamRows(p, an, f, true) || '<tr><td colspan="12">No beams</td></tr>'}</table>`;
      const slabs = M.onFloor(p.slabs, f.id).sort((a, b) => a.mark - b.mark);
      if (slabs.length) {
        h += `<table class="rt"><tr><th>Slab</th><th>h (mm)</th><th>lx × ly (m)</th><th>Type</th><th>n ULS kN/m²</th><th>msx kNm/m</th><th>msy kNm/m</th><th>Short span bars</th><th>Long span bars</th><th>L/d (allow)</th><th>Status</th></tr>
        ${slabs.map((sl) => { const d = an.design.slabs[sl.id]; if (!d) return ''; return `<tr><td>${M.label(p, sl)}</td><td>${sl.thk}</td><td>${(d.lx / 1000).toFixed(2)} × ${(d.ly / 1000).toFixed(2)}</td><td>${d.twoWay ? 'Two-way' : 'One-way'}</td><td class="num">${f1(d.n)}</td><td class="num">${f1(d.msx)}</td><td class="num">${f1(d.msy)}</td><td>${d.short.bars.text}</td><td>${d.long.bars.text}</td><td class="num">${f1(d.defl.ratio)} (${f1(d.defl.allow)})</td><td>${pill(d.ok)}${d.notes.map((n) => `<div class="msgs">${esc(n)}</div>`).join('')}</td></tr>`; }).join('')}</table>`;
      }
      const cols = M.onFloor(p.columns, f.id).sort((a, b) => a.mark - b.mark);
      if (cols.length) {
        const bx = cols.some((c) => an.design.columns[c.id] && an.design.columns[c.id].method === 'biaxial');
        h += `<table class="rt"><tr><th>Column (below ${esc(f.name)})</th><th>Location</th><th>Size</th><th>Height (m)</th><th>Dead load Gk (kN)</th><th>Live load Qk (kN)</th><th>N ULS kN</th>${bx ? '<th>M<sub>x</sub> max kNm</th><th>M<sub>y</sub> max kNm</th><th>Utilisation (N+M<sub>x</sub>+M<sub>y</sub>)</th><th>Governing combination</th>' : ''}<th>As req mm²</th><th>Main bars</th><th>Links</th><th>Status</th></tr>
        ${cols.map((c) => { const d = an.design.columns[c.id]; if (!d) return ''; return `<tr><td>${M.label(p, c)}</td><td>${M.gridRef(p, c)}</td><td>${c.b}x${c.h}</td><td class="num">${d.height.toFixed(2)}</td><td class="num">${f1(d.G)}</td><td class="num">${f1(d.Q)}</td><td class="num">${f1(d.N)}</td>${bx ? (d.method === 'biaxial' ? columnRowsBiaxial(d) : '<td></td><td></td><td></td><td></td>') : ''}<td class="num">${f0(Math.max(d.Areq, d.Amin))}</td><td>${d.bars.text}</td><td>${d.links}</td><td>${pill(d.ok)}${d.notes.map((n) => `<div class="msgs">${esc(n)}</div>`).join('')}</td></tr>`; }).join('')}</table>`;
      }
    }
    const fm = an.foundations.some((f) => f.method === 'frame');
    h += `<h3>Foundation reactions &amp; pad footing sizes (allowable bearing ${p.settings.bearing} kPa)</h3>
      <table class="rt"><tr><th>Column</th><th>Location</th><th>Dead load Gk (kN)</th><th>Live load Qk (kN)</th><th>Service kN</th><th>ULS kN</th>${fm ? '<th>M<sub>x</sub> / M<sub>y</sub> ULS kNm</th><th>H<sub>x</sub> / H<sub>y</sub> ULS kN</th>' : ''}<th>Area req m²</th><th>Pad size</th></tr>
      ${an.foundations.map((f) => `<tr><td>${esc(f.label)}</td><td>${M.gridRef(p, f)}</td><td class="num">${f1(f.G)}</td><td class="num">${f1(f.Q)}</td><td class="num">${f1(f.service)}</td><td class="num">${f1(f.ult)}</td>${fm ? `<td class="num">${f1(f.Mx)} / ${f1(f.My)}</td><td class="num">${f1(f.Hx)} / ${f1(f.Hy)}</td>` : ''}<td class="num">${f.area.toFixed(2)}</td><td>${f.side.toFixed(1)} × ${f.side.toFixed(1)} m</td></tr>`).join('')}</table>
      <p style="color:#93a0b4">Results are for preliminary design. All output must be checked and certified by a qualified structural engineer.</p></div>`;
    el.innerHTML = h;
    el.querySelectorAll('[data-beam]').forEach((n) => (n.onclick = () => app.showBeamDetail(n.dataset.beam)));
    el.querySelector('#btn-report').onclick = () => openReport(app);
  }


  // ---------------------------------------------------------- 3D frame & seismic blocks (screen + report)
  const cls = (print) => (print ? '' : ' class="rt"');
  function frameBlock(an, print) {
    const fr = an.frame;
    if (!fr) return '';
    const types = {};
    for (const c of fr.combos) types[c.type] = (types[c.type] || 0) + 1;
    const err = (a, b) => (Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a)) ? 'balanced' : `difference ${f1(a - b)} kN`);
    return `<table${cls(print)}><tr><th>Model</th><td>3D space frame, 6 DOF per node: ${fr.nodes} nodes, ${fr.members} members (beams split at column and beam junctions). Sparse skyline LDLᵀ solver.</td></tr>
      <tr><th>Applied vs reactions</th><td>Dead Gk ${f1(fr.applied.G)} kN → reactions ${f1(fr.reactions.G)} kN (${err(fr.applied.G, fr.reactions.G)}); live Qk ${f1(fr.applied.Q)} kN → ${f1(fr.reactions.Q)} kN (${err(fr.applied.Q, fr.reactions.Q)})</td></tr>
      <tr><th>Combinations</th><td>${Object.entries(types).map(([t, n]) => `${n} × ${esc(t)}`).join(', ')} – beams and columns are designed for the envelope of all ultimate and seismic combinations; deflections use the service combination.</td></tr>
      <tr><th>Combination list</th><td style="font-size:11px">${fr.combos.map((c) => esc(c.name)).join('<br>')}</td></tr></table>`;
  }

  function spectrumSVG(curve, print) {
    if (!curve || !curve.length) return '';
    const W = 360, H = 150, ml = 36, mb = 22, Tm = curve[curve.length - 1][0], Sm = Math.max(...curve.map((c) => c[1])) * 1.1 || 1;
    const X = (t) => ml + ((W - ml - 8) * t) / Tm, Y = (v) => H - mb - ((H - mb - 8) * v) / Sm;
    const ink = print ? '#222' : '#c9d3e0', line = print ? '#1f5fbf' : '#2bd4c0';
    const ticks = [0, 1, 2, 3, 4].filter((t) => t <= Tm);
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="background:${print ? '#fff' : '#0d1219'}">
      <path d="M${ml} 8V${H - mb}H${W - 8}" stroke="${ink}" fill="none"/>
      ${ticks.map((t) => `<text x="${X(t)}" y="${H - 6}" font-size="9" fill="${ink}" text-anchor="middle">${t}</text>`).join('')}
      <text x="${ml + 6}" y="14" font-size="9" fill="${ink}">S<tspan font-size="7" dy="2">d</tspan><tspan dy="-2"> (g)</tspan></text>
      <text x="${W - 10}" y="${H - mb - 4}" font-size="9" fill="${ink}" text-anchor="end">T (s)</text>
      <text x="${ml - 3}" y="${Y(Sm / 1.1) + 3}" font-size="9" fill="${ink}" text-anchor="end">${(Sm / 1.1).toFixed(2)}</text>
      <polyline fill="none" stroke="${line}" stroke-width="1.8" points="${curve.map(([t, v]) => `${X(t).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}"/></svg>`;
  }

  function seismicBlock(an, print) {
    const S = an.seismic;
    if (!S) return '';
    const dirs = Object.keys(S.lateral);
    const pct = (x) => (100 * x).toFixed(1);
    let h = `<p>${esc(S.spectrum.description)} · method: <b>${S.method === 'RSA' ? 'response spectrum (CQC), ' + S.nModes + ' modes' : 'equivalent lateral force'}</b> · seismic mass ${f1(S.totalMass)} t (weight ${f0(S.totalWeight)} kN)</p>
      <div style="display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start">${spectrumSVG(S.curve, print)}
      <table${cls(print)} style="width:auto"><tr><th>Spectrum parameter</th><th>Value</th></tr>${Object.entries(S.spectrum.params || {}).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${typeof v === 'number' ? +v.toFixed(4) : esc(String(v))}</td></tr>`).join('')}</table></div>`;
    if (S.modal && S.modal.length) {
      h += `<h4>Modal analysis (cracked stiffness, rigid diaphragms)</h4><table${cls(print)}><tr><th>Mode</th><th>T (s)</th><th>f (Hz)</th><th>U<sub>X</sub> %</th><th>U<sub>Y</sub> %</th><th>ΣU<sub>X</sub> %</th><th>ΣU<sub>Y</sub> %</th></tr>
        ${S.modal.map((m) => `<tr><td>${m.mode}</td><td class="num">${m.T.toFixed(3)}</td><td class="num">${m.f.toFixed(3)}</td><td class="num">${pct(m.UX)}</td><td class="num">${pct(m.UY)}</td><td class="num">${pct(m.sumUX)}</td><td class="num">${pct(m.sumUY)}</td></tr>`).join('')}</table>`;
    }
    h += `<h4>Base shear</h4><table${cls(print)}><tr><th>Direction</th><th>T used (s)</th><th>S<sub>d</sub>(T) / C<sub>s</sub></th><th>Lateral force / ELF V (kN)</th><th>RSA V (kN)</th><th>Scale</th><th>Design V (kN)</th><th>V / W</th></tr>
      ${dirs.map((d) => { const L = S.lateral[d], R = S.rsa[d]; const V = R ? R.baseShear : L.baseShear; return `<tr><td>${d}</td><td class="num">${L.T.toFixed(3)}</td><td class="num">${L.coefficient.toFixed(4)}</td><td class="num">${f1(L.baseShear)}</td><td class="num">${R ? f1(R.baseShear / R.scale) : '–'}</td><td class="num">${R ? R.scale.toFixed(3) : '–'}</td><td class="num"><b>${f1(V)}</b></td><td class="num">${pct(V / S.totalWeight)} %</td></tr>`; }).join('')}</table>`;
    h += `<h4>Storey forces (lateral force distribution)</h4><table${cls(print)}><tr><th>Level z (m)</th><th>Storey h (m)</th><th>Mass (t)</th>${dirs.map((d) => `<th>F<sub>${d}</sub> (kN)</th>`).join('')}</tr>
      ${S.lateral[dirs[0]].storeys.map((st, i) => `<tr><td class="num">${st.z.toFixed(2)}</td><td class="num">${st.h.toFixed(2)}</td><td class="num">${f1(st.mass)}</td>${dirs.map((d) => `<td class="num">${f1(S.lateral[d].storeys[i].F)}</td>`).join('')}</tr>`).join('')}</table>`;
    h += `<h4>Inter-storey drift and P-Δ (θ) – amplification ${+S.amplification.toFixed(3)}, limit ${S.limit}</h4><table${cls(print)}><tr><th>Direction</th><th>Storey (m)</th><th>h (m)</th><th>Drift (mm)</th><th>Drift ratio</th><th>Limit</th><th>θ</th><th>Status</th></tr>
      ${dirs.flatMap((d) => S.drift[d].map((r) => { const dr = d === 'X' ? r.driftX : r.driftY, ra = d === 'X' ? r.ratioX : r.ratioY; const thOk = r.theta <= 0.1; return `<tr><td>${d}</td><td>${r.zBottom.toFixed(2)} → ${r.zTop.toFixed(2)}</td><td class="num">${r.height.toFixed(2)}</td><td class="num">${(dr * 1000).toFixed(2)}</td><td class="num">${ra.toFixed(5)}</td><td class="num">${r.limit}</td><td class="num">${r.theta.toFixed(3)}</td><td>${print ? (r.ok && thOk ? 'OK' : r.ok ? 'θ > 0.1 – P-Δ' : 'FAIL') : pill(r.ok, r.ok && !thOk ? 'θ > 0.1' : undefined)}</td></tr>`; })).join('')}</table>`;
    if (S.notes && S.notes.length) h += `<p class="${print ? 'meta' : ''}" style="color:#93a0b4">${S.notes.map(esc).join(' · ')}</p>`;
    return h;
  }

  function columnRowsBiaxial(d) {
    return `<td class="num">${f1(d.MxMax)}</td><td class="num">${f1(d.MyMax)}</td><td class="num">${isFinite(d.utilization) ? d.utilization.toFixed(2) : '–'}</td><td style="font-size:11px">${esc(d.governing.combo || '')}${d.governing.end ? ` (${esc(d.governing.end)})` : ''}<br>N ${f1(d.governing.N)}, M<sub>x</sub> ${f1(d.governing.Mx)}, M<sub>y</sub> ${f1(d.governing.My)}</td>`;
  }

  // ---------------------------------------------------------- beam detail SVG
  function beamDetailSVG(project, beam, res, des, width = 980) {
    const L = res.L, pad = 60, W = width - 2 * pad;
    const X = (x) => pad + (x / L) * W;
    const st = res.stations;
    let svg = '';
    const txt = (x, y, s, o = {}) => `<text x="${x}" y="${y}" fill="${o.c || '#d8dee9'}" font-size="${o.s || 11}" text-anchor="${o.a || 'middle'}" font-family="Segoe UI, sans-serif" ${o.w ? `font-weight="${o.w}"` : ''}>${esc(s)}</text>`;
    // elevation
    let y = 30;
    svg += txt(pad, 18, `${M.label(project, beam)} (${beam.b}x${beam.h}) – elevation`, { a: 'start', s: 13, w: 600, c: '#bfe9e3' });
    const top = y + 30, bot = top + 34;
    svg += `<rect x="${X(0)}" y="${top}" width="${W}" height="${bot - top}" fill="#2a3341" stroke="#93a0b4"/>`;
    res.supportInfo.forEach((s) => {
      const x = X(s.s / 1000);
      svg += s.kind === 'column'
        ? `<rect x="${x - 8}" y="${bot}" width="16" height="26" fill="#cfd8e3"/>`
        : `<path d="M${x} ${bot} l-9 16 h18 z" fill="#e7a33e"/>`;
      svg += txt(x, bot + 40, s.kind === 'column' ? M.label(project, M.findMember(project, s.ref) || { type: 'column', mark: '?' }) : `on ${M.label(project, M.findMember(project, s.ref))}`, { s: 10, c: '#93a0b4' });
    });
    des.spans.forEach((s, i) => {
      const reg = res.regions[i];
      const x0 = X(reg.x0), x1 = X(reg.x1), xm = (x0 + x1) / 2;
      svg += `<line x1="${x0 + 4}" y1="${top + 6}" x2="${x0 + (x1 - x0) * 0.3}" y2="${top + 6}" stroke="#ff7b72" stroke-width="2.5"/>`;
      svg += `<line x1="${x1 - (x1 - x0) * 0.3}" y1="${top + 6}" x2="${x1 - 4}" y2="${top + 6}" stroke="#ff7b72" stroke-width="2.5"/>`;
      svg += `<line x1="${x0 + 4}" y1="${bot - 6}" x2="${x1 - 4}" y2="${bot - 6}" stroke="#6fd3c6" stroke-width="2.5"/>`;
      svg += txt(x0 + 6, top - 8, s.topL.bars.text, { a: 'start', c: '#ff9a92' });
      svg += txt(x1 - 6, top - 8, s.topR.bars.text, { a: 'end', c: '#ff9a92' });
      svg += txt(xm, bot + 56, `${s.bot.bars.text} bottom · ${s.links.text}`, { c: '#8fe3d6' });
      svg += txt(xm, bot + 70, `span ${s.index}: ${s.length.toFixed(2)} m ${s.ok ? '✓' : '✗'}`, { c: s.ok ? '#6fe08a' : '#ff8f88', s: 10 });
    });
    // section cut marks A-A, B-B ... (heavy tick + letter above and below the beam)
    for (const c of SQ.design.beamSections(project, beam, des, res)) {
      const x = Math.min(X(L) - 3, Math.max(X(0) + 3, X(c.x)));
      svg += `<line x1="${x}" y1="${top - 26}" x2="${x}" y2="${top - 12}" stroke="#f2c200" stroke-width="2.5"/><line x1="${x}" y1="${bot + 12}" x2="${x}" y2="${bot + 26}" stroke="#f2c200" stroke-width="2.5"/>`;
      svg += `<line x1="${x}" y1="${top - 12}" x2="${x}" y2="${bot + 12}" stroke="#f2c200" stroke-width="0.8" stroke-dasharray="4 3"/>`;
      svg += `<path d="M${x} ${top - 26} h8 M${x} ${bot + 26} h8" stroke="#f2c200" stroke-width="2.5"/>`;
      svg += txt(x + 12, top - 22, c.mark, { a: 'start', c: '#f2c200', w: 700, s: 12 }) + txt(x + 12, bot + 32, c.mark, { a: 'start', c: '#f2c200', w: 700, s: 12 });
    }
    y = bot + 90;

    const diagram = (title, arrMax, arrMin, unit, invert, y0, hgt, colA, colB) => {
      const mx = Math.max(1e-6, ...arrMax.map(Math.abs), ...arrMin.map(Math.abs));
      const Y = (v) => y0 + hgt / 2 + (invert ? 1 : -1) * (v / mx) * (hgt / 2 - 12);
      let g = txt(pad, y0 - 6, title, { a: 'start', s: 12, w: 600, c: '#bfe9e3' });
      g += `<line x1="${X(0)}" y1="${Y(0)}" x2="${X(L)}" y2="${Y(0)}" stroke="#5b6577"/>`;
      const path = (arr) => arr.map((v, i) => `${i ? 'L' : 'M'}${X(st.x[i]).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ');
      const area = (arr, col) => `<path d="${path(arr)} L${X(L)} ${Y(0)} L${X(0)} ${Y(0)} Z" fill="${col}" fill-opacity="0.18" stroke="none"/><path d="${path(arr)}" fill="none" stroke="${col}" stroke-width="1.6"/>`;
      g += area(arrMax, colA) + area(arrMin, colB);
      // label extremes
      const lab = (arr, pick) => {
        let k = 0;
        arr.forEach((v, i) => { if (pick(v, arr[k])) k = i; });
        if (Math.abs(arr[k]) < 0.05) return '';
        const yy = Y(arr[k]);
        return txt(X(st.x[k]), yy + (yy > Y(0) ? 14 : -6), `${arr[k].toFixed(1)} ${unit}`, { s: 10 });
      };
      g += lab(arrMax, (a, b) => a > b) + lab(arrMin, (a, b) => a < b);
      return g;
    };
    svg += diagram('Bending moment envelope (kNm, sagging plotted below)', st.Mmax, st.Mmin, 'kNm', true, y, 170, '#6fd3c6', '#ff7b72');
    y += 190;
    svg += diagram('Shear force envelope (kN)', st.Vmax, st.Vmin, 'kN', false, y, 150, '#e7a33e', '#9cc0ff');
    y += 160;
    return `<svg width="${width}" height="${y}" viewBox="0 0 ${width} ${y}">${svg}</svg>`;
  }

  /** Cross-section drawing "SECTION A-A": outline, link, bars in layers, dimensions and bar labels. */
  function sectionSVG(sec, st, opts = {}) {
    const ink = opts.ink || '#d8dee9', con = opts.concrete || '#2a3341', linkC = opts.link || '#8fe3d6';
    const topC = opts.topColor || '#ff9a92', botC = opts.botColor || '#6fd3c6', mute = opts.muted || '#93a0b4';
    const b = sec.b, h = sec.h;
    const sc = Math.min(150 / h, 110 / b);
    const W = b * sc, H = h * sc, ox = 46, oy = 38;
    const cv = st.cover * sc, ld = Math.max(1.5, st.linkDia * sc);
    const t = (x, y, s, o = {}) => `<text x="${x}" y="${y}" fill="${o.c || ink}" font-size="${o.s || 11}" text-anchor="${o.a || 'middle'}" font-family="Segoe UI, sans-serif" ${o.w ? `font-weight="${o.w}"` : ''} ${o.rot ? `transform="rotate(${o.rot} ${x} ${y})"` : ''}>${esc(s)}</text>`;
    let g = `<rect x="${ox}" y="${oy}" width="${W}" height="${H}" fill="${con}" stroke="${ink}" stroke-width="1.2"/>`;
    // link (rounded rectangle at cover)
    g += `<rect x="${ox + cv + ld / 2}" y="${oy + cv + ld / 2}" width="${W - 2 * cv - ld}" height="${H - 2 * cv - ld}" rx="${ld * 1.5}" fill="none" stroke="${linkC}" stroke-width="${ld}"/>`;
    const drawBars = (bars, layers, fromTop, col) => {
      if (!bars || !bars.n) return '';
      let o = '';
      const r = Math.max(2.2, (bars.dia / 2) * sc);
      const gapV = Math.max(bars.dia, 25) * sc;
      layers.forEach((n, li) => {
        const inner = W - 2 * (cv + ld) - 2 * r;
        const yy = fromTop ? oy + cv + ld + r + li * (2 * r + gapV) : oy + H - cv - ld - r - li * (2 * r + gapV);
        for (let i = 0; i < n; i++) {
          const xx = n === 1 ? ox + W / 2 : ox + cv + ld + r + (inner * i) / (n - 1);
          o += `<circle cx="${xx.toFixed(1)}" cy="${yy.toFixed(1)}" r="${r.toFixed(1)}" fill="${col}"/>`;
        }
      });
      return o;
    };
    g += drawBars(sec.top, sec.topLayers, true, topC) + drawBars(sec.bot, sec.botLayers, false, botC);
    // dimensions
    const dy = oy + H + 14;
    g += `<path d="M${ox} ${dy} H${ox + W} M${ox} ${dy - 4} v8 M${ox + W} ${dy - 4} v8" stroke="${mute}"/>` + t(ox + W / 2, dy + 13, b, { c: mute, s: 10 });
    const dx = ox - 14;
    g += `<path d="M${dx} ${oy} V${oy + H} M${dx - 4} ${oy} h8 M${dx - 4} ${oy + H} h8" stroke="${mute}"/>` + t(dx - 6, oy + H / 2, h, { c: mute, s: 10, rot: -90 });
    // bar and link labels
    const lx = ox + W + 10;
    g += `<path d="M${ox + W - cv - 6} ${oy + cv + 8} L${lx - 2} ${oy + 8}" stroke="${topC}" stroke-width="0.8"/>` + t(lx, oy + 12, `${sec.top ? sec.top.text : ''}${sec.top && sec.top.hanger ? ' (hanger)' : ''}`, { a: 'start', c: topC });
    g += `<path d="M${ox + W - cv - 6} ${oy + H - cv - 8} L${lx - 2} ${oy + H - 8}" stroke="${botC}" stroke-width="0.8"/>` + t(lx, oy + H - 4, sec.bot ? sec.bot.text : '', { a: 'start', c: botC });
    g += t(lx, oy + H / 2 + 4, sec.links ? sec.links.text : '', { a: 'start', c: linkC });
    // title
    g += t(ox + W / 2, 16, `SECTION ${sec.mark}-${sec.mark}`, { w: 700, s: 13 });
    g += `<line x1="${ox + W / 2 - 48}" y1="20" x2="${ox + W / 2 + 48}" y2="20" stroke="${ink}"/>`;
    g += t(ox + W / 2, oy + H + 44, sec.where, { c: mute, s: 10 });
    const width = ox + W + 110, height = oy + H + 54;
    return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${g}</svg>`;
  }

  function sectionsRow(project, beam, des, res, opts) {
    return SQ.design.beamSections(project, beam, des, res).map((c) => sectionSVG(c, project.settings, opts)).join('');
  }

  function beamDetailHTML(app, beamId) {
    const p = app.project, beam = M.findMember(p, beamId);
    const res = app.analysis.beams[beamId], des = app.analysis.design.beams[beamId];
    if (!res || res.error || !des) return `<p>${esc((res && res.error) || 'No result for this beam.')}</p>`;
    let h = `<div class="detail">${beamDetailSVG(p, beam, res, des)}
      <h4 style="margin:12px 0 6px">Beam sections (cut marks shown on the elevation)</h4>
      <div class="row">${sectionsRow(p, beam, des, res)}</div>`;
    if (res.method === 'frame') h += `<p style="color:#93a0b4;margin:8px 0 0">Moments and shears: 3D frame envelope of ${(app.analysis.frame || { combos: [] }).combos.length} combinations (${res.frameInfo.segments} frame segment(s)). Max torsion ${f1(res.frameInfo.Tmax)} kNm, axial ${f1(res.frameInfo.Ncompression)} kN compression / ${f1(res.frameInfo.Ntension)} kN tension. Loads table below shows the characteristic loads; the diagram envelope is from the frame.</p>`;
    h += `${spanCalcTable(des, app.analysis.code)}
      <h4 style="margin:12px 0 4px">Loads on this beam – dead load (Gk) and live load (Qk)</h4>${loadTable(res, app.analysis.factors)}</div>`;
    return h;
  }

  function spanCalcTable(des, code) {
    const s0 = des.spans[0], aci = s0 && s0.defl.basis === 'L/h';
    const kp = aci ? `K<sub>TC</sub> = ${s0.bot.Kp.toFixed(3)}` : `K' = ${+SQ.formula.calc('Klimit', {}).toFixed(3)}`;
    const dl = aci ? 'L/h' : 'L/d';
    return `<table class="rt" style="margin-top:10px"><tr><th>Span</th><th>Position</th><th>M kNm</th><th>K (${kp})</th><th>z mm</th><th>As req mm²</th><th>Bars (As prov)</th><th>V kN</th><th>f<sub>v</sub> N/mm²</th><th>f<sub>vc</sub> N/mm²</th><th>Links</th><th>${dl} (allow)</th></tr>
      ${des.spans.map((s) => [['Left support', s.topL, s.shearL], ['Midspan', s.bot, null], ['Right support', s.topR, s.shearR]].map(([pos, f, sh], k) => `<tr>${k === 0 ? `<td rowspan="3">${s.index}<br>d = ${Math.round(des.d)}</td>` : ''}<td>${pos}</td><td class="num">${f1(f.M)}</td><td class="num">${f.K.toFixed(3)}</td><td class="num">${f0(f.z)}</td><td class="num">${f0(f.req)}</td><td>${f.bars.text} (${f0(f.bars.area)})</td><td class="num">${sh ? f1(sh.V) : ''}</td><td class="num">${sh ? sh.fv.toFixed(2) : ''}</td><td class="num">${sh ? sh.fvc.toFixed(2) : ''}</td><td>${sh ? sh.links.text : ''}</td>${k === 0 ? `<td rowspan="3" class="num">${f1(s.defl.ratio)}<br>(${f1(s.defl.allow)})</td>` : ''}</tr>`).join('')).join('')}</table>`;
  }

  /** Loads on a beam grouped into Dead load (Gk) and Live load (Qk), with the calculation behind each. */
  function loadTable(res, factors) {
    const groups = { G: { title: 'Dead load (Gk)', rows: [], total: 0 }, Q: { title: 'Live load (Qk)', rows: [], total: 0 } };
    // merge the pieces of one source (a slab edge is split into several segments)
    const bySrc = new Map();
    for (const d of res.loads.dist) {
      const k = `${d.cat}|${d.src}|${d.calc || ''}`;
      const e = bySrc.get(k) || { cat: d.cat, src: d.src, calc: d.calc, a: Infinity, b: -Infinity, peak: 0, total: 0 };
      e.a = Math.min(e.a, d.a); e.b = Math.max(e.b, d.b);
      e.peak = Math.max(e.peak, d.wa, d.wb);
      e.total += ((d.wa + d.wb) / 2) * ((d.b - d.a) / 1000);
      bySrc.set(k, e);
    }
    for (const e of bySrc.values()) {
      if (!groups[e.cat]) continue;
      groups[e.cat].rows.push(`<tr><td>${esc(e.src)}</td><td>Distributed</td><td class="num">${(e.a / 1000).toFixed(2)} – ${(e.b / 1000).toFixed(2)} m</td><td class="num">${e.peak.toFixed(2)} kN/m</td><td class="num">${e.total.toFixed(2)}</td><td class="calc">${esc(e.calc || '')}</td></tr>`);
      groups[e.cat].total += e.total;
    }
    for (const pl of res.loads.points) {
      if (Math.abs(pl.P) < 1e-6 || !groups[pl.cat]) continue;
      groups[pl.cat].rows.push(`<tr><td>${esc(pl.src)}</td><td>Point</td><td class="num">${(pl.s / 1000).toFixed(2)} m</td><td class="num">${pl.P.toFixed(2)} kN</td><td class="num">${pl.P.toFixed(2)}</td><td class="calc">${esc(pl.calc || '')}</td></tr>`);
      groups[pl.cat].total += pl.P;
    }
    let h = '<table class="rt loads"><tr><th>Load</th><th>Type</th><th>Position</th><th>Intensity (max)</th><th>Total kN</th><th>Calculation</th></tr>';
    for (const g of [groups.G, groups.Q]) {
      h += `<tr class="grp"><td colspan="6"><b>${g.title}</b></td></tr>${g.rows.join('') || '<tr><td colspan="6">none</td></tr>'}`;
      h += `<tr class="sum"><td colspan="4">Total ${g.title}</td><td class="num"><b>${g.total.toFixed(2)}</b></td><td></td></tr>`;
    }
    if (factors) {
      const ult = factors.gMax * groups.G.total + factors.q * groups.Q.total;
      h += `<tr class="sum"><td colspan="4">Total ultimate load = ${esc(factors.ulsText)} = ${factors.gMax} × ${groups.G.total.toFixed(2)} + ${factors.q} × ${groups.Q.total.toFixed(2)}</td><td class="num"><b>${ult.toFixed(2)}</b></td><td class="calc">All spans loaded. Pattern loading uses ${esc(factors.minText)} on unloaded spans.</td></tr>`;
    }
    return h + '</table>';
  }

  /** Every formula in use, flagging those the user changed. */
  function formulaTable(project) {
    const F = SQ.formula;
    F.use(project);
    const code = F.codeKey(project.settings.code);
    const rows = F.CATALOG.filter((f) => !f.codes || f.codes.includes(code)).map((f) => {
      const custom = F.isCustom(f.key);
      return `<tr><td>${esc(f.group)}</td><td>${esc(f.label)}${f.unit ? ` (${esc(f.unit)})` : ''}</td><td><code>${esc(F.exprFor(f.key))}</code>${custom ? ` <span class="bad">USER-MODIFIED</span><br><small>Code default: <code>${esc(F.defaultFor(f.key, code))}</code></small>` : ''}</td></tr>`;
    });
    return `<table><tr><th>Group</th><th>Quantity</th><th>Formula used</th></tr>${rows.join('')}</table>`;
  }

  // ---------------------------------------------------------- report
  function openReport(app) {
    const p = app.project, an = app.analysis;
    if (!an) return;
    const st = p.settings, floors = M.floorsSorted(p).reverse();
    let body = `<h1>${esc(p.name)} – Structural Calculation Report</h1>
      <p class="meta">Generated by STAnly on ${new Date().toLocaleString()} · Design code: ${codeName(an.code)}</p>
      <h2>1. Design basis</h2>
      <table><tr><th>Concrete</th><td>${esc(st.grade)} (f<sub>cu</sub> = ${an.grade.fcu}, f<sub>ck</sub> = ${an.grade.fck} N/mm²), density ${st.concreteDensity} kN/m³</td></tr>
      <tr><th>Reinforcement</th><td>Main f<sub>y</sub> = ${st.fy} N/mm², links f<sub>yv</sub> = ${st.fyv} N/mm²</td></tr>
      <tr><th>Cover / links</th><td>${st.cover} mm nominal cover, ${st.linkDia} mm links</td></tr>
      <tr><th>Load combinations</th><td>Ultimate, loaded span: <b>${esc(an.factors.ulsText)}</b><br>Ultimate, unloaded span (pattern loading): <b>${esc(an.factors.minText)}</b><br>Service: <b>${esc(an.factors.slsText)}</b><br>Gk = dead (permanent) load, Qk = live (imposed) load</td></tr>
      <tr><th>Brick wall load</th><td>${st.wallLoad} kN/m² of wall height</td></tr>
      <tr><th>Slab load distribution</th><td>45° yield-line (two-way, l<sub>y</sub>/l<sub>x</sub> ≤ 2) or to long edges (one-way)</td></tr>
      <tr><th>Soil bearing</th><td>${st.bearing} kPa allowable</td></tr>
      <tr><th>Analysis</th><td>${an.frame ? `3D space frame (${st.baseFixity === 'pinned' ? 'pinned' : 'fixed'} column bases, beam torsion factor ${st.beamTorsion})` : 'Continuous beams with pattern loading; column load take-down'}${an.seismic ? `; seismic to ${an.seismic.code === 'EC8' ? 'EN 1998-1' : 'ASCE 7-22'}` : ''}</td></tr></table>
      <h3>Formulas used in this calculation</h3>
      ${an.customFormulas.length ? `<p class="bad">${an.customFormulas.length} formula(s) were changed by the user from the code default. Check them.</p>` : '<p class="meta">All formulas are the code defaults.</p>'}
      ${formulaTable(p)}
      <p class="meta">Shear symbols: f<sub>v</sub> = V/(b·d) design shear stress, f<sub>vc</sub> = concrete shear stress, f<sub>v,max</sub> = maximum shear stress (N/mm²).</p>
      <h2>2. Floors</h2><table><tr><th>Floor</th><th>Beam prefix</th><th>Level (m)</th><th>Beams</th><th>Columns</th><th>Slabs</th></tr>
      ${floors.map((f) => `<tr><td>${esc(f.name)}</td><td>${esc(f.beamPrefix)}</td><td>${(+f.level).toFixed(2)}</td><td>${M.onFloor(p.beams, f.id).length}</td><td>${M.onFloor(p.columns, f.id).length}</td><td>${M.onFloor(p.slabs, f.id).length}</td></tr>`).join('')}</table>`;
    if (an.errors.length || an.warnings.length) body += `<h2>Messages</h2><ul>${[...an.errors, ...an.warnings].map((m) => `<li>${esc(m)}</li>`).join('')}</ul>`;
    let sec = 3;
    if (an.frame) body += `<h2>${sec++}. 3D frame analysis</h2>${frameBlock(an, true)}`;
    if (an.seismic) body += `<h2>${sec++}. Seismic analysis – ${an.seismic.code === 'EC8' ? 'EN 1998-1 (EC8)' : 'ASCE 7-22'}</h2>${seismicBlock(an, true)}`;
    for (const f of floors) {
      const beams = M.onFloor(p.beams, f.id).sort((a, b) => a.mark - b.mark);
      if (!beams.length) continue;
      body += `<h2>${sec++}. Beam design – ${esc(f.name)}</h2>`;
      for (const b of beams) {
        const res = an.beams[b.id], des = an.design.beams[b.id];
        body += `<h3>${M.label(p, b)} (${b.b} x ${b.h}) ${M.gridRef(p, b.p1)} → ${M.gridRef(p, b.p2)} ${des ? (des.ok ? '<span class="ok">OK</span>' : '<span class="bad">FAIL</span>') : ''}</h3>`;
        if (!res || res.error || !des) { body += `<p class="bad">${esc((res && res.error) || 'Not analysed')}</p>`; continue; }
        body += beamDetailSVG(p, b, res, des, 760).replace(/fill="#d8dee9"/g, 'fill="#222"').replace(/#bfe9e3/g, '#124').replace(/#0d1219/g, '#fff').replace(/#2a3341/g, '#e8edf2');
        body += `<div class="secrow">${sectionsRow(p, b, des, res, { ink: '#222', concrete: '#eef1f4', link: '#0a7d70', topColor: '#c0392b', botColor: '#1f5fbf', muted: '#666' })}</div>`;
        body += `<h4>Loads – dead load (Gk) and live load (Qk)</h4>${loadTable(res, an.factors)}<h4>Design</h4>`;
        body += spanCalcTable(des, an.code);
        const notes = des.spans.flatMap((s) => s.notes);
        if (notes.length) body += `<ul>${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`;
      }
    }
    body += `<h2>${sec++}. Slab design</h2><table><tr><th>Slab</th><th>h</th><th>lx×ly m</th><th>Type</th><th>Dead Gk kN/m²</th><th>Live Qk kN/m²</th><th>n = ${esc(an.factors.ulsText)} kN/m²</th><th>αsx/αsy</th><th>msx/msy kNm/m</th><th>As req x/y</th><th>Bars x/y</th><th>L/d (allow)</th><th></th></tr>`;
    for (const s of p.slabs) {
      const d = an.design.slabs[s.id];
      if (!d) continue;
      body += `<tr><td>${M.label(p, s)}</td><td>${s.thk}</td><td>${(d.lx / 1000).toFixed(2)}×${(d.ly / 1000).toFixed(2)}</td><td>${d.twoWay ? '2-way' : '1-way'}</td><td>${d.nG.toFixed(2)}</td><td>${d.nQ.toFixed(2)}</td><td>${d.n.toFixed(2)}</td><td>${d.ax.toFixed(3)}/${d.ay.toFixed(3)}</td><td>${d.msx.toFixed(1)}/${d.msy.toFixed(1)}</td><td>${f0(d.short.req)}/${f0(d.long.req)}</td><td>${d.short.bars.text} / ${d.long.bars.text}</td><td>${d.defl.ratio.toFixed(1)} (${d.defl.allow.toFixed(1)})</td><td>${d.ok ? 'OK' : 'FAIL'}</td></tr>`;
    }
    const bxR = Object.values(an.design.columns).some((d) => d.method === 'biaxial');
    body += `</table><h2>${sec++}. Column design (${bxR ? 'N + biaxial bending, strain compatibility' : 'axial, braced'})</h2><table><tr><th>Floor</th><th>Column</th><th>Location</th><th>Size</th><th>H m</th><th>Dead load Gk (kN)</th><th>Live load Qk (kN)</th><th>N ULS kN</th>${bxR ? '<th>M<sub>x</sub> max</th><th>M<sub>y</sub> max</th><th>Util.</th><th>Governing</th>' : ''}<th>As req</th><th>Bars</th><th>Links</th><th>Slenderness</th><th></th></tr>`;
    for (const f of floors) for (const c of M.onFloor(p.columns, f.id).sort((a, b) => a.mark - b.mark)) {
      const d = an.design.columns[c.id];
      if (!d) continue;
      body += `<tr><td>${esc(f.name)}</td><td>${M.label(p, c)}</td><td>${M.gridRef(p, c)}</td><td>${c.b}x${c.h}</td><td>${d.height.toFixed(2)}</td><td>${f1(d.G)}</td><td>${f1(d.Q)}</td><td>${f1(d.N)}</td>${bxR ? (d.method === 'biaxial' ? columnRowsBiaxial(d) : '<td></td><td></td><td></td><td></td>') : ''}<td>${f0(Math.max(d.Areq, d.Amin))}</td><td>${d.bars.text}</td><td>${d.links}</td><td>${d.slenderness.toFixed(1)} / ${d.slenderLimit}</td><td>${d.ok ? 'OK' : 'FAIL'}</td></tr>`;
    }
    body += `</table><h2>${sec++}. Foundation reactions</h2><table><tr><th>Column</th><th>Location</th><th>Dead load Gk (kN)</th><th>Live load Qk (kN)</th><th>Service kN</th><th>ULS kN</th>${an.frame ? '<th>M<sub>x</sub>/M<sub>y</sub> kNm</th><th>H<sub>x</sub>/H<sub>y</sub> kN</th>' : ''}<th>Pad footing</th></tr>
      ${an.foundations.map((f) => `<tr><td>${esc(f.label)}</td><td>${M.gridRef(p, f)}</td><td>${f1(f.G)}</td><td>${f1(f.Q)}</td><td>${f1(f.service)}</td><td>${f1(f.ult)}</td>${an.frame ? `<td>${f1(f.Mx)} / ${f1(f.My)}</td><td>${f1(f.Hx)} / ${f1(f.Hy)}</td>` : ''}<td>${f.side.toFixed(1)} × ${f.side.toFixed(1)} m</td></tr>`).join('')}</table>
      <p class="meta">This report is produced for preliminary design. All results must be verified by a qualified structural engineer before construction.</p>`;
    let w = null;
    try { w = window.open('', '_blank'); } catch (e) { w = null; }
    if (!w) {
      // pop-ups blocked (e.g. embedded viewer): show the report inside the app instead
      SQ.ui.modal('Calculation report', `<div class="report-inline">${body}</div>`, [['Close', null, true]], { width: 1000 });
      return;
    }
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(p.name)} – report</title><style>
      body{font-family:Segoe UI,Arial,sans-serif;color:#222;margin:30px auto;max-width:900px;font-size:12px}
      h1{font-size:22px} h2{font-size:16px;border-bottom:2px solid #2bb3a3;padding-bottom:3px;margin-top:28px} h3{font-size:13px;margin:18px 0 6px}
      table{border-collapse:collapse;width:100%;margin:6px 0} th,td{border:1px solid #bbb;padding:3px 6px;text-align:left;vertical-align:top} th{background:#eef4f3}
      .meta{color:#666} .ok{color:#18802e;font-weight:bold} .bad{color:#c22;font-weight:bold} svg{background:#fff;border:1px solid #ccc;max-width:100%}
      .loads .grp td{background:#f3f6f8} .loads .sum td{background:#fafafa} .calc{color:#555;font-size:11px} code{font-size:11px} .secrow{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0} .secrow svg{border:none} .bar{position:sticky;top:0;background:#fff;padding:6px 0;border-bottom:1px solid #ddd} @media print{.bar{display:none}}
    </style></head><body><div class="bar"><button onclick="print()">Print / Save as PDF</button></div>${body}</body></html>`);
    w.document.close();
  }

  SQ.results = { renderResults, beamDetailHTML, openReport, esc };
})(typeof window !== 'undefined' ? window : globalThis);
