/**
 * Response spectrum analysis with CQC modal combination, equivalent lateral
 * force methods (EC8 lateral force method, ASCE 7-16 ELF) and storey drift.
 */
import type { CaseResult, LinearAnalysis, Stations } from "../analysis/frame3d.js";
import type { LoadCase, NodalLoad, Vec6 } from "../types.js";
import type { Direction, ModalResult, NodalMasses } from "./modal.js";
import { DIR_INDEX } from "./modal.js";
import type { Spectrum } from "./spectrum.js";
import { G_ACC } from "./spectrum.js";

/* ------------------------------------------------------------------ */
/* Modal combination                                                   */
/* ------------------------------------------------------------------ */

/** CQC correlation coefficient for equal modal damping ζ. */
export function cqcRho(wi: number, wj: number, zeta = 0.05): number {
  const r = wj / wi;
  const num = 8 * zeta * zeta * (1 + r) * Math.pow(r, 1.5);
  const den = (1 - r * r) ** 2 + 4 * zeta * zeta * r * (1 + r) ** 2;
  return num / den;
}

/** Apply a combination rule scalar-by-scalar over a set of results. */
export function mapResults(name: string, results: CaseResult[], rule: (v: number[]) => number): CaseResult {
  const base = results[0];
  const v6 = (get: (r: CaseResult) => ArrayLike<number>) => {
    const out = [0, 0, 0, 0, 0, 0];
    const vals = results.map(get);
    for (let d = 0; d < 6; d++) out[d] = rule(vals.map((v) => v[d]));
    return out as Vec6;
  };
  const disp = new Map<string, Vec6>();
  for (const id of base.disp.keys()) disp.set(id, v6((r) => r.disp.get(id)!));
  const reactions = new Map<string, Vec6>();
  for (const id of base.reactions.keys()) reactions.set(id, v6((r) => r.reactions.get(id)!));
  const endForces = new Map<string, { i: Vec6; j: Vec6 }>();
  for (const id of base.endForces.keys())
    endForces.set(id, { i: v6((r) => r.endForces.get(id)!.i), j: v6((r) => r.endForces.get(id)!.j) });
  const stations = new Map<string, Stations>();
  for (const [id, s0] of base.stations) {
    const s: Stations = { x: [...s0.x], N: [], Vy: [], Vz: [], T: [], My: [], Mz: [] };
    for (const k of ["N", "Vy", "Vz", "T", "My", "Mz"] as const)
      s[k] = s0.x.map((_, p) => rule(results.map((r) => r.stations.get(id)![k][p])));
    stations.set(id, s);
  }
  return { name, disp, reactions, endForces, stations };
}

export function cqcRule(omegas: number[], zeta = 0.05): (v: number[]) => number {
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

/* ------------------------------------------------------------------ */
/* Response spectrum analysis                                          */
/* ------------------------------------------------------------------ */

export interface RSAOptions {
  name: string;
  direction: Direction;
  /** design spectrum in m/s² (already divided by q, or by R/Ie for ASCE) */
  spectrum: Spectrum;
  /** modal damping for CQC, default 0.05 */
  damping?: number;
  /** number of modes to include (default: all computed) */
  modes?: number;
  /** extra factor, e.g. ASCE base-shear scaling */
  scale?: number;
}

export interface RSAResult extends CaseResult {
  direction: Direction;
  /** signed modal responses (before combination) */
  modal: CaseResult[];
  omegas: number[];
  damping: number;
  /** CQC base shear in the excitation direction, kN */
  baseShear: number;
  /** cumulative effective mass ratio of included modes */
  massRatio: number;
}

export function responseSpectrum(an: LinearAnalysis, modal: ModalResult, opts: RSAOptions): RSAResult {
  const n = Math.min(opts.modes ?? modal.periods.length, modal.periods.length);
  const d = opts.direction;
  const zeta = opts.damping ?? 0.05;
  const scale = opts.scale ?? 1;
  const { massEqs, M } = modal;
  const modalResults: CaseResult[] = [];
  const shears: number[] = [];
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
    massRatio: modal.massRatio[d].slice(0, n).reduce((a, b) => a + b, 0),
  };
}

/** ASCE 7-16 §12.9.1.4: scale RSA forces up to 100 % of the ELF base shear. */
export function asce7RsaScaleFactor(Velf: number, Vrsa: number): number {
  return Vrsa < Velf ? Velf / Vrsa : 1;
}

/* ------------------------------------------------------------------ */
/* Equivalent lateral force                                            */
/* ------------------------------------------------------------------ */

interface Level {
  z: number;
  /** height above base */
  h: number;
  mass: number;
  nodes: { id: string; m: number; x: number; y: number }[];
}

function levels(an: LinearAnalysis, masses: NodalMasses, dir: Direction): { base: number; levels: Level[] } {
  const supported = [...an.model.supports.keys()].map((id) => an.node(id).z);
  const base = supported.length ? Math.min(...supported) : 0;
  const map = new Map<number, Level>();
  for (const [id, m6] of masses) {
    const m = m6[DIR_INDEX[dir]];
    if (!m) continue;
    const n = an.node(id);
    const key = Math.round(n.z * 1000);
    let L = map.get(key);
    if (!L) map.set(key, (L = { z: n.z, h: n.z - base, mass: 0, nodes: [] }));
    L.mass += m;
    L.nodes.push({ id, m, x: n.x, y: n.y });
  }
  return { base, levels: [...map.values()].filter((l) => l.h > 1e-6).sort((a, b) => a.z - b.z) };
}

function masterOf(an: LinearAnalysis, node: string): string | undefined {
  for (const d of an.model.diaphragms)
    if (d.nodes.includes(node)) return an.diaphragmMaster.get(d.id);
  return undefined;
}

function buildLateralCases(
  an: LinearAnalysis,
  name: string,
  dir: Direction,
  lv: Level[],
  forces: number[],
  ecc: number,
): { main: LoadCase; torsion?: LoadCase } {
  const di = DIR_INDEX[dir];
  const nodal: NodalLoad[] = [];
  const tors: NodalLoad[] = [];
  let missingDiaphragm = false;
  lv.forEach((L, k) => {
    const Fk = forces[k];
    for (const n of L.nodes) {
      const F: number[] = [0, 0, 0, 0, 0, 0];
      F[di] = (Fk * n.m) / L.mass;
      nodal.push({ node: n.id, F });
    }
    if (ecc > 0) {
      const xs = L.nodes.map((n) => n.x), ys = L.nodes.map((n) => n.y);
      const Lperp = dir === "X" ? Math.max(...ys) - Math.min(...ys) : Math.max(...xs) - Math.min(...xs);
      const share = new Map<string, number>();
      for (const n of L.nodes) {
        const m = masterOf(an, n.id);
        if (!m) { missingDiaphragm = true; continue; }
        share.set(m, (share.get(m) ?? 0) + n.m / L.mass);
      }
      for (const [m, s] of share) tors.push({ node: m, F: [0, 0, 0, 0, 0, Fk * s * ecc * Lperp] });
    }
  });
  const main: LoadCase = { name, category: "E", direction: dir as "X" | "Y", seismicRole: "main", nodal };
  if (ecc > 0 && missingDiaphragm)
    throw new Error("accidental torsion needs rigid diaphragms at the mass levels (set accidentalEccentricity: 0 to skip)");
  const torsion: LoadCase | undefined =
    ecc > 0 ? { name: `${name}_T`, category: "E", direction: dir as "X" | "Y", seismicRole: "torsion", nodal: tors } : undefined;
  return { main, torsion };
}

export interface EC8LateralForceInput {
  name: string;
  direction: Direction;
  /** EC8 design spectrum (already includes q) */
  spectrum: Spectrum;
  /** fundamental period; if omitted, from modal result or C_t·H^0.75 */
  T1?: number;
  modal?: ModalResult;
  /** C_t: 0.085 steel MRF, 0.075 concrete MRF / steel EBF, 0.050 others */
  Ct?: number;
  /** accidental eccentricity ratio (0.05) — 0 to skip torsion case */
  accidentalEccentricity?: number;
}

export interface LateralForceResult {
  T: number;
  /** spectral ordinate or seismic coefficient used */
  coefficient: number;
  baseShear: number;
  totalMass: number;
  storeys: { z: number; h: number; mass: number; F: number }[];
  loadCase: LoadCase;
  torsionCase?: LoadCase;
  notes: string[];
}

function fundamentalFromModal(modal: ModalResult, d: Direction): number {
  const ratios = modal.massRatio[d];
  let best = 0;
  ratios.forEach((r, k) => r > ratios[best] && (best = k));
  return modal.periods[best];
}

/** EN 1998-1 §4.3.3.2 lateral force method. */
export function ec8LateralForce(an: LinearAnalysis, masses: NodalMasses, inp: EC8LateralForceInput): LateralForceResult {
  const { levels: lv } = levels(an, masses, inp.direction);
  const H = Math.max(...lv.map((l) => l.h));
  const notes: string[] = [];
  const T1 = inp.T1 ?? (inp.modal ? fundamentalFromModal(inp.modal, inp.direction) : (inp.Ct ?? 0.05) * Math.pow(H, 0.75));
  const TC = inp.spectrum.params.TC ?? Infinity;
  if (T1 > Math.min(4 * TC, 2.0)) notes.push(`T1 = ${T1.toFixed(3)} s exceeds min(4·TC, 2 s): lateral force method not applicable, use RSA`);
  const lambda = T1 <= 2 * TC && lv.length > 2 ? 0.85 : 1.0;
  const m = lv.reduce((s, l) => s + l.mass, 0);
  const Sd = inp.spectrum.Sa(T1);
  const Fb = Sd * m * lambda;
  const sumZm = lv.reduce((s, l) => s + l.h * l.mass, 0);
  const forces = lv.map((l) => (Fb * l.h * l.mass) / sumZm);
  const { main, torsion } = buildLateralCases(an, inp.name, inp.direction, lv, forces, inp.accidentalEccentricity ?? 0.05);
  return {
    T: T1, coefficient: Sd, baseShear: Fb, totalMass: m,
    storeys: lv.map((l, k) => ({ z: l.z, h: l.h, mass: l.mass, F: forces[k] })),
    loadCase: main, torsionCase: torsion, notes: [`λ = ${lambda}`, ...notes],
  };
}

export interface ASCE7ELFInput {
  name: string;
  direction: Direction;
  SDS: number;
  SD1: number;
  /** mapped S1, g (for the S1 ≥ 0.6 minimum) */
  S1: number;
  TL: number;
  R: number;
  Ie: number;
  /** approximate period parameters (SI): concrete MRF 0.0466/0.9, steel MRF 0.0724/0.8, EBF 0.0731/0.75, other 0.0488/0.75 */
  Ct?: number;
  x?: number;
  modal?: ModalResult;
  /** override period */
  T?: number;
  accidentalEccentricity?: number;
}

function cuFactor(SD1: number): number {
  const pts: [number, number][] = [[0.1, 1.7], [0.15, 1.6], [0.2, 1.5], [0.3, 1.4], [0.4, 1.4]];
  if (SD1 <= 0.1) return 1.7;
  if (SD1 >= 0.4) return 1.4;
  for (let i = 1; i < pts.length; i++)
    if (SD1 <= pts[i][0]) {
      const [a, ca] = pts[i - 1], [b, cb] = pts[i];
      return ca + ((cb - ca) * (SD1 - a)) / (b - a);
    }
  return 1.4;
}

/** ASCE 7-16 §12.8 equivalent lateral force procedure. */
export function asce7ELF(an: LinearAnalysis, masses: NodalMasses, inp: ASCE7ELFInput): LateralForceResult {
  const { levels: lv } = levels(an, masses, inp.direction);
  const hn = Math.max(...lv.map((l) => l.h));
  const notes: string[] = [];
  const Ta = (inp.Ct ?? 0.0488) * Math.pow(hn, inp.x ?? 0.75);
  const Cu = cuFactor(inp.SD1);
  let T: number;
  if (inp.T !== undefined) T = inp.T;
  else if (inp.modal) {
    const Tm = fundamentalFromModal(inp.modal, inp.direction);
    T = Math.min(Tm, Cu * Ta);
    notes.push(`T_modal = ${Tm.toFixed(3)} s, Cu·Ta = ${(Cu * Ta).toFixed(3)} s`);
  } else T = Ta;
  const RI = inp.R / inp.Ie;
  let Cs = inp.SDS / RI;
  const CsMax = T <= inp.TL ? inp.SD1 / (T * RI) : (inp.SD1 * inp.TL) / (T * T * RI);
  let CsMin = Math.max(0.044 * inp.SDS * inp.Ie, 0.01);
  if (inp.S1 >= 0.6) CsMin = Math.max(CsMin, (0.5 * inp.S1) / RI);
  Cs = Math.max(Math.min(Cs, CsMax), CsMin);
  const W = lv.reduce((s, l) => s + l.mass, 0) * G_ACC;
  const V = Cs * W;
  const k = T <= 0.5 ? 1 : T >= 2.5 ? 2 : 1 + (T - 0.5) / 2;
  const sum = lv.reduce((s, l) => s + l.mass * Math.pow(l.h, k), 0);
  const forces = lv.map((l) => (V * l.mass * Math.pow(l.h, k)) / sum);
  const { main, torsion } = buildLateralCases(an, inp.name, inp.direction, lv, forces, inp.accidentalEccentricity ?? 0.05);
  return {
    T, coefficient: Cs, baseShear: V, totalMass: W / G_ACC,
    storeys: lv.map((l, i) => ({ z: l.z, h: l.h, mass: l.mass, F: forces[i] })),
    loadCase: main, torsionCase: torsion,
    notes: [`Ta = ${Ta.toFixed(3)} s, k = ${k.toFixed(2)}, Cs = ${Cs.toFixed(4)}`, ...notes],
  };
}

/* ------------------------------------------------------------------ */
/* Storey drift                                                        */
/* ------------------------------------------------------------------ */

export interface DriftOptions {
  /**
   * Factor from elastic analysis displacements to design drift:
   *  EC8: q_d·ν  (ν = 0.5 importance I–II, 0.4 III–IV; q_d = q usually)
   *  ASCE 7: C_d / I_e
   */
  amplification: number;
  /** allowable drift / storey height, e.g. EC8 0.005 / 0.0075 / 0.010, ASCE 0.020 (Risk Cat. I–II) */
  limit: number;
}

export interface StoreyDrift {
  zBottom: number;
  zTop: number;
  height: number;
  driftX: number;
  driftY: number;
  ratioX: number;
  ratioY: number;
  governingMemberX: string;
  governingMemberY: string;
  limit: number;
  ok: boolean;
}

function columns(an: LinearAnalysis) {
  const out: { id: string; bot: string; top: string; zb: number; zt: number }[] = [];
  for (const m of an.model.members.values()) {
    const a = an.node(m.i), b = an.node(m.j);
    const dz = b.z - a.z;
    const horiz = Math.hypot(b.x - a.x, b.y - a.y);
    const vertical = m.kind === "column" || m.kind === "wall" || (Math.abs(dz) > 1e-6 && horiz < 1e-3 * Math.abs(dz));
    if (!vertical || Math.abs(dz) < 1e-6) continue;
    out.push(dz > 0 ? { id: m.id, bot: m.i, top: m.j, zb: a.z, zt: b.z } : { id: m.id, bot: m.j, top: m.i, zb: b.z, zt: a.z });
  }
  return out;
}

/**
 * Inter-storey drift from columns (and walls). For an RSA result the drift of
 * each column is combined mode by mode (CQC), not from combined displacements.
 */
export function storeyDrifts(an: LinearAnalysis, source: CaseResult | RSAResult, opts: DriftOptions): StoreyDrift[] {
  const cols = columns(an);
  const rsa = (source as RSAResult).modal ? (source as RSAResult) : undefined;
  const rule = rsa ? cqcRule(rsa.omegas, rsa.damping) : undefined;
  const drift = (c: (typeof cols)[number], d: 0 | 1) => {
    if (rsa && rule) return rule(rsa.modal.map((r) => r.disp.get(c.top)![d] - r.disp.get(c.bot)![d]));
    return Math.abs(source.disp.get(c.top)![d] - source.disp.get(c.bot)![d]);
  };
  const storeys = new Map<string, StoreyDrift>();
  for (const c of cols) {
    const key = `${Math.round(c.zb * 1000)}:${Math.round(c.zt * 1000)}`;
    const h = c.zt - c.zb;
    let s = storeys.get(key);
    if (!s) storeys.set(key, (s = {
      zBottom: c.zb, zTop: c.zt, height: h, driftX: 0, driftY: 0, ratioX: 0, ratioY: 0,
      governingMemberX: "", governingMemberY: "", limit: opts.limit, ok: true,
    }));
    const dx = drift(c, 0) * opts.amplification, dy = drift(c, 1) * opts.amplification;
    if (dx > s.driftX) { s.driftX = dx; s.ratioX = dx / h; s.governingMemberX = c.id; }
    if (dy > s.driftY) { s.driftY = dy; s.ratioY = dy / h; s.governingMemberY = c.id; }
    s.ok = Math.max(s.ratioX, s.ratioY) <= opts.limit;
  }
  return [...storeys.values()].sort((a, b) => a.zBottom - b.zBottom);
}

/**
 * Second-order sensitivity θ.
 *  EC8: θ = P_tot·d_r / (V_tot·h) — θ ≤ 0.1 ignore P-Δ; 0.1–0.2 amplify by 1/(1−θ); ≤ 0.3 max.
 *  ASCE 7: θ = P_x·Δ·I_e / (V_x·h_sx·C_d) with Δ the amplified drift.
 */
export function stabilityCoefficient(code: "EC8" | "ASCE7", P: number, drift: number, V: number, h: number, Ie = 1, Cd = 1): number {
  return code === "EC8" ? (P * drift) / (V * h) : (P * drift * Ie) / (V * h * Cd);
}
