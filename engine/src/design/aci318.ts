/**
 * Reinforced concrete member design to ACI 318-19 (SI units).
 * Normal-weight concrete (λ = 1) unless `lambda` is given.
 */
import { checkCapacity, type Bar, type BlockModel, type CapacityResult, type RectRC, type SectionState } from "./section.js";

export interface ACIParams {
  fc: number; // f'c, MPa
  fy: number; // MPa
  fyt?: number; // transverse, MPa
  Es?: number;
  lambda?: number;
  /** tied (default) or spiral columns */
  transverse?: "tied" | "spiral";
}

export function beta1(fc: number): number {
  if (fc <= 28) return 0.85;
  if (fc >= 55) return 0.65;
  return 0.85 - (0.05 * (fc - 28)) / 7;
}

export function aciBlock(p: ACIParams): BlockModel {
  return { fc: 0.85 * p.fc, depthFactor: beta1(p.fc), ecu: 0.003, fy: p.fy, Es: p.Es ?? 200000 };
}

/** Strength reduction factor φ from net tensile strain (Table 21.2.2). */
export function phiFlexureAxial(epsT: number, p: ACIParams): number {
  const ety = p.fy / (p.Es ?? 200000);
  const phiC = p.transverse === "spiral" ? 0.75 : 0.65;
  if (epsT <= ety) return phiC;
  if (epsT >= ety + 0.003) return 0.9;
  return phiC + ((0.9 - phiC) * (epsT - ety)) / 0.003;
}

/* ------------------------------------------------------------------ */
/* Beam flexure                                                        */
/* ------------------------------------------------------------------ */

export interface ACIFlexureInput {
  b: number;
  h: number;
  d: number;
  d2: number;
  Mu_kNm: number;
  params: ACIParams;
}

export function aciBeamFlexure(inp: ACIFlexureInput) {
  const { b, d, d2, params: p } = inp;
  const Es = p.Es ?? 200000;
  const b1 = beta1(p.fc);
  const Mu = Math.abs(inp.Mu_kNm) * 1e6;
  const notes: string[] = [];
  const AsMin = Math.max((0.25 * Math.sqrt(p.fc)) / p.fy, 1.4 / p.fy) * b * d;
  // tension-controlled limit: ε_t = ε_ty + 0.003
  const ety = p.fy / Es;
  const cTC = (0.003 * d) / (0.003 + ety + 0.003);
  const aTC = b1 * cTC;
  const phiMnTC = 0.9 * 0.85 * p.fc * b * aTC * (d - aTC / 2);
  let As: number, As2 = 0, c: number, phi = 0.9;
  if (Mu <= phiMnTC) {
    const a = d - Math.sqrt(d * d - (2 * Mu) / (0.9 * 0.85 * p.fc * b));
    c = a / b1;
    As = (0.85 * p.fc * b * a) / p.fy;
  } else {
    c = cTC;
    const esc = (0.003 * (c - d2)) / c;
    const fsc = Math.min(p.fy, Es * esc) - 0.85 * p.fc;
    As2 = (Mu / 0.9 - phiMnTC / 0.9) / (Math.max(fsc, 1e-6) * (d - d2));
    As = (0.85 * p.fc * b * aTC + As2 * Math.max(fsc, 0)) / p.fy;
    notes.push("compression reinforcement added to stay tension-controlled (φ = 0.9)");
  }
  if (As < AsMin) notes.push("minimum reinforcement governs");
  const epsT = (0.003 * (d - c)) / c;
  if (epsT < 0.004) notes.push("ε_t < 0.004: not permitted for beams");
  return { As: Math.max(As, AsMin), As2, AsMin, c, epsT, phi, ok: epsT >= 0.004 - 1e-9, notes };
}

/* ------------------------------------------------------------------ */
/* Shear                                                               */
/* ------------------------------------------------------------------ */

export interface ACIShearInput {
  bw: number;
  d: number;
  h?: number;
  Vu_kN: number;
  /** longitudinal tension steel, mm² */
  As: number;
  /** axial force kN, compression positive */
  Nu_kN?: number;
  params: ACIParams;
}

export function aciBeamShear(inp: ACIShearInput) {
  const { bw, d, params: p } = inp;
  const lam = p.lambda ?? 1;
  const fyt = Math.min(p.fyt ?? p.fy, 420);
  const sqrtFc = Math.min(Math.sqrt(p.fc), 8.3);
  const Vu = Math.abs(inp.Vu_kN) * 1e3;
  const Ag = bw * (inp.h ?? d / 0.9);
  const Nu = (inp.Nu_kN ?? 0) * 1e3;
  const axial = Math.min(Nu / (6 * Ag), 0.05 * p.fc);
  const lamS = Math.min(Math.sqrt(2 / (1 + 0.004 * d)), 1);
  const rhoW = inp.As / (bw * d);
  const cap = 0.42 * lam * sqrtFc * bw * d;
  const VcWithMin = Math.max(Math.min((0.17 * lam * sqrtFc + axial) * bw * d, cap), 0);
  const VcNoMin = Math.max(Math.min((0.66 * lam * lamS * Math.cbrt(rhoW) * sqrtFc + axial) * bw * d, cap), 0);
  const phi = 0.75;
  const AvMinPerS = Math.max((0.062 * Math.sqrt(p.fc) * bw) / fyt, (0.35 * bw) / fyt);
  const notes: string[] = [];
  if (Vu <= 0.5 * phi * VcNoMin) {
    return { Vc_kN: VcNoMin / 1e3, phiVn_kN: (phi * VcNoMin) / 1e3, AvPerS: 0, AvMinPerS, ok: true, notes: ["V_u ≤ 0.5φV_c: stirrups not required by strength"] };
  }
  const Vs = Math.max(Vu / phi - VcWithMin, 0);
  const VsMax = 0.66 * sqrtFc * bw * d;
  const ok = Vs <= VsMax;
  if (!ok) notes.push("V_s > 0.66√f'c·b_w·d: enlarge section");
  if (Vs > 0.33 * sqrtFc * bw * d) notes.push("V_s > 0.33√f'c·b_w·d: halve the maximum stirrup spacing (d/4, 300 mm)");
  const AvPerS = Math.max(Vs / (fyt * d), AvMinPerS);
  return { Vc_kN: VcWithMin / 1e3, phiVn_kN: (phi * (VcWithMin + AvPerS * fyt * d)) / 1e3, AvPerS, AvMinPerS, ok, notes };
}

/* ------------------------------------------------------------------ */
/* Columns (P + biaxial M) and walls                                   */
/* ------------------------------------------------------------------ */

export interface ACIColumnInput {
  section: RectRC;
  Pu_kN: number;
  M1_kNm: number;
  M2_kNm: number;
  params: ACIParams;
  /** directions around the N–M contour (default 144); fewer is faster for trial designs */
  steps?: number;
}

export function aciColumn(inp: ACIColumnInput): CapacityResult & { rho: number; notes: string[] } {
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
    { NRdMax, NRdMin, steps: inp.steps, factor: (st: SectionState) => phiFlexureAxial(st.epsT, p) },
  );
  const rho = Ast / Ag;
  const notes: string[] = [];
  if (rho < 0.01) notes.push("ρ_g < 1 %");
  if (rho > 0.08) notes.push("ρ_g > 8 %");
  notes.push("slenderness (moment magnification, ACI 6.6.4) not included");
  return { ...res, rho, notes };
}

export interface ACIWallInput {
  t: number;
  lw: number;
  hw: number;
  bars: Bar[];
  Pu_kN: number;
  Mu_kNm: number;
  Vu_kN: number;
  /** distributed horizontal web reinforcement ratio ρ_t */
  rhoT: number;
  params: ACIParams;
}

/** Wall: in-plane P–M with the section engine, in-plane shear per ACI 318-19 §11.5.4. */
export function aciWall(inp: ACIWallInput) {
  const { t, lw, hw, params: p } = inp;
  const flex = aciColumn({ section: { b: t, h: lw, bars: inp.bars }, Pu_kN: inp.Pu_kN, M1_kNm: inp.Mu_kNm, M2_kNm: 0, params: p });
  const lam = p.lambda ?? 1;
  const ratio = hw / lw;
  const ac = ratio <= 1.5 ? 0.25 : ratio >= 2 ? 0.17 : 0.25 - ((0.25 - 0.17) * (ratio - 1.5)) / 0.5;
  const Acv = t * lw;
  const sqrtFc = Math.sqrt(p.fc);
  const fyt = p.fyt ?? p.fy;
  const Vn = Math.min(Acv * (ac * lam * sqrtFc + inp.rhoT * fyt), 0.66 * Acv * sqrtFc);
  const phiVn = 0.75 * Vn;
  const notes = flex.notes.filter((n) => !n.startsWith("ρ_g"));
  if (inp.rhoT < 0.0025) notes.push("ρ_t below 0.0025 (verify the reduced minimum for low shear)");
  return { flexure: flex, phiVn_kN: phiVn / 1e3, shearOk: Math.abs(inp.Vu_kN) * 1e3 <= phiVn, ok: flex.ok && Math.abs(inp.Vu_kN) * 1e3 <= phiVn, notes };
}
