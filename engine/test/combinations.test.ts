import { test } from "node:test";
import assert from "node:assert/strict";
import { asce7Combinations, en1990Combinations, seismicActionSets } from "../src/loads/combinations.js";
import type { LoadCase } from "../src/types.js";

const cases: LoadCase[] = [
  { name: "G", category: "G" },
  { name: "Q", category: "Q", qCategory: "B" },
  { name: "WX", category: "W", exclusiveGroup: "wind" },
  { name: "WY", category: "W", exclusiveGroup: "wind" },
  { name: "EX", category: "E", direction: "X" },
  { name: "EY", category: "E", direction: "Y" },
];
const has = (list: { factors: Record<string, number> }[], f: Record<string, number>) =>
  list.some((c) => {
    const keys = new Set([...Object.keys(c.factors), ...Object.keys(f)]);
    return [...keys].every((k) => Math.abs((c.factors[k] ?? 0) - (f[k] ?? 0)) < 1e-9);
  });

test("EN 1990 eq. 6.10 ULS combinations", () => {
  const c = en1990Combinations(cases).filter((x) => x.type === "ULS");
  assert.ok(has(c, { G: 1.35, Q: 1.5, WX: 0.9 }));
  assert.ok(has(c, { G: 1.35, WY: 1.5, Q: 1.05 }));
  assert.ok(has(c, { G: 1.0, WX: 1.5, Q: 1.05 })); // favourable permanent with wind leading
  assert.ok(!c.some((x) => x.factors.WX && x.factors.WY)); // exclusive wind group
});

test("EN 1990 6.10a/b", () => {
  const c = en1990Combinations(cases, { equation: "6.10ab" }).filter((x) => x.type === "ULS");
  assert.ok(has(c, { G: 1.35, Q: 1.05, WX: 0.9 }));
  assert.ok(has(c, { G: 0.85 * 1.35, Q: 1.5, WX: 0.9 }));
});

test("EN 1990 seismic: G + ψ2·Q ± EX ± 0.3EY", () => {
  const s = en1990Combinations(cases).filter((x) => x.type === "SEISMIC");
  // 8 signed seismic sets, each with and without the (possibly favourable) ψ2·Q
  assert.equal(s.length, 16);
  assert.ok(has(s, { G: 1, Q: 0.3, EX: 1, EY: -0.3 }));
  assert.ok(has(s, { G: 1, EX: -1, EY: 0.3 }));
  assert.ok(has(s, { G: 1, Q: 0.3, EY: -1, EX: 0.3 }));
});

test("SLS combinations present", () => {
  const all = en1990Combinations(cases);
  assert.ok(has(all.filter((x) => x.type === "SLS-qp"), { G: 1, Q: 0.3 }));
  assert.ok(has(all.filter((x) => x.type === "SLS-char"), { G: 1, Q: 1, WX: 0.6 }));
});

test("seismic action sets with torsion companions", () => {
  const sets = seismicActionSets([
    { name: "EX", category: "E", direction: "X" },
    { name: "EX_T", category: "E", direction: "X", seismicRole: "torsion" },
    { name: "EY", category: "E", direction: "Y" },
  ]);
  // X primary: 3 signed terms → 8; Y primary: 2 terms → 4
  assert.equal(sets.length, 12);
});

test("ASCE 7-16 strength combinations", () => {
  const c = asce7Combinations(
    [{ name: "D", category: "G" }, { name: "L", category: "Q" }, { name: "Lr", category: "Lr" }, { name: "W", category: "W" }, { name: "EX", category: "E", direction: "X" }],
    { SDS: 1.0, rho: 1.3, seismic: { orthogonal: false } },
  );
  assert.ok(has(c, { D: 1.4 }));
  assert.ok(has(c, { D: 1.2, L: 1.6, Lr: 0.5 }));
  assert.ok(has(c, { D: 1.2, Lr: 1.6, W: 0.5 }));
  assert.ok(has(c, { D: 1.2, W: 1.0, L: 0.5, Lr: 0.5 }));
  assert.ok(has(c, { D: 0.9, W: 1.0 }));
  assert.ok(has(c, { D: 1.4, L: 0.5, EX: 1.3 }));
  assert.ok(has(c, { D: 0.7, EX: -1.3 }));
});
