/* SQanly – simple shaded 3D model view (orthographic, painter's algorithm). */
(function (root) {
  'use strict';
  const SQ = (root.SQ = root.SQ || {});
  const M = SQ.model;

  class View3D {
    constructor(canvas, app) {
      this.c = canvas; this.ctx = canvas.getContext('2d'); this.app = app;
      this.reset();
      const pos = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
      canvas.addEventListener('mousedown', (e) => { this.drag = { ...pos(e), yaw: this.yaw, pitch: this.pitch, button: e.button, px: this.px, py: this.py }; });
      window.addEventListener('mousemove', (e) => {
        if (!this.drag) return;
        const p = pos(e), dx = p.x - this.drag.x, dy = p.y - this.drag.y;
        if (this.drag.button === 0) {
          this.yaw = this.drag.yaw + dx * 0.008;
          this.pitch = Math.max(0.05, Math.min(Math.PI / 2, this.drag.pitch + dy * 0.008));
        } else { this.px = this.drag.px + dx; this.py = this.drag.py + dy; }
        this.draw();
      });
      window.addEventListener('mouseup', () => (this.drag = null));
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom *= e.deltaY < 0 ? 1.12 : 1 / 1.12; this.draw(); }, { passive: false });
      canvas.addEventListener('dblclick', () => { this.reset(); this.draw(); });
      new ResizeObserver(() => this.draw()).observe(canvas);
    }
    reset() { this.yaw = -0.7; this.pitch = 0.6; this.zoom = 1; this.px = 0; this.py = 0; }

    boxes() {
      const p = this.app.project, st = p.settings;
      const floors = M.floorsSorted(p);
      const out = [];
      const an = this.app.analysis && !this.app.stale ? this.app.analysis : null;
      const colorFor = (base, d) => (d ? (d.ok ? [63, 185, 80] : [229, 83, 75]) : base);
      floors.forEach((f, i) => {
        const z1 = f.level * 1000, z0 = i > 0 ? floors[i - 1].level * 1000 : st.foundationLevel * 1000;
        const current = f.id === this.app.floorId;
        for (const c of M.onFloor(p.columns, f.id)) {
          out.push({ base: rect(c.x - c.b / 2, c.y - c.h / 2, c.x + c.b / 2, c.y + c.h / 2), z0, z1, color: colorFor([200, 208, 220], an && an.design.columns[c.id]) });
        }
        for (const b of M.onFloor(p.beams, f.id)) {
          const L = M.beamLength(b), ux = (b.p2.x - b.p1.x) / L, uy = (b.p2.y - b.p1.y) / L, nx = -uy * b.b / 2, ny = ux * b.b / 2;
          out.push({
            base: [{ x: b.p1.x + nx, y: b.p1.y + ny }, { x: b.p2.x + nx, y: b.p2.y + ny }, { x: b.p2.x - nx, y: b.p2.y - ny }, { x: b.p1.x - nx, y: b.p1.y - ny }],
            z0: z1 - b.h, z1, color: colorFor(current ? [222, 200, 70] : [190, 170, 70], an && an.design.beams[b.id]),
          });
        }
        for (const s of M.onFloor(p.slabs, f.id)) out.push({ base: rect(s.x1, s.y1, s.x2, s.y2), z0: z1 - s.thk, z1, color: [90, 170, 190], alpha: 0.45 });
      });
      return out;
      function rect(x1, y1, x2, y2) { return [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }]; }
    }

    draw() {
      const r = this.c.getBoundingClientRect();
      if (!r.width) return;
      const dpr = window.devicePixelRatio || 1;
      this.c.width = r.width * dpr; this.c.height = r.height * dpr;
      const ctx = this.ctx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#0a0e14'; ctx.fillRect(0, 0, r.width, r.height);
      const boxes = this.boxes();
      if (!boxes.length) { ctx.fillStyle = '#93a0b4'; ctx.font = '14px sans-serif'; ctx.fillText('Nothing to show yet – add beams and columns in the plan view.', 20, 30); return; }
      let xs = [], ys = [], zs = [];
      for (const b of boxes) for (const p of b.base) { xs.push(p.x); ys.push(p.y); zs.push(b.z0, b.z1); }
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
      const ext = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), Math.max(...zs) - Math.min(...zs));
      const sc = (Math.min(r.width, r.height) / ext) * 0.62 * this.zoom;
      const cyw = Math.cos(this.yaw), syw = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      const proj = (x, y, z) => {
        const X = x - cx, Y = -(y - cy), Z = z - cz;
        const x1 = X * cyw - Y * syw, y1 = X * syw + Y * cyw; // yaw about Z
        const y2 = y1 * cp - Z * sp, z2 = y1 * sp + Z * cp; // pitch: tilt so we look down
        return { x: r.width / 2 + this.px + x1 * sc, y: r.height / 2 + this.py - z2 * sc, depth: y2 };
      };
      const light = normalise([0.4, -0.5, 0.8]);
      const faces = [];
      for (const b of boxes) {
        const bot = b.base.map((p) => ({ w: [p.x, -p.y, b.z0], s: proj(p.x, p.y, b.z0) }));
        const top = b.base.map((p) => ({ w: [p.x, -p.y, b.z1], s: proj(p.x, p.y, b.z1) }));
        const quads = [top, [...bot].reverse()];
        for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quads.push([bot[i], bot[j], top[j], top[i]]); }
        for (const q of quads) {
          const n = normal(q.map((v) => v.w));
          const shade = 0.45 + 0.55 * Math.max(0, dot(n, light));
          const depth = q.reduce((s, v) => s + v.s.depth, 0) / q.length;
          faces.push({ pts: q.map((v) => v.s), depth, color: b.color.map((c) => Math.round(c * shade)), alpha: b.alpha || 1 });
        }
      }
      faces.sort((a, b) => b.depth - a.depth);
      for (const f of faces) {
        ctx.beginPath();
        f.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.globalAlpha = f.alpha;
        ctx.fillStyle = `rgb(${f.color.join(',')})`;
        ctx.fill();
        ctx.globalAlpha = Math.min(1, f.alpha + 0.2);
        ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.6; ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }
  function normalise(v) { const l = Math.hypot(...v); return v.map((x) => x / l); }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function normal(p) {
    const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], v = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    return n.map((x) => Math.abs(x / l));
  }
  SQ.View3D = View3D;
})(typeof window !== 'undefined' ? window : globalThis);
