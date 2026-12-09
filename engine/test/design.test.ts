import { test } from "node:test";
import assert from "node:assert/strict";
import { ec2BeamFlexure, ec2Column, ec2Shear, ec2Derived, ec2Wall } from "../src/design/ec2.js";
import { aciBeamFlexure, aciBeamShear, aciColumn, aciWall, beta1, phiFlexureAxial } from "../src/design/aci318.js";
import { barArea, rectBars, wallBars, type RectRC } from "../src/design/section.js";

const near = (a: number, b: number, rel = 1e-3, abs = 1e-6) =>
  assert.ok(Math.abs(a - b) <= Math.max(abs, rel * Math.abs(b)), `expected ${b}, got ${a}`);

const ec2 = { fck: 30, fyk: 500 };

test("EC2 beam flexure matches the textbook lever-arm method (αcc = 0.85)", () => {
  const r = ec2BeamFlexure({ b: 300, h: 500, d: 450, d2: 50, MEd_kNm: 150, params: { ...ec2, alphaCC: 0.85 } });
  const K = 150e6 / (300 * 450 ** 2 * 30);
  const z = 450 * (0.5 + Math.sqrt(0.25 - K / 1.134));
  near(r.z, z, 1e-3);
  near(r.As, 150e6 / ((500 / 1.15) * z), 2e-3);
  assert.equal(r.As2, 0);
});

test("EC2 beam flexure: compression steel above x/d = 0.45", () => {
  const r = ec2BeamFlexure({ b: 250, h: 450, d: 400, d2: 50, MEd_kNm: 330, params: ec2 });
  assert.ok(r.As2 > 0);
  // equilibrium: Cc + Cs = T at x = 0.45d
  const k = ec2Derived(ec2);
  const x = 0.45 * 400;
  const Cc = k.fcd * 250 * 0.8 * x;
  const fsc = Math.min(k.fyd, k.Es * (0.0035 * (x - 50)) / x) - k.fcd;
  near(r.As * k.fyd, Cc + r.As2 * fsc, 1e-6);
  const M = Cc * (400 - 0.4 * x) + r.As2 * fsc * 350;
  near(M, 330e6, 1e-6);
});

test("EC2 shear: V_Rd,c, cot θ = 2.5 and minimum links", () => {
  const r = ec2Shear({ bw: 300, d: 450, VEd_kN: 100, Asl: 1000, params: ec2 });
  const k = 1 + Math.sqrt(200 / 450);
  near(r.VRdc_kN, ((0.18 / 1.5) * k * Math.cbrt(100 * (1000 / (300 * 450)) * 30) * 300 * 450) / 1e3);
  near(r.cotTheta, 2.5);
  near(r.AswPerS, ((0.08 * Math.sqrt(30)) / 500) * 300); // minimum governs (0.227 < 0.263)
  const big = ec2Shear({ bw: 300, d: 450, VEd_kN: 400, Asl: 1000, params: ec2 });
  near(big.AswPerS, 400e3 / (405 * (500 / 1.15) * big.cotTheta));
  assert.ok(big.cotTheta <= 2.5 && big.cotTheta >= 1);
});

test("section engine: singly reinforced section at N = 0 equals hand calculation", () => {
  const sec: RectRC = { b: 300, h: 500, bars: [-100, 0, 100].map((y) => ({ y, z: -200, area: barArea(20) })) };
  const r = ec2Column({ section: sec, NEd_kN: 0, M1_kNm: 100, M2_kNm: 0, params: ec2, minimumEccentricity: false });
  const As = 3 * barArea(20), fyd = 500 / 1.15;
  const lx = (As * fyd) / (20 * 300);
  const MRd = As * fyd * (250 - lx / 2 + 200) - 0; // about centroid: T at z=-200, C at z = 250 - λx/2
  near(r.MRd, MRd, 3e-3);
  near(r.utilization, 100e6 / MRd, 3e-3);
});

test("square column: symmetric capacity and axial limit", () => {
  const sec: RectRC = { b: 400, h: 400, bars: rectBars(400, 400, 50, 3, 3, 20) };
  assert.equal(sec.bars.length, 8);
  const a = ec2Column({ section: sec, NEd_kN: 1500, M1_kNm: 120, M2_kNm: 0, params: ec2 });
  const b = ec2Column({ section: sec, NEd_kN: 1500, M1_kNm: 0, M2_kNm: 120, params: ec2 });
  near(a.utilization, b.utilization, 5e-3);
  const k = ec2Derived(ec2);
  const As = 8 * barArea(20);
  near(a.NRdMax, k.fcd * (160000 - As) + As * 400);
  // biaxial at 45° is weaker than the same resultant moment uniaxially
  const c = ec2Column({ section: sec, NEd_kN: 1500, M1_kNm: 120 / Math.SQRT2, M2_kNm: 120 / Math.SQRT2, params: ec2 });
  assert.ok(c.utilization > a.utilization);
  const over = ec2Column({ section: sec, NEd_kN: 6000, M1_kNm: 0, M2_kNm: 0, params: ec2 });
  assert.equal(over.ok, false);
});

test("ACI 318 beam flexure and shear", () => {
  const p = { fc: 28, fy: 420 };
  near(beta1(28), 0.85);
  near(beta1(41), 0.85 - (0.05 * 13) / 7);
  const f = aciBeamFlexure({ b: 300, h: 500, d: 450, d2: 60, Mu_kNm: 200, params: p });
  const a = (f.As * 420) / (0.85 * 28 * 300);
  near(0.9 * f.As * 420 * (450 - a / 2), 200e6, 1e-6);
  assert.ok(f.epsT > 0.005);
  const s = aciBeamShear({ bw: 300, d: 450, Vu_kN: 150, As: f.As, params: p });
  const Vc = 0.17 * Math.sqrt(28) * 300 * 450;
  near(s.Vc_kN, Vc / 1e3);
  near(s.AvPerS, (150e3 / 0.75 - Vc) / (420 * 450));
});

test("ACI column: φ = 0.9 in pure bending, 0.65 compression-controlled, 0.80φP0 cap", () => {
  const p = { fc: 28, fy: 420 };
  near(phiFlexureAxial(0.01, p), 0.9);
  near(phiFlexureAxial(0.001, p), 0.65);
  const sec: RectRC = { b: 300, h: 500, bars: [-100, 0, 100].map((y) => ({ y, z: -200, area: barArea(20) })) };
  const r = aciColumn({ section: sec, Pu_kN: 0, M1_kNm: 100, M2_kNm: 0, params: p });
  const As = 3 * barArea(20);
  const a = (As * 420) / (0.85 * 28 * 300);
  near(r.MRd, 0.9 * As * 420 * (450 - a / 2), 3e-3);
  const sq: RectRC = { b: 400, h: 400, bars: rectBars(400, 400, 60, 3, 3, 25) };
  const Ast = 8 * barArea(25);
  const P0 = 0.85 * 28 * (160000 - Ast) + 420 * Ast;
  const c = aciColumn({ section: sq, Pu_kN: 0, M1_kNm: 0, M2_kNm: 0, params: p });
  near(c.NRdMax, 0.8 * 0.65 * P0);
});

test("walls: EC2 and ACI in-plane checks run and respond to shear reinforcement", () => {
  const bars = wallBars(200, 3000, 50, 200, 12);
  const w1 = ec2Wall({ t: 200, lw: 3000, bars, NEd_kN: 1200, MEd_kNm: 1500, VEd_kN: 300, rhoH: 0.0025, params: ec2 });
  assert.ok(w1.flexure.utilization > 0 && w1.flexure.utilization < 1);
  const w2 = aciWall({ t: 200, lw: 3000, hw: 9000, bars, Pu_kN: 1200, Mu_kNm: 1500, Vu_kN: 300, rhoT: 0.0025, params: { fc: 28, fy: 420 } });
  const Acv = 200 * 3000;
  near(w2.phiVn_kN, (0.75 * Acv * (0.17 * Math.sqrt(28) + 0.0025 * 420)) / 1e3);
  assert.ok(w2.ok);
});
