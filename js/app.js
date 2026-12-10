/* STAnly – application state, commands, undo/redo, persistence and keyboard shortcuts. */
(function (root) {
  'use strict';
  const SQ = root.SQ;
  const M = SQ.model, UI = SQ.ui;
  const STORE = 'stanly.project.v1';
  const OLD_STORE = 'sqanly.project.v1'; // before the rename to STAnly
  const $ = (s) => document.querySelector(s);
  SQ.VERSION = '0.4.0';

  // ---- every error is shown on screen (Help → Diagnostics lists them), so a button can never fail silently
  SQ.errors = [];
  function reportError(err, where) {
    const msg = (err && (err.message || err.reason && err.reason.message)) || String(err);
    const stack = (err && err.stack) || '';
    SQ.errors.push({ time: new Date().toLocaleTimeString(), where, msg, stack: stack.split('\n').slice(0, 4).join('\n') });
    if (SQ.errors.length > 30) SQ.errors.shift();
    try {
      if (!document.querySelector('.modal-back.err-modal')) {
        const m = UI.modal('Something went wrong', `<p>${UI.esc(msg)}</p><p style="color:#93a0b4">Where: ${UI.esc(where)}. Help → Diagnostics lists all errors – please send a screenshot of it.</p>`, [['Diagnostics', () => { setTimeout(() => UI.diagnosticsDialog(App), 0); }], ['Close', null, true]]);
        m.el.classList.add('err-modal');
      }
    } catch (e) { /* UI not ready */ }
  }
  root.addEventListener('error', (e) => reportError(e.error || e.message, 'page'));
  root.addEventListener('unhandledrejection', (e) => reportError(e.reason, 'async'));
  SQ.reportError = reportError;

  const App = {
    project: null, floorId: null, selection: [], tool: 'select', view: 'plan',
    analysis: null, stale: false, snapOn: true, spaceDown: false, undo: [], redo: [],

    init() {
      this.downloadsCapability(); // ask the page viewer early (claude.ai only), so a save never waits on it
      let p = null;
      try { const raw = localStorage.getItem(STORE) || localStorage.getItem(OLD_STORE); if (raw) p = M.normalise(JSON.parse(raw)); } catch (e) { p = null; }
      this.project = p || M.sampleProject();
      this.floorId = M.floorsSorted(this.project)[0].id;
      UI.buildMenus(this);
      UI.buildToolbar(this);
      this.plan = new SQ.PlanView($('#plan'), this);
      this.v3d = new SQ.View3D($('#c3d'), this);
      document.querySelectorAll('#tabs .tab').forEach((t) => (t.onclick = () => this.setView(t.dataset.view)));
      $('#st-snap').onclick = () => this.toggleSnap();
      this.bindKeys();
      this.setTool('select');
      this.refresh();
      if (!p) setTimeout(() => UI.toast('Sample project loaded – press F5 to analyse, or File → New project'), 400);
    },

    // ---------- state changes
    checkpoint() {
      this.undo.push(JSON.stringify(this.project));
      if (this.undo.length > 100) this.undo.shift();
      this.redo = [];
    },
    changed() {
      if (this.analysis) this.stale = true;
      this.save();
      this.selection = this.selection.filter((id) => M.findMember(this.project, id));
      this.refresh();
    },
    save() { try { localStorage.setItem(STORE, JSON.stringify(this.project)); } catch (e) { /* storage full or blocked */ } },
    restore(json) {
      this.project = M.normalise(JSON.parse(json));
      if (!M.floorById(this.project, this.floorId)) this.floorId = M.floorsSorted(this.project)[0].id;
      this.changed();
    },
    undoAction() {
      if (!this.undo.length) return UI.toast('Nothing to undo');
      this.redo.push(JSON.stringify(this.project));
      this.restore(this.undo.pop());
    },
    redoAction() {
      if (!this.redo.length) return UI.toast('Nothing to redo');
      this.undo.push(JSON.stringify(this.project));
      this.restore(this.redo.pop());
    },

    refresh() {
      const p = this.project, f = M.floorById(p, this.floorId);
      $('#project-title').textContent = `— ${p.name}`;
      $('#stale-flag').classList.toggle('on', this.stale);
      $('#st-floor').textContent = `${f.name} · ${f.beamPrefix} · ${(+f.level).toFixed(2)} m · ${p.settings.code === 'EC2' ? 'EC2' : p.settings.code === 'ACI318' ? 'ACI 318' : 'BS 8110'}`;
      UI.syncToolbar(this);
      UI.renderExplorer(this);
      UI.renderProps(this);
      this.plan.draw();
      if (this.view === '3d') this.v3d.draw();
      if (this.view === 'results') SQ.results.renderResults(this, $('#results'));
    },

    // ---------- views / tools
    setView(v) {
      this.view = v;
      document.querySelectorAll('#tabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.view === v));
      document.querySelectorAll('.view').forEach((el) => el.classList.toggle('active', el.id === 'view-' + v));
      if (v === 'plan') this.plan.resize();
      this.refresh();
    },
    setTool(t) {
      if (this.view !== 'plan') this.setView('plan');
      this.tool = t;
      this.plan.cancel();
      $('#plan').classList.toggle('select', t === 'select');
      const msg = {
        select: 'Select: click a member, Shift+click to add, drag a box to select several. Double-click a beam for its diagrams.',
        beam: 'Add Beam: click a grid intersection to start (Input → Beam → Add Beam)',
        column: 'Add Column: click grid intersections',
        slab: 'Add Slab: click inside a panel bounded by beams',
        delete: 'Delete: click a member to delete it',
      };
      this.status(msg[t]);
      UI.syncToolbar(this);
    },
    setFloor(id) {
      if (!M.floorById(this.project, id)) return;
      this.floorId = id;
      this.selection = [];
      this.plan.cancel();
      this.refresh();
    },
    stepFloor(dir) {
      const fl = M.floorsSorted(this.project);
      const i = fl.findIndex((f) => f.id === this.floorId);
      const n = fl[i + dir];
      if (n) this.setFloor(n.id);
    },
    toggle(k) { this.plan.show[k] = !this.plan.show[k]; this.plan.draw(); },
    toggleSnap() { this.snapOn = !this.snapOn; $('#st-snap').classList.toggle('on', this.snapOn); $('#st-snap').textContent = this.snapOn ? 'SNAP' : 'SNAP OFF'; },
    status(t) { $('#st-cmd').textContent = t; },
    showCoords(p, ref) { $('#st-coord').textContent = `${Math.round(p.x)}, ${Math.round(p.y)}`; $('#st-ref').textContent = ref || ''; },
    select(ids, add) {
      if (add) {
        const s = new Set(this.selection);
        ids.forEach((id) => (s.has(id) && ids.length === 1 ? s.delete(id) : s.add(id)));
        this.selection = [...s];
      } else this.selection = ids;
      UI.renderProps(this);
      this.plan.draw();
      if (this.selection.length) this.status(`${this.selection.length} selected – edit in the Object Viewer, Delete to remove`);
    },
    selectAll() {
      const p = this.project;
      this.select([...M.onFloor(p.beams, this.floorId), ...M.onFloor(p.columns, this.floorId), ...M.onFloor(p.slabs, this.floorId)].map((m) => m.id));
    },
    cancel() {
      if (this.plan.cancel()) { this.setTool(this.tool); return; }
      if (this.tool !== 'select') return this.setTool('select');
      this.select([]);
    },

    // ---------- editing
    addBeam(a, b) {
      this.checkpoint();
      const bm = M.addBeam(this.project, this.floorId, a, b);
      if (!bm) { this.undo.pop(); UI.toast('A beam already exists there'); return null; }
      this.changed();
      return bm;
    },
    addColumn(p) {
      this.checkpoint();
      const c = M.addColumn(this.project, this.floorId, p);
      if (!c) { this.undo.pop(); return; }
      this.changed();
      this.status(`Column ${M.label(this.project, c)} added at ${M.gridRef(this.project, p)}`);
    },
    addSlabAt(p) {
      const r = M.detectPanel(this.project, this.floorId, p);
      if (!r) return UI.toast('No closed panel here – a slab needs beams on all four sides');
      this.checkpoint();
      const s = M.addSlab(this.project, this.floorId, r);
      if (!s) { this.undo.pop(); return UI.toast('This panel already has a slab'); }
      this.changed();
      this.status(`Slab ${M.label(this.project, s)} added`);
    },
    deleteIds(ids) {
      if (!ids.length) return;
      this.checkpoint();
      M.deleteMembers(this.project, ids);
      this.selection = [];
      this.changed();
    },
    deleteSelected() { this.deleteIds(this.selection); },
    async rearrange(type) {
      if (!(await UI.confirmBox(`Are you sure to rearrange ${type} marks on this floor?`))) return;
      this.checkpoint();
      M.rearrangeMarks(this.project, this.floorId, type);
      this.changed();
    },
    autoColumns() {
      this.checkpoint();
      const n = M.autoColumns(this.project, this.floorId);
      if (!n) this.undo.pop();
      this.changed();
      UI.toast(n ? `${n} column(s) added at beam ends` : 'Every beam end already has a column or support');
    },
    autoSlabs() {
      this.checkpoint();
      const n = M.autoSlabs(this.project, this.floorId);
      if (!n) this.undo.pop();
      this.changed();
      UI.toast(n ? `${n} slab(s) added` : 'No empty panels found');
    },

    // ---------- analysis
    runAnalysis() {
      const p = this.project;
      if (!p.beams.length) return UI.toast('Add some beams first');
      const t0 = performance.now();
      try {
        this.analysis = SQ.design.run(p);
      } catch (e) {
        console.error(e);
        return UI.modal('Analysis failed', `<p>${UI.esc(e.message)}</p>`);
      }
      this.stale = false;
      const s = this.analysis.summary;
      this.status(`Analysis & design complete in ${Math.round(performance.now() - t0)} ms – ${s.ok} pass, ${s.fail} fail, ${this.analysis.warnings.length} warning(s)`);
      UI.toast(s.fail ? `${s.fail} member(s) failed – see Design Results` : 'All members pass');
      this.refresh();
    },
    showBeamDetail(id) {
      if (!this.analysis) return UI.toast('Run the analysis first (F5)');
      const b = M.findMember(this.project, id);
      UI.modal(`Beam ${M.label(this.project, b)} (${b.b}x${b.h}) – ${M.gridRef(this.project, b.p1)} → ${M.gridRef(this.project, b.p2)}${this.stale ? ' (results out of date)' : ''}`, SQ.results.beamDetailHTML(this, id), [['Close', null, true]], { width: 1040 });
    },
    detailSelected() {
      const b = this.selection.map((id) => M.findMember(this.project, id)).find((m) => m && m.type === 'beam');
      if (!b) return UI.toast('Select a beam first');
      this.showBeamDetail(b.id);
    },
    openReport() {
      if (!this.analysis) return UI.toast('Run the analysis first (F5)');
      SQ.results.openReport(this);
    },

    // ---------- files
    async newProject() {
      if (!(await UI.confirmBox('Start a new empty project? Unsaved changes in the current project will be lost (save it first with File → Save).'))) return;
      this.checkpoint();
      this.project = M.createProject('New Project');
      this.floorId = M.floorsSorted(this.project)[0].id;
      this.analysis = null; this.stale = false; this.selection = [];
      this.changed();
      this.plan.fit();
      UI.gridDialog(this);
    },
    async loadSample() {
      if (!(await UI.confirmBox('Replace the current project with the sample house?'))) return;
      this.checkpoint();
      this.project = M.sampleProject();
      this.floorId = M.floorsSorted(this.project)[0].id;
      this.analysis = null; this.stale = false; this.selection = [];
      this.changed();
      this.plan.fit();
    },
    /**
     * Save text to a file the user chooses. Desktop app: a real Save As dialog (choose any folder).
     * Browser: the Save As picker where supported, otherwise a normal browser download.
     * Resolves true when the file was written.
     */
    async download(name, text, type, kind) {
      this.lastSave = `${new Date().toLocaleTimeString()}: saving ${name}…`;
      try {
        const ok = await this.saveText(name, text, type, kind);
        if (!ok && this.lastSave.endsWith('…')) this.lastSave = `${new Date().toLocaleTimeString()}: ${name} – cancelled`;
        return ok;
      } catch (e) {
        this.lastSave = `${new Date().toLocaleTimeString()}: ${name} – ERROR ${(e && e.message) || e}`;
        SQ.reportError(e, `saving ${name}`);
        return false;
      }
    },
    async saveText(name, text, type, kind) {
      const nat = window.stanlyDesktop;
      if (nat) {
        const r = await nat.saveFile(name, text, kind || 'any');
        if (r.canceled) return false;
        if (r.error) { this.lastSave = `${new Date().toLocaleTimeString()}: ${name} – ERROR ${r.error}`; UI.modal('Could not save the file', `<p>${UI.esc(r.error)}</p><p>Choose another folder, or close the file if it is open in another program (e.g. AutoCAD).</p>`); return false; }
        this.status(`Saved ${r.path}`);
        this.lastSave = `${new Date().toLocaleTimeString()}: saved ${r.path}`;
        UI.toast(`Saved to ${r.path}`);
        return true;
      }
      // claude.ai page viewer: downloads go through its "downloads" capability (DXF is delivered inside a .zip)
      const cap = await this.downloadsCapability();
      if (cap) {
        const isDxf = /\.dxf$/i.test(name);
        const fname = isDxf ? name.replace(/\.dxf$/i, '.zip') : name;
        const data = isDxf ? SQ.dxf.zipFiles([{ name, text }]) : text;
        try {
          await cap.save({ filename: fname, data });
          this.lastSave = `${new Date().toLocaleTimeString()}: saved ${fname} through the page viewer`;
          UI.toast(isDxf ? `Saved ${fname} – unzip it to get ${name} for AutoCAD` : `Saved ${fname}`);
          this.status(isDxf ? `Saved ${fname} (contains ${name})` : `Saved ${fname}`);
          return true;
        } catch (e) {
          const code = e && e.code;
          if (code === 'declined') return false;
          if (code === 'rate_limited') { UI.toast('A save is already waiting for your answer – try again in a moment'); return false; }
          UI.modal('Could not save the file', `<p>The page viewer refused the download (${UI.esc(code || (e && e.message) || 'unknown')}).</p><p>Use the STAnly desktop app (STAnly.exe), or open this page in a browser on a computer.</p>`);
          return false;
        }
      }
      let framed = false;
      try { framed = window.self !== window.top; } catch (e) { framed = true; }
      if (window.showSaveFilePicker && !framed) {
        try {
          const ext = name.slice(name.lastIndexOf('.'));
          const h = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: kind === 'dxf' ? 'AutoCAD drawing (DXF)' : 'STAnly project', accept: { [type || 'application/octet-stream']: [ext] } }] });
          const w = await h.createWritable();
          await w.write(text);
          await w.close();
          UI.toast(`Saved ${h.name}`);
          this.lastSave = `${new Date().toLocaleTimeString()}: saved ${h.name}`;
          return true;
        } catch (e) {
          if (e && e.name === 'AbortError') return false; // user cancelled
          // picker not allowed here: fall back to a download
        }
      }
      const blob = new Blob([text], { type: type || 'application/octet-stream' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      this.lastSave = `${new Date().toLocaleTimeString()}: ${name} handed to the browser as a download${framed ? ' (a page viewer may block it)' : ''}`;
      UI.toast(framed ? `${name}: if no download appears, the page viewer is blocking downloads – use the STAnly desktop app or open the page in its own browser tab.` : `${name} sent to your Downloads folder`);
      return true;
    },
    /** The claude.ai viewer's downloads capability, or null (desktop app, normal browser, or not offered). */
    downloadsCapability() {
      if (!window.claude || typeof window.claude.use !== 'function') return Promise.resolve(null);
      if (!this._dlCap) this._dlCap = window.claude.use('downloads').catch(() => null);
      // never wait long: if the viewer has not answered in 4 s, fall back to a normal download
      return Promise.race([this._dlCap, new Promise((r) => setTimeout(() => r(null), 4000))]);
    },
    saveFile() {
      return this.download(`${String(this.project.name || '').replace(/[^\w-]+/g, '_') || 'project'}.sta.json`, JSON.stringify(this.project, null, 1), 'application/json', 'project');
    },
    loadProjectText(name, txt) {
      try {
        const p = M.normalise(JSON.parse(txt));
        this.checkpoint();
        this.project = p;
        this.floorId = M.floorsSorted(p)[0].id;
        this.analysis = null; this.stale = false; this.selection = [];
        this.changed();
        this.plan.fit();
        UI.toast(`Opened ${name}`);
      } catch (e) { UI.modal('Cannot open file', `<p>${UI.esc(e.message)}</p>`); }
    },
    async openFile() {
      const nat = window.stanlyDesktop;
      if (nat) {
        const r = await nat.openFile();
        if (r.error) UI.modal('Cannot open file', `<p>${UI.esc(r.error)}</p>`);
        else if (!r.canceled) this.loadProjectText(r.name, r.text);
        return;
      }
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.json,.sta,.sqa';
      inp.onchange = () => {
        const f = inp.files[0];
        if (f) f.text().then((txt) => this.loadProjectText(f.name, txt));
      };
      inp.click();
    },

    // ---------- keyboard
    bindKeys() {
      window.addEventListener('keydown', (e) => {
        if (document.querySelector('.modal-back')) return;
        const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName);
        if (e.key === 'F5') { e.preventDefault(); return this.runAnalysis(); }
        if (e.key === 'F3') { e.preventDefault(); return this.toggleSnap(); }
        if (typing) return;
        const k = e.key.toLowerCase();
        if (e.ctrlKey || e.metaKey) {
          const map = { z: () => this.undoAction(), y: () => this.redoAction(), s: () => this.saveFile(), o: () => this.openFile(), a: () => this.selectAll(), n: () => this.newProject(), e: () => UI.dxfDialog(this) };
          if (map[k]) { e.preventDefault(); map[k](); }
          return;
        }
        if (e.key === ' ') { this.spaceDown = true; e.preventDefault(); return; }
        if (e.key === 'Escape') return this.cancel();
        if (e.key === 'Delete' || e.key === 'Backspace') return this.deleteSelected();
        if (e.key === 'PageUp') return this.stepFloor(1);
        if (e.key === 'PageDown') return this.stepFloor(-1);
        const tools = { v: 'select', b: 'beam', c: 'column', s: 'slab' };
        if (tools[k]) return this.setTool(tools[k]);
        if (k === 'f') return this.plan.fit();
        if (k === '+' || k === '=') return this.plan.zoom(1.25);
        if (k === '-') return this.plan.zoom(0.8);
      });
      window.addEventListener('keyup', (e) => { if (e.key === ' ') this.spaceDown = false; });
    },
  };

  SQ.app = App;
  window.addEventListener('DOMContentLoaded', () => App.init());
})(window);
