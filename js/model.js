/* STAnly – project data model, geometry helpers and editing operations.
 * Units: plan coordinates in mm, floor levels in m, loads in kN, kN/m, kN/m².
 * Plan axes: x to the right, y downwards (grid 1 at the top, like a drawing sheet).
 */
(function (root) {
  'use strict';
  const SQ = (root.SQ = root.SQ || {});
  const TOL = 1.0; // geometric tolerance, mm

  const GRADES = [
    { name: 'C20/25', fck: 20, fcu: 25 },
    { name: 'C25/30', fck: 25, fcu: 30 },
    { name: 'C28/35', fck: 28, fcu: 35 },
    { name: 'C30/37', fck: 30, fcu: 37 },
    { name: 'C32/40', fck: 32, fcu: 40 },
    { name: 'C35/45', fck: 35, fcu: 45 },
    { name: 'C40/50', fck: 40, fcu: 50 },
  ];

  function defaultSeismic() {
    return {
      enabled: false,
      code: 'EC8', // 'EC8' (EN / MS EN 1998-1) | 'ASCE7' (ASCE 7-16)
      method: 'RSA', // 'RSA' response spectrum + accidental torsion | 'ELF' equivalent lateral force only
      // EC8 / MS EN 1998-1: enter the National Annex values for the site
      agR: 0.07, gammaI: 1.0, spectrumType: 1, ground: 'C', q: 1.5, beta: 0.2,
      S: '', TB: '', TC: '', TD: '', // blank = EN recommended shape for the ground type
      nu: 0.5, driftLimit: 0.005, psi2: 0.3, psiE: 0.3,
      // ASCE 7-16
      SDS: 0.5, SD1: 0.2, S1: 0.15, TL: 8, R: 5, Ie: 1.0, Cd: 4.5, rho: 1.0, asceDriftLimit: 0.02, liveMass: 0,
      // common
      eccentricity: 0.05, damping: 0.05, crackedBeam: 0.5, crackedColumn: 0.5, Ct: 0.075,
    };
  }

  function defaultSettings() {
    return {
      code: 'BS8110', // 'BS8110' | 'EC2'
      grade: 'C25/30',
      fy: 460, // main bars, N/mm²
      fyv: 250, // links, N/mm²
      cover: 25, // mm
      linkDia: 10, // mm
      aggSize: 20, // mm
      Ec: 26, // kN/mm², for elastic deflection
      concreteDensity: 24, // kN/m³
      wallLoad: 2.6, // kN/m² of brick wall elevation (115 mm brick + plaster)
      slabThk: 150,
      slabFinish: 1.5, // kN/m²
      slabLive: 1.5, // kN/m²
      beamB: 200,
      beamH: 500,
      colB: 200,
      colH: 300,
      foundationLevel: -1.5, // m
      bearing: 150, // allowable soil bearing, kPa
      formulas: {}, // user overrides: { BS8110: { key: expr }, EC2: { … } }
      // analysis
      analysisMethod: 'frame', // 'frame' = 3D frame (beams + columns, rigid joints) | 'beam' = continuous beams + column take-down
      baseFixity: 'fixed', // column bases at foundation level: 'fixed' | 'pinned'
      beamTorsion: 0.1, // factor on beam torsion stiffness (cracked torsion; small = secondary beams nearly pinned)
      ec2AlphaCC: 0.85, // EC2 αcc for column checks (MS EN / UK NA value)
      seismic: defaultSeismic(),
    };
  }

  function gridsFromSpacing(names, spacings) {
    let pos = 0;
    return names.map((name, i) => {
      if (i > 0) pos += spacings[i - 1];
      return { name, pos };
    });
  }

  function createProject(name) {
    return {
      version: 1,
      name: name || 'New Project',
      settings: defaultSettings(),
      grids: {
        x: gridsFromSpacing(['A', 'B', 'C', 'D'], [4000, 4000, 4000]),
        y: gridsFromSpacing(['1', '2', '3', '4'], [4000, 4000, 4000]),
      },
      floors: [
        { id: 'F1', name: 'Ground Beam', beamPrefix: 'gb', slabPrefix: 'gs', level: 0 },
        { id: 'F2', name: 'First Floor', beamPrefix: '1b', slabPrefix: '1s', level: 3.6 },
        { id: 'F3', name: 'Roof', beamPrefix: 'rb', slabPrefix: 'rs', level: 7.2 },
      ],
      beams: [],
      columns: [],
      slabs: [],
      nextId: 1,
    };
  }

  // ---------- geometry ----------
  const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  const samePt = (a, b, tol = TOL) => Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol;

  function projectOnSegment(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const L2 = dx * dx + dy * dy;
    if (L2 === 0) return { t: 0, s: 0, d: dist(p, a), q: { x: a.x, y: a.y } };
    const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2;
    const tc = Math.max(0, Math.min(1, t));
    const q = { x: a.x + tc * dx, y: a.y + tc * dy };
    // perpendicular distance to the infinite line
    const perp = Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / Math.sqrt(L2);
    return { t, s: t * Math.sqrt(L2), d: dist(p, q), perp, q };
  }

  const beamLength = (bm) => dist(bm.p1, bm.p2);

  /** Distance along the beam (mm) of point p if p lies on the beam, else null. */
  function pointOnBeam(p, bm, tol = TOL) {
    const pr = projectOnSegment(p, bm.p1, bm.p2);
    const L = beamLength(bm);
    if (pr.perp > tol || pr.s < -tol || pr.s > L + tol) return null;
    return Math.max(0, Math.min(L, pr.s));
  }

  /** Intersection of two segments (non-parallel). Returns {x,y,t,u} with t,u in [0,1] or null. */
  function segIntersection(a1, a2, b1, b2) {
    const rx = a2.x - a1.x, ry = a2.y - a1.y, sx = b2.x - b1.x, sy = b2.y - b1.y;
    const den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-9) return null;
    const qx = b1.x - a1.x, qy = b1.y - a1.y;
    const t = (qx * sy - qy * sx) / den;
    const u = (qx * ry - qy * rx) / den;
    if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
    return { x: a1.x + t * rx, y: a1.y + t * ry, t, u };
  }

  function isParallel(b1, b2) {
    const ax = b1.p2.x - b1.p1.x, ay = b1.p2.y - b1.p1.y, bx = b2.p2.x - b2.p1.x, by = b2.p2.y - b2.p1.y;
    return Math.abs(ax * by - ay * bx) / (Math.hypot(ax, ay) * Math.hypot(bx, by)) < 1e-6;
  }

  // ---------- grids ----------
  function sortedGrids(project) {
    return {
      x: [...project.grids.x].sort((a, b) => a.pos - b.pos),
      y: [...project.grids.y].sort((a, b) => a.pos - b.pos),
    };
  }

  function gridIntersections(project) {
    const pts = [];
    for (const gx of project.grids.x) for (const gy of project.grids.y) pts.push({ x: gx.pos, y: gy.pos, ref: `(${gy.name},${gx.name})` });
    return pts;
  }

  /** Esteem-style grid reference "(row,col)" e.g. (3,B), falling back to coordinates. */
  function gridRef(project, p) {
    const gx = project.grids.x.find((g) => Math.abs(g.pos - p.x) <= TOL);
    const gy = project.grids.y.find((g) => Math.abs(g.pos - p.y) <= TOL);
    if (gx && gy) return `(${gy.name},${gx.name})`;
    return `(${Math.round(p.x)}, ${Math.round(p.y)})`;
  }

  /** Parse "(3,B)", "B,3", "3B"-style refs or "x, y" coordinates in mm. */
  function parseRef(project, str) {
    if (typeof str !== 'string') return null;
    const parts = str.replace(/[()\s]/g, '').split(/[,;]/).filter(Boolean);
    if (parts.length !== 2) return null;
    const find = (arr, n) => arr.find((g) => g.name.toLowerCase() === n.toLowerCase());
    const [a, b] = parts;
    let gy = find(project.grids.y, a), gx = find(project.grids.x, b);
    if (gx && gy) return { x: gx.pos, y: gy.pos };
    gx = find(project.grids.x, a); gy = find(project.grids.y, b);
    if (gx && gy) return { x: gx.pos, y: gy.pos };
    if (isFinite(+a) && isFinite(+b)) return { x: +a, y: +b };
    return null;
  }

  // ---------- members ----------
  function newId(project, prefix) {
    return `${prefix}${project.nextId++}`;
  }
  const floorById = (project, id) => project.floors.find((f) => f.id === id);
  const floorsSorted = (project) => [...project.floors].sort((a, b) => a.level - b.level);
  const onFloor = (list, floorId) => list.filter((m) => m.floorId === floorId);
  const nextMark = (list) => list.reduce((m, x) => Math.max(m, x.mark || 0), 0) + 1;

  function findMember(project, id) {
    return project.beams.find((m) => m.id === id) || project.columns.find((m) => m.id === id) || project.slabs.find((m) => m.id === id) || null;
  }

  function label(project, m) {
    const f = floorById(project, m.floorId) || {};
    if (m.type === 'beam') return `${f.beamPrefix || 'b'}${m.mark}`;
    if (m.type === 'column') return `C${m.mark}`;
    if (m.type === 'slab') return `${f.slabPrefix || 's'}${m.mark}`;
    return m.id;
  }

  function addBeam(project, floorId, p1, p2, props = {}) {
    if (samePt(p1, p2, 10)) return null;
    const dup = project.beams.find(
      (b) => b.floorId === floorId && ((samePt(b.p1, p1) && samePt(b.p2, p2)) || (samePt(b.p1, p2) && samePt(b.p2, p1)))
    );
    if (dup) return null;
    const s = project.settings;
    const beam = Object.assign(
      {
        id: newId(project, 'B'),
        type: 'beam',
        floorId,
        mark: nextMark(onFloor(project.beams, floorId)),
        b: s.beamB,
        h: s.beamH,
        p1: { x: p1.x, y: p1.y },
        p2: { x: p2.x, y: p2.y },
        wallHeight: 0, // m of brick wall carried
        udlG: 0, // extra dead UDL, kN/m
        udlQ: 0, // extra live UDL, kN/m
      },
      props
    );
    project.beams.push(beam);
    return beam;
  }

  function addColumn(project, floorId, p, props = {}) {
    if (project.columns.some((c) => c.floorId === floorId && samePt(c, p))) return null;
    const s = project.settings;
    const col = Object.assign(
      { id: newId(project, 'C'), type: 'column', floorId, mark: nextMark(onFloor(project.columns, floorId)), b: s.colB, h: s.colH, x: p.x, y: p.y },
      props
    );
    project.columns.push(col);
    return col;
  }

  function normRect(r) {
    return { x1: Math.min(r.x1, r.x2), y1: Math.min(r.y1, r.y2), x2: Math.max(r.x1, r.x2), y2: Math.max(r.y1, r.y2) };
  }
  function rectOverlap(a, b) {
    const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
    const h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
    return w > TOL && h > TOL;
  }

  function addSlab(project, floorId, rect, props = {}) {
    const r = normRect(rect);
    if (r.x2 - r.x1 < 100 || r.y2 - r.y1 < 100) return null;
    if (project.slabs.some((s) => s.floorId === floorId && rectOverlap(s, r))) return null;
    const s = project.settings;
    const slab = Object.assign(
      { id: newId(project, 'S'), type: 'slab', floorId, mark: nextMark(onFloor(project.slabs, floorId)), ...r, thk: s.slabThk, finish: s.slabFinish, live: s.slabLive },
      props
    );
    project.slabs.push(slab);
    return slab;
  }

  function deleteMembers(project, ids) {
    const set = new Set(ids);
    project.beams = project.beams.filter((m) => !set.has(m.id));
    project.columns = project.columns.filter((m) => !set.has(m.id));
    project.slabs = project.slabs.filter((m) => !set.has(m.id));
  }

  /** Renumber marks on a floor in drawing order (top-to-bottom, left-to-right). */
  function rearrangeMarks(project, floorId, type) {
    if (type === 'beam') {
      const beams = onFloor(project.beams, floorId);
      const key = (b) => {
        const horiz = Math.abs(b.p2.x - b.p1.x) >= Math.abs(b.p2.y - b.p1.y);
        const minX = Math.min(b.p1.x, b.p2.x), minY = Math.min(b.p1.y, b.p2.y);
        return horiz ? [0, minY, minX] : [1, minX, minY];
      };
      beams.sort((a, b) => {
        const ka = key(a), kb = key(b);
        for (let i = 0; i < 3; i++) if (Math.abs(ka[i] - kb[i]) > TOL) return ka[i] - kb[i];
        return 0;
      });
      beams.forEach((b, i) => (b.mark = i + 1));
    } else if (type === 'column') {
      const cols = onFloor(project.columns, floorId).sort((a, b) => (Math.abs(a.y - b.y) > TOL ? a.y - b.y : a.x - b.x));
      cols.forEach((c, i) => (c.mark = i + 1));
    } else if (type === 'slab') {
      const sl = onFloor(project.slabs, floorId).sort((a, b) => (Math.abs(a.y1 - b.y1) > TOL ? a.y1 - b.y1 : a.x1 - b.x1));
      sl.forEach((s, i) => (s.mark = i + 1));
    }
  }

  /** Find the rectangular panel around point p bounded by beams (falls back to nothing). */
  function detectPanel(project, floorId, p) {
    const beams = onFloor(project.beams, floorId);
    let left = -Infinity, right = Infinity, top = -Infinity, bottom = Infinity;
    for (const b of beams) {
      const vert = Math.abs(b.p1.x - b.p2.x) <= TOL;
      const horiz = Math.abs(b.p1.y - b.p2.y) <= TOL;
      if (vert) {
        const y0 = Math.min(b.p1.y, b.p2.y), y1 = Math.max(b.p1.y, b.p2.y);
        if (p.y < y0 - TOL || p.y > y1 + TOL) continue;
        if (b.p1.x < p.x && b.p1.x > left) left = b.p1.x;
        if (b.p1.x > p.x && b.p1.x < right) right = b.p1.x;
      } else if (horiz) {
        const x0 = Math.min(b.p1.x, b.p2.x), x1 = Math.max(b.p1.x, b.p2.x);
        if (p.x < x0 - TOL || p.x > x1 + TOL) continue;
        if (b.p1.y < p.y && b.p1.y > top) top = b.p1.y;
        if (b.p1.y > p.y && b.p1.y < bottom) bottom = b.p1.y;
      }
    }
    if (![left, right, top, bottom].every(isFinite)) return null;
    return { x1: left, y1: top, x2: right, y2: bottom };
  }

  /** Add columns at beam ends that are not framing into another beam. */
  function autoColumns(project, floorId) {
    const beams = onFloor(project.beams, floorId);
    let n = 0;
    for (const b of beams) {
      for (const p of [b.p1, b.p2]) {
        const onInterior = beams.some((o) => {
          if (o === b) return false;
          const s = pointOnBeam(p, o);
          return s !== null && s > TOL && s < beamLength(o) - TOL;
        });
        if (!onInterior && addColumn(project, floorId, p)) n++;
      }
    }
    rearrangeMarks(project, floorId, 'column');
    return n;
  }

  /** Create slabs in every beam-bounded panel found at the centre of each grid bay. */
  function autoSlabs(project, floorId) {
    const g = sortedGrids(project);
    let n = 0;
    for (let i = 0; i < g.x.length - 1; i++) {
      for (let j = 0; j < g.y.length - 1; j++) {
        const c = { x: (g.x[i].pos + g.x[i + 1].pos) / 2, y: (g.y[j].pos + g.y[j + 1].pos) / 2 };
        const r = detectPanel(project, floorId, c);
        if (r && addSlab(project, floorId, r)) n++;
      }
    }
    rearrangeMarks(project, floorId, 'slab');
    return n;
  }

  /** Replace the target floor's members with a copy of the source floor's. */
  function copyFloor(project, fromId, toId) {
    deleteMembers(project, [...onFloor(project.beams, toId), ...onFloor(project.columns, toId), ...onFloor(project.slabs, toId)].map((m) => m.id));
    for (const list of ['beams', 'columns', 'slabs']) {
      for (const m of onFloor(project[list], fromId)) {
        const c = JSON.parse(JSON.stringify(m));
        c.id = newId(project, m.id[0]);
        c.floorId = toId;
        project[list].push(c);
      }
    }
  }

  /** Make sure a loaded file has every field this version expects. */
  function normalise(p) {
    const base = createProject(p.name);
    p.settings = Object.assign(defaultSettings(), p.settings || {});
    p.settings.seismic = Object.assign(defaultSeismic(), p.settings.seismic || {});
    p.grids = p.grids || base.grids;
    p.floors = p.floors && p.floors.length ? p.floors : base.floors;
    p.beams = (p.beams || []).map((b) => Object.assign({ type: 'beam', wallHeight: 0, udlG: 0, udlQ: 0 }, b));
    p.columns = (p.columns || []).map((c) => Object.assign({ type: 'column' }, c));
    p.slabs = (p.slabs || []).map((s) => Object.assign({ type: 'slab' }, s));
    const maxId = [...p.beams, ...p.columns, ...p.slabs].reduce((m, x) => Math.max(m, parseInt(String(x.id).slice(1), 10) || 0), 0);
    p.nextId = Math.max(p.nextId || 1, maxId + 1);
    return p;
  }

  /** Demo project: a small two-storey house on an irregular grid. */
  function sampleProject() {
    const p = createProject('Sample House');
    p.grids.x = gridsFromSpacing(['A', 'B', 'B1', 'C', 'D'], [2500, 500, 1000, 3000]);
    p.grids.y = gridsFromSpacing(['1', '2', '3', '4', '5', '6'], [1500, 1500, 1000, 2000, 1000]);
    const P = (ref) => parseRef(p, ref);
    const layout = [
      ['(1,A)', '(1,D)'], ['(1,D)', '(6,D)'], ['(6,D)', '(6,A)'], ['(6,A)', '(1,A)'],
      ['(2,A)', '(2,C)'], ['(3,B1)', '(3,D)'], ['(4,A)', '(4,B1)'], ['(1,C)', '(3,C)'], ['(2,B1)', '(6,B1)'],
    ];
    const cols = ['(1,A)', '(1,C)', '(1,D)', '(2,A)', '(4,A)', '(6,A)', '(3,B1)', '(3,D)', '(6,B1)', '(6,D)'];
    for (const f of p.floors) {
      layout.forEach(([a, b], i) => {
        const perimeter = i < 4;
        addBeam(p, f.id, P(a), P(b), { wallHeight: f.id === 'F3' ? 0 : perimeter ? 3.0 : 2.8 });
      });
      cols.forEach((c) => addColumn(p, f.id, P(c)));
      rearrangeMarks(p, f.id, 'beam');
      rearrangeMarks(p, f.id, 'column');
      if (f.id !== 'F1') autoSlabs(p, f.id); // ground slab is on grade
    }
    return p;
  }

  SQ.TOL = TOL;
  SQ.GRADES = GRADES;
  SQ.model = {
    TOL, GRADES, defaultSettings, defaultSeismic, createProject, sampleProject, normalise, gridsFromSpacing,
    dist, samePt, projectOnSegment, beamLength, pointOnBeam, segIntersection, isParallel,
    sortedGrids, gridIntersections, gridRef, parseRef,
    floorById, floorsSorted, onFloor, findMember, label,
    addBeam, addColumn, addSlab, deleteMembers, rearrangeMarks, detectPanel, autoColumns, autoSlabs, copyFloor,
    normRect, rectOverlap,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = SQ;
})(typeof window !== 'undefined' ? window : globalThis);
