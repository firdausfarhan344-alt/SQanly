// STAnly desktop shell (Electron): opens the app in its own window.
const { app, BrowserWindow, Menu, shell, dialog, ipcMain, screen } = require('electron');
const path = require('path');
const fs = require('fs');

// ---------------------------------------------------------------- file dialogs (Save As / Open)
const FILTERS = {
  dxf: [{ name: 'AutoCAD drawing (DXF)', extensions: ['dxf'] }],
  project: [{ name: 'STAnly project', extensions: ['json'] }],
  any: [{ name: 'All files', extensions: ['*'] }],
};
const prefsFile = () => path.join(app.getPath('userData'), 'folders.json');
function lastFolder(kind) {
  try {
    const d = JSON.parse(fs.readFileSync(prefsFile(), 'utf8'))[kind];
    if (d && fs.existsSync(d)) return d;
  } catch (e) { /* first run */ }
  return app.getPath('documents');
}
function rememberFolder(kind, file) {
  let prefs = {};
  try { prefs = JSON.parse(fs.readFileSync(prefsFile(), 'utf8')); } catch (e) { /* first run */ }
  prefs[kind] = path.dirname(file);
  try { fs.writeFileSync(prefsFile(), JSON.stringify(prefs)); } catch (e) { /* not critical */ }
}
const savedPaths = new Set(); // only folders the user picked may be opened in Explorer

ipcMain.handle('stanly:save-file', async (e, { name, text, kind }) => {
  const k = FILTERS[kind] ? kind : 'any';
  const win = BrowserWindow.fromWebContents(e.sender);
  const safe = String(name || 'file').replace(/[\\/:*?"<>|]+/g, '_');
  const r = await dialog.showSaveDialog(win, {
    title: k === 'dxf' ? 'Export to AutoCAD (DXF)' : 'Save STAnly project',
    defaultPath: path.join(lastFolder(k), safe),
    filters: [...FILTERS[k], ...FILTERS.any],
  });
  if (r.canceled || !r.filePath) return { canceled: true };
  try {
    await fs.promises.writeFile(r.filePath, String(text), 'utf8');
  } catch (err) {
    return { error: err.message };
  }
  rememberFolder(k, r.filePath);
  savedPaths.add(r.filePath);
  return { path: r.filePath };
});

ipcMain.handle('stanly:open-file', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, { title: 'Open STAnly project', defaultPath: lastFolder('project'), properties: ['openFile'], filters: [{ name: 'STAnly project', extensions: ['json', 'sta', 'sqa'] }, ...FILTERS.any] });
  if (r.canceled || !r.filePaths.length) return { canceled: true };
  try {
    const text = await fs.promises.readFile(r.filePaths[0], 'utf8');
    rememberFolder('project', r.filePaths[0]);
    return { path: r.filePaths[0], name: path.basename(r.filePaths[0]), text };
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle('stanly:show-in-folder', (e, p) => { if (savedPaths.has(p)) shell.showItemInFolder(p); });

function createWindow() {
  // fit the screen (laptops and Windows display scaling make 1440×900 larger than the screen, hiding buttons off its edges)
  const area = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    width: Math.min(1440, area.width),
    height: Math.min(900, area.height),
    minWidth: Math.min(900, area.width),
    minHeight: Math.min(560, area.height),
    show: false,
    title: 'STAnly – Structural Analysis & RC Design',
    backgroundColor: '#1b212b',
    icon: path.join(__dirname, '..', 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'preload.js') },
  });
  // Any other download (e.g. from the report window) also asks where to save instead of failing silently.
  win.webContents.session.on('will-download', (ev, item) => {
    const ext = path.extname(item.getFilename()).slice(1).toLowerCase();
    item.setSaveDialogOptions({ defaultPath: path.join(lastFolder(ext === 'dxf' ? 'dxf' : 'project'), item.getFilename()) });
  });
  win.once('ready-to-show', () => { if (area.width < 1500 || area.height < 950) win.maximize(); win.show(); });
  win.loadFile(path.join(__dirname, '..', 'index.html'));
  // Report opens in a new app window; external links open in the default browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url === 'about:blank' || url === '') {
      return { action: 'allow', overrideBrowserWindowOptions: { width: 1000, height: 900, autoHideMenuBar: true, title: 'STAnly report' } };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

Menu.setApplicationMenu(null);
if (process.platform === 'win32') app.setAppUserModelId('STAnly'); // own taskbar group and icon
app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
