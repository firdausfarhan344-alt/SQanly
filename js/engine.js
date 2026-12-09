/* STAnly structural engine (built from engine/src by npm run build:engine - do not edit) */
"use strict";
var STAnlyEngine = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // engine/src/index.ts
  var index_exports = {};
  __export(index_exports, {
    DIR_INDEX: () => DIR_INDEX,
    DOF_NAMES: () => DOF_NAMES,
    EC8_SHAPES: () => EC8_SHAPES,
    EN1990_PSI: () => EN1990_PSI,
    FrameModel: () => FrameModel,
    G_ACC: () => G_ACC,
    LinearAnalysis: () => LinearAnalysis,
    SingularMatrixError: () => SingularMatrixError,
    SkylineMatrix: () => SkylineMatrix,
    aciBeamFlexure: () => aciBeamFlexure,
    aciBeamShear: () => aciBeamShear,
    aciBlock: () => aciBlock,
    aciColumn: () => aciColumn,
    aciWall: () => aciWall,
    asce7Combinations: () => asce7Combinations,
    asce7Design: () => asce7Design,
    asce7DesignParameters: () => asce7DesignParameters,
    asce7ELF: () => asce7ELF,
    asce7RsaScaleFactor: () => asce7RsaScaleFactor,
    barArea: () => barArea,
    beta1: () => beta1,
    bs8110Block: () => bs8110Block,
    bs8110Column: () => bs8110Column,
    checkCapacity: () => checkCapacity,
    checkColumn: () => checkColumn,
    combineResults: () => combineResults,
    cqcRho: () => cqcRho,
    cqcRule: () => cqcRule,
    designActions: () => designActions,
    designBeam: () => designBeam,
    ec2BeamFlexure: () => ec2BeamFlexure,
    ec2Block: () => ec2Block,
    ec2Column: () => ec2Column,
    ec2Derived: () => ec2Derived,
    ec2Shear: () => ec2Shear,
    ec2Wall: () => ec2Wall,
    ec8Design: () => ec8Design,
    ec8Elastic: () => ec8Elastic,
    ec8LateralForce: () => ec8LateralForce,
    en1990Combinations: () => en1990Combinations,
    envelope: () => envelope,
    evaluateCombinations: () => evaluateCombinations,
    jacobiEigen: () => jacobiEigen,
    localStiffness: () => localStiffness,
    mapResults: () => mapResults,
    massesFromLoads: () => massesFromLoads,
    matMul: () => matMul,
    memberAxes: () => memberAxes,
    modalAnalysis: () => modalAnalysis,
    modalTable: () => modalTable,
    modeShape: () => modeShape,
    phiFlexureAxial: () => phiFlexureAxial,
    rcmOrder: () => rcmOrder,
    rectBars: () => rectBars,
    responseSpectrum: () => responseSpectrum,
    scaled: () => scaled,
    sectionState: () => sectionState,
    seismicActionSets: () => seismicActionSets,
    stabilityCoefficient: () => stabilityCoefficient,
    storeyDrifts: () => storeyDrifts,
    tabulated: () => tabulated,
    transpose: () => transpose,
    wallBars: () => wallBars,
    zeros: () => zeros
  });

  // engine/src/types.ts
  var DOF_NAMES = ["ux", "uy", "uz", "rx", "ry", "rz"];

  // engine/src/linalg.ts
  var SingularMatrixError = class extends Error {
    constructor(equation, message) {
      super(message);
      this.equation = equation;
      this.name = "SingularMatrixError";
    }
  };
  var SkylineMatrix = class {
    constructor(first) {
      __publicField(this, "n");
      /** first stored row of each column */
      __publicField(this, "first");
      /** data index of A(0, j) if it were stored (may be negative); A(i,j) at colBase[j] + i */
      __publicField(this, "colBase");
      __publicField(this, "data");
      __publicField(this, "factored", false);
      this.n = first.length;
      this.first = first;
      this.colBase = new Int32Array(this.n);
      let p = 0;
      for (let j = 0; j < this.n; j++) {
        if (first[j] > j || first[j] < 0) throw new Error(`bad skyline profile at column ${j}`);
        this.colBase[j] = p - first[j];
        p += j - first[j] + 1;
      }
      this.data = new Float64Array(p);
    }
    get isFactored() {
      return this.factored;
    }
    index(i, j) {
      if (i > j) {
        const t = i;
        i = j;
        j = t;
      }
      if (i < this.first[j]) return -1;
      return this.colBase[j] + i;
    }
    add(i, j, v) {
      const k = this.index(i, j);
      if (k < 0) throw new Error(`entry (${i},${j}) outside skyline profile`);
      this.data[k] += v;
    }
    get(i, j) {
      const k = this.index(i, j);
      return k < 0 ? 0 : this.data[k];
    }
    /** y = A·x using the (unfactored) matrix. */
    multiply(x) {
      if (this.factored) throw new Error("matrix already factored");
      const y = new Float64Array(this.n);
      for (let j = 0; j < this.n; j++) {
        const base = this.colBase[j];
        for (let i = this.first[j]; i < j; i++) {
          const a = this.data[base + i];
          y[i] += a * x[j];
          y[j] += a * x[i];
        }
        y[j] += this.data[base + j] * x[j];
      }
      return y;
    }
    /** In-place LDLᵀ. Throws SingularMatrixError on a zero/negative pivot (mechanism). */
    factor(relTol = 1e-11) {
      if (this.factored) return;
      const { n, first, colBase, data } = this;
      for (let j = 0; j < n; j++) {
        const fj = first[j];
        const bj = colBase[j];
        const original = data[bj + j];
        for (let i = fj + 1; i < j; i++) {
          const fi = first[i];
          const bi = colBase[i];
          const m = fi > fj ? fi : fj;
          let s = data[bj + i];
          for (let k = m; k < i; k++) s -= data[bi + k] * data[bj + k];
          data[bj + i] = s;
        }
        let d = original;
        for (let i = fj; i < j; i++) {
          const g = data[bj + i];
          const l = g / data[colBase[i] + i];
          data[bj + i] = l;
          d -= l * g;
        }
        if (!(d > relTol * Math.max(Math.abs(original), 1e-30))) {
          throw new SingularMatrixError(
            j,
            `stiffness matrix is singular at equation ${j} (pivot ${d.toExponential(3)}). The structure (or part of it) is a mechanism: check supports, releases and unconnected nodes.`
          );
        }
        data[bj + j] = d;
      }
      this.factored = true;
    }
    solve(b) {
      if (!this.factored) this.factor();
      const { n, first, colBase, data } = this;
      const y = Float64Array.from(b);
      for (let j = 0; j < n; j++) {
        const bj = colBase[j];
        let s = y[j];
        for (let i = first[j]; i < j; i++) s -= data[bj + i] * y[i];
        y[j] = s;
      }
      for (let j = 0; j < n; j++) y[j] /= data[colBase[j] + j];
      for (let j = n - 1; j >= 0; j--) {
        const bj = colBase[j];
        const yj = y[j];
        for (let i = first[j]; i < j; i++) y[i] -= data[bj + i] * yj;
      }
      return y;
    }
  };
  function zeros(r, c) {
    return Array.from({ length: r }, () => new Float64Array(c));
  }
  function matMul(a, b) {
    const r = a.length, k = b.length, c = b[0]?.length ?? 0;
    const out = zeros(r, c);
    for (let i = 0; i < r; i++)
      for (let p = 0; p < k; p++) {
        const aip = a[i][p];
        if (aip === 0) continue;
        const bp = b[p];
        const oi = out[i];
        for (let j = 0; j < c; j++) oi[j] += aip * bp[j];
      }
    return out;
  }
  function transpose(a) {
    const r = a.length, c = a[0]?.length ?? 0;
    const t = zeros(c, r);
    for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) t[j][i] = a[i][j];
    return t;
  }
  function jacobiEigen(input, maxSweeps = 100) {
    const n = input.length;
    const a = input.map((row) => Float64Array.from(row));
    const v = zeros(n, n);
    for (let i = 0; i < n; i++) v[i][i] = 1;
    let scale = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) scale += a[i][j] * a[i][j];
    scale = Math.sqrt(scale) || 1;
    for (let sweep = 0; sweep < maxSweeps; sweep++) {
      let off = 0;
      for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p][q] * a[p][q];
      if (Math.sqrt(off) <= 1e-15 * scale) break;
      for (let p = 0; p < n - 1; p++) {
        for (let q = p + 1; q < n; q++) {
          const apq = a[p][q];
          if (Math.abs(apq) < 1e-300) continue;
          const theta = (a[q][q] - a[p][p]) / (2 * apq);
          const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
          const c = 1 / Math.sqrt(t * t + 1);
          const s = t * c;
          for (let k = 0; k < n; k++) {
            const akp = a[k][p], akq = a[k][q];
            a[k][p] = c * akp - s * akq;
            a[k][q] = s * akp + c * akq;
          }
          for (let k = 0; k < n; k++) {
            const apk = a[p][k], aqk = a[q][k];
            a[p][k] = c * apk - s * aqk;
            a[q][k] = s * apk + c * aqk;
          }
          for (let k = 0; k < n; k++) {
            const vkp = v[k][p], vkq = v[k][q];
            v[k][p] = c * vkp - s * vkq;
            v[k][q] = s * vkp + c * vkq;
          }
        }
      }
    }
    const order = Array.from({ length: n }, (_, i) => i).sort((i, j) => a[j][j] - a[i][i]);
    const values = Float64Array.from(order.map((i) => a[i][i]));
    const vectors = zeros(n, n);
    order.forEach((col, k) => {
      for (let r = 0; r < n; r++) vectors[r][k] = v[r][col];
    });
    return { values, vectors };
  }
  function rcmOrder(adj) {
    const n = adj.length;
    const visited = new Uint8Array(n);
    const order = [];
    const degree = adj.map((s) => s.size);
    const byDegree = Array.from({ length: n }, (_, i) => i).sort((a, b) => degree[a] - degree[b]);
    for (const start of byDegree) {
      if (visited[start]) continue;
      let root = start;
      for (let pass = 0; pass < 2; pass++) {
        const seen = /* @__PURE__ */ new Map([[root, 0]]);
        const queue2 = [root];
        let last = root;
        for (let h = 0; h < queue2.length; h++) {
          const u = queue2[h];
          for (const w of adj[u])
            if (!seen.has(w)) {
              seen.set(w, seen.get(u) + 1);
              queue2.push(w);
            }
          last = u;
        }
        root = last;
      }
      const queue = [root];
      visited[root] = 1;
      for (let h = 0; h < queue.length; h++) {
        const u = queue[h];
        order.push(u);
        const nb = [...adj[u]].filter((w) => !visited[w]).sort((a, b) => degree[a] - degree[b]);
        for (const w of nb) {
          visited[w] = 1;
          queue.push(w);
        }
      }
    }
    return order.reverse();
  }

  // engine/src/analysis/frame3d.ts
  var RELEASE_INDEX = { N: 0, Vy: 1, Vz: 2, T: 3, My: 4, Mz: 5 };
  function memberAxes(pi, pj, rollDeg = 0) {
    const d = [pj.x - pi.x, pj.y - pi.y, pj.z - pi.z];
    const L = Math.hypot(...d);
    if (L < 1e-9) throw new Error(`zero-length member between ${pi.id} and ${pj.id}`);
    const ex = [d[0] / L, d[1] / L, d[2] / L];
    let ey, ez;
    const horiz = Math.hypot(ex[0], ex[1]);
    if (horiz < 1e-6) {
      ey = [0, 1, 0];
      ez = cross(ex, ey);
    } else {
      const zx = ex[2];
      ez = normalize([-zx * ex[0], -zx * ex[1], 1 - zx * ex[2]]);
      ey = cross(ez, ex);
    }
    if (rollDeg) {
      const t = rollDeg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
      const y2 = [c * ey[0] + s * ez[0], c * ey[1] + s * ez[1], c * ey[2] + s * ez[2]];
      const z2 = [-s * ey[0] + c * ez[0], -s * ey[1] + c * ez[1], -s * ey[2] + c * ez[2]];
      ey = y2;
      ez = z2;
    }
    return { L, R: [ex, ey, ez] };
  }
  function cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  function normalize(a) {
    const l = Math.hypot(...a);
    return [a[0] / l, a[1] / l, a[2] / l];
  }
  function toLocal(R, v) {
    return [
      R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2],
      R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2],
      R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2]
    ];
  }
  function toGlobal(R, v, off = 0) {
    return [
      R[0][0] * v[off] + R[1][0] * v[off + 1] + R[2][0] * v[off + 2],
      R[0][1] * v[off] + R[1][1] * v[off + 1] + R[2][1] * v[off + 2],
      R[0][2] * v[off] + R[1][2] * v[off + 1] + R[2][2] * v[off + 2]
    ];
  }
  function localStiffness(m, L) {
    const { E, G } = m.material;
    const { A, Iy, Iz, J } = m.section;
    const k = new Float64Array(144);
    const set = (r, c, v) => {
      k[r * 12 + c] = v;
      k[c * 12 + r] = v;
    };
    const EA = E * A / L;
    set(0, 0, EA);
    set(0, 6, -EA);
    set(6, 6, EA);
    const GJ = G * J / L;
    set(3, 3, GJ);
    set(3, 9, -GJ);
    set(9, 9, GJ);
    {
      const a = 12 * E * Iz / L ** 3, b = 6 * E * Iz / L ** 2, c = 4 * E * Iz / L, d = 2 * E * Iz / L;
      set(1, 1, a);
      set(1, 5, b);
      set(1, 7, -a);
      set(1, 11, b);
      set(5, 5, c);
      set(5, 7, -b);
      set(5, 11, d);
      set(7, 7, a);
      set(7, 11, -b);
      set(11, 11, c);
    }
    {
      const a = 12 * E * Iy / L ** 3, b = 6 * E * Iy / L ** 2, c = 4 * E * Iy / L, d = 2 * E * Iy / L;
      set(2, 2, a);
      set(2, 4, -b);
      set(2, 8, -a);
      set(2, 10, -b);
      set(4, 4, c);
      set(4, 8, b);
      set(4, 10, d);
      set(8, 8, a);
      set(8, 10, b);
      set(10, 10, c);
    }
    return k;
  }
  var GAUSS3 = [
    [0.5 - Math.sqrt(0.15), 5 / 18],
    [0.5, 8 / 18],
    [0.5 + Math.sqrt(0.15), 5 / 18]
  ];
  function linearAsPoints(l) {
    const len = l.b - l.a;
    return GAUSS3.map(([t, wgt]) => ({
      a: l.a + t * len,
      P: [0, 1, 2].map((k) => (l.wa[k] + (l.wb[k] - l.wa[k]) * t) * wgt * len)
    }));
  }
  function linearLeftOf(l, x) {
    const e = Math.min(l.b, x);
    if (e <= l.a) return { F: [0, 0, 0], Mx: [0, 0, 0] };
    const len = l.b - l.a, s = e - l.a, xa = x - l.a;
    const F = [0, 0, 0], Mx = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const w0 = l.wa[k], kk = (l.wb[k] - l.wa[k]) / len;
      F[k] = w0 * s + kk * s * s / 2;
      Mx[k] = w0 * (xa * s - s * s / 2) + kk * (xa * s * s / 2 - s * s * s / 3);
    }
    return { F, Mx };
  }
  function memberEquivalentLoads(L, ml) {
    const udl = ml.udl;
    const points = [...ml.pts, ...ml.lin.flatMap(linearAsPoints)];
    const f = new Float64Array(12);
    for (const [wx, wy, wz] of udl) {
      f[0] += wx * L / 2;
      f[6] += wx * L / 2;
      f[1] += wy * L / 2;
      f[5] += wy * L * L / 12;
      f[7] += wy * L / 2;
      f[11] -= wy * L * L / 12;
      f[2] += wz * L / 2;
      f[4] -= wz * L * L / 12;
      f[8] += wz * L / 2;
      f[10] += wz * L * L / 12;
    }
    for (const { P, a } of points) {
      const b = L - a;
      const [Px, Py, Pz] = P;
      f[0] += Px * b / L;
      f[6] += Px * a / L;
      const Vi = b * b * (3 * a + b) / L ** 3, Vj = a * a * (a + 3 * b) / L ** 3;
      const Mi = a * b * b / (L * L), Mj = a * a * b / (L * L);
      f[1] += Py * Vi;
      f[5] += Py * Mi;
      f[7] += Py * Vj;
      f[11] -= Py * Mj;
      f[2] += Pz * Vi;
      f[4] -= Pz * Mi;
      f[8] += Pz * Vj;
      f[10] += Pz * Mj;
    }
    return f;
  }
  function condense(k, f, released) {
    for (const r of released) {
      const krr = k[r * 12 + r];
      if (Math.abs(krr) < 1e-30) continue;
      for (let i = 0; i < 12; i++) {
        if (i === r) continue;
        const kir = k[i * 12 + r];
        if (kir === 0) continue;
        const factor = kir / krr;
        for (let j = 0; j < 12; j++) k[i * 12 + j] -= factor * k[r * 12 + j];
        f[i] -= factor * f[r];
      }
      for (let j = 0; j < 12; j++) {
        k[r * 12 + j] = 0;
        k[j * 12 + r] = 0;
      }
      f[r] = 0;
    }
  }
  var FrameModel = class {
    constructor() {
      __publicField(this, "nodes", /* @__PURE__ */ new Map());
      __publicField(this, "members", /* @__PURE__ */ new Map());
      __publicField(this, "supports", /* @__PURE__ */ new Map());
      __publicField(this, "diaphragms", []);
    }
    addNode(id, x, y, z) {
      if (this.nodes.has(id)) throw new Error(`duplicate node ${id}`);
      const n = { id, x, y, z };
      this.nodes.set(id, n);
      return n;
    }
    addMember(m) {
      if (this.members.has(m.id)) throw new Error(`duplicate member ${m.id}`);
      if (!this.nodes.has(m.i) || !this.nodes.has(m.j)) throw new Error(`member ${m.id}: unknown node`);
      this.members.set(m.id, m);
      return m;
    }
    addSupport(s) {
      if (!this.nodes.has(s.node)) throw new Error(`support: unknown node ${s.node}`);
      this.supports.set(s.node, s);
    }
    fix(node) {
      this.addSupport({ node, ux: true, uy: true, uz: true, rx: true, ry: true, rz: true });
    }
    pin(node) {
      this.addSupport({ node, ux: true, uy: true, uz: true });
    }
    addDiaphragm(d) {
      this.diaphragms.push(d);
    }
    build(options = {}) {
      return new LinearAnalysis(this, options);
    }
  };
  var LinearAnalysis = class {
    constructor(model, options) {
      this.model = model;
      __publicField(this, "nEq");
      __publicField(this, "K");
      /** node id → 6 DOF maps */
      __publicField(this, "dofMaps", /* @__PURE__ */ new Map());
      /** what each equation represents */
      __publicField(this, "eqInfo", []);
      /** virtual diaphragm masters created by build() */
      __publicField(this, "virtualNodes", /* @__PURE__ */ new Map());
      /** diaphragm id → master node id */
      __publicField(this, "diaphragmMaster", /* @__PURE__ */ new Map());
      __publicField(this, "nStations");
      __publicField(this, "elements", /* @__PURE__ */ new Map());
      __publicField(this, "cache", /* @__PURE__ */ new Map());
      this.nStations = Math.max(2, options.nStations ?? 11);
      const nodes = new Map(model.nodes);
      const slaveOf = /* @__PURE__ */ new Map();
      for (const d of model.diaphragms) {
        let master = d.master;
        if (!master) {
          const pts = d.nodes.map((id) => nodes.get(id));
          const c = pts.reduce((s, p) => [s[0] + p.x, s[1] + p.y, s[2] + p.z], [0, 0, 0]);
          master = `${d.id}#M`;
          const n = { id: master, x: c[0] / pts.length, y: c[1] / pts.length, z: c[2] / pts.length };
          nodes.set(master, n);
          this.virtualNodes.set(master, n);
        }
        this.diaphragmMaster.set(d.id, master);
        for (const id of d.nodes) {
          if (!nodes.has(id)) throw new Error(`diaphragm ${d.id}: unknown node ${id}`);
          if (id === master) continue;
          if (slaveOf.has(id)) throw new Error(`node ${id} belongs to two diaphragms`);
          const s = model.supports.get(id);
          if (s && (s.ux || s.uy || s.rz))
            throw new Error(`node ${id} is in diaphragm ${d.id} and restrained in-plane`);
          slaveOf.set(id, { master });
        }
      }
      const ids = [...nodes.keys()];
      const index = new Map(ids.map((id, k) => [id, k]));
      const adj = ids.map(() => /* @__PURE__ */ new Set());
      const link = (a, b) => {
        const ia = index.get(a), ib = index.get(b);
        if (ia !== ib) {
          adj[ia].add(ib);
          adj[ib].add(ia);
        }
      };
      for (const m of model.members.values()) {
        link(m.i, m.j);
        const mi = slaveOf.get(m.i)?.master, mj = slaveOf.get(m.j)?.master;
        if (mi) {
          link(mi, m.j);
          link(mi, m.i);
        }
        if (mj) {
          link(mj, m.i);
          link(mj, m.j);
        }
        if (mi && mj) link(mi, mj);
      }
      for (const [s, { master }] of slaveOf) link(s, master);
      const order = rcmOrder(adj).map((k) => ids[k]);
      const ownEq = /* @__PURE__ */ new Map();
      let nEq = 0;
      for (const id of order) {
        const sup = model.supports.get(id);
        const isVirtual = this.virtualNodes.has(id);
        const slave = slaveOf.has(id);
        const eqs = [];
        for (let d = 0; d < 6; d++) {
          const r = sup?.[DOF_NAMES[d]];
          const restrained = r === true;
          const dependent = slave && (d === 0 || d === 1 || d === 5);
          const virtualOut = isVirtual && (d === 2 || d === 3 || d === 4);
          if (restrained || dependent || virtualOut) eqs.push(-1);
          else {
            eqs.push(nEq++);
            this.eqInfo.push({ node: id, dof: d });
          }
        }
        ownEq.set(id, eqs);
      }
      this.nEq = nEq;
      for (const id of order) {
        const own = ownEq.get(id);
        const maps = own.map((eq) => eq >= 0 ? [{ eq, c: 1 }] : []);
        const sl = slaveOf.get(id);
        if (sl) {
          const n = nodes.get(id), m = nodes.get(sl.master);
          const me = ownEq.get(sl.master);
          const dx = n.x - m.x, dy = n.y - m.y;
          const t = (eq, c) => eq >= 0 && c !== 0 ? [{ eq, c }] : [];
          maps[0] = [...t(me[0], 1), ...t(me[5], -dy)];
          maps[1] = [...t(me[1], 1), ...t(me[5], dx)];
          maps[5] = t(me[5], 1);
        }
        this.dofMaps.set(id, maps);
      }
      for (const m of model.members.values()) {
        const pi = nodes.get(m.i), pj = nodes.get(m.j);
        const geo = memberAxes(pi, pj, m.roll);
        const k = localStiffness(m, geo.L);
        const released = [];
        for (const [end, off] of [["i", 0], ["j", 6]]) {
          const r = m.releases?.[end];
          if (!r) continue;
          for (const [key, idx] of Object.entries(RELEASE_INDEX))
            if (r[key]) released.push(off + idx);
        }
        condense(k, new Float64Array(12), released);
        const eqMaps = [...this.dofMaps.get(m.i), ...this.dofMaps.get(m.j)];
        this.elements.set(m.id, { member: m, geo, kLocal: k, released, eqMaps });
      }
      const first = new Int32Array(nEq).map((_, i) => i);
      const touch = (eqs) => {
        if (!eqs.length) return;
        const lo = Math.min(...eqs);
        for (const e of eqs) if (lo < first[e]) first[e] = lo;
      };
      for (const el of this.elements.values()) touch(el.eqMaps.flatMap((t) => t.map((x) => x.eq)));
      for (const [id, s] of model.supports)
        for (let d = 0; d < 6; d++)
          if (typeof s[DOF_NAMES[d]] === "number") touch(this.dofMaps.get(id)[d].map((x) => x.eq));
      const K = new SkylineMatrix(first);
      for (const el of this.elements.values()) {
        const kg = this.globalStiffness(el);
        for (let a = 0; a < 12; a++) {
          const ma = el.eqMaps[a];
          if (!ma.length) continue;
          for (let b = 0; b < 12; b++) {
            const v = kg[a * 12 + b];
            if (v === 0) continue;
            const mb = el.eqMaps[b];
            for (const ta of ma) for (const tb of mb) if (ta.eq <= tb.eq) K.add(ta.eq, tb.eq, ta.c * tb.c * v);
          }
        }
      }
      for (const [id, s] of model.supports)
        for (let d = 0; d < 6; d++) {
          const k = s[DOF_NAMES[d]];
          if (typeof k !== "number" || k === 0) continue;
          const map = this.dofMaps.get(id)[d];
          for (const ta of map) for (const tb of map) if (ta.eq <= tb.eq) K.add(ta.eq, tb.eq, ta.c * tb.c * k);
        }
      this.K = K;
      try {
        K.factor();
      } catch (e) {
        const err = e;
        if (err.equation !== void 0) {
          const info = this.eqInfo[err.equation];
          throw new Error(`${err.message} (node ${info.node}, ${DOF_NAMES[info.dof]})`);
        }
        throw e;
      }
    }
    node(id) {
      const n = this.model.nodes.get(id) ?? this.virtualNodes.get(id);
      if (!n) throw new Error(`unknown node ${id}`);
      return n;
    }
    geometry(memberId) {
      return this.elements.get(memberId).geo;
    }
    globalStiffness(el) {
      const { R } = el.geo;
      const k = el.kLocal;
      const tmp = new Float64Array(144);
      for (let r = 0; r < 12; r++)
        for (let B = 0; B < 4; B++)
          for (let c = 0; c < 3; c++) {
            let s = 0;
            for (let q = 0; q < 3; q++) s += k[r * 12 + B * 3 + q] * R[q][c];
            tmp[r * 12 + B * 3 + c] = s;
          }
      const out = new Float64Array(144);
      for (let A = 0; A < 4; A++)
        for (let a = 0; a < 3; a++)
          for (let c = 0; c < 12; c++) {
            let s = 0;
            for (let q = 0; q < 3; q++) s += R[q][a] * tmp[(A * 3 + q) * 12 + c];
            out[(A * 3 + a) * 12 + c] = s;
          }
      return out;
    }
    /** Assemble an equation-space load vector from a load case. */
    loadVector(lc, memberLoads) {
      const F = new Float64Array(this.nEq);
      const addNodal = (node, f) => {
        const maps = this.dofMaps.get(node);
        if (!maps) throw new Error(`load case ${lc.name}: unknown node ${node}`);
        for (let d = 0; d < 6; d++) {
          const v = f[d] ?? 0;
          if (!v) continue;
          for (const t of maps[d]) F[t.eq] += t.c * v;
        }
      };
      for (const nl of lc.nodal ?? []) addNodal(nl.node, nl.F);
      const get = (id) => {
        if (!this.elements.has(id)) throw new Error(`load case ${lc.name}: unknown member ${id}`);
        let e = memberLoads.get(id);
        if (!e) memberLoads.set(id, e = { udl: [], pts: [], lin: [] });
        return e;
      };
      for (const u of lc.memberUDL ?? []) {
        const el = this.elements.get(u.member);
        const e = get(u.member);
        e.udl.push(u.coords === "local" ? u.w : toLocal(el.geo.R, u.w));
      }
      for (const p of lc.memberPoint ?? []) {
        const el = this.elements.get(p.member);
        const e = get(p.member);
        if (p.a < 0 || p.a > el.geo.L) throw new Error(`point load outside member ${p.member}`);
        e.pts.push({ P: p.coords === "local" ? p.P : toLocal(el.geo.R, p.P), a: p.a });
      }
      for (const q of lc.memberLinear ?? []) {
        const el = this.elements.get(q.member);
        const e = get(q.member);
        const L = el.geo.L;
        if (!(q.a >= -1e-9 && q.b <= L + 1e-9 && q.b > q.a)) throw new Error(`linear load outside member ${q.member} (a=${q.a}, b=${q.b}, L=${L})`);
        const loc = (w) => q.coords === "local" ? w : toLocal(el.geo.R, w);
        e.lin.push({ a: Math.max(0, q.a), b: Math.min(L, q.b), wa: loc(q.wa), wb: loc(q.wb) });
      }
      if (lc.selfWeight && lc.selfWeight.factor) {
        const dir = lc.selfWeight.direction ?? [0, 0, -1];
        for (const el of this.elements.values()) {
          const g = el.member.material.gamma ?? 0;
          if (!g) continue;
          const w = g * el.member.section.A * lc.selfWeight.factor;
          get(el.member.id).udl.push(toLocal(el.geo.R, [dir[0] * w, dir[1] * w, dir[2] * w]));
        }
      }
      for (const [id, ml] of memberLoads) {
        const el = this.elements.get(id);
        const f = memberEquivalentLoads(el.geo.L, ml);
        if (el.released.length) condense(localStiffness(el.member, el.geo.L), f, el.released);
        for (let B = 0; B < 4; B++) {
          const g = toGlobal(el.geo.R, f, B * 3);
          for (let a = 0; a < 3; a++) {
            const map = el.eqMaps[B * 3 + a];
            for (const t of map) F[t.eq] += t.c * g[a];
          }
        }
      }
      return F;
    }
    /** Solve one load case (cached by name). */
    solve(lc) {
      const cached = this.cache.get(lc.name);
      if (cached) return cached;
      const memberLoads = /* @__PURE__ */ new Map();
      const F = this.loadVector(lc, memberLoads);
      const x = this.K.solve(F);
      const nodalApplied = /* @__PURE__ */ new Map();
      for (const nl of lc.nodal ?? []) {
        const cur = nodalApplied.get(nl.node) ?? [0, 0, 0, 0, 0, 0];
        for (let d = 0; d < 6; d++) cur[d] += nl.F[d] ?? 0;
        nodalApplied.set(nl.node, cur);
      }
      const res = this.recover(lc.name, x, memberLoads, nodalApplied);
      this.cache.set(lc.name, res);
      return res;
    }
    /** Solve for an equation-space load vector (used by modal / RSA). */
    solveEquationLoads(name, F) {
      const x = this.K.solve(F);
      const nodalApplied = /* @__PURE__ */ new Map();
      for (let e = 0; e < this.nEq; e++) {
        if (!F[e]) continue;
        const { node, dof } = this.eqInfo[e];
        const cur = nodalApplied.get(node) ?? [0, 0, 0, 0, 0, 0];
        cur[dof] += F[e];
        nodalApplied.set(node, cur);
      }
      return this.recover(name, x, /* @__PURE__ */ new Map(), nodalApplied);
    }
    /** Node displacements from an equation-space vector. */
    nodeDisplacements(x) {
      const disp = /* @__PURE__ */ new Map();
      for (const [id, maps] of this.dofMaps) {
        const u = maps.map((m) => m.reduce((s, t) => s + t.c * x[t.eq], 0));
        disp.set(id, u);
      }
      return disp;
    }
    recover(name, x, memberLoads, nodalApplied) {
      const disp = this.nodeDisplacements(x);
      const endForces = /* @__PURE__ */ new Map();
      const stations = /* @__PURE__ */ new Map();
      const nodeSum = /* @__PURE__ */ new Map();
      for (const el of this.elements.values()) {
        const m = el.member;
        const { R, L } = el.geo;
        const ui = disp.get(m.i), uj = disp.get(m.j);
        const ug = [...ui, ...uj];
        const ul = new Float64Array(12);
        for (let B = 0; B < 4; B++) {
          const v = toLocal(R, [ug[B * 3], ug[B * 3 + 1], ug[B * 3 + 2]]);
          ul[B * 3] = v[0];
          ul[B * 3 + 1] = v[1];
          ul[B * 3 + 2] = v[2];
        }
        const ml = memberLoads.get(m.id);
        let feq = new Float64Array(12);
        if (ml) {
          feq = memberEquivalentLoads(L, ml);
          if (el.released.length) condense(localStiffness(m, L), feq, el.released);
        }
        const f = new Float64Array(12);
        for (let r = 0; r < 12; r++) {
          let s = -feq[r];
          for (let c = 0; c < 12; c++) s += el.kLocal[r * 12 + c] * ul[c];
          f[r] = s;
        }
        for (const r of el.released) f[r] = 0;
        endForces.set(m.id, { i: Array.from(f.slice(0, 6)), j: Array.from(f.slice(6)) });
        stations.set(m.id, this.stationForces(L, f, ml));
        for (const [node, off] of [[m.i, 0], [m.j, 6]]) {
          const F = toGlobal(R, f, off), M = toGlobal(R, f, off + 3);
          const cur = nodeSum.get(node) ?? [0, 0, 0, 0, 0, 0];
          for (let d = 0; d < 3; d++) {
            cur[d] += F[d];
            cur[d + 3] += M[d];
          }
          nodeSum.set(node, cur);
        }
      }
      const reactions = /* @__PURE__ */ new Map();
      for (const [id, s] of this.model.supports) {
        const sum = nodeSum.get(id) ?? [0, 0, 0, 0, 0, 0];
        const app = nodalApplied.get(id) ?? [0, 0, 0, 0, 0, 0];
        const r = sum.map((v, d) => {
          const flag = s[DOF_NAMES[d]];
          return flag === true || typeof flag === "number" ? v - app[d] : 0;
        });
        reactions.set(id, r);
      }
      return { name, disp, reactions, endForces, stations };
    }
    stationForces(L, f, ml) {
      const n = this.nStations;
      const out = { x: [], N: [], Vy: [], Vz: [], T: [], My: [], Mz: [] };
      const w = [0, 0, 0];
      for (const u of ml?.udl ?? []) {
        w[0] += u[0];
        w[1] += u[1];
        w[2] += u[2];
      }
      const pts = ml?.pts ?? [];
      const lin = ml?.lin ?? [];
      for (let s = 0; s < n; s++) {
        const x = L * s / (n - 1);
        let N = -f[0] - w[0] * x;
        let Vy = -f[1] - w[1] * x;
        let Vz = -f[2] - w[2] * x;
        const T = -f[3];
        let My = -f[4] - x * f[2] - w[2] * x * x / 2;
        let Mz = -f[5] + x * f[1] + w[1] * x * x / 2;
        for (const { P, a } of pts) {
          if (a < x - 1e-12 || a <= x + 1e-12 && s === n - 1) {
            N -= P[0];
            Vy -= P[1];
            Vz -= P[2];
            My -= P[2] * (x - a);
            Mz += P[1] * (x - a);
          }
        }
        for (const l of lin) {
          const r = linearLeftOf(l, x);
          N -= r.F[0];
          Vy -= r.F[1];
          Vz -= r.F[2];
          My -= r.Mx[2];
          Mz += r.Mx[1];
        }
        out.x.push(x);
        out.N.push(N);
        out.Vy.push(Vy);
        out.Vz.push(Vz);
        out.T.push(T);
        out.My.push(My);
        out.Mz.push(Mz);
      }
      return out;
    }
  };
  var STATION_KEYS = ["N", "Vy", "Vz", "T", "My", "Mz"];
  function combineResults(name, terms) {
    if (!terms.length) throw new Error(`combination ${name} has no terms`);
    const base = terms[0].result;
    const disp = /* @__PURE__ */ new Map();
    const reactions = /* @__PURE__ */ new Map();
    const endForces = /* @__PURE__ */ new Map();
    const stations = /* @__PURE__ */ new Map();
    const add6 = (target, src, f) => {
      for (let d = 0; d < 6; d++) target[d] += f * src[d];
    };
    for (const id of base.disp.keys()) {
      const u = [0, 0, 0, 0, 0, 0];
      for (const t of terms) add6(u, t.result.disp.get(id), t.factor);
      disp.set(id, u);
    }
    for (const id of base.reactions.keys()) {
      const u = [0, 0, 0, 0, 0, 0];
      for (const t of terms) add6(u, t.result.reactions.get(id), t.factor);
      reactions.set(id, u);
    }
    for (const id of base.endForces.keys()) {
      const i = [0, 0, 0, 0, 0, 0], j = [0, 0, 0, 0, 0, 0];
      for (const t of terms) {
        const ef = t.result.endForces.get(id);
        add6(i, ef.i, t.factor);
        add6(j, ef.j, t.factor);
      }
      endForces.set(id, { i, j });
    }
    for (const id of base.stations.keys()) {
      const s0 = base.stations.get(id);
      const s = { x: [...s0.x], N: [], Vy: [], Vz: [], T: [], My: [], Mz: [] };
      for (const k of STATION_KEYS) {
        s[k] = s0.x.map((_, p) => terms.reduce((acc, t) => acc + t.factor * t.result.stations.get(id)[k][p], 0));
      }
      stations.set(id, s);
    }
    return { name, disp, reactions, endForces, stations };
  }
  function envelope(results) {
    const out = /* @__PURE__ */ new Map();
    if (!results.length) return out;
    for (const id of results[0].stations.keys()) {
      const x = results[0].stations.get(id).x;
      const mk = (v) => Object.fromEntries(STATION_KEYS.map((k) => [k, x.map(() => v)]));
      const mkS = () => Object.fromEntries(STATION_KEYS.map((k) => [k, x.map(() => "")]));
      const env = { x, max: mk(-Infinity), min: mk(Infinity), maxBy: mkS(), minBy: mkS() };
      for (const r of results) {
        const s = r.stations.get(id);
        for (const k of STATION_KEYS)
          for (let p = 0; p < x.length; p++) {
            const v = s[k][p];
            if (v > env.max[k][p]) {
              env.max[k][p] = v;
              env.maxBy[k][p] = r.name;
            }
            if (v < env.min[k][p]) {
              env.min[k][p] = v;
              env.minBy[k][p] = r.name;
            }
          }
      }
      out.set(id, env);
    }
    return out;
  }

  // engine/src/loads/combinations.ts
  var EN1990_PSI = {
    "Q:A": { psi0: 0.7, psi1: 0.5, psi2: 0.3 },
    // domestic / residential
    "Q:B": { psi0: 0.7, psi1: 0.5, psi2: 0.3 },
    // offices
    "Q:C": { psi0: 0.7, psi1: 0.7, psi2: 0.6 },
    // congregation
    "Q:D": { psi0: 0.7, psi1: 0.7, psi2: 0.6 },
    // shopping
    "Q:E": { psi0: 1, psi1: 0.9, psi2: 0.8 },
    // storage
    "Q:F": { psi0: 0.7, psi1: 0.7, psi2: 0.6 },
    // light traffic
    "Q:G": { psi0: 0.7, psi1: 0.5, psi2: 0.3 },
    // medium traffic
    "Q:H": { psi0: 0, psi1: 0, psi2: 0 },
    // roofs
    S: { psi0: 0.5, psi1: 0.2, psi2: 0 },
    // snow, sites ≤ 1000 m
    W: { psi0: 0.6, psi1: 0.2, psi2: 0 },
    T: { psi0: 0.6, psi1: 0.5, psi2: 0 }
  };
  function psiFor(lc, table) {
    const key = lc.category === "Q" ? `Q:${lc.qCategory ?? "B"}` : lc.category ?? "Q";
    const p = table[key];
    if (!p) throw new Error(`no \u03C8 factors for load case ${lc.name} (${key})`);
    return p;
  }
  function groupVariables(cases) {
    const groups = /* @__PURE__ */ new Map();
    for (const c of cases) {
      const key = c.exclusiveGroup ?? `#${c.name}`;
      const g = groups.get(key) ?? [];
      g.push(c);
      groups.set(key, g);
    }
    return [...groups.values()];
  }
  function cartesian(lists) {
    return lists.reduce((acc, list) => acc.flatMap((a) => list.map((x) => [...a, x])), [[]]);
  }
  function accompanying(groups) {
    return cartesian(groups.map((g) => [null, ...g])).map((a) => a.filter((c) => c !== null));
  }
  var fmt = (f) => (Math.round(f * 1e3) / 1e3).toString();
  function label(factors) {
    return Object.entries(factors).filter(([, f]) => f !== 0).map(([n, f]) => `${f < 0 ? "-" : "+"}${fmt(Math.abs(f))}${n}`).join(" ").replace(/^\+/, "");
  }
  function seismicActionSets(eCases, orthogonal = true, k = 0.3) {
    const dirs = [...new Set(eCases.filter((c) => c.direction !== "Z").map((c) => c.direction ?? "X"))];
    const main = (d) => eCases.filter((c) => (c.direction ?? "X") === d && c.seismicRole !== "torsion");
    const tors = (d) => eCases.filter((c) => (c.direction ?? "X") === d && c.seismicRole === "torsion");
    const sets = [];
    for (const d of dirs) {
      const others = orthogonal ? dirs.filter((o) => o !== d) : [];
      const terms = [{ cases: main(d), f: 1 }];
      if (tors(d).length) terms.push({ cases: tors(d), f: 1 });
      for (const o of others) terms.push({ cases: main(o), f: k });
      for (const signs of cartesian(terms.map(() => [1, -1]))) {
        const f = {};
        terms.forEach((t, i) => t.cases.forEach((c) => f[c.name] = (f[c.name] ?? 0) + signs[i] * t.f));
        sets.push(f);
      }
    }
    return sets;
  }
  function en1990Combinations(cases, opts = {}) {
    const gGsup = opts.factors?.gammaGsup ?? 1.35;
    const gGinf = opts.factors?.gammaGinf ?? 1;
    const gQ = opts.factors?.gammaQ ?? 1.5;
    const xi = opts.factors?.xi ?? 0.85;
    const table = { ...EN1990_PSI };
    for (const [k, v] of Object.entries(opts.psi ?? {})) table[k] = { ...table[k] ?? { psi0: 0, psi1: 0, psi2: 0 }, ...v };
    const G = cases.filter((c) => (c.category ?? "G") === "G");
    const V = cases.filter((c) => c.category && ["Q", "S", "W", "T"].includes(c.category));
    const E = cases.filter((c) => c.category === "E");
    const groups = groupVariables(V);
    const out = [];
    let n = 0;
    const push = (type, factors) => {
      const key = JSON.stringify(Object.entries(factors).sort());
      if (out.some((c) => c.type === type && JSON.stringify(Object.entries(c.factors).sort()) === key)) return;
      out.push({ name: `${type}${++n}: ${label(factors)}`, type, factors });
    };
    const withG = (g) => Object.fromEntries(G.map((c) => [c.name, g]));
    if (!V.length) push("ULS", withG(gGsup));
    for (const [gi, group] of groups.entries()) {
      const otherGroups = groups.filter((_, k) => k !== gi);
      for (const lead of group) {
        for (const acc of accompanying(otherGroups)) {
          const gLevels = lead.category === "W" ? [gGsup, gGinf] : [gGsup];
          for (const gG of gLevels) {
            if (opts.equation === "6.10ab") {
              const a = withG(gG === gGinf ? gGinf : gGsup);
              for (const c of [lead, ...acc]) a[c.name] = gQ * psiFor(c, table).psi0;
              push("ULS", a);
              const b = withG(gG === gGinf ? gGinf : xi * gGsup);
              b[lead.name] = gQ;
              for (const c of acc) b[c.name] = gQ * psiFor(c, table).psi0;
              push("ULS", b);
            } else {
              const f = withG(gG);
              f[lead.name] = gQ;
              for (const c of acc) f[c.name] = gQ * psiFor(c, table).psi0;
              push("ULS", f);
            }
          }
        }
      }
    }
    if (E.length) {
      const qCases = V.filter((c) => psiFor(c, table).psi2 > 0);
      for (const acc of accompanying(groupVariables(qCases))) {
        for (const eSet of seismicActionSets(E, opts.seismic?.orthogonal ?? true, opts.seismic?.orthogonalFactor ?? 0.3)) {
          const f = withG(1);
          for (const c of acc) f[c.name] = psiFor(c, table).psi2;
          Object.assign(f, eSet);
          push("SEISMIC", f);
        }
      }
    }
    if (opts.sls ?? true) {
      const accAll = (fn, lead, leadFn) => accompanying(groups.filter((g) => !lead || !g.includes(lead))).map((acc) => {
        const f = withG(1);
        if (lead && leadFn) f[lead.name] = leadFn(psiFor(lead, table));
        for (const c of acc) f[c.name] = fn(psiFor(c, table));
        return f;
      });
      if (!V.length) push("SLS-char", withG(1));
      for (const lead of V) {
        for (const f of accAll((p) => p.psi0, lead, () => 1)) push("SLS-char", f);
        for (const f of accAll((p) => p.psi2, lead, (p) => p.psi1)) push("SLS-freq", f);
      }
      for (const f of accAll((p) => p.psi2)) push("SLS-qp", f);
    }
    return out;
  }
  function asce7Combinations(cases, opts) {
    const by = (cat) => cases.filter((c) => (c.category ?? "G") === cat);
    const D = by("G"), L = by("Q"), W = by("W"), E = by("E");
    const roof = [by("Lr"), by("S"), by("R")].filter((g) => g.length);
    const f1 = opts.liveFactor ?? 0.5;
    const rho = opts.rho ?? 1;
    const out = [];
    let n = 0;
    const push = (type, f, tag) => {
      for (const k of Object.keys(f)) if (f[k] === 0) delete f[k];
      const key = JSON.stringify(Object.entries(f).sort());
      if (out.some((c) => JSON.stringify(Object.entries(c.factors).sort()) === key)) return;
      out.push({ name: `${tag}#${++n}: ${label(f)}`, type, factors: f });
    };
    const set = (f, list, v) => {
      for (const c of list) f[c.name] = (f[c.name] ?? 0) + v;
      return f;
    };
    const roofChoices = roof.length ? roof : [[]];
    const windChoices = W.map((w) => [w]);
    push("ULS", set({}, D, 1.4), "LC1");
    for (const r of roofChoices) push("ULS", set(set(set({}, D, 1.2), L, 1.6), r, 0.5), "LC2");
    for (const r of roofChoices) {
      if (!r.length) continue;
      push("ULS", set(set(set({}, D, 1.2), r, 1.6), L, f1), "LC3");
      for (const w of windChoices) push("ULS", set(set(set({}, D, 1.2), r, 1.6), w, 0.5), "LC3");
    }
    for (const w of windChoices)
      for (const r of roofChoices) push("ULS", set(set(set(set({}, D, 1.2), w, 1), L, f1), r, 0.5), "LC4");
    for (const w of windChoices) push("ULS", set(set({}, D, 0.9), w, 1), "LC5");
    if (E.length) {
      const ev = 0.2 * opts.SDS;
      const S = by("S");
      for (const eSet of seismicActionSets(E, opts.seismic?.orthogonal ?? true)) {
        const scaled2 = Object.fromEntries(Object.entries(eSet).map(([k, v]) => [k, rho * v]));
        push("SEISMIC", { ...set(set(set({}, D, 1.2 + ev), L, f1), S, 0.2), ...scaled2 }, "LC6");
        push("SEISMIC", { ...set({}, D, 0.9 - ev), ...scaled2 }, "LC7");
      }
    }
    push("SLS-char", set(set({}, D, 1), L, 1), "SVC");
    return out;
  }
  function evaluateCombinations(analysis, cases, combos, external = /* @__PURE__ */ new Map()) {
    const results = new Map(external);
    for (const c of cases) if (!results.has(c.name)) results.set(c.name, analysis.solve(c));
    return combos.map(
      (combo) => combineResults(
        combo.name,
        Object.entries(combo.factors).map(([name, factor]) => {
          const result = results.get(name);
          if (!result) throw new Error(`combination ${combo.name}: no result for case ${name}`);
          return { result, factor };
        })
      )
    );
  }

  // engine/src/seismic/spectrum.ts
  var G_ACC = 9.80665;
  var EC8_SHAPES = {
    1: {
      A: { S: 1, TB: 0.15, TC: 0.4, TD: 2 },
      B: { S: 1.2, TB: 0.15, TC: 0.5, TD: 2 },
      C: { S: 1.15, TB: 0.2, TC: 0.6, TD: 2 },
      D: { S: 1.35, TB: 0.2, TC: 0.8, TD: 2 },
      E: { S: 1.4, TB: 0.15, TC: 0.5, TD: 2 }
    },
    2: {
      A: { S: 1, TB: 0.05, TC: 0.25, TD: 1.2 },
      B: { S: 1.35, TB: 0.05, TC: 0.25, TD: 1.2 },
      C: { S: 1.5, TB: 0.1, TC: 0.25, TD: 1.2 },
      D: { S: 1.8, TB: 0.1, TC: 0.3, TD: 1.2 },
      E: { S: 1.6, TB: 0.05, TC: 0.25, TD: 1.2 }
    }
  };
  function ec8Shape(inp) {
    const base = EC8_SHAPES[inp.type ?? 1][inp.ground ?? "B"];
    return { ...base, ...inp.custom };
  }
  function ec8Elastic(inp) {
    const { S, TB, TC, TD } = ec8Shape(inp);
    const ag = inp.agR * (inp.gammaI ?? 1) * G_ACC;
    const xi = inp.damping ?? 5;
    const eta = Math.max(Math.sqrt(10 / (5 + xi)), 0.55);
    return {
      description: `EC8 elastic Type ${inp.type ?? 1} ground ${inp.ground ?? "B"}`,
      params: { ag, S, TB, TC, TD, eta },
      Sa(T) {
        if (T <= TB) return ag * S * (1 + T / TB * (eta * 2.5 - 1));
        if (T <= TC) return ag * S * eta * 2.5;
        if (T <= TD) return ag * S * eta * 2.5 * (TC / T);
        return ag * S * eta * 2.5 * (TC * TD / (T * T));
      }
    };
  }
  function ec8Design(inp) {
    const { S, TB, TC, TD } = ec8Shape(inp);
    const ag = inp.agR * (inp.gammaI ?? 1) * G_ACC;
    const q = inp.q ?? 1.5;
    const beta = inp.beta ?? 0.2;
    return {
      description: `EC8 design Type ${inp.type ?? 1} ground ${inp.ground ?? "B"}, q = ${q}`,
      params: { ag, S, TB, TC, TD, q, beta },
      Sa(T) {
        if (T <= TB) return ag * S * (2 / 3 + T / TB * (2.5 / q - 2 / 3));
        if (T <= TC) return ag * S * 2.5 / q;
        if (T <= TD) return Math.max(ag * S * 2.5 / q * (TC / T), beta * ag);
        return Math.max(ag * S * 2.5 / q * (TC * TD / (T * T)), beta * ag);
      }
    };
  }
  function asce7Design(inp) {
    const { SDS, SD1, TL } = inp;
    const T0 = 0.2 * SD1 / SDS;
    const TS = SD1 / SDS;
    return {
      description: `ASCE 7-16 design spectrum S_DS=${SDS}g S_D1=${SD1}g`,
      params: { SDS, SD1, TL, T0, TS },
      Sa(T) {
        let sa;
        if (T < T0) sa = SDS * (0.4 + 0.6 * T / T0);
        else if (T <= TS) sa = SDS;
        else if (T <= TL) sa = SD1 / T;
        else sa = SD1 * TL / (T * T);
        return sa * G_ACC;
      }
    };
  }
  function asce7DesignParameters(Ss, S1, Fa, Fv) {
    const SMS = Fa * Ss, SM1 = Fv * S1;
    return { SMS, SM1, SDS: 2 / 3 * SMS, SD1: 2 / 3 * SM1 };
  }
  function scaled(sp, factor, note = "") {
    return { description: `${sp.description} \xD7 ${factor.toFixed(4)} ${note}`.trim(), params: sp.params, Sa: (T) => sp.Sa(T) * factor };
  }
  function tabulated(points, description = "user spectrum") {
    const pts = [...points].sort((a, b) => a[0] - b[0]);
    if (pts.length < 2) throw new Error("tabulated spectrum needs at least 2 points");
    return {
      description,
      params: {},
      Sa(T) {
        if (T <= pts[0][0]) return pts[0][1] * G_ACC;
        for (let i = 1; i < pts.length; i++)
          if (T <= pts[i][0]) {
            const [t0, s0] = pts[i - 1], [t1, s1] = pts[i];
            return (s0 + (s1 - s0) * (T - t0) / (t1 - t0)) * G_ACC;
          }
        return pts[pts.length - 1][1] * G_ACC;
      }
    };
  }

  // engine/src/seismic/modal.ts
  function massesFromLoads(an, sources, opts = {}) {
    const g = opts.g ?? G_ACC;
    const weight = /* @__PURE__ */ new Map();
    const addW = (node, w) => weight.set(node, (weight.get(node) ?? 0) + w);
    const model = an.model;
    for (const { loadCase: lc, factor } of sources) {
      if (!factor) continue;
      for (const nl of lc.nodal ?? []) addW(nl.node, -(nl.F[2] ?? 0) * factor);
      for (const u of lc.memberUDL ?? []) {
        const m = model.members.get(u.member);
        const { L, R } = an.geometry(u.member);
        const wz = u.coords === "local" ? R[0][2] * u.w[0] + R[1][2] * u.w[1] + R[2][2] * u.w[2] : u.w[2];
        addW(m.i, -wz * L * factor / 2);
        addW(m.j, -wz * L * factor / 2);
      }
      for (const p of lc.memberPoint ?? []) {
        const m = model.members.get(p.member);
        const { L, R } = an.geometry(p.member);
        const pz = p.coords === "local" ? R[0][2] * p.P[0] + R[1][2] * p.P[1] + R[2][2] * p.P[2] : p.P[2];
        addW(m.i, -pz * factor * (1 - p.a / L));
        addW(m.j, -pz * factor * (p.a / L));
      }
      for (const q of lc.memberLinear ?? []) {
        const m = model.members.get(q.member);
        const { L, R } = an.geometry(q.member);
        const gz = (w) => q.coords === "local" ? R[0][2] * w[0] + R[1][2] * w[1] + R[2][2] * w[2] : w[2];
        const za = -gz(q.wa), zb = -gz(q.wb), len = q.b - q.a;
        const W = (za + zb) / 2 * len;
        if (!W) continue;
        const xr = q.a + (Math.abs(za + zb) > 1e-12 ? len * (za + 2 * zb) / (3 * (za + zb)) : len / 2);
        addW(m.i, W * factor * (1 - xr / L));
        addW(m.j, W * factor * (xr / L));
      }
      if (lc.selfWeight?.factor) {
        const dir = lc.selfWeight.direction ?? [0, 0, -1];
        for (const m of model.members.values()) {
          const w = (m.material.gamma ?? 0) * m.section.A * an.geometry(m.id).L * lc.selfWeight.factor * -dir[2] * factor;
          addW(m.i, w / 2);
          addW(m.j, w / 2);
        }
      }
    }
    const out = /* @__PURE__ */ new Map();
    for (const [node, w] of weight) {
      if (w <= 0) continue;
      const m = w / g;
      out.set(node, [m, m, opts.includeVertical ? m : 0, 0, 0, 0]);
    }
    return out;
  }
  function modalAnalysis(an, masses, nModes) {
    const entries = [];
    const eqSet = /* @__PURE__ */ new Set();
    for (const [node, m6] of masses) {
      const maps = an.dofMaps.get(node);
      if (!maps) throw new Error(`mass at unknown node ${node}`);
      for (let d = 0; d < 6; d++) {
        const m = m6[d];
        if (!m) continue;
        for (const ta of maps[d])
          for (const tb of maps[d]) {
            entries.push({ a: ta.eq, b: tb.eq, v: m * ta.c * tb.c });
            eqSet.add(ta.eq);
          }
      }
    }
    const massEqs = [...eqSet].sort((a, b) => a - b);
    const pos = new Map(massEqs.map((e, i) => [e, i]));
    const nm = massEqs.length;
    if (!nm) throw new Error("no mass on free degrees of freedom");
    const M = zeros(nm, nm);
    for (const { a, b, v } of entries) M[pos.get(a)][pos.get(b)] += v;
    const em = jacobiEigen(M);
    const mMax = em.values[0];
    const keep = [];
    em.values.forEach((v, i) => v > 1e-10 * mMax && keep.push(i));
    const r = keep.length;
    const B = zeros(nm, r);
    keep.forEach((k, c) => {
      const s = Math.sqrt(em.values[k]);
      for (let i = 0; i < nm; i++) B[i][c] = em.vectors[i][k] * s;
    });
    const Y = [];
    for (let c = 0; c < r; c++) {
      const f = new Float64Array(an.nEq);
      for (let i = 0; i < nm; i++) f[massEqs[i]] = B[i][c];
      Y.push(an.K.solve(f));
    }
    const S = zeros(r, r);
    for (let a = 0; a < r; a++)
      for (let b = 0; b < r; b++) {
        let s = 0;
        for (let i = 0; i < nm; i++) s += B[i][a] * Y[b][massEqs[i]];
        S[a][b] = s;
      }
    for (let a = 0; a < r; a++) for (let b = a + 1; b < r; b++) S[a][b] = S[b][a] = 0.5 * (S[a][b] + S[b][a]);
    const es = jacobiEigen(S);
    const count = Math.min(nModes ?? r, r);
    const iota = (d) => massEqs.map((e) => an.eqInfo[e].dof === d ? 1 : 0);
    const iX = iota(0), iY = iota(1), iZ = iota(2);
    const quad = (u, v) => {
      let s = 0;
      for (let i = 0; i < nm; i++) for (let j = 0; j < nm; j++) s += u[i] * M[i][j] * v[j];
      return s;
    };
    const totalMass = { X: quad(iX, iX), Y: quad(iY, iY), Z: quad(iZ, iZ) };
    const res = {
      periods: [],
      omegas: [],
      shapes: [],
      gamma: { X: [], Y: [], Z: [] },
      massRatio: { X: [], Y: [], Z: [] },
      totalMass,
      massEqs,
      M
    };
    for (let k = 0; k < count; k++) {
      const lam = es.values[k];
      if (!(lam > 0)) break;
      const phi = new Float64Array(an.nEq);
      for (let c = 0; c < r; c++) {
        const z = es.vectors[c][k];
        if (!z) continue;
        const y = Y[c];
        for (let e = 0; e < an.nEq; e++) phi[e] += y[e] * z;
      }
      const pm = massEqs.map((e) => phi[e]);
      const gm = quad(pm, pm);
      const norm = 1 / Math.sqrt(gm);
      for (let e = 0; e < an.nEq; e++) phi[e] *= norm;
      const pn = pm.map((v) => v * norm);
      const LX = quad(iX, pn), LY = quad(iY, pn), LZ = quad(iZ, pn);
      const dom = [LX, LY, LZ].reduce((a, b) => Math.abs(b) > Math.abs(a) ? b : a);
      const sgn = dom < 0 ? -1 : 1;
      if (sgn < 0) for (let e = 0; e < an.nEq; e++) phi[e] = -phi[e];
      res.shapes.push(phi);
      res.omegas.push(1 / Math.sqrt(lam));
      res.periods.push(2 * Math.PI * Math.sqrt(lam));
      res.gamma.X.push(sgn * LX);
      res.gamma.Y.push(sgn * LY);
      res.gamma.Z.push(sgn * LZ);
      res.massRatio.X.push(totalMass.X ? LX * LX / totalMass.X : 0);
      res.massRatio.Y.push(totalMass.Y ? LY * LY / totalMass.Y : 0);
      res.massRatio.Z.push(totalMass.Z ? LZ * LZ / totalMass.Z : 0);
    }
    return res;
  }
  function modalTable(m) {
    let cx = 0, cy = 0, cz = 0;
    return m.periods.map((T, k) => {
      cx += m.massRatio.X[k];
      cy += m.massRatio.Y[k];
      cz += m.massRatio.Z[k];
      return { mode: k + 1, T, f: 1 / T, UX: m.massRatio.X[k], UY: m.massRatio.Y[k], UZ: m.massRatio.Z[k], sumUX: cx, sumUY: cy, sumUZ: cz };
    });
  }
  function modeShape(an, m, k) {
    return an.nodeDisplacements(m.shapes[k]);
  }
  var DIR_INDEX = { X: 0, Y: 1, Z: 2 };

  // engine/src/seismic/rsa.ts
  function cqcRho(wi, wj, zeta = 0.05) {
    const r = wj / wi;
    const num = 8 * zeta * zeta * (1 + r) * Math.pow(r, 1.5);
    const den = (1 - r * r) ** 2 + 4 * zeta * zeta * r * (1 + r) ** 2;
    return num / den;
  }
  function mapResults(name, results, rule) {
    const base = results[0];
    const v6 = (get) => {
      const out = [0, 0, 0, 0, 0, 0];
      const vals = results.map(get);
      for (let d = 0; d < 6; d++) out[d] = rule(vals.map((v) => v[d]));
      return out;
    };
    const disp = /* @__PURE__ */ new Map();
    for (const id of base.disp.keys()) disp.set(id, v6((r) => r.disp.get(id)));
    const reactions = /* @__PURE__ */ new Map();
    for (const id of base.reactions.keys()) reactions.set(id, v6((r) => r.reactions.get(id)));
    const endForces = /* @__PURE__ */ new Map();
    for (const id of base.endForces.keys())
      endForces.set(id, { i: v6((r) => r.endForces.get(id).i), j: v6((r) => r.endForces.get(id).j) });
    const stations = /* @__PURE__ */ new Map();
    for (const [id, s0] of base.stations) {
      const s = { x: [...s0.x], N: [], Vy: [], Vz: [], T: [], My: [], Mz: [] };
      for (const k of ["N", "Vy", "Vz", "T", "My", "Mz"])
        s[k] = s0.x.map((_, p) => rule(results.map((r) => r.stations.get(id)[k][p])));
      stations.set(id, s);
    }
    return { name, disp, reactions, endForces, stations };
  }
  function cqcRule(omegas, zeta = 0.05) {
    const n = omegas.length;
    const rho = omegas.map((wi) => omegas.map((wj) => cqcRho(wi, wj, zeta)));
    return (v) => {
      let s = 0;
      for (let i = 0; i < n; i++) {
        if (!v[i]) continue;
        for (let j = 0; j < n; j++) s += rho[i][j] * v[i] * v[j];
      }
      return Math.sqrt(Math.max(s, 0));
    };
  }
  function responseSpectrum(an, modal, opts) {
    const n = Math.min(opts.modes ?? modal.periods.length, modal.periods.length);
    const d = opts.direction;
    const zeta = opts.damping ?? 0.05;
    const scale = opts.scale ?? 1;
    const { massEqs, M } = modal;
    const modalResults = [];
    const shears = [];
    for (let k = 0; k < n; k++) {
      const phi = modal.shapes[k];
      const coef = modal.gamma[d][k] * opts.spectrum.Sa(modal.periods[k]) * scale;
      const F = new Float64Array(an.nEq);
      for (let i = 0; i < massEqs.length; i++) {
        let s = 0;
        for (let j = 0; j < massEqs.length; j++) s += M[i][j] * phi[massEqs[j]];
        F[massEqs[i]] = s * coef;
      }
      const r = an.solveEquationLoads(`${opts.name}#mode${k + 1}`, F);
      modalResults.push(r);
      let v = 0;
      for (const R of r.reactions.values()) v += R[DIR_INDEX[d]];
      shears.push(v);
    }
    const omegas = modal.omegas.slice(0, n);
    const rule = cqcRule(omegas, zeta);
    const combined = mapResults(opts.name, modalResults, rule);
    return {
      ...combined,
      direction: d,
      modal: modalResults,
      omegas,
      damping: zeta,
      baseShear: rule(shears),
      massRatio: modal.massRatio[d].slice(0, n).reduce((a, b) => a + b, 0)
    };
  }
  function asce7RsaScaleFactor(Velf, Vrsa) {
    return Vrsa < Velf ? Velf / Vrsa : 1;
  }
  function levels(an, masses, dir) {
    const supported = [...an.model.supports.keys()].map((id) => an.node(id).z);
    const base = supported.length ? Math.min(...supported) : 0;
    const map = /* @__PURE__ */ new Map();
    for (const [id, m6] of masses) {
      const m = m6[DIR_INDEX[dir]];
      if (!m) continue;
      const n = an.node(id);
      const key = Math.round(n.z * 1e3);
      let L = map.get(key);
      if (!L) map.set(key, L = { z: n.z, h: n.z - base, mass: 0, nodes: [] });
      L.mass += m;
      L.nodes.push({ id, m, x: n.x, y: n.y });
    }
    return { base, levels: [...map.values()].filter((l) => l.h > 1e-6).sort((a, b) => a.z - b.z) };
  }
  function masterOf(an, node) {
    for (const d of an.model.diaphragms)
      if (d.nodes.includes(node)) return an.diaphragmMaster.get(d.id);
    return void 0;
  }
  function buildLateralCases(an, name, dir, lv, forces, ecc) {
    const di = DIR_INDEX[dir];
    const nodal = [];
    const tors = [];
    let missingDiaphragm = false;
    lv.forEach((L, k) => {
      const Fk = forces[k];
      for (const n of L.nodes) {
        const F = [0, 0, 0, 0, 0, 0];
        F[di] = Fk * n.m / L.mass;
        nodal.push({ node: n.id, F });
      }
      if (ecc > 0) {
        const xs = L.nodes.map((n) => n.x), ys = L.nodes.map((n) => n.y);
        const Lperp = dir === "X" ? Math.max(...ys) - Math.min(...ys) : Math.max(...xs) - Math.min(...xs);
        const share = /* @__PURE__ */ new Map();
        for (const n of L.nodes) {
          const m = masterOf(an, n.id);
          if (!m) {
            missingDiaphragm = true;
            continue;
          }
          share.set(m, (share.get(m) ?? 0) + n.m / L.mass);
        }
        for (const [m, s] of share) tors.push({ node: m, F: [0, 0, 0, 0, 0, Fk * s * ecc * Lperp] });
      }
    });
    const main = { name, category: "E", direction: dir, seismicRole: "main", nodal };
    if (ecc > 0 && missingDiaphragm)
      throw new Error("accidental torsion needs rigid diaphragms at the mass levels (set accidentalEccentricity: 0 to skip)");
    const torsion = ecc > 0 ? { name: `${name}_T`, category: "E", direction: dir, seismicRole: "torsion", nodal: tors } : void 0;
    return { main, torsion };
  }
  function fundamentalFromModal(modal, d) {
    const ratios = modal.massRatio[d];
    let best = 0;
    ratios.forEach((r, k) => r > ratios[best] && (best = k));
    return modal.periods[best];
  }
  function ec8LateralForce(an, masses, inp) {
    const { levels: lv } = levels(an, masses, inp.direction);
    const H = Math.max(...lv.map((l) => l.h));
    const notes = [];
    const T1 = inp.T1 ?? (inp.modal ? fundamentalFromModal(inp.modal, inp.direction) : (inp.Ct ?? 0.05) * Math.pow(H, 0.75));
    const TC = inp.spectrum.params.TC ?? Infinity;
    if (T1 > Math.min(4 * TC, 2)) notes.push(`T1 = ${T1.toFixed(3)} s exceeds min(4\xB7TC, 2 s): lateral force method not applicable, use RSA`);
    const lambda = T1 <= 2 * TC && lv.length > 2 ? 0.85 : 1;
    const m = lv.reduce((s, l) => s + l.mass, 0);
    const Sd = inp.spectrum.Sa(T1);
    const Fb = Sd * m * lambda;
    const sumZm = lv.reduce((s, l) => s + l.h * l.mass, 0);
    const forces = lv.map((l) => Fb * l.h * l.mass / sumZm);
    const { main, torsion } = buildLateralCases(an, inp.name, inp.direction, lv, forces, inp.accidentalEccentricity ?? 0.05);
    return {
      T: T1,
      coefficient: Sd,
      baseShear: Fb,
      totalMass: m,
      storeys: lv.map((l, k) => ({ z: l.z, h: l.h, mass: l.mass, F: forces[k] })),
      loadCase: main,
      torsionCase: torsion,
      notes: [`\u03BB = ${lambda}`, ...notes]
    };
  }
  function cuFactor(SD1) {
    const pts = [[0.1, 1.7], [0.15, 1.6], [0.2, 1.5], [0.3, 1.4], [0.4, 1.4]];
    if (SD1 <= 0.1) return 1.7;
    if (SD1 >= 0.4) return 1.4;
    for (let i = 1; i < pts.length; i++)
      if (SD1 <= pts[i][0]) {
        const [a, ca] = pts[i - 1], [b, cb] = pts[i];
        return ca + (cb - ca) * (SD1 - a) / (b - a);
      }
    return 1.4;
  }
  function asce7ELF(an, masses, inp) {
    const { levels: lv } = levels(an, masses, inp.direction);
    const hn = Math.max(...lv.map((l) => l.h));
    const notes = [];
    const Ta = (inp.Ct ?? 0.0488) * Math.pow(hn, inp.x ?? 0.75);
    const Cu = cuFactor(inp.SD1);
    let T;
    if (inp.T !== void 0) T = inp.T;
    else if (inp.modal) {
      const Tm = fundamentalFromModal(inp.modal, inp.direction);
      T = Math.min(Tm, Cu * Ta);
      notes.push(`T_modal = ${Tm.toFixed(3)} s, Cu\xB7Ta = ${(Cu * Ta).toFixed(3)} s`);
    } else T = Ta;
    const RI = inp.R / inp.Ie;
    let Cs = inp.SDS / RI;
    const CsMax = T <= inp.TL ? inp.SD1 / (T * RI) : inp.SD1 * inp.TL / (T * T * RI);
    let CsMin = Math.max(0.044 * inp.SDS * inp.Ie, 0.01);
    if (inp.S1 >= 0.6) CsMin = Math.max(CsMin, 0.5 * inp.S1 / RI);
    Cs = Math.max(Math.min(Cs, CsMax), CsMin);
    const W = lv.reduce((s, l) => s + l.mass, 0) * G_ACC;
    const V = Cs * W;
    const k = T <= 0.5 ? 1 : T >= 2.5 ? 2 : 1 + (T - 0.5) / 2;
    const sum = lv.reduce((s, l) => s + l.mass * Math.pow(l.h, k), 0);
    const forces = lv.map((l) => V * l.mass * Math.pow(l.h, k) / sum);
    const { main, torsion } = buildLateralCases(an, inp.name, inp.direction, lv, forces, inp.accidentalEccentricity ?? 0.05);
    return {
      T,
      coefficient: Cs,
      baseShear: V,
      totalMass: W / G_ACC,
      storeys: lv.map((l, i) => ({ z: l.z, h: l.h, mass: l.mass, F: forces[i] })),
      loadCase: main,
      torsionCase: torsion,
      notes: [`Ta = ${Ta.toFixed(3)} s, k = ${k.toFixed(2)}, Cs = ${Cs.toFixed(4)}`, ...notes]
    };
  }
  function columns(an) {
    const out = [];
    for (const m of an.model.members.values()) {
      const a = an.node(m.i), b = an.node(m.j);
      const dz = b.z - a.z;
      const horiz = Math.hypot(b.x - a.x, b.y - a.y);
      const vertical = m.kind === "column" || m.kind === "wall" || Math.abs(dz) > 1e-6 && horiz < 1e-3 * Math.abs(dz);
      if (!vertical || Math.abs(dz) < 1e-6) continue;
      out.push(dz > 0 ? { id: m.id, bot: m.i, top: m.j, zb: a.z, zt: b.z } : { id: m.id, bot: m.j, top: m.i, zb: b.z, zt: a.z });
    }
    return out;
  }
  function storeyDrifts(an, source, opts) {
    const cols = columns(an);
    const rsa = source.modal ? source : void 0;
    const rule = rsa ? cqcRule(rsa.omegas, rsa.damping) : void 0;
    const drift = (c, d) => {
      if (rsa && rule) return rule(rsa.modal.map((r) => r.disp.get(c.top)[d] - r.disp.get(c.bot)[d]));
      return Math.abs(source.disp.get(c.top)[d] - source.disp.get(c.bot)[d]);
    };
    const storeys = /* @__PURE__ */ new Map();
    for (const c of cols) {
      const key = `${Math.round(c.zb * 1e3)}:${Math.round(c.zt * 1e3)}`;
      const h = c.zt - c.zb;
      let s = storeys.get(key);
      if (!s) storeys.set(key, s = {
        zBottom: c.zb,
        zTop: c.zt,
        height: h,
        driftX: 0,
        driftY: 0,
        ratioX: 0,
        ratioY: 0,
        governingMemberX: "",
        governingMemberY: "",
        limit: opts.limit,
        ok: true
      });
      const dx = drift(c, 0) * opts.amplification, dy = drift(c, 1) * opts.amplification;
      if (dx > s.driftX) {
        s.driftX = dx;
        s.ratioX = dx / h;
        s.governingMemberX = c.id;
      }
      if (dy > s.driftY) {
        s.driftY = dy;
        s.ratioY = dy / h;
        s.governingMemberY = c.id;
      }
      s.ok = Math.max(s.ratioX, s.ratioY) <= opts.limit;
    }
    return [...storeys.values()].sort((a, b) => a.zBottom - b.zBottom);
  }
  function stabilityCoefficient(code, P, drift, V, h, Ie = 1, Cd = 1) {
    return code === "EC8" ? P * drift / (V * h) : P * drift * Ie / (V * h * Cd);
  }

  // engine/src/design/section.ts
  function clipHalfPlane(poly, n, offset) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const da = n[0] * a[0] + n[1] * a[1] - offset;
      const db = n[0] * b[0] + n[1] * b[1] - offset;
      if (da >= 0) out.push(a);
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
    }
    return out;
  }
  function areaCentroid(poly) {
    let A = 0, cy = 0, cz = 0;
    for (let i = 0; i < poly.length; i++) {
      const [y0, z0] = poly[i], [y1, z1] = poly[(i + 1) % poly.length];
      const cr = y0 * z1 - y1 * z0;
      A += cr;
      cy += (y0 + y1) * cr;
      cz += (z0 + z1) * cr;
    }
    A /= 2;
    if (Math.abs(A) < 1e-12) return { A: 0, y: 0, z: 0 };
    return { A: Math.abs(A), y: cy / (6 * A), z: cz / (6 * A) };
  }
  function sectionState(sec, mdl, alpha, c) {
    const n = [Math.sin(alpha), Math.cos(alpha)];
    const hb = sec.b / 2, hh = sec.h / 2;
    const rect = [[-hb, -hh], [hb, -hh], [hb, hh], [-hb, hh]];
    const proj = rect.map((p) => n[0] * p[0] + n[1] * p[1]);
    const top = Math.max(...proj);
    const D = top - Math.min(...proj);
    const depthOf = (p) => top - (n[0] * p[0] + n[1] * p[1]);
    let strain;
    if (mdl.ec2 !== void 0 && c > D) {
      const dPivot = (1 - mdl.ec2 / mdl.ecu) * D;
      const k = mdl.ec2 / (c - dPivot);
      strain = (d) => k * (c - d);
    } else {
      strain = (d) => mdl.ecu * (c - d) / c;
    }
    const a = Math.min(mdl.depthFactor * c, D);
    const block = clipHalfPlane(rect, n, top - a);
    const ac = areaCentroid(block);
    let N = mdl.fc * ac.A;
    let M1 = N * ac.z;
    let M2 = N * ac.y;
    let epsT = -Infinity;
    for (const bar of sec.bars) {
      const d = depthOf([bar.y, bar.z]);
      const e = strain(d);
      let s = Math.max(-mdl.fy, Math.min(mdl.fy, mdl.Es * e));
      if (d <= a) s -= mdl.fc;
      const F = s * bar.area;
      N += F;
      M1 += F * bar.z;
      M2 += F * bar.y;
      if (-e > epsT) epsT = -e;
    }
    return { N, M1, M2, epsT, c, alpha };
  }
  function checkCapacity(sec, mdl, q, opts) {
    const factor = opts.factor ?? (() => 1);
    const { NRdMax, NRdMin } = opts;
    const Med = Math.hypot(q.M1, q.M2);
    if (q.N > NRdMax || q.N < NRdMin) {
      const u2 = q.N > 0 ? q.N / NRdMax : q.N / NRdMin;
      return { utilization: Math.max(u2, 1.0001), MRd: 0, MRd1: 0, MRd2: 0, NRdMax, NRdMin, ok: false, note: "axial force outside capacity" };
    }
    const D = Math.hypot(sec.b, sec.h);
    const steps = opts.steps ?? 144;
    const pts = [];
    for (let k = 0; k < steps; k++) {
      const alpha = 2 * Math.PI * k / steps;
      let lo = 1e-4 * D, hi = 1e4 * D;
      const fN = (c) => {
        const s2 = sectionState(sec, mdl, alpha, c);
        return { s: s2, N: Math.min(factor(s2) * s2.N, NRdMax) };
      };
      if (fN(lo).N > q.N || fN(hi).N < q.N) continue;
      let s = fN(lo).s;
      for (let it = 0; it < 80; it++) {
        const mid = Math.sqrt(lo * hi);
        const r = fN(mid);
        s = r.s;
        if (r.N < q.N) lo = mid;
        else hi = mid;
        if (hi / lo < 1 + 1e-9) break;
      }
      const f = factor(s);
      const m1 = f * s.M1, m2 = f * s.M2;
      pts.push({ ang: Math.atan2(m2, m1), r: Math.hypot(m1, m2), m1, m2 });
    }
    if (pts.length < 3) return { utilization: Infinity, MRd: 0, MRd1: 0, MRd2: 0, NRdMax, NRdMin, ok: false, note: "no interaction contour at this axial force" };
    pts.sort((a, b) => a.ang - b.ang);
    if (Med < 1e-9) {
      return { utilization: q.N > 0 ? q.N / NRdMax : q.N < 0 ? q.N / NRdMin : 0, MRd: Math.min(...pts.map((p) => p.r)), MRd1: 0, MRd2: 0, NRdMax, NRdMin, ok: true };
    }
    const th = Math.atan2(q.M2, q.M1);
    const u = [Math.cos(th), Math.sin(th)];
    let best = Infinity, b1 = 0, b2 = 0;
    for (let i = 0; i < pts.length; i++) {
      const A = pts[i], B = pts[(i + 1) % pts.length];
      const ex = B.m1 - A.m1, ey = B.m2 - A.m2;
      const den = u[0] * ey - u[1] * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = (A.m1 * ey - A.m2 * ex) / den;
      const s = (A.m1 * u[1] - A.m2 * u[0]) / den;
      if (t > 0 && s >= -1e-9 && s <= 1 + 1e-9 && t < best) {
        best = t;
        b1 = t * u[0];
        b2 = t * u[1];
      }
    }
    const util = Med / best;
    return { utilization: util, MRd: best, MRd1: b1, MRd2: b2, NRdMax, NRdMin, ok: util <= 1 };
  }
  var barArea = (dia) => Math.PI * dia * dia / 4;
  function rectBars(b, h, coverToCentre, nb, nh, dia) {
    const bars = [];
    const y0 = -b / 2 + coverToCentre, y1 = b / 2 - coverToCentre;
    const z0 = -h / 2 + coverToCentre, z1 = h / 2 - coverToCentre;
    const A = barArea(dia);
    for (let i = 0; i < nb; i++) {
      const y = nb === 1 ? 0 : y0 + (y1 - y0) * i / (nb - 1);
      bars.push({ y, z: z0, area: A }, { y, z: z1, area: A });
    }
    for (let j = 1; j < nh - 1; j++) {
      const z = z0 + (z1 - z0) * j / (nh - 1);
      bars.push({ y: y0, z, area: A }, { y: y1, z, area: A });
    }
    return bars;
  }
  function wallBars(t, lw, coverToCentre, spacing, dia) {
    const n = Math.max(2, Math.floor((lw - 2 * coverToCentre) / spacing) + 1);
    const A = barArea(dia);
    const bars = [];
    for (let i = 0; i < n; i++) {
      const z = -lw / 2 + coverToCentre + (lw - 2 * coverToCentre) * i / (n - 1);
      bars.push({ y: -t / 2 + coverToCentre, z, area: A }, { y: t / 2 - coverToCentre, z, area: A });
    }
    return bars;
  }
  function designActions(N_kN, My_kNm, Mz_kNm) {
    return { N: -N_kN * 1e3, M1: -My_kNm * 1e6, M2: Mz_kNm * 1e6 };
  }

  // engine/src/design/ec2.ts
  function ec2Derived(p) {
    const gc = p.gammaC ?? 1.5, gs = p.gammaS ?? 1.15, acc = p.alphaCC ?? 1;
    const fck = p.fck;
    const fcd = acc * fck / gc;
    const fcm = fck + 8;
    const fctm = fck <= 50 ? 0.3 * Math.pow(fck, 2 / 3) : 2.12 * Math.log(1 + fcm / 10);
    const lambda = fck <= 50 ? 0.8 : 0.8 - (fck - 50) / 400;
    const eta = fck <= 50 ? 1 : 1 - (fck - 50) / 200;
    const ecu = fck <= 50 ? 35e-4 : (2.6 + 35 * Math.pow((90 - fck) / 100, 4)) / 1e3;
    const ec2 = fck <= 50 ? 2e-3 : (2 + 0.085 * Math.pow(fck - 50, 0.53)) / 1e3;
    const Es = p.Es ?? 2e5;
    const fyd = p.fyk / gs;
    const fywd = (p.fywk ?? p.fyk) / gs;
    return { gc, gs, fcd, fctm, lambda, eta, ecu, ec2, Es, fyd, fywd };
  }
  function ec2Block(p) {
    const d = ec2Derived(p);
    return { fc: d.eta * d.fcd, depthFactor: d.lambda, ecu: d.ecu, fy: d.fyd, Es: d.Es, ec2: d.ec2 };
  }
  function ec2BeamFlexure(inp) {
    const { b, h, d, d2, params } = inp;
    const k = ec2Derived(params);
    const M = Math.abs(inp.MEd_kNm) * 1e6;
    const xuLim = params.xuLimit ?? (params.fck <= 50 ? 0.45 : 0.35);
    const fc = k.eta * k.fcd;
    const notes = [];
    const AsMin = Math.max(0.26 * k.fctm / params.fyk, 13e-4) * b * d;
    const AsMax = 0.04 * b * h;
    const xLim = xuLim * d;
    const MLim = fc * b * k.lambda * xLim * (d - k.lambda * xLim / 2);
    let As, As2 = 0, x, z;
    if (M <= MLim) {
      const disc = 1 - 2 * M / (fc * b * d * d);
      const a = d * (1 - Math.sqrt(disc));
      x = a / k.lambda;
      z = Math.min(d - a / 2, 0.95 * d);
      As = M / (k.fyd * z);
    } else {
      x = xLim;
      z = d - k.lambda * xLim / 2;
      const esc = k.ecu * (x - d2) / x;
      const fsc = Math.min(k.fyd, k.Es * esc) - fc;
      if (fsc <= 0) notes.push("compression steel too close to the neutral axis to be effective");
      As2 = (M - MLim) / (Math.max(fsc, 1e-6) * (d - d2));
      As = MLim / (k.fyd * z) + As2 * Math.max(fsc, 0) / k.fyd;
      notes.push(`x/d limited to ${xuLim}: compression reinforcement required`);
    }
    if (As < AsMin) notes.push("minimum reinforcement governs");
    const provided = Math.max(As, AsMin);
    const ok = provided + As2 <= AsMax;
    if (!ok) notes.push("total reinforcement exceeds 4 % of Ac: enlarge section");
    return { As: provided, As2, AsMin, AsMax, x, z, ok, notes };
  }
  function ec2Shear(inp) {
    const { bw, d, params } = inp;
    const k = ec2Derived(params);
    const V = Math.abs(inp.VEd_kN) * 1e3;
    const notes = [];
    const kk = Math.min(1 + Math.sqrt(200 / d), 2);
    const rho = Math.min(inp.Asl / (bw * d), 0.02);
    const Ac = inp.Ac ?? bw * (d / 0.9);
    const sigma = Math.min((inp.NEd_kN ?? 0) * 1e3 / Ac, 0.2 * k.fcd);
    const k1 = params.k1 ?? 0.15;
    const CRdc = (params.cRdc ?? 0.18) / k.gc;
    const vmin = 0.035 * Math.pow(kk, 1.5) * Math.sqrt(params.fck);
    const VRdc = Math.max(CRdc * kk * Math.cbrt(100 * rho * params.fck) + k1 * sigma, vmin + k1 * sigma) * bw * d;
    const z = 0.9 * d;
    const nu1 = 0.6 * (1 - params.fck / 250);
    const cotMin = params.cotThetaMin ?? 1, cotMax = params.cotThetaMax ?? 2.5;
    const capacity = bw * z * nu1 * k.fcd;
    const VRdmaxAt = (cot2) => capacity / (cot2 + 1 / cot2);
    const rhoWmin = 0.08 * Math.sqrt(params.fck) / (params.fywk ?? params.fyk);
    const AswMin = inp.noMinimumLinks ? 0 : rhoWmin * bw;
    if (V <= VRdc) {
      return { VRdc_kN: VRdc / 1e3, VRdmax_kN: VRdmaxAt(cotMax) / 1e3, AswPerS: AswMin, AswPerSMin: AswMin, cotTheta: cotMax, linksRequired: false, ok: true, notes: ["V_Ed \u2264 V_Rd,c: minimum links only"] };
    }
    const R = capacity / V;
    let cot;
    if (cotMax + 1 / cotMax <= R) cot = cotMax;
    else if (R >= 2) {
      cot = (R + Math.sqrt(R * R - 4)) / 2;
      cot = Math.min(Math.max(cot, cotMin), cotMax);
    } else cot = cotMin;
    const VRdmax = VRdmaxAt(cot);
    const ok = VRdmax >= V * (1 - 1e-9);
    if (!ok) notes.push("V_Ed > V_Rd,max: concrete strut crushes, enlarge section");
    const Asw = Math.max(V / (z * k.fywd * cot), AswMin);
    return { VRdc_kN: VRdc / 1e3, VRdmax_kN: VRdmax / 1e3, AswPerS: Asw, AswPerSMin: AswMin, cotTheta: cot, linksRequired: true, ok, notes };
  }
  function ec2Column(inp) {
    const { section: s, params } = inp;
    const k = ec2Derived(params);
    const blk = ec2Block(params);
    const As = s.bars.reduce((t, b) => t + b.area, 0);
    const Ac = s.b * s.h;
    const notes = [];
    const M1a = inp.M1_kNm * 1e6, M2a = inp.M2_kNm * 1e6;
    const N = inp.NEd_kN * 1e3;
    const NRdMax = blk.fc * (Ac - As) + As * Math.min(k.fyd, k.Es * k.ec2);
    const NRdMin = -As * k.fyd;
    const cases = [];
    if ((inp.minimumEccentricity ?? true) && N > 0) {
      const e1 = Math.max(s.h / 30, 20), e2 = Math.max(s.b / 30, 20);
      const raise = (m, e) => Math.abs(m) < N * e ? Math.sign(m || 1) * N * e : m;
      cases.push({ M1: raise(M1a, e1), M2: M2a, note: Math.abs(M1a) < N * e1 ? `M1 raised to N\xB7e0 (e0 = ${e1.toFixed(0)} mm)` : void 0 });
      cases.push({ M1: M1a, M2: raise(M2a, e2), note: Math.abs(M2a) < N * e2 ? `M2 raised to N\xB7e0 (e0 = ${e2.toFixed(0)} mm)` : void 0 });
    } else cases.push({ M1: M1a, M2: M2a });
    let res, M1 = M1a, M2 = M2a;
    for (const c of cases) {
      const r = checkCapacity(s, blk, { N, M1: c.M1, M2: c.M2 }, { NRdMax, NRdMin, steps: inp.steps });
      if (!res || r.utilization > res.utilization) {
        res = r;
        M1 = c.M1;
        M2 = c.M2;
        if (c.note) notes.splice(0, notes.length, c.note);
        else notes.length = 0;
      }
    }
    const rho = As / Ac;
    if (rho < 2e-3 || As < 0.1 * Math.max(N, 0) / k.fyd) notes.push("below EC2 minimum longitudinal steel (max(0.10\xB7N/fyd, 0.002\xB7Ac))");
    if (rho > 0.04) notes.push("above 4 % longitudinal steel (outside laps)");
    notes.push("second-order (slenderness) effects are not included: add M2 from EC2 \xA75.8 if \u03BB > \u03BBlim");
    return { ...res, M1Used_kNm: M1 / 1e6, M2Used_kNm: M2 / 1e6, rho, notes };
  }
  function ec2Wall(inp) {
    const sec = { b: inp.t, h: inp.lw, bars: inp.bars };
    const flex = ec2Column({ section: sec, NEd_kN: inp.NEd_kN, M1_kNm: inp.MEd_kNm, M2_kNm: 0, params: inp.params, minimumEccentricity: false });
    const AsTension = inp.bars.filter((b) => b.z > 0).reduce((s, b) => s + b.area, 0);
    const shear = ec2Shear({ bw: inp.t, d: 0.8 * inp.lw, VEd_kN: inp.VEd_kN, Asl: AsTension, NEd_kN: inp.NEd_kN, Ac: inp.t * inp.lw, params: inp.params, noMinimumLinks: true });
    const AshPerS = inp.rhoH * inp.t;
    const providedShear = shear.linksRequired ? AshPerS >= shear.AswPerS : true;
    const k = ec2Derived(inp.params);
    const As = inp.bars.reduce((s, b) => s + b.area, 0);
    const notes = [...flex.notes.filter((n) => !n.startsWith("below EC2 minimum")), ...shear.notes];
    if (As < 2e-3 * inp.t * inp.lw) notes.push("vertical steel below 0.002\xB7Ac");
    if (inp.rhoH < Math.max(0.25 * (As / (inp.t * inp.lw)), 1e-3)) notes.push("horizontal steel below max(25 % of vertical, 0.001\xB7Ac)");
    return { flexure: flex, shear, AshPerSProvided: AshPerS, ok: flex.ok && shear.ok && providedShear, notes };
  }

  // engine/src/design/aci318.ts
  function beta1(fc) {
    if (fc <= 28) return 0.85;
    if (fc >= 55) return 0.65;
    return 0.85 - 0.05 * (fc - 28) / 7;
  }
  function aciBlock(p) {
    return { fc: 0.85 * p.fc, depthFactor: beta1(p.fc), ecu: 3e-3, fy: p.fy, Es: p.Es ?? 2e5 };
  }
  function phiFlexureAxial(epsT, p) {
    const ety = p.fy / (p.Es ?? 2e5);
    const phiC = p.transverse === "spiral" ? 0.75 : 0.65;
    if (epsT <= ety) return phiC;
    if (epsT >= ety + 3e-3) return 0.9;
    return phiC + (0.9 - phiC) * (epsT - ety) / 3e-3;
  }
  function aciBeamFlexure(inp) {
    const { b, d, d2, params: p } = inp;
    const Es = p.Es ?? 2e5;
    const b1 = beta1(p.fc);
    const Mu = Math.abs(inp.Mu_kNm) * 1e6;
    const notes = [];
    const AsMin = Math.max(0.25 * Math.sqrt(p.fc) / p.fy, 1.4 / p.fy) * b * d;
    const ety = p.fy / Es;
    const cTC = 3e-3 * d / (3e-3 + ety + 3e-3);
    const aTC = b1 * cTC;
    const phiMnTC = 0.9 * 0.85 * p.fc * b * aTC * (d - aTC / 2);
    let As, As2 = 0, c, phi = 0.9;
    if (Mu <= phiMnTC) {
      const a = d - Math.sqrt(d * d - 2 * Mu / (0.9 * 0.85 * p.fc * b));
      c = a / b1;
      As = 0.85 * p.fc * b * a / p.fy;
    } else {
      c = cTC;
      const esc = 3e-3 * (c - d2) / c;
      const fsc = Math.min(p.fy, Es * esc) - 0.85 * p.fc;
      As2 = (Mu / 0.9 - phiMnTC / 0.9) / (Math.max(fsc, 1e-6) * (d - d2));
      As = (0.85 * p.fc * b * aTC + As2 * Math.max(fsc, 0)) / p.fy;
      notes.push("compression reinforcement added to stay tension-controlled (\u03C6 = 0.9)");
    }
    if (As < AsMin) notes.push("minimum reinforcement governs");
    const epsT = 3e-3 * (d - c) / c;
    if (epsT < 4e-3) notes.push("\u03B5_t < 0.004: not permitted for beams");
    return { As: Math.max(As, AsMin), As2, AsMin, c, epsT, phi, ok: epsT >= 4e-3 - 1e-9, notes };
  }
  function aciBeamShear(inp) {
    const { bw, d, params: p } = inp;
    const lam = p.lambda ?? 1;
    const fyt = Math.min(p.fyt ?? p.fy, 420);
    const sqrtFc = Math.min(Math.sqrt(p.fc), 8.3);
    const Vu = Math.abs(inp.Vu_kN) * 1e3;
    const Ag = bw * (inp.h ?? d / 0.9);
    const Nu = (inp.Nu_kN ?? 0) * 1e3;
    const axial = Math.min(Nu / (6 * Ag), 0.05 * p.fc);
    const lamS = Math.min(Math.sqrt(2 / (1 + 4e-3 * d)), 1);
    const rhoW = inp.As / (bw * d);
    const cap = 0.42 * lam * sqrtFc * bw * d;
    const VcWithMin = Math.max(Math.min((0.17 * lam * sqrtFc + axial) * bw * d, cap), 0);
    const VcNoMin = Math.max(Math.min((0.66 * lam * lamS * Math.cbrt(rhoW) * sqrtFc + axial) * bw * d, cap), 0);
    const phi = 0.75;
    const AvMinPerS = Math.max(0.062 * Math.sqrt(p.fc) * bw / fyt, 0.35 * bw / fyt);
    const notes = [];
    if (Vu <= 0.5 * phi * VcNoMin) {
      return { Vc_kN: VcNoMin / 1e3, phiVn_kN: phi * VcNoMin / 1e3, AvPerS: 0, AvMinPerS, ok: true, notes: ["V_u \u2264 0.5\u03C6V_c: stirrups not required by strength"] };
    }
    const Vs = Math.max(Vu / phi - VcWithMin, 0);
    const VsMax = 0.66 * sqrtFc * bw * d;
    const ok = Vs <= VsMax;
    if (!ok) notes.push("V_s > 0.66\u221Af'c\xB7b_w\xB7d: enlarge section");
    if (Vs > 0.33 * sqrtFc * bw * d) notes.push("V_s > 0.33\u221Af'c\xB7b_w\xB7d: halve the maximum stirrup spacing (d/4, 300 mm)");
    const AvPerS = Math.max(Vs / (fyt * d), AvMinPerS);
    return { Vc_kN: VcWithMin / 1e3, phiVn_kN: phi * (VcWithMin + AvPerS * fyt * d) / 1e3, AvPerS, AvMinPerS, ok, notes };
  }
  function aciColumn(inp) {
    const { section: s, params: p } = inp;
    const blk = aciBlock(p);
    const Ast = s.bars.reduce((t, b) => t + b.area, 0);
    const Ag = s.b * s.h;
    const P0 = 0.85 * p.fc * (Ag - Ast) + p.fy * Ast;
    const spiral = p.transverse === "spiral";
    const phiC = spiral ? 0.75 : 0.65;
    const PnMaxFactor = spiral ? 0.85 : 0.8;
    const NRdMax = PnMaxFactor * phiC * P0;
    const NRdMin = -0.9 * p.fy * Ast;
    const res = checkCapacity(
      s,
      blk,
      { N: inp.Pu_kN * 1e3, M1: inp.M1_kNm * 1e6, M2: inp.M2_kNm * 1e6 },
      { NRdMax, NRdMin, steps: inp.steps, factor: (st) => phiFlexureAxial(st.epsT, p) }
    );
    const rho = Ast / Ag;
    const notes = [];
    if (rho < 0.01) notes.push("\u03C1_g < 1 %");
    if (rho > 0.08) notes.push("\u03C1_g > 8 %");
    notes.push("slenderness (moment magnification, ACI 6.6.4) not included");
    return { ...res, rho, notes };
  }
  function aciWall(inp) {
    const { t, lw, hw, params: p } = inp;
    const flex = aciColumn({ section: { b: t, h: lw, bars: inp.bars }, Pu_kN: inp.Pu_kN, M1_kNm: inp.Mu_kNm, M2_kNm: 0, params: p });
    const lam = p.lambda ?? 1;
    const ratio = hw / lw;
    const ac = ratio <= 1.5 ? 0.25 : ratio >= 2 ? 0.17 : 0.25 - (0.25 - 0.17) * (ratio - 1.5) / 0.5;
    const Acv = t * lw;
    const sqrtFc = Math.sqrt(p.fc);
    const fyt = p.fyt ?? p.fy;
    const Vn = Math.min(Acv * (ac * lam * sqrtFc + inp.rhoT * fyt), 0.66 * Acv * sqrtFc);
    const phiVn = 0.75 * Vn;
    const notes = flex.notes.filter((n) => !n.startsWith("\u03C1_g"));
    if (inp.rhoT < 25e-4) notes.push("\u03C1_t below 0.0025 (verify the reduced minimum for low shear)");
    return { flexure: flex, phiVn_kN: phiVn / 1e3, shearOk: Math.abs(inp.Vu_kN) * 1e3 <= phiVn, ok: flex.ok && Math.abs(inp.Vu_kN) * 1e3 <= phiVn, notes };
  }

  // engine/src/design/bs8110.ts
  function bs8110Block(p) {
    return { fc: 0.45 * p.fcu, depthFactor: 0.9, ecu: 35e-4, fy: p.fy / (p.gammaS ?? 1.05), Es: p.Es ?? 2e5 };
  }
  function bs8110Column(inp) {
    const { section: s, params: p } = inp;
    const blk = bs8110Block(p);
    const Asc = s.bars.reduce((t, b) => t + b.area, 0);
    const Ac = s.b * s.h;
    const N = inp.N_kN * 1e3;
    const NRdMax = 0.45 * p.fcu * (Ac - Asc) + blk.fy * Asc;
    const NRdMin = -blk.fy * Asc;
    const M1a = inp.M1_kNm * 1e6, M2a = inp.M2_kNm * 1e6;
    const cases = [];
    if ((inp.minimumEccentricity ?? true) && N > 0) {
      const e1 = Math.min(0.05 * s.h, 20), e2 = Math.min(0.05 * s.b, 20);
      const raise = (m, e) => Math.abs(m) < N * e ? Math.sign(m || 1) * N * e : m;
      cases.push({ M1: raise(M1a, e1), M2: M2a, note: Math.abs(M1a) < N * e1 ? `M1 raised to N\xB7e_min (e_min = ${e1.toFixed(0)} mm)` : void 0 });
      cases.push({ M1: M1a, M2: raise(M2a, e2), note: Math.abs(M2a) < N * e2 ? `M2 raised to N\xB7e_min (e_min = ${e2.toFixed(0)} mm)` : void 0 });
    } else cases.push({ M1: M1a, M2: M2a });
    let best, M1 = M1a, M2 = M2a, note;
    for (const c of cases) {
      const r = checkCapacity(s, blk, { N, M1: c.M1, M2: c.M2 }, { NRdMax, NRdMin, steps: inp.steps });
      if (!best || r.utilization > best.utilization) {
        best = r;
        M1 = c.M1;
        M2 = c.M2;
        note = c.note;
      }
    }
    const rho = Asc / Ac;
    const notes = note ? [note] : [];
    if (rho < 4e-3) notes.push("below BS 8110 minimum longitudinal steel (0.4 %)");
    if (rho > 0.06) notes.push("above 6 % longitudinal steel");
    return { ...best, M1Used_kNm: M1 / 1e6, M2Used_kNm: M2 / 1e6, rho, notes };
  }

  // engine/src/design/members.ts
  function designBeam(memberId, results, sec, design) {
    const st0 = results[0].stations.get(memberId);
    if (!st0) throw new Error(`no results for member ${memberId}`);
    return st0.x.map((x, p) => {
      let Msag = 0, Mhog = 0, V = 0, N = 0, sagBy = "", hogBy = "", vBy = "";
      for (const r of results) {
        const s = r.stations.get(memberId);
        const My = s.My[p];
        if (-My > Msag) {
          Msag = -My;
          sagBy = r.name;
        }
        if (My > Mhog) {
          Mhog = My;
          hogBy = r.name;
        }
        if (Math.abs(s.Vz[p]) > V) {
          V = Math.abs(s.Vz[p]);
          vBy = r.name;
          N = -s.N[p];
        }
      }
      const dBot = sec.h - sec.dBottom, dTop = sec.h - sec.dTop;
      const notes = [];
      let AsBottom = 0, AsTop = 0, links = 0, ok = true;
      if (design.code === "EC2") {
        const fs = ec2BeamFlexure({ b: sec.b, h: sec.h, d: dBot, d2: sec.dTop, MEd_kNm: Msag, params: design.params });
        const fh = ec2BeamFlexure({ b: sec.b, h: sec.h, d: dTop, d2: sec.dBottom, MEd_kNm: Mhog, params: design.params });
        AsBottom = Math.max(Msag > 0 ? fs.As : 0, fh.As2);
        AsTop = Math.max(Mhog > 0 ? fh.As : 0, fs.As2);
        const sh = ec2Shear({ bw: sec.b, d: Math.min(dBot, dTop), VEd_kN: V, Asl: Math.max(AsBottom, AsTop), NEd_kN: N, Ac: sec.b * sec.h, params: design.params });
        links = sh.AswPerS;
        ok = fs.ok && fh.ok && sh.ok;
        notes.push(...fs.notes.map((n) => `sag: ${n}`), ...fh.notes.map((n) => `hog: ${n}`), ...sh.notes);
      } else {
        const fs = aciBeamFlexure({ b: sec.b, h: sec.h, d: dBot, d2: sec.dTop, Mu_kNm: Msag, params: design.params });
        const fh = aciBeamFlexure({ b: sec.b, h: sec.h, d: dTop, d2: sec.dBottom, Mu_kNm: Mhog, params: design.params });
        AsBottom = Math.max(Msag > 0 ? fs.As : 0, fh.As2);
        AsTop = Math.max(Mhog > 0 ? fh.As : 0, fs.As2);
        const sh = aciBeamShear({ bw: sec.b, d: Math.min(dBot, dTop), h: sec.h, Vu_kN: V, As: Math.max(AsBottom, AsTop), Nu_kN: N, params: design.params });
        links = sh.AvPerS;
        ok = fs.ok && fh.ok && sh.ok;
        notes.push(...fs.notes.map((n) => `sag: ${n}`), ...fh.notes.map((n) => `hog: ${n}`), ...sh.notes);
      }
      return { x, Msag, Mhog, sagBy, hogBy, V, vBy, N, AsBottom, AsTop, linksPerMm: links, ok, notes };
    });
  }
  function checkColumn(memberId, results, section, design) {
    let worst;
    for (const r of results) {
      const s = r.stations.get(memberId);
      if (!s) throw new Error(`no results for member ${memberId}`);
      for (const p of [0, s.x.length - 1]) {
        const q = designActions(s.N[p], s.My[p], s.Mz[p]);
        const N = q.N / 1e3, M1 = q.M1 / 1e6, M2 = q.M2 / 1e6;
        const res = design.code === "EC2" ? ec2Column({ section, NEd_kN: N, M1_kNm: M1, M2_kNm: M2, params: design.params }) : design.code === "BS8110" ? bs8110Column({ section, N_kN: N, M1_kNm: M1, M2_kNm: M2, params: design.params }) : aciColumn({ section, Pu_kN: N, M1_kNm: M1, M2_kNm: M2, params: design.params });
        if (!worst || res.utilization > worst.utilization)
          worst = { utilization: res.utilization, governingCombination: r.name, x: s.x[p], N_kN: N, M1_kNm: M1, M2_kNm: M2, ok: res.ok, notes: res.notes };
      }
    }
    return worst;
  }
  return __toCommonJS(index_exports);
})();
(typeof globalThis !== 'undefined' ? globalThis : window).SQ = Object.assign((typeof globalThis !== 'undefined' ? globalThis : window).SQ || {}, { engine: STAnlyEngine });
