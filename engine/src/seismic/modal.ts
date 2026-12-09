/**
 * Seismic mass and modal analysis.
 *
 * The generalised eigenproblem K φ = ω² M φ is solved exactly on the
 * equations that carry mass: the flexibility F = K⁻¹ restricted to those
 * equations is formed from the factorised stiffness, and the symmetric
 * problem Bᵀ F B z = λ z (M = B Bᵀ, λ = 1/ω²) is solved by Jacobi.
 * With rigid diaphragms this is 3 equations per floor, so it is fast.
 */
import type { LinearAnalysis } from "../analysis/frame3d.js";
import { jacobiEigen, zeros } from "../linalg.js";
import type { LoadCase, Vec3, Vec6 } from "../types.js";
import { G_ACC } from "./spectrum.js";

/** node id → [mx, my, mz, Ixx, Iyy, Izz] in t and t·m² */
export type NodalMasses = Map<string, Vec6>;

export interface MassSource {
  loadCase: LoadCase;
  /** e.g. 1.0 for G, ψ_E for Q (EC8) or 0.25 for storage live (ASCE 7) */
  factor: number;
}

/**
 * Lumped seismic masses from gravity load cases: every downward load becomes
 * mass (F/g) at the member ends / nodes. Horizontal masses only unless
 * includeVertical.
 */
export function massesFromLoads(
  an: LinearAnalysis,
  sources: MassSource[],
  opts: { includeVertical?: boolean; g?: number } = {},
): NodalMasses {
  const g = opts.g ?? G_ACC;
  const weight = new Map<string, number>();
  const addW = (node: string, w: number) => weight.set(node, (weight.get(node) ?? 0) + w);
  const model = an.model;
  for (const { loadCase: lc, factor } of sources) {
    if (!factor) continue;
    for (const nl of lc.nodal ?? []) addW(nl.node, -((nl.F as number[])[2] ?? 0) * factor);
    for (const u of lc.memberUDL ?? []) {
      const m = model.members.get(u.member)!;
      const { L, R } = an.geometry(u.member);
      const wz = u.coords === "local" ? R[0][2] * u.w[0] + R[1][2] * u.w[1] + R[2][2] * u.w[2] : u.w[2];
      addW(m.i, (-wz * L * factor) / 2);
      addW(m.j, (-wz * L * factor) / 2);
    }
    for (const p of lc.memberPoint ?? []) {
      const m = model.members.get(p.member)!;
      const { L, R } = an.geometry(p.member);
      const pz = p.coords === "local" ? R[0][2] * p.P[0] + R[1][2] * p.P[1] + R[2][2] * p.P[2] : p.P[2];
      addW(m.i, -pz * factor * (1 - p.a / L));
      addW(m.j, -pz * factor * (p.a / L));
    }
    for (const q of lc.memberLinear ?? []) {
      const m = model.members.get(q.member)!;
      const { L, R } = an.geometry(q.member);
      const gz = (w: Vec3) => (q.coords === "local" ? R[0][2] * w[0] + R[1][2] * w[1] + R[2][2] * w[2] : w[2]);
      const za = -gz(q.wa), zb = -gz(q.wb), len = q.b - q.a;
      const W = ((za + zb) / 2) * len;
      if (!W) continue;
      // resultant position from node i
      const xr = q.a + (Math.abs(za + zb) > 1e-12 ? (len * (za + 2 * zb)) / (3 * (za + zb)) : len / 2);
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
  const out: NodalMasses = new Map();
  for (const [node, w] of weight) {
    if (w <= 0) continue;
    const m = w / g;
    out.set(node, [m, m, opts.includeVertical ? m : 0, 0, 0, 0]);
  }
  return out;
}

export interface ModalResult {
  /** sorted from longest period */
  periods: number[];
  omegas: number[];
  /** mass-normalised mode shapes in equation space (length nEq) */
  shapes: Float64Array[];
  /** participation factors Γ per direction */
  gamma: { X: number[]; Y: number[]; Z: number[] };
  /** effective modal mass ratios per direction */
  massRatio: { X: number[]; Y: number[]; Z: number[] };
  totalMass: { X: number; Y: number; Z: number };
  /** equation indices that carry mass, and the dense mass matrix on them */
  massEqs: number[];
  M: Float64Array[];
}

export function modalAnalysis(an: LinearAnalysis, masses: NodalMasses, nModes?: number): ModalResult {
  // ---- mass matrix on mass-carrying equations
  const entries: { a: number; b: number; v: number }[] = [];
  const eqSet = new Set<number>();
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
  for (const { a, b, v } of entries) M[pos.get(a)!][pos.get(b)!] += v;

  // ---- M = B Bᵀ (drop null directions of M)
  const em = jacobiEigen(M);
  const mMax = em.values[0];
  const keep: number[] = [];
  em.values.forEach((v, i) => v > 1e-10 * mMax && keep.push(i));
  const r = keep.length;
  const B = zeros(nm, r);
  keep.forEach((k, c) => {
    const s = Math.sqrt(em.values[k]);
    for (let i = 0; i < nm; i++) B[i][c] = em.vectors[i][k] * s;
  });

  // ---- Y = K⁻¹ (E B) : full equation-space columns
  const Y: Float64Array[] = [];
  for (let c = 0; c < r; c++) {
    const f = new Float64Array(an.nEq);
    for (let i = 0; i < nm; i++) f[massEqs[i]] = B[i][c];
    Y.push(an.K.solve(f));
  }
  // S = Bᵀ F B = Bᵀ (Y restricted to mass eqs)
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

  // ---- influence vectors (rigid translation) on mass eqs
  const iota = (d: number) => massEqs.map((e) => (an.eqInfo[e].dof === d ? 1 : 0));
  const iX = iota(0), iY = iota(1), iZ = iota(2);
  const quad = (u: number[], v: ArrayLike<number>) => {
    let s = 0;
    for (let i = 0; i < nm; i++) for (let j = 0; j < nm; j++) s += u[i] * M[i][j] * v[j];
    return s;
  };
  const totalMass = { X: quad(iX, iX), Y: quad(iY, iY), Z: quad(iZ, iZ) };

  const res: ModalResult = {
    periods: [], omegas: [], shapes: [],
    gamma: { X: [], Y: [], Z: [] }, massRatio: { X: [], Y: [], Z: [] },
    totalMass, massEqs, M,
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
    // sign convention: largest participation positive
    const dom = [LX, LY, LZ].reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));
    const sgn = dom < 0 ? -1 : 1;
    if (sgn < 0) for (let e = 0; e < an.nEq; e++) phi[e] = -phi[e];
    res.shapes.push(phi);
    res.omegas.push(1 / Math.sqrt(lam));
    res.periods.push(2 * Math.PI * Math.sqrt(lam));
    res.gamma.X.push(sgn * LX); res.gamma.Y.push(sgn * LY); res.gamma.Z.push(sgn * LZ);
    res.massRatio.X.push(totalMass.X ? (LX * LX) / totalMass.X : 0);
    res.massRatio.Y.push(totalMass.Y ? (LY * LY) / totalMass.Y : 0);
    res.massRatio.Z.push(totalMass.Z ? (LZ * LZ) / totalMass.Z : 0);
  }
  return res;
}

/** Modal summary table rows (period, frequency, mass ratios, cumulative). */
export function modalTable(m: ModalResult) {
  let cx = 0, cy = 0, cz = 0;
  return m.periods.map((T, k) => {
    cx += m.massRatio.X[k]; cy += m.massRatio.Y[k]; cz += m.massRatio.Z[k];
    return { mode: k + 1, T, f: 1 / T, UX: m.massRatio.X[k], UY: m.massRatio.Y[k], UZ: m.massRatio.Z[k], sumUX: cx, sumUY: cy, sumUZ: cz };
  });
}

/** Mode shape as node displacements. */
export function modeShape(an: LinearAnalysis, m: ModalResult, k: number): Map<string, Vec6> {
  return an.nodeDisplacements(m.shapes[k]);
}

export type Direction = "X" | "Y" | "Z";
export const DIR_INDEX: Record<Direction, number> = { X: 0, Y: 1, Z: 2 };
export type { Vec3 };
