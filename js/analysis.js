/* STAnly – structural analysis.
 *  1. Slab loads are distributed to the supporting beams by 45° yield lines (two-way)
 *     or to the long edges (one-way, ly/lx > 2).
 *  2. Each beam is analysed as a continuous beam (2D Euler–Bernoulli FEM) on its supports:
 *     columns, or other beams it frames into. Secondary beams are solved first and their
 *     reactions become point loads on the beams that carry them.
 *  3. Pattern loading envelopes for the ultimate limit state.
 *  4. Column load take-down from the roof to the foundation, with pad footing sizing.
 */
(function (root) {
  'use strict';
  const SQ = (root.SQ = root.SQ || {});
  const M = SQ.model;
  const TOL = M.TOL;

  const FACTORS = {
    BS8110: { gMax: 1.4, gMin: 1.0, q: 1.6 },
    EC2: { gMax: 1.35, gMin: 1.0, q: 1.5 },
  };

  // ---------------------------------------------------------------- slab loads
  function slabInfo(slab, settings) {
    const wx = slab.x2 - slab.x1, wy = slab.y2 - slab.y1;
    const lx = Math.min(wx, wy), ly = Math.max(wx, wy);
    const twoWay = ly / lx <= 2;
    const F = SQ.formula;
    const nG = F.calc('slabDead', { thk: slab.thk / 1000, density: settings.concreteDensity, finish: +slab.finish || 0 });
    const nQ = F.calc('slabLive', { live: +slab.live || 0 });
    return { lx, ly, twoWay, nG, nQ, spanDir: wx <= wy ? 'x' : 'y' };
  }

  /** Edge load profiles: w(e) = n * f(e), f in m, e in mm measured from edge start. */
  function slabEdges(slab, info) {
    const c = [
      { x: slab.x1, y: slab.y1 }, { x: slab.x2, y: slab.y1 }, { x: slab.x2, y: slab.y2 }, { x: slab.x1, y: slab.y2 },
    ];
    const edges = [];
    for (let i = 0; i < 4; i++) {
      const a = c[i], b = c[(i + 1) % 4];
      const len = M.dist(a, b);
      const isLong = Math.abs(len - info.ly) < TOL;
      let profile;
      if (info.twoWay) {
        const k = Math.min(info.lx / 2, len / 2);
        profile = [[0, 0], [k, k / 1000], [len - k, k / 1000], [len, 0]];
      } else if (isLong) {
        profile = [[0, info.lx / 2000], [len, info.lx / 2000]];
      } else profile = null; // one-way slab: short edges carry nothing
      if (profile) edges.push({ a, b, len, profile });
    }
    return edges;
  }

  function evalProfile(profile, e) {
    if (e <= profile[0][0]) return profile[0][1];
    for (let i = 1; i < profile.length; i++) {
      const [e0, f0] = profile[i - 1], [e1, f1] = profile[i];
      if (e <= e1 + 1e-9) return e1 - e0 < 1e-9 ? f1 : f0 + ((f1 - f0) * (e - e0)) / (e1 - e0);
    }
    return profile[profile.length - 1][1];
  }

  /** Apply one slab edge to all collinear beams. Returns covered length (mm). */
  function applyEdgeToBeams(edge, n, cat, beams, loads, src, calc) {
    let covered = 0;
    for (const bm of beams) {
      const L = M.beamLength(bm);
      const pa = M.projectOnSegment(edge.a, bm.p1, bm.p2), pb = M.projectOnSegment(edge.b, bm.p1, bm.p2);
      if (pa.perp > TOL || pb.perp > TOL) continue;
      const sA = pa.s, sB = pb.s, sign = sB >= sA ? 1 : -1;
      const s0 = Math.max(Math.min(sA, sB), 0), s1 = Math.min(Math.max(sA, sB), L);
      if (s1 - s0 <= TOL) continue;
      covered += s1 - s0;
      if (!n) continue;
      const pts = new Set([s0, s1]);
      for (const [e] of edge.profile) {
        const s = sA + sign * e;
        if (s > s0 && s < s1) pts.add(s);
      }
      const arr = [...pts].sort((x, y) => x - y);
      for (let i = 0; i < arr.length - 1; i++) {
        const a = arr[i], b = arr[i + 1];
        if (b - a < 1e-6) continue;
        const wa = n * evalProfile(edge.profile, (a - sA) * sign);
        const wb = n * evalProfile(edge.profile, (b - sA) * sign);
        if (wa === 0 && wb === 0) continue;
        loads.get(bm.id).dist.push({ a, b, wa, wb, cat, src, calc });
      }
    }
    return covered;
  }

  // ---------------------------------------------------------------- topology
  function findSupports(project, floor, beams, columns, warnings) {
    const topo = new Map();
    for (const b of beams) topo.set(b.id, { supports: [] });
    const lab = (m) => M.label(project, m);

    const addSup = (bid, sup) => {
      const list = topo.get(bid).supports;
      const ex = list.find((x) => Math.abs(x.s - sup.s) < TOL);
      if (ex) {
        if (ex.kind === 'beam' && sup.kind === 'column') Object.assign(ex, sup);
        return;
      }
      list.push(sup);
    };

    // columns
    for (const b of beams) {
      for (const c of columns) {
        const s = M.pointOnBeam(c, b);
        if (s !== null) addSup(b.id, { s, kind: 'column', ref: c.id });
      }
    }
    // beam ends framing into another beam's span
    for (const b of beams) {
      for (const [end, p] of [[0, b.p1], [1, b.p2]]) {
        const s = end === 0 ? 0 : M.beamLength(b);
        if (topo.get(b.id).supports.some((x) => Math.abs(x.s - s) < TOL)) continue;
        let carrier = null;
        for (const o of beams) {
          if (o === b) continue;
          const so = M.pointOnBeam(p, o);
          if (so !== null && so > TOL && so < M.beamLength(o) - TOL) { carrier = o; break; }
        }
        if (carrier) addSup(b.id, { s, kind: 'beam', ref: carrier.id });
        else
          warnings.push(`${floor.name}: ${lab(b)} end ${M.gridRef(project, p)} has no column or supporting beam (treated as free end).`);
      }
    }
    // crossing beams with no column: the deeper (then longer) beam carries the other
    for (let i = 0; i < beams.length; i++) {
      for (let j = i + 1; j < beams.length; j++) {
        const A = beams[i], B = beams[j];
        const X = M.segIntersection(A.p1, A.p2, B.p1, B.p2);
        if (!X) continue;
        const sA = X.t * M.beamLength(A), sB = X.u * M.beamLength(B);
        const interiorA = sA > TOL && sA < M.beamLength(A) - TOL, interiorB = sB > TOL && sB < M.beamLength(B) - TOL;
        if (!interiorA || !interiorB) continue;
        if (columns.some((c) => M.samePt(c, X))) continue;
        const primaryA = A.h !== B.h ? A.h > B.h : M.beamLength(A) >= M.beamLength(B);
        if (primaryA) addSup(B.id, { s: sB, kind: 'beam', ref: A.id });
        else addSup(A.id, { s: sA, kind: 'beam', ref: B.id });
      }
    }
    for (const t of topo.values()) t.supports.sort((a, b) => a.s - b.s);
    return topo;
  }

  /** Order beams so that each beam is solved before the beams that carry it. */
  function solveOrder(beams, topo) {
    const indeg = new Map(beams.map((b) => [b.id, 0]));
    const out = new Map(beams.map((b) => [b.id, []]));
    for (const b of beams) {
      for (const s of topo.get(b.id).supports) {
        if (s.kind === 'beam') {
          out.get(b.id).push(s.ref);
          indeg.set(s.ref, indeg.get(s.ref) + 1);
        }
      }
    }
    const q = beams.filter((b) => indeg.get(b.id) === 0).map((b) => b.id);
    const order = [];
    while (q.length) {
      const id = q.shift();
      order.push(id);
      for (const t of out.get(id)) {
        indeg.set(t, indeg.get(t) - 1);
        if (indeg.get(t) === 0) q.push(t);
      }
    }
    const cyclic = beams.filter((b) => !order.includes(b.id)).map((b) => b.id);
    return { order, cyclic };
  }

  // ---------------------------------------------------------------- beam FEM
  /** Banded LU (no pivoting) for the symmetric positive-definite beam stiffness. */
  function bandFactor(A, n, hb) {
    let maxDiag = 0;
    for (let i = 0; i < n; i++) maxDiag = Math.max(maxDiag, Math.abs(A[i * n + i]));
    for (let k = 0; k < n; k++) {
      const piv = A[k * n + k];
      if (Math.abs(piv) < 1e-10 * maxDiag) return false;
      const iEnd = Math.min(n - 1, k + hb);
      for (let i = k + 1; i <= iEnd; i++) {
        const f = A[i * n + k] / piv;
        if (f === 0) continue;
        A[i * n + k] = f;
        for (let j = k + 1; j <= iEnd; j++) A[i * n + j] -= f * A[k * n + j];
      }
    }
    return true;
  }
  function bandSolve(A, n, hb, b) {
    const x = Float64Array.from(b);
    for (let i = 0; i < n; i++) for (let k = Math.max(0, i - hb); k < i; k++) x[i] -= A[i * n + k] * x[k];
    for (let i = n - 1; i >= 0; i--) {
      for (let j = i + 1; j <= Math.min(n - 1, i + hb); j++) x[i] -= A[i * n + j] * x[j];
      x[i] /= A[i * n + i];
    }
    return x;
  }

  /**
   * Continuous beam analysis.
   * @param {number} Lmm length
   * @param {number[]} supportsMm support positions (vertical restraint, free rotation)
   * @param {object[]} dist  {a,b (mm), wa,wb (kN/m), cat:'G'|'Q'}
   * @param {object[]} points {s (mm), P (kN, downward), cat}
   * @param {number} EI kN·m²
   * @param {object} fac load factors {gMax,gMin,q}
   */
  function solveBeam(Lmm, supportsMm, dist, points, EI, fac) {
    const L = Lmm / 1000;
    const sup = [...new Set(supportsMm.map((s) => +(s / 1000).toFixed(6)))].sort((a, b) => a - b);
    if (sup.length < 2) return { error: 'Beam needs at least two supports (columns or supporting beams).' };

    // regions: spans between supports and cantilever overhangs
    const bounds = [...new Set([0, ...sup, L].map((v) => +v.toFixed(6)))].sort((a, b) => a - b);
    const regions = [];
    for (let i = 0; i < bounds.length - 1; i++) {
      const x0 = bounds[i], x1 = bounds[i + 1];
      if (x1 - x0 < 1e-6) continue;
      const leftSup = sup.some((s) => Math.abs(s - x0) < 1e-6), rightSup = sup.some((s) => Math.abs(s - x1) < 1e-6);
      regions.push({ x0, x1, type: leftSup && rightSup ? 'span' : 'cantilever', fixedEnd: leftSup ? 'left' : 'right' });
    }
    const regionOf = (x) => {
      for (let i = 0; i < regions.length; i++) if (x <= regions[i].x1 + 1e-9) return i;
      return regions.length - 1;
    };

    // mesh
    const keyPts = new Set(bounds);
    for (const d of dist) { keyPts.add(+(d.a / 1000).toFixed(6)); keyPts.add(+(d.b / 1000).toFixed(6)); }
    for (const p of points) keyPts.add(+(p.s / 1000).toFixed(6));
    const kp = [...keyPts].filter((x) => x >= -1e-9 && x <= L + 1e-9).sort((a, b) => a - b);
    const maxLen = Math.max(L / 80, 0.02);
    const xs = [kp[0]];
    for (let i = 1; i < kp.length; i++) {
      const len = kp[i] - kp[i - 1];
      if (len < 1e-6) continue;
      const n = Math.ceil(len / maxLen);
      for (let k = 1; k <= n; k++) xs.push(kp[i - 1] + (len * k) / n);
    }
    const N = xs.length, ndof = 2 * N, nel = N - 1;
    const nodeAt = (x) => {
      let best = 0;
      for (let i = 1; i < N; i++) if (Math.abs(xs[i] - x) < Math.abs(xs[best] - x)) best = i;
      return best;
    };
    const supNodes = sup.map(nodeAt);

    // stiffness
    const K = new Float64Array(ndof * ndof);
    for (let e = 0; e < nel; e++) {
      const l = xs[e + 1] - xs[e];
      const c = EI / (l * l * l);
      const ke = [
        [12, 6 * l, -12, 6 * l], [6 * l, 4 * l * l, -6 * l, 2 * l * l],
        [-12, -6 * l, 12, -6 * l], [6 * l, 2 * l * l, -6 * l, 4 * l * l],
      ];
      const dofs = [2 * e, 2 * e + 1, 2 * e + 2, 2 * e + 3];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) K[dofs[i] * ndof + dofs[j]] += c * ke[i][j];
    }
    const Kc = Float64Array.from(K);
    for (const n of supNodes) {
      const d = 2 * n;
      const diag = K[d * ndof + d] || 1;
      for (let j = 0; j < ndof; j++) { Kc[d * ndof + j] = 0; Kc[j * ndof + d] = 0; }
      Kc[d * ndof + d] = diag;
    }
    const HB = 3;
    if (!bandFactor(Kc, ndof, HB)) return { error: 'Beam is unstable (mechanism) – check supports.' };

    // element load intensities per case (cat + region)
    const elemQ = (e, cat, r) => {
      const xa = xs[e], xb = xs[e + 1];
      if (regionOf((xa + xb) / 2) !== r) return [0, 0];
      let q1 = 0, q2 = 0;
      for (const d of dist) {
        if (d.cat !== cat) continue;
        const a = d.a / 1000, b = d.b / 1000;
        if (xa < a - 1e-7 || xb > b + 1e-7 || b - a < 1e-9) continue;
        q1 += d.wa + ((d.wb - d.wa) * (xa - a)) / (b - a);
        q2 += d.wa + ((d.wb - d.wa) * (xb - a)) / (b - a);
      }
      return [q1, q2];
    };
    const feq = (l, q1, q2) => [
      (-l * (7 * q1 + 3 * q2)) / 20, (-l * l * (3 * q1 + 2 * q2)) / 60,
      (-l * (3 * q1 + 7 * q2)) / 20, (l * l * (2 * q1 + 3 * q2)) / 60,
    ];

    const solveCase = (cat, r) => {
      const P = new Float64Array(ndof);
      const eq = [];
      for (let e = 0; e < nel; e++) {
        const [q1, q2] = elemQ(e, cat, r);
        const f = feq(xs[e + 1] - xs[e], q1, q2);
        eq.push(f);
        for (let i = 0; i < 4; i++) P[2 * e + i] += f[i];
      }
      const nodalDown = new Float64Array(N);
      for (const p of points) {
        if (p.cat !== cat) continue;
        const x = p.s / 1000;
        let reg = regionOf(x);
        if (reg !== r) continue;
        const n = nodeAt(x);
        P[2 * n] -= p.P;
        nodalDown[n] += p.P;
      }
      const Pc = Float64Array.from(P);
      for (const n of supNodes) Pc[2 * n] = 0;
      const d = bandSolve(Kc, ndof, HB, Pc);
      // element end forces -> internal M (sagging +) and V
      const Mst = new Float64Array(2 * nel), Vst = new Float64Array(2 * nel);
      const nodeF = new Float64Array(N);
      for (let e = 0; e < nel; e++) {
        const l = xs[e + 1] - xs[e];
        const c = EI / (l * l * l);
        const de = [d[2 * e], d[2 * e + 1], d[2 * e + 2], d[2 * e + 3]];
        const ke = [
          [12, 6 * l, -12, 6 * l], [6 * l, 4 * l * l, -6 * l, 2 * l * l],
          [-12, -6 * l, 12, -6 * l], [6 * l, 2 * l * l, -6 * l, 4 * l * l],
        ];
        const f = [0, 0, 0, 0];
        for (let i = 0; i < 4; i++) {
          let s = 0;
          for (let j = 0; j < 4; j++) s += ke[i][j] * de[j];
          f[i] = c * s - eq[e][i];
        }
        Mst[2 * e] = -f[1]; Vst[2 * e] = f[0];
        Mst[2 * e + 1] = f[3]; Vst[2 * e + 1] = -f[2];
        nodeF[e] += f[0]; nodeF[e + 1] += f[2];
      }
      const R = supNodes.map((n) => nodeF[n] + nodalDown[n]);
      const v = new Float64Array(N);
      for (let i = 0; i < N; i++) v[i] = d[2 * i];
      return { M: Mst, V: Vst, R, v };
    };

    const nr = regions.length;
    const G = [], Q = [];
    for (let r = 0; r < nr; r++) { G.push(solveCase('G', r)); Q.push(solveCase('Q', r)); }

    // load combinations (pattern loading)
    const combos = [];
    const all = (val) => new Array(nr).fill(val);
    combos.push({ name: 'All spans max', g: all(fac.gMax), q: all(fac.q) });
    if (nr > 1) {
      combos.push({ name: 'Odd spans loaded', g: regions.map((_, i) => (i % 2 === 0 ? fac.gMax : fac.gMin)), q: regions.map((_, i) => (i % 2 === 0 ? fac.q : fac.qMin || 0)) });
      combos.push({ name: 'Even spans loaded', g: regions.map((_, i) => (i % 2 === 1 ? fac.gMax : fac.gMin)), q: regions.map((_, i) => (i % 2 === 1 ? fac.q : fac.qMin || 0)) });
      for (let k = 0; k < nr - 1; k++) {
        combos.push({
          name: `Adjacent spans ${k + 1}-${k + 2} loaded`,
          g: regions.map((_, i) => (i === k || i === k + 1 ? fac.gMax : fac.gMin)),
          q: regions.map((_, i) => (i === k || i === k + 1 ? fac.q : fac.qMin || 0)),
        });
      }
    }
    const nst = 2 * nel;
    const Mmax = new Float64Array(nst).fill(-Infinity), Mmin = new Float64Array(nst).fill(Infinity);
    const Vmax = new Float64Array(nst).fill(-Infinity), Vmin = new Float64Array(nst).fill(Infinity);
    const Rmax = new Array(sup.length).fill(-Infinity);
    for (const c of combos) {
      for (let k = 0; k < nst; k++) {
        let m = 0, v = 0;
        for (let r = 0; r < nr; r++) {
          m += c.g[r] * G[r].M[k] + c.q[r] * Q[r].M[k];
          v += c.g[r] * G[r].V[k] + c.q[r] * Q[r].V[k];
        }
        if (m > Mmax[k]) Mmax[k] = m;
        if (m < Mmin[k]) Mmin[k] = m;
        if (v > Vmax[k]) Vmax[k] = v;
        if (v < Vmin[k]) Vmin[k] = v;
      }
      for (let s = 0; s < sup.length; s++) {
        let R = 0;
        for (let r = 0; r < nr; r++) R += c.g[r] * G[r].R[s] + c.q[r] * Q[r].R[s];
        if (R > Rmax[s]) Rmax[s] = R;
      }
    }
    const stX = new Float64Array(nst);
    for (let e = 0; e < nel; e++) { stX[2 * e] = xs[e]; stX[2 * e + 1] = xs[e + 1]; }

    // characteristic (unfactored) reactions and SLS deflection, all spans loaded
    const RG = sup.map((_, s) => G.reduce((t, c) => t + c.R[s], 0));
    const RQ = sup.map((_, s) => Q.reduce((t, c) => t + c.R[s], 0));
    const vSLS = new Float64Array(N);
    for (let i = 0; i < N; i++) for (let r = 0; r < nr; r++) vSLS[i] += (fac.slsG ?? 1) * G[r].v[i] + (fac.slsQ ?? 1) * Q[r].v[i];

    // per-region design values
    regionDesignValues(regions, { x: stX, Mmax, Mmin, Vmax, Vmin });
    for (const reg of regions) {
      let dmax = 0;
      for (let i = 0; i < N; i++) if (xs[i] >= reg.x0 - 1e-9 && xs[i] <= reg.x1 + 1e-9) dmax = Math.max(dmax, Math.abs(vSLS[i]));
      reg.deflection = dmax * 1000;
    }

    return {
      L, supports: sup, regions, combos: combos.map((c) => c.name),
      stations: { x: Array.from(stX), Mmax: Array.from(Mmax), Mmin: Array.from(Mmin), Vmax: Array.from(Vmax), Vmin: Array.from(Vmin) },
      nodes: Array.from(xs), deflection: Array.from(vSLS, (v) => v * 1000),
      RG, RQ, Rult: Rmax,
    };
  }

  /**
   * Design values per region (span or cantilever) from station envelopes.
   * Stations come in pairs: index 2e is the left end of interval e, 2e+1 its right end (m, kNm, kN; sagging +).
   */
  function regionDesignValues(regions, st) {
    const nst = st.x.length;
    for (const reg of regions) {
      reg.length = reg.x1 - reg.x0;
      let msag = 0, xsag = (reg.x0 + reg.x1) / 2, mhL = 0, mhR = 0, vL = 0, vR = 0;
      for (let k = 0; k < nst; k++) {
        const x = st.x[k];
        if (x < reg.x0 - 1e-9 || x > reg.x1 + 1e-9) continue;
        const inside = k % 2 === 0 ? x < reg.x1 - 1e-9 : x > reg.x0 + 1e-9; // station belongs to this region
        if (!inside) continue;
        if (st.Mmax[k] > msag) { msag = st.Mmax[k]; xsag = x; }
        const nearL = x - reg.x0 <= reg.length * 0.2, nearR = reg.x1 - x <= reg.length * 0.2;
        if (nearL) { mhL = Math.min(mhL, st.Mmin[k]); vL = Math.max(vL, Math.abs(st.Vmax[k]), Math.abs(st.Vmin[k])); }
        if (nearR) { mhR = Math.min(mhR, st.Mmin[k]); vR = Math.max(vR, Math.abs(st.Vmax[k]), Math.abs(st.Vmin[k])); }
      }
      Object.assign(reg, { Msag: msag, xSag: xsag, MhogL: mhL, MhogR: mhR, VL: vL, VR: vR });
    }
    return regions;
  }

  // ---------------------------------------------------------------- project analysis
  function analyseProject(project) {
    const st = project.settings;
    const F = SQ.formula;
    const fac = F.factors(project); // derived from the (editable) combination formulas
    const grade = M.GRADES.find((g) => g.name === st.grade) || M.GRADES[1];
    const out = {
      code: st.code, factors: fac, time: new Date().toISOString(),
      beams: {}, columns: {}, slabs: {}, foundations: [], warnings: [], errors: [],
    };
    const floors = M.floorsSorted(project).reverse(); // roof first
    let carry = []; // column loads arriving from the storey above

    floors.forEach((floor, fi) => {
      const below = floors[fi + 1];
      const beams = M.onFloor(project.beams, floor.id);
      const columns = M.onFloor(project.columns, floor.id);
      const slabs = M.onFloor(project.slabs, floor.id);
      const loads = new Map(beams.map((b) => [b.id, { dist: [], points: [] }]));
      const fromAbove = new Map();

      // beam self weight, walls and extra UDLs
      for (const b of beams) {
        const L = M.beamLength(b);
        const swVars = { b: b.b / 1000, h: b.h / 1000, density: st.concreteDensity };
        const sw = F.calc('selfWeight', swVars);
        const l = loads.get(b.id).dist;
        l.push({ a: 0, b: L, wa: sw, wb: sw, cat: 'G', src: 'beam self weight', calc: F.explain('selfWeight', swVars) + ' kN/m' });
        if (+b.wallHeight > 0) {
          const wVars = { height: +b.wallHeight, unitLoad: st.wallLoad };
          const w = F.calc('wallLoad', wVars);
          l.push({ a: 0, b: L, wa: w, wb: w, cat: 'G', src: 'brick wall', calc: F.explain('wallLoad', wVars) + ' kN/m' });
        }
        if (+b.udlG) l.push({ a: 0, b: L, wa: +b.udlG, wb: +b.udlG, cat: 'G', src: 'extra dead UDL', calc: `entered on beam = ${(+b.udlG).toFixed(2)} kN/m` });
        if (+b.udlQ) l.push({ a: 0, b: L, wa: +b.udlQ, wb: +b.udlQ, cat: 'Q', src: 'extra live UDL', calc: `entered on beam = ${(+b.udlQ).toFixed(2)} kN/m` });
      }

      // slabs
      for (const s of slabs) {
        const info = slabInfo(s, st);
        const edges = slabEdges(s, info);
        let uncovered = 0;
        const lab = M.label(project, s);
        for (const e of edges) {
          const shape = !info.twoWay ? 'uniform (one-way)' : Math.abs(e.len - info.lx) < M.TOL ? 'triangular (two-way, short edge)' : 'trapezoidal (two-way, long edge)';
          const lxm = info.lx / 1000;
          const why = (n, nm) => `slab ${lab}: ${nm} = ${n.toFixed(2)} kN/m², lx = ${lxm.toFixed(2)} m, ${shape}, peak = ${nm}·lx/2 = ${n.toFixed(2)}×${lxm.toFixed(2)}/2 = ${((n * lxm) / 2).toFixed(2)} kN/m`;
          const cov = applyEdgeToBeams(e, info.nG, 'G', beams, loads, `slab ${lab}`, why(info.nG, 'Gk'));
          applyEdgeToBeams(e, info.nQ, 'Q', beams, loads, `slab ${lab}`, why(info.nQ, 'Qk'));
          uncovered += Math.max(0, e.len - cov);
        }
        if (uncovered > 10) out.warnings.push(`${floor.name}: slab ${lab} has ${Math.round(uncovered)} mm of loaded edge with no beam below – that load is lost.`);
        out.slabs[s.id] = { ...info, floorId: floor.id };
      }

      // columns from the floor above
      for (const c of carry) {
        const col = columns.find((k) => M.samePt(k, c));
        if (col) { fromAbove.set(col.id, c); continue; }
        let target = null, sBest = null;
        for (const b of beams) {
          const s = M.pointOnBeam(c, b);
          if (s === null) continue;
          if (!target || (s > TOL && s < M.beamLength(b) - TOL)) { target = b; sBest = s; }
        }
        if (target) {
          loads.get(target.id).points.push({ s: sBest, P: c.G, cat: 'G', src: `column ${c.label} above`, calc: 'dead load carried down the column above' });
          loads.get(target.id).points.push({ s: sBest, P: c.Q, cat: 'Q', src: `column ${c.label} above`, calc: 'live load carried down the column above' });
          out.warnings.push(`${floor.name}: column ${c.label} from the floor above lands on beam ${M.label(project, target)} (transfer beam).`);
        } else out.errors.push(`${floor.name}: column ${c.label} from the floor above has nothing under it at ${M.gridRef(project, c)}.`);
      }

      // supports, order, solve
      const topo = findSupports(project, floor, beams, columns, out.warnings);
      const { order, cyclic } = solveOrder(beams, topo);
      for (const id of cyclic) {
        const b = beams.find((x) => x.id === id);
        out.beams[id] = { error: 'Beams support each other in a loop – add a column at one of the junctions.', floorId: floor.id };
        out.errors.push(`${floor.name}: ${M.label(project, b)} – circular beam-on-beam support.`);
      }
      const colLoads = new Map(columns.map((c) => [c.id, { G: 0, Q: 0, Rult: 0 }]));
      for (const id of order) {
        const b = beams.find((x) => x.id === id);
        const L = M.beamLength(b);
        const sups = topo.get(id).supports;
        const ld = loads.get(id);
        const EI = st.Ec * 1e6 * ((b.b / 1000) * Math.pow(b.h / 1000, 3)) / 12;
        const res = solveBeam(L, sups.map((s) => s.s), ld.dist, ld.points, EI, fac);
        res.floorId = floor.id;
        res.loads = ld;
        if (res.error) {
          out.errors.push(`${floor.name}: ${M.label(project, b)} – ${res.error}`);
          out.beams[id] = res;
          continue;
        }
        res.supportInfo = sups.map((s, i) => ({ ...s, ref: s.ref, RG: res.RG[i], RQ: res.RQ[i], Rult: res.Rult[i] }));
        for (const s of res.supportInfo) {
          if (s.kind === 'column') {
            const cl = colLoads.get(s.ref);
            cl.G += s.RG; cl.Q += s.RQ; cl.Rult += s.Rult;
          } else {
            const carrier = beams.find((x) => x.id === s.ref);
            const sc = M.pointOnBeam(s.s === 0 ? b.p1 : s.s >= L - TOL ? b.p2 : pointAlong(b, s.s), carrier);
            loads.get(s.ref).points.push({ s: sc, P: s.RG, cat: 'G', src: `beam ${M.label(project, b)}`, calc: `dead load reaction of ${M.label(project, b)} at this point` });
            loads.get(s.ref).points.push({ s: sc, P: s.RQ, cat: 'Q', src: `beam ${M.label(project, b)}`, calc: `live load reaction of ${M.label(project, b)} at this point` });
          }
        }
        out.beams[id] = res;
      }

      // column take-down
      const hCol = floor.level - (below ? below.level : st.foundationLevel);
      carry = columns.map((c) => {
        const cl = colLoads.get(c.id);
        const above = fromAbove.get(c.id) || { G: 0, Q: 0 };
        const sw = F.calc('selfWeight', { b: c.b / 1000, h: c.h / 1000, density: st.concreteDensity }) * hCol;
        const G = cl.G + above.G + sw, Q = cl.Q + above.Q;
        if (cl.G === 0 && !fromAbove.has(c.id)) out.warnings.push(`${floor.name}: column ${M.label(project, c)} carries no beams.`);
        out.columns[c.id] = { floorId: floor.id, height: hCol, G, Q, floorG: cl.G, floorQ: cl.Q, selfWeight: sw, N: fac.gMax * G + fac.q * Q };
        return { x: c.x, y: c.y, G, Q, label: `${M.label(project, c)} (${floor.name})`, colId: c.id };
      });
    });

    // foundations under the lowest columns
    for (const c of carry) {
      const P = fac.slsG * c.G + fac.slsQ * c.Q;
      const area = F.calc('footingArea', { P, q: st.bearing });
      const side = Math.max(0.8, Math.ceil(Math.sqrt(area) * 10) / 10);
      out.foundations.push({ colId: c.colId, label: c.label, x: c.x, y: c.y, G: c.G, Q: c.Q, service: P, ult: fac.gMax * c.G + fac.q * c.Q, area, side });
    }
    out.grade = grade;
    out.customFormulas = F.CATALOG.filter((f) => F.isCustom(f.key)).map((f) => f.key);
    return out;
  }

  function pointAlong(b, s) {
    const L = M.beamLength(b);
    return { x: b.p1.x + ((b.p2.x - b.p1.x) * s) / L, y: b.p1.y + ((b.p2.y - b.p1.y) * s) / L };
  }

  SQ.analysis = { FACTORS, slabInfo, slabEdges, solveBeam, analyseProject, findSupports, pointAlong, regionDesignValues };
  if (typeof module !== 'undefined' && module.exports) module.exports = SQ;
})(typeof window !== 'undefined' ? window : globalThis);
