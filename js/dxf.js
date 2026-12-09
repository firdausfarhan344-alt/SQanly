/* STAnly – export floor plans and schedules to AutoCAD DXF (R12 / AC1009, units mm).
 * R12 is the most widely readable DXF flavour: AutoCAD, BricsCAD, ZWCAD, LibreCAD, DraftSight...
 * Model y runs downwards on screen; DXF y runs upwards, so y is negated.
 */
(function (root) {
  'use strict';
  const SQ = (root.SQ = root.SQ || {});
  const M = SQ.model;

  const LAYERS = [
    // name, ACI colour, linetype
    ['ST-GRID', 8, 'DASHDOT'],
    ['ST-GRID-BUBBLE', 7, 'CONTINUOUS'],
    ['ST-DIM', 3, 'CONTINUOUS'],
    ['ST-BEAM', 2, 'CONTINUOUS'],
    ['ST-BEAM-TEXT', 2, 'CONTINUOUS'],
    ['ST-COLUMN', 4, 'CONTINUOUS'],
    ['ST-COLUMN-TEXT', 4, 'CONTINUOUS'],
    ['ST-SLAB', 5, 'CONTINUOUS'],
    ['ST-SLAB-TEXT', 5, 'CONTINUOUS'],
    ['ST-DESIGN', 6, 'CONTINUOUS'],
    ['ST-SCHEDULE', 7, 'CONTINUOUS'],
    ['ST-TITLE', 1, 'CONTINUOUS'],
    ['ST-DETAIL', 7, 'CONTINUOUS'],
    ['ST-REBAR', 1, 'CONTINUOUS'],
    ['ST-LINK', 3, 'CONTINUOUS'],
    ['ST-SECTION-MARK', 2, 'CONTINUOUS'],
    ['ST-DETAIL-TEXT', 7, 'CONTINUOUS'],
  ];

  const ascii = (s) => String(s).replace(/×/g, 'x').replace(/[–—]/g, '-').replace(/[^\x20-\x7e]/g, '?');
  const num = (v) => (Math.abs(v) < 1e-9 ? 0 : +v.toFixed(4));

  class DxfWriter {
    constructor() { this.out = []; this.ext = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity }; }
    g(code, val) { this.out.push(String(code), String(val)); }
    grow(x, y) { const e = this.ext; e.x1 = Math.min(e.x1, x); e.y1 = Math.min(e.y1, y); e.x2 = Math.max(e.x2, x); e.y2 = Math.max(e.y2, y); }
    xy(x, y, k = 0) { this.g(10 + k, num(x)); this.g(20 + k, num(y)); this.g(30 + k, 0); this.grow(x, y); }
    line(layer, x1, y1, x2, y2) { this.g(0, 'LINE'); this.g(8, layer); this.xy(x1, y1); this.xy(x2, y2, 1); }
    circle(layer, x, y, r) { this.g(0, 'CIRCLE'); this.g(8, layer); this.xy(x, y); this.g(40, num(r)); this.grow(x - r, y - r); this.grow(x + r, y + r); }
    poly(layer, pts, closed = true) {
      this.g(0, 'POLYLINE'); this.g(8, layer); this.g(66, 1); this.g(10, 0); this.g(20, 0); this.g(30, 0); this.g(70, closed ? 1 : 0);
      for (const p of pts) { this.g(0, 'VERTEX'); this.g(8, layer); this.xy(p.x, p.y); }
      this.g(0, 'SEQEND'); this.g(8, layer);
    }
    solidRect(layer, x1, y1, x2, y2) {
      this.g(0, 'SOLID'); this.g(8, layer);
      this.xy(x1, y1); this.xy(x2, y1, 1); this.xy(x1, y2, 2); this.xy(x2, y2, 3);
    }
    /** align: 'left' | 'center' | 'right'; valign: 'bottom' | 'middle' | 'top' */
    text(layer, x, y, h, str, rot = 0, align = 'center', valign = 'middle') {
      const ha = { left: 0, center: 1, right: 2 }[align], va = { bottom: 1, middle: 2, top: 3 }[valign];
      this.g(0, 'TEXT'); this.g(8, layer); this.xy(x, y); this.g(40, num(h)); this.g(1, ascii(str));
      if (rot) this.g(50, num(rot));
      this.g(72, ha); this.g(73, va); this.xy(x, y, 1);
    }

    build() {
      const e = isFinite(this.ext.x1) ? this.ext : { x1: 0, y1: 0, x2: 1000, y2: 1000 };
      const h = [];
      const g = (c, v) => h.push(String(c), String(v));
      g(0, 'SECTION'); g(2, 'HEADER');
      g(9, '$ACADVER'); g(1, 'AC1009');
      g(9, '$INSBASE'); g(10, 0); g(20, 0); g(30, 0);
      g(9, '$EXTMIN'); g(10, num(e.x1)); g(20, num(e.y1)); g(30, 0);
      g(9, '$EXTMAX'); g(10, num(e.x2)); g(20, num(e.y2)); g(30, 0);
      g(9, '$LIMMIN'); g(10, num(e.x1)); g(20, num(e.y1));
      g(9, '$LIMMAX'); g(10, num(e.x2)); g(20, num(e.y2));
      g(9, '$LTSCALE'); g(40, 1);
      g(9, '$TEXTSTYLE'); g(7, 'STANDARD');
      g(9, '$CLAYER'); g(8, '0');
      g(0, 'ENDSEC');
      g(0, 'SECTION'); g(2, 'TABLES');
      g(0, 'TABLE'); g(2, 'LTYPE'); g(70, 2);
      g(0, 'LTYPE'); g(2, 'CONTINUOUS'); g(70, 0); g(3, 'Solid line'); g(72, 65); g(73, 0); g(40, 0);
      g(0, 'LTYPE'); g(2, 'DASHDOT'); g(70, 0); g(3, 'Dash dot __ . __ . __'); g(72, 65); g(73, 4); g(40, 1800);
      g(49, 1200); g(49, -300); g(49, 0); g(49, -300);
      g(0, 'ENDTAB');
      g(0, 'TABLE'); g(2, 'LAYER'); g(70, LAYERS.length + 1);
      g(0, 'LAYER'); g(2, '0'); g(70, 0); g(62, 7); g(6, 'CONTINUOUS');
      for (const [n, c, lt] of LAYERS) { g(0, 'LAYER'); g(2, n); g(70, 0); g(62, c); g(6, lt); }
      g(0, 'ENDTAB');
      g(0, 'TABLE'); g(2, 'STYLE'); g(70, 1);
      g(0, 'STYLE'); g(2, 'STANDARD'); g(70, 0); g(40, 0); g(41, 1); g(50, 0); g(71, 0); g(42, 250); g(3, 'txt'); g(4, '');
      g(0, 'ENDTAB');
      g(0, 'ENDSEC');
      g(0, 'SECTION'); g(2, 'BLOCKS'); g(0, 'ENDSEC');
      g(0, 'SECTION'); g(2, 'ENTITIES');
      return [...h, ...this.out, '0', 'ENDSEC', '0', 'EOF'].join('\r\n') + '\r\n';
    }
  }

  // ------------------------------------------------------------------ plan drawing
  function drawFloor(w, project, floor, an, opts, ox, oy) {
    const X = (x) => ox + x, Y = (y) => oy - y; // flip y
    const grids = M.sortedGrids(project);
    const gx = grids.x, gy = grids.y;
    const bx1 = gx.length ? gx[0].pos : 0, bx2 = gx.length ? gx[gx.length - 1].pos : 10000;
    const by1 = gy.length ? gy[0].pos : 0, by2 = gy.length ? gy[gy.length - 1].pos : 10000;
    const EXT = 1200, DIM = 1800, BUB = 3000, R = 450;

    // grids, bubbles (bubbles of closely spaced grids are staggered outwards so they don't overlap)
    const stagger = (list) => {
      let prev = -Infinity, prevOut = 0;
      return list.map((g) => {
        const out = g.pos - prev < 2 * R + 100 && prevOut === 0 ? 2 * R + 200 : 0;
        prev = g.pos; prevOut = out;
        return out;
      });
    };
    const sx = stagger(gx), sy = stagger(gy);
    gx.forEach((g, i) => {
      const b = BUB + sx[i];
      w.line('ST-GRID', X(g.pos), Y(by1 - EXT), X(g.pos), Y(by2 + EXT));
      for (const y of [by1 - b, by2 + b]) { w.circle('ST-GRID-BUBBLE', X(g.pos), Y(y), R); w.text('ST-GRID-BUBBLE', X(g.pos), Y(y), 380, g.name); }
      w.line('ST-GRID-BUBBLE', X(g.pos), Y(by1 - b + R), X(g.pos), Y(by1 - EXT));
      w.line('ST-GRID-BUBBLE', X(g.pos), Y(by2 + b - R), X(g.pos), Y(by2 + EXT));
    });
    gy.forEach((g, i) => {
      const b = BUB + sy[i];
      w.line('ST-GRID', X(bx1 - EXT), Y(g.pos), X(bx2 + EXT), Y(g.pos));
      for (const x of [bx1 - b, bx2 + b]) { w.circle('ST-GRID-BUBBLE', X(x), Y(g.pos), R); w.text('ST-GRID-BUBBLE', X(x), Y(g.pos), 380, g.name); }
      w.line('ST-GRID-BUBBLE', X(bx1 - b + R), Y(g.pos), X(bx1 - EXT), Y(g.pos));
      w.line('ST-GRID-BUBBLE', X(bx2 + b - R), Y(g.pos), X(bx2 + EXT), Y(g.pos));
    });
    const BUBX = BUB + Math.max(0, ...sy), BUBY = BUB + Math.max(0, ...sx);

    // dimension chains (lines + ticks + text so they explode-proof in any CAD)
    const tick = (x, y) => w.line('ST-DIM', x - 120, y - 120, x + 120, y + 120);
    if (gx.length > 1) {
      for (const yy of [by1 - DIM, by2 + DIM]) {
        w.line('ST-DIM', X(bx1 - 200), Y(yy), X(bx2 + 200), Y(yy));
        gx.forEach((g, i) => {
          tick(X(g.pos), Y(yy));
          w.line('ST-DIM', X(g.pos), Y(yy - 250), X(g.pos), Y(yy + 250));
          if (i) w.text('ST-DIM', X((g.pos + gx[i - 1].pos) / 2), Y(yy) + 120, 250, Math.round(g.pos - gx[i - 1].pos), 0, 'center', 'bottom');
        });
      }
    }
    if (gy.length > 1) {
      for (const xx of [bx1 - DIM, bx2 + DIM]) {
        w.line('ST-DIM', X(xx), Y(by1 - 200), X(xx), Y(by2 + 200));
        gy.forEach((g, i) => {
          tick(X(xx), Y(g.pos));
          w.line('ST-DIM', X(xx - 250), Y(g.pos), X(xx + 250), Y(g.pos));
          if (i) w.text('ST-DIM', X(xx) - 120, Y((g.pos + gy[i - 1].pos) / 2), 250, Math.round(g.pos - gy[i - 1].pos), 90, 'center', 'bottom');
        });
      }
    }

    const design = opts.design && an ? an.design : null;

    // slabs
    for (const s of M.onFloor(project.slabs, floor.id)) {
      const i = 150;
      w.poly('ST-SLAB', [{ x: X(s.x1 + i), y: Y(s.y1 + i) }, { x: X(s.x2 - i), y: Y(s.y1 + i) }, { x: X(s.x2 - i), y: Y(s.y2 - i) }, { x: X(s.x1 + i), y: Y(s.y2 - i) }]);
      const cx = X((s.x1 + s.x2) / 2), cy = Y((s.y1 + s.y2) / 2);
      const info = SQ.analysis.slabInfo(s, project.settings);
      w.text('ST-SLAB-TEXT', cx, cy + 250, 220, `${M.label(project, s)} (${s.thk})`);
      w.text('ST-SLAB-TEXT', cx, cy - 50, 160, info.twoWay ? 'TWO-WAY' : 'ONE-WAY');
      // span arrows
      const arrow = (dx, dy, len) => {
        w.line('ST-SLAB', cx - dx * len, cy - 450 - dy * len, cx + dx * len, cy - 450 + dy * len);
        for (const sg of [1, -1]) {
          const ex = cx + sg * dx * len, ey = cy - 450 + sg * dy * len;
          w.line('ST-SLAB', ex, ey, ex - sg * dx * 150 - dy * 100, ey - sg * dy * 150 + dx * 100);
          w.line('ST-SLAB', ex, ey, ex - sg * dx * 150 + dy * 100, ey - sg * dy * 150 - dx * 100);
        }
      };
      const lw = Math.min(600, (s.x2 - s.x1) * 0.25), lh = Math.min(600, (s.y2 - s.y1) * 0.2);
      if (info.twoWay || info.spanDir === 'x') arrow(1, 0, lw);
      if (info.twoWay || info.spanDir === 'y') arrow(0, 1, lh);
      const d = design && design.slabs[s.id];
      if (d) w.text('ST-DESIGN', cx, cy - 850, 160, `${d.short.bars.text} / ${d.long.bars.text}`);
    }

    // beams: outline rectangle + label
    for (const b of M.onFloor(project.beams, floor.id)) {
      const L = M.beamLength(b);
      const ux = (b.p2.x - b.p1.x) / L, uy = (b.p2.y - b.p1.y) / L, nx = -uy * b.b / 2, ny = ux * b.b / 2;
      w.poly('ST-BEAM', [
        { x: X(b.p1.x + nx), y: Y(b.p1.y + ny) }, { x: X(b.p2.x + nx), y: Y(b.p2.y + ny) },
        { x: X(b.p2.x - nx), y: Y(b.p2.y - ny) }, { x: X(b.p1.x - nx), y: Y(b.p1.y - ny) },
      ]);
      // readable text angle in DXF space (y up)
      let ang = (Math.atan2(-(b.p2.y - b.p1.y), b.p2.x - b.p1.x) * 180) / Math.PI;
      if (ang > 90.001) ang -= 180;
      if (ang <= -90.001) ang += 180;
      const a = (ang * Math.PI) / 180;
      const px = -Math.sin(a), py = Math.cos(a); // left normal of text direction
      const mx = X((b.p1.x + b.p2.x) / 2), my = Y((b.p1.y + b.p2.y) / 2);
      const off = b.b / 2 + 120;
      w.text('ST-BEAM-TEXT', mx + px * off, my + py * off, 200, `${M.label(project, b)}(${b.b}x${b.h})`, ang, 'center', 'bottom');
      const d = design && design.beams[b.id];
      if (d) {
        const tops = [...new Set(d.spans.flatMap((s) => [s.topL.bars.text, s.topR.bars.text]))].join('/');
        const bots = [...new Set(d.spans.map((s) => s.bot.bars.text))].join('/');
        const links = [...new Set(d.spans.map((s) => s.links.text))].join('/');
        w.text('ST-DESIGN', mx - px * off, my - py * off, 150, `T:${tops} B:${bots} ${links}`, ang, 'center', 'top');
      }
    }

    // columns
    for (const c of M.onFloor(project.columns, floor.id)) {
      w.solidRect('ST-COLUMN', X(c.x - c.b / 2), Y(c.y + c.h / 2), X(c.x + c.b / 2), Y(c.y - c.h / 2));
      w.text('ST-COLUMN-TEXT', X(c.x + c.b / 2 + 120), Y(c.y + c.h / 2 + 120), 180, M.label(project, c), 0, 'left', 'top');
    }

    // title
    const titleY = Y(by2 + BUBY + 1300);
    w.text('ST-TITLE', X((bx1 + bx2) / 2), titleY, 500, `FLOOR KEY PLAN: ${floor.beamPrefix}`, 0, 'center', 'middle');
    w.text('ST-TITLE', X((bx1 + bx2) / 2), titleY - 650, 250, `${floor.name}, level ${(+floor.level).toFixed(2)} m  -  ${project.name}`, 0, 'center', 'middle');
    let bottom = titleY - 1300;
    if (opts.schedule && design) bottom = drawSchedules(w, project, floor, an, X(bx1 - BUBX), bottom - 400);
    let detW = 0;
    if (opts.details && design) { const d = drawBeamDetails(w, project, floor, an, X(bx1 - BUBX), bottom - 1000); bottom = d.y; detW = d.width; }
    // schedules and details hang under the plan from its left edge; reserve their width too
    return { width: Math.max(bx2 - bx1 + 2 * BUBX + 2 * R, opts.schedule && design ? 13200 : 0, detW), bottom };
  }

  // ------------------------------------------------------------------ schedules
  function table(w, x, y, title, head, rows, widths) {
    const RH = 450, TH = 160;
    w.text('ST-SCHEDULE', x, y, 300, title, 0, 'left', 'bottom');
    y -= 200;
    const all = [head, ...rows];
    const W = widths.reduce((a, b) => a + b, 0);
    for (let r = 0; r <= all.length; r++) w.line('ST-SCHEDULE', x, y - r * RH, x + W, y - r * RH);
    let cx = x;
    for (let c = 0; c <= widths.length; c++) {
      w.line('ST-SCHEDULE', cx, y, cx, y - all.length * RH);
      if (c < widths.length) {
        all.forEach((row, r) => w.text('ST-SCHEDULE', cx + 100, y - r * RH - RH / 2, TH, row[c] === undefined ? '' : row[c], 0, 'left', 'middle'));
        cx += widths[c];
      }
    }
    return y - all.length * RH - 700;
  }

  function drawSchedules(w, project, floor, an, x, y) {
    const D = an.design;
    const beams = M.onFloor(project.beams, floor.id).sort((a, b) => a.mark - b.mark);
    const brows = [];
    for (const b of beams) {
      const d = D.beams[b.id];
      if (!d) { brows.push([M.label(project, b), `${b.b}x${b.h}`, '-', '-', '-', '-', '-', 'ERROR']); continue; }
      d.spans.forEach((s, i) => brows.push([
        i ? '' : M.label(project, b), i ? '' : `${b.b}x${b.h}`, `${s.index}: ${s.from}-${s.to}`, s.length.toFixed(2),
        s.topL.bars.text === s.topR.bars.text ? s.topL.bars.text : `${s.topL.bars.text} / ${s.topR.bars.text}`, s.bot.bars.text, s.links.text, s.ok ? 'OK' : 'FAIL',
      ]));
    }
    if (brows.length) y = table(w, x, y, `BEAM SCHEDULE - ${floor.name}`, ['MARK', 'SIZE', 'SPAN', 'L (m)', 'TOP', 'BOTTOM', 'LINKS', 'CHECK'], brows, [1100, 1300, 3000, 1000, 1700, 1300, 1400, 1000]);
    const cols = M.onFloor(project.columns, floor.id).sort((a, b) => a.mark - b.mark);
    const crows = cols.filter((c) => D.columns[c.id]).map((c) => { const d = D.columns[c.id]; return [M.label(project, c), M.gridRef(project, c), `${c.b}x${c.h}`, d.N.toFixed(0), d.bars.text, d.links, d.ok ? 'OK' : 'FAIL']; });
    if (crows.length) y = table(w, x, y, `COLUMN SCHEDULE - below ${floor.name}`, ['MARK', 'GRID', 'SIZE', 'N ULS kN', 'MAIN BARS', 'LINKS', 'CHECK'], crows, [1100, 1300, 1300, 1400, 1500, 1400, 1000]);
    const slabs = M.onFloor(project.slabs, floor.id).sort((a, b) => a.mark - b.mark);
    const srows = slabs.filter((s) => D.slabs[s.id]).map((s) => { const d = D.slabs[s.id]; return [M.label(project, s), String(s.thk), `${(d.lx / 1000).toFixed(2)} x ${(d.ly / 1000).toFixed(2)}`, d.twoWay ? 'TWO-WAY' : 'ONE-WAY', d.short.bars.text, d.long.bars.text, d.ok ? 'OK' : 'FAIL']; });
    if (srows.length) y = table(w, x, y, `SLAB SCHEDULE - ${floor.name}`, ['MARK', 'THK', 'LX x LY (m)', 'TYPE', 'SHORT SPAN', 'LONG SPAN', 'CHECK'], srows, [1100, 900, 1800, 1400, 1500, 1500, 1000]);
    return y;
  }

  // ------------------------------------------------------------------ beam details
  /** Elevation (true size, "1:50") with section cut marks, then sections enlarged x2.5 ("1:20"). */
  function drawBeamDetails(w, project, floor, an, x0, y0) {
    const st = project.settings, D = an.design;
    const SF = 2.5; // sections drawn 2.5x elevation size (1:20 against 1:50)
    let y = y0, maxW = 0;
    w.text('ST-TITLE', x0, y, 450, `BEAM DETAILS - ${floor.name} (${floor.beamPrefix})`, 0, 'left', 'bottom');
    y -= 1200;
    const beams = M.onFloor(project.beams, floor.id).sort((a, b) => a.mark - b.mark);
    for (const b of beams) {
      const res = an.beams[b.id], des = D.beams[b.id];
      if (!res || res.error || !des) continue;
      const L = res.L * 1000, h = +b.h;
      const top = y, bot = y - h;
      const X = (m) => x0 + m * 1000; // metres along beam -> drawing x
      w.text('ST-DETAIL-TEXT', x0, top + 1100, 300, `${M.label(project, b)} (${b.b}x${b.h})   ${M.gridRef(project, b.p1)} - ${M.gridRef(project, b.p2)}   ELEVATION 1:50`, 0, 'left', 'bottom');
      // beam outline
      w.poly('ST-DETAIL', [{ x: x0, y: top }, { x: x0 + L, y: top }, { x: x0 + L, y: bot }, { x: x0, y: bot }]);
      // supports
      for (const sp of res.supportInfo) {
        const sx = X(sp.s / 1000);
        if (sp.kind === 'column') {
          const c = M.findMember(project, sp.ref);
          const cw = c ? (Math.abs(b.p2.x - b.p1.x) >= Math.abs(b.p2.y - b.p1.y) ? c.b : c.h) : 200;
          w.poly('ST-DETAIL', [{ x: sx - cw / 2, y: bot }, { x: sx + cw / 2, y: bot }, { x: sx + cw / 2, y: bot - 600 }, { x: sx - cw / 2, y: bot - 600 }], false);
          w.text('ST-DETAIL-TEXT', sx, bot - 750, 160, c ? M.label(project, c) : 'COL', 0, 'center', 'top');
        } else {
          w.poly('ST-DETAIL', [{ x: sx, y: bot }, { x: sx - 150, y: bot - 260 }, { x: sx + 150, y: bot - 260 }]);
          const o = M.findMember(project, sp.ref);
          w.text('ST-DETAIL-TEXT', sx, bot - 750, 140, `on ${o ? M.label(project, o) : 'beam'}`, 0, 'center', 'top');
        }
      }
      const cTop = top - st.cover - st.linkDia, cBot = bot + st.cover + st.linkDia;
      des.spans.forEach((sp, i) => {
        const r = res.regions[i];
        const a = X(r.x0), c = X(r.x1), len = c - a;
        const tdy = (sp.topL.bars.dia || 12) / 2, bdy = (sp.bot.bars.dia || 12) / 2;
        // top bars over supports (0.3L each side), hanger bars full length, bottom bars through span
        if (r.type === 'cantilever') w.line('ST-REBAR', a + 50, cTop - tdy, c - 50, cTop - tdy);
        else {
          w.line('ST-REBAR', a + 50, cTop - tdy, a + 0.3 * len, cTop - tdy);
          w.line('ST-REBAR', c - 0.3 * len, cTop - tdy, c - 50, cTop - tdy);
          w.line('ST-REBAR', a + 0.25 * len, cTop - tdy - 40, c - 0.25 * len, cTop - tdy - 40);
        }
        w.line('ST-REBAR', a + 50, cBot + bdy, c - 50, cBot + bdy);
        // links
        const sv = sp.links && sp.links.sv ? sp.links.sv : 300;
        const n = Math.max(1, Math.floor((len - 100) / sv));
        const startX = a + (len - n * sv) / 2;
        for (let k = 0; k <= n; k++) w.line('ST-LINK', startX + k * sv, cTop, startX + k * sv, cBot);
        // labels
        w.text('ST-DETAIL-TEXT', a + 80, top + 120, 150, sp.topL.bars.text, 0, 'left', 'bottom');
        w.text('ST-DETAIL-TEXT', c - 80, top + 120, 150, sp.topR.bars.text, 0, 'right', 'bottom');
        w.text('ST-DETAIL-TEXT', (a + c) / 2, bot - 180, 150, `${sp.bot.bars.text}  ${sp.links.text}`, 0, 'center', 'top');
        // span dimension
        const dy = bot - 1150;
        w.line('ST-DIM', a, dy, c, dy);
        w.line('ST-DIM', a - 100, dy - 100, a + 100, dy + 100);
        w.line('ST-DIM', c - 100, dy - 100, c + 100, dy + 100);
        w.text('ST-DIM', (a + c) / 2, dy + 60, 160, `${Math.round(len)}`, 0, 'center', 'bottom');
      });
      // section cut marks
      const secs = SQ.design.beamSections(project, b, des, res);
      for (const c of secs) {
        const sx = Math.min(x0 + L - 60, Math.max(x0 + 60, X(c.x)));
        w.line('ST-SECTION-MARK', sx, top + 650, sx, top + 300);
        w.line('ST-SECTION-MARK', sx, top + 650, sx + 200, top + 650);
        w.line('ST-SECTION-MARK', sx, bot - 1400, sx, bot - 1750);
        w.line('ST-SECTION-MARK', sx, bot - 1750, sx + 200, bot - 1750);
        w.text('ST-SECTION-MARK', sx + 260, top + 650, 220, c.mark, 0, 'left', 'middle');
        w.text('ST-SECTION-MARK', sx + 260, bot - 1750, 220, c.mark, 0, 'left', 'middle');
      }
      // sections row
      let sxp = x0 + 1200;
      const secTop = bot - 2500;
      let rowH = 0;
      for (const c of secs) {
        const W = c.b * SF, H = c.h * SF;
        const ox = sxp, oy = secTop - 600; // top-left of concrete
        w.text('ST-DETAIL-TEXT', ox + W / 2, secTop, 260, `SECTION ${c.mark}-${c.mark}`, 0, 'center', 'bottom');
        w.line('ST-DETAIL-TEXT', ox + W / 2 - 900, secTop - 80, ox + W / 2 + 900, secTop - 80);
        w.text('ST-DETAIL-TEXT', ox + W / 2, secTop - 200, 140, `1:20  ${c.where}`, 0, 'center', 'top');
        w.poly('ST-DETAIL', [{ x: ox, y: oy }, { x: ox + W, y: oy }, { x: ox + W, y: oy - H }, { x: ox, y: oy - H }]);
        const cv = st.cover * SF, ld = st.linkDia * SF;
        w.poly('ST-LINK', [{ x: ox + cv, y: oy - cv }, { x: ox + W - cv, y: oy - cv }, { x: ox + W - cv, y: oy - H + cv }, { x: ox + cv, y: oy - H + cv }]);
        w.poly('ST-LINK', [{ x: ox + cv + ld, y: oy - cv - ld }, { x: ox + W - cv - ld, y: oy - cv - ld }, { x: ox + W - cv - ld, y: oy - H + cv + ld }, { x: ox + cv + ld, y: oy - H + cv + ld }]);
        const bars = (set, layers, fromTop) => {
          if (!set || !set.n) return;
          const r = (set.dia / 2) * SF, gapV = Math.max(set.dia, 25) * SF;
          layers.forEach((n, li) => {
            const inner = W - 2 * (cv + ld) - 2 * r;
            const yy = fromTop ? oy - cv - ld - r - li * (2 * r + gapV) : oy - H + cv + ld + r + li * (2 * r + gapV);
            for (let i = 0; i < n; i++) {
              const xx = n === 1 ? ox + W / 2 : ox + cv + ld + r + (inner * i) / (n - 1);
              w.circle('ST-REBAR', xx, yy, r);
              w.circle('ST-REBAR', xx, yy, r * 0.45);
            }
          });
        };
        bars(c.top, c.topLayers, true);
        bars(c.bot, c.botLayers, false);
        // dims + labels
        const dyy = oy - H - 250;
        w.line('ST-DIM', ox, dyy, ox + W, dyy);
        w.line('ST-DIM', ox, dyy - 100, ox, dyy + 100); w.line('ST-DIM', ox + W, dyy - 100, ox + W, dyy + 100);
        w.text('ST-DIM', ox + W / 2, dyy - 80, 150, String(c.b), 0, 'center', 'top');
        const dxx = ox - 250;
        w.line('ST-DIM', dxx, oy, dxx, oy - H);
        w.line('ST-DIM', dxx - 100, oy, dxx + 100, oy); w.line('ST-DIM', dxx - 100, oy - H, dxx + 100, oy - H);
        w.text('ST-DIM', dxx - 80, oy - H / 2, 150, String(c.h), 90, 'center', 'bottom');
        const lx = ox + W + 250;
        w.line('ST-DETAIL-TEXT', ox + W - cv - 100, oy - cv - 150, lx - 50, oy - 150);
        w.text('ST-DETAIL-TEXT', lx, oy - 150, 150, `${c.top ? c.top.text : ''}${c.top && c.top.hanger ? ' (HANGER)' : ''}`, 0, 'left', 'middle');
        w.text('ST-DETAIL-TEXT', lx, oy - H / 2, 150, c.links ? c.links.text : '', 0, 'left', 'middle');
        w.line('ST-DETAIL-TEXT', ox + W - cv - 100, oy - H + cv + 150, lx - 50, oy - H + 150);
        w.text('ST-DETAIL-TEXT', lx, oy - H + 150, 150, c.bot ? c.bot.text : '', 0, 'left', 'middle');
        sxp += W + 2600;
        rowH = Math.max(rowH, H + 1200);
      }
      maxW = Math.max(maxW, L, sxp - x0);
      y = secTop - 600 - rowH - 1800;
    }
    return { y, width: maxW };
  }

  /**
   * @param {object} project
   * @param {object|null} analysis  design results (pass null to omit)
   * @param {{floors?: string[], design?: boolean, schedule?: boolean, details?: boolean}} opts
   * @returns {string} DXF file content
   */
  function exportDXF(project, analysis, opts = {}) {
    const w = new DxfWriter();
    const ids = opts.floors && opts.floors.length ? opts.floors : project.floors.map((f) => f.id);
    const floors = M.floorsSorted(project).filter((f) => ids.includes(f.id));
    let ox = 0;
    for (const f of floors) {
      const r = drawFloor(w, project, f, analysis, { design: opts.design !== false, schedule: opts.schedule !== false, details: opts.details !== false }, ox, 0);
      ox += r.width + 8000;
    }
    return w.build();
  }

  /** Minimal ZIP (stored, no compression) holding text files: [{ name, text }] → Uint8Array. */
  function zipFiles(files) {
    const enc = new TextEncoder();
    const crcTable = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const d = new Date(), dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const parts = [], central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, dosTime, 2], [12, dosDate, 2], [14, crc, 4], [18, data.length, 4], [22, data.length, 4], [26, name.length, 2], [28, 0, 2]]
        .forEach(([o, v, n]) => (n === 4 ? h.setUint32(o, v, true) : h.setUint16(o, v, true)));
      const c = new DataView(new ArrayBuffer(46));
      [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, dosTime, 2], [14, dosDate, 2], [16, crc, 4], [20, data.length, 4], [24, data.length, 4], [28, name.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, offset, 4]]
        .forEach(([o, v, n]) => (n === 4 ? c.setUint32(o, v, true) : c.setUint16(o, v, true)));
      parts.push(new Uint8Array(h.buffer), name, data);
      central.push(new Uint8Array(c.buffer), name);
      offset += 30 + name.length + data.length;
    }
    const cdSize = central.reduce((t, a) => t + a.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, files.length, 2], [10, files.length, 2], [12, cdSize, 4], [16, offset, 4], [20, 0, 2]]
      .forEach(([o, v, n]) => (n === 4 ? e.setUint32(o, v, true) : e.setUint16(o, v, true)));
    const all = [...parts, ...central, new Uint8Array(e.buffer)];
    const out = new Uint8Array(all.reduce((t, a) => t + a.length, 0));
    let p = 0;
    for (const a of all) { out.set(a, p); p += a.length; }
    return out;
  }

  SQ.dxf = { exportDXF, DxfWriter, LAYERS, zipFiles };
  if (typeof module !== 'undefined' && module.exports) module.exports = SQ;
})(typeof window !== 'undefined' ? window : globalThis);
