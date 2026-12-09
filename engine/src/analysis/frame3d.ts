/**
 * Linear-elastic 3D frame analysis by the direct stiffness method.
 * Euler–Bernoulli members, 6 DOF per node, member end releases,
 * support springs and rigid diaphragms (master–slave constraints).
 */
import { SkylineMatrix, rcmOrder } from "../linalg.js";
import type {
  Diaphragm,
  LoadCase,
  Member,
  Node,
  Support,
  Vec3,
  Vec6,
} from "../types.js";
import { DOF_NAMES } from "../types.js";

type Term = { eq: number; c: number };
type DofMap = Term[]; // node DOF displacement = Σ c·x[eq]

export interface Stations {
  x: number[];
  N: number[];
  Vy: number[];
  Vz: number[];
  T: number[];
  My: number[];
  Mz: number[];
}

export interface CaseResult {
  name: string;
  /** node id → [ux,uy,uz,rx,ry,rz] global (m, rad) */
  disp: Map<string, Vec6>;
  /** supported node id → reaction [Fx,Fy,Fz,Mx,My,Mz] global (kN, kN·m) */
  reactions: Map<string, Vec6>;
  /** member id → local end forces acting ON the member at i and j */
  endForces: Map<string, { i: Vec6; j: Vec6 }>;
  /** member id → internal forces at stations (sign convention in types.ts) */
  stations: Map<string, Stations>;
}

export interface MemberGeometry {
  L: number;
  /** rows: local x, y, z unit vectors in global coordinates */
  R: [Vec3, Vec3, Vec3];
}

const RELEASE_INDEX = { N: 0, Vy: 1, Vz: 2, T: 3, My: 4, Mz: 5 } as const;

export function memberAxes(pi: Node, pj: Node, rollDeg = 0): MemberGeometry {
  const d: Vec3 = [pj.x - pi.x, pj.y - pi.y, pj.z - pi.z];
  const L = Math.hypot(...d);
  if (L < 1e-9) throw new Error(`zero-length member between ${pi.id} and ${pj.id}`);
  const ex: Vec3 = [d[0] / L, d[1] / L, d[2] / L];
  let ey: Vec3, ez: Vec3;
  const horiz = Math.hypot(ex[0], ex[1]);
  if (horiz < 1e-6) {
    // vertical member
    ey = [0, 1, 0];
    ez = cross(ex, ey);
  } else {
    // z = component of global Z perpendicular to x
    const zx = ex[2];
    ez = normalize([-zx * ex[0], -zx * ex[1], 1 - zx * ex[2]]);
    ey = cross(ez, ex);
  }
  if (rollDeg) {
    const t = (rollDeg * Math.PI) / 180,
      c = Math.cos(t),
      s = Math.sin(t);
    const y2: Vec3 = [c * ey[0] + s * ez[0], c * ey[1] + s * ez[1], c * ey[2] + s * ez[2]];
    const z2: Vec3 = [-s * ey[0] + c * ez[0], -s * ey[1] + c * ez[1], -s * ey[2] + c * ez[2]];
    ey = y2;
    ez = z2;
  }
  return { L, R: [ex, ey, ez] };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function normalize(a: Vec3): Vec3 {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
}
function toLocal(R: MemberGeometry["R"], v: Vec3): Vec3 {
  return [
    R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2],
    R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2],
    R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2],
  ];
}
function toGlobal(R: MemberGeometry["R"], v: ArrayLike<number>, off = 0): Vec3 {
  return [
    R[0][0] * v[off] + R[1][0] * v[off + 1] + R[2][0] * v[off + 2],
    R[0][1] * v[off] + R[1][1] * v[off + 1] + R[2][1] * v[off + 2],
    R[0][2] * v[off] + R[1][2] * v[off + 1] + R[2][2] * v[off + 2],
  ];
}

/** 12×12 local stiffness (flat, row-major). */
export function localStiffness(m: Member, L: number): Float64Array {
  const { E, G } = m.material;
  const { A, Iy, Iz, J } = m.section;
  const k = new Float64Array(144);
  const set = (r: number, c: number, v: number) => {
    k[r * 12 + c] = v;
    k[c * 12 + r] = v;
  };
  const EA = (E * A) / L;
  set(0, 0, EA); set(0, 6, -EA); set(6, 6, EA);
  const GJ = (G * J) / L;
  set(3, 3, GJ); set(3, 9, -GJ); set(9, 9, GJ);
  // bending in x–y plane (v, θz) — Iz
  {
    const a = (12 * E * Iz) / L ** 3, b = (6 * E * Iz) / L ** 2, c = (4 * E * Iz) / L, d = (2 * E * Iz) / L;
    set(1, 1, a); set(1, 5, b); set(1, 7, -a); set(1, 11, b);
    set(5, 5, c); set(5, 7, -b); set(5, 11, d);
    set(7, 7, a); set(7, 11, -b); set(11, 11, c);
  }
  // bending in x–z plane (w, θy) — Iy
  {
    const a = (12 * E * Iy) / L ** 3, b = (6 * E * Iy) / L ** 2, c = (4 * E * Iy) / L, d = (2 * E * Iy) / L;
    set(2, 2, a); set(2, 4, -b); set(2, 8, -a); set(2, 10, -b);
    set(4, 4, c); set(4, 8, b); set(4, 10, d);
    set(8, 8, a); set(8, 10, b); set(10, 10, c);
  }
  return k;
}

/** Loads on one member, in local axes. */
interface MemberLoads {
  udl: Vec3[];
  pts: { P: Vec3; a: number }[];
  lin: { a: number; b: number; wa: Vec3; wb: Vec3 }[];
}

/** 3-point Gauss–Legendre on [0, 1]: exact for the degree-4 integrands of linear loads × point-load fixed-end forces. */
const GAUSS3: [number, number][] = [
  [0.5 - Math.sqrt(0.15), 5 / 18],
  [0.5, 8 / 18],
  [0.5 + Math.sqrt(0.15), 5 / 18],
];

/** A linear load as weighted point loads at the Gauss points (for fixed-end forces only). */
function linearAsPoints(l: MemberLoads["lin"][number]): { P: Vec3; a: number }[] {
  const len = l.b - l.a;
  return GAUSS3.map(([t, wgt]) => ({
    a: l.a + t * len,
    P: [0, 1, 2].map((k) => (l.wa[k] + (l.wb[k] - l.wa[k]) * t) * wgt * len) as Vec3,
  }));
}

/**
 * Resultant of the part of a linear load lying in [a, min(b, x)]: total force and its moment arm sum about x.
 * Returns per component k: F[k] = ∫w_k, Mx[k] = ∫w_k·(x − ξ) dξ.
 */
function linearLeftOf(l: MemberLoads["lin"][number], x: number): { F: Vec3; Mx: Vec3 } {
  const e = Math.min(l.b, x);
  if (e <= l.a) return { F: [0, 0, 0], Mx: [0, 0, 0] };
  const len = l.b - l.a, s = e - l.a, xa = x - l.a;
  const F = [0, 0, 0] as Vec3, Mx = [0, 0, 0] as Vec3;
  for (let k = 0; k < 3; k++) {
    const w0 = l.wa[k], kk = (l.wb[k] - l.wa[k]) / len;
    F[k] = w0 * s + (kk * s * s) / 2;
    Mx[k] = w0 * (xa * s - (s * s) / 2) + kk * ((xa * s * s) / 2 - (s * s * s) / 3);
  }
  return { F, Mx };
}

/** Equivalent nodal loads (local) for member loads. */
function memberEquivalentLoads(L: number, ml: MemberLoads): Float64Array {
  const udl = ml.udl;
  const points = [...ml.pts, ...ml.lin.flatMap(linearAsPoints)];
  const f = new Float64Array(12);
  for (const [wx, wy, wz] of udl) {
    f[0] += (wx * L) / 2; f[6] += (wx * L) / 2;
    f[1] += (wy * L) / 2; f[5] += (wy * L * L) / 12; f[7] += (wy * L) / 2; f[11] -= (wy * L * L) / 12;
    f[2] += (wz * L) / 2; f[4] -= (wz * L * L) / 12; f[8] += (wz * L) / 2; f[10] += (wz * L * L) / 12;
  }
  for (const { P, a } of points) {
    const b = L - a;
    const [Px, Py, Pz] = P;
    f[0] += (Px * b) / L; f[6] += (Px * a) / L;
    const Vi = (b * b * (3 * a + b)) / L ** 3, Vj = (a * a * (a + 3 * b)) / L ** 3;
    const Mi = (a * b * b) / (L * L), Mj = (a * a * b) / (L * L);
    f[1] += Py * Vi; f[5] += Py * Mi; f[7] += Py * Vj; f[11] -= Py * Mj;
    f[2] += Pz * Vi; f[4] -= Pz * Mi; f[8] += Pz * Vj; f[10] += Pz * Mj;
  }
  return f;
}

/** Static condensation of released DOFs: returns condensed k and f (released rows/cols zero). */
function condense(k: Float64Array, f: Float64Array, released: number[]): void {
  // eliminate one DOF at a time (Gaussian elimination on that pivot)
  for (const r of released) {
    const krr = k[r * 12 + r];
    if (Math.abs(krr) < 1e-30) continue; // already zero (e.g. both ends released)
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

interface ElementData {
  member: Member;
  geo: MemberGeometry;
  kLocal: Float64Array; // condensed
  released: number[];
  eqMaps: DofMap[]; // 12 entries
}

export interface AnalysisOptions {
  /** internal-force stations per member (≥ 2), default 11 */
  nStations?: number;
}

export class FrameModel {
  nodes = new Map<string, Node>();
  members = new Map<string, Member>();
  supports = new Map<string, Support>();
  diaphragms: Diaphragm[] = [];

  addNode(id: string, x: number, y: number, z: number): Node {
    if (this.nodes.has(id)) throw new Error(`duplicate node ${id}`);
    const n = { id, x, y, z };
    this.nodes.set(id, n);
    return n;
  }
  addMember(m: Member): Member {
    if (this.members.has(m.id)) throw new Error(`duplicate member ${m.id}`);
    if (!this.nodes.has(m.i) || !this.nodes.has(m.j)) throw new Error(`member ${m.id}: unknown node`);
    this.members.set(m.id, m);
    return m;
  }
  addSupport(s: Support): void {
    if (!this.nodes.has(s.node)) throw new Error(`support: unknown node ${s.node}`);
    this.supports.set(s.node, s);
  }
  fix(node: string): void {
    this.addSupport({ node, ux: true, uy: true, uz: true, rx: true, ry: true, rz: true });
  }
  pin(node: string): void {
    this.addSupport({ node, ux: true, uy: true, uz: true });
  }
  addDiaphragm(d: Diaphragm): void {
    this.diaphragms.push(d);
  }

  build(options: AnalysisOptions = {}): LinearAnalysis {
    return new LinearAnalysis(this, options);
  }
}

export class LinearAnalysis {
  readonly nEq: number;
  readonly K: SkylineMatrix;
  /** node id → 6 DOF maps */
  readonly dofMaps = new Map<string, DofMap[]>();
  /** what each equation represents */
  readonly eqInfo: { node: string; dof: number }[] = [];
  /** virtual diaphragm masters created by build() */
  readonly virtualNodes = new Map<string, Node>();
  /** diaphragm id → master node id */
  readonly diaphragmMaster = new Map<string, string>();
  readonly nStations: number;
  private elements = new Map<string, ElementData>();
  private cache = new Map<string, CaseResult>();

  constructor(readonly model: FrameModel, options: AnalysisOptions) {
    this.nStations = Math.max(2, options.nStations ?? 11);
    const nodes = new Map(model.nodes);

    // ---- diaphragm masters
    const slaveOf = new Map<string, { master: string }>();
    for (const d of model.diaphragms) {
      let master = d.master;
      if (!master) {
        const pts = d.nodes.map((id) => nodes.get(id)!);
        const c = pts.reduce((s, p) => [s[0] + p.x, s[1] + p.y, s[2] + p.z], [0, 0, 0]);
        master = `${d.id}#M`;
        const n: Node = { id: master, x: c[0] / pts.length, y: c[1] / pts.length, z: c[2] / pts.length };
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

    // ---- node ordering (RCM) on connectivity graph
    const ids = [...nodes.keys()];
    const index = new Map(ids.map((id, k) => [id, k]));
    const adj = ids.map(() => new Set<number>());
    const link = (a: string, b: string) => {
      const ia = index.get(a)!, ib = index.get(b)!;
      if (ia !== ib) { adj[ia].add(ib); adj[ib].add(ia); }
    };
    for (const m of model.members.values()) {
      link(m.i, m.j);
      const mi = slaveOf.get(m.i)?.master, mj = slaveOf.get(m.j)?.master;
      if (mi) { link(mi, m.j); link(mi, m.i); }
      if (mj) { link(mj, m.i); link(mj, m.j); }
      if (mi && mj) link(mi, mj);
    }
    for (const [s, { master }] of slaveOf) link(s, master);
    const order = rcmOrder(adj).map((k) => ids[k]);

    // ---- equation numbering for independent DOFs
    const ownEq = new Map<string, number[]>(); // -1 restrained / dependent
    let nEq = 0;
    for (const id of order) {
      const sup = model.supports.get(id);
      const isVirtual = this.virtualNodes.has(id);
      const slave = slaveOf.has(id);
      const eqs: number[] = [];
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

    // ---- DOF maps
    for (const id of order) {
      const own = ownEq.get(id)!;
      const maps: DofMap[] = own.map((eq) => (eq >= 0 ? [{ eq, c: 1 }] : []));
      const sl = slaveOf.get(id);
      if (sl) {
        const n = nodes.get(id)!, m = nodes.get(sl.master)!;
        const me = ownEq.get(sl.master)!;
        const dx = n.x - m.x, dy = n.y - m.y;
        const t = (eq: number, c: number): Term[] => (eq >= 0 && c !== 0 ? [{ eq, c }] : []);
        maps[0] = [...t(me[0], 1), ...t(me[5], -dy)];
        maps[1] = [...t(me[1], 1), ...t(me[5], dx)];
        maps[5] = t(me[5], 1);
      }
      this.dofMaps.set(id, maps);
    }

    // ---- elements
    for (const m of model.members.values()) {
      const pi = nodes.get(m.i)!, pj = nodes.get(m.j)!;
      const geo = memberAxes(pi, pj, m.roll);
      const k = localStiffness(m, geo.L);
      const released: number[] = [];
      for (const [end, off] of [["i", 0], ["j", 6]] as const) {
        const r = m.releases?.[end];
        if (!r) continue;
        for (const [key, idx] of Object.entries(RELEASE_INDEX))
          if (r[key as keyof typeof RELEASE_INDEX]) released.push(off + idx);
      }
      condense(k, new Float64Array(12), released);
      const eqMaps = [...this.dofMaps.get(m.i)!, ...this.dofMaps.get(m.j)!];
      this.elements.set(m.id, { member: m, geo, kLocal: k, released, eqMaps });
    }

    // ---- skyline profile
    const first = new Int32Array(nEq).map((_, i) => i);
    const touch = (eqs: number[]) => {
      if (!eqs.length) return;
      const lo = Math.min(...eqs);
      for (const e of eqs) if (lo < first[e]) first[e] = lo;
    };
    for (const el of this.elements.values()) touch(el.eqMaps.flatMap((t) => t.map((x) => x.eq)));
    for (const [id, s] of model.supports)
      for (let d = 0; d < 6; d++)
        if (typeof s[DOF_NAMES[d]] === "number") touch(this.dofMaps.get(id)![d].map((x) => x.eq));

    // ---- assembly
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
          // upper triangle only; the (b,a) visit supplies the mirrored terms
          for (const ta of ma) for (const tb of mb) if (ta.eq <= tb.eq) K.add(ta.eq, tb.eq, ta.c * tb.c * v);
        }
      }
    }
    for (const [id, s] of model.supports)
      for (let d = 0; d < 6; d++) {
        const k = s[DOF_NAMES[d]];
        if (typeof k !== "number" || k === 0) continue;
        const map = this.dofMaps.get(id)![d];
        for (const ta of map) for (const tb of map) if (ta.eq <= tb.eq) K.add(ta.eq, tb.eq, ta.c * tb.c * k);
      }
    this.K = K;
    try {
      K.factor();
    } catch (e: unknown) {
      const err = e as { equation?: number; message: string };
      if (err.equation !== undefined) {
        const info = this.eqInfo[err.equation];
        throw new Error(`${err.message} (node ${info.node}, ${DOF_NAMES[info.dof]})`);
      }
      throw e;
    }
  }

  node(id: string): Node {
    const n = this.model.nodes.get(id) ?? this.virtualNodes.get(id);
    if (!n) throw new Error(`unknown node ${id}`);
    return n;
  }

  geometry(memberId: string): MemberGeometry {
    return this.elements.get(memberId)!.geo;
  }

  private globalStiffness(el: ElementData): Float64Array {
    // kg = Tᵀ k T, T = blockdiag(R,R,R,R)
    const { R } = el.geo;
    const k = el.kLocal;
    const tmp = new Float64Array(144);
    // tmp = k T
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
  private loadVector(lc: LoadCase, memberLoads: Map<string, MemberLoads>) {
    const F = new Float64Array(this.nEq);
    const addNodal = (node: string, f: ArrayLike<number>) => {
      const maps = this.dofMaps.get(node);
      if (!maps) throw new Error(`load case ${lc.name}: unknown node ${node}`);
      for (let d = 0; d < 6; d++) {
        const v = f[d] ?? 0;
        if (!v) continue;
        for (const t of maps[d]) F[t.eq] += t.c * v;
      }
    };
    for (const nl of lc.nodal ?? []) addNodal(nl.node, nl.F as number[]);

    const get = (id: string) => {
      if (!this.elements.has(id)) throw new Error(`load case ${lc.name}: unknown member ${id}`);
      let e = memberLoads.get(id);
      if (!e) memberLoads.set(id, (e = { udl: [], pts: [], lin: [] }));
      return e;
    };
    for (const u of lc.memberUDL ?? []) {
      const el = this.elements.get(u.member);
      const e = get(u.member);
      e.udl.push(u.coords === "local" ? u.w : toLocal(el!.geo.R, u.w));
    }
    for (const p of lc.memberPoint ?? []) {
      const el = this.elements.get(p.member)!;
      const e = get(p.member);
      if (p.a < 0 || p.a > el.geo.L) throw new Error(`point load outside member ${p.member}`);
      e.pts.push({ P: p.coords === "local" ? p.P : toLocal(el.geo.R, p.P), a: p.a });
    }
    for (const q of lc.memberLinear ?? []) {
      const el = this.elements.get(q.member);
      const e = get(q.member);
      const L = el!.geo.L;
      if (!(q.a >= -1e-9 && q.b <= L + 1e-9 && q.b > q.a)) throw new Error(`linear load outside member ${q.member} (a=${q.a}, b=${q.b}, L=${L})`);
      const loc = (w: Vec3) => (q.coords === "local" ? w : toLocal(el!.geo.R, w));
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
      const el = this.elements.get(id)!;
      const f = memberEquivalentLoads(el.geo.L, ml);
      if (el.released.length) condense(localStiffness(el.member, el.geo.L), f, el.released);
      // to global & assemble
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
  solve(lc: LoadCase): CaseResult {
    const cached = this.cache.get(lc.name);
    if (cached) return cached;
    const memberLoads = new Map<string, MemberLoads>();
    const F = this.loadVector(lc, memberLoads);
    const x = this.K.solve(F);
    const nodalApplied = new Map<string, number[]>();
    for (const nl of lc.nodal ?? []) {
      const cur = nodalApplied.get(nl.node) ?? [0, 0, 0, 0, 0, 0];
      for (let d = 0; d < 6; d++) cur[d] += (nl.F as number[])[d] ?? 0;
      nodalApplied.set(nl.node, cur);
    }
    const res = this.recover(lc.name, x, memberLoads, nodalApplied);
    this.cache.set(lc.name, res);
    return res;
  }

  /** Solve for an equation-space load vector (used by modal / RSA). */
  solveEquationLoads(name: string, F: Float64Array): CaseResult {
    const x = this.K.solve(F);
    // equation-space loads applied at nodes: convert back for reaction bookkeeping
    const nodalApplied = new Map<string, number[]>();
    for (let e = 0; e < this.nEq; e++) {
      if (!F[e]) continue;
      const { node, dof } = this.eqInfo[e];
      const cur = nodalApplied.get(node) ?? [0, 0, 0, 0, 0, 0];
      cur[dof] += F[e];
      nodalApplied.set(node, cur);
    }
    return this.recover(name, x, new Map(), nodalApplied);
  }

  /** Node displacements from an equation-space vector. */
  nodeDisplacements(x: ArrayLike<number>): Map<string, Vec6> {
    const disp = new Map<string, Vec6>();
    for (const [id, maps] of this.dofMaps) {
      const u = maps.map((m) => m.reduce((s, t) => s + t.c * x[t.eq], 0)) as Vec6;
      disp.set(id, u);
    }
    return disp;
  }

  private recover(
    name: string,
    x: Float64Array,
    memberLoads: Map<string, MemberLoads>,
    nodalApplied: Map<string, number[]>,
  ): CaseResult {
    const disp = this.nodeDisplacements(x);
    const endForces = new Map<string, { i: Vec6; j: Vec6 }>();
    const stations = new Map<string, Stations>();
    const nodeSum = new Map<string, number[]>();
    for (const el of this.elements.values()) {
      const m = el.member;
      const { R, L } = el.geo;
      const ui = disp.get(m.i)!, uj = disp.get(m.j)!;
      const ug = [...ui, ...uj];
      const ul = new Float64Array(12);
      for (let B = 0; B < 4; B++) {
        const v = toLocal(R, [ug[B * 3], ug[B * 3 + 1], ug[B * 3 + 2]]);
        ul[B * 3] = v[0]; ul[B * 3 + 1] = v[1]; ul[B * 3 + 2] = v[2];
      }
      const ml = memberLoads.get(m.id);
      let feq: Float64Array = new Float64Array(12);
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
      endForces.set(m.id, { i: Array.from(f.slice(0, 6)) as Vec6, j: Array.from(f.slice(6)) as Vec6 });
      stations.set(m.id, this.stationForces(L, f, ml));
      for (const [node, off] of [[m.i, 0], [m.j, 6]] as const) {
        const F = toGlobal(R, f, off), M = toGlobal(R, f, off + 3);
        const cur = nodeSum.get(node) ?? [0, 0, 0, 0, 0, 0];
        for (let d = 0; d < 3; d++) { cur[d] += F[d]; cur[d + 3] += M[d]; }
        nodeSum.set(node, cur);
      }
    }
    const reactions = new Map<string, Vec6>();
    for (const [id, s] of this.model.supports) {
      const sum = nodeSum.get(id) ?? [0, 0, 0, 0, 0, 0];
      const app = nodalApplied.get(id) ?? [0, 0, 0, 0, 0, 0];
      const r = sum.map((v, d) => {
        const flag = s[DOF_NAMES[d]];
        return flag === true || typeof flag === "number" ? v - app[d] : 0;
      }) as Vec6;
      reactions.set(id, r);
    }
    return { name, disp, reactions, endForces, stations };
  }

  private stationForces(
    L: number,
    f: Float64Array,
    ml?: MemberLoads,
  ): Stations {
    const n = this.nStations;
    const out: Stations = { x: [], N: [], Vy: [], Vz: [], T: [], My: [], Mz: [] };
    const w: Vec3 = [0, 0, 0];
    for (const u of ml?.udl ?? []) { w[0] += u[0]; w[1] += u[1]; w[2] += u[2]; }
    const pts = ml?.pts ?? [];
    const lin = ml?.lin ?? [];
    for (let s = 0; s < n; s++) {
      const x = (L * s) / (n - 1);
      let N = -f[0] - w[0] * x;
      let Vy = -f[1] - w[1] * x;
      let Vz = -f[2] - w[2] * x;
      const T = -f[3];
      let My = -f[4] - x * f[2] - (w[2] * x * x) / 2;
      let Mz = -f[5] + x * f[1] + (w[1] * x * x) / 2;
      for (const { P, a } of pts) {
        // a load exactly at a station is counted on the right-hand side
        if (a < x - 1e-12 || (a <= x + 1e-12 && s === n - 1)) {
          N -= P[0]; Vy -= P[1]; Vz -= P[2];
          My -= P[2] * (x - a);
          Mz += P[1] * (x - a);
        }
      }
      for (const l of lin) {
        const r = linearLeftOf(l, x);
        N -= r.F[0]; Vy -= r.F[1]; Vz -= r.F[2];
        My -= r.Mx[2];
        Mz += r.Mx[1];
      }
      out.x.push(x); out.N.push(N); out.Vy.push(Vy); out.Vz.push(Vz);
      out.T.push(T); out.My.push(My); out.Mz.push(Mz);
    }
    return out;
  }
}

/* ------------------------------------------------------------------ */
/* Result algebra                                                      */
/* ------------------------------------------------------------------ */

const STATION_KEYS = ["N", "Vy", "Vz", "T", "My", "Mz"] as const;

/** Linear combination Σ factor·result. */
export function combineResults(name: string, terms: { result: CaseResult; factor: number }[]): CaseResult {
  if (!terms.length) throw new Error(`combination ${name} has no terms`);
  const base = terms[0].result;
  const disp = new Map<string, Vec6>();
  const reactions = new Map<string, Vec6>();
  const endForces = new Map<string, { i: Vec6; j: Vec6 }>();
  const stations = new Map<string, Stations>();
  const add6 = (target: number[], src: ArrayLike<number>, f: number) => {
    for (let d = 0; d < 6; d++) target[d] += f * src[d];
  };
  for (const id of base.disp.keys()) {
    const u = [0, 0, 0, 0, 0, 0];
    for (const t of terms) add6(u, t.result.disp.get(id)!, t.factor);
    disp.set(id, u as Vec6);
  }
  for (const id of base.reactions.keys()) {
    const u = [0, 0, 0, 0, 0, 0];
    for (const t of terms) add6(u, t.result.reactions.get(id)!, t.factor);
    reactions.set(id, u as Vec6);
  }
  for (const id of base.endForces.keys()) {
    const i = [0, 0, 0, 0, 0, 0], j = [0, 0, 0, 0, 0, 0];
    for (const t of terms) {
      const ef = t.result.endForces.get(id)!;
      add6(i, ef.i, t.factor);
      add6(j, ef.j, t.factor);
    }
    endForces.set(id, { i: i as Vec6, j: j as Vec6 });
  }
  for (const id of base.stations.keys()) {
    const s0 = base.stations.get(id)!;
    const s: Stations = { x: [...s0.x], N: [], Vy: [], Vz: [], T: [], My: [], Mz: [] };
    for (const k of STATION_KEYS) {
      s[k] = s0.x.map((_, p) => terms.reduce((acc, t) => acc + t.factor * t.result.stations.get(id)![k][p], 0));
    }
    stations.set(id, s);
  }
  return { name, disp, reactions, endForces, stations };
}

export interface MemberEnvelope {
  x: number[];
  max: Record<(typeof STATION_KEYS)[number], number[]>;
  min: Record<(typeof STATION_KEYS)[number], number[]>;
  /** governing combination name per station for max / min */
  maxBy: Record<(typeof STATION_KEYS)[number], string[]>;
  minBy: Record<(typeof STATION_KEYS)[number], string[]>;
}

/** Max/min envelope of member internal forces over a set of results. */
export function envelope(results: CaseResult[]): Map<string, MemberEnvelope> {
  const out = new Map<string, MemberEnvelope>();
  if (!results.length) return out;
  for (const id of results[0].stations.keys()) {
    const x = results[0].stations.get(id)!.x;
    const mk = (v: number) => Object.fromEntries(STATION_KEYS.map((k) => [k, x.map(() => v)])) as MemberEnvelope["max"];
    const mkS = () => Object.fromEntries(STATION_KEYS.map((k) => [k, x.map(() => "")])) as MemberEnvelope["maxBy"];
    const env: MemberEnvelope = { x, max: mk(-Infinity), min: mk(Infinity), maxBy: mkS(), minBy: mkS() };
    for (const r of results) {
      const s = r.stations.get(id)!;
      for (const k of STATION_KEYS)
        for (let p = 0; p < x.length; p++) {
          const v = s[k][p];
          if (v > env.max[k][p]) { env.max[k][p] = v; env.maxBy[k][p] = r.name; }
          if (v < env.min[k][p]) { env.min[k][p] = v; env.minBy[k][p] = r.name; }
        }
    }
    out.set(id, env);
  }
  return out;
}
