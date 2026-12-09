import { test } from "node:test";
import assert from "node:assert/strict";
import { FrameModel } from "../src/analysis/frame3d.js";
import type { Material, Section } from "../src/types.js";

const near = (a: number, b: number, rel = 1e-6, abs = 1e-9) =>
  assert.ok(Math.abs(a - b) <= Math.max(abs, rel * Math.abs(b)), `expected ${b}, got ${a}`);

const conc: Material = { E: 30e6, G: 12.5e6, gamma: 25 };
// 300 x 500 rectangular: depth along local z
const b = 0.3, h = 0.5;
const rect: Section = { A: b * h, Iy: (b * h ** 3) / 12, Iz: (h * b ** 3) / 12, J: 0.0028 };

test("cantilever tip load: δ = PL³/3EI, M = PL", () => {
  const m = new FrameModel();
  m.addNode("A", 0, 0, 0);
  m.addNode("B", 3, 0, 0);
  m.addMember({ id: "C1", i: "A", j: "B", section: rect, material: conc });
  m.fix("A");
  const r = m.build().solve({ name: "P", nodal: [{ node: "B", F: [0, 0, -10, 0, 0, 0] }] });
  near(r.disp.get("B")![2], (-10 * 27) / (3 * conc.E * rect.Iy));
  // weak axis load
  const r2 = m.build().solve({ name: "Py", nodal: [{ node: "B", F: [0, 10, 0, 0, 0, 0] }] });
  near(r2.disp.get("B")![1], (10 * 27) / (3 * conc.E * rect.Iz));
  const R = r.reactions.get("A")!;
  near(R[2], 10);
  near(R[4], -30); // reaction moment about +Y resisting downward tip load at +X
  // hogging at root: tension at top (+z): My > 0 in vector convention
  near(r.stations.get("C1")!.My[0], 30);
  near(r.stations.get("C1")!.My.at(-1)!, 0, 1e-6, 1e-9);
});

test("fixed–fixed beam UDL: wL²/12 ends, wL²/24 midspan", () => {
  const m = new FrameModel();
  m.addNode("A", 0, 0, 0);
  m.addNode("B", 6, 0, 0);
  m.addMember({ id: "B1", i: "A", j: "B", section: rect, material: conc });
  m.fix("A");
  m.fix("B");
  const w = 10, L = 6;
  const r = m.build().solve({ name: "UDL", memberUDL: [{ member: "B1", w: [0, 0, -w] }] });
  const s = r.stations.get("B1")!;
  near(s.My[0], (w * L * L) / 12); // hogging
  near(s.My[5], -(w * L * L) / 24); // sagging at midspan (station 5 of 11)
  near(s.My[10], (w * L * L) / 12);
  near(s.Vz[0], -(w * L) / 2); // vector convention: force on +x cut face of the left part
  near(r.reactions.get("A")![2] + r.reactions.get("B")![2], w * L);
});

test("simply supported via end releases: wL²/8 and 5wL⁴/384EI", () => {
  const m = new FrameModel();
  m.addNode("A", 0, 0, 0);
  m.addNode("M", 3, 0, 0);
  m.addNode("B", 6, 0, 0);
  const rel = { My: true };
  m.addMember({ id: "L1", i: "A", j: "M", section: rect, material: conc, releases: { i: rel } });
  m.addMember({ id: "L2", i: "M", j: "B", section: rect, material: conc, releases: { j: rel } });
  m.fix("A");
  m.fix("B");
  const r = m.build().solve({ name: "UDL", memberUDL: [{ member: "L1", w: [0, 0, -10] }, { member: "L2", w: [0, 0, -10] }] });
  near(r.stations.get("L1")!.My.at(-1)!, -45);
  near(r.disp.get("M")![2], (-5 * 10 * 6 ** 4) / (384 * conc.E * rect.Iy));
  near(r.stations.get("L1")!.My[0], 0, 1e-6, 1e-8);
});

test("point load on member: M = Pab/L under the load (pinned beam)", () => {
  const m = new FrameModel();
  m.addNode("A", 0, 0, 0);
  m.addNode("B", 5, 0, 0);
  m.addMember({ id: "B1", i: "A", j: "B", section: rect, material: conc, releases: { i: { My: true }, j: { My: true } } });
  m.fix("A");
  m.fix("B");
  const m2 = m.build({ nStations: 6 }); // stations at 0,1,2,3,4,5 m
  const r = m2.solve({ name: "P", memberPoint: [{ member: "B1", P: [0, 0, -20], a: 2 }] });
  near(r.stations.get("B1")!.My[2], -(20 * 2 * 3) / 5);
  near(r.reactions.get("A")![2], (20 * 3) / 5);
});

test("self weight and inclined member equilibrium", () => {
  const m = new FrameModel();
  m.addNode("A", 0, 0, 0);
  m.addNode("B", 4, 3, 2);
  m.addMember({ id: "X", i: "A", j: "B", section: rect, material: conc });
  m.fix("A");
  const r = m.build().solve({ name: "SW", selfWeight: { factor: 1 } });
  const L = Math.hypot(4, 3, 2);
  near(r.reactions.get("A")![2], 25 * rect.A * L);
  // moment about X axis from weight acting at centroid (y = 1.5)
  near(r.reactions.get("A")![3], 25 * rect.A * L * 1.5);
});

test("rigid diaphragm: symmetric 4-column floor, lateral load at centre gives equal column shears and no twist", () => {
  const m = new FrameModel();
  const col: Section = { A: 0.16, Iy: 0.4 ** 4 / 12, Iz: 0.4 ** 4 / 12, J: 0.0036 };
  const pts: [string, number, number][] = [["1", 0, 0], ["2", 6, 0], ["3", 6, 5], ["4", 0, 5]];
  for (const [id, x, y] of pts) {
    m.addNode(`b${id}`, x, y, 0);
    m.addNode(`t${id}`, x, y, 3);
    m.addMember({ id: `C${id}`, i: `b${id}`, j: `t${id}`, section: col, material: conc });
    m.fix(`b${id}`);
  }
  m.addDiaphragm({ id: "F1", nodes: pts.map(([id]) => `t${id}`) });
  const an = m.build();
  const master = an.diaphragmMaster.get("F1")!;
  const r = an.solve({ name: "EX", nodal: [{ node: master, F: [100, 0, 0, 0, 0, 0] }] });
  const shears = pts.map(([id]) => r.reactions.get(`b${id}`)![0]);
  shears.forEach((v) => near(v, -25));
  near(r.disp.get(master)![5], 0, 1e-6, 1e-12);
  // no beams, so the diaphragm does not restrain top rotations: cantilever columns, δ = V h³ / 3EI
  near(r.disp.get("t1")![0], (25 * 27) / (3 * conc.E * col.Iy));
});

test("mechanism is reported with node and DOF", () => {
  const m = new FrameModel();
  m.addNode("A", 0, 0, 0);
  m.addNode("B", 3, 0, 0);
  m.addMember({ id: "B1", i: "A", j: "B", section: rect, material: conc });
  m.pin("A");
  assert.throws(() => m.build(), /singular|mechanism/);
});
