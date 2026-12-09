/**
 * Drives member design from analysis results (one CaseResult per ULS /
 * seismic combination). Beams: depth along local z, width along local y.
 */
import type { CaseResult } from "../analysis/frame3d.js";
import { aciBeamFlexure, aciBeamShear, aciColumn, type ACIParams } from "./aci318.js";
import { ec2BeamFlexure, ec2Column, ec2Shear, type EC2Params } from "./ec2.js";
import { bs8110Column, type BS8110Params } from "./bs8110.js";
import { designActions, type RectRC } from "./section.js";

export type DesignCode = { code: "EC2"; params: EC2Params } | { code: "ACI318"; params: ACIParams };
export type ColumnCode = DesignCode | { code: "BS8110"; params: BS8110Params };

export interface BeamSection {
  b: number;
  h: number;
  /** cover to centroid of tension / compression steel, mm */
  dTop: number;
  dBottom: number;
}

export interface BeamStationDesign {
  x: number;
  /** sagging (bottom tension) and hogging (top tension) moments, kN·m, with governing combination */
  Msag: number;
  Mhog: number;
  sagBy: string;
  hogBy: string;
  V: number;
  vBy: string;
  N: number;
  /** required steel, mm² */
  AsBottom: number;
  AsTop: number;
  /** links, mm²/mm */
  linksPerMm: number;
  ok: boolean;
  notes: string[];
}

export function designBeam(memberId: string, results: CaseResult[], sec: BeamSection, design: DesignCode): BeamStationDesign[] {
  const st0 = results[0].stations.get(memberId);
  if (!st0) throw new Error(`no results for member ${memberId}`);
  return st0.x.map((x, p) => {
    let Msag = 0, Mhog = 0, V = 0, N = 0, sagBy = "", hogBy = "", vBy = "";
    for (const r of results) {
      const s = r.stations.get(memberId)!;
      const My = s.My[p];
      if (-My > Msag) { Msag = -My; sagBy = r.name; }
      if (My > Mhog) { Mhog = My; hogBy = r.name; }
      if (Math.abs(s.Vz[p]) > V) { V = Math.abs(s.Vz[p]); vBy = r.name; N = -s.N[p]; }
    }
    const dBot = sec.h - sec.dBottom, dTop = sec.h - sec.dTop;
    const notes: string[] = [];
    let AsBottom = 0, AsTop = 0, links = 0, ok = true;
    if (design.code === "EC2") {
      const fs = ec2BeamFlexure({ b: sec.b, h: sec.h, d: dBot, d2: sec.dTop, MEd_kNm: Msag, params: design.params });
      const fh = ec2BeamFlexure({ b: sec.b, h: sec.h, d: dTop, d2: sec.dBottom, MEd_kNm: Mhog, params: design.params });
      AsBottom = Math.max(Msag > 0 ? fs.As : 0, fh.As2);
      AsTop = Math.max(Mhog > 0 ? fh.As : 0, fs.As2);
      const sh = ec2Shear({ bw: sec.b, d: Math.min(dBot, dTop), VEd_kN: V, Asl: Math.max(AsBottom, AsTop), NEd_kN: N, Ac: sec.b * sec.h, params: design.params });
      links = sh.AswPerS;
      ok = fs.ok && fh.ok && sh.ok;
      notes.push(...fs.notes.map((n) => `sag: ${n}`), ...fh.notes.map((n) => `hog: ${n}`), ...sh.notes);
    } else {
      const fs = aciBeamFlexure({ b: sec.b, h: sec.h, d: dBot, d2: sec.dTop, Mu_kNm: Msag, params: design.params });
      const fh = aciBeamFlexure({ b: sec.b, h: sec.h, d: dTop, d2: sec.dBottom, Mu_kNm: Mhog, params: design.params });
      AsBottom = Math.max(Msag > 0 ? fs.As : 0, fh.As2);
      AsTop = Math.max(Mhog > 0 ? fh.As : 0, fs.As2);
      const sh = aciBeamShear({ bw: sec.b, d: Math.min(dBot, dTop), h: sec.h, Vu_kN: V, As: Math.max(AsBottom, AsTop), Nu_kN: N, params: design.params });
      links = sh.AvPerS;
      ok = fs.ok && fh.ok && sh.ok;
      notes.push(...fs.notes.map((n) => `sag: ${n}`), ...fh.notes.map((n) => `hog: ${n}`), ...sh.notes);
    }
    return { x, Msag, Mhog, sagBy, hogBy, V, vBy, N, AsBottom, AsTop, linksPerMm: links, ok, notes };
  });
}

export interface ColumnCheck {
  utilization: number;
  governingCombination: string;
  /** station position along the member, m */
  x: number;
  N_kN: number;
  M1_kNm: number;
  M2_kNm: number;
  ok: boolean;
  notes: string[];
}

/** Check a column (or wall pier) at both ends for every combination. Section z ≡ member local z. */
export function checkColumn(memberId: string, results: CaseResult[], section: RectRC, design: ColumnCode): ColumnCheck {
  let worst: ColumnCheck | undefined;
  for (const r of results) {
    const s = r.stations.get(memberId);
    if (!s) throw new Error(`no results for member ${memberId}`);
    for (const p of [0, s.x.length - 1]) {
      const q = designActions(s.N[p], s.My[p], s.Mz[p]);
      const N = q.N / 1e3, M1 = q.M1 / 1e6, M2 = q.M2 / 1e6;
      const res =
        design.code === "EC2"
          ? ec2Column({ section, NEd_kN: N, M1_kNm: M1, M2_kNm: M2, params: design.params })
          : design.code === "BS8110"
            ? bs8110Column({ section, N_kN: N, M1_kNm: M1, M2_kNm: M2, params: design.params })
            : aciColumn({ section, Pu_kN: N, M1_kNm: M1, M2_kNm: M2, params: design.params });
      if (!worst || res.utilization > worst.utilization)
        worst = { utilization: res.utilization, governingCombination: r.name, x: s.x[p], N_kN: N, M1_kNm: M1, M2_kNm: M2, ok: res.ok, notes: res.notes };
    }
  }
  return worst!;
}
