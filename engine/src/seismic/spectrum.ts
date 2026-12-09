/**
 * Design response spectra. All functions return pseudo-acceleration in m/s².
 *
 *  - EC8 (EN 1998-1 §3.2.2): elastic and design spectra, Type 1 / Type 2,
 *    ground types A–E with recommended S, TB, TC, TD.
 *  - MS EN 1998-1: pass the Malaysian National Annex values through
 *    `custom` (S, TB, TC, TD, β) or a tabulated spectrum; the recommended
 *    EC8 values are NOT automatically valid for Malaysia.
 *  - ASCE 7-16 §11.4.6 design spectrum from S_DS, S_D1, T_L.
 *  - Tabulated spectrum (any code) with linear interpolation.
 */

export const G_ACC = 9.80665;

export type GroundType = "A" | "B" | "C" | "D" | "E";

export interface EC8Shape {
  S: number;
  TB: number;
  TC: number;
  TD: number;
}

/** EN 1998-1 recommended spectrum shape parameters. */
export const EC8_SHAPES: Record<1 | 2, Record<GroundType, EC8Shape>> = {
  1: {
    A: { S: 1.0, TB: 0.15, TC: 0.4, TD: 2.0 },
    B: { S: 1.2, TB: 0.15, TC: 0.5, TD: 2.0 },
    C: { S: 1.15, TB: 0.2, TC: 0.6, TD: 2.0 },
    D: { S: 1.35, TB: 0.2, TC: 0.8, TD: 2.0 },
    E: { S: 1.4, TB: 0.15, TC: 0.5, TD: 2.0 },
  },
  2: {
    A: { S: 1.0, TB: 0.05, TC: 0.25, TD: 1.2 },
    B: { S: 1.35, TB: 0.05, TC: 0.25, TD: 1.2 },
    C: { S: 1.5, TB: 0.1, TC: 0.25, TD: 1.2 },
    D: { S: 1.8, TB: 0.1, TC: 0.3, TD: 1.2 },
    E: { S: 1.6, TB: 0.05, TC: 0.25, TD: 1.2 },
  },
};

export interface EC8SpectrumInput {
  /** reference peak ground acceleration on rock a_gR, in g */
  agR: number;
  /** importance factor γ_I (1.0 for importance class II) */
  gammaI?: number;
  type?: 1 | 2;
  ground?: GroundType;
  /** override shape (National Annex, e.g. MS EN 1998-1 NA) */
  custom?: Partial<EC8Shape>;
  /** behaviour factor q (design spectrum) */
  q?: number;
  /** viscous damping ratio in % (elastic spectrum), default 5 */
  damping?: number;
  /** lower-bound factor β, default 0.2 */
  beta?: number;
}

export interface Spectrum {
  /** spectral acceleration, m/s² */
  Sa(T: number): number;
  description: string;
  /** characteristic periods, for information */
  params: Record<string, number>;
}

function ec8Shape(inp: EC8SpectrumInput): EC8Shape {
  const base = EC8_SHAPES[inp.type ?? 1][inp.ground ?? "B"];
  return { ...base, ...inp.custom };
}

/** EC8 horizontal elastic spectrum S_e(T). */
export function ec8Elastic(inp: EC8SpectrumInput): Spectrum {
  const { S, TB, TC, TD } = ec8Shape(inp);
  const ag = inp.agR * (inp.gammaI ?? 1) * G_ACC;
  const xi = inp.damping ?? 5;
  const eta = Math.max(Math.sqrt(10 / (5 + xi)), 0.55);
  return {
    description: `EC8 elastic Type ${inp.type ?? 1} ground ${inp.ground ?? "B"}`,
    params: { ag, S, TB, TC, TD, eta },
    Sa(T: number) {
      if (T <= TB) return ag * S * (1 + (T / TB) * (eta * 2.5 - 1));
      if (T <= TC) return ag * S * eta * 2.5;
      if (T <= TD) return ag * S * eta * 2.5 * (TC / T);
      return ag * S * eta * 2.5 * ((TC * TD) / (T * T));
    },
  };
}

/** EC8 horizontal design spectrum S_d(T) for elastic analysis with behaviour factor q. */
export function ec8Design(inp: EC8SpectrumInput): Spectrum {
  const { S, TB, TC, TD } = ec8Shape(inp);
  const ag = inp.agR * (inp.gammaI ?? 1) * G_ACC;
  const q = inp.q ?? 1.5;
  const beta = inp.beta ?? 0.2;
  return {
    description: `EC8 design Type ${inp.type ?? 1} ground ${inp.ground ?? "B"}, q = ${q}`,
    params: { ag, S, TB, TC, TD, q, beta },
    Sa(T: number) {
      if (T <= TB) return ag * S * (2 / 3 + (T / TB) * (2.5 / q - 2 / 3));
      if (T <= TC) return (ag * S * 2.5) / q;
      if (T <= TD) return Math.max(((ag * S * 2.5) / q) * (TC / T), beta * ag);
      return Math.max(((ag * S * 2.5) / q) * ((TC * TD) / (T * T)), beta * ag);
    },
  };
}

export interface ASCE7SpectrumInput {
  /** design spectral accelerations, g */
  SDS: number;
  SD1: number;
  /** long-period transition, s */
  TL: number;
}

/** ASCE 7-16 design response spectrum (elastic, 5 % damping), m/s². Divide by R/Ie for design forces. */
export function asce7Design(inp: ASCE7SpectrumInput): Spectrum {
  const { SDS, SD1, TL } = inp;
  const T0 = (0.2 * SD1) / SDS;
  const TS = SD1 / SDS;
  return {
    description: `ASCE 7-16 design spectrum S_DS=${SDS}g S_D1=${SD1}g`,
    params: { SDS, SD1, TL, T0, TS },
    Sa(T: number) {
      let sa: number;
      if (T < T0) sa = SDS * (0.4 + (0.6 * T) / T0);
      else if (T <= TS) sa = SDS;
      else if (T <= TL) sa = SD1 / T;
      else sa = (SD1 * TL) / (T * T);
      return sa * G_ACC;
    },
  };
}

/** ASCE 7 site-adjusted parameters from mapped S_S, S_1 and site coefficients. */
export function asce7DesignParameters(Ss: number, S1: number, Fa: number, Fv: number) {
  const SMS = Fa * Ss, SM1 = Fv * S1;
  return { SMS, SM1, SDS: (2 / 3) * SMS, SD1: (2 / 3) * SM1 };
}

/** Scale any spectrum, e.g. by Ie/R for ASCE design forces. */
export function scaled(sp: Spectrum, factor: number, note = ""): Spectrum {
  return { description: `${sp.description} × ${factor.toFixed(4)} ${note}`.trim(), params: sp.params, Sa: (T) => sp.Sa(T) * factor };
}

/** Tabulated spectrum: points (T s, Sa in g), linear interpolation, constant beyond ends. */
export function tabulated(points: [number, number][], description = "user spectrum"): Spectrum {
  const pts = [...points].sort((a, b) => a[0] - b[0]);
  if (pts.length < 2) throw new Error("tabulated spectrum needs at least 2 points");
  return {
    description,
    params: {},
    Sa(T: number) {
      if (T <= pts[0][0]) return pts[0][1] * G_ACC;
      for (let i = 1; i < pts.length; i++)
        if (T <= pts[i][0]) {
          const [t0, s0] = pts[i - 1], [t1, s1] = pts[i];
          return (s0 + ((s1 - s0) * (T - t0)) / (t1 - t0)) * G_ACC;
        }
      return pts[pts.length - 1][1] * G_ACC;
    },
  };
}
