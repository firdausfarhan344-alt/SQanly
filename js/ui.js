/* STAnly – menus, toolbar, project explorer, object viewer (property grid) and dialogs. */
(function (root) {
  'use strict';
  const SQ = (root.SQ = root.SQ || {});
  const M = SQ.model;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const $ = (sel, el = document) => el.querySelector(sel);

  const ICON = {
    select: '<path d="M4 3l12 7-5 1.5L8.5 17z" fill="currentColor"/>',
    beam: '<rect x="2" y="8" width="16" height="4" fill="currentColor"/><circle cx="2.5" cy="10" r="2" fill="#f2c200"/><circle cx="17.5" cy="10" r="2" fill="#f2c200"/>',
    column: '<rect x="6" y="6" width="8" height="8" fill="currentColor"/><path d="M10 1v4M10 15v4M1 10h4M15 10h4" stroke="currentColor"/>',
    slab: '<rect x="2" y="3" width="16" height="14" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M5 10h10M5 10l2-2M5 10l2 2M15 10l-2-2M15 10l-2 2" stroke="currentColor"/>',
    delete: '<path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="2.2"/>',
    grid: '<path d="M6 2v16M14 2v16M2 6h16M2 14h16" stroke="currentColor" stroke-dasharray="3 1.5"/>',
    floors: '<path d="M2 15h16M2 10h16M2 5h16" stroke="currentColor" stroke-width="2"/>',
    fit: '<path d="M2 7V2h5M13 2h5v5M18 13v5h-5M7 18H2v-5" stroke="currentColor" stroke-width="1.8" fill="none"/>',
    undo: '<path d="M7 5L3 9l4 4M3 9h9a5 5 0 010 10H9" stroke="currentColor" stroke-width="1.8" fill="none"/>',
    redo: '<path d="M13 5l4 4-4 4M17 9H8a5 5 0 000 10h3" stroke="currentColor" stroke-width="1.8" fill="none"/>',
    run: '<path d="M5 3l12 7-12 7z" fill="currentColor"/>',
    marks: '<path d="M3 5h4M3 10h8M3 15h12" stroke="currentColor" stroke-width="2"/><text x="14" y="8" font-size="7" fill="currentColor">1</text>',
    report: '<path d="M4 2h9l3 3v13H4z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7 8h6M7 11h6M7 14h4" stroke="currentColor"/>',
    settings: '<circle cx="10" cy="10" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10 1v3M10 16v3M1 10h3M16 10h3M3.6 3.6l2.1 2.1M14.3 14.3l2.1 2.1M3.6 16.4l2.1-2.1M14.3 5.7l2.1-2.1" stroke="currentColor" stroke-width="1.6"/>',
    fx: '<text x="10" y="14.5" text-anchor="middle" font-size="12" font-style="italic" font-family="Georgia,serif" fill="currentColor">fx</text>',
    cad: '<path d="M3 17L17 3M3 3h6M3 3v6M17 17h-6M17 17v-6" stroke="currentColor" stroke-width="1.8" fill="none"/>',
    quake: '<path d="M1 10h3l2-6 3 12 3-9 2 5 2-2h3" stroke="currentColor" stroke-width="1.7" fill="none"/>',
    auto: '<rect x="3" y="3" width="5" height="5" fill="currentColor"/><rect x="12" y="12" width="5" height="5" fill="currentColor"/><path d="M8 8l4 4" stroke="currentColor"/>',
  };
  const svg = (name) => `<svg viewBox="0 0 20 20">${ICON[name] || ''}</svg>`;

  // ------------------------------------------------------------- menus
  function buildMenus(app) {
    const menus = [
      ['File', [
        ['New project', () => app.newProject(), 'Ctrl+N'], ['Open…', () => app.openFile(), 'Ctrl+O'], ['Save as file', () => app.saveFile(), 'Ctrl+S'], '-',
        ['Export to AutoCAD (DXF)…', () => dxfDialog(app), 'Ctrl+E'], '-',
        ['Load sample project', () => app.loadSample()], ['Project name…', () => projectNameDialog(app)], '-', ['Print calculation report', () => app.openReport()],
      ]],
      ['Edit', [
        ['Undo', () => app.undoAction(), 'Ctrl+Z'], ['Redo', () => app.redoAction(), 'Ctrl+Y'], '-',
        ['Select all on floor', () => app.selectAll(), 'Ctrl+A'], ['Delete selected', () => app.deleteSelected(), 'Del'], '-',
        ['Copy floor layout to…', () => copyFloorDialog(app)],
        ['Rearrange beam marks', () => app.rearrange('beam')], ['Rearrange column marks', () => app.rearrange('column')], ['Rearrange slab marks', () => app.rearrange('slab')],
      ]],
      ['View', [
        ['Plan view', () => app.setView('plan')], ['3D view', () => app.setView('3d')], ['Design results', () => app.setView('results')], '-',
        ['Zoom to fit', () => app.plan.fit(), 'F'], ['Zoom in', () => app.plan.zoom(1.25), '+'], ['Zoom out', () => app.plan.zoom(0.8), '−'], '-',
        ['Toggle labels', () => app.toggle('labels')], ['Toggle dimensions', () => app.toggle('dims')], ['Toggle slabs', () => app.toggle('slabs')], ['Toggle design overlay', () => app.toggle('results')],
      ]],
      ['Input', [
        ['Grid lines…', () => gridDialog(app)], ['Floors…', () => floorsDialog(app)], '-',
        ['Beam ▸ Add beam', () => app.setTool('beam'), 'B'], ['Column ▸ Add column', () => app.setTool('column'), 'C'], ['Slab ▸ Add slab', () => app.setTool('slab'), 'S'], '-',
        ['Auto columns at beam ends', () => app.autoColumns()], ['Auto slabs in all panels', () => app.autoSlabs()],
      ]],
      ['Setting', [['Design code & materials…', () => settingsDialog(app)], ['Default sizes & loads…', () => settingsDialog(app, 'defaults')], ['Analysis method…', () => settingsDialog(app, 'analysis')], ['Seismic (EC8 / ASCE 7)…', () => seismicDialog(app)], ['Edit formulas…', () => formulaDialog(app)]]],
      ['Analysis', [['Analyse & design all', () => app.runAnalysis(), 'F5'], '-', ['Seismic parameters…', () => seismicDialog(app)]]],
      ['Design Result', [
        ['Results tables', () => app.setView('results')], ['Beam detail (selected beam)', () => app.detailSelected()], ['Calculation report', () => app.openReport()],
      ]],
      ['Help', [['Quick guide', () => helpDialog()], ['Diagnostics (save & export test)…', () => diagnosticsDialog(app)], ['About STAnly', () => aboutDialog()]]],
    ];
    const bar = $('#menubar');
    bar.innerHTML = '';
    let openMenu = null;
    const close = () => { if (openMenu) openMenu.classList.remove('open'); openMenu = null; };
    for (const [title, items] of menus) {
      const m = document.createElement('div');
      m.className = 'menu';
      m.innerHTML = `<div class="menu-title">${title}</div><div class="menu-items"></div>`;
      const list = m.querySelector('.menu-items');
      list.addEventListener('mousedown', (e) => e.stopPropagation());
      for (const it of items) {
        if (it === '-') { list.insertAdjacentHTML('beforeend', '<div class="menu-sep"></div>'); continue; }
        const [label, fn, key] = it;
        const d = document.createElement('div');
        d.className = 'menu-item';
        d.innerHTML = `<span>${label}</span><span class="key">${key || ''}</span>`;
        d.onclick = (e) => { e.stopPropagation(); close(); fn(); };
        list.appendChild(d);
      }
      m.querySelector('.menu-title').onmousedown = (e) => {
        e.stopPropagation();
        if (openMenu === m) return close();
        close(); m.classList.add('open'); openMenu = m;
      };
      m.onmouseenter = () => { if (openMenu && openMenu !== m) { close(); m.classList.add('open'); openMenu = m; } };
      bar.appendChild(m);
    }
    document.addEventListener('mousedown', close);
  }

  // ------------------------------------------------------------- toolbar
  function buildToolbar(app) {
    const tb = $('#toolbar');
    const items = [
      ['tool', 'select', 'Select', 'Select / edit (V)'],
      ['tool', 'beam', 'Beam', 'Add beam: click grid point to grid point (B)'],
      ['tool', 'column', 'Column', 'Add column at a grid point (C)'],
      ['tool', 'slab', 'Slab', 'Add slab: click inside a panel bounded by beams (S)'],
      ['tool', 'delete', 'Delete', 'Click members to delete'],
      '-',
      ['cmd', 'grid', 'Grids', 'Edit grid lines', () => gridDialog(app)],
      ['cmd', 'floors', 'Floors', 'Edit floors and levels', () => floorsDialog(app)],
      ['cmd', 'auto', 'Auto', 'Auto columns at beam ends + slabs in panels', () => { app.autoColumns(); app.autoSlabs(); }],
      ['cmd', 'marks', 'Marks', 'Rearrange beam marks', () => app.rearrange('beam')],
      '-',
      ['cmd', 'undo', '', 'Undo (Ctrl+Z)', () => app.undoAction()],
      ['cmd', 'redo', '', 'Redo (Ctrl+Y)', () => app.redoAction()],
      ['cmd', 'fit', '', 'Zoom to fit (F)', () => app.plan.fit()],
      '-',
      'floor',
      '-',
      ['cmd', 'settings', 'Code', 'Design code & materials', () => settingsDialog(app)],
      ['cmd', 'quake', 'Seismic', 'Seismic analysis – EC8 / MS EN 1998 or ASCE 7', () => seismicDialog(app)],
      ['cmd', 'fx', 'Formulas', 'Edit design formulas manually (special cases)', () => formulaDialog(app)],
      ['run', 'run', 'Analyse & Design', 'Run analysis and design (F5)', () => app.runAnalysis()],
      ['cmd', 'report', 'Report', 'Printable calculation report', () => app.openReport()],
      ['cmd', 'cad', 'DXF', 'Export drawings to AutoCAD (DXF)', () => dxfDialog(app)],
    ];
    tb.innerHTML = '';
    for (const it of items) {
      if (it === '-') { tb.insertAdjacentHTML('beforeend', '<div class="tb-sep"></div>'); continue; }
      if (it === 'floor') {
        const s = document.createElement('select');
        s.className = 'tb-select'; s.id = 'floor-select'; s.title = 'Current floor (PgUp / PgDn)';
        s.onchange = () => app.setFloor(s.value);
        tb.appendChild(s);
        continue;
      }
      const [kind, icon, label, title, fn] = it;
      const b = document.createElement('button');
      b.className = 'tb-btn' + (kind === 'run' ? ' primary' : '');
      b.title = title;
      b.innerHTML = svg(icon) + (label ? `<span>${label}</span>` : '');
      if (kind === 'tool') { b.dataset.tool = icon; b.onclick = () => app.setTool(icon); }
      else b.onclick = fn;
      tb.appendChild(b);
    }
  }

  function syncToolbar(app) {
    document.querySelectorAll('.tb-btn[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === app.tool));
    const s = $('#floor-select');
    if (s) {
      s.innerHTML = M.floorsSorted(app.project).reverse().map((f) => `<option value="${f.id}">${esc(f.name)} (${esc(f.beamPrefix)})</option>`).join('');
      s.value = app.floorId;
    }
  }

  // ------------------------------------------------------------- explorer
  function renderExplorer(app) {
    const p = app.project;
    const el = $('#explorer');
    const floors = M.floorsSorted(p).reverse();
    const count = (list, f) => list.filter((m) => m.floorId === f.id).length;
    el.innerHTML = `<ul class="tree">
      <li><div class="tree-node" data-act="name"><span class="ico">▣</span><b>${esc(p.name)}</b></div>
        <ul>
          ${floors.map((f) => `<li><div class="tree-node ${f.id === app.floorId && app.view === 'plan' ? 'current' : ''}" data-floor="${f.id}"><span class="ico">▤</span>${esc(f.beamPrefix)} – ${esc(f.name)}<span class="count">${count(p.beams, f)}B ${count(p.columns, f)}C ${count(p.slabs, f)}S</span></div></li>`).join('')}
          <li><div class="tree-node ${app.view === '3d' ? 'current' : ''}" data-view="3d"><span class="ico">◈</span>3D model</div></li>
          <li><div class="tree-node ${app.view === 'results' ? 'current' : ''}" data-view="results"><span class="ico">✔</span>Design results${app.analysis ? `<span class="count">${app.analysis.summary.fail ? app.analysis.summary.fail + ' fail' : 'all OK'}</span>` : ''}</div></li>
          <li><div class="tree-node" data-act="found"><span class="ico">▦</span>Foundation<span class="count">${app.analysis ? app.analysis.foundations.length + ' pads' : ''}</span></div></li>
        </ul></li></ul>`;
    el.querySelectorAll('[data-floor]').forEach((n) => (n.onclick = () => { app.setFloor(n.dataset.floor); app.setView('plan'); }));
    el.querySelectorAll('[data-view]').forEach((n) => (n.onclick = () => app.setView(n.dataset.view)));
    $('[data-act="name"]', el).ondblclick = () => projectNameDialog(app);
    $('[data-act="found"]', el).onclick = () => {
      app.setView('results');
      setTimeout(() => { const h = [...document.querySelectorAll('#results h3')].pop(); if (h) h.scrollIntoView(); }, 30);
    };
  }

  // ------------------------------------------------------------- object viewer
  function fieldsFor(app, type) {
    const p = app.project;
    const num = (key, label, unit, help) => ({ key, label: `${label}${unit ? ` (${unit})` : ''}`, type: 'num', get: (m) => m[key], set: (m, v) => (m[key] = v), help });
    if (type === 'beam') {
      return [
        ['General', [
          { label: 'Label', type: 'ro', get: (m) => M.label(p, m) },
          { key: 'mark', label: 'Mark', type: 'int', get: (m) => m.mark, set: (m, v) => (m.mark = v), help: 'Beam number. Use Edit → Rearrange beam marks to renumber in drawing order.' },
        ]],
        ['Dimension', [num('b', 'Width', 'mm', 'Beam width (mm).'), num('h', 'Depth', 'mm', 'Beam overall depth (mm).')]],
        ['Layout', [
          { label: 'Begin', type: 'ref', get: (m) => M.gridRef(p, m.p1), set: (m, v) => (m.p1 = v), help: 'Begin point as (row,column) grid reference, e.g. (3,B), or x,y in mm.' },
          { label: 'End', type: 'ref', get: (m) => M.gridRef(p, m.p2), set: (m, v) => (m.p2 = v), help: 'End point as (row,column) grid reference, e.g. (2,B), or x,y in mm.' },
          { label: 'Length (mm)', type: 'ro', get: (m) => Math.round(M.beamLength(m)) },
        ]],
        ['Loading', [
          num('wallHeight', 'Brick wall height', 'm', `Height of brick wall sitting on this beam. Load = height × ${p.settings.wallLoad} kN/m².`),
          num('udlG', 'Extra dead UDL Gk', 'kN/m', 'Any additional permanent line load.'),
          num('udlQ', 'Extra live UDL Qk', 'kN/m', 'Any additional imposed line load.'),
        ]],
      ];
    }
    if (type === 'column') {
      return [
        ['General', [{ label: 'Label', type: 'ro', get: (m) => M.label(p, m) }, { key: 'mark', label: 'Mark', type: 'int', get: (m) => m.mark, set: (m, v) => (m.mark = v) }]],
        ['Dimension', [num('b', 'Size b (x-direction)', 'mm', 'Column dimension along the x (lettered) grid direction.'), num('h', 'Size h (y-direction)', 'mm', 'Column dimension along the y (numbered) grid direction.')]],
        ['Layout', [{ label: 'Location', type: 'ref', get: (m) => M.gridRef(p, m), set: (m, v) => { m.x = v.x; m.y = v.y; }, help: 'Grid reference e.g. (3,B) or x,y in mm.' }]],
      ];
    }
    if (type === 'slab') {
      return [
        ['General', [{ label: 'Label', type: 'ro', get: (m) => M.label(p, m) }, { key: 'mark', label: 'Mark', type: 'int', get: (m) => m.mark, set: (m, v) => (m.mark = v) }]],
        ['Dimension', [num('thk', 'Thickness', 'mm', 'Slab thickness (mm). Self weight is added automatically.')]],
        ['Loading', [num('finish', 'Finishes + services Gk', 'kN/m²', 'Screed, tiles, ceiling, services.'), num('live', 'Imposed load Qk', 'kN/m²', 'Typical: residential 1.5, office 2.5, roof 0.5–1.5.')]],
        ['Geometry', [
          { label: 'Panel', type: 'ro', get: (m) => `${M.gridRef(p, { x: m.x1, y: m.y1 })} – ${M.gridRef(p, { x: m.x2, y: m.y2 })}` },
          { label: 'lx × ly (mm)', type: 'ro', get: (m) => { const i = SQ.analysis.slabInfo(m, p.settings); return `${Math.round(i.lx)} × ${Math.round(i.ly)}`; } },
          { label: 'Spanning', type: 'ro', get: (m) => (SQ.analysis.slabInfo(m, p.settings).twoWay ? 'Two-way' : 'One-way') },
        ]],
      ];
    }
    return [];
  }

  function resultFields(app, m) {
    const an = app.analysis;
    if (!an) return [];
    const rows = [];
    if (m.type === 'beam') {
      const r = an.beams[m.id], d = an.design.beams[m.id];
      if (r && r.error) return [['Design result', [{ label: 'Status', type: 'ro', get: () => 'ERROR', cls: 'bad' }, { label: 'Reason', type: 'ro', get: () => r.error }]]];
      if (!d) return [];
      rows.push({ label: 'Status', type: 'ro', get: () => (d.ok ? 'OK' : 'FAIL'), cls: d.ok ? 'ok' : 'bad' });
      d.spans.forEach((s) => rows.push({ label: `Span ${s.index} (${s.length.toFixed(2)} m)`, type: 'ro', get: () => `T ${s.topL.bars.text}/${s.topR.bars.text} · B ${s.bot.bars.text} · ${s.links.text}` }));
      rows.push({ label: 'Detail', type: 'btn', text: 'Show BMD / SFD…', fn: () => app.showBeamDetail(m.id) });
    } else if (m.type === 'column') {
      const d = an.design.columns[m.id];
      if (!d) return [];
      rows.push({ label: 'Status', type: 'ro', get: () => (d.ok ? 'OK' : 'FAIL'), cls: d.ok ? 'ok' : 'bad' });
      rows.push({ label: 'N ultimate (kN)', type: 'ro', get: () => d.N.toFixed(1) });
      rows.push({ label: 'Main bars', type: 'ro', get: () => d.bars.text });
      rows.push({ label: 'Links', type: 'ro', get: () => d.links });
    } else if (m.type === 'slab') {
      const d = an.design.slabs[m.id];
      if (!d) return [];
      rows.push({ label: 'Status', type: 'ro', get: () => (d.ok ? 'OK' : 'FAIL'), cls: d.ok ? 'ok' : 'bad' });
      rows.push({ label: 'Short span bars', type: 'ro', get: () => d.short.bars.text });
      rows.push({ label: 'Long span bars', type: 'ro', get: () => d.long.bars.text });
    }
    return [[app.stale ? 'Design result (out of date)' : 'Design result', rows]];
  }

  function renderProps(app) {
    const el = $('#props'), help = $('#prop-help');
    const p = app.project;
    const sel = app.selection.map((id) => M.findMember(p, id)).filter(Boolean);
    help.innerHTML = '';
    if (!sel.length) {
      const f = M.floorById(p, app.floorId);
      el.innerHTML = `<table class="pg"><tr class="group"><td colspan="2">Floor: ${esc(f.name)}</td></tr>
        <tr><td>Name</td><td><input data-f="name" value="${esc(f.name)}"></td></tr>
        <tr><td>Beam prefix</td><td><input data-f="beamPrefix" value="${esc(f.beamPrefix)}"></td></tr>
        <tr><td>Slab prefix</td><td><input data-f="slabPrefix" value="${esc(f.slabPrefix)}"></td></tr>
        <tr><td>Level (m)</td><td><input data-f="level" type="number" step="0.1" value="${f.level}"></td></tr></table>
        <div class="pg-empty">Nothing selected. Click a member (Shift to add, or drag a box) to edit it here. Change several at once by selecting them together.</div>`;
      el.querySelectorAll('[data-f]').forEach((inp) => (inp.onchange = () => {
        app.checkpoint();
        f[inp.dataset.f] = inp.dataset.f === 'level' ? +inp.value : inp.value;
        app.changed();
      }));
      return;
    }
    const types = [...new Set(sel.map((m) => m.type))];
    if (types.length > 1) {
      el.innerHTML = `<div class="pg-empty"><b>${sel.length} objects selected</b> (${types.join(', ')}).<br>Press Delete to remove them, or select one type to edit properties.</div>`;
      return;
    }
    const groups = [...fieldsFor(app, types[0]), ...(sel.length === 1 ? resultFields(app, sel[0]) : [])];
    let h = `<table class="pg">${sel.length > 1 ? `<tr class="group"><td colspan="2">${sel.length} ${types[0]}s selected</td></tr>` : ''}`;
    const fields = [];
    for (const [g, list] of groups) {
      h += `<tr class="group"><td colspan="2">${g}</td></tr>`;
      for (const f of list) {
        const vals = sel.map((m) => (f.get ? f.get(m) : ''));
        const same = vals.every((v) => v === vals[0]);
        const v = same ? vals[0] : '';
        const i = fields.push(f) - 1;
        if (f.type === 'btn') h += `<tr><td>${f.label}</td><td><button class="btn" data-i="${i}" style="padding:2px 8px">${f.text}</button></td></tr>`;
        else if (f.type === 'ro' || ((f.type === 'ref' || f.key === 'mark') && sel.length > 1)) h += `<tr><td>${f.label}</td><td><input readonly class="${f.cls || ''}" value="${esc(v)}"></td></tr>`;
        else h += `<tr><td>${f.label}</td><td><input data-i="${i}" ${f.type === 'num' || f.type === 'int' ? 'type="number" step="any"' : ''} value="${esc(v)}" placeholder="${same ? '' : '(varies)'}"></td></tr>`;
      }
    }
    el.innerHTML = h + '</table>';
    el.querySelectorAll('[data-i]').forEach((inp) => {
      const f = fields[+inp.dataset.i];
      if (f.type === 'btn') { inp.onclick = f.fn; return; }
      inp.onfocus = () => (help.innerHTML = `<b>${f.label}</b><br>${f.help || ''}`);
      inp.onchange = () => {
        let v = inp.value;
        if (f.type === 'num' || f.type === 'int') {
          if (v === '' || !isFinite(+v)) return renderProps(app);
          v = f.type === 'int' ? Math.round(+v) : +v;
          if ((f.key === 'b' || f.key === 'h' || f.key === 'thk') && v <= 0) { toast('Size must be positive'); return renderProps(app); }
        } else if (f.type === 'ref') {
          v = M.parseRef(p, v);
          if (!v) { toast('Use a grid reference like (3,B) or x,y in mm'); return renderProps(app); }
        }
        app.checkpoint();
        sel.forEach((m) => f.set(m, v));
        app.changed();
      };
      inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); };
    });
  }

  // ------------------------------------------------------------- dialogs
  function modal(title, body, buttons = [['Close', null]], opts = {}) {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal" style="${opts.width ? `width:${opts.width}px` : ''}"><div class="modal-head">${title}<span class="x">×</span></div><div class="modal-body">${body}</div><div class="modal-foot"></div></div>`;
    const close = () => back.remove();
    const foot = $('.modal-foot', back);
    for (const [label, fn, primary] of buttons) {
      const b = document.createElement('button');
      b.className = 'btn' + (primary ? ' primary' : '');
      b.textContent = label;
      b.onclick = () => { if (fn && fn(back) === false) return; close(); };
      foot.appendChild(b);
    }
    $('.x', back).onclick = close;
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
    back.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); e.stopPropagation(); });
    $('#modal-root').appendChild(back);
    const first = back.querySelector('input,select');
    if (first) first.focus();
    return { el: back, close };
  }

  function confirmBox(msg) {
    return new Promise((res) => modal('Confirm', `<p>${esc(msg)}</p>`, [['No', () => res(false)], ['Yes', () => res(true), true]]));
  }

  let toastTimer;
  function toast(msg) {
    let t = $('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.style.opacity = 1; t.style.visibility = 'visible';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      t.style.opacity = 0;
      toastTimer = setTimeout(() => (t.style.visibility = 'hidden'), 350); // gone once faded: never an invisible box over the page
    }, Math.min(8000, 2600 + msg.length * 25));
  }

  function gridDialog(app) {
    const p = app.project;
    const rows = (axis) => M.sortedGrids(p)[axis].map((g, i, a) => ({ name: g.name, sp: i ? Math.round(g.pos - a[i - 1].pos) : 0 }));
    const state = { x: rows('x'), y: rows('y') };
    const table = (axis) => `<table class="edit-table"><tr><th>Name</th><th>Spacing from previous (mm)</th><th></th></tr>
      ${state[axis].map((r, i) => `<tr><td><input data-a="${axis}" data-i="${i}" data-k="name" value="${esc(r.name)}"></td><td><input data-a="${axis}" data-i="${i}" data-k="sp" type="number" value="${r.sp}" ${i === 0 ? 'disabled' : ''}></td><td><span class="del" data-a="${axis}" data-del="${i}">✕</span></td></tr>`).join('')}
      </table><button class="btn" data-add="${axis}" style="margin-top:6px">+ Add grid line</button>`;
    const body = () => `<p style="color:#93a0b4;margin-top:0">Lettered grids run left → right (x). Numbered grids run top → bottom (y). Members snap to grid intersections.</p>
      <div class="grid-cols"><div><b>X grids (A, B, C…)</b>${table('x')}</div><div><b>Y grids (1, 2, 3…)</b>${table('y')}</div></div>`;
    const m = modal('Grid lines', body(), [['Cancel', null], ['Apply', () => apply(), true]], { width: 720 });
    const wire = () => {
      const b = $('.modal-body', m.el);
      b.querySelectorAll('input[data-a]').forEach((inp) => (inp.oninput = () => { const r = state[inp.dataset.a][+inp.dataset.i]; r[inp.dataset.k] = inp.dataset.k === 'sp' ? +inp.value : inp.value; }));
      b.querySelectorAll('[data-del]').forEach((d) => (d.onclick = () => { state[d.dataset.a].splice(+d.dataset.del, 1); redraw(); }));
      b.querySelectorAll('[data-add]').forEach((d) => (d.onclick = () => {
        const a = state[d.dataset.add];
        const last = a[a.length - 1];
        const name = !last ? (d.dataset.add === 'x' ? 'A' : '1') : d.dataset.add === 'x' ? String.fromCharCode(last.name.charCodeAt(0) + 1) : String((parseInt(last.name, 10) || a.length) + 1);
        a.push({ name, sp: a.length ? 3000 : 0 });
        redraw();
      }));
    };
    const redraw = () => { $('.modal-body', m.el).innerHTML = body(); wire(); };
    wire();
    const apply = () => {
      for (const axis of ['x', 'y']) {
        const names = state[axis].map((r) => r.name.trim());
        if (names.some((n) => !n) || new Set(names).size !== names.length) { toast(`Grid names must be unique and not empty (${axis.toUpperCase()} grids)`); return false; }
        if (state[axis].slice(1).some((r) => !(r.sp > 0))) { toast('Spacings must be positive'); return false; }
      }
      app.checkpoint();
      const oldX = M.sortedGrids(p).x, oldY = M.sortedGrids(p).y;
      p.grids.x = M.gridsFromSpacing(state.x.map((r) => r.name.trim()), state.x.slice(1).map((r) => r.sp));
      p.grids.y = M.gridsFromSpacing(state.y.map((r) => r.name.trim()), state.y.slice(1).map((r) => r.sp));
      moveMembersWithGrids(p, oldX, oldY);
      app.changed();
      app.plan.fit();
    };
  }

  /** Members sitting on a grid line move with it when grid spacings are edited (matched by name). */
  function moveMembersWithGrids(p, oldX, oldY) {
    const map = (old, now, v) => {
      const g = old.find((o) => Math.abs(o.pos - v) <= M.TOL);
      if (!g) return v;
      const n = now.find((o) => o.name === g.name);
      return n ? n.pos : v;
    };
    const mx = (v) => map(oldX, p.grids.x, v), my = (v) => map(oldY, p.grids.y, v);
    for (const b of p.beams) { b.p1 = { x: mx(b.p1.x), y: my(b.p1.y) }; b.p2 = { x: mx(b.p2.x), y: my(b.p2.y) }; }
    for (const c of p.columns) { c.x = mx(c.x); c.y = my(c.y); }
    for (const s of p.slabs) { s.x1 = mx(s.x1); s.x2 = mx(s.x2); s.y1 = my(s.y1); s.y2 = my(s.y2); }
  }

  function floorsDialog(app) {
    const p = app.project;
    const state = M.floorsSorted(p).reverse().map((f) => ({ ...f }));
    const body = () => `<p style="color:#93a0b4;margin-top:0">Highest floor first. Columns on a floor run from the floor below (or the foundation level) up to that floor.</p>
      <table class="edit-table"><tr><th>Floor name</th><th>Beam prefix</th><th>Slab prefix</th><th>Level (m)</th><th></th></tr>
      ${state.map((f, i) => `<tr><td><input data-i="${i}" data-k="name" value="${esc(f.name)}"></td><td><input data-i="${i}" data-k="beamPrefix" value="${esc(f.beamPrefix)}"></td><td><input data-i="${i}" data-k="slabPrefix" value="${esc(f.slabPrefix)}"></td><td><input data-i="${i}" data-k="level" type="number" step="0.1" value="${f.level}"></td><td><span class="del" data-del="${i}">✕</span></td></tr>`).join('')}
      </table><button class="btn" id="add-floor" style="margin-top:6px">+ Add floor on top</button>`;
    const m = modal('Floors', body(), [['Cancel', null], ['Apply', () => apply(), true]], { width: 680 });
    const wire = () => {
      const b = $('.modal-body', m.el);
      b.querySelectorAll('input[data-i]').forEach((inp) => (inp.oninput = () => { state[+inp.dataset.i][inp.dataset.k] = inp.dataset.k === 'level' ? +inp.value : inp.value; }));
      b.querySelectorAll('[data-del]').forEach((d) => (d.onclick = () => { if (state.length > 1) { state.splice(+d.dataset.del, 1); redraw(); } }));
      $('#add-floor', b).onclick = () => {
        const top = state[0];
        let n = 1;
        while (p.floors.some((f) => f.id === 'F' + n) || state.some((f) => f.id === 'F' + n)) n++;
        state.unshift({ id: 'F' + n, name: `Floor ${state.length}`, beamPrefix: `${state.length}b`, slabPrefix: `${state.length}s`, level: +(top.level + 3.3).toFixed(2) });
        redraw();
      };
    };
    const redraw = () => { $('.modal-body', m.el).innerHTML = body(); wire(); };
    wire();
    const apply = () => {
      if (new Set(state.map((f) => f.level)).size !== state.length) { toast('Each floor needs a different level'); return false; }
      app.checkpoint();
      const keep = new Set(state.map((f) => f.id));
      const removed = p.floors.filter((f) => !keep.has(f.id)).map((f) => f.id);
      M.deleteMembers(p, [...p.beams, ...p.columns, ...p.slabs].filter((m) => removed.includes(m.floorId)).map((m) => m.id));
      p.floors = state.map((f) => ({ id: f.id, name: f.name, beamPrefix: f.beamPrefix, slabPrefix: f.slabPrefix, level: +f.level }));
      if (!keep.has(app.floorId)) app.floorId = p.floors[0].id;
      app.changed();
    };
  }

  function settingsDialog(app, focus) {
    const s = app.project.settings;
    const inp = (k, step = 'any') => `<input data-k="${k}" type="number" step="${step}" value="${s[k]}">`;
    const body = `<div class="form">
      <div class="sub">Design code & materials</div>
      <label>Design code</label><select data-k="code"><option value="BS8110" ${s.code === 'BS8110' ? 'selected' : ''}>BS 8110-1:1997</option><option value="EC2" ${s.code === 'EC2' ? 'selected' : ''}>Eurocode 2 (EN 1992-1-1)</option><option value="ACI318" ${s.code === 'ACI318' ? 'selected' : ''}>ACI 318-19</option></select>
      <label>Concrete grade</label><select data-k="grade">${M.GRADES.map((g) => `<option ${g.name === s.grade ? 'selected' : ''}>${g.name}</option>`).join('')}</select>
      <label>Main bar yield fy (N/mm²)</label>${inp('fy')}
      <label>Link yield fyv (N/mm²)</label>${inp('fyv')}
      <label>Nominal cover (mm)</label>${inp('cover')}
      <label>Link diameter (mm)</label>${inp('linkDia')}
      <label>Max aggregate size (mm)</label>${inp('aggSize')}
      <label>Concrete modulus Ec (kN/mm²)</label>${inp('Ec')}
      <div class="sub" id="analysis">Analysis</div>
      <label>Analysis method</label><select data-k="analysisMethod"><option value="frame" ${s.analysisMethod === 'frame' ? 'selected' : ''}>3D space frame (beams + columns, pattern loads)</option><option value="2d" ${s.analysisMethod !== 'frame' ? 'selected' : ''}>Continuous beams + column load take-down</option></select>
      <label>Column base fixity</label><select data-k="baseFixity"><option value="fixed" ${s.baseFixity !== 'pinned' ? 'selected' : ''}>Fixed</option><option value="pinned" ${s.baseFixity === 'pinned' ? 'selected' : ''}>Pinned</option></select>
      <label>Beam torsional stiffness factor</label>${inp('beamTorsion')}
      <label>EC2 αcc (column check)</label>${inp('ec2AlphaCC')}
      <div class="sub" id="defaults">Loads</div>
      <label>Concrete density (kN/m³)</label>${inp('concreteDensity')}
      <label>Brick wall load (kN/m² of height)</label>${inp('wallLoad')}
      <label>Soil bearing capacity (kPa)</label>${inp('bearing')}
      <label>Foundation level (m)</label>${inp('foundationLevel')}
      <div class="sub">Defaults for new members</div>
      <label>Beam width × depth (mm)</label><div style="display:flex;gap:6px">${inp('beamB')}${inp('beamH')}</div>
      <label>Column b × h (mm)</label><div style="display:flex;gap:6px">${inp('colB')}${inp('colH')}</div>
      <label>Slab thickness (mm)</label>${inp('slabThk')}
      <label>Slab finishes Gk (kN/m²)</label>${inp('slabFinish')}
      <label>Slab imposed Qk (kN/m²)</label>${inp('slabLive')}
    </div>`;
    const m = modal('Design settings', body, [['Cancel', null], ['Apply', (el) => {
      app.checkpoint();
      el.querySelectorAll('[data-k]').forEach((i) => { s[i.dataset.k] = i.tagName === 'SELECT' ? i.value : +i.value; });
      app.changed();
      toast('Settings updated – re-run analysis (F5)');
    }, true]], { width: 620 });
    if (focus) setTimeout(() => { const t = $('#' + focus, m.el); if (t) t.scrollIntoView(); }, 0);
  }

  /** Seismic parameters (EC8 / MS EN 1998-1 or ASCE 7-22). Needs the 3D frame analysis. */
  function seismicDialog(app) {
    const s = app.project.settings, z = s.seismic;
    const num = (k, step = 'any', ph = '') => `<input data-z="${k}" type="number" step="${step}" value="${z[k] === '' || z[k] === undefined ? '' : z[k]}" placeholder="${ph}">`;
    const sel = (k, opts) => `<select data-z="${k}">${opts.map(([v, t]) => `<option value="${v}" ${String(z[k]) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    const body = `<div class="form">
      <div class="sub">General</div>
      <label>Include seismic actions</label>${sel('enabled', [['false', 'No'], ['true', 'Yes']])}
      <label>Code</label>${sel('code', [['EC8', 'EN 1998-1 / MS EN 1998-1 (EC8)'], ['ASCE7', 'ASCE 7-22']])}
      <label>Method</label>${sel('method', [['RSA', 'Response spectrum (modal, CQC)'], ['ELF', 'Equivalent lateral force only']])}
      <label>Accidental eccentricity (× plan dimension)</label>${num('eccentricity')}
      <label>Cracked stiffness – beams / columns</label><div style="display:flex;gap:6px">${num('crackedBeam')}${num('crackedColumn')}</div>
      <div class="sub">Eurocode 8</div>
      <label>Reference PGA a<sub>gR</sub> (g)</label>${num('agR')}
      <label>Importance factor γ<sub>I</sub></label>${num('gammaI')}
      <label>Spectrum type</label>${sel('spectrumType', [[1, 'Type 1 (Ms > 5.5)'], [2, 'Type 2 (Ms ≤ 5.5)']])}
      <label>Ground type</label>${sel('ground', ['A', 'B', 'C', 'D', 'E'].map((g) => [g, g]))}
      <label>Behaviour factor q</label>${num('q')}
      <label>Lower bound β</label>${num('beta')}
      <label>Override S / T<sub>B</sub> / T<sub>C</sub> / T<sub>D</sub> (blank = recommended)</label><div style="display:flex;gap:6px">${num('S', 'any', 'S')}${num('TB', 'any', 'TB')}${num('TC', 'any', 'TC')}${num('TD', 'any', 'TD')}</div>
      <label>ψ<sub>2</sub> (seismic combination) / ψ<sub>E</sub> (mass)</label><div style="display:flex;gap:6px">${num('psi2')}${num('psiE')}</div>
      <label>Drift: ν / limit d<sub>r</sub>ν/h</label><div style="display:flex;gap:6px">${num('nu')}${num('driftLimit')}</div>
      <div class="sub">ASCE 7</div>
      <label>S<sub>DS</sub> / S<sub>D1</sub> / S<sub>1</sub> (g)</label><div style="display:flex;gap:6px">${num('SDS')}${num('SD1')}${num('S1')}</div>
      <label>T<sub>L</sub> (s) / C<sub>t</sub></label><div style="display:flex;gap:6px">${num('TL')}${num('Ct')}</div>
      <label>R / I<sub>e</sub> / C<sub>d</sub> / ρ</label><div style="display:flex;gap:6px">${num('R')}${num('Ie')}${num('Cd')}${num('rho')}</div>
      <label>Live load in seismic mass (fraction) / drift limit Δ/h</label><div style="display:flex;gap:6px">${num('liveMass')}${num('asceDriftLimit')}</div>
    </div>
    <p style="color:#93a0b4;margin-bottom:0">Seismic actions need the 3D space-frame analysis; it is switched on automatically. Floors act as rigid diaphragms. For Malaysia (MS EN 1998-1:2015 NA) enter a<sub>gR</sub> from the national hazard map and the NA spectrum values.</p>`;
    modal('Seismic analysis', body, [['Cancel', null], ['Apply', (el) => {
      app.checkpoint();
      el.querySelectorAll('[data-z]').forEach((i) => {
        const k = i.dataset.z;
        if (k === 'enabled') z[k] = i.value === 'true';
        else if (i.tagName === 'SELECT') z[k] = k === 'spectrumType' ? +i.value : i.value;
        else z[k] = i.value === '' && ['S', 'TB', 'TC', 'TD'].includes(k) ? '' : +i.value;
      });
      if (z.enabled) s.analysisMethod = 'frame';
      app.changed();
      toast('Seismic settings updated – re-run analysis (F5)');
    }, true]], { width: 660 });
  }

  /** Formula editor: view and override the formulas used in analysis and design. */
  function formulaDialog(app) {
    const F = SQ.formula, p = app.project, st = p.settings;
    const code = F.codeKey(st.code);
    const saved = (st.formulas && st.formulas[code]) || {};
    const list = F.CATALOG.filter((f) => !f.codes || f.codes.includes(code));
    let lastGroup = '';
    const rows = list.map((f) => {
      const val = saved[f.key] !== undefined && saved[f.key] !== '' ? saved[f.key] : F.defaultFor(f.key, code);
      let head = '';
      if (f.group !== lastGroup) { lastGroup = f.group; head = `<tr class="fx-group"><td colspan="3">${esc(f.group)}</td></tr>`; }
      const vars = f.vars.map((v) => `<b>${esc(v.name)}</b> = ${esc(v.desc)}${v.unit ? ` (${esc(v.unit)})` : ''}`).join(' · ') || 'no variables – enter a number';
      return `${head}<tr data-key="${f.key}">
        <td style="width:30%">${esc(f.label)}${f.unit ? ` <span class="fx-vars">[${esc(f.unit)}]</span>` : ''}</td>
        <td><input class="fx" spellcheck="false" value="${esc(val)}"><div class="fx-vars">${vars}</div><div class="fx-msg"></div>
          <div class="fx-vars">Code default: <code>${esc(F.defaultFor(f.key, code))}</code></div></td>
        <td style="width:60px"><button class="btn fx-reset" title="Reset to the code default">Reset</button></td></tr>`;
    }).join('');
    const body = `<p style="margin-top:0;color:#93a0b4">Formulas for <b>${code === 'EC2' ? 'Eurocode 2' : code === 'ACI318' ? 'ACI 318-19' : 'BS 8110'}</b>. Change a formula for a special case; the report lists every formula used and marks the changed ones.
      Allowed: + − × / ^, brackets, numbers and the functions ${Object.keys(F.FUNCS).join(', ')}. Use * for multiply (e.g. <code>1.4*Gk + 1.6*Qk</code>).</p>
      <p class="pill warn" style="display:inline-block">Custom formulas are your responsibility. Check them against the code before use.</p>
      <table class="fx-table">${rows}</table>`;
    const check = (tr) => {
      const key = tr.dataset.key, inp = $('.fx', tr), msg = $('.fx-msg', tr);
      const expr = inp.value.trim();
      const err = expr ? F.validate(key, expr) : 'Enter a formula';
      inp.classList.toggle('bad', !!err);
      inp.classList.toggle('custom', !err && expr !== F.defaultFor(key, code));
      if (err) { msg.className = 'fx-msg fx-err'; msg.textContent = err; }
      else {
        const v = F.preview(key, expr);
        msg.className = 'fx-msg fx-ok';
        msg.textContent = isFinite(v) ? `OK – example result with typical values: ${+v.toPrecision(4)}` : 'OK';
      }
      return !err;
    };
    const m = modal('Edit formulas', body, [
      ['Reset all to code', (el) => { el.querySelectorAll('tr[data-key]').forEach((tr) => { $('.fx', tr).value = F.defaultFor(tr.dataset.key, code); check(tr); }); return false; }],
      ['Cancel', null],
      ['Apply', (el) => {
        const trs = [...el.querySelectorAll('tr[data-key]')];
        if (!trs.every(check)) { toast('Fix the formulas marked in red first'); return false; }
        const out = {};
        for (const tr of trs) {
          const expr = $('.fx', tr).value.trim();
          if (expr !== F.defaultFor(tr.dataset.key, code)) out[tr.dataset.key] = expr;
        }
        app.checkpoint();
        st.formulas = Object.assign({}, st.formulas, { [code]: out });
        app.changed();
        const n = Object.keys(out).length;
        toast(n ? `${n} custom formula(s) saved – re-run analysis (F5)` : 'All formulas use the code defaults – re-run analysis (F5)');
      }, true],
    ], { width: 860 });
    m.el.querySelectorAll('tr[data-key]').forEach((tr) => {
      check(tr);
      $('.fx', tr).addEventListener('input', () => check(tr));
      $('.fx-reset', tr).onclick = () => { $('.fx', tr).value = F.defaultFor(tr.dataset.key, code); check(tr); };
    });
  }

  function copyFloorDialog(app) {
    const p = app.project;
    const others = p.floors.filter((f) => f.id !== app.floorId);
    if (!others.length) return toast('Add another floor first (Input → Floors)');
    const from = M.floorById(p, app.floorId);
    modal('Copy floor layout', `<p>Copy all beams, columns and slabs from <b>${esc(from.name)}</b> to:</p>
      ${others.map((f) => `<label style="display:block;margin:4px 0"><input type="checkbox" value="${f.id}"> ${esc(f.name)}</label>`).join('')}
      <p style="color:#e7a33e">Existing members on the target floors will be replaced.</p>`,
    [['Cancel', null], ['Copy', (el) => {
      const ids = [...el.querySelectorAll('input:checked')].map((i) => i.value);
      if (!ids.length) return false;
      app.checkpoint();
      ids.forEach((id) => M.copyFloor(p, app.floorId, id));
      app.changed();
      toast(`Copied to ${ids.length} floor(s)`);
    }, true]]);
  }

  function dxfDialog(app) {
    const p = app.project, an = app.analysis;
    const hasRes = !!an;
    const body = `<p style="margin-top:0;color:#93a0b4">Exports floor key plans as a DXF drawing (millimetres) that opens in AutoCAD, BricsCAD, ZWCAD, LibreCAD and other CAD programs. Each element type is on its own layer (ST-GRID, ST-BEAM, ST-COLUMN, ST-SLAB, ST-DIM, ST-DESIGN, ST-SCHEDULE…).</p>
      <div class="form">
        <label>Floors</label>
        <div>${M.floorsSorted(p).reverse().map((f) => `<label style="display:block"><input type="checkbox" class="dxf-floor" value="${f.id}" ${f.id === app.floorId ? 'checked' : ''}> ${esc(f.name)} (${esc(f.beamPrefix)})</label>`).join('')}
          <a class="link" id="dxf-all">select all floors</a></div>
        <label>Design annotations</label><label><input type="checkbox" id="dxf-design" ${hasRes ? 'checked' : 'disabled'}> Reinforcement text on beams and slabs</label>
        <label>Schedules</label><label><input type="checkbox" id="dxf-sched" ${hasRes ? 'checked' : 'disabled'}> Beam, column and slab schedules under each plan</label>
        <label>Beam details</label><label><input type="checkbox" id="dxf-det" ${hasRes ? 'checked' : 'disabled'}> Elevations with sections A-A, B-B… for every beam</label>
      </div>
      ${hasRes ? (app.stale ? '<p class="pill warn">Design results are out of date – press F5 first for current reinforcement.</p>' : '') : '<p style="color:#e7a33e">Run Analyse &amp; Design (F5) first to include reinforcement and schedules.</p>'}`;
    const m = modal('Export to AutoCAD (DXF)', body, [['Cancel', null], ['Export DXF', (el) => {
      const floors = [...el.querySelectorAll('.dxf-floor:checked')].map((i) => i.value);
      if (!floors.length) { toast('Choose at least one floor'); return false; }
      let txt;
      try {
        txt = SQ.dxf.exportDXF(p, an, { floors, design: hasRes && $('#dxf-design', el).checked, schedule: hasRes && $('#dxf-sched', el).checked, details: hasRes && $('#dxf-det', el).checked });
      } catch (e) {
        console.error(e);
        modal('DXF export failed', `<p>${esc(e.message)}</p><p>Try again without beam details or schedules, or re-run Analyse &amp; Design (F5).</p>`);
        return;
      }
      const fname = `${String(p.name || '').replace(/[^\w-]+/g, '_') || 'project'}${floors.length === 1 ? '_' + M.floorById(p, floors[0]).beamPrefix : ''}.dxf`;
      app.download(fname, txt, 'application/dxf', 'dxf');
    }, true]], { width: 600 });
    $('#dxf-all', m.el).onclick = () => m.el.querySelectorAll('.dxf-floor').forEach((i) => (i.checked = true));
  }

  function projectNameDialog(app) {
    modal('Project', `<div class="form"><label>Project name</label><input id="pn" value="${esc(app.project.name)}"></div>`, [['Cancel', null], ['OK', (el) => {
      app.checkpoint(); app.project.name = $('#pn', el).value || 'Untitled'; app.changed();
    }, true]]);
  }

  function helpDialog() {
    modal('Quick guide', `<div class="help">
      <h4>1. Set up the model</h4>
      <b>Input → Grid lines</b> to set grid names and spacings. <b>Input → Floors</b> to set floor names, beam prefixes (gb, 1b, rb…) and levels.
      <h4>2. Add beams (like Input → Beam → Add Beam)</h4>
      Press <kbd>B</kbd>, click one grid intersection then the next. Keep clicking to chain beams; right-click or <kbd>Esc</kbd> to stop.
      Beams are labelled <i>prefix + mark (width x depth)</i>, e.g. <code>gb1(200x500)</code>.
      <h4>3. Edit in the Object Viewer</h4>
      Select a beam to change its width, depth, begin/end grid reference (e.g. <code>(3,B)</code>), brick wall height and extra loads. Select several to edit them together.
      Use <b>Edit → Rearrange beam marks</b> to renumber beams in drawing order.
      <h4>4. Columns and slabs</h4>
      <kbd>C</kbd> adds a column at a grid point. <kbd>S</kbd> then click inside a panel bounded by beams to add a slab. The <b>Auto</b> button adds columns at free beam ends and slabs in every panel.
      Use <b>Edit → Copy floor layout</b> to repeat a floor.
      <h4>5. Analyse &amp; design</h4>
      Press <kbd>F5</kbd>. Members turn green (pass) or red (fail). Double-click a beam for its bending moment / shear diagrams and reinforcement. See the <b>Design Results</b> tab and the printable report.
      <h4>Navigation</h4>
      Wheel = zoom, middle/right-drag or <kbd>Space</kbd>+drag = pan, <kbd>F</kbd> = fit, <kbd>F3</kbd> = snap on/off, <kbd>PgUp</kbd>/<kbd>PgDn</kbd> = change floor, <kbd>Ctrl+Z</kbd>/<kbd>Ctrl+Y</kbd> = undo/redo.
    </div>`, [['Close', null, true]], { width: 680 });
  }

  /** Help → Diagnostics: what this copy is, where it saves, any errors, and a one-click save test. */
  function diagnosticsDialog(app) {
    const desk = typeof window.stanlyDesktop === 'object' && window.stanlyDesktop;
    let framed = false;
    try { framed = window.self !== window.top; } catch (e) { framed = true; }
    const where = desk ? 'Desktop app (STAnly.exe) – saves through the Windows Save As window'
      : framed ? 'Inside a page viewer (e.g. claude.ai) – saves through the viewer\'s download prompt'
      : 'Web browser – saves through the browser';
    const errs = SQ.errors || [];
    const body = `<table class="rt" style="width:100%">
      <tr><th style="width:34%">STAnly version</th><td><b>v${esc(SQ.VERSION || '?')}</b> (title bar shows ${esc(($('.ver') || {}).textContent || '')})</td></tr>
      <tr><th>Running as</th><td>${esc(where)}</td></tr>
      <tr><th>Window</th><td>${innerWidth} × ${innerHeight} px, display scale ${Math.round(devicePixelRatio * 100)} %</td></tr>
      <tr><th>Browser engine</th><td style="font-size:11px">${esc(navigator.userAgent)}</td></tr>
      <tr><th>Errors this session</th><td>${errs.length ? errs.map((e) => `<div style="margin-bottom:6px"><b>${esc(e.time)}</b> ${esc(e.where)}: ${esc(e.msg)}<pre style="font-size:10px;white-space:pre-wrap;margin:2px 0;color:#93a0b4">${esc(e.stack)}</pre></div>`).join('') : 'none'}</td></tr>
      <tr><th>Last save result</th><td id="diag-result">${esc(app.lastSave || 'no save tried yet')}</td></tr></table>
      <p style="color:#93a0b4">“Test save” writes a small text file. “Test DXF” exports the current floor straight away, without the export window. If a test shows an error, send a screenshot of this window.</p>`;
    const m = modal('Diagnostics', body, [
      ['Test save', () => { app.download('STAnly-save-test.txt', `STAnly v${SQ.VERSION} save test ${new Date().toString()}\r\n`, 'text/plain', 'any').then(() => { const r = $('#diag-result', m.el); if (r) r.textContent = app.lastSave || ''; }); return false; }],
      ['Test DXF', () => { const txt = SQ.dxf.exportDXF(app.project, app.analysis, { floors: [app.floorId] }); app.download(`${(app.project.name || 'project').replace(/[^\w-]+/g, '_')}_test.dxf`, txt, 'application/dxf', 'dxf').then(() => { const r = $('#diag-result', m.el); if (r) r.textContent = app.lastSave || ''; }); return false; }],
      ['Close', null, true]], { width: 760 });
  }

  function aboutDialog() {
    modal('About STAnly', `<div class="help"><p><b>STAnly</b> – a lightweight reinforced concrete building analysis and design tool that runs in your browser.</p>
      <p>Grid-based floor modelling, slab load distribution, continuous beam analysis with pattern loading, column load take-down, and member design to BS 8110 or Eurocode 2.</p>
      <p style="color:#e7a33e">Results are for preliminary design and learning. All output must be checked by a qualified structural engineer.</p></div>`, [['Close', null, true]]);
  }

  SQ.ui = { buildMenus, buildToolbar, syncToolbar, renderExplorer, renderProps, modal, confirmBox, toast, gridDialog, floorsDialog, settingsDialog, seismicDialog, formulaDialog, copyFloorDialog, dxfDialog, helpDialog, diagnosticsDialog, aboutDialog, esc };
})(typeof window !== 'undefined' ? window : globalThis);
