/* SQanly – export floor plans and schedules to AutoCAD DXF (R12 / AC1009, units mm).
 * R12 is the most widely readable DXF flavour: AutoCAD, BricsCAD, ZWCAD, LibreCAD, DraftSight...
 * Model y runs downwards on screen; DXF y runs upwards, so y is negated.
 */
(function (root) {
  'use strict';
  const SQ = (root.SQ = root.SQ || {});
  const M = SQ.model;

  const LAYERS = [
    // name, ACI colour, linetype
    ['SQ-GRID', 8, 'DASHDOT'],
    ['SQ-GRID-BUBBLE', 7, 'CONTINUOUS'],
    ['SQ-DIM', 3, 'CONTINUOUS'],
    ['SQ-BEAM', 2, 'CONTINUOUS'],
    ['SQ-BEAM-TEXT', 2, 'CONTINUOUS'],
    ['SQ-COLUMN', 4, 'CONTINUOUS'],
    ['SQ-COLUMN-TEXT', 4, 'CONTINUOUS'],
    ['SQ-SLAB', 5, 'CONTINUOUS'],
    ['SQ-SLAB-TEXT', 5, 'CONTINUOUS'],
    ['SQ-DESIGN', 6, 'CONTINUOUS'],
    ['SQ-SCHEDULE', 7, 'CONTINUOUS'],
    ['SQ-TITLE', 1, 'CONTINUOUS'],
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
      w.line('SQ-GRID', X(g.pos), Y(by1 - EXT), X(g.pos), Y(by2 + EXT));
      for (const y of [by1 - b, by2 + b]) { w.circle('SQ-GRID-BUBBLE', X(g.pos), Y(y), R); w.text('SQ-GRID-BUBBLE', X(g.pos), Y(y), 380, g.name); }
      w.line('SQ-GRID-BUBBLE', X(g.pos), Y(by1 - b + R), X(g.pos), Y(by1 - EXT));
      w.line('SQ-GRID-BUBBLE', X(g.pos), Y(by2 + b - R), X(g.pos), Y(by2 + EXT));
    });
    gy.forEach((g, i) => {
      const b = BUB + sy[i];
      w.line('SQ-GRID', X(bx1 - EXT), Y(g.pos), X(bx2 + EXT), Y(g.pos));
      for (const x of [bx1 - b, bx2 + b]) { w.circle('SQ-GRID-BUBBLE', X(x), Y(g.pos), R); w.text('SQ-GRID-BUBBLE', X(x), Y(g.pos), 380, g.name); }
      w.line('SQ-GRID-BUBBLE', X(bx1 - b + R), Y(g.pos), X(bx1 - EXT), Y(g.pos));
      w.line('SQ-GRID-BUBBLE', X(bx2 + b - R), Y(g.pos), X(bx2 + EXT), Y(g.pos));
    });
    const BUBX = BUB + Math.max(0, ...sy), BUBY = BUB + Math.max(0, ...sx);

    // dimension chains (lines + ticks + text so they explode-proof in any CAD)
    const tick = (x, y) => w.line('SQ-DIM', x - 120, y - 120, x + 120, y + 120);
    if (gx.length > 1) {
      for (const yy of [by1 - DIM, by2 + DIM]) {
        w.line('SQ-DIM', X(bx1 - 200), Y(yy), X(bx2 + 200), Y(yy));
        gx.forEach((g, i) => {
          tick(X(g.pos), Y(yy));
          w.line('SQ-DIM', X(g.pos), Y(yy - 250), X(g.pos), Y(yy + 250));
          if (i) w.text('SQ-DIM', X((g.pos + gx[i - 1].pos) / 2), Y(yy) + 120, 250, Math.round(g.pos - gx[i - 1].pos), 0, 'center', 'bottom');
        });
      }
    }
    if (gy.length > 1) {
      for (const xx of [bx1 - DIM, bx2 + DIM]) {
        w.line('SQ-DIM', X(xx), Y(by1 - 200), X(xx), Y(by2 + 200));
        gy.forEach((g, i) => {
          tick(X(xx), Y(g.pos));
          w.line('SQ-DIM', X(xx - 250), Y(g.pos), X(xx + 250), Y(g.pos));
          if (i) w.text('SQ-DIM', X(xx) - 120, Y((g.pos + gy[i - 1].pos) / 2), 250, Math.round(g.pos - gy[i - 1].pos), 90, 'center', 'bottom');
        });
      }
    }

    const design = opts.design && an ? an.design : null;

    // slabs
    for (const s of M.onFloor(project.slabs, floor.id)) {
      const i = 150;
      w.poly('SQ-SLAB', [{ x: X(s.x1 + i), y: Y(s.y1 + i) }, { x: X(s.x2 - i), y: Y(s.y1 + i) }, { x: X(s.x2 - i), y: Y(s.y2 - i) }, { x: X(s.x1 + i), y: Y(s.y2 - i) }]);
      const cx = X((s.x1 + s.x2) / 2), cy = Y((s.y1 + s.y2) / 2);
      const info = SQ.analysis.slabInfo(s, project.settings);
      w.text('SQ-SLAB-TEXT', cx, cy + 250, 220, `${M.label(project, s)} (${s.thk})`);
      w.text('SQ-SLAB-TEXT', cx, cy - 50, 160, info.twoWay ? 'TWO-WAY' : 'ONE-WAY');
      // span arrows
      const arrow = (dx, dy, len) => {
        w.line('SQ-SLAB', cx - dx * len, cy - 450 - dy * len, cx + dx * len, cy - 450 + dy * len);
        for (const sg of [1, -1]) {
          const ex = cx + sg * dx * len, ey = cy - 450 + sg * dy * len;
          w.line('SQ-SLAB', ex, ey, ex - sg * dx * 150 - dy * 100, ey - sg * dy * 150 + dx * 100);
          w.line('SQ-SLAB', ex, ey, ex - sg * dx * 150 + dy * 100, ey - sg * dy * 150 - dx * 100);
        }
      };
      const lw = Math.min(600, (s.x2 - s.x1) * 0.25), lh = Math.min(600, (s.y2 - s.y1) * 0.2);
      if (info.twoWay || info.spanDir === 'x') arrow(1, 0, lw);
      if (info.twoWay || info.spanDir === 'y') arrow(0, 1, lh);
      const d = design && design.slabs[s.id];
      if (d) w.text('SQ-DESIGN', cx, cy - 850, 160, `${d.short.bars.text} / ${d.long.bars.text}`);
    }

    // beams: outline rectangle + label
    for (const b of M.onFloor(project.beams, floor.id)) {
      const L = M.beamLength(b);
      const ux = (b.p2.x - b.p1.x) / L, uy = (b.p2.y - b.p1.y) / L, nx = -uy * b.b / 2, ny = ux * b.b / 2;
      w.poly('SQ-BEAM', [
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
      w.text('SQ-BEAM-TEXT', mx + px * off, my + py * off, 200, `${M.label(project, b)}(${b.b}x${b.h})`, ang, 'center', 'bottom');
      const d = design && design.beams[b.id];
      if (d) {
        const tops = [...new Set(d.spans.flatMap((s) => [s.topL.bars.text, s.topR.bars.text]))].join('/');
        const bots = [...new Set(d.spans.map((s) => s.bot.bars.text))].join('/');
        const links = [...new Set(d.spans.map((s) => s.links.text))].join('/');
        w.text('SQ-DESIGN', mx - px * off, my - py * off, 150, `T:${tops} B:${bots} ${links}`, ang, 'center', 'top');
      }
    }

    // columns
    for (const c of M.onFloor(project.columns, floor.id)) {
      w.solidRect('SQ-COLUMN', X(c.x - c.b / 2), Y(c.y + c.h / 2), X(c.x + c.b / 2), Y(c.y - c.h / 2));
      w.text('SQ-COLUMN-TEXT', X(c.x + c.b / 2 + 120), Y(c.y + c.h / 2 + 120), 180, M.label(project, c), 0, 'left', 'top');
    }

    // title
    const titleY = Y(by2 + BUBY + 1300);
    w.text('SQ-TITLE', X((bx1 + bx2) / 2), titleY, 500, `FLOOR KEY PLAN: ${floor.beamPrefix}`, 0, 'center', 'middle');
    w.text('SQ-TITLE', X((bx1 + bx2) / 2), titleY - 650, 250, `${floor.name}, level ${(+floor.level).toFixed(2)} m  -  ${project.name}`, 0, 'center', 'middle');
    let bottom = titleY - 1300;
    if (opts.schedule && design) bottom = drawSchedules(w, project, floor, an, X(bx1 - BUBX), bottom - 400);
    // schedules hang under the plan from its left edge; reserve their width too
    return { width: Math.max(bx2 - bx1 + 2 * BUBX + 2 * R, opts.schedule && design ? 13200 : 0), bottom };
  }

  // ------------------------------------------------------------------ schedules
  function table(w, x, y, title, head, rows, widths) {
    const RH = 450, TH = 160;
    w.text('SQ-SCHEDULE', x, y, 300, title, 0, 'left', 'bottom');
    y -= 200;
    const all = [head, ...rows];
    const W = widths.reduce((a, b) => a + b, 0);
    for (let r = 0; r <= all.length; r++) w.line('SQ-SCHEDULE', x, y - r * RH, x + W, y - r * RH);
    let cx = x;
    for (let c = 0; c <= widths.length; c++) {
      w.line('SQ-SCHEDULE', cx, y, cx, y - all.length * RH);
      if (c < widths.length) {
        all.forEach((row, r) => w.text('SQ-SCHEDULE', cx + 100, y - r * RH - RH / 2, TH, row[c] === undefined ? '' : row[c], 0, 'left', 'middle'));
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

  /**
   * @param {object} project
   * @param {object|null} analysis  design results (pass null to omit)
   * @param {{floors?: string[], design?: boolean, schedule?: boolean}} opts
   * @returns {string} DXF file content
   */
  function exportDXF(project, analysis, opts = {}) {
    const w = new DxfWriter();
    const ids = opts.floors && opts.floors.length ? opts.floors : project.floors.map((f) => f.id);
    const floors = M.floorsSorted(project).filter((f) => ids.includes(f.id));
    let ox = 0;
    for (const f of floors) {
      const r = drawFloor(w, project, f, analysis, { design: opts.design !== false, schedule: opts.schedule !== false }, ox, 0);
      ox += r.width + 8000;
    }
    return w.build();
  }

  SQ.dxf = { exportDXF, DxfWriter, LAYERS };
  if (typeof module !== 'undefined' && module.exports) module.exports = SQ;
})(typeof window !== 'undefined' ? window : globalThis);
