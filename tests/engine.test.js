// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/model.js');
require('../js/formula.js');
require('../js/analysis.js');
require('../js/design.js');
require('../js/dxf.js');
const SQ = globalThis.SQ;
const { model: M, analysis: A, design: D } = SQ;

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} expected ${b}, got ${a}`);
const fac = A.FACTORS.BS8110;
const EI = 1e5;

test('simply supported beam, UDL: M = wL²/8, R = wL/2', () => {
  const r = A.solveBeam(6000, [0, 6000], [{ a: 0, b: 6000, wa: 10, wb: 10, cat: 'G' }], [], EI, fac);
  const wu = 1.4 * 10;
  near(Math.max(...r.stations.Mmax), (wu * 36) / 8, 0.2, 'Mmax');
  near(r.RG[0], 30, 1e-6, 'RG');
  near(r.regions[0].VL, wu * 3, 0.01, 'V');
  // deflection 5wL^4/384EI (characteristic G + Q)
  near(Math.max(...r.deflection.map(Math.abs)), ((5 * 10 * 6 ** 4) / (384 * EI)) * 1000, 0.01, 'defl');
});

test('two equal spans, UDL: support moment = -wL²/8', () => {
  const r = A.solveBeam(8000, [0, 4000, 8000], [{ a: 0, b: 8000, wa: 10, wb: 10, cat: 'G' }], [], EI, { gMax: 1, gMin: 1, q: 1 });
  near(Math.min(...r.stations.Mmin), -(10 * 16) / 8, 0.05, 'Msupport');
  near(r.RG[1], 1.25 * 10 * 4, 1e-6, 'middle reaction');
});

test('central point load on simple span: M = PL/4', () => {
  const r = A.solveBeam(4000, [0, 4000], [], [{ s: 2000, P: 20, cat: 'Q' }], EI, fac);
  near(Math.max(...r.stations.Mmax), 1.6 * 20, 1e-6);
});

test('cantilever: fixed support moment and stability', () => {
  const r = A.solveBeam(5000, [0, 4000], [{ a: 0, b: 5000, wa: 10, wb: 10, cat: 'G' }], [], EI, { gMax: 1, gMin: 1, q: 1 });
  near(Math.min(...r.stations.Mmin), -5, 0.01, 'overhang moment wa²/2');
  assert.equal(r.regions[1].type, 'cantilever');
  assert.ok(A.solveBeam(4000, [0], [], [], EI, fac).error, 'one support is unstable');
});

test('pattern loading increases span moment over all-spans case', () => {
  const r = A.solveBeam(12000, [0, 4000, 8000, 12000], [{ a: 0, b: 12000, wa: 5, wb: 5, cat: 'G' }, { a: 0, b: 12000, wa: 5, wb: 5, cat: 'Q' }], [], EI, fac);
  const midSpan1 = r.regions[0].Msag;
  // all-spans-loaded end span ≈ 0.08wL² ; pattern gives more
  assert.ok(midSpan1 > 0.08 * (1.4 * 5 + 1.6 * 5) * 16);
});

test('slab load is fully transferred to beams (two-way and one-way)', () => {
  for (const [w, h] of [[4000, 5000], [2000, 6000]]) {
    const p = M.createProject();
    p.grids.x = M.gridsFromSpacing(['A', 'B'], [w]);
    p.grids.y = M.gridsFromSpacing(['1', '2'], [h]);
    p.floors = [{ id: 'F1', name: 'L1', beamPrefix: 'b', slabPrefix: 's', level: 3 }];
    const P = (r) => M.parseRef(p, r);
    M.addBeam(p, 'F1', P('(1,A)'), P('(1,B)'));
    M.addBeam(p, 'F1', P('(1,B)'), P('(2,B)'));
    M.addBeam(p, 'F1', P('(2,B)'), P('(2,A)'));
    M.addBeam(p, 'F1', P('(2,A)'), P('(1,A)'));
    ['(1,A)', '(1,B)', '(2,A)', '(2,B)'].forEach((c) => M.addColumn(p, 'F1', P(c)));
    assert.equal(M.autoSlabs(p, 'F1'), 1);
    const an = A.analyseProject(p);
    const slab = p.slabs[0];
    const info = A.slabInfo(slab, p.settings);
    let totalG = 0;
    for (const b of p.beams) totalG += an.beams[b.id].RG.reduce((s, x) => s + x, 0);
    const sw = p.beams.reduce((s, b) => s + (M.beamLength(b) / 1000) * 0.2 * 0.5 * 24, 0);
    near(totalG, info.nG * (w / 1000) * (h / 1000) + sw, 1e-6, `slab ${w}x${h}`);
    assert.equal(info.twoWay, h / w <= 2);
  }
});

test('BS 8110 singly reinforced beam: worked example', () => {
  const mat = { fcu: 30, fy: 460, fyv: 250 };
  const f = D.flexure(185, 300, 500, 50, mat, 'BS8110');
  near(f.K, 0.0822, 1e-3);
  near(f.As, 942, 3);
  assert.equal(f.doubly, false);
  const f2 = D.flexure(400, 250, 400, 50, mat, 'BS8110');
  assert.equal(f2.doubly, true);
});

test('EC2 flexure example', () => {
  const f = D.flexure(200, 300, 450, 50, { fck: 30, fy: 500 }, 'EC2');
  near(f.K, 200e6 / (300 * 450 * 450 * 30), 1e-9);
  assert.ok(f.As > 1000 && f.As < 1200, `As ${f.As}`);
});

test('sample project analyses and designs without errors', () => {
  const p = M.sampleProject();
  const an = D.run(p);
  assert.deepEqual(an.errors, []);
  assert.equal(Object.values(an.beams).filter((r) => r.error).length, 0);
  assert.equal(an.foundations.length, 10);
  // load take-down: total foundation load equals sum of all applied loads (self-weight check roughly)
  const totalFound = an.foundations.reduce((s, f) => s + f.G + f.Q, 0);
  assert.ok(totalFound > 300, `total ${totalFound}`);
  assert.ok(an.summary.members > 0);
});

test('global equilibrium: foundation loads = all applied loads', () => {
  const p = M.sampleProject();
  const an = A.analyseProject(p);
  const st = p.settings;
  let applied = 0;
  for (const b of p.beams) {
    const L = M.beamLength(b) / 1000;
    applied += L * ((b.b / 1000) * (b.h / 1000) * st.concreteDensity + b.wallHeight * st.wallLoad);
  }
  for (const s of p.slabs) {
    const i = A.slabInfo(s, st);
    applied += (i.nG + i.nQ) * ((s.x2 - s.x1) / 1000) * ((s.y2 - s.y1) / 1000);
  }
  for (const c of p.columns) applied += an.columns[c.id].selfWeight;
  const found = an.foundations.reduce((s, f) => s + f.G + f.Q, 0);
  near(found, applied, 1e-6 * applied + 1e-6, 'equilibrium');
});

test('rearrange marks orders horizontal beams top-to-bottom then vertical left-to-right', () => {
  const p = M.sampleProject();
  M.rearrangeMarks(p, 'F1', 'beam');
  const bs = M.onFloor(p.beams, 'F1').sort((a, b) => a.mark - b.mark);
  assert.equal(M.gridRef(p, bs[0].p1).includes('1,'), true);
  assert.equal(new Set(bs.map((b) => b.mark)).size, bs.length);
});

test('grid reference parsing', () => {
  const p = M.sampleProject();
  assert.deepEqual(M.parseRef(p, '(3,B1)'), { x: 3000, y: 3000 });
  assert.deepEqual(M.parseRef(p, 'B1,3'), { x: 3000, y: 3000 });
  assert.equal(M.gridRef(p, { x: 7000, y: 7000 }), '(6,D)');
});

test('DXF export: valid R12 structure with layers, plans and schedules', () => {
  const p = M.sampleProject();
  const an = D.run(p);
  const dxf = SQ.dxf.exportDXF(p, an, {});
  const lines = dxf.split('\r\n');
  assert.equal(lines[1], 'SECTION');
  assert.ok(dxf.includes('AC1009'));
  assert.ok(dxf.trimEnd().endsWith('EOF'));
  assert.equal((lines.length - 1) % 2, 0, 'group codes come in pairs');
  for (let i = 0; i < lines.length - 1; i += 2) assert.match(lines[i].trim(), /^-?\d+$/, `group code at line ${i}`);
  for (const l of SQ.dxf.LAYERS) assert.ok(dxf.includes(l[0]), l[0]);
  assert.ok(dxf.includes('FLOOR KEY PLAN: gb') && dxf.includes('FLOOR KEY PLAN: rb'));
  assert.ok(dxf.includes('BEAM SCHEDULE'));
  assert.ok(/[^\x09\x0a\x0d\x20-\x7e]/.test(dxf) === false, 'ASCII only');
  const one = SQ.dxf.exportDXF(p, null, { floors: ['F2'] });
  assert.ok(one.includes('FLOOR KEY PLAN: 1b') && !one.includes('FLOOR KEY PLAN: gb') && !one.includes('BEAM SCHEDULE'));
});

test('beam sections: lettered cuts at supports and mid-spans, heavier steel at shared supports', () => {
  const p = M.sampleProject();
  const an = D.run(p);
  for (const b of p.beams) {
    const des = an.design.beams[b.id], res = an.beams[b.id];
    const secs = D.beamSections(p, b, des, res);
    const spans = res.regions.filter((r) => r.type === 'span').length;
    assert.ok(secs.length >= 2 * spans + 1 - 0, `${M.label(p, b)} has ${secs.length} sections`);
    secs.forEach((c, i) => assert.equal(c.mark, String.fromCharCode(65 + i)));
    for (const c of secs) assert.equal(c.topLayers.reduce((a, n) => a + n, 0), c.top.n);
  }
  const b4 = p.beams.find((b) => b.floorId === 'F2' && b.mark === 4);
  const d4 = an.design.beams[b4.id];
  const mid = D.beamSections(p, b4, d4, an.beams[b4.id]).find((c) => c.kind === 'support' && c.x > 0 && c.x < an.beams[b4.id].L);
  assert.ok(mid.top.area >= Math.max(d4.spans[0].topR.bars.area, d4.spans[1].topL.bars.area) - 1e-9);
  const dxf = SQ.dxf.exportDXF(p, an, { floors: ['F2'] });
  assert.ok(dxf.includes('SECTION A-A') && dxf.includes('BEAM DETAILS - First Floor'));
});

test('formula parser: precedence, functions, safe (no eval)', () => {
  const F = SQ.formula;
  const c = F.compile('1.4*Gk + 1.6*Qk');
  near(c.fn({ Gk: 10, Qk: 5 }), 22, 1e-12);
  assert.deepEqual([...c.vars].sort(), ['Gk', 'Qk']);
  near(F.compile('2^3^2').fn({}), 512, 1e-9);
  near(F.compile('-2^2').fn({}), -4, 1e-9);
  near(F.compile('2^-1 * 4').fn({}), 2, 1e-12);
  near(F.compile('min(3, max(1, 2)) + sqrt(16)').fn({}), 6, 1e-12);
  for (const bad of ['constructor(1)', 'toString', 'alert(1)', 'Gk +', 'constructor', '1;2', 'a.b', '"x"']) {
    assert.throws(() => { const k = F.compile(bad); k.fn({}); }, bad);
  }
});

test('formula validation and editable overrides change the design', () => {
  const F = SQ.formula;
  assert.equal(F.validate('ulsMax', '1.2*Gk + 1.6*Qk'), null);
  assert.match(F.validate('ulsMax', 'Gk*Qk'), /linear/);
  assert.match(F.validate('selfWeight', 'b*h*rho'), /Unknown variable/);
  const p = M.sampleProject();
  const base = D.run(p);
  assert.equal(base.factors.gMax, 1.4);
  assert.deepEqual(base.customFormulas, []);
  p.settings.formulas = { BS8110: { ulsMax: '1.2*Gk + 1.6*Qk', tensionSteel: 'M / (0.87*fy*z)' } };
  const an = D.run(p);
  near(an.factors.gMax, 1.2, 1e-12);
  assert.deepEqual(an.customFormulas.sort(), ['tensionSteel', 'ulsMax']);
  near(D.flexure(185, 300, 500, 50, { fcu: 30, fy: 460 }, 'BS8110').As, 185e6 / (0.87 * 460 * D.flexure(185, 300, 500, 50, { fcu: 30, fy: 460 }, 'BS8110').z), 1e-6);
  const mx = (a) => Math.max(...Object.values(a.design.beams).map((d) => Math.max(...d.spans.map((s) => s.bot.M))));
  assert.ok(mx(an) < mx(base), 'lower dead-load factor reduces the design moment');
  // EC2 overrides are separate from BS8110
  p.settings.code = 'EC2';
  const e = D.run(p);
  assert.deepEqual(e.customFormulas, []);
  near(e.factors.gMax, 1.35, 1e-12);
});

test('shear output uses f symbols (fv, fvc)', () => {
  const p = M.sampleProject();
  const an = D.run(p);
  const sh = Object.values(an.design.beams)[0].spans[0].shearL;
  assert.ok(typeof sh.fv === 'number' && typeof sh.fvc === 'number');
  assert.equal(sh.v, undefined);
});

// ---------------------------------------------------------------- 3D frame, seismic and ACI 318
require('../js/engine.js');
require('../js/frame.js');

test('3D frame: applied loads equal reactions and every member is designed', () => {
  const p = M.sampleProject();
  p.settings.analysisMethod = 'frame';
  const an = D.run(p);
  assert.ok(an.frame, 'frame result');
  near(an.frame.reactions.G, an.frame.applied.G, 1e-6, 'G equilibrium');
  near(an.frame.reactions.Q, an.frame.applied.Q, 1e-6, 'Q equilibrium');
  const cols = Object.values(an.design.columns);
  assert.ok(cols.every((c) => c.method === 'biaxial' && c.utilization <= 1), 'biaxial column checks');
  assert.equal(an.summary.fail, 0);
  // foundation totals match the 2D take-down (same loads, different distribution)
  const p2 = M.sampleProject();
  p2.settings.analysisMethod = '2d';
  const an2 = D.run(p2);
  const sum = (a) => a.foundations.reduce((t, f) => t + f.G + f.Q, 0);
  near(sum(an), sum(an2), 0.5, 'total base reaction');
});

test('EC8 seismic: modal mass reaches 90 %, base shear close to the lateral force method', () => {
  const p = M.sampleProject();
  p.settings.seismic.enabled = true;
  const an = D.run(p);
  const S = an.seismic;
  assert.ok(S && S.modal.length > 0);
  const last = S.modal[S.modal.length - 1];
  assert.ok(last.sumUX >= 0.9 && last.sumUY >= 0.9, 'mass participation');
  for (const d of ['X', 'Y']) {
    assert.ok(S.rsa[d].baseShear > 0.5 * S.lateral[d].baseShear && S.rsa[d].baseShear <= 1.05 * S.lateral[d].baseShear, `RSA vs LFM ${d}`);
    assert.ok(S.drift[d].every((r) => r.ok));
  }
  assert.ok(an.frame.combos.some((c) => c.type === 'SEISMIC'));
});

test('ASCE 7 seismic: RSA is scaled up to 100 % of ELF', () => {
  const p = M.sampleProject();
  Object.assign(p.settings.seismic, { enabled: true, code: 'ASCE7' });
  p.settings.code = 'ACI318';
  const an = D.run(p);
  for (const d of ['X', 'Y']) assert.ok(an.seismic.rsa[d].baseShear >= an.seismic.lateral[d].baseShear * (1 - 1e-6), `scaled ${d}`);
});

test('ACI 318-19 beam flexure and shear by hand', () => {
  SQ.formula.use({ settings: { code: 'ACI318' } });
  const mat = { fck: 30, fcu: 37, fy: 420, fyv: 420 };
  // Mu = 200 kNm, b = 300, d = 500: a = d − √(d² − 2Mu/(0.9·0.85·fc·b))
  const a = 500 - Math.sqrt(500 ** 2 - (2 * 200e6) / (0.9 * 0.85 * 30 * 300));
  const f = D.flexure ? D.flexure(200, 300, 500, 60, mat, 'ACI318') : null;
  if (f) near(f.As, (0.85 * 30 * 300 * a) / 420, 0.5, 'As');
  const r = SQ.engine.aciBeamShear({ bw: 300, d: 500, Vu_kN: 150, As: 1500, params: { fc: 30, fy: 420 } });
  near(r.Vc_kN, (0.17 * Math.sqrt(30) * 300 * 500) / 1e3, 0.01, 'Vc = 0.17√fc bw d');
  const p = M.sampleProject();
  p.settings.code = 'ACI318';
  assert.equal(D.run(p).summary.fail, 0);
});
