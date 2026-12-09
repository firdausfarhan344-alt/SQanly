/**
 * Reinforced concrete member design to EN 1992-1-1 (Eurocode 2).
 *
 * Nationally Determined Parameters default to the EN recommended values.
 * For MS EN 1992-1-1 (Malaysia), UK and other annexes, override them in
 * `EC2Params` (γc, γs, αcc, CRd,c factor, k1, θ limits) from your annex.
 *
 * UNITS: N, mm, MPa in; helpers accept kN / kN·m where named *_kN / *_kNm.
 */
import { barArea, checkCapacity, type Bar, type BlockModel, type CapacityResult, type RectRC } from "./section.js";

export interface EC2Params {
  fck: number;
  fyk: number;
  /** link yield strength, default fyk */
  fywk?: number;
  gammaC?: number; // 1.5
  gammaS?: number; // 1.15
  alphaCC?: number; // 1.0 (EN rec.), 0.85 in some annexes
  Es?: number; // 200000
  /** C_Rd,c = cRdc / γc ; EN rec. 0.18 */
  cRdc?: number;
  k1?: number; // 0.15
  /** cot θ range for variable strut inclination, EN rec. 1.0–2.5 */
  cotThetaMin?: number;
  cotThetaMax?: number;
  /** limit x/d for flexure without compression steel (ductility), default 0.45 */
  xuLimit?: number;
}

export function ec2Derived(p: EC2Params) {
  const gc = p.gammaC ?? 1.5, gs = p.gammaS ?? 1.15, acc = p.alphaCC ?? 1.0;
  const fck = p.fck;
  const fcd = (acc * fck) / gc;
  const fcm = fck + 8;
  const fctm = fck <= 50 ? 0.3 * Math.pow(fck, 2 / 3) : 2.12 * Math.log(1 + fcm / 10);
  const lambda = fck <= 50 ? 0.8 : 0.8 - (fck - 50) / 400;
  const eta = fck <= 50 ? 1.0 : 1.0 - (fck - 50) / 200;
  const ecu = fck <= 50 ? 0.0035 : (2.6 + 35 * Math.pow((90 - fck) / 100, 4)) / 1000;
  const ec2 = fck <= 50 ? 0.002 : (2.0 + 0.085 * Math.pow(fck - 50, 0.53)) / 1000;
  const Es = p.Es ?? 200000;
  const fyd = p.fyk / gs;
  const fywd = (p.fywk ?? p.fyk) / gs;
  return { gc, gs, fcd, fctm, lambda, eta, ecu, ec2, Es, fyd, fywd };
}

export function ec2Block(p: EC2Params): BlockModel {
  const d = ec2Derived(p);
  return { fc: d.eta * d.fcd, depthFactor: d.lambda, ecu: d.ecu, fy: d.fyd, Es: d.Es, ec2: d.ec2 };
}

/* ------------------------------------------------------------------ */
/* Beam flexure                                                        */
/* ------------------------------------------------------------------ */

export interface EC2FlexureInput {
  b: number;
  h: number;
  /** effective depth to tension steel */
  d: number;
  /** depth to compression steel */
  d2: number;
  /** design moment magnitude, kN·m */
  MEd_kNm: number;
  params: EC2Params;
}

export interface FlexureResult {
  /** tension steel required, mm² */
  As: number;
  /** compression steel required, mm² */
  As2: number;
  AsMin: number;
  AsMax: number;
  /** neutral-axis depth, mm */
  x: number;
  /** lever arm, mm */
  z: number;
  ok: boolean;
  notes: string[];
}

export function ec2BeamFlexure(inp: EC2FlexureInput): FlexureResult {
  const { b, h, d, d2, params } = inp;
  const k = ec2Derived(params);
  const M = Math.abs(inp.MEd_kNm) * 1e6;
  const xuLim = params.xuLimit ?? (params.fck <= 50 ? 0.45 : 0.35);
  const fc = k.eta * k.fcd;
  const notes: string[] = [];
  const AsMin = Math.max((0.26 * k.fctm) / params.fyk, 0.0013) * b * d;
  const AsMax = 0.04 * b * h;
  const xLim = xuLim * d;
  const MLim = fc * b * k.lambda * xLim * (d - (k.lambda * xLim) / 2);
  let As: number, As2 = 0, x: number, z: number;
  if (M <= MLim) {
    const disc = 1 - (2 * M) / (fc * b * d * d);
    const a = d * (1 - Math.sqrt(disc));
    x = a / k.lambda;
    z = Math.min(d - a / 2, 0.95 * d);
    As = M / (k.fyd * z);
  } else {
    x = xLim;
    z = d - (k.lambda * xLim) / 2;
    const esc = (k.ecu * (x - d2)) / x;
    const fsc = Math.min(k.fyd, k.Es * esc) - fc;
    if (fsc <= 0) notes.push("compression steel too close to the neutral axis to be effective");
    As2 = (M - MLim) / (Math.max(fsc, 1e-6) * (d - d2));
    As = MLim / (k.fyd * z) + (As2 * Math.max(fsc, 0)) / k.fyd;
    notes.push(`x/d limited to ${xuLim}: compression reinforcement required`);
  }
  if (As < AsMin) notes.push("minimum reinforcement governs");
  const provided = Math.max(As, AsMin);
  const ok = provided + As2 <= AsMax;
  if (!ok) notes.push("total reinforcement exceeds 4 % of Ac: enlarge section");
  return { As: provided, As2, AsMin, AsMax, x, z, ok, notes };
}

/* ------------------------------------------------------------------ */
/* Shear                                                               */
/* ------------------------------------------------------------------ */

export interface EC2ShearInput {
  bw: number;
  d: number;
  /** design shear, kN */
  VEd_kN: number;
  /** tension reinforcement anchored beyond the section, mm² */
  Asl: number;
  /** axial force, kN, compression positive */
  NEd_kN?: number;
  /** gross area for σcp, mm² (default bw·(d/0.9)) */
  Ac?: number;
  params: EC2Params;
  /** walls/slabs: skip minimum links */
  noMinimumLinks?: boolean;
}

export interface ShearResult {
  VRdc_kN: number;
  VRdmax_kN: number;
  /** links required, mm²/mm (Asw/s) */
  AswPerS: number;
  AswPerSMin: number;
  cotTheta: number;
  linksRequired: boolean;
  ok: boolean;
  notes: string[];
}

export function ec2Shear(inp: EC2ShearInput): ShearResult {
  const { bw, d, params } = inp;
  const k = ec2Derived(params);
  const V = Math.abs(inp.VEd_kN) * 1e3;
  const notes: string[] = [];
  const kk = Math.min(1 + Math.sqrt(200 / d), 2.0);
  const rho = Math.min(inp.Asl / (bw * d), 0.02);
  const Ac = inp.Ac ?? bw * (d / 0.9);
  const sigma = Math.min(((inp.NEd_kN ?? 0) * 1e3) / Ac, 0.2 * k.fcd);
  const k1 = params.k1 ?? 0.15;
  const CRdc = (params.cRdc ?? 0.18) / k.gc;
  const vmin = 0.035 * Math.pow(kk, 1.5) * Math.sqrt(params.fck);
  const VRdc = Math.max(CRdc * kk * Math.cbrt(100 * rho * params.fck) + k1 * sigma, vmin + k1 * sigma) * bw * d;
  const z = 0.9 * d;
  const nu1 = 0.6 * (1 - params.fck / 250);
  const cotMin = params.cotThetaMin ?? 1.0, cotMax = params.cotThetaMax ?? 2.5;
  const capacity = bw * z * nu1 * k.fcd; // αcw = 1 (no prestress)
  const VRdmaxAt = (cot: number) => capacity / (cot + 1 / cot);
  const rhoWmin = (0.08 * Math.sqrt(params.fck)) / (params.fywk ?? params.fyk);
  const AswMin = inp.noMinimumLinks ? 0 : rhoWmin * bw;
  if (V <= VRdc) {
    return { VRdc_kN: VRdc / 1e3, VRdmax_kN: VRdmaxAt(cotMax) / 1e3, AswPerS: AswMin, AswPerSMin: AswMin, cotTheta: cotMax, linksRequired: false, ok: true, notes: ["V_Ed ≤ V_Rd,c: minimum links only"] };
  }
  // largest cot θ in [cotMin, cotMax] with V_Rd,max ≥ V_Ed
  const R = capacity / V; // need cot + tan ≤ R
  let cot: number;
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

/* ------------------------------------------------------------------ */
/* Columns and walls (N + biaxial M)                                   */
/* ------------------------------------------------------------------ */

export interface EC2ColumnInput {
  section: RectRC;
  /** design actions in section axes: N compression +, M1 compresses +z face, M2 compresses +y face (kN, kN·m) */
  NEd_kN: number;
  M1_kNm: number;
  M2_kNm: number;
  params: EC2Params;
  /** apply the minimum eccentricity e0 = max(h/30, 20 mm) to each axis (default true) */
  minimumEccentricity?: boolean;
  /** directions around the N–M contour (default 144); fewer is faster for trial designs */
  steps?: number;
}

export interface ColumnResult extends CapacityResult {
  /** actions used after minimum-eccentricity adjustment, kN·m */
  M1Used_kNm: number;
  M2Used_kNm: number;
  rho: number;
  notes: string[];
}

export function ec2Column(inp: EC2ColumnInput): ColumnResult {
  const { section: s, params } = inp;
  const k = ec2Derived(params);
  const blk = ec2Block(params);
  const As = s.bars.reduce((t, b) => t + b.area, 0);
  const Ac = s.b * s.h;
  const notes: string[] = [];
  const M1a = inp.M1_kNm * 1e6, M2a = inp.M2_kNm * 1e6;
  const N = inp.NEd_kN * 1e3;
  const NRdMax = blk.fc * (Ac - As) + As * Math.min(k.fyd, k.Es * k.ec2);
  const NRdMin = -As * k.fyd;
  // Minimum eccentricity e0 = max(h/30, 20 mm), EC2 6.1(4). Imperfections act in one
  // direction at a time (EC2 5.8.9(2)), so check e0 about each axis separately.
  const cases: { M1: number; M2: number; note?: string }[] = [];
  if ((inp.minimumEccentricity ?? true) && N > 0) {
    const e1 = Math.max(s.h / 30, 20), e2 = Math.max(s.b / 30, 20);
    const raise = (m: number, e: number) => (Math.abs(m) < N * e ? Math.sign(m || 1) * N * e : m);
    cases.push({ M1: raise(M1a, e1), M2: M2a, note: Math.abs(M1a) < N * e1 ? `M1 raised to N·e0 (e0 = ${e1.toFixed(0)} mm)` : undefined });
    cases.push({ M1: M1a, M2: raise(M2a, e2), note: Math.abs(M2a) < N * e2 ? `M2 raised to N·e0 (e0 = ${e2.toFixed(0)} mm)` : undefined });
  } else cases.push({ M1: M1a, M2: M2a });
  let res: CapacityResult | undefined, M1 = M1a, M2 = M2a;
  for (const c of cases) {
    const r = checkCapacity(s, blk, { N, M1: c.M1, M2: c.M2 }, { NRdMax, NRdMin, steps: inp.steps });
    if (!res || r.utilization > res.utilization) { res = r; M1 = c.M1; M2 = c.M2; if (c.note) notes.splice(0, notes.length, c.note); else notes.length = 0; }
  }
  const rho = As / Ac;
  if (rho < 0.002 || As < (0.1 * Math.max(N, 0)) / k.fyd) notes.push("below EC2 minimum longitudinal steel (max(0.10·N/fyd, 0.002·Ac))");
  if (rho > 0.04) notes.push("above 4 % longitudinal steel (outside laps)");
  notes.push("second-order (slenderness) effects are not included: add M2 from EC2 §5.8 if λ > λlim");
  return { ...res!, M1Used_kNm: M1 / 1e6, M2Used_kNm: M2 / 1e6, rho, notes };
}

export interface EC2WallInput {
  /** thickness t (along y), length lw (along z), mm */
  t: number;
  lw: number;
  bars: Bar[];
  NEd_kN: number;
  /** in-plane moment (compressing +z end), kN·m */
  MEd_kNm: number;
  /** in-plane shear, kN */
  VEd_kN: number;
  /** horizontal web reinforcement ratio provided (both faces) */
  rhoH: number;
  params: EC2Params;
}

/** Wall: in-plane N–M check via the section engine plus EC2 shear with d = 0.8·lw. */
export function ec2Wall(inp: EC2WallInput) {
  const sec: RectRC = { b: inp.t, h: inp.lw, bars: inp.bars };
  const flex = ec2Column({ section: sec, NEd_kN: inp.NEd_kN, M1_kNm: inp.MEd_kNm, M2_kNm: 0, params: inp.params, minimumEccentricity: false });
  const AsTension = inp.bars.filter((b) => b.z > 0).reduce((s, b) => s + b.area, 0);
  const shear = ec2Shear({ bw: inp.t, d: 0.8 * inp.lw, VEd_kN: inp.VEd_kN, Asl: AsTension, NEd_kN: inp.NEd_kN, Ac: inp.t * inp.lw, params: inp.params, noMinimumLinks: true });
  const AshPerS = inp.rhoH * inp.t; // mm²/mm
  const providedShear = shear.linksRequired ? AshPerS >= shear.AswPerS : true;
  const k = ec2Derived(inp.params);
  const As = inp.bars.reduce((s, b) => s + b.area, 0);
  const notes = [...flex.notes.filter((n) => !n.startsWith("below EC2 minimum")), ...shear.notes];
  if (As < 0.002 * inp.t * inp.lw) notes.push("vertical steel below 0.002·Ac");
  if (inp.rhoH < Math.max(0.25 * (As / (inp.t * inp.lw)), 0.001)) notes.push("horizontal steel below max(25 % of vertical, 0.001·Ac)");
  void k;
  return { flexure: flex, shear, AshPerSProvided: AshPerS, ok: flex.ok && shear.ok && providedShear, notes };
}

export { barArea };
