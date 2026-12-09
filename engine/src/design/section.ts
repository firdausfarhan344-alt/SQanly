/**
 * Strain-compatibility engine for rectangular RC sections under axial force
 * and biaxial bending, with a rectangular concrete stress block.
 *
 * UNITS (design layer): N, mm, MPa. Helper wrappers accept kN and kN·m.
 *
 * Section coordinates: origin at the centroid, y across the width b,
 * z across the depth h (z = +h/2 is the "top" face).
 * Design actions: N > 0 compression; M1 = moment compressing the +z face,
 * M2 = moment compressing the +y face. See `designActions()` for the
 * mapping from frame-analysis results.
 */

export interface Bar {
  y: number;
  z: number;
  /** mm² */
  area: number;
}

export interface RectRC {
  /** width along y, mm */
  b: number;
  /** depth along z, mm */
  h: number;
  bars: Bar[];
}

export interface BlockModel {
  /** uniform block stress (η·f_cd or 0.85·f'c), MPa */
  fc: number;
  /** block depth / neutral-axis depth (λ or β1) */
  depthFactor: number;
  /** ultimate compressive strain */
  ecu: number;
  /** design yield stress of steel, MPa */
  fy: number;
  Es: number;
  /** EC2 pivot C: strain at the "pivot" for fully compressed sections (εc2), omit for ACI */
  ec2?: number;
}

export interface SectionState {
  N: number;
  M1: number;
  M2: number;
  /** net tensile strain at the extreme tension bar (positive = tension) */
  epsT: number;
  c: number;
  alpha: number;
}

type Pt = [number, number]; // (y, z)

function clipHalfPlane(poly: Pt[], n: Pt, offset: number): Pt[] {
  // keep points with n·p ≥ offset
  const out: Pt[] = [];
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

function areaCentroid(poly: Pt[]): { A: number; y: number; z: number } {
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

/**
 * Section response for a neutral axis whose compression side faces the
 * direction `alpha` (radians, measured from +z towards +y) at depth c (mm)
 * from the most compressed corner.
 */
export function sectionState(sec: RectRC, mdl: BlockModel, alpha: number, c: number): SectionState {
  const n: Pt = [Math.sin(alpha), Math.cos(alpha)]; // (y, z) components
  const hb = sec.b / 2, hh = sec.h / 2;
  const rect: Pt[] = [[-hb, -hh], [hb, -hh], [hb, hh], [-hb, hh]];
  const proj = rect.map((p) => n[0] * p[0] + n[1] * p[1]);
  const top = Math.max(...proj);
  const D = top - Math.min(...proj); // section depth along n
  const depthOf = (p: Pt) => top - (n[0] * p[0] + n[1] * p[1]);
  // strain (compression +) at depth d
  let strain: (d: number) => number;
  if (mdl.ec2 !== undefined && c > D) {
    const dPivot = (1 - mdl.ec2 / mdl.ecu) * D;
    const k = mdl.ec2 / (c - dPivot);
    strain = (d) => k * (c - d);
  } else {
    strain = (d) => (mdl.ecu * (c - d)) / c;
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
    if (d <= a) s -= mdl.fc; // concrete displaced by the bar
    const F = s * bar.area;
    N += F;
    M1 += F * bar.z;
    M2 += F * bar.y;
    if (-e > epsT) epsT = -e;
  }
  return { N, M1, M2, epsT, c, alpha };
}

export interface CapacityQuery {
  /** design axial force N, compression positive */
  N: number;
  M1: number;
  M2: number;
}

export interface CapacityResult {
  /** |M_Ed| / M_Rd along the load direction at N_Ed (or axial ratio if outside N range) */
  utilization: number;
  /** moment capacity along the direction of the applied moment at N_Ed */
  MRd: number;
  /** capacity components at that point */
  MRd1: number;
  MRd2: number;
  NRdMax: number;
  NRdMin: number;
  ok: boolean;
  note?: string;
}

/**
 * Generic capacity check. `factor(state)` returns the resistance factor
 * applied to a nominal state (1 for EC2 where materials are already design
 * values; φ(ε_t) for ACI).
 */
export function checkCapacity(
  sec: RectRC,
  mdl: BlockModel,
  q: CapacityQuery,
  opts: { factor?: (s: SectionState) => number; NRdMax: number; NRdMin: number; steps?: number },
): CapacityResult {
  const factor = opts.factor ?? (() => 1);
  const { NRdMax, NRdMin } = opts;
  const Med = Math.hypot(q.M1, q.M2);
  if (q.N > NRdMax || q.N < NRdMin) {
    const u = q.N > 0 ? q.N / NRdMax : q.N / NRdMin;
    return { utilization: Math.max(u, 1.0001), MRd: 0, MRd1: 0, MRd2: 0, NRdMax, NRdMin, ok: false, note: "axial force outside capacity" };
  }
  const D = Math.hypot(sec.b, sec.h);
  const steps = opts.steps ?? 144;
  const pts: { ang: number; r: number; m1: number; m2: number }[] = [];
  for (let k = 0; k < steps; k++) {
    const alpha = (2 * Math.PI * k) / steps;
    // bisection on c for factored N(c) = N_Ed
    let lo = 1e-4 * D, hi = 1e4 * D;
    const fN = (c: number) => {
      const s = sectionState(sec, mdl, alpha, c);
      return { s, N: Math.min(factor(s) * s.N, NRdMax) };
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
  const u: [number, number] = [Math.cos(th), Math.sin(th)];
  // ray–polygon intersection
  let best = Infinity, b1 = 0, b2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const A = pts[i], B = pts[(i + 1) % pts.length];
    const ex = B.m1 - A.m1, ey = B.m2 - A.m2;
    const den = u[0] * ey - u[1] * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = (A.m1 * ey - A.m2 * ex) / den; // distance along ray
    const s = (A.m1 * u[1] - A.m2 * u[0]) / den; // param on edge
    if (t > 0 && s >= -1e-9 && s <= 1 + 1e-9 && t < best) {
      best = t;
      b1 = t * u[0];
      b2 = t * u[1];
    }
  }
  const util = Med / best;
  return { utilization: util, MRd: best, MRd1: b1, MRd2: b2, NRdMax, NRdMin, ok: util <= 1 };
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export const barArea = (dia: number) => (Math.PI * dia * dia) / 4;

/**
 * Perimeter bar layout for a rectangular column.
 * nb bars along each b face, nh bars along each h face (corners counted in both).
 * `cover` is to the bar centre.
 */
export function rectBars(b: number, h: number, coverToCentre: number, nb: number, nh: number, dia: number): Bar[] {
  const bars: Bar[] = [];
  const y0 = -b / 2 + coverToCentre, y1 = b / 2 - coverToCentre;
  const z0 = -h / 2 + coverToCentre, z1 = h / 2 - coverToCentre;
  const A = barArea(dia);
  for (let i = 0; i < nb; i++) {
    const y = nb === 1 ? 0 : y0 + ((y1 - y0) * i) / (nb - 1);
    bars.push({ y, z: z0, area: A }, { y, z: z1, area: A });
  }
  for (let j = 1; j < nh - 1; j++) {
    const z = z0 + ((z1 - z0) * j) / (nh - 1);
    bars.push({ y: y0, z, area: A }, { y: y1, z, area: A });
  }
  return bars;
}

/** Uniformly distributed bars along a wall of length lw (along z) and thickness t (along y), two layers. */
export function wallBars(t: number, lw: number, coverToCentre: number, spacing: number, dia: number): Bar[] {
  const n = Math.max(2, Math.floor((lw - 2 * coverToCentre) / spacing) + 1);
  const A = barArea(dia);
  const bars: Bar[] = [];
  for (let i = 0; i < n; i++) {
    const z = -lw / 2 + coverToCentre + ((lw - 2 * coverToCentre) * i) / (n - 1);
    bars.push({ y: -t / 2 + coverToCentre, z, area: A }, { y: t / 2 - coverToCentre, z, area: A });
  }
  return bars;
}

/**
 * Map frame-analysis internal forces (kN, kN·m, vector convention of
 * types.ts) to design actions (N, N·mm) for the section engine.
 * The section's z axis must coincide with the member's local z.
 */
export function designActions(N_kN: number, My_kNm: number, Mz_kNm: number): CapacityQuery {
  return { N: -N_kN * 1e3, M1: -My_kNm * 1e6, M2: Mz_kNm * 1e6 };
}
