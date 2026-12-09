/**
 * Load combination generators.
 *
 *  - EN 1990 (Eurocode / MS EN): ULS STR (6.10 or 6.10a/b), seismic (6.12b),
 *    SLS characteristic, frequent and quasi-permanent.
 *  - ASCE 7-16 strength design (LRFD) basic and seismic combinations.
 *
 * Partial and ψ factors default to the EN 1990 recommended values.
 * National Annexes (including the Malaysian NA) may change them: pass
 * overrides through `factors` and `psi`.
 */
import type { LoadCase } from "../types.js";
import type { CaseResult, LinearAnalysis } from "../analysis/frame3d.js";
import { combineResults } from "../analysis/frame3d.js";

export type CombinationType = "ULS" | "SLS-char" | "SLS-freq" | "SLS-qp" | "SEISMIC";

export interface Combination {
  name: string;
  type: CombinationType;
  /** load case name → factor */
  factors: Record<string, number>;
}

export interface Psi {
  psi0: number;
  psi1: number;
  psi2: number;
}

/** EN 1990 recommended ψ values (buildings). */
export const EN1990_PSI: Record<string, Psi> = {
  "Q:A": { psi0: 0.7, psi1: 0.5, psi2: 0.3 }, // domestic / residential
  "Q:B": { psi0: 0.7, psi1: 0.5, psi2: 0.3 }, // offices
  "Q:C": { psi0: 0.7, psi1: 0.7, psi2: 0.6 }, // congregation
  "Q:D": { psi0: 0.7, psi1: 0.7, psi2: 0.6 }, // shopping
  "Q:E": { psi0: 1.0, psi1: 0.9, psi2: 0.8 }, // storage
  "Q:F": { psi0: 0.7, psi1: 0.7, psi2: 0.6 }, // light traffic
  "Q:G": { psi0: 0.7, psi1: 0.5, psi2: 0.3 }, // medium traffic
  "Q:H": { psi0: 0.0, psi1: 0.0, psi2: 0.0 }, // roofs
  S: { psi0: 0.5, psi1: 0.2, psi2: 0.0 }, // snow, sites ≤ 1000 m
  W: { psi0: 0.6, psi1: 0.2, psi2: 0.0 },
  T: { psi0: 0.6, psi1: 0.5, psi2: 0.0 },
};

export interface EN1990Options {
  /** "6.10" (default) or "6.10ab" (less favourable of 6.10a and 6.10b) */
  equation?: "6.10" | "6.10ab";
  factors?: { gammaGsup?: number; gammaGinf?: number; gammaQ?: number; xi?: number };
  /** ψ overrides keyed like EN1990_PSI ("Q:B", "W", …) */
  psi?: Record<string, Partial<Psi>>;
  sls?: boolean;
  seismic?: { orthogonal?: boolean; orthogonalFactor?: number };
}

function psiFor(lc: LoadCase, table: Record<string, Psi>): Psi {
  const key = lc.category === "Q" ? `Q:${lc.qCategory ?? "B"}` : (lc.category ?? "Q");
  const p = table[key];
  if (!p) throw new Error(`no ψ factors for load case ${lc.name} (${key})`);
  return p;
}

/** Variable actions grouped so that members of an exclusive group never act together. */
function groupVariables(cases: LoadCase[]): LoadCase[][] {
  const groups = new Map<string, LoadCase[]>();
  for (const c of cases) {
    const key = c.exclusiveGroup ?? `#${c.name}`;
    const g = groups.get(key) ?? [];
    g.push(c);
    groups.set(key, g);
  }
  return [...groups.values()];
}

function cartesian<T>(lists: T[][]): T[][] {
  return lists.reduce<T[][]>((acc, list) => acc.flatMap((a) => list.map((x) => [...a, x])), [[]]);
}

/**
 * Accompanying variable actions: one member of each group, or none of it.
 * EN 1990 6.4.3.2 / A1.3.1: a variable action that is favourable is taken as
 * zero, so every accompanying group is also tried absent (e.g. 1.0G + 1.5W
 * without imposed load for uplift and overturning).
 */
function accompanying(groups: LoadCase[][]): LoadCase[][] {
  return cartesian(groups.map((g) => [null, ...g] as (LoadCase | null)[])).map((a) => a.filter((c): c is LoadCase => c !== null));
}

const fmt = (f: number) => (Math.round(f * 1000) / 1000).toString();
function label(factors: Record<string, number>): string {
  return Object.entries(factors)
    .filter(([, f]) => f !== 0)
    .map(([n, f]) => `${f < 0 ? "-" : "+"}${fmt(Math.abs(f))}${n}`)
    .join(" ")
    .replace(/^\+/, "");
}

/**
 * Seismic action sets: for each primary direction d,
 * ±E_d ± torsion_d ± k·E_other (k = 0.3 by default).
 */
export function seismicActionSets(
  eCases: LoadCase[],
  orthogonal = true,
  k = 0.3,
): Record<string, number>[] {
  const dirs = [...new Set(eCases.filter((c) => c.direction !== "Z").map((c) => c.direction ?? "X"))];
  const main = (d: string) => eCases.filter((c) => (c.direction ?? "X") === d && c.seismicRole !== "torsion");
  const tors = (d: string) => eCases.filter((c) => (c.direction ?? "X") === d && c.seismicRole === "torsion");
  const sets: Record<string, number>[] = [];
  for (const d of dirs) {
    const others = orthogonal ? dirs.filter((o) => o !== d) : [];
    const terms: { cases: LoadCase[]; f: number }[] = [{ cases: main(d), f: 1 }];
    if (tors(d).length) terms.push({ cases: tors(d), f: 1 });
    for (const o of others) terms.push({ cases: main(o), f: k });
    for (const signs of cartesian(terms.map(() => [1, -1]))) {
      const f: Record<string, number> = {};
      terms.forEach((t, i) => t.cases.forEach((c) => (f[c.name] = (f[c.name] ?? 0) + signs[i] * t.f)));
      sets.push(f);
    }
  }
  return sets;
}

export function en1990Combinations(cases: LoadCase[], opts: EN1990Options = {}): Combination[] {
  const gGsup = opts.factors?.gammaGsup ?? 1.35;
  const gGinf = opts.factors?.gammaGinf ?? 1.0;
  const gQ = opts.factors?.gammaQ ?? 1.5;
  const xi = opts.factors?.xi ?? 0.85;
  const table: Record<string, Psi> = { ...EN1990_PSI };
  for (const [k, v] of Object.entries(opts.psi ?? {})) table[k] = { ...(table[k] ?? { psi0: 0, psi1: 0, psi2: 0 }), ...v };

  const G = cases.filter((c) => (c.category ?? "G") === "G");
  const V = cases.filter((c) => c.category && ["Q", "S", "W", "T"].includes(c.category));
  const E = cases.filter((c) => c.category === "E");
  const groups = groupVariables(V);
  const out: Combination[] = [];
  let n = 0;
  const push = (type: CombinationType, factors: Record<string, number>) => {
    const key = JSON.stringify(Object.entries(factors).sort());
    if (out.some((c) => c.type === type && JSON.stringify(Object.entries(c.factors).sort()) === key)) return;
    out.push({ name: `${type}${++n}: ${label(factors)}`, type, factors });
  };
  const withG = (g: number) => Object.fromEntries(G.map((c) => [c.name, g]));

  // ---- ULS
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

  // ---- seismic: G + AEd + Σψ2 Q
  if (E.length) {
    const qCases = V.filter((c) => psiFor(c, table).psi2 > 0);
    for (const acc of accompanying(groupVariables(qCases))) {
      for (const eSet of seismicActionSets(E, opts.seismic?.orthogonal ?? true, opts.seismic?.orthogonalFactor ?? 0.3)) {
        const f = withG(1.0);
        for (const c of acc) f[c.name] = psiFor(c, table).psi2;
        Object.assign(f, eSet);
        push("SEISMIC", f);
      }
    }
  }

  // ---- SLS
  if (opts.sls ?? true) {
    const accAll = (fn: (p: Psi) => number, lead?: LoadCase, leadFn?: (p: Psi) => number) =>
      accompanying(groups.filter((g) => !lead || !g.includes(lead))).map((acc) => {
        const f = withG(1.0);
        if (lead && leadFn) f[lead.name] = leadFn(psiFor(lead, table));
        for (const c of acc) f[c.name] = fn(psiFor(c, table));
        return f;
      });
    if (!V.length) push("SLS-char", withG(1.0));
    for (const lead of V) {
      for (const f of accAll((p) => p.psi0, lead, () => 1)) push("SLS-char", f);
      for (const f of accAll((p) => p.psi2, lead, (p) => p.psi1)) push("SLS-freq", f);
    }
    for (const f of accAll((p) => p.psi2)) push("SLS-qp", f);
  }
  return out;
}

export interface ASCE7Options {
  /** design spectral acceleration S_DS (g), for E_v = 0.2·S_DS·D */
  SDS: number;
  /** redundancy factor ρ (1.0 or 1.3) */
  rho?: number;
  /** factor on L in combinations 3, 4 and 6: 0.5 normally, 1.0 for garages, assembly, L > 4.79 kPa */
  liveFactor?: 0.5 | 1.0;
  seismic?: { orthogonal?: boolean };
}

/** ASCE 7-16 §2.3 strength design combinations with §2.3.6 seismic forms. */
export function asce7Combinations(cases: LoadCase[], opts: ASCE7Options): Combination[] {
  const by = (cat: string) => cases.filter((c) => (c.category ?? "G") === cat);
  const D = by("G"), L = by("Q"), W = by("W"), E = by("E");
  const roof = [by("Lr"), by("S"), by("R")].filter((g) => g.length);
  const f1 = opts.liveFactor ?? 0.5;
  const rho = opts.rho ?? 1.0;
  const out: Combination[] = [];
  let n = 0;
  const push = (type: CombinationType, f: Record<string, number>, tag: string) => {
    for (const k of Object.keys(f)) if (f[k] === 0) delete f[k];
    const key = JSON.stringify(Object.entries(f).sort());
    if (out.some((c) => JSON.stringify(Object.entries(c.factors).sort()) === key)) return;
    out.push({ name: `${tag}#${++n}: ${label(f)}`, type, factors: f });
  };
  const set = (f: Record<string, number>, list: LoadCase[], v: number) => {
    for (const c of list) f[c.name] = (f[c.name] ?? 0) + v;
    return f;
  };
  const roofChoices: LoadCase[][] = roof.length ? roof : [[]];
  const windChoices: LoadCase[][] = W.map((w) => [w]);

  push("ULS", set({}, D, 1.4), "LC1");
  for (const r of roofChoices) push("ULS", set(set(set({}, D, 1.2), L, 1.6), r, 0.5), "LC2");
  for (const r of roofChoices) {
    if (!r.length) continue;
    push("ULS", set(set(set({}, D, 1.2), r, 1.6), L, f1), "LC3");
    for (const w of windChoices) push("ULS", set(set(set({}, D, 1.2), r, 1.6), w, 0.5), "LC3");
  }
  for (const w of windChoices)
    for (const r of roofChoices) push("ULS", set(set(set(set({}, D, 1.2), w, 1.0), L, f1), r, 0.5), "LC4");
  for (const w of windChoices) push("ULS", set(set({}, D, 0.9), w, 1.0), "LC5");
  if (E.length) {
    const ev = 0.2 * opts.SDS;
    const S = by("S");
    for (const eSet of seismicActionSets(E, opts.seismic?.orthogonal ?? true)) {
      const scaled = Object.fromEntries(Object.entries(eSet).map(([k, v]) => [k, rho * v]));
      push("SEISMIC", { ...set(set(set({}, D, 1.2 + ev), L, f1), S, 0.2), ...scaled }, "LC6");
      push("SEISMIC", { ...set({}, D, 0.9 - ev), ...scaled }, "LC7");
    }
  }
  push("SLS-char", set(set({}, D, 1.0), L, 1.0), "SVC");
  return out;
}

/** Solve every case once, then form each combination by superposition. */
export function evaluateCombinations(
  analysis: LinearAnalysis,
  cases: LoadCase[],
  combos: Combination[],
  /** results computed elsewhere (e.g. response spectrum EX / EY) keyed by case name */
  external: Map<string, CaseResult> = new Map(),
): CaseResult[] {
  const results = new Map<string, CaseResult>(external);
  for (const c of cases) if (!results.has(c.name)) results.set(c.name, analysis.solve(c));
  return combos.map((combo) =>
    combineResults(
      combo.name,
      Object.entries(combo.factors).map(([name, factor]) => {
        const result = results.get(name);
        if (!result) throw new Error(`combination ${combo.name}: no result for case ${name}`);
        return { result, factor };
      }),
    ),
  );
}
