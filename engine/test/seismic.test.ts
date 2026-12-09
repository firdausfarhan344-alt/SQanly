import { test } from "node:test";
import assert from "node:assert/strict";
import { FrameModel } from "../src/analysis/frame3d.js";
import { modalAnalysis, massesFromLoads } from "../src/seismic/modal.js";
import { asce7ELF, ec8LateralForce, responseSpectrum, storeyDrifts, cqcRho } from "../src/seismic/rsa.js";
import { asce7Design, ec8Design, ec8Elastic, G_ACC } from "../src/seismic/spectrum.js";
import type { Material, Section, Vec6 } from "../src/types.js";

const near = (a: number, b: number, rel = 1e-6, abs = 1e-9) =>
  assert.ok(Math.abs(a - b) <= Math.max(abs, rel * Math.abs(b)), `expected ${b}, got ${a}`);

const conc: Material = { E: 30e6, G: 12.5e6, gamma: 25 };
const col: Section = { A: 0.16, Iy: 0.4 ** 4 / 12, Iz: 0.4 ** 4 / 12, J: 0.0036 };

test("EC8 spectra: plateau and branches (Type 1, ground B)", () => {
  const sd = ec8Design({ agR: 0.25, ground: "B", q: 3 });
  near(sd.Sa(0.3), (0.25 * G_ACC * 1.2 * 2.5) / 3);
  near(sd.Sa(1.0), ((0.25 * G_ACC * 1.2 * 2.5) / 3) * (0.5 / 1.0));
  near(sd.Sa(0), 0.25 * G_ACC * 1.2 * (2 / 3));
  near(sd.Sa(4), 0.2 * 0.25 * G_ACC); // lower bound β·ag governs
  const se = ec8Elastic({ agR: 0.25, ground: "B" });
  near(se.Sa(0), 0.25 * G_ACC * 1.2);
  near(se.Sa(0.4), 0.25 * G_ACC * 1.2 * 2.5);
});

test("ASCE 7 spectrum branches", () => {
  const sp = asce7Design({ SDS: 1.0, SD1: 0.6, TL: 8 });
  near(sp.Sa(0), 0.4 * G_ACC);
  near(sp.Sa(0.3), 1.0 * G_ACC);
  near(sp.Sa(1.2), 0.5 * G_ACC);
  near(sp.Sa(10), ((0.6 * 8) / 100) * G_ACC);
});

test("CQC: ρ = 1 for equal frequencies", () => {
  near(cqcRho(10, 10), 1);
  assert.ok(cqcRho(10, 20) < 0.05);
});

test("SDOF cantilever: T = 2π√(mL³/3EI), RSA base shear = m·Sa", () => {
  const m = new FrameModel();
  m.addNode("A", 0, 0, 0);
  m.addNode("B", 0, 0, 4);
  m.addMember({ id: "C", i: "A", j: "B", section: col, material: conc });
  m.fix("A");
  const an = m.build();
  const masses = new Map<string, Vec6>([["B", [20, 20, 0, 0, 0, 0]]]);
  const modal = modalAnalysis(an, masses);
  const k = (3 * conc.E * col.Iy) / 64;
  near(modal.periods[0], 2 * Math.PI * Math.sqrt(20 / k));
  near(modal.massRatio.X[0] + modal.massRatio.X[1], 1);
  const sp = ec8Design({ agR: 0.2, ground: "C", q: 1.5 });
  const rsa = responseSpectrum(an, modal, { name: "EX", direction: "X", spectrum: sp });
  near(rsa.baseShear, 20 * sp.Sa(modal.periods[0]), 1e-6);
  near(rsa.reactions.get("A")![0], 20 * sp.Sa(modal.periods[0]), 1e-6);
  near(rsa.massRatio, 1);
  // drift of a single storey equals the top displacement × amplification
  const dr = storeyDrifts(an, rsa, { amplification: 0.5 * 1.5, limit: 0.005 });
  near(dr[0].driftX, rsa.disp.get("B")![0] * 0.75, 1e-6);
});

/** 2-storey shear building on rigid diaphragms with rotation-locked floors. */
function shearBuilding() {
  const m = new FrameModel();
  const pts: [string, number, number][] = [["1", 0, 0], ["2", 5, 0], ["3", 5, 5], ["4", 0, 5]];
  for (const [id, x, y] of pts) {
    m.addNode(`b${id}`, x, y, 0);
    m.fix(`b${id}`);
    for (const f of [1, 2]) {
      m.addNode(`f${f}_${id}`, x, y, 3 * f);
      m.addSupport({ node: `f${f}_${id}`, rx: true, ry: true });
      m.addMember({ id: `C${f}_${id}`, i: f === 1 ? `b${id}` : `f1_${id}`, j: `f${f}_${id}`, section: col, material: conc, kind: "column" });
    }
  }
  for (const f of [1, 2]) m.addDiaphragm({ id: `D${f}`, nodes: pts.map(([id]) => `f${f}_${id}`) });
  return m;
}

test("2-DOF shear building: ω² = (k/m)(3 ∓ √5)/2", () => {
  const an = shearBuilding().build();
  const mass = 10; // t per node, 40 t per floor
  const masses = new Map<string, Vec6>();
  for (const f of [1, 2]) for (const id of ["1", "2", "3", "4"]) masses.set(`f${f}_${id}`, [mass, mass, 0, 0, 0, 0]);
  const modal = modalAnalysis(an, masses);
  const k = (4 * 12 * conc.E * col.Iy) / 27; // storey stiffness
  const M = 40;
  const w1 = Math.sqrt(((k / M) * (3 - Math.sqrt(5))) / 2);
  const w2 = Math.sqrt(((k / M) * (3 + Math.sqrt(5))) / 2);
  const xModes = modal.omegas.filter((_, i) => modal.massRatio.X[i] > 1e-6);
  near(xModes[0], w1, 1e-6);
  near(xModes[1], w2, 1e-6);
  const sumX = modal.massRatio.X.reduce((a, b) => a + b, 0);
  near(sumX, 1, 1e-9);
  near(modal.totalMass.X, 80);
});

test("EC8 lateral force: storey forces ∝ z·m and sum to Fb; torsion case created", () => {
  const an = shearBuilding().build();
  const masses = new Map<string, Vec6>();
  for (const f of [1, 2]) for (const id of ["1", "2", "3", "4"]) masses.set(`f${f}_${id}`, [10, 10, 0, 0, 0, 0]);
  const sp = ec8Design({ agR: 0.15, ground: "C", q: 3.9 });
  const res = ec8LateralForce(an, masses, { name: "LFX", direction: "X", spectrum: sp, T1: 0.4 });
  near(res.baseShear, sp.Sa(0.4) * 80 * 1.0); // 2 storeys → λ = 1
  near(res.storeys[1].F / res.storeys[0].F, 2);
  assert.ok(res.torsionCase);
  const r = an.solve(res.loadCase);
  let V = 0;
  for (const R of r.reactions.values()) V += R[0];
  near(-V, res.baseShear, 1e-6);
});

test("ASCE 7 ELF: Cs limits and vertical distribution", () => {
  const an = shearBuilding().build();
  const masses = new Map<string, Vec6>();
  for (const f of [1, 2]) for (const id of ["1", "2", "3", "4"]) masses.set(`f${f}_${id}`, [10, 10, 0, 0, 0, 0]);
  const res = asce7ELF(an, masses, { name: "ELFX", direction: "X", SDS: 1.0, SD1: 0.6, S1: 0.65, TL: 8, R: 8, Ie: 1, Ct: 0.0466, x: 0.9 });
  const Ta = 0.0466 * Math.pow(6, 0.9);
  near(res.T, Ta);
  near(res.coefficient, 1.0 / 8);
  near(res.baseShear, (1.0 / 8) * 80 * G_ACC);
  near(res.storeys[1].F / res.storeys[0].F, 2); // k = 1 for T ≤ 0.5 s
});

test("mass from loads: UDL split to member ends", () => {
  const m = new FrameModel();
  m.addNode("A", 0, 0, 3);
  m.addNode("B", 6, 0, 3);
  m.addNode("a", 0, 0, 0);
  m.addNode("b", 6, 0, 0);
  m.addMember({ id: "B1", i: "A", j: "B", section: col, material: conc });
  m.addMember({ id: "C1", i: "a", j: "A", section: col, material: { ...conc, gamma: 0 } });
  m.addMember({ id: "C2", i: "b", j: "B", section: col, material: { ...conc, gamma: 0 } });
  m.fix("a");
  m.fix("b");
  const an = m.build();
  const ms = massesFromLoads(an, [{ loadCase: { name: "SDL", memberUDL: [{ member: "B1", w: [0, 0, -9.80665] }] }, factor: 1 }]);
  near(ms.get("A")![0], 3);
  near(ms.get("B")![1], 3);
});
