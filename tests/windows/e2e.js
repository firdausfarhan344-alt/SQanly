// Windows end-to-end check of the packaged app (run by .github/workflows/windows-app-test.yml).
// Launches dist/STAnly-win-x64/STAnly.exe, clicks the real toolbar / menu buttons with the mouse and checks
// that the DXF and project files are written. Results are printed as GitHub annotations (::notice / ::error).
const { _electron: electron } = require('playwright');
const fs = require('fs');
const path = require('path');
const os = require('os');

const EXE = process.env.STANLY_EXE || path.resolve(__dirname, '../../dist', `STAnly-v${require('../../package.json').version}-win-x64`, 'STAnly.exe');
const ARGS = process.env.STANLY_APP ? [process.env.STANLY_APP] : [];
const SHOTS = path.resolve(__dirname, '../../dist/e2e');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'stanly-'));
fs.mkdirSync(SHOTS, { recursive: true });
const results = [];
const note = (ok, msg) => { results.push(ok); console.log(`::${ok ? 'notice' : 'error'} title=${ok ? 'PASS' : 'FAIL'}::${msg.replace(/\r?\n/g, ' ')}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await wait(200); } return false; }

(async () => {
  const app = await electron.launch({ executablePath: EXE, args: ARGS, timeout: 60000 });
  const win = await app.firstWindow();
  const logs = [];
  win.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`${m.type()}: ${m.text()}`); });
  win.on('pageerror', (e) => logs.push(`uncaught: ${e.message}`));
  await win.waitForLoadState('domcontentloaded');
  await wait(2500);
  const env = await win.evaluate(() => ({ version: document.querySelector('.ver')?.textContent, bridge: typeof window.stanlyDesktop, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, ua: navigator.userAgent }));
  note(env.bridge === 'object', `environment ${JSON.stringify(env)}`);
  await win.screenshot({ path: path.join(SHOTS, '0-start.png') });

  // answer the native Save As dialog automatically (a real dialog would wait for a person)
  await app.evaluate(({ dialog }, [out, sep]) => {
    globalThis.__dialogs = [];
    dialog.showSaveDialog = async (w, o) => { globalThis.__dialogs.push(o.title + ' | ' + o.defaultPath); return { canceled: false, filePath: out + sep + o.defaultPath.split(/[\\/]/).pop() }; };
  }, [OUT, path.sep]);
  const files = () => fs.readdirSync(OUT);

  // 1. DXF toolbar button, real mouse click
  try {
    await win.click('button[title="Export drawings to AutoCAD (DXF)"]', { timeout: 5000 });
    const opened = await until(() => win.evaluate(() => !!document.querySelector('.modal-head') && document.querySelector('.modal-head').textContent.includes('DXF')), 4000);
    note(opened, 'DXF toolbar button opens the export dialog');
    await win.screenshot({ path: path.join(SHOTS, '1-dxf-dialog.png') });
    await win.click('.modal-foot >> text=Export DXF', { timeout: 5000 });
    const ok = await until(() => files().some((f) => f.endsWith('.dxf')));
    note(ok, `Export DXF writes a file: ${JSON.stringify(files())}`);
  } catch (e) { note(false, 'DXF toolbar click failed: ' + e.message.split('\n').slice(0, 3).join(' | ')); }
  await win.screenshot({ path: path.join(SHOTS, '2-after-dxf.png') });

  // 2. File menu > Save as file
  try {
    await win.click('.menu-title >> text=File', { timeout: 5000 });
    await win.click('.menu-item >> text=Save as file', { timeout: 5000 });
    const ok = await until(() => files().some((f) => f.endsWith('.json')));
    note(ok, `File > Save as file writes a project: ${JSON.stringify(files())}`);
  } catch (e) { note(false, 'File menu save failed: ' + e.message.split('\n').slice(0, 3).join(' | ')); }

  // 3. Ctrl+S and Ctrl+E keyboard shortcuts
  try {
    for (const f of files()) fs.unlinkSync(path.join(OUT, f));
    await win.keyboard.press('Control+s');
    note(await until(() => files().some((f) => f.endsWith('.json'))), 'Ctrl+S saves the project');
    await win.keyboard.press('Control+e');
    note(await until(() => win.evaluate(() => (document.querySelector('.modal-head')?.textContent || '').includes('DXF')), 3000), 'Ctrl+E opens the DXF dialog');
  } catch (e) { note(false, 'keyboard shortcuts failed: ' + e.message.split('\n')[0]); }

  // 4. the same after Analyse & Design (F5) and a status message
  try {
    await win.evaluate(() => document.querySelectorAll('.modal-back').forEach((m) => m.remove()));
    await win.keyboard.press('F5');
    await wait(3000);
    await win.click('button[title="Export drawings to AutoCAD (DXF)"]', { timeout: 5000 });
    await win.click('.modal-foot >> text=Export DXF', { timeout: 5000 });
    note(await until(() => files().filter((f) => f.endsWith('.dxf')).length > 0), 'DXF after analysis');
  } catch (e) { note(false, 'DXF after analysis failed: ' + e.message.split('\n').slice(0, 3).join(' | ')); }
  await win.screenshot({ path: path.join(SHOTS, '3-end.png') });

  const dialogs = await app.evaluate(() => globalThis.__dialogs);
  console.log(`::notice title=dialogs::${JSON.stringify(dialogs)}`);
  if (logs.length) console.log(`::warning title=page console::${logs.slice(0, 15).join(' || ').replace(/\r?\n/g, ' ')}`);
  await app.close();
  const failed = results.filter((x) => !x).length;
  console.log(`::${failed ? 'error' : 'notice'} title=summary::${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log(`::error title=crash::${e.message.split('\n').slice(0, 4).join(' | ')}`); process.exit(1); });
