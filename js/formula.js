/* STAnly – user-editable design formulas.
 * A small, safe expression language (no eval): numbers, variables, + - * / ^, parentheses and
 * functions min max sqrt cbrt pow abs exp ln log10 floor ceil round, constant pi.
 * Each formula in the catalogue has a default per design code; a project can override any of them
 * (settings.formulas[code][key]) for special cases, and the analysis/design engine uses the result.
 */
(function (root) {
  'use strict';
  const SQ = (root.SQ = root.SQ || {});

  // ------------------------------------------------------------------ parser
  const FUNCS = {
    min: Math.min, max: Math.max, sqrt: Math.sqrt, cbrt: Math.cbrt, pow: Math.pow, abs: Math.abs,
    exp: Math.exp, ln: Math.log, log10: Math.log10, floor: Math.floor, ceil: Math.ceil, round: Math.round,
  };
  const CONSTS = { pi: Math.PI };

  function tokenize(src) {
    const toks = [];
    const re = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|(\*\*|[-+*/^(),]))/y;
    let i = 0;
    src = String(src);
    while (i < src.length) {
      if (/^\s*$/.test(src.slice(i))) break;
      re.lastIndex = i;
      const m = re.exec(src);
      if (!m) throw new Error(`Unexpected character "${src.slice(i).trim()[0]}" at position ${i + 1}`);
      if (m[1] !== undefined) toks.push({ t: 'num', v: parseFloat(m[1]) });
      else if (m[2] !== undefined) toks.push({ t: 'id', v: m[2] });
      else toks.push({ t: 'op', v: m[3] === '**' ? '^' : m[3] });
      i = re.lastIndex;
    }
    return toks;
  }

  /** Compile an expression into {fn(vars), vars:Set}. Throws Error with a readable message. */
  function compile(src) {
    const toks = tokenize(src);
    if (!toks.length) throw new Error('Formula is empty');
    let i = 0;
    const used = new Set();
    const peek = () => toks[i];
    const isOp = (v) => peek() && peek().t === 'op' && peek().v === v;
    const expect = (v) => { if (!isOp(v)) throw new Error(`Expected "${v}"`); i++; };

    function expr() {
      let a = term();
      while (isOp('+') || isOp('-')) {
        const op = toks[i++].v, l = a, r = term();
        a = op === '+' ? (s) => l(s) + r(s) : (s) => l(s) - r(s);
      }
      return a;
    }
    function term() {
      let a = unary();
      while (isOp('*') || isOp('/')) {
        const op = toks[i++].v, l = a, r = unary();
        a = op === '*' ? (s) => l(s) * r(s) : (s) => l(s) / r(s);
      }
      return a;
    }
    // unary minus binds looser than ^ (so -2^2 = -4), ^ is right-associative and allows 2^-1
    function unary() {
      if (isOp('-')) { i++; const a = unary(); return (s) => -a(s); }
      if (isOp('+')) { i++; return unary(); }
      return power();
    }
    function power() {
      const base = primary();
      if (isOp('^')) { i++; const e = unary(); return (s) => Math.pow(base(s), e(s)); }
      return base;
    }
    function primary() {
      const tk = peek();
      if (!tk) throw new Error('Formula ends unexpectedly');
      if (tk.t === 'num') { i++; return () => tk.v; }
      if (isOp('(')) { i++; const a = expr(); expect(')'); return a; }
      if (tk.t === 'id') {
        i++;
        const name = tk.v;
        if (isOp('(')) {
          const f = Object.prototype.hasOwnProperty.call(FUNCS, name) ? FUNCS[name] : null;
          if (!f) throw new Error(`Unknown function "${name}" (allowed: ${Object.keys(FUNCS).join(', ')})`);
          i++;
          const args = [];
          if (!isOp(')')) { args.push(expr()); while (isOp(',')) { i++; args.push(expr()); } }
          expect(')');
          return (s) => f(...args.map((a) => a(s)));
        }
        if (Object.prototype.hasOwnProperty.call(CONSTS, name)) return () => CONSTS[name];
        used.add(name);
        return (s) => {
          const v = Object.prototype.hasOwnProperty.call(s, name) ? s[name] : undefined;
          if (typeof v !== 'number') throw new Error(`Variable "${name}" has no value`);
          return v;
        };
      }
      throw new Error(`Unexpected "${tk.v}"`);
    }
    const fn = expr();
    if (i < toks.length) throw new Error(`Unexpected "${toks[i].v}" after the end of the formula`);
    return { fn, vars: used };
  }

  // ------------------------------------------------------------------ catalogue
  const V = (name, desc, unit) => ({ name, desc, unit });
  const CATALOG = [
    // loads
    { key: 'selfWeight', group: 'Loads', label: 'Beam self weight (dead load Gk)', unit: 'kN/m',
      vars: [V('b', 'beam width', 'm'), V('h', 'beam depth', 'm'), V('density', 'concrete density', 'kN/m³')],
      def: { BS8110: 'b * h * density', EC2: 'b * h * density' } },
    { key: 'wallLoad', group: 'Loads', label: 'Brick wall on beam (dead load Gk)', unit: 'kN/m',
      vars: [V('height', 'wall height', 'm'), V('unitLoad', 'wall load per m² of wall', 'kN/m²')],
      def: { BS8110: 'height * unitLoad', EC2: 'height * unitLoad' } },
    { key: 'slabDead', group: 'Loads', label: 'Slab dead load Gk', unit: 'kN/m²',
      vars: [V('thk', 'slab thickness', 'm'), V('density', 'concrete density', 'kN/m³'), V('finish', 'finishes + services', 'kN/m²')],
      def: { BS8110: 'thk * density + finish', EC2: 'thk * density + finish' } },
    { key: 'slabLive', group: 'Loads', label: 'Slab live load Qk', unit: 'kN/m²',
      vars: [V('live', 'imposed load entered on the slab', 'kN/m²')],
      def: { BS8110: 'live', EC2: 'live' } },
    // combinations (must be linear in Gk and Qk)
    { key: 'ulsMax', group: 'Load combinations', label: 'Ultimate load, loaded span', unit: '', linear: true,
      vars: [V('Gk', 'dead load'), V('Qk', 'live load')], def: { BS8110: '1.4*Gk + 1.6*Qk', EC2: '1.35*Gk + 1.5*Qk', ACI318: '1.2*Gk + 1.6*Qk' } },
    { key: 'ulsMin', group: 'Load combinations', label: 'Ultimate load, unloaded span (pattern loading)', unit: '', linear: true,
      vars: [V('Gk', 'dead load'), V('Qk', 'live load')], def: { BS8110: '1.0*Gk', EC2: '1.0*Gk', ACI318: '1.2*Gk' } },
    { key: 'sls', group: 'Load combinations', label: 'Service load (deflection, foundation)', unit: '', linear: true,
      vars: [V('Gk', 'dead load'), V('Qk', 'live load')], def: { BS8110: 'Gk + Qk', EC2: 'Gk + Qk' } },
    // flexure
    { key: 'Klimit', group: 'Bending', label: "K' limit for singly reinforced section", unit: '', codes: ['BS8110', 'EC2'],
      vars: [], def: { BS8110: '0.156', EC2: '0.167' } },
    { key: 'leverArm', group: 'Bending', label: 'Lever arm z', unit: 'mm', codes: ['BS8110', 'EC2'],
      vars: [V('d', 'effective depth', 'mm'), V('K', 'M/(b·d²·fcu) [BS] or M/(b·d²·fck) [EC2]')],
      def: { BS8110: 'min(0.95*d, d*(0.5 + sqrt(0.25 - K/0.9)))', EC2: 'min(0.95*d, d/2*(1 + sqrt(1 - 3.53*K)))' } },
    { key: 'tensionSteel', group: 'Bending', label: 'Tension steel As required', unit: 'mm²', codes: ['BS8110', 'EC2'],
      vars: [V('M', 'design moment', 'N·mm'), V('fy', 'bar yield strength', 'N/mm²'), V('z', 'lever arm', 'mm')],
      def: { BS8110: 'M / (0.95*fy*z)', EC2: 'M / (0.87*fy*z)' } },
    // shear
    { key: 'fvc', group: 'Shear', label: 'Concrete shear stress fvc', unit: 'N/mm²', codes: ['BS8110', 'EC2'],
      vars: [V('p', '100·As/(b·d)'), V('d', 'effective depth', 'mm'), V('fcu', 'cube strength', 'N/mm²'), V('k', '1+√(200/d) ≤ 2 (EC2)'), V('rho', 'As/(b·d) ≤ 0.02 (EC2)'), V('fck', 'cylinder strength', 'N/mm²')],
      def: { BS8110: '0.79 * cbrt(min(max(p, 0.15), 3)) * pow(max(1, 400/d), 0.25) / 1.25 * cbrt(min(fcu, 40)/25)', EC2: 'max(0.12*k*cbrt(100*rho*fck), 0.035*pow(k, 1.5)*sqrt(fck))' } },
    { key: 'fvmax', group: 'Shear', label: 'Maximum shear stress fv,max', unit: 'N/mm²', codes: ['BS8110'],
      vars: [V('fcu', 'cube strength', 'N/mm²')], def: { BS8110: 'min(0.8*sqrt(fcu), 5)' } },
    { key: 'linksMin', group: 'Shear', label: 'Minimum links Asv/sv', unit: 'mm²/mm', codes: ['BS8110', 'EC2'],
      vars: [V('b', 'beam width', 'mm'), V('fyv', 'link yield strength', 'N/mm²'), V('fck', 'cylinder strength', 'N/mm²')],
      def: { BS8110: '0.4*b / (0.95*fyv)', EC2: '0.08*sqrt(fck)*b / fyv' } },
    { key: 'linksDesign', group: 'Shear', label: 'Design links Asv/sv', unit: 'mm²/mm', codes: ['BS8110', 'EC2'],
      vars: [V('b', 'beam width', 'mm'), V('fv', 'shear stress V/(b·d)', 'N/mm²'), V('fvc', 'concrete shear stress', 'N/mm²'), V('fyv', 'link yield strength', 'N/mm²'), V('V', 'shear force', 'N'), V('z', 'lever arm 0.9d', 'mm'), V('cot', 'cot θ (EC2)')],
      def: { BS8110: 'b*(fv - fvc) / (0.95*fyv)', EC2: 'V / (z*0.87*fyv*cot)' } },
    // members
    { key: 'columnSteel', group: 'Columns & footings', label: 'Column steel Asc required (axial)', unit: 'mm²',
      vars: [V('N', 'ultimate axial load', 'N'), V('Ac', 'gross area b·h', 'mm²'), V('fcu', 'cube strength', 'N/mm²'), V('fck', 'cylinder strength', 'N/mm²'), V('fy', 'bar yield strength', 'N/mm²')],
      def: { BS8110: '(N - 0.4*fcu*Ac) / (0.75*fy - 0.4*fcu)', EC2: '(N/0.9 - 0.567*fck*Ac) / (0.87*fy - 0.567*fck)', ACI318: '(N/(0.80*0.65) - 0.85*fck*Ac) / (fy - 0.85*fck)' } },
    { key: 'footingArea', group: 'Columns & footings', label: 'Pad footing area required', unit: 'm²',
      vars: [V('P', 'service load on footing', 'kN'), V('q', 'allowable bearing pressure', 'kPa')],
      def: { BS8110: '1.1 * P / q', EC2: '1.1 * P / q' } },
  ];
  const BY_KEY = Object.fromEntries(CATALOG.map((f) => [f.key, f]));

  // ------------------------------------------------------------------ active set
  let active = { code: 'BS8110', overrides: {} };
  const codeKey = (c) => (c === 'EC2' || c === 'ACI318' ? c : 'BS8110');
  const cache = new Map();

  function use(project) {
    const st = project.settings;
    const code = codeKey(st.code);
    active = { code, overrides: (st.formulas && st.formulas[code]) || {} };
  }
  const defaultFor = (key, code) => { const f = BY_KEY[key]; return f.def[code] || f.def.BS8110; };
  function exprFor(key, code) {
    code = code || active.code;
    const o = code === active.code ? active.overrides[key] : undefined;
    return o !== undefined && o !== '' ? o : defaultFor(key, code);
  }
  function compiled(expr) {
    if (!cache.has(expr)) cache.set(expr, compile(expr));
    return cache.get(expr);
  }
  /** Evaluate catalogue formula `key` with `vars`. Falls back to the default if a custom formula fails. */
  function calc(key, vars, code) {
    const expr = exprFor(key, code);
    try {
      const v = compiled(expr).fn(vars);
      if (!isFinite(v)) throw new Error('result is not a number');
      return v;
    } catch (e) {
      const d = defaultFor(key, code || active.code);
      if (expr === d) return compiled(d).fn(vars);
      throw new Error(`Formula "${BY_KEY[key].label}" (${expr}): ${e.message}`);
    }
  }
  const isCustom = (key) => { const o = active.overrides[key]; return o !== undefined && o !== '' && o !== defaultFor(key, active.code); };

  /** "b*h*density = 0.20×0.50×24 = 2.40" style text for hand checking. */
  function explain(key, vars, digits = 2) {
    const expr = exprFor(key);
    const used = [...compiled(expr).vars];
    const val = calc(key, vars);
    const subs = used.map((n) => `${n} = ${fmt(vars[n])}`).join(', ');
    return `${expr}${subs ? `  with ${subs}` : ''}  = ${val.toFixed(digits)}`;
  }
  const fmt = (v) => (typeof v !== 'number' ? '?' : Math.abs(v) >= 1000 || Number.isInteger(v) ? String(Math.round(v * 1000) / 1000) : String(+v.toPrecision(4)));

  /** Load factors for pattern loading, derived from the (linear) combination formulas. */
  function factors(project) {
    if (project) use(project);
    const coef = (key) => {
      const f = (G, Q) => calc(key, { Gk: G, Qk: Q });
      const c0 = f(0, 0), g = f(1, 0) - c0, q = f(0, 1) - c0;
      if (Math.abs(c0) > 1e-9 || Math.abs(f(2, 3) - (2 * g + 3 * q)) > 1e-6) throw new Error(`Combination "${BY_KEY[key].label}" must be linear, like a*Gk + b*Qk`);
      return { g, q };
    };
    const max = coef('ulsMax'), min = coef('ulsMin'), sls = coef('sls');
    return { gMax: max.g, q: max.q, gMin: min.g, qMin: min.q, slsG: sls.g, slsQ: sls.q, ulsText: exprFor('ulsMax'), minText: exprFor('ulsMin'), slsText: exprFor('sls') };
  }

  /** Validate a candidate expression for a catalogue entry. Returns null or an error message. */
  function validate(key, expr) {
    const f = BY_KEY[key];
    let c;
    try { c = compile(expr); } catch (e) { return e.message; }
    const allowed = new Set(f.vars.map((v) => v.name));
    for (const n of c.vars) if (!allowed.has(n)) return `Unknown variable "${n}". Available: ${[...allowed].join(', ') || '(none – enter a number)'}`;
    if (f.linear) {
      const ev = (G, Q) => c.fn({ Gk: G, Qk: Q });
      try {
        const c0 = ev(0, 0), g = ev(1, 0) - c0, q = ev(0, 1) - c0;
        if (Math.abs(c0) > 1e-9 || Math.abs(ev(2, 3) - (2 * g + 3 * q)) > 1e-6) return 'Combination must be linear: a*Gk + b*Qk';
      } catch (e) { return e.message; }
    }
    return null;
  }

  /** Typical values used to preview a formula in the editor. */
  const SAMPLE = { b: 200, h: 500, density: 24, height: 3, unitLoad: 2.6, thk: 0.15, finish: 1.5, live: 1.5, Gk: 10, Qk: 5, d: 450, K: 0.1, M: 100e6, fy: 460, z: 400, p: 0.5, fcu: 30, fck: 25, k: 1.67, rho: 0.005, fyv: 250, fv: 1.0, fvc: 0.5, V: 90e3, cot: 2.5, N: 800e3, Ac: 90000, P: 300, q: 150 };
  function preview(key, expr) {
    const vars = { ...SAMPLE };
    if (key === 'selfWeight') { vars.b = 0.2; vars.h = 0.5; }
    if (key === 'linksMin' || key === 'linksDesign' || key === 'fvc') { vars.b = 200; }
    try { return compile(expr).fn(vars); } catch (e) { return NaN; }
  }

  SQ.formula = { codeKey, compile, CATALOG, BY_KEY, use, calc, exprFor, defaultFor, isCustom, explain, factors, validate, preview, SAMPLE, FUNCS };
  if (typeof module !== 'undefined' && module.exports) module.exports = SQ;
})(typeof window !== 'undefined' ? window : globalThis);
