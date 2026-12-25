'use strict';

const { app, BrowserWindow, Tray, Menu, ipcMain, dialog, shell, protocol, net, nativeTheme, nativeImage, clipboard } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const { Store } = require('./store');
const { buildMenu, buildPopup } = require('./menu');
const { BY_ID } = require('../renderer/commands');
const i18n = require('./i18n');
const fileio = require('./fileio');
const feat = require('./features');
const pkg = require('../../package.json');

// 冒烟测试模式（仅当设置了 VP_SMOKE 环境变量）
const SMOKE = process.env.VP_SMOKE ? require('./smoke').setup() : false;

const APP_ID = 'com.liu294100.vditorpad';
const APP_NAME = 'VditorPad';
const HOMEPAGE = pkg.homepage || 'https://github.com/liu294100/vditor-pad';
const isMac = process.platform === 'darwin';
const isWin = process.platform === 'win32';

const ROOT = path.join(__dirname, '..', '..');
const RENDERER_DIR = path.join(ROOT, 'src', 'renderer');
const ASSETS_DIR = path.join(ROOT, 'assets');
const VDITOR_DIR = path.dirname(require.resolve('vditor/package.json'));
const VDITOR_VERSION = require('vditor/package.json').version;
// 渲染进程可以加载的 npm 静态资源（白板等）
const NPM_DIRS = {
  excalidraw: path.join(path.dirname(require.resolve('@excalidraw/excalidraw/package.json')), 'dist'),
  react: path.join(path.dirname(require.resolve('react/package.json')), 'umd'),
  'react-dom': path.join(path.dirname(require.resolve('react-dom/package.json')), 'umd'),
};
const ARCHIVE_RE = /\.(mdz|textpack)$/i;

app.setName(APP_NAME);
if (isWin) app.setAppUserModelId(APP_ID); // 任务栏分组、通知、跳转列表都依赖它

// app://local/            页面与 Vditor 资源（同源，Vditor 的同步 XHR 才能工作）
// app://local/@fs/<路径>   读取本地文件（Markdown 中引用的图片等）；@fs~N 用于刷新缓存
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

let store;
let tray = null;
let isQuitting = false;
const pendingOpen = [];
/** 文档窗口：webContents.id → 状态 */
const docs = new Map();
/** 白板窗口：文件路径（小写）→ BrowserWindow */
const boards = new Map();
let lastFocusedId = null;

function parseArgs(argv, cwd = process.cwd()) {
  const args = argv.slice(app.isPackaged ? 1 : 2);
  const files = [];
  let hidden = false;
  let newDoc = false;
  for (const a of args) {
    if (a === '--hidden') hidden = true;
    else if (a === '--new') newDoc = true;
    else if (!a.startsWith('-') && a !== '.') {
      const p = path.resolve(cwd, a);
      if (fs.existsSync(p)) files.push(p);
    }
  }
  return { files, hidden, newDoc };
}

const samePath = (a, b) => !!a && !!b && (isWin ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b));

// ───────────────────────── 协议 ─────────────────────────
function insideDir(base, target) {
  const rel = path.relative(base, target);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function registerProtocol() {
  protocol.handle('app', async (request) => {
    const url = new URL(request.url);
    let pathname = decodeURIComponent(url.pathname);
    let file = null;
    let noCache = false;
    const fsMatch = /^\/@fs(?:~\d+)?\/(.*)$/.exec(pathname);
    if (fsMatch) {
      let p = fsMatch[1];
      if (!isWin) p = `/${p.replace(/^\/+/, '')}`;
      file = path.normalize(p);
      noCache = true;
    } else if (pathname.startsWith('/vditor/')) {
      const target = path.join(VDITOR_DIR, pathname.slice(8));
      if (insideDir(VDITOR_DIR, target)) file = target;
    } else if (pathname.startsWith('/npm/')) {
      const [, , name, ...rest] = pathname.split('/');
      const base = NPM_DIRS[name];
      if (base) {
        const target = path.join(base, ...rest);
        if (insideDir(base, target)) file = target;
      }
    } else {
      if (pathname === '/' || pathname === '') pathname = '/index.html';
      if (pathname.startsWith('/assets/')) {
        const target = path.join(ASSETS_DIR, pathname.slice(8));
        if (insideDir(ASSETS_DIR, target)) file = target;
      } else {
        const target = path.join(RENDERER_DIR, pathname);
        if (insideDir(RENDERER_DIR, target)) file = target;
      }
    }
    if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return new Response('Not Found', { status: 404 });
    const res = await net.fetch(pathToFileURL(file).toString());
    if (!noCache) return res;
    const headers = new Headers(res.headers);
    headers.set('Cache-Control', 'no-store');
    return new Response(res.body, { status: res.status, headers });
  });
}

// ───────────────────────── 窗口 ─────────────────────────
const iconPath = () => path.join(ASSETS_DIR, isWin ? 'icon.ico' : 'icon.png');
const docWindows = () => [...docs.values()].map((d) => d.win).filter((w) => !w.isDestroyed());

function focusedDocWindow() {
  const f = BrowserWindow.getFocusedWindow();
  if (f && docs.has(f.webContents.id)) return f;
  if (lastFocusedId && docs.has(lastFocusedId)) return docs.get(lastFocusedId).win;
  return docWindows()[0];
}

const stateOf = (sender) => docs.get(sender.id);

function publicSettings() {
  const s = store.get();
  const ai = { ...(s.ai || {}) };
  ai.hasKey = !!ai.keyEnc;
  delete ai.keyEnc;
  const lang = currentLang();
  const dict = i18n.dict(lang);
  return {
    ...s,
    ai,
    _lang: lang,
    _dict: dict,
    _labels: Object.fromEntries(Object.keys(BY_ID).map((id) => [id, i18n.cmdLabel(dict, id)])),
    _langs: i18n.LANGS,
    _vditorLang: i18n.VDITOR_LANG[lang] || 'en_US',
  };
}

function currentLang() {
  return i18n.resolveLang(store ? store.get('language') : 'auto', app.getLocale());
}
const D = () => i18n.dict(currentLang());
const T = (key, vars) => i18n.t(D(), key, vars);

function createWindow({ files = [], folder = undefined, hidden = false, sample = false } = {}) {
  const s = store.get();
  const b = s.bounds || {};
  const offset = docWindows().length * 24;
  const win = new BrowserWindow({
    width: b.width || 1200,
    height: b.height || 800,
    x: b.x !== undefined && offset === 0 ? b.x : undefined,
    y: b.y !== undefined && offset === 0 ? b.y : undefined,
    minWidth: 640,
    minHeight: 420,
    title: APP_NAME,
    icon: iconPath(),
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#2f363d' : '#ffffff',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: !!s.spellcheck,
    },
  });
  if (b.maximized && offset === 0) win.maximize();

  const id = win.webContents.id;
  const state = {
    win,
    tabs: [],
    forceClose: false,
    init: { files, sample, folder: folder === undefined ? s.lastFolder : folder },
    ui: { mode: s.mode },
    watchers: new Map(),
    lastContent: new Map(),
  };
  docs.set(id, state);

  win.once('ready-to-show', () => {
    if (!hidden) win.show();
  });
  win.on('focus', () => {
    lastFocusedId = id;
    refreshMenus();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    openLink(win, url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith('app://local/index.html')) return;
    e.preventDefault();
    openLink(win, url);
  });
  win.webContents.on('context-menu', (_e, params) => {
    // 输入框（查找、命令面板等）使用系统默认的编辑菜单；编辑器内由渲染进程弹出 Typora 式菜单
    if (params.isEditable && params.formControlType && params.formControlType !== 'none' && params.formControlType !== 'text-area') {
      Menu.buildFromTemplate([{ role: 'cut', label: '剪切' }, { role: 'copy', label: '复制' }, { role: 'paste', label: '粘贴' }, { role: 'selectAll', label: '全选' }]).popup({ window: win });
    }
  });

  win.on('close', (e) => {
    rememberBounds(win);
    if (state.forceClose) return;
    if (!isQuitting && store.get('closeToTray') && tray && docWindows().length === 1) {
      e.preventDefault();
      win.hide();
      return;
    }
    if (state.tabs.some((t) => t.dirty)) {
      e.preventDefault();
      win.show();
      win.webContents.send('cmd', 'request-close');
    }
  });
  win.on('closed', () => {
    unwatchAll(state);
    docs.delete(id);
    if (lastFocusedId === id) lastFocusedId = null;
  });

  win.loadURL('app://local/index.html');
  return win;
}

function rememberBounds(win) {
  if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
  const maximized = win.isMaximized();
  const bounds = maximized ? store.get('bounds') || {} : win.getBounds();
  store.set({ bounds: { ...bounds, maximized } });
}

function showWindow(win) {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  return win;
}

function sendCmd(win, name, arg) {
  win = win && !win.isDestroyed() && docs.has(win.webContents.id) ? win : focusedDocWindow();
  if (!win) {
    win = createWindow();
    win.webContents.once('did-finish-load', () => setTimeout(() => win.webContents.send('cmd', name, arg), 600));
    return;
  }
  showWindow(win);
  win.webContents.send('cmd', name, arg);
}

function openLink(win, url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'app:' && /^\/@fs/.test(u.pathname)) {
      const p = feat.fsUrlToPath(`app://local${u.pathname}`);
      if (p && (fileio.isMarkdown(p) || ARCHIVE_RE.test(p)) && fs.existsSync(p)) openFromOS(p, win);
      else if (p && fs.existsSync(p)) shell.openPath(p);
      return;
    }
    if (['http:', 'https:', 'mailto:'].includes(u.protocol)) shell.openExternal(url);
  } catch (_) {
    /* ignore */
  }
}

function resolveOpenable(p) {
  if (ARCHIVE_RE.test(p)) {
    try {
      return feat.unpackArchive(p);
    } catch (err) {
      dialog.showMessageBox({ type: 'error', message: '无法打开压缩文档', detail: String(err.message || err) });
      return null;
    }
  }
  return p;
}

// 系统传入的路径（命令行 / 资源管理器 / 拖到任务栏图标 / macOS open-file / 文档内链接）
function openFromOS(p, preferWin) {
  if (!app.isReady()) {
    pendingOpen.push(p);
    return;
  }
  let stat;
  try {
    stat = fs.statSync(p);
  } catch (_) {
    return;
  }
  if (stat.isDirectory()) {
    const win = preferWin || focusedDocWindow();
    if (win) sendCmd(win, 'open-folder', p);
    else createWindow({ folder: p });
    return;
  }
  p = resolveOpenable(p);
  if (!p) return;
  for (const d of docs.values()) {
    if (d.tabs.some((t) => samePath(t.path, p))) {
      showWindow(d.win);
      d.win.webContents.send('cmd', 'activate-path', p);
      return;
    }
  }
  const win = preferWin && !preferWin.isDestroyed() ? preferWin : focusedDocWindow();
  if (win) sendCmd(win, 'open-path', p);
  else createWindow({ files: [p] });
}

// ───────────────────────── 文件监视（所有标签） ─────────────────────────
function unwatchAll(state) {
  for (const [p, fn] of state.watchers) fs.unwatchFile(p, fn);
  state.watchers.clear();
}

function syncWatchers(state) {
  const want = new Set(state.tabs.map((t) => t.path).filter(Boolean));
  for (const [p, fn] of state.watchers) {
    if (!want.has(p)) {
      fs.unwatchFile(p, fn);
      state.watchers.delete(p);
    }
  }
  for (const p of want) {
    if (state.watchers.has(p)) continue;
    const fn = async (curr, prev) => {
      if (state.win.isDestroyed() || curr.mtimeMs === prev.mtimeMs) return;
      if (!curr.mtimeMs) {
        state.win.webContents.send('doc:external-change', { path: p, deleted: true });
        return;
      }
      try {
        const doc = await fileio.readDocument(p);
        if (doc.content === state.lastContent.get(p)) return; // 自己保存触发的
        state.lastContent.set(p, doc.content);
        state.win.webContents.send('doc:external-change', doc);
      } catch (_) {
        /* ignore */
      }
    };
    fs.watchFile(p, { interval: 1000 }, fn);
    state.watchers.set(p, fn);
  }
}

// ───────────────────────── 白板窗口（Excalidraw） ─────────────────────────
function openWhiteboard(file, owner, isNew) {
  const key = file.toLowerCase();
  const existing = boards.get(key);
  if (existing && !existing.isDestroyed()) {
    showWindow(existing);
    return;
  }
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    title: `白板 - ${path.basename(file)}`,
    icon: iconPath(),
    backgroundColor: '#ffffff',
    webPreferences: { preload: path.join(__dirname, '..', 'preload', 'preload.js'), contextIsolation: true, sandbox: true },
  });
  win.removeMenu();
  win.__board = { file, ownerId: owner ? owner.webContents.id : null, isNew: !!isNew };
  boards.set(key, win);
  win.on('closed', () => boards.delete(key));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.loadURL(`app://local/whiteboard.html?file=${encodeURIComponent(file)}&lang=${encodeURIComponent(i18n.EXCALIDRAW_LANG[currentLang()] || 'en')}&save=${encodeURIComponent(T('wb.saveToDoc'))}`);
  return win;
}

// ───────────────────────── 托盘 ─────────────────────────
function trayIcon() {
  if (isMac) {
    const img = nativeImage.createFromPath(path.join(ASSETS_DIR, 'trayTemplate.png'));
    img.setTemplateImage(true);
    return img;
  }
  if (isWin) return nativeImage.createFromPath(path.join(ASSETS_DIR, 'icon.ico'));
  return nativeImage.createFromPath(path.join(ASSETS_DIR, 'tray.png'));
}

function buildTrayMenu() {
  const s = store.get();
  const recent = (s.recent || []).slice(0, 8).map((p) => ({ label: path.basename(p), sublabel: p, click: () => openFromOS(p) }));
  return Menu.buildFromTemplate([
    { label: T('tray.show'), click: () => showWindow(focusedDocWindow()) },
    { type: 'separator' },
    { label: T('tray.newDoc'), click: () => sendCmd(focusedDocWindow(), 'new-tab') },
    { label: i18n.cmdLabel(D(), 'new-window'), click: () => showWindow(createWindow({ folder: null })) },
    { label: T('tray.openFile'), click: () => sendCmd(focusedDocWindow(), 'open') },
    { label: T('sub.recent'), enabled: recent.length > 0, submenu: recent.length ? recent : [{ label: T('tray.empty'), enabled: false }] },
    { type: 'separator' },
    { label: T('tray.ai'), click: () => sendCmd(focusedDocWindow(), 'ai-chat') },
    { type: 'separator' },
    { label: i18n.cmdLabel(D(), 'toggle-tray'), type: 'checkbox', checked: !!s.closeToTray, click: (i) => applySettings({ closeToTray: i.checked }) },
    { label: i18n.cmdLabel(D(), 'toggle-login'), type: 'checkbox', checked: !!s.openAtLogin, click: (i) => applySettings({ openAtLogin: i.checked }) },
    { type: 'separator' },
    { label: T('tray.exit'), click: () => quitApp() },
  ]);
}

function createTray() {
  tray = new Tray(trayIcon());
  tray.setToolTip(`${APP_NAME} - Markdown`);
  tray.setContextMenu(buildTrayMenu());
  tray.on('click', () => {
    const win = focusedDocWindow();
    if (win && win.isVisible() && win.isFocused() && !isMac) win.hide();
    else showWindow(win);
  });
  tray.on('double-click', () => showWindow(focusedDocWindow()));
}

// ───────────────────────── 命令 / 菜单 ─────────────────────────
/** 主进程可直接处理的命令；其余转发给渲染进程 */
function runCommand(win, id, argOverride) {
  const c = BY_ID[id] || {};
  const cmd = c.cmd || id;
  const arg = argOverride !== undefined ? argOverride : c.arg;
  win = win && !win.isDestroyed() ? win : focusedDocWindow();
  switch (cmd) {
    case 'new-window':
      return showWindow(createWindow({ folder: null }));
    case 'quit':
      return quitApp();
    case 'close-window':
      return win && win.close();
    case 'fullscreen':
      return win && win.setFullScreen(!win.isFullScreen());
    case 'devtools':
      return win && win.webContents.toggleDevTools();
    case 'toggle-setting':
      return applySettings({ [arg]: !store.get(arg) });
    case 'set-setting':
      return applySettings({ [arg[0]]: arg[1] });
    case 'open-theme-folder':
      fs.mkdirSync(feat.themesDir(), { recursive: true });
      return shell.openPath(feat.themesDir());
    case 'vditor-docs':
      return shell.openExternal('https://b3log.org/vditor/');
    case 'homepage':
      return shell.openExternal(HOMEPAGE);
    case 'open-config':
      return shell.openPath(app.getPath('userData'));
    case 'check-update':
      return checkUpdate(true);
    case 'about':
      return showAbout();
    default:
      return sendCmd(win, id);
  }
}

function menuCtx() {
  return {
    run: (win, id) => runCommand(win, id),
    runWith: (win, cmd, arg) => runCommand(win, cmd, arg),
    dict: D,
    settings: () => store.get(),
    uiState: () => {
      const w = focusedDocWindow();
      return w ? docs.get(w.webContents.id)?.ui : {};
    },
    recent: () => store.get('recent') || [],
    themes: () => feat.listThemes(),
    openRecent: (p) => {
      if (!fs.existsSync(p)) {
        dialog.showMessageBox({ type: 'warning', message: '文件不存在', detail: p });
        store.set({ recent: store.get('recent').filter((x) => x !== p) });
        refreshMenus();
        return;
      }
      openFromOS(p);
    },
    clearRecent: () => {
      store.clearRecent();
      if (isWin || isMac) app.clearRecentDocuments();
      refreshMenus();
    },
  };
}

let menuTimer = null;
function refreshMenus() {
  clearTimeout(menuTimer);
  menuTimer = setTimeout(() => {
    Menu.setApplicationMenu(buildMenu(menuCtx()));
    if (tray) tray.setContextMenu(buildTrayMenu());
    if (isMac) {
      app.dock?.setMenu(
        Menu.buildFromTemplate([
          { label: '新建窗口', click: () => showWindow(createWindow({ folder: null })) },
          { label: '打开文件…', click: () => sendCmd(focusedDocWindow(), 'open') },
        ]),
      );
    }
  }, 30);
}

function applyLoginItem(enable) {
  try {
    if (isMac) app.setLoginItemSettings({ openAtLogin: enable, openAsHidden: true });
    else app.setLoginItemSettings({ openAtLogin: enable, args: ['--hidden'] });
  } catch (err) {
    console.error('[login-item]', err);
  }
}

function applySettings(patch) {
  const before = store.get();
  if (patch.ai) patch = { ...patch, ai: { ...before.ai, ...patch.ai, keyEnc: before.ai?.keyEnc || '' } };
  const s = store.set(patch);
  if ('theme' in patch) nativeTheme.themeSource = s.theme;
  if ('openAtLogin' in patch && before.openAtLogin !== s.openAtLogin) applyLoginItem(s.openAtLogin);
  if ('spellcheck' in patch) for (const w of docWindows()) w.webContents.session.setSpellCheckerEnabled(!!s.spellcheck);
  const pub = publicSettings();
  for (const w of docWindows()) w.webContents.send('settings:changed', pub);
  refreshMenus();
  return pub;
}

function quitApp() {
  isQuitting = true;
  app.quit();
}

function setupJumpList() {
  if (!isWin) return;
  try {
    app.setUserTasks([
      {
        program: process.execPath,
        arguments: app.isPackaged ? '--new' : `"${ROOT}" --new`,
        iconPath: process.execPath,
        iconIndex: 0,
        title: '新建窗口',
        description: '打开一个新的 VditorPad 窗口',
      },
    ]);
  } catch (_) {
    /* ignore */
  }
}

function showAbout() {
  dialog.showMessageBox(focusedDocWindow(), {
    type: 'info',
    title: '关于 VditorPad',
    icon: nativeImage.createFromPath(path.join(ASSETS_DIR, 'icon.png')),
    message: `VditorPad v${app.getVersion()}`,
    detail: [
      '以 Vditor 为核心的本地 Markdown 编辑器：Typora 式的菜单、标签页与写作体验，SoloMD 式的多视图、脑图、白板、版本历史、多格式导出与本地 AI。',
      '',
      `Vditor ${VDITOR_VERSION}`,
      `Electron ${process.versions.electron} · Chromium ${process.versions.chrome} · Node ${process.versions.node}`,
      '',
      `配置目录：${app.getPath('userData')}`,
      HOMEPAGE,
    ].join('\n'),
    buttons: ['确定'],
  });
}

function compareVersion(a, b) {
  const pa = String(a).replace(/^v/, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b).replace(/^v/, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

async function checkUpdate(manual) {
  const win = focusedDocWindow();
  const m = /github\.com\/([^/]+\/[^/]+)/.exec(HOMEPAGE);
  if (!m) return;
  try {
    const res = await net.fetch(`https://api.github.com/repos/${m[1]}/releases/latest`, {
      headers: { 'User-Agent': `${APP_NAME}/${app.getVersion()}`, Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const latest = json.tag_name || '';
    if (compareVersion(latest, app.getVersion()) > 0) {
      const { response } = await dialog.showMessageBox(win, {
        type: 'info',
        message: `发现新版本 ${latest}`,
        detail: `当前版本 v${app.getVersion()}`,
        buttons: ['前往下载', '稍后'],
        defaultId: 0,
      });
      if (response === 0) shell.openExternal(json.html_url || `${HOMEPAGE}/releases`);
    } else if (manual) {
      dialog.showMessageBox(win, { type: 'info', message: '已是最新版本', detail: `当前版本 v${app.getVersion()}` });
    }
  } catch (err) {
    if (manual) dialog.showMessageBox(win, { type: 'warning', message: '检查更新失败', detail: String(err.message || err) });
  }
}

// ───────────────────────── 对话框（冒烟测试时自动选择默认路径） ─────────────────────────
async function pickSave(win, opts) {
  if (SMOKE) return opts.defaultPath;
  const r = await dialog.showSaveDialog(win, opts);
  return r.canceled ? null : r.filePath;
}

// ───────────────────────── IPC ─────────────────────────
const MD_FILTERS = [
  { name: 'Markdown', extensions: ['md', 'markdown', 'mdown', 'mkd', 'mkdn', 'mdx'] },
  { name: 'Markdown 压缩包', extensions: ['mdz', 'textpack'] },
  { name: '文本文件', extensions: ['txt'] },
  { name: '所有文件', extensions: ['*'] },
];

function registerIpc() {
  ipcMain.handle('app:ready', async (e) => {
    const st = stateOf(e.sender);
    let sample = null;
    if (st?.init?.sample) sample = { ...(await fileio.readDocument(path.join(ASSETS_DIR, 'sample.md'))), path: null };
    let folder = st?.init?.folder || null;
    if (folder && !fs.existsSync(folder)) folder = null;
    return {
      settings: publicSettings(),
      files: (st?.init?.files || []).map(resolveOpenable).filter(Boolean),
      sample,
      folder,
      platform: process.platform,
      version: app.getVersion(),
      vditorVersion: VDITOR_VERSION,
      userData: app.getPath('userData'),
      themesDir: feat.themesDir(),
      smoke: !!SMOKE,
    };
  });

  ipcMain.handle('settings:set', (_e, patch) => applySettings(patch || {}));
  ipcMain.on('app:command', (e, id, arg) => runCommand(BrowserWindow.fromWebContents(e.sender), id, arg));
  ipcMain.on('ui:state', (e, ui) => {
    const st = stateOf(e.sender);
    if (!st) return;
    st.ui = { ...st.ui, ...ui };
    if (focusedDocWindow() === st.win) refreshMenus();
  });
  ipcMain.on('menu:popup', (e, items) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    buildPopup(items, menuCtx()).popup({ window: win });
  });

  // ── 文档 ──
  ipcMain.handle('doc:open-dialog', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(win, { title: '打开 Markdown', properties: ['openFile', 'multiSelections'], filters: MD_FILTERS });
    if (r.canceled) return [];
    return r.filePaths.map(resolveOpenable).filter(Boolean);
  });

  ipcMain.handle('doc:read', async (e, filePath, encoding) => {
    const st = stateOf(e.sender);
    const real = resolveOpenable(filePath);
    const doc = await fileio.readDocument(real, encoding);
    st?.lastContent.set(doc.path, doc.content);
    store.addRecent(ARCHIVE_RE.test(filePath) ? filePath : doc.path);
    if (isWin || isMac) app.addRecentDocument(doc.path);
    refreshMenus();
    return doc;
  });

  ipcMain.handle('doc:save', async (e, payload) => {
    const st = stateOf(e.sender);
    const win = BrowserWindow.fromWebContents(e.sender);
    let target = payload.path;
    if (!target || payload.saveAs) {
      const base = payload.path || path.join(store.get('lastFolder') || app.getPath('documents'), `${payload.defaultName || '未命名'}.md`);
      target = await pickSave(win, { title: payload.saveAs ? '另存为' : '保存', defaultPath: base, filters: MD_FILTERS.filter((f) => f.extensions[0] !== 'mdz') });
      if (!target) return { canceled: true };
    }
    const content = String(payload.content ?? '').replace(/\r\n/g, '\n');
    st?.lastContent.set(target, content);
    const res = await fileio.writeDocument({ ...payload, path: target });
    feat.snapshot(target, content).catch((err) => console.warn('[history]', err.message));
    if (!samePath(target, payload.path)) {
      store.addRecent(target);
      if (isWin || isMac) app.addRecentDocument(target);
      refreshMenus();
    }
    return res;
  });

  ipcMain.on('doc:state', (e, { tabs, title, dirty }) => {
    const st = stateOf(e.sender);
    if (!st) return;
    st.tabs = (tabs || []).map((t) => ({ path: t.path || null, dirty: !!t.dirty }));
    syncWatchers(st);
    const win = st.win;
    if (win.isDestroyed()) return;
    win.setTitle(`${dirty ? '● ' : ''}${title || '未命名'} - ${APP_NAME}`);
    if (isMac) {
      win.setDocumentEdited(st.tabs.some((t) => t.dirty));
      const active = (tabs || []).find((t) => t.active);
      if (active?.path) win.setRepresentedFilename(active.path);
    }
  });

  ipcMain.handle('doc:confirm-unsaved', async (e, name) => {
    if (SMOKE) return 'discard';
    const win = BrowserWindow.fromWebContents(e.sender);
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      message: T('dlg.saveChanges', { n: name || T('ui.untitled') }),
      detail: T('dlg.lost'),
      buttons: [T('dlg.save'), T('dlg.dontSave'), T('dlg.cancel')],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
    });
    const r = ['save', 'discard', 'cancel'][response];
    if (r === 'cancel') isQuitting = false;
    return r;
  });

  ipcMain.on('win:force-close', (e) => {
    const st = stateOf(e.sender);
    if (!st) return;
    st.forceClose = true;
    st.win.close();
  });
  ipcMain.on('win:new', (_e, opts = {}) => showWindow(createWindow({ folder: null, sample: !!opts.sample, files: opts.files || [] })));

  // ── 文件夹 / 文件 ──
  ipcMain.handle('folder:open-dialog', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(win, { title: '打开文件夹', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths.length) return null;
    store.set({ lastFolder: r.filePaths[0] });
    return r.filePaths[0];
  });
  ipcMain.handle('folder:set', (_e, dir) => {
    store.set({ lastFolder: dir || null });
    return true;
  });
  ipcMain.handle('folder:list', (_e, dir) => fileio.listDir(dir));
  ipcMain.handle('folder:scan', (_e, dir) => fileio.scanMarkdown(dir));
  ipcMain.handle('folder:search', (_e, dir, query, opts) => feat.searchFolder(dir, query, opts));
  ipcMain.handle('fs:create-file', async (_e, dir, name) => {
    const stemName = name.replace(/\.md$/i, '');
    let file = path.join(dir, `${stemName}.md`);
    for (let i = 1; fs.existsSync(file); i++) file = path.join(dir, `${stemName}-${i}.md`);
    await fs.promises.writeFile(file, `# ${path.basename(file, '.md')}\n\n`, 'utf8');
    return file;
  });
  ipcMain.handle('fs:create-dir', async (_e, dir, name) => {
    const target = path.join(dir, name);
    await fs.promises.mkdir(target, { recursive: true });
    return target;
  });
  ipcMain.handle('fs:rename', async (_e, from, name) => {
    const target = path.join(path.dirname(from), name);
    if (fs.existsSync(target)) throw new Error('已存在同名文件');
    await fs.promises.rename(from, target);
    return target;
  });
  ipcMain.handle('fs:trash', async (_e, p) => {
    await shell.trashItem(p);
    return true;
  });
  ipcMain.handle('fs:exists', (_e, p) => fs.existsSync(p));

  // ── 图片 ──
  ipcMain.handle('image:save', async (_e, { docPath, name, data }) => fileio.saveImage({ docPath, name, data, imageDir: store.get('imageDir') }));
  ipcMain.handle('image:pick', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(win, { title: '插入图片', properties: ['openFile', 'multiSelections'], filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif'] }] });
    if (r.canceled) return [];
    return r.filePaths.map((p) => ({ path: p, name: path.basename(p), data: new Uint8Array(fs.readFileSync(p)) }));
  });
  ipcMain.handle('image:picgo', async (_e, files) => feat.picgoUpload(files, store.get('picgoServer')));
  ipcMain.handle('image:copy-to-clipboard', (_e, p) => {
    clipboard.writeImage(nativeImage.createFromPath(p));
    return true;
  });

  // ── 导出 ──
  ipcMain.handle('export:file', async (e, { kind, html, md, docPath, title, defaultPath }) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const exts = { pdf: 'pdf', html: 'html', docx: 'docx', png: 'png', mdz: 'mdz', textbundle: 'textpack' };
    const names = { pdf: 'PDF', html: 'HTML', docx: 'Word 文档', png: 'PNG 图片', mdz: 'MDZip', textbundle: 'TextBundle' };
    const ext = exts[kind];
    const target = await pickSave(win, { title: `导出 ${names[kind]}`, defaultPath: `${defaultPath}.${ext}`, filters: [{ name: names[kind], extensions: [ext] }] });
    if (!target) return { canceled: true };
    let extra = {};
    if (kind === 'html') await fs.promises.writeFile(target, html, 'utf8');
    else if (kind === 'pdf') await fs.promises.writeFile(target, await feat.exportPdf(html));
    else if (kind === 'docx') await fs.promises.writeFile(target, await feat.exportDocx(html, title));
    else if (kind === 'png') {
      const { png, truncated } = await feat.exportPng(html);
      await fs.promises.writeFile(target, png);
      extra = { truncated };
    } else {
      const { buffer, assets } = feat.exportArchive(kind, md, docPath, title);
      await fs.promises.writeFile(target, buffer);
      extra = { assets };
    }
    return { path: target, size: fs.statSync(target).size, ...extra };
  });

  ipcMain.handle('vditor:read-asset', async (_e, rel) => {
    const target = path.join(VDITOR_DIR, rel);
    if (!insideDir(VDITOR_DIR, target)) return '';
    return fs.promises.readFile(target, 'utf8').catch(() => '');
  });

  // ── 版本历史 ──
  ipcMain.handle('history:list', (_e, p) => feat.historyList(p));
  ipcMain.handle('history:read', (_e, p, id) => feat.historyRead(p, id));
  ipcMain.handle('history:diff', (_e, oldText, newText) => feat.diffHtml(oldText, newText));
  ipcMain.handle('history:snapshot', (_e, p, content) => feat.snapshot(p, content, { merge: 0 }));

  // ── 主题 ──
  ipcMain.handle('theme:list', () => feat.listThemes());
  ipcMain.handle('theme:info', (_e, name) => feat.themeInfo(name));

  // ── 中文排版 ──
  ipcMain.handle('text:opencc', (_e, text, kind) => feat.opencc(text, kind));

  // ── AI ──
  ipcMain.handle('ai:set-key', (_e, key) => {
    const ai = { ...store.get('ai'), keyEnc: feat.encryptKey(key) };
    store.set({ ai });
    for (const w of docWindows()) w.webContents.send('settings:changed', publicSettings());
    return !!key;
  });
  ipcMain.handle('ai:models', (_e, cfg) => feat.aiModels({ baseURL: cfg.baseURL, apiKey: cfg.useStoredKey ? feat.decryptKey(store.get('ai').keyEnc) : cfg.apiKey }));
  ipcMain.handle('ai:detect', () => feat.aiDetectLocal());
  ipcMain.on('ai:chat', (e, req) => {
    const ai = store.get('ai') || {};
    feat.aiChat(
      { ...req, baseURL: req.baseURL || ai.baseURL, model: req.model || ai.model, temperature: req.temperature ?? ai.temperature, apiKey: feat.decryptKey(ai.keyEnc) },
      (ch, payload) => !e.sender.isDestroyed() && e.sender.send(ch, payload),
    );
  });
  ipcMain.on('ai:abort', (_e, id) => feat.aiAbort(id));

  // ── 白板 ──
  ipcMain.handle('wb:open', (e, { file, isNew }) => {
    openWhiteboard(file, BrowserWindow.fromWebContents(e.sender), isNew);
    return true;
  });
  ipcMain.handle('wb:load', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const file = win?.__board?.file;
    if (!file) return null;
    return { file, name: path.basename(file), content: fs.existsSync(file) ? await fs.promises.readFile(file, 'utf8') : '' };
  });
  ipcMain.handle('wb:save', async (e, svg) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const info = win?.__board;
    if (!info) return false;
    await fs.promises.mkdir(path.dirname(info.file), { recursive: true });
    await fs.promises.writeFile(info.file, svg, 'utf8');
    const owner = info.ownerId && docs.get(info.ownerId);
    if (owner && !owner.win.isDestroyed()) owner.win.webContents.send('whiteboard:saved', { file: info.file, isNew: info.isNew });
    info.isNew = false;
    return true;
  });

  ipcMain.handle('sample:read', async () => ({ ...(await fileio.readDocument(path.join(ASSETS_DIR, 'sample.md'))), path: null, mtimeMs: 0 }));

  ipcMain.on('shell:open-external', (_e, url) => {
    if (/^(https?:|mailto:)/i.test(url)) shell.openExternal(url);
  });
  ipcMain.on('shell:show-item', (_e, p) => p && shell.showItemInFolder(p));
  ipcMain.on('shell:open-path', (_e, p) => p && shell.openPath(p));
}

// ───────────────────────── 生命周期 ─────────────────────────
if (gotLock) {
  app.on('second-instance', (_e, argv, cwd) => {
    const { files, newDoc } = parseArgs(argv, cwd);
    if (files.length) files.forEach((p) => openFromOS(p));
    else if (newDoc) showWindow(createWindow({ folder: null }));
    else showWindow(focusedDocWindow());
  });

  app.on('open-file', (e, p) => {
    e.preventDefault();
    openFromOS(p);
  });

  app.whenReady().then(() => {
    store = new Store();
    nativeTheme.themeSource = store.get('theme');
    feat.ensureThemes(path.join(ASSETS_DIR, 'themes'));
    registerProtocol();
    registerIpc();
    createTray();
    refreshMenus();
    setupJumpList();
    if (store.get('openAtLogin')) applyLoginItem(true);
    nativeTheme.on('updated', () => {
      for (const w of docWindows()) w.webContents.send('theme:updated', nativeTheme.shouldUseDarkColors);
    });

    const { files, hidden } = parseArgs(process.argv);
    const toOpen = [...files, ...pendingOpen.splice(0)];
    if (toOpen.length) {
      createWindow({ files: toOpen, hidden });
    } else {
      const session = store.get('restoreLast') && !SMOKE ? (store.get('lastSession') || []).map((w) => (w || []).filter((p) => fs.existsSync(p))).filter((w) => w.length) : [];
      if (session.length) session.forEach((w, i) => createWindow({ files: w, hidden: hidden && i === 0 }));
      else createWindow({ hidden });
    }
    app.on('activate', () => showWindow(focusedDocWindow()));
    if (app.isPackaged && !SMOKE) setTimeout(() => checkUpdate(false), 8000);
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (store) {
      const session = docWindows().map((w) => (docs.get(w.webContents.id)?.tabs || []).map((t) => t.path).filter(Boolean));
      store.set({ lastSession: session.filter((s) => s.length) });
      store.flush();
    }
  });

  app.on('window-all-closed', () => {
    if (!isMac || isQuitting) app.quit();
  });
}
