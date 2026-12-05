/* STAnly – 2D floor plan view: grids, members, drawing tools, snapping and selection. */
(function (root) {
  'use strict';
  const SQ = (root.SQ = root.SQ || {});
  const M = SQ.model;

  const COL = {
    grid: '#5b6577', gridText: '#d8dee9', dim: '#c9d1dc', beam: '#c9b93a', beamSel: '#ff4d4d',
    column: '#e6edf5', slab: 'rgba(43,179,163,0.10)', slabEdge: 'rgba(43,179,163,0.45)', label: '#e8e2a8',
    preview: '#3d7bff', snap: '#f2c200', title: '#e0322b', ok: '#3fb950', bad: '#ff5a52', box: '#4aa3ff',
  };
  const BUBBLE_R = 13;

  class PlanView {
    constructor(canvas, app) {
      this.c = canvas;
      this.ctx = canvas.getContext('2d');
      this.app = app;
      this.scale = 0.08;
      this.ox = 0; this.oy = 0;
      this.mouse = null; // screen pt
      this.snapPt = null;
      this.chain = null; // beam tool start
      this.pan = null;
      this.box = null;
      this.hover = null;
      this.show = { labels: true, dims: true, results: true, slabs: true };
      this.bind();
      new ResizeObserver(() => this.resize()).observe(canvas);
    }

    // ---------- coordinates
    w2s(p) { return { x: p.x * this.scale + this.ox, y: p.y * this.scale + this.oy }; }
    s2w(p) { return { x: (p.x - this.ox) / this.scale, y: (p.y - this.oy) / this.scale }; }

    resize() {
      const r = this.c.getBoundingClientRect();
      if (!r.width) return;
      const first = !this.w;
      this.dpr = window.devicePixelRatio || 1;
      this.w = r.width; this.h = r.height;
      this.c.width = Math.round(r.width * this.dpr);
      this.c.height = Math.round(r.height * this.dpr);
      if (first) this.fit();
      this.draw();
    }

    bounds() {
      const p = this.app.project;
      const xs = p.grids.x.map((g) => g.pos), ys = p.grids.y.map((g) => g.pos);
      for (const b of p.beams) { xs.push(b.p1.x, b.p2.x); ys.push(b.p1.y, b.p2.y); }
      if (!xs.length) xs.push(0, 10000);
      if (!ys.length) ys.push(0, 10000);
      return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
    }

    fit() {
      if (!this.w) return;
      const b = this.bounds();
      const mx = 120, myTop = 120, myBot = 150;
      const sw = Math.max(b.x2 - b.x1, 1000), sh = Math.max(b.y2 - b.y1, 1000);
      this.scale = Math.min((this.w - 2 * mx) / sw, (this.h - myTop - myBot) / sh);
      this.ox = mx + (this.w - 2 * mx - sw * this.scale) / 2 - b.x1 * this.scale;
      this.oy = myTop + (this.h - myTop - myBot - sh * this.scale) / 2 - b.y1 * this.scale;
      this.draw();
    }

    zoom(f, at) {
      at = at || { x: this.w / 2, y: this.h / 2 };
      const w = this.s2w(at);
      this.scale = Math.min(5, Math.max(0.002, this.scale * f));
      this.ox = at.x - w.x * this.scale;
      this.oy = at.y - w.y * this.scale;
      this.draw();
    }

    // ---------- snapping & hit testing
    findSnap(sp) {
      const app = this.app, p = app.project;
      const R = 14;
      let best = null, bd = R;
      const consider = (pt, kind) => {
        const s = this.w2s(pt);
        const d = Math.hypot(s.x - sp.x, s.y - sp.y);
        if (d < bd) { bd = d; best = { x: pt.x, y: pt.y, kind }; }
      };
      for (const pt of M.gridIntersections(p)) consider(pt, 'grid');
      for (const b of M.onFloor(p.beams, app.floorId)) { consider(b.p1, 'end'); consider(b.p2, 'end'); }
      for (const c of M.onFloor(p.columns, app.floorId)) consider(c, 'column');
      // intersections between beams and grid lines
      if (!best) {
        for (const b of M.onFloor(p.beams, app.floorId)) {
          for (const g of p.grids.x) {
            const X = M.segIntersection(b.p1, b.p2, { x: g.pos, y: -1e9 }, { x: g.pos, y: 1e9 });
            if (X) consider(X, 'on beam');
          }
          for (const g of p.grids.y) {
            const X = M.segIntersection(b.p1, b.p2, { x: -1e9, y: g.pos }, { x: 1e9, y: g.pos });
            if (X) consider(X, 'on beam');
          }
        }
      }
      if (best) return best;
      if (!app.snapOn) {
        const w = this.s2w(sp);
        return { x: Math.round(w.x / 50) * 50, y: Math.round(w.y / 50) * 50, kind: 'free' };
      }
      return null;
    }

    hitTest(sp) {
      const app = this.app, p = app.project;
      const w = this.s2w(sp);
      for (const c of M.onFloor(p.columns, app.floorId)) {
        const hw = Math.max(c.b / 2, 6 / this.scale), hh = Math.max(c.h / 2, 6 / this.scale);
        if (Math.abs(w.x - c.x) <= hw && Math.abs(w.y - c.y) <= hh) return c;
      }
      let best = null, bd = Infinity;
      for (const b of M.onFloor(p.beams, app.floorId)) {
        const pr = M.projectOnSegment(w, b.p1, b.p2);
        const tol = Math.max(b.b / 2, 6 / this.scale);
        if (pr.d <= tol && pr.d < bd) { bd = pr.d; best = b; }
      }
      if (best) return best;
      if (this.show.slabs) for (const s of M.onFloor(p.slabs, app.floorId)) if (w.x > s.x1 && w.x < s.x2 && w.y > s.y1 && w.y < s.y2) return s;
      return null;
    }

    membersInBox(a, b) {
      const app = this.app, p = app.project;
      const r = M.normRect({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
      const inside = (q) => q.x >= r.x1 && q.x <= r.x2 && q.y >= r.y1 && q.y <= r.y2;
      const ids = [];
      for (const bm of M.onFloor(p.beams, app.floorId)) if (inside(bm.p1) && inside(bm.p2)) ids.push(bm.id);
      for (const c of M.onFloor(p.columns, app.floorId)) if (inside(c)) ids.push(c.id);
      for (const s of M.onFloor(p.slabs, app.floorId)) if (inside({ x: s.x1, y: s.y1 }) && inside({ x: s.x2, y: s.y2 })) ids.push(s.id);
      return ids;
    }

    // ---------- events
    bind() {
      const c = this.c;
      const pos = (e) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
      c.addEventListener('contextmenu', (e) => e.preventDefault());
      c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, pos(e)); }, { passive: false });
      c.addEventListener('mousedown', (e) => {
        const sp = pos(e);
        if (e.button === 1 || e.button === 2 || (e.button === 0 && this.app.spaceDown)) {
          this.pan = { x: sp.x, y: sp.y, ox: this.ox, oy: this.oy, moved: false, button: e.button };
          return;
        }
        if (e.button !== 0) return;
        this.onLeftDown(sp, e);
      });
      window.addEventListener('mousemove', (e) => {
        const sp = pos(e);
        if (this.pan) {
          const dx = sp.x - this.pan.x, dy = sp.y - this.pan.y;
          if (Math.abs(dx) + Math.abs(dy) > 3) this.pan.moved = true;
          this.ox = this.pan.ox + dx; this.oy = this.pan.oy + dy;
          this.draw();
          return;
        }
        if (e.target !== c && !this.box) return;
        this.mouse = sp;
        this.onMove(sp);
      });
      window.addEventListener('mouseup', (e) => {
        if (this.pan) {
          const wasClick = !this.pan.moved && this.pan.button === 2;
          this.pan = null;
          if (wasClick) this.app.cancel();
          return;
        }
        if (this.box) {
          const a = this.s2w(this.box.a), b = this.s2w(this.box.b);
          const moved = Math.hypot(this.box.b.x - this.box.a.x, this.box.b.y - this.box.a.y) > 4;
          const add = this.box.add;
          this.box = null;
          if (moved) this.app.select(this.membersInBox(a, b), add);
          else if (!add) this.app.select([]);
          this.draw();
        }
      });
      c.addEventListener('mouseleave', () => { this.mouse = null; this.snapPt = null; this.draw(); });
      c.addEventListener('dblclick', (e) => {
        const hit = this.hitTest(pos(e));
        if (this.app.tool === 'select' && hit && hit.type === 'beam' && this.app.analysis) this.app.showBeamDetail(hit.id);
      });
    }

    onLeftDown(sp, e) {
      const app = this.app;
      const tool = app.tool;
      if (tool === 'select') {
        const hit = this.hitTest(sp);
        if (hit) app.select([hit.id], e.shiftKey || e.ctrlKey);
        else this.box = { a: sp, b: sp, add: e.shiftKey || e.ctrlKey };
        this.draw();
        return;
      }
      if (tool === 'beam') {
        const p = this.findSnap(sp);
        if (!p) { app.status('Add Beam: pick a grid intersection or beam end (snap is on)'); return; }
        if (!this.chain) { this.chain = p; app.status(`Add Beam: start ${M.gridRef(app.project, p)} – pick end point (right-click / Esc to finish)`); }
        else {
          const b = app.addBeam(this.chain, p);
          if (b) this.chain = { x: p.x, y: p.y };
          app.status(`Add Beam: from ${M.gridRef(app.project, this.chain)} – pick next point (right-click / Esc to finish)`);
        }
        this.draw();
        return;
      }
      if (tool === 'column') {
        const p = this.findSnap(sp);
        if (p) app.addColumn(p);
        return;
      }
      if (tool === 'slab') {
        app.addSlabAt(this.s2w(sp));
        return;
      }
      if (tool === 'delete') {
        const hit = this.hitTest(sp);
        if (hit) app.deleteIds([hit.id]);
      }
    }

    onMove(sp) {
      const app = this.app;
      const w = this.s2w(sp);
      if (this.box) { this.box.b = sp; this.draw(); return; }
      this.snapPt = app.tool === 'beam' || app.tool === 'column' ? this.findSnap(sp) : null;
      this.hover = app.tool === 'select' || app.tool === 'delete' ? this.hitTest(sp) : null;
      const pt = this.snapPt || w;
      app.showCoords(pt, this.snapPt ? M.gridRef(app.project, this.snapPt) : '');
      this.draw();
    }

    cancel() { const had = !!this.chain; this.chain = null; this.box = null; this.draw(); return had; }

    // ---------- drawing
    draw() {
      if (!this.w) return;
      const ctx = this.ctx, app = this.app, p = app.project;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = '#0a0e14';
      ctx.fillRect(0, 0, this.w, this.h);
      const floor = M.floorById(p, app.floorId);
      if (!floor) return;
      const sel = new Set(app.selection);
      const an = app.analysis && !app.stale && this.show.results ? app.analysis : null;

      if (this.show.slabs) this.drawSlabs(ctx, p, sel, an);
      this.drawGrids(ctx, p);
      this.drawBeams(ctx, p, sel, an);
      this.drawColumns(ctx, p, sel, an);

      // preview of beam being drawn
      if (app.tool === 'beam' && this.chain && this.mouse) {
        const a = this.w2s(this.chain), b = this.snapPt ? this.w2s(this.snapPt) : this.mouse;
        ctx.strokeStyle = COL.preview; ctx.lineWidth = Math.max(3, app.project.settings.beamB * this.scale);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        const L = this.snapPt ? M.dist(this.chain, this.snapPt) : M.dist(this.chain, this.s2w(this.mouse));
        this.text(ctx, `${Math.round(L)} mm`, (a.x + b.x) / 2 + 8, (a.y + b.y) / 2 - 8, '#9cc0ff', 12, 'left');
      }
      if (this.snapPt) {
        const s = this.w2s(this.snapPt);
        ctx.fillStyle = COL.snap; ctx.globalAlpha = 0.85;
        ctx.beginPath(); ctx.arc(s.x, s.y, 7, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (this.box) {
        const { a, b } = this.box;
        ctx.strokeStyle = COL.box; ctx.setLineDash([5, 4]); ctx.lineWidth = 1;
        ctx.fillStyle = 'rgba(74,163,255,0.08)';
        ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
        ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
        ctx.setLineDash([]);
      }
      // floor title
      const bb = this.bounds();
      const bot = this.w2s({ x: (bb.x1 + bb.x2) / 2, y: bb.y2 });
      this.text(ctx, `FLOOR KEY PLAN: ${floor.beamPrefix}   (${floor.name}, level ${(+floor.level).toFixed(2)} m)`, bot.x, bot.y + 120, COL.title, 18, 'center', '600');
    }

    text(ctx, s, x, y, color, size = 12, align = 'center', weight = '400', angle = 0) {
      ctx.save();
      ctx.translate(x, y);
      if (angle) ctx.rotate(angle);
      ctx.fillStyle = color;
      ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = align; ctx.textBaseline = 'middle';
      ctx.fillText(s, 0, 0);
      ctx.restore();
    }

    drawGrids(ctx, p) {
      const g = M.sortedGrids(p);
      if (!g.x.length || !g.y.length) return;
      const x1 = this.w2s({ x: g.x[0].pos, y: 0 }).x, x2 = this.w2s({ x: g.x[g.x.length - 1].pos, y: 0 }).x;
      const y1 = this.w2s({ x: 0, y: g.y[0].pos }).y, y2 = this.w2s({ x: 0, y: g.y[g.y.length - 1].pos }).y;
      const ext = 34;
      ctx.lineWidth = 1;
      ctx.strokeStyle = COL.grid;
      ctx.setLineDash([10, 4, 2, 4]);
      ctx.beginPath();
      for (const gx of g.x) { const x = this.w2s({ x: gx.pos, y: 0 }).x; ctx.moveTo(x, y1 - ext); ctx.lineTo(x, y2 + ext); }
      for (const gy of g.y) { const y = this.w2s({ x: 0, y: gy.pos }).y; ctx.moveTo(x1 - ext, y); ctx.lineTo(x2 + ext, y); }
      ctx.stroke();
      ctx.setLineDash([]);

      const bubble = (x, y, name) => {
        ctx.strokeStyle = COL.gridText; ctx.lineWidth = 1.2;
        ctx.fillStyle = '#0a0e14';
        ctx.beginPath(); ctx.arc(x, y, BUBBLE_R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        this.text(ctx, name, x, y + 0.5, COL.gridText, name.length > 2 ? 10 : 12);
      };
      const off = ext + BUBBLE_R + (this.show.dims ? 34 : 0);
      for (const gx of g.x) { const x = this.w2s({ x: gx.pos, y: 0 }).x; bubble(x, y1 - off, gx.name); bubble(x, y2 + off, gx.name); }
      for (const gy of g.y) { const y = this.w2s({ x: 0, y: gy.pos }).y; bubble(x1 - off, y, gy.name); bubble(x2 + off, y, gy.name); }

      if (!this.show.dims) return;
      ctx.strokeStyle = COL.dim; ctx.lineWidth = 1;
      const dimH = (yy, flipText) => {
        ctx.beginPath(); ctx.moveTo(x1, yy); ctx.lineTo(x2, yy); ctx.stroke();
        for (let i = 0; i < g.x.length; i++) {
          const x = this.w2s({ x: g.x[i].pos, y: 0 }).x;
          ctx.beginPath(); ctx.moveTo(x - 4, yy + 4); ctx.lineTo(x + 4, yy - 4); ctx.moveTo(x, yy - 6); ctx.lineTo(x, yy + 6); ctx.stroke();
          if (i > 0) {
            const xp = this.w2s({ x: g.x[i - 1].pos, y: 0 }).x;
            const d = Math.round(g.x[i].pos - g.x[i - 1].pos);
            if (x - xp > 20) this.text(ctx, String(d), (x + xp) / 2, yy + (flipText ? 10 : -9), COL.dim, 11);
          }
        }
      };
      const dimV = (xx, side) => {
        ctx.beginPath(); ctx.moveTo(xx, y1); ctx.lineTo(xx, y2); ctx.stroke();
        for (let i = 0; i < g.y.length; i++) {
          const y = this.w2s({ x: 0, y: g.y[i].pos }).y;
          ctx.beginPath(); ctx.moveTo(xx - 4, y + 4); ctx.lineTo(xx + 4, y - 4); ctx.moveTo(xx - 6, y); ctx.lineTo(xx + 6, y); ctx.stroke();
          if (i > 0) {
            const yp = this.w2s({ x: 0, y: g.y[i - 1].pos }).y;
            const d = Math.round(g.y[i].pos - g.y[i - 1].pos);
            if (y - yp > 20) this.text(ctx, String(d), xx + side * 10, (y + yp) / 2, COL.dim, 11, 'center', '400', -Math.PI / 2);
          }
        }
      };
      dimH(y1 - ext - 10, false);
      dimH(y2 + ext + 10, true);
      dimV(x1 - ext - 10, -1);
      dimV(x2 + ext + 10, 1);
    }

    statusColor(d) { return !d ? null : d.ok ? COL.ok : COL.bad; }

    drawSlabs(ctx, p, sel, an) {
      for (const s of M.onFloor(p.slabs, this.app.floorId)) {
        const a = this.w2s({ x: s.x1, y: s.y1 }), b = this.w2s({ x: s.x2, y: s.y2 });
        const d = an && an.design.slabs[s.id];
        ctx.fillStyle = sel.has(s.id) ? 'rgba(255,77,77,0.18)' : this.hover === s ? 'rgba(43,179,163,0.2)' : d && !d.ok ? 'rgba(229,83,75,0.16)' : COL.slab;
        const inset = 6;
        ctx.fillRect(a.x + inset, a.y + inset, b.x - a.x - 2 * inset, b.y - a.y - 2 * inset);
        ctx.strokeStyle = sel.has(s.id) ? COL.beamSel : COL.slabEdge; ctx.lineWidth = 1;
        ctx.strokeRect(a.x + inset, a.y + inset, b.x - a.x - 2 * inset, b.y - a.y - 2 * inset);
        // span direction arrows
        const info = SQ.analysis.slabInfo(s, p.settings);
        const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
        const arrow = (dx, dy, len) => {
          ctx.beginPath(); ctx.moveTo(cx - dx * len, cy - dy * len); ctx.lineTo(cx + dx * len, cy + dy * len); ctx.stroke();
          for (const sg of [1, -1]) {
            const ex = cx + sg * dx * len, ey = cy + sg * dy * len;
            ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - sg * dx * 6 - dy * 4, ey - sg * dy * 6 + dx * 4); ctx.moveTo(ex, ey); ctx.lineTo(ex - sg * dx * 6 + dy * 4, ey - sg * dy * 6 - dx * 4); ctx.stroke();
          }
        };
        ctx.strokeStyle = 'rgba(120,220,205,0.55)';
        const lw = Math.abs(b.x - a.x) * 0.25, lh = Math.abs(b.y - a.y) * 0.25;
        if (info.twoWay) { arrow(1, 0, lw); arrow(0, 1, lh); }
        else if (info.spanDir === 'x') arrow(1, 0, lw); else arrow(0, 1, lh);
        if (this.show.labels) {
          this.text(ctx, `${M.label(p, s)} (${s.thk})`, cx, cy - 14, '#8fe3d6', 11);
          if (d && this.show.results) this.text(ctx, `${d.short.bars.text} / ${d.long.bars.text}`, cx, cy + 14, d.ok ? '#8fe3a0' : '#ff8f88', 10);
        }
      }
    }

    drawBeams(ctx, p, sel, an) {
      for (const b of M.onFloor(p.beams, this.app.floorId)) {
        const a = this.w2s(b.p1), c = this.w2s(b.p2);
        const d = an && an.design.beams[b.id];
        const err = an && an.beams[b.id] && an.beams[b.id].error;
        let color = sel.has(b.id) ? COL.beamSel : this.hover === b ? '#fff27a' : COL.beam;
        if (!sel.has(b.id) && this.hover !== b && (d || err)) color = err ? COL.bad : this.statusColor(d);
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(3, b.b * this.scale);
        ctx.lineCap = 'square';
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke();
        ctx.lineCap = 'butt';
        if (!this.show.labels) continue;
        let ang = Math.atan2(c.y - a.y, c.x - a.x);
        if (ang > Math.PI / 2 + 1e-6 || ang <= -Math.PI / 2 + 1e-6) ang += Math.PI;
        const mx = (a.x + c.x) / 2, my = (a.y + c.y) / 2;
        const nx = Math.sin(ang), ny = -Math.cos(ang);
        const off = Math.max(3, b.b * this.scale) / 2 + 9;
        this.text(ctx, `${M.label(p, b)}(${b.b}x${b.h})`, mx + nx * off, my + ny * off, sel.has(b.id) ? '#ff9a9a' : COL.label, 12, 'center', '500', ang);
        if (d && this.show.results) {
          const s0 = d.spans[0];
          const bots = [...new Set(d.spans.map((s) => s.bot.bars.text))].join('/');
          const tops = [...new Set(d.spans.flatMap((s) => [s.topL.bars.text, s.topR.bars.text]))].join('/');
          this.text(ctx, `T:${tops} B:${bots} ${s0.links.text}`, mx - nx * off, my - ny * off, d.ok ? '#8fe3a0' : '#ff8f88', 10, 'center', '400', ang);
        }
      }
    }

    drawColumns(ctx, p, sel, an) {
      for (const c of M.onFloor(p.columns, this.app.floorId)) {
        const s = this.w2s(c);
        const w = Math.max(8, c.b * this.scale), h = Math.max(8, c.h * this.scale);
        const d = an && an.design.columns[c.id];
        ctx.fillStyle = sel.has(c.id) ? COL.beamSel : this.hover === c ? '#fff27a' : d ? this.statusColor(d) : COL.column;
        ctx.fillRect(s.x - w / 2, s.y - h / 2, w, h);
        ctx.strokeStyle = '#0a0e14'; ctx.lineWidth = 1;
        ctx.strokeRect(s.x - w / 2, s.y - h / 2, w, h);
        if (this.show.labels) this.text(ctx, M.label(p, c), s.x + w / 2 + 4, s.y + h / 2 + 8, '#cfd8e3', 10, 'left');
      }
    }
  }

  SQ.PlanView = PlanView;
})(typeof window !== 'undefined' ? window : globalThis);
