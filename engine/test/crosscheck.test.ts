/**
 * Independent cross-checks of the engine against closed-form results and
 * textbook values that the original test suite does not cover.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FrameModel, en1990Combinations, massesFromLoads, modalAnalysis, responseSpectrum, tabulated,
  ec2BeamFlexure, type Section, type Material, type LoadCase,
} from "../src/index.js";

const near = (a: number, b: number, rel = 1e-6, abs = 1e-9, msg = "") =>
  assert.ok(Math.abs(a - b) <= Math.max(abs, rel * Math.abs(b)), `${msg} expected ${b}, got ${a}`);

const conc: Material = { E: 30e6, G: 12.5e6, gamma: 0 };
const rect = (b: number, h: number): Section => ({ A: b * h, Iy: (b * h ** 3) / 12, Iz: (h * b ** 3) / 12, J: 0.2 * b * b * b * h });

test("two-span continuous beam, UDL: interior support moment wL²/8 and reaction 1.25wL", () => {
  const m = new FrameModel();
  m.addNode("A", 0, 0, 0); m.addNode("B", 5, 0, 0); m.addNode("C", 10, 0, 0);
  const s = rect(0.3, 0.6);
  m.addMember({ id: "AB", i: "A", j: "B", section: s, material: conc });
  m.addMember({ id: "BC", i: "B", j: "C", section: s, material: conc });
  m.addSupport({ node: "A", ux: true, uy: true, uz: true, rx: true });
  m.addSupport({ node: "B", uy: true, uz: true });
  m.addSupport({ node: "C", uy: true, uz: true });
  const r = m.build().solve({ name: "w", memberUDL: ["AB", "BC"].map((id) => ({ member: id, w: [0, 0, -10] as [number, number, number] })) });
  // hogging at B = wL²/8 = 31.25 (engine sign: hogging → My > 0)
  near(r.stations.get("AB")!.My.at(-1)!, 31.25, 1e-9);
  near(r.reactions.get("B")![2], 1.25 * 10 * 5, 1e-9);
  near(r.reactions.get("A")![2], 0.375 * 10 * 5, 1e-9);
});

test("fixed-base portal under lateral load: equal columns share the shear, moments from slope-deflection", () => {
  // columns 4 m, beam 6 m, rigid joints; closed form with k = (Ib/L)/(Ic/h)
  const h = 4, L = 6, H = 10;
  const col = rect(0.4, 0.4), bm = rect(0.3, 0.6);
  const m = new FrameModel();
  m.addNode("A", 0, 0, 0); m.addNode("B", 0, 0, h); m.addNode("C", L, 0, h); m.addNode("D", L, 0, 0);
  const colR = { ...col, A: 1e3 }; // axially rigid, as the slope-deflection solution assumes
  m.addMember({ id: "AB", i: "A", j: "B", section: colR, material: conc, kind: "column" });
  m.addMember({ id: "BC", i: "B", j: "C", section: { ...bm, A: 1e3 }, material: conc, kind: "beam" }); // axially rigid beam
  m.addMember({ id: "DC", i: "D", j: "C", section: colR, material: conc, kind: "column" });
  m.fix("A"); m.fix("D");
  // keep it planar
  for (const n of ["B", "C"]) m.addSupport({ node: n, uy: true, rx: true, rz: true });
  const r = m.build().solve({ name: "H", nodal: [{ node: "B", F: [H, 0, 0, 0, 0, 0] }] });
  near(-r.reactions.get("A")![0], H / 2, 1e-6, 1e-9, "base shear");
  // slope deflection for fixed-base portal: M_base = (H h / 2)(3k + 1)/(6k + 1), k = (Ib/L)/(Ic/h)
  const Ic = col.Iy, Ib = bm.Iy, k = (Ib / L) / (Ic / h);
  const Mbase = ((H * h) / 2) * ((3 * k + 1) / (6 * k + 1));
  near(Math.abs(r.reactions.get("A")![4]), Mbase, 1e-6, 1e-9, "base moment");
});

test("cantilever column with tip mass: T = 2π√(m/k), k = 3EI/L³; RSA base shear = m·Sa", () => {
  const L = 3, s = rect(0.3, 0.3), mass = 20; // tonne
  const m = new FrameModel();
  m.addNode("A", 0, 0, 0); m.addNode("B", 0, 0, L);
  m.addMember({ id: "C", i: "A", j: "B", section: s, material: conc, kind: "column" });
  m.fix("A");
  const an = m.build();
  const lc: LoadCase = { name: "G", category: "G", nodal: [{ node: "B", F: [0, 0, -mass * 9.80665, 0, 0, 0] }] };
  const md = modalAnalysis(an, massesFromLoads(an, [{ loadCase: lc, factor: 1 }]));
  const kx = (3 * conc.E * s.Iy) / L ** 3; // bending about local y moves the tip along X? both equal for a square
  near(md.periods[0], 2 * Math.PI * Math.sqrt(mass / kx), 1e-9);
  near(md.massRatio.X[0] + md.massRatio.X[1], 1, 1e-9);
  const Sa = 0.3; // g, flat spectrum
  const rsa = responseSpectrum(an, md, { name: "EX", direction: "X", spectrum: tabulated([[0, Sa], [10, Sa]]) });
  near(rsa.baseShear, mass * Sa * 9.80665, 1e-9);
});

test("EC2 flexure with αcc = 0.85 matches STAnly's lever-arm formula z = d/2(1+√(1−3.53K))", () => {
  for (const M of [80, 150, 220]) {
    const r = ec2BeamFlexure({ b: 250, h: 500, d: 450, d2: 50, MEd_kNm: M, params: { fck: 30, fyk: 500, alphaCC: 0.85 } });
    const K = (M * 1e6) / (250 * 450 * 450 * 30);
    const z = Math.min(0.95 * 450, (450 / 2) * (1 + Math.sqrt(1 - 3.53 * K)));
    near(r.z, z, 2e-3, 0, `z at M=${M}`);
  }
});

test("EN 1990: with a wind-led uplift case (1.0G), accompanying imposed load is also tried at zero", () => {
  const cases: LoadCase[] = [
    { name: "G", category: "G" }, { name: "Q", category: "Q", qCategory: "B" }, { name: "W", category: "W" },
  ];
  const uls = en1990Combinations(cases, { sls: false }).filter((c) => c.type === "ULS");
  const hasUplift = uls.some((c) => c.factors.G === 1.0 && c.factors.W === 1.5 && !c.factors.Q);
  assert.ok(hasUplift, `combinations: ${uls.map((c) => c.name).join(" | ")}`);
});
