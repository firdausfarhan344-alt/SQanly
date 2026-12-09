/* STAnly – 3D frame and seismic analysis of the whole building with the STAnly engine (js/engine.js).
 *
 *  1. The continuous-beam analysis (analysis.js) runs first: it distributes the slab loads to the beams
 *     and finds the spans. Those loads are applied to a 3D frame of all beams and columns with rigid joints.
 *  2. Gravity: dead and live loads are split into two checkerboard sets of spans (A / B) for pattern loading.
 *  3. Seismic (optional): rigid floor diaphragms, cracked stiffness, seismic mass from G + ψE·Q,
 *     modal analysis, response spectrum (CQC) or equivalent lateral force, accidental torsion, drift.
 *  4. Envelopes over all ULS and seismic combinations replace the beam moments and shears, columns get
 *     N + biaxial moments, foundations get the frame reactions.
 *
 * Units: frame model kN, m; STAnly plan mm. Global X = plan x, global Y = −plan y, Z up.
 */
(function (root) {
  const SQ = (root.SQ = root.SQ || {});
  const M = SQ.model;
  const TOL = M.TOL;
  const G_ACC = 9.80665;

  const key = (x, y, f) => `${Math.round(x)}|${Math.round(y)}|${f}`;
  const rect = (b, h, jFactor = 1) => {
    // b across local y, h across local z (depth), metres
    const a = Math.max(b, h), c = Math.min(b, h);
    const J = a * c ** 3 * (1 / 3 - 0.21 * (c / a) * (1 - c ** 4 / (12 * a ** 4)));
    return { A: b * h, Iy: (b * h ** 3) / 12, Iz: (h * b ** 3) / 12, J: J * jFactor };
  };
  const scaleI = (s, f) => ({ ...s, Iy: s.Iy * f, Iz: s.Iz * f });

  /** Build the frame topology (shared by the gravity and seismic models). */
  function topology(project, an) {
    const st = project.settings;
    const floors = M.floorsSorted(project); // bottom first
    const nodes = new Map(); // key -> {id, x, y, z}
    const warnings = [];
    const node = (x, y, f, z) => {
      const k = key(x, y, f);
      let n = nodes.get(k);
      if (!n) nodes.set(k, (n = { id: `N${nodes.size + 1}`, x: x / 1000, y: -y / 1000, z, floor: f, px: x, py: y }));
      return n;
    };
    const beamSegs = new Map(); // beam id -> [{ id, s0, s1, i, j }]
    const columns = new Map(); // column id -> { id, bot, top, base: bool }
    const supports = [];

    floors.forEach((floor, fi) => {
      const z = +floor.level;
      const beams = M.onFloor(project.beams, floor.id);
      const cols = M.onFloor(project.columns, floor.id);
      const above = floors[fi + 1] ? M.onFloor(project.columns, floors[fi + 1].id) : [];
      // points where members meet on this floor
      const pts = [];
      for (const b of beams) pts.push(b.p1, b.p2);
      for (const c of cols) pts.push(c);
      for (const c of above) pts.push(c);
      for (let i = 0; i < beams.length; i++)
        for (let j = i + 1; j < beams.length; j++) {
          const X = M.segIntersection(beams[i].p1, beams[i].p2, beams[j].p1, beams[j].p2);
          if (X) pts.push(X);
        }
      for (const b of beams) {
        const L = M.beamLength(b);
        const ss = [0, L];
        for (const p of pts) {
          const s = M.pointOnBeam(p, b);
          if (s !== null && s > TOL && s < L - TOL && !ss.some((v) => Math.abs(v - s) < TOL)) ss.push(s);
        }
        ss.sort((a, c) => a - c);
        const segs = [];
        for (let k = 0; k < ss.length - 1; k++) {
          const A = SQ.analysis.pointAlong(b, ss[k]), B = SQ.analysis.pointAlong(b, ss[k + 1]);
          segs.push({ id: `${b.id}#${k}`, s0: ss[k], s1: ss[k + 1], i: node(A.x, A.y, floor.id, z), j: node(B.x, B.y, floor.id, z) });
        }
        beamSegs.set(b.id, segs);
      }
      // columns of this floor: from the floor below (or the foundation) up to this floor
      const below = floors[fi - 1];
      for (const c of cols) {
        const top = node(c.x, c.y, floor.id, z);
        let bot, base = false;
        if (below) {
          const k = key(c.x, c.y, below.id);
          bot = nodes.get(k);
          if (!bot) {
            bot = node(c.x, c.y, below.id, +below.level);
            supports.push(bot.id);
            warnings.push(`${floor.name}: column ${M.label(project, c)} has no beam or column under it – fixed at its base for the 3D analysis.`);
          }
        } else {
          bot = node(c.x, c.y, 'base', +st.foundationLevel);
          base = true;
          supports.push(bot.id);
        }
        columns.set(c.id, { id: `col:${c.id}`, bot, top, base, col: c });
      }
    });
    return { nodes, beamSegs, columns, supports, warnings, floors };
  }

  /** Characteristic load cases from the continuous-beam load distribution. */
  function loadCases(project, an, topo) {
    const st = project.settings, F = SQ.formula;
    const cases = { GA: [], GB: [], GC: [], QA: [], QB: [] };
    const totals = { G: 0, Q: 0 };
    for (const b of project.beams) {
      const res = an.beams[b.id], segs = topo.beamSegs.get(b.id);
      if (!res || !res.loads || !segs) continue;
      const regions = res.regions || [];
      const parityAt = (sMm) => {
        const x = sMm / 1000;
        const k = regions.findIndex((r) => x >= r.x0 - 1e-9 && x <= r.x1 + 1e-9);
        return k < 0 ? 'A' : k % 2 === 0 ? 'A' : 'B';
      };
      for (const d of res.loads.dist) {
        for (const g of segs) {
          const a = Math.max(d.a, g.s0), e = Math.min(d.b, g.s1);
          if (e - a < 1e-6) continue;
          const w = (s) => d.wa + ((d.wb - d.wa) * (s - d.a)) / (d.b - d.a || 1);
          const wa = w(a), wb = w(e);
          if (Math.abs(wa) < 1e-12 && Math.abs(wb) < 1e-12) continue;
          const lc = cases[`${d.cat}${parityAt((g.s0 + g.s1) / 2)}`];
          lc.push({ kind: 'lin', member: g.id, a: (a - g.s0) / 1000, b: (e - g.s0) / 1000, wa: [0, 0, -wa], wb: [0, 0, -wb] });
          totals[d.cat] += ((wa + wb) / 2) * ((e - a) / 1000);
        }
      }
      // point loads in res.loads.points are reactions of other beams / columns above:
      // in the 3D frame they travel through the joints, so they are not applied again.
    }
    for (const [id, c] of topo.columns) {
      const col = c.col;
      const sw = F.calc('selfWeight', { b: col.b / 1000, h: col.h / 1000, density: st.concreteDensity });
      cases.GC.push({ kind: 'udl', member: c.id, w: [0, 0, -sw] });
      totals.G += sw * (c.top.z - c.bot.z);
    }
    const toLoadCase = (name, list, category) => ({
      name, category,
      memberLinear: list.filter((l) => l.kind === 'lin').map(({ member, a, b, wa, wb }) => ({ member, a, b, wa, wb })),
      memberUDL: list.filter((l) => l.kind === 'udl').map(({ member, w }) => ({ member, w })),
    });
    return {
      list: [
        toLoadCase('GA', cases.GA, 'G'), toLoadCase('GB', cases.GB, 'G'), toLoadCase('GC', cases.GC, 'G'),
        toLoadCase('QA', cases.QA, 'Q'), toLoadCase('QB', cases.QB, 'Q'),
      ],
      totals,
    };
  }

  /** Assemble an engine FrameModel. `seismic` adds diaphragms and cracked stiffness. */
  function buildModel(E, project, topo, opts) {
    const st = project.settings;
    const Ekn = (+st.Ec || 26) * 1e6; // kN/m²
    const mat = { E: Ekn, G: Ekn / 2.4, gamma: 0 };
    const fm = new E.FrameModel();
    for (const n of topo.nodes.values()) fm.addNode(n.id, n.x, n.y, n.z);
    const supported = new Set(topo.supports);
    const pinned = st.baseFixity === 'pinned';
    for (const id of supported) {
      const isBase = [...topo.columns.values()].some((c) => c.base && c.bot.id === id);
      if (isBase && pinned) fm.addSupport({ node: id, ux: true, uy: true, uz: true, rz: true });
      else fm.fix(id);
    }
    const kb = opts.crackedBeam ?? 1, kc = opts.crackedColumn ?? 1;
    for (const b of project.beams) {
      const segs = topo.beamSegs.get(b.id);
      if (!segs) continue;
      const sec = scaleI(rect(b.b / 1000, b.h / 1000, +st.beamTorsion || 0.1), kb);
      for (const g of segs) fm.addMember({ id: g.id, i: g.i.id, j: g.j.id, section: sec, material: mat, kind: 'beam' });
    }
    for (const c of topo.columns.values()) {
      // vertical member: local y = global Y (plan −y) → plan dimension h; local z = −X → plan dimension b
      const sec = scaleI(rect(c.col.h / 1000, c.col.b / 1000), kc);
      fm.addMember({ id: c.id, i: c.bot.id, j: c.top.id, section: sec, material: mat, kind: 'column' });
    }
    if (opts.diaphragms) {
      const byFloor = new Map();
      for (const n of topo.nodes.values()) {
        if (n.floor === 'base' || supported.has(n.id)) continue;
        if (!byFloor.has(n.floor)) byFloor.set(n.floor, []);
        byFloor.get(n.floor).push(n.id);
      }
      for (const [f, ids] of byFloor) if (ids.length > 1) fm.addDiaphragm({ id: `D:${f}`, nodes: ids });
    }
    return fm;
  }

  const comb = (E, name, terms, type) => {
    const t = terms.filter((x) => x.factor);
    // gravity results first: seismic models carry extra diaphragm master nodes
    t.sort((a, b) => (a.seismic ? 1 : 0) - (b.seismic ? 1 : 0));
    const r = E.combineResults(name, t.map(({ result, factor }) => ({ result, factor })));
    r.type = type;
    return r;
  };

  /** Seismic analysis on the cracked model with diaphragms. */
  function seismicAnalysis(E, project, topo, gravityCases, out) {
    const st = project.settings, S = st.seismic;
    const code = S.code === 'ASCE7' ? 'ASCE7' : 'EC8';
    const fmS = buildModel(E, project, topo, { diaphragms: true, crackedBeam: +S.crackedBeam || 1, crackedColumn: +S.crackedColumn || 1 });
    const anS = fmS.build({ nStations: 11 });
    const qFactor = code === 'EC8' ? +S.psiE : +S.liveMass;
    const sources = gravityCases.map((lc) => ({ loadCase: lc, factor: lc.category === 'G' ? 1 : qFactor || 0 }));
    const masses = E.massesFromLoads(anS, sources);
    const modal = E.modalAnalysis(anS, masses);
    let spectrum, notes = [];
    if (code === 'EC8') {
      const custom = {};
      for (const k of ['S', 'TB', 'TC', 'TD']) if (S[k] !== '' && S[k] !== null && isFinite(+S[k])) custom[k] = +S[k];
      spectrum = E.ec8Design({ agR: +S.agR, gammaI: +S.gammaI || 1, type: +S.spectrumType === 2 ? 2 : 1, ground: S.ground || 'C', q: +S.q || 1.5, beta: +S.beta || 0.2, custom });
    } else {
      spectrum = E.scaled(E.asce7Design({ SDS: +S.SDS, SD1: +S.SD1, TL: +S.TL }), (+S.Ie || 1) / (+S.R || 1), '(Ie/R)');
    }
    const dirs = ['X', 'Y'];
    const eCases = [], eResults = new Map(), lateral = {}, rsa = {};
    for (const d of dirs) {
      const lf = code === 'EC8'
        ? E.ec8LateralForce(anS, masses, { name: `LF${d}`, direction: d, spectrum, modal, Ct: +S.Ct || 0.075, accidentalEccentricity: +S.eccentricity || 0 })
        : E.asce7ELF(anS, masses, { name: `LF${d}`, direction: d, SDS: +S.SDS, SD1: +S.SD1, S1: +S.S1, TL: +S.TL, R: +S.R, Ie: +S.Ie || 1, modal, accidentalEccentricity: +S.eccentricity || 0 });
      lateral[d] = lf;
      let main;
      if (S.method === 'ELF') {
        main = anS.solve({ ...lf.loadCase, name: `E${d}` });
      } else {
        const r = E.responseSpectrum(anS, modal, { name: `E${d}`, direction: d, spectrum, damping: +S.damping || 0.05 });
        let sf = 1;
        if (code === 'ASCE7') {
          sf = E.asce7RsaScaleFactor(lf.baseShear, r.baseShear);
          if (sf > 1) notes.push(`RSA ${d} scaled by ${sf.toFixed(3)} to 100 % of the ELF base shear (ASCE 7-16 §12.9.1.4).`);
        }
        rsa[d] = { result: r, scale: sf, baseShear: r.baseShear * sf, massRatio: r.massRatio };
        main = sf === 1 ? r : Object.assign(E.combineResults(`E${d}`, [{ result: r, factor: sf }]), { modal: r.modal.map((m) => m), omegas: r.omegas, damping: r.damping });
        if (r.massRatio < 0.9) notes.push(`Modes included reach ${(100 * r.massRatio).toFixed(1)} % of the mass in ${d} (codes ask for ≥ 90 %).`);
      }
      main.seismic = true;
      eResults.set(`E${d}`, main);
      eCases.push({ name: `E${d}`, category: 'E', direction: d, seismicRole: 'main' });
      if (lf.torsionCase && (+S.eccentricity || 0) > 0) {
        const tr = anS.solve({ ...lf.torsionCase, name: `E${d}_T` });
        tr.seismic = true;
        eResults.set(`E${d}_T`, tr);
        eCases.push({ name: `E${d}_T`, category: 'E', direction: d, seismicRole: 'torsion' });
      }
      notes.push(...lf.notes.map((n) => `${d}: ${n}`));
    }
    // drift and stability
    const amp = code === 'EC8' ? (+S.q || 1.5) * (+S.nu || 0.5) : (+S.Cd || 1) / (+S.Ie || 1);
    const limit = code === 'EC8' ? +S.driftLimit || 0.005 : +S.asceDriftLimit || 0.02;
    const drift = {};
    for (const d of dirs) {
      const src = eResults.get(`E${d}`);
      drift[d] = E.storeyDrifts(anS, src.modal ? src : src, { amplification: amp, limit });
      // storey shear for θ: lateral-force distribution scaled to the analysis base shear
      const lf = lateral[d];
      const Vbase = S.method === 'ELF' ? lf.baseShear : rsa[d].baseShear;
      const scale = lf.baseShear ? Vbase / lf.baseShear : 1;
      const weightAbove = (z) => lf.storeys.filter((s) => s.z >= z - 1e-6).reduce((t, s) => t + s.mass * G_ACC, 0);
      const shearAbove = (z) => lf.storeys.filter((s) => s.z >= z - 1e-6).reduce((t, s) => t + s.F, 0) * scale;
      for (const s of drift[d]) {
        const P = weightAbove(s.zTop), V = shearAbove(s.zTop);
        const dr = d === 'X' ? s.driftX : s.driftY;
        s.theta = V > 0 ? (code === 'EC8' ? E.stabilityCoefficient('EC8', P, dr / (+S.nu || 0.5), V, s.height) : E.stabilityCoefficient('ASCE7', P, dr, V, s.height, +S.Ie || 1, +S.Cd || 1)) : 0;
        s.P = P; s.V = V;
        if (s.theta > 0.1) notes.push(`Storey ${s.zBottom.toFixed(2)}–${s.zTop.toFixed(2)} m (${d}): stability coefficient θ = ${s.theta.toFixed(3)} > 0.1 – second-order effects must be considered.`);
        if (!s.ok) notes.push(`Storey ${s.zBottom.toFixed(2)}–${s.zTop.toFixed(2)} m (${d}): drift ratio ${(d === 'X' ? s.ratioX : s.ratioY).toFixed(4)} exceeds ${limit}.`);
      }
    }
    const totalMass = modal.totalMass.X;
    out.seismic = {
      code, method: S.method === 'ELF' ? 'ELF' : 'RSA', spectrum: { description: spectrum.description, params: spectrum.params },
      totalMass, totalWeight: totalMass * G_ACC,
      modal: E.modalTable(modal).slice(0, 12), nModes: modal.periods.length,
      lateral: Object.fromEntries(dirs.map((d) => [d, { T: lateral[d].T, coefficient: lateral[d].coefficient, baseShear: lateral[d].baseShear, storeys: lateral[d].storeys, notes: lateral[d].notes }])),
      rsa: Object.fromEntries(Object.entries(rsa).map(([d, v]) => [d, { baseShear: v.baseShear, scale: v.scale, massRatio: v.massRatio }])),
      drift, amplification: amp, limit, notes,
    };
    // spectrum curve for the report
    out.seismic.curve = Array.from({ length: 41 }, (_, i) => { const T = i * 0.1; return [T, spectrum.Sa(T) / G_ACC]; });
    return { eCases, eResults };
  }

  /** Main entry: runs the 3D analysis and overwrites the continuous-beam results it improves on. */
  function analyse(project, an) {
    const E = SQ.engine;
    if (!E) { an.warnings.push('3D frame engine (js/engine.js) not loaded – continuous-beam results used.'); return an; }
    const t0 = Date.now();
    const st = project.settings, S = st.seismic || {};
    const code = st.code;
    const fac = SQ.formula.factors(project);
    let topo, cases, gravityRes;
    try {
      topo = topology(project, an);
      const lc = loadCases(project, an, topo);
      cases = lc.list;
      const fm = buildModel(E, project, topo, {});
      const anG = fm.build({ nStations: 11 });
      gravityRes = new Map(cases.map((c) => [c.name, anG.solve(c)]));
      an.frame = { nodes: topo.nodes.size, members: fm.members.size, applied: lc.totals, combos: [] };
      an.warnings.push(...topo.warnings);
    } catch (e) {
      an.warnings.push(`3D frame analysis not possible: ${e.message} Continuous-beam results are used instead.`);
      an.frame = null;
      return an;
    }
    const R = (n) => gravityRes.get(n);
    const G3 = ['GA', 'GB', 'GC'], Q2 = ['QA', 'QB'];
    // ---- gravity combinations (factors from the editable combination formulas)
    const combos = [];
    const add = (name, factors, type = 'ULS', extra = []) => combos.push({ name, type, terms: [...Object.entries(factors).map(([n, f]) => ({ result: R(n), factor: f })), ...extra] });
    if (code === 'ACI318') add('ULS: 1.4D', { GA: 1.4, GB: 1.4, GC: 1.4 });
    add(`ULS: ${fac.ulsText}, all spans`, { GA: fac.gMax, GB: fac.gMax, GC: fac.gMax, QA: fac.q, QB: fac.q });
    add(`ULS: pattern A (alternate spans loaded)`, { GA: fac.gMax, GB: fac.gMin, GC: fac.gMax, QA: fac.q, QB: fac.qMin || 0 });
    add(`ULS: pattern B (other spans loaded)`, { GA: fac.gMin, GB: fac.gMax, GC: fac.gMax, QA: fac.qMin || 0, QB: fac.q });
    const sls = { name: `SLS: ${fac.slsText}`, type: 'SLS', terms: [...G3.map((n) => ({ result: R(n), factor: fac.slsG })), ...Q2.map((n) => ({ result: R(n), factor: fac.slsQ }))] };

    // ---- seismic
    if (S.enabled) {
      try {
        const { eCases, eResults } = seismicAnalysis(E, project, topo, cases, an);
        const sets = E.seismicActionSets(eCases, true, 0.3);
        const eTerms = (set) => Object.entries(set).map(([n, f]) => ({ result: eResults.get(n), factor: f, seismic: true }));
        const tag = (set) => Object.entries(set).map(([n, f]) => `${f < 0 ? '−' : '+'}${Math.abs(f) === 1 ? '' : Math.abs(f)}${n}`).join(' ');
        if (code === 'ACI318') {
          const sds = +S.SDS || 0, rho = +S.rho || 1;
          for (const set of sets) {
            const scaled = Object.fromEntries(Object.entries(set).map(([n, f]) => [n, f * rho]));
            add(`SEISMIC: (1.2+0.2SDS)D + 0.5L ${tag(set)}`, { GA: 1.2 + 0.2 * sds, GB: 1.2 + 0.2 * sds, GC: 1.2 + 0.2 * sds, QA: 0.5, QB: 0.5 }, 'SEISMIC', eTerms(scaled));
            add(`SEISMIC: (0.9−0.2SDS)D ${tag(set)}`, { GA: 0.9 - 0.2 * sds, GB: 0.9 - 0.2 * sds, GC: 0.9 - 0.2 * sds }, 'SEISMIC', eTerms(scaled));
          }
        } else {
          const p2 = +S.psi2 || 0;
          for (const set of sets) {
            add(`SEISMIC: G + ${p2}Q ${tag(set)}`, { GA: 1, GB: 1, GC: 1, QA: p2, QB: p2 }, 'SEISMIC', eTerms(set));
            if (p2) add(`SEISMIC: G ${tag(set)}`, { GA: 1, GB: 1, GC: 1 }, 'SEISMIC', eTerms(set));
          }
        }
      } catch (e) {
        an.errors.push(`Seismic analysis failed: ${e.message}`);
        an.seismic = null;
      }
    }

    const results = combos.map((c) => comb(E, c.name, c.terms, c.type));
    const slsRes = comb(E, sls.name, sls.terms, 'SLS');
    an.frame.combos = combos.map((c) => ({ name: c.name, type: c.type }));
    const env = E.envelope(results);

    // ---- beams: envelopes along each STAnly beam
    for (const b of project.beams) {
      const res = an.beams[b.id], segs = topo.beamSegs.get(b.id);
      if (!res || res.error || !segs || !res.regions) continue;
      const x = [], Mmax = [], Mmin = [], Vmax = [], Vmin = [], gov = [];
      let Tmax = 0, Nmax = 0, Nmin = 0;
      for (const g of segs) {
        const e = env.get(g.id);
        const s0 = g.s0 / 1000;
        for (let k = 0; k < e.x.length - 1; k++) {
          for (const p of [k, k + 1]) {
            x.push(s0 + e.x[p]);
            Mmax.push(-e.min.My[p]); Mmin.push(-e.max.My[p]);
            Vmax.push(-e.min.Vz[p]); Vmin.push(-e.max.Vz[p]);
            gov.push({ sag: e.minBy.My[p], hog: e.maxBy.My[p] });
          }
        }
        for (let p = 0; p < e.x.length; p++) {
          Tmax = Math.max(Tmax, Math.abs(e.max.T[p]), Math.abs(e.min.T[p]));
          Nmax = Math.max(Nmax, e.max.N[p]); Nmin = Math.min(Nmin, e.min.N[p]);
        }
      }
      res.beamModel = { stations: res.stations, regions: res.regions.map((r) => ({ ...r })) };
      res.stations = { x, Mmax, Mmin, Vmax, Vmin };
      SQ.analysis.regionDesignValues(res.regions, res.stations);
      res.method = 'frame';
      res.frameInfo = { Tmax, Ntension: Nmax, Ncompression: -Nmin, governing: gov, segments: segs.length };
      res.combos = an.frame.combos.map((c) => c.name);
    }

    // ---- columns: actions at both ends for every combination
    for (const [cid, c] of topo.columns) {
      const out = an.columns[cid];
      if (!out) continue;
      const actions = [];
      for (const r of results) {
        const s = r.stations.get(c.id);
        for (const p of [0, s.x.length - 1]) {
          const q = E.designActions(s.N[p], s.My[p], s.Mz[p]);
          actions.push({ combo: r.name, type: r.type, end: p === 0 ? 'bottom' : 'top', N: q.N / 1e3, M1: q.M1 / 1e6, M2: q.M2 / 1e6 });
        }
      }
      const axial = (name) => -R(name).stations.get(c.id).N[0];
      const G = G3.reduce((t, n) => t + axial(n), 0), Q = Q2.reduce((t, n) => t + axial(n), 0);
      Object.assign(out, { G, Q, N: Math.max(...actions.map((a) => a.N)), actions, method: 'frame' });
    }

    // ---- foundations: base reactions
    const baseOf = new Map([...topo.columns.values()].filter((c) => c.base).map((c) => [c.col.id, c.bot.id]));
    for (const f of an.foundations) {
      const nid = baseOf.get(f.colId);
      if (!nid) continue;
      const Fz = (names) => names.reduce((t, n) => t + R(n).reactions.get(nid)[2], 0);
      const G = Fz(G3), Q = Fz(Q2);
      const P = fac.slsG * G + fac.slsQ * Q;
      const area = SQ.formula.calc('footingArea', { P, q: st.bearing });
      const rs = slsRes.reactions.get(nid);
      let ultMax = 0;
      for (const r of results) ultMax = Math.max(ultMax, r.reactions.get(nid)[2]);
      Object.assign(f, { G, Q, service: P, ult: ultMax, area, side: Math.max(0.8, Math.ceil(Math.sqrt(area) * 10) / 10), Mx: rs[3], My: rs[4], Hx: rs[0], Hy: rs[1], method: 'frame' });
    }

    // equilibrium check: base reactions = applied gravity loads
    const sumFz = (names) => [...topo.supports].reduce((t, id) => t + names.reduce((u, n) => u + R(n).reactions.get(id)[2], 0), 0);
    an.frame.reactions = { G: sumFz(G3), Q: sumFz(Q2) };
    an.frame.time = Date.now() - t0;
    an.method = 'frame';
    return an;
  }

  SQ.frame = { analyse, topology, loadCases, buildModel };
  if (typeof module !== 'undefined' && module.exports) module.exports = SQ;
})(typeof window !== 'undefined' ? window : globalThis);
