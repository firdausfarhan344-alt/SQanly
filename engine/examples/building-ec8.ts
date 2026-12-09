/**
 * End-to-end example: 3-storey RC frame, 2 × 2 bays, Eurocode workflow.
 *   gravity + imposed loads → seismic mass → modal → EC8 RSA (X, Y)
 *   → accidental torsion → EN 1990 combinations → beam & column design → drift
 *
 * Run:  npx tsx examples/building-ec8.ts
 */
import {
  FrameModel, designBeam, checkColumn, en1990Combinations, evaluateCombinations,
  massesFromLoads, modalAnalysis, modalTable, responseSpectrum, ec8Design, ec8LateralForce,
  storeyDrifts, rectBars, type LoadCase, type Section, type Material, type CaseResult,
} from "../src/index.js";

export function buildExample() {
  const conc: Material = { name: "C30/37", E: 33e6, G: 13.75e6, gamma: 25 };
  const rect = (b: number, h: number): Section => {
    const [a, c] = [Math.max(b, h), Math.min(b, h)];
    const J = a * c ** 3 * (1 / 3 - 0.21 * (c / a) * (1 - c ** 4 / (12 * a ** 4)));
    return { A: b * h, Iy: (b * h ** 3) / 12, Iz: (h * b ** 3) / 12, J };
  };
  // cracked stiffness: 50 % of gross for seismic analysis (EC8 §4.3.1(7))
  const crack = (s: Section): Section => ({ ...s, Iy: 0.5 * s.Iy, Iz: 0.5 * s.Iz });
  const COL = crack(rect(0.4, 0.4));
  const BEAM = crack(rect(0.3, 0.55));

  const xs = [0, 6, 12], ys = [0, 5, 10], H = 3.2, storeys = 3;
  const m = new FrameModel();
  const nid = (i: number, j: number, k: number) => `N${i}${j}${k}`;
  for (let k = 0; k <= storeys; k++)
    xs.forEach((x, i) => ys.forEach((y, j) => m.addNode(nid(i, j, k), x, y, k * H)));
  xs.forEach((_, i) => ys.forEach((_, j) => m.fix(nid(i, j, 0))));
  const beams: string[] = [];
  for (let k = 1; k <= storeys; k++) {
    xs.forEach((_, i) => ys.forEach((_, j) => {
      m.addMember({ id: `C${i}${j}${k}`, i: nid(i, j, k - 1), j: nid(i, j, k), section: COL, material: conc, kind: "column" });
      if (i < xs.length - 1) { m.addMember({ id: `BX${i}${j}${k}`, i: nid(i, j, k), j: nid(i + 1, j, k), section: BEAM, material: conc, kind: "beam" }); beams.push(`BX${i}${j}${k}`); }
      if (j < ys.length - 1) { m.addMember({ id: `BY${i}${j}${k}`, i: nid(i, j, k), j: nid(i, j + 1, k), section: BEAM, material: conc, kind: "beam" }); beams.push(`BY${i}${j}${k}`); }
    }));
    m.addDiaphragm({ id: `F${k}`, nodes: xs.flatMap((_, i) => ys.map((_, j) => nid(i, j, k))) });
  }

  // slab loads carried to beams as line loads (simplified tributary 2.5 m)
  const G: LoadCase = {
    name: "G", category: "G", selfWeight: { factor: 1 },
    memberUDL: beams.map((b) => ({ member: b, w: [0, 0, -(0.2 * 25 + 1.5) * 2.5] as [number, number, number] })),
  };
  const Q: LoadCase = {
    name: "Q", category: "Q", qCategory: "B",
    memberUDL: beams.map((b) => ({ member: b, w: [0, 0, -3.0 * 2.5] as [number, number, number] })),
  };
  return { model: m, G, Q, beams };
}

export function runExample(print = true) {
  const { model, G, Q } = buildExample();
  const an = model.build();
  const log = (...a: unknown[]) => print && console.log(...a);

  // seismic mass: G + ψ_E·Q, ψ_E = φ·ψ2 = 0.8 × 0.3
  const masses = massesFromLoads(an, [{ loadCase: G, factor: 1 }, { loadCase: Q, factor: 0.8 * 0.3 }]);
  const modal = modalAnalysis(an, masses);
  log("\nMODAL"); log(modalTable(modal).slice(0, 6).map((r) =>
    `  mode ${r.mode}: T=${r.T.toFixed(3)} s  UX=${(100 * r.UX).toFixed(1)}%  UY=${(100 * r.UY).toFixed(1)}%  ΣUX=${(100 * r.sumUX).toFixed(1)}%  ΣUY=${(100 * r.sumUY).toFixed(1)}%`).join("\n"));

  // EC8 design spectrum, Type 1, ground C, a_gR = 0.16 g, DCM frame q = 3.9
  const sp = ec8Design({ agR: 0.16, type: 1, ground: "C", q: 3.9 });
  const EX = responseSpectrum(an, modal, { name: "EX", direction: "X", spectrum: sp });
  const EY = responseSpectrum(an, modal, { name: "EY", direction: "Y", spectrum: sp });
  log(`\nRSA base shear: X = ${EX.baseShear.toFixed(1)} kN, Y = ${EY.baseShear.toFixed(1)} kN`);

  // accidental torsion companions from the lateral force distribution (e = 5 %)
  const lfX = ec8LateralForce(an, masses, { name: "LFX", direction: "X", spectrum: sp, modal });
  const lfY = ec8LateralForce(an, masses, { name: "LFY", direction: "Y", spectrum: sp, modal });
  log(`Lateral force method: Fb,X = ${lfX.baseShear.toFixed(1)} kN (T1 = ${lfX.T.toFixed(3)} s)`);
  const tX = { ...lfX.torsionCase!, name: "EX_T" }, tY = { ...lfY.torsionCase!, name: "EY_T" };

  const eCases: LoadCase[] = [
    { name: "EX", category: "E", direction: "X" }, { name: "EY", category: "E", direction: "Y" }, tX, tY,
  ];
  const combos = en1990Combinations([G, Q, ...eCases]);
  const uls = combos.filter((c) => c.type === "ULS" || c.type === "SEISMIC");
  const results: CaseResult[] = evaluateCombinations(an, [G, Q, tX, tY], uls, new Map([["EX", EX], ["EY", EY]]));
  log(`\n${combos.length} combinations generated (${uls.length} ULS + seismic)`);

  const params = { fck: 30, fyk: 500 };
  const beam = designBeam("BX011", results, { b: 300, h: 550, dTop: 50, dBottom: 50 }, { code: "EC2", params });
  log("\nBEAM BX011 (EC2) — required steel");
  for (const s of [beam[0], beam[5], beam[10]])
    log(`  x=${s.x.toFixed(2)} m  M+=${s.Msag.toFixed(1)}  M-=${s.Mhog.toFixed(1)} kN·m  V=${s.V.toFixed(1)} kN  As,bot=${s.AsBottom.toFixed(0)}  As,top=${s.AsTop.toFixed(0)} mm²  Asw/s=${s.linksPerMm.toFixed(3)} mm²/mm`);

  const colSec = { b: 400, h: 400, bars: rectBars(400, 400, 55, 3, 3, 20) };
  const col = checkColumn("C111", results, colSec, { code: "EC2", params });
  log(`\nCOLUMN C111 (EC2, 8T20): utilisation ${col.utilization.toFixed(3)} under ${col.governingCombination.split(":")[0]}`);

  // EC8 drift: d_r·ν ≤ 0.005h (brittle non-structural), q_d = q, ν = 0.5
  const drX = storeyDrifts(an, EX, { amplification: 3.9 * 0.5, limit: 0.005 });
  log("\nDRIFT (EX)"); for (const d of drX) log(`  z ${d.zBottom.toFixed(1)}–${d.zTop.toFixed(1)} m: ${(1000 * d.driftX).toFixed(2)} mm, ratio ${d.ratioX.toFixed(5)} ${d.ok ? "OK" : "NG"}`);
  return { an, modal, EX, EY, results, beam, col, drX, lfX };
}

if (process.argv[1]?.endsWith("building-ec8.ts")) runExample(true);
