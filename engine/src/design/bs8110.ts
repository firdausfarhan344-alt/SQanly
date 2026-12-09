/**
 * Column check to BS 8110-1:1997 using the strain-compatibility section engine.
 *
 *  - Rectangular stress block 0.45·fcu over 0.9x, εcu = 0.0035 (cl. 3.4.4.4 / 3.8.2.1)
 *  - Steel design strength fy/γm with γm = 1.05 (0.95·fy)
 *  - Axial limit N_uz = 0.45·fcu·Ac + 0.95·fy·Asc (cl. 3.8.3.1)
 *  - Minimum eccentricity e_min = 0.05·h ≤ 20 mm, about one axis at a time (cl. 3.8.2.4)
 *  - Biaxial bending is checked on the true N–M1–M2 contour instead of the
 *    enhanced-moment method of cl. 3.8.4.5.
 *
 * UNITS: N, mm, MPa; *_kN / *_kNm arguments in kN and kN·m.
 */
import { checkCapacity, type BlockModel, type CapacityResult, type RectRC } from "./section.js";

export interface BS8110Params {
  fcu: number;
  fy: number;
  gammaS?: number; // 1.05
  Es?: number; // 200000
}

export function bs8110Block(p: BS8110Params): BlockModel {
  return { fc: 0.45 * p.fcu, depthFactor: 0.9, ecu: 0.0035, fy: p.fy / (p.gammaS ?? 1.05), Es: p.Es ?? 200000 };
}

export interface BS8110ColumnInput {
  section: RectRC;
  /** compression positive, kN; M1 compresses +z face, M2 compresses +y face, kN·m */
  N_kN: number;
  M1_kNm: number;
  M2_kNm: number;
  params: BS8110Params;
  minimumEccentricity?: boolean;
  /** directions around the N–M contour (default 144); fewer is faster for trial designs */
  steps?: number;
}

export function bs8110Column(inp: BS8110ColumnInput): CapacityResult & { M1Used_kNm: number; M2Used_kNm: number; rho: number; notes: string[] } {
  const { section: s, params: p } = inp;
  const blk = bs8110Block(p);
  const Asc = s.bars.reduce((t, b) => t + b.area, 0);
  const Ac = s.b * s.h;
  const N = inp.N_kN * 1e3;
  const NRdMax = 0.45 * p.fcu * (Ac - Asc) + blk.fy * Asc;
  const NRdMin = -blk.fy * Asc;
  const M1a = inp.M1_kNm * 1e6, M2a = inp.M2_kNm * 1e6;
  const cases: { M1: number; M2: number; note?: string }[] = [];
  if ((inp.minimumEccentricity ?? true) && N > 0) {
    const e1 = Math.min(0.05 * s.h, 20), e2 = Math.min(0.05 * s.b, 20);
    const raise = (m: number, e: number) => (Math.abs(m) < N * e ? Math.sign(m || 1) * N * e : m);
    cases.push({ M1: raise(M1a, e1), M2: M2a, note: Math.abs(M1a) < N * e1 ? `M1 raised to N·e_min (e_min = ${e1.toFixed(0)} mm)` : undefined });
    cases.push({ M1: M1a, M2: raise(M2a, e2), note: Math.abs(M2a) < N * e2 ? `M2 raised to N·e_min (e_min = ${e2.toFixed(0)} mm)` : undefined });
  } else cases.push({ M1: M1a, M2: M2a });
  let best: CapacityResult | undefined, M1 = M1a, M2 = M2a, note: string | undefined;
  for (const c of cases) {
    const r = checkCapacity(s, blk, { N, M1: c.M1, M2: c.M2 }, { NRdMax, NRdMin, steps: inp.steps });
    if (!best || r.utilization > best.utilization) { best = r; M1 = c.M1; M2 = c.M2; note = c.note; }
  }
  const rho = Asc / Ac;
  const notes: string[] = note ? [note] : [];
  if (rho < 0.004) notes.push("below BS 8110 minimum longitudinal steel (0.4 %)");
  if (rho > 0.06) notes.push("above 6 % longitudinal steel");
  return { ...best!, M1Used_kNm: M1 / 1e6, M2Used_kNm: M2 / 1e6, rho, notes };
}
