// Bridge between the STAnly page and the desktop shell: real Save / Open dialogs.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('stanlyDesktop', {
  /** Show a Save As dialog and write the text. Resolves { path } or { canceled: true } or { error }. */
  saveFile: (name, text, kind) => ipcRenderer.invoke('stanly:save-file', { name, text, kind }),
  /** Show an Open dialog. Resolves { path, name, text } or { canceled: true } or { error }. */
  openFile: () => ipcRenderer.invoke('stanly:open-file'),
  /** Open the folder holding a saved file in Explorer. */
  showInFolder: (p) => ipcRenderer.invoke('stanly:show-in-folder', p),
});
