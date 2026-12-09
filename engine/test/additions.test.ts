/** Tests for the features added when the engine was merged into STAnly. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { FrameModel, bs8110Column, ec2Column, rectBars, massesFromLoads, type Section, type Material } from "../src/index.js";

const near = (a: number, b: number, rel = 1e-6, abs = 1e-9, msg = "") =>
  assert.ok(Math.abs(a - b) <= Math.max(abs, rel * Math.abs(b)), `${msg} expected ${b}, got ${a}`);
const conc: Material = { E: 30e6, G: 12.5e6 };
const sec: Section = { A: 0.15, Iy: 0.003125, Iz: 0.001, J: 0.002 };

function simpleBeam(L = 6) {
  const m = new FrameModel();
  m.addNode("A", 0, 0, 0); m.addNode("B", L, 0, 0);
  m.addMember({ id: "AB", i: "A", j: "B", section: sec, material: conc });
  m.addSupport({ node: "A", ux: true, uy: true, uz: true, rx: true });
  m.addSupport({ node: "B", uy: true, uz: true });
  return m.build({ nStations: 61 });
}

test("linear load over the full span with wa = wb equals a UDL", () => {
  const an = simpleBeam();
  const a = an.solve({ name: "lin", memberLinear: [{ member: "AB", a: 0, b: 6, wa: [0, 0, -10], wb: [0, 0, -10] }] });
  const b = an.solve({ name: "udl", memberUDL: [{ member: "AB", w: [0, 0, -10] }] });
  a.stations.get("AB")!.My.forEach((v, k) => near(v, b.stations.get("AB")!.My[k], 1e-9, 1e-9));
  near(a.reactions.get("A")![2], 30, 1e-9);
});

test("triangular load on a simple span: Mmax = wL²/(9√3), reactions wL/6 and wL/3", () => {
  const L = 6, w = 12;
  const an = simpleBeam(L);
  const r = an.solve({ name: "tri", memberLinear: [{ member: "AB", a: 0, b: L, wa: [0, 0, 0], wb: [0, 0, -w] }] });
  near(r.reactions.get("A")![2], (w * L) / 6, 1e-9);
  near(r.reactions.get("B")![2], (w * L) / 3, 1e-9);
  const Mmax = Math.max(...r.stations.get("AB")!.My.map((v) => -v));
  near(Mmax, (w * L * L) / (9 * Math.sqrt(3)), 2e-4); // station grid ≈ 0.1 m
});

test("partial trapezoid on a fixed-fixed beam matches many point loads", () => {
  const m = new FrameModel();
  m.addNode("A", 0, 0, 0); m.addNode("B", 5, 0, 0);
  m.addMember({ id: "AB", i: "A", j: "B", section: sec, material: conc });
  m.fix("A"); m.fix("B");
  const an = m.build();
  const lin = an.solve({ name: "lin", memberLinear: [{ member: "AB", a: 1, b: 4, wa: [0, 0, -4], wb: [0, 0, -10] }] });
  const n = 3000, pts = Array.from({ length: n }, (_, i) => {
    const t = (i + 0.5) / n, x = 1 + 3 * t;
    return { member: "AB", a: x, P: [0, 0, -(4 + 6 * t) * (3 / n)] as [number, number, number] };
  });
  const pl = an.solve({ name: "pts", memberPoint: pts });
  near(lin.reactions.get("A")![4], pl.reactions.get("A")![4], 1e-5);
  near(lin.reactions.get("B")![2], pl.reactions.get("B")![2], 1e-5);
  near(lin.reactions.get("A")![2] + lin.reactions.get("B")![2], 3 * 7, 1e-9);
});

test("seismic mass from a linear load keeps the total weight", () => {
  const an = simpleBeam();
  const ms = massesFromLoads(an, [{ loadCase: { name: "G", memberLinear: [{ member: "AB", a: 1, b: 5, wa: [0, 0, -2], wb: [0, 0, -6] }] }, factor: 1 }]);
  const total = [...ms.values()].reduce((s, m) => s + m[0], 0) * 9.80665;
  near(total, 16, 1e-9);
});

test("BS 8110 column: axial limit N_uz and minimum eccentricity about one axis at a time", () => {
  const s = { b: 300, h: 300, bars: rectBars(300, 300, 50, 2, 2, 20) };
  const As = 4 * Math.PI * 100;
  const Nuz = 0.45 * 30 * (90000 - As) + (460 / 1.05) * As;
  const r = bs8110Column({ section: s, N_kN: Nuz / 1e3 * 1.01, M1_kNm: 0, M2_kNm: 0, params: { fcu: 30, fy: 460 } });
  assert.equal(r.ok, false);
  near(r.NRdMax, Nuz, 1e-9);
  const q = bs8110Column({ section: s, N_kN: 800, M1_kNm: 0, M2_kNm: 0, params: { fcu: 30, fy: 460 } });
  // e_min = min(0.05·300, 20) = 15 mm about ONE axis only
  near(Math.hypot(q.M1Used_kNm, q.M2Used_kNm), 800 * 0.015, 1e-9);
});

test("EC2 column: e0 applied about one axis at a time, not both", () => {
  const s = { b: 400, h: 400, bars: rectBars(400, 400, 55, 3, 3, 20) };
  const r = ec2Column({ section: s, NEd_kN: 2000, M1_kNm: 0, M2_kNm: 0, params: { fck: 30, fyk: 500 } });
  near(Math.hypot(r.M1Used_kNm, r.M2Used_kNm), 2000 * 0.02, 1e-9);
});
