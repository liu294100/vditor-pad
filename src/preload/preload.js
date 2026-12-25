'use strict';

// 预加载脚本：通过 contextBridge 暴露最小化的 API（渲染进程不直接接触 Node）
const { contextBridge, ipcRenderer, webUtils } = require('electron');

function on(channel, fn) {
  const wrapped = (_e, ...args) => fn(...args);
  ipcRenderer.on(channel, wrapped);
  return () => ipcRenderer.removeListener(channel, wrapped);
}
const invoke = (ch) => (...args) => ipcRenderer.invoke(ch, ...args);
const send = (ch) => (...args) => ipcRenderer.send(ch, ...args);

contextBridge.exposeInMainWorld('vp', {
  ready: invoke('app:ready'),
  setSettings: invoke('settings:set'),
  command: send('app:command'),
  uiState: send('ui:state'),
  popupMenu: send('menu:popup'),

  openDialog: invoke('doc:open-dialog'),
  readDoc: invoke('doc:read'),
  saveDoc: invoke('doc:save'),
  reportState: send('doc:state'),
  confirmUnsaved: invoke('doc:confirm-unsaved'),
  forceClose: send('win:force-close'),
  newWindow: (opts) => ipcRenderer.send('win:new', opts || {}),

  openFolderDialog: invoke('folder:open-dialog'),
  setFolder: invoke('folder:set'),
  listDir: invoke('folder:list'),
  scanFolder: invoke('folder:scan'),
  searchFolder: invoke('folder:search'),
  createFile: invoke('fs:create-file'),
  createDir: invoke('fs:create-dir'),
  rename: invoke('fs:rename'),
  trash: invoke('fs:trash'),
  exists: invoke('fs:exists'),

  saveImage: invoke('image:save'),
  pickImages: invoke('image:pick'),
  picgo: invoke('image:picgo'),
  copyImage: invoke('image:copy-to-clipboard'),
  exportFile: invoke('export:file'),
  readVditorAsset: invoke('vditor:read-asset'),
  readSample: invoke('sample:read'),

  historyList: invoke('history:list'),
  historyRead: invoke('history:read'),
  historyDiff: invoke('history:diff'),
  historySnapshot: invoke('history:snapshot'),

  themeList: invoke('theme:list'),
  themeInfo: invoke('theme:info'),
  opencc: invoke('text:opencc'),

  aiSetKey: invoke('ai:set-key'),
  aiModels: invoke('ai:models'),
  aiDetect: invoke('ai:detect'),
  aiChat: send('ai:chat'),
  aiAbort: send('ai:abort'),
  onAiChunk: (fn) => on('ai:chunk', fn),
  onAiDone: (fn) => on('ai:done', fn),
  onAiError: (fn) => on('ai:error', fn),

  openWhiteboard: invoke('wb:open'),
  wbLoad: invoke('wb:load'),
  wbSave: invoke('wb:save'),
  onWhiteboardSaved: (fn) => on('whiteboard:saved', fn),

  openExternal: send('shell:open-external'),
  showItem: send('shell:show-item'),
  openPath: send('shell:open-path'),

  // Electron 32+ 移除了 File.path，需要通过 webUtils 取得拖入文件的真实路径
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch (_) {
      return '';
    }
  },

  onCommand: (fn) => on('cmd', fn),
  onSettings: (fn) => on('settings:changed', fn),
  onExternalChange: (fn) => on('doc:external-change', fn),
  onThemeUpdated: (fn) => on('theme:updated', fn),
});
