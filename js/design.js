/* SQanly – reinforced concrete design to BS 8110-1:1997 or EN 1992-1-1 (EC2).
 * Beams: flexure (singly/doubly reinforced, rectangular section), shear links, span/depth deflection.
 * Columns: short braced column under axial load (nominal eccentricity), slenderness flag.
 * Slabs: simply supported one-way / two-way (BS 8110 Table 3.13 coefficients).
 * All results are indicative and must be checked by a qualified engineer.
 */
(function (root) {
  'use strict';
  const SQ = (root.SQ = root.SQ || {});
  const M = SQ.model;

  const BARS = [10, 12, 16, 20, 25, 32];
  const area = (d) => (Math.PI * d * d) / 4;
  const r1 = (x) => Math.round(x * 10) / 10;

  function materials(st) {
    const g = M.GRADES.find((x) => x.name === st.grade) || M.GRADES[1];
    return { fcu: g.fcu, fck: g.fck, fy: +st.fy, fyv: +st.fyv };
  }
  const barMark = (fy) => (fy <= 250 ? 'R' : 'T');

  // ------------------------------------------------------------ flexure
  function flexure(Mknm, b, d, d2, mat, code) {
    const Mn = Math.abs(Mknm) * 1e6;
    let K, Kp, z, As, Asc = 0;
    if (code === 'EC2') {
      const f = mat.fck;
      K = Mn / (b * d * d * f); Kp = 0.167;
      if (K <= Kp) {
        z = Math.min(0.95 * d, (d / 2) * (1 + Math.sqrt(1 - 3.53 * K)));
        As = Mn / (0.87 * mat.fy * z);
      } else {
        z = (d / 2) * (1 + Math.sqrt(1 - 3.53 * Kp));
        Asc = ((K - Kp) * f * b * d * d) / (0.87 * mat.fy * (d - d2));
        As = (Kp * f * b * d * d) / (0.87 * mat.fy * z) + Asc;
      }
    } else {
      const f = mat.fcu;
      K = Mn / (b * d * d * f); Kp = 0.156;
      if (K <= Kp) {
        z = Math.min(0.95 * d, d * (0.5 + Math.sqrt(0.25 - K / 0.9)));
        As = Mn / (0.95 * mat.fy * z);
      } else {
        z = d * (0.5 + Math.sqrt(0.25 - Kp / 0.9));
        Asc = ((K - Kp) * f * b * d * d) / (0.95 * mat.fy * (d - d2));
        As = (Kp * f * b * d * d) / (0.95 * mat.fy * z) + Asc;
      }
    }
    return { M: Math.abs(Mknm), K, Kp, z, As, Asc, doubly: Asc > 0 };
  }

  function minSteel(b, h, d, mat, code) {
    if (code === 'EC2') {
      const fctm = 0.3 * Math.pow(mat.fck, 2 / 3);
      return Math.max((0.26 * fctm * b * d) / mat.fy, 0.0013 * b * d);
    }
    return (mat.fy <= 250 ? 0.0024 : 0.0013) * b * h;
  }

  /** Choose n bars of one diameter that fit the web; up to two layers. */
  function selectBars(Areq, b, st, opts = {}) {
    const dias = opts.dias || [12, 16, 20, 25, 32];
    const minN = opts.minBars || 2;
    const cands = [];
    for (const dia of dias) {
      const gap = Math.max(dia, st.aggSize + 5);
      const clear = b - 2 * (st.cover + st.linkDia);
      const perLayer = Math.max(2, Math.floor((clear + gap) / (dia + gap)));
      const n = Math.max(minN, Math.ceil(Areq / area(dia)));
      const layers = Math.ceil(n / perLayer);
      if (layers > 2) continue;
      const A = n * area(dia);
      cands.push({ n, dia, area: A, layers, score: A * (1 + 0.03 * n) * (layers > 1 ? 1.15 : 1) });
    }
    if (!cands.length) return { n: 0, dia: 0, area: 0, layers: 0, text: 'N/A', fail: true };
    cands.sort((a, b) => a.score - b.score);
    const c = cands[0];
    c.text = `${c.n}${barMark(st.fy)}${c.dia}`;
    return c;
  }

  // ------------------------------------------------------------ shear
  function shear(Vkn, b, d, AsProv, mat, st, code) {
    const V = Vkn * 1e3;
    const out = { V: Vkn, ok: true, notes: [] };
    const tryLinks = (needAswSv) => {
      for (const dia of [st.linkDia, 10, 12].filter((x, i, a) => a.indexOf(x) === i && x >= st.linkDia)) {
        const Asv = 2 * area(dia);
        let sv = needAswSv > 0 ? Asv / needAswSv : Infinity;
        sv = Math.min(sv, 0.75 * d, 300);
        sv = Math.floor(sv / 25) * 25;
        if (sv >= 100) return { dia, sv, Asv, text: `${barMark(mat.fyv)}${dia}-${sv}` };
      }
      return null;
    };
    if (code === 'EC2') {
      const fck = mat.fck, z = 0.9 * d;
      const k = Math.min(2, 1 + Math.sqrt(200 / d));
      const rho = Math.min(0.02, AsProv / (b * d));
      const vmin = 0.035 * Math.pow(k, 1.5) * Math.sqrt(fck);
      const VRdc = Math.max(0.12 * k * Math.pow(100 * rho * fck, 1 / 3), vmin) * b * d;
      const nu1 = 0.6 * (1 - fck / 250), fcd = 0.567 * fck;
      const VRdmax = (cot) => (b * z * nu1 * fcd) / (cot + 1 / cot);
      let cot = 2.5;
      if (V > VRdmax(2.5)) {
        if (V > VRdmax(1.0)) { out.ok = false; out.notes.push('Shear exceeds VRd,max – increase section.'); cot = 1; }
        else cot = 1 / Math.tan(0.5 * Math.asin(V / (0.5 * b * z * nu1 * fcd)));
      }
      const fywd = 0.87 * mat.fyv;
      const minAs = (0.08 * Math.sqrt(fck) * b) / mat.fyv;
      const need = V <= VRdc ? minAs : Math.max(minAs, V / (z * fywd * cot));
      Object.assign(out, { v: V / (b * d), vc: VRdc / (b * d), VRdc: VRdc / 1e3, cot, AsvSv: need });
      out.links = tryLinks(need);
    } else {
      const fcu = Math.min(mat.fcu, 40);
      const v = V / (b * d), vmax = Math.min(0.8 * Math.sqrt(mat.fcu), 5);
      const p = Math.min(3, Math.max(0.15, (100 * AsProv) / (b * d)));
      const vc = (0.79 * Math.cbrt(p) * Math.pow(Math.max(1, 400 / d), 0.25) * Math.cbrt(fcu / 25)) / 1.25;
      let need;
      if (v > vmax) { out.ok = false; out.notes.push(`v = ${v.toFixed(2)} > vmax ${vmax.toFixed(2)} N/mm² – increase section.`); need = (b * (v - vc)) / (0.95 * mat.fyv); }
      else if (v <= vc + 0.4) need = (0.4 * b) / (0.95 * mat.fyv);
      else need = (b * (v - vc)) / (0.95 * mat.fyv);
      Object.assign(out, { v, vc, vmax, AsvSv: need });
      out.links = tryLinks(need);
    }
    if (!out.links) { out.ok = false; out.notes.push('Links closer than 100 mm required – increase section.'); out.links = { text: 'FAIL' }; }
    return out;
  }

  // ------------------------------------------------------------ deflection
  function deflection(spanM, d, b, region, nAdj, AsReq, AsProv, AscProv, Msag, mat, code) {
    const ratio = (spanM * 1000) / d;
    let allow, basic, mf = 1;
    if (code === 'EC2') {
      const K = region.type === 'cantilever' ? 0.4 : nAdj === 0 ? 1.0 : nAdj === 1 ? 1.3 : 1.5;
      const fck = mat.fck, rho0 = Math.sqrt(fck) / 1000;
      const rho = Math.max(AsReq / (b * d), 0.003), rhoc = Math.min(AscProv / (b * d), rho / 2); // floor ρ at 0.3% (lowest tabulated ratio)
      basic = rho <= rho0
        ? K * (11 + (1.5 * Math.sqrt(fck) * rho0) / rho + 3.2 * Math.sqrt(fck) * Math.pow(Math.max(0, rho0 / rho - 1), 1.5))
        : K * (11 + (1.5 * Math.sqrt(fck) * rho0) / (rho - rhoc) + (Math.sqrt(fck) / 12) * Math.sqrt(rhoc / rho0));
      mf = Math.min(1.5, AsProv / Math.max(AsReq, 1));
    } else {
      basic = region.type === 'cantilever' ? 7 : nAdj === 0 ? 20 : 26;
      const fs = (2 / 3) * mat.fy * (AsReq / Math.max(AsProv, 1));
      const Mbd = (Msag * 1e6) / (b * d * d);
      const mft = Math.min(2, 0.55 + (477 - fs) / (120 * (0.9 + Mbd)));
      const pc = (100 * AscProv) / (b * d);
      const mfc = Math.min(1.5, 1 + pc / (3 + pc));
      mf = mft * mfc;
    }
    if (spanM > 10 && region.type !== 'cantilever') mf *= 10 / spanM;
    allow = basic * mf;
    return { ratio, basic, mf, allow, ok: ratio <= allow };
  }

  // ------------------------------------------------------------ members
  function designBeam(project, beam, res) {
    const st = project.settings, code = st.code, mat = materials(st);
    const b = +beam.b, h = +beam.h;
    const d = h - st.cover - st.linkDia - 10; // assumes T20 main bars
    const d2 = st.cover + st.linkDia + 10;
    const Asmin = minSteel(b, h, d, mat, code), Asmax = 0.04 * b * h;
    const n = res.regions.length;
    const L = M.beamLength(beam);
    const posRef = (xm) => M.gridRef(project, SQ.analysis.pointAlong(beam, Math.min(L, Math.max(0, xm * 1000))));

    const spans = res.regions.map((reg, i) => {
      const notes = [];
      const nAdj = (i > 0 && res.regions[i - 1].type === 'span' ? 1 : 0) + (i < n - 1 && res.regions[i + 1].type === 'span' ? 1 : 0);
      const bot = flexure(reg.Msag, b, d, d2, mat, code);
      const topLf = flexure(reg.MhogL, b, d, d2, mat, code);
      const topRf = flexure(reg.MhogR, b, d, d2, mat, code);
      const AreqBot = Math.max(bot.As, Asmin), AreqTL = Math.max(topLf.As, Asmin, bot.Asc), AreqTR = Math.max(topRf.As, Asmin, bot.Asc);
      const botBars = selectBars(AreqBot, b, st);
      const topL = selectBars(AreqTL, b, st);
      const topR = selectBars(AreqTR, b, st);
      [bot, topLf, topRf].forEach((f, k) => {
        if (f.doubly) notes.push(`${['Span', 'Left support', 'Right support'][k]}: K = ${f.K.toFixed(3)} > K' – compression steel ${Math.round(f.Asc)} mm² needed.`);
      });
      let ok = true;
      for (const [nm, A] of [['bottom', AreqBot], ['top left', AreqTL], ['top right', AreqTR]]) {
        if (A > Asmax) { ok = false; notes.push(`As ${nm} ${Math.round(A)} mm² exceeds 4% – increase section.`); }
      }
      if ([botBars, topL, topR].some((x) => x.fail)) { ok = false; notes.push('Bars do not fit in two layers – widen the beam.'); }
      if ([botBars, topL, topR].some((x) => x.layers > 1)) notes.push('Two layers of bars needed – effective depth reduced in practice.');
      const shL = shear(reg.VL, b, d, topL.area, mat, st, code);
      const shR = shear(reg.VR, b, d, topR.area, mat, st, code);
      const gov = !shL.links.sv ? shL : !shR.links.sv ? shR : shL.links.sv <= shR.links.sv ? shL : shR;
      if (!shL.ok || !shR.ok) { ok = false; notes.push(...shL.notes, ...shR.notes); }
      const comp = reg.type === 'cantilever' ? 0 : Math.min(topL.area, topR.area);
      const defl = deflection(reg.length, d, b, reg, nAdj, reg.type === 'cantilever' ? Math.max(AreqTL, AreqTR) : AreqBot,
        reg.type === 'cantilever' ? Math.max(topL.area, topR.area) : botBars.area, comp, reg.type === 'cantilever' ? Math.abs(Math.min(reg.MhogL, reg.MhogR)) : reg.Msag, mat, code);
      if (!defl.ok) { ok = false; notes.push(`Deflection: L/d ${defl.ratio.toFixed(1)} > allowable ${defl.allow.toFixed(1)}.`); }
      return {
        index: i + 1, type: reg.type, from: posRef(reg.x0), to: posRef(reg.x1), length: reg.length,
        Msag: reg.Msag, MhogL: reg.MhogL, MhogR: reg.MhogR, VL: reg.VL, VR: reg.VR, deflection: reg.deflection,
        bot: { ...bot, req: AreqBot, bars: botBars }, topL: { ...topLf, req: AreqTL, bars: topL }, topR: { ...topRf, req: AreqTR, bars: topR },
        shearL: shL, shearR: shR, links: gov.links, defl, ok, notes,
      };
    });
    return { b, h, d, d2, Asmin, spans, ok: spans.every((s) => s.ok) };
  }

  function designColumn(project, col, res) {
    const st = project.settings, code = st.code, mat = materials(st);
    const b = +col.b, h = +col.h, Ac = b * h;
    const N = res.N * 1e3;
    let Areq;
    if (code === 'EC2') Areq = (N / 0.9 - 0.567 * mat.fck * Ac) / (0.87 * mat.fy - 0.567 * mat.fck);
    else Areq = (N - 0.4 * mat.fcu * Ac) / (0.75 * mat.fy - 0.4 * mat.fcu);
    const Amin = code === 'EC2' ? Math.max((0.1 * N) / (0.87 * mat.fy), 0.002 * Ac) : 0.004 * Ac;
    const Amax = (code === 'EC2' ? 0.04 : 0.06) * Ac;
    const req = Math.max(Areq, Amin);
    let bars = null;
    for (const n of [4, 6, 8, 10, 12]) {
      for (const dia of [12, 16, 20, 25, 32]) {
        const A = n * area(dia);
        if (A >= req && (!bars || A < bars.area)) bars = { n, dia, area: A };
      }
    }
    const notes = [];
    let ok = req <= Amax && !!bars;
    if (!ok) notes.push('Steel required exceeds maximum – increase column size.');
    if (!bars) bars = { n: 0, dia: 0, area: 0 };
    bars.text = bars.n ? `${bars.n}${barMark(st.fy)}${bars.dia}` : 'FAIL';
    const le = 0.75 * res.height * 1000; // braced, both ends moment-connected to beams
    const slender = code === 'EC2' ? (le * Math.sqrt(12)) / Math.min(b, h) : le / Math.min(b, h);
    const limit = code === 'EC2' ? 25 : 15;
    if (slender > limit) notes.push(`Slender column (${slender.toFixed(1)} > ${limit}) – additional moments not checked.`);
    const linkDia = Math.max(6, Math.ceil(bars.dia / 4 / 2) * 2);
    const sv = Math.floor(Math.min(code === 'EC2' ? 20 * bars.dia : 12 * bars.dia, Math.min(b, h), 400) / 25) * 25 || 150;
    return {
      b, h, N: res.N, G: res.G, Q: res.Q, height: res.height, Areq: Math.max(0, Areq), Amin, Amax, bars,
      links: `${barMark(st.fyv)}${linkDia}-${sv}`, slenderness: slender, slenderLimit: limit, ok, notes,
    };
  }

  function designSlab(project, slab, info) {
    const st = project.settings, code = st.code, mat = materials(st);
    const fac = SQ.analysis.FACTORS[code] || SQ.analysis.FACTORS.BS8110;
    const n = fac.gMax * info.nG + fac.q * info.nQ;
    const lx = info.lx / 1000, ly = info.ly / 1000, r = ly / lx;
    let ax, ay;
    if (info.twoWay) { ax = Math.pow(r, 4) / (8 * (1 + Math.pow(r, 4))); ay = (r * r) / (8 * (1 + Math.pow(r, 4))); }
    else { ax = 1 / 8; ay = 0; }
    const msx = ax * n * lx * lx, msy = ay * n * lx * lx;
    const h = +slab.thk, b = 1000;
    const dx = h - st.cover - 5, dy = dx - 10;
    const Amin = minSteel(b, h, dx, mat, code);
    const smax = code === 'EC2' ? Math.min(3 * h, 400) : Math.min(3 * dx, 750);
    const pick = (Areq) => {
      for (const dia of [10, 12, 16]) {
        for (const s of [300, 275, 250, 225, 200, 175, 150, 125, 100]) {
          if (s > smax) continue;
          const A = (area(dia) * 1000) / s;
          if (A >= Areq) return { dia, s, area: A, text: `${barMark(st.fy)}${dia}-${s}` };
        }
      }
      return { text: 'FAIL', area: 0, fail: true };
    };
    const fx = flexure(msx, b, dx, 0, mat, code), fy = flexure(msy, b, dy, 0, mat, code);
    const Ax = Math.max(fx.As, Amin), Ay = Math.max(fy.As, Amin);
    const barsX = pick(Ax), barsY = pick(Ay);
    const notes = [];
    let ok = !barsX.fail && !barsY.fail && !fx.doubly && !fy.doubly;
    if (fx.doubly || fy.doubly) notes.push('Slab too thin for bending – increase thickness.');
    const defl = deflection(lx, dx, b, { type: 'span' }, 0, Ax, barsX.area || 1, 0, msx, mat, code);
    if (!defl.ok) { ok = false; notes.push(`Deflection: L/d ${defl.ratio.toFixed(1)} > ${defl.allow.toFixed(1)}.`); }
    return {
      lx: info.lx, ly: info.ly, twoWay: info.twoWay, n, nG: info.nG, nQ: info.nQ, ax, ay, msx, msy,
      short: { d: dx, ...fx, req: Ax, bars: barsX }, long: { d: dy, ...fy, req: Ay, bars: barsY }, defl, ok, notes,
    };
  }

  /** Design every member using an analysis result; attaches .design maps to it. */
  // ------------------------------------------------------------ detailing: section cuts
  /** Split n bars into layers that fit the web (same rule as selectBars). */
  function barLayers(n, dia, b, st) {
    const gap = Math.max(dia, st.aggSize + 5);
    const clear = b - 2 * (st.cover + st.linkDia);
    const per = Math.max(2, Math.floor((clear + gap) / (dia + gap)));
    const layers = [];
    let left = n;
    while (left > 0) { const k = Math.min(per, left); layers.push(k); left -= k; }
    return layers;
  }

  const letter = (i) => (i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(65 + Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));

  /**
   * Section cuts along a designed beam, as on a detailing drawing:
   * one at every support and one at every mid-span, lettered A, B, C...
   * Support sections take the heavier of the top/bottom steel of the two spans meeting there
   * and the closer link spacing; mid-span sections show the bottom steel and two hanger bars on top.
   */
  function beamSections(project, beam, des, res) {
    const st = project.settings;
    const sup = res.supports;
    const isSup = (x) => sup.some((s) => Math.abs(s - x) < 1e-6);
    const heavier = (a, b) => (!a ? b : !b ? a : b.area > a.area ? b : a);
    const closer = (a, b) => (!a ? b : !b ? a : (b.sv || 1e9) < (a.sv || 1e9) ? b : a);
    const L = M.beamLength(beam);
    const ref = (x) => M.gridRef(project, SQ.analysis.pointAlong(beam, Math.min(L, Math.max(0, x * 1000))));
    const out = [];
    res.regions.forEach((r, i) => {
      const s = des.spans[i], next = des.spans[i + 1];
      if (i === 0 && isSup(r.x0)) out.push({ x: r.x0, kind: 'support', where: `support ${ref(r.x0)}`, top: s.topL.bars, bot: s.bot.bars, links: s.shearL.links });
      let top;
      if (r.type === 'cantilever') top = heavier(s.topL.bars, s.topR.bars);
      else {
        const mk = (s.topL.bars.text.match(/[A-Z]/) || ['T'])[0];
        const dia = Math.min(12, s.topL.bars.dia || 12, s.topR.bars.dia || 12);
        top = { n: 2, dia, area: 2 * area(dia), layers: 1, text: `2${mk}${dia}`, hanger: true };
      }
      out.push({ x: (r.x0 + r.x1) / 2, kind: r.type === 'cantilever' ? 'cantilever' : 'midspan', where: `mid-span ${s.index}`, top, bot: s.bot.bars, links: s.links });
      if (isSup(r.x1)) {
        out.push({
          x: r.x1, kind: 'support', where: `support ${ref(r.x1)}`,
          top: heavier(s.topR.bars, next && next.topL.bars),
          bot: heavier(s.bot.bars, next && next.bot.bars),
          links: closer(s.shearR.links, next && next.shearL.links),
        });
      }
    });
    out.forEach((c, i) => {
      c.mark = letter(i);
      c.b = +beam.b; c.h = +beam.h;
      c.topLayers = c.top && c.top.n ? barLayers(c.top.n, c.top.dia, c.b, st) : [];
      c.botLayers = c.bot && c.bot.n ? barLayers(c.bot.n, c.bot.dia, c.b, st) : [];
    });
    return out;
  }

  function designAll(project, an) {
    an.design = { beams: {}, columns: {}, slabs: {} };
    for (const b of project.beams) {
      const r = an.beams[b.id];
      if (r && !r.error) an.design.beams[b.id] = designBeam(project, b, r);
    }
    for (const c of project.columns) {
      const r = an.columns[c.id];
      if (r) an.design.columns[c.id] = designColumn(project, c, r);
    }
    for (const s of project.slabs) {
      const r = an.slabs[s.id];
      if (r) an.design.slabs[s.id] = designSlab(project, s, r);
    }
    const all = [...Object.values(an.design.beams), ...Object.values(an.design.columns), ...Object.values(an.design.slabs)];
    an.summary = {
      members: all.length,
      ok: all.filter((x) => x.ok).length,
      fail: all.filter((x) => !x.ok).length + Object.values(an.beams).filter((r) => r.error).length,
    };
    return an;
  }

  function run(project) {
    return designAll(project, SQ.analysis.analyseProject(project));
  }

  SQ.design = { BARS, area, materials, flexure, minSteel, selectBars, shear, deflection, designBeam, designColumn, designSlab, designAll, run, r1, barLayers, beamSections };
  if (typeof module !== 'undefined' && module.exports) module.exports = SQ;
})(typeof window !== 'undefined' ? window : globalThis);
