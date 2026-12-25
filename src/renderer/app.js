/* global Vditor, vp, VP_COMMANDS */
'use strict';

// ════════════════════════════════════════════════════════════════
//  VditorPad 渲染进程核心：多标签、编辑器生命周期、统一命令分发、打开 / 保存
//  （功能模块见 features.js，AI 见 ai.js；三个脚本共享全局作用域）
// ════════════════════════════════════════════════════════════════

const CDN = 'app://local/vditor';
const CMD = VP_COMMANDS;
const $ = (sel) => document.querySelector(sel);
const ENC_LABEL = { utf8: 'UTF-8', gb18030: 'GB18030', utf16le: 'UTF-16 LE', utf16be: 'UTF-16 BE', big5: 'Big5', shift_jis: 'Shift-JIS' };

const S = {
  settings: {},
  platform: 'win32',
  version: '',
  vditorVersion: '',
  themesDir: '',
  smoke: false,
  tabs: [],
  active: null,
  closed: [], // 最近关闭的标签（可重新打开）
  folder: null,
  expanded: new Set(),
  reader: false,
  mindmap: false,
  lastRichMode: 'ir',
  linkBase: '',
  fsVer: 0, // 递增后图片 URL 变化，用于强制刷新（例如白板保存后）
  userThemeDark: null,
  find: { open: false, ranges: [], idx: -1, cs: false },
};
let vd = null;
let vdReady = false;
let tabSeq = 0;
let untitledSeq = 0;

// ───────────────────────── 多语言 ─────────────────────────
function T(key, vars) {
  const d = S.settings._dict || {};
  const s = d[key] !== undefined ? d[key] : key;
  return vars ? String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m)) : s;
}
const L = (id) => (S.settings._labels && S.settings._labels[id]) || CMD.BY_ID[id]?.label || id;
const modeLabel = (m) => T(`ui.mode.${m}`);
const MODE_LABEL = new Proxy({}, { get: (_t, m) => modeLabel(m) });

/** 把静态界面文字替换为当前语言 */
function applyI18n() {
  document.documentElement.lang = S.settings._lang || 'zh-CN';
  const set = (sel, text, attr) => {
    document.querySelectorAll(sel).forEach((el) => (attr ? el.setAttribute(attr, text) : (el.textContent = text)));
  };
  const keyHint = (id) => {
    const k = CMD.BY_ID[id]?.key;
    return k ? ` (${CMD.displayKey(k, isMac())})` : '';
  };
  set('.sb-tab[data-tab="outline"]', T('ui.outline'));
  set('.sb-tab[data-tab="outline"]', T('ui.outline') + keyHint('sidebar-outline'), 'title');
  set('.sb-tab[data-tab="files"]', T('ui.files'));
  set('.sb-tab[data-tab="files"]', T('ui.files') + keyHint('sidebar-files'), 'title');
  set('.sb-tab[data-tab="search"]', T('ui.search'));
  set('.sb-tab[data-tab="search"]', T('ui.search') + keyHint('search-folder'), 'title');
  set('#sb-outline .sb-head .ellipsis', T('ui.outline'));
  set('#btn-fold-all', T('ui.foldAll'), 'title');
  set('#btn-unfold-all', T('ui.unfoldAll'), 'title');
  set('#outline-empty p', T('ui.noHeadings'));
  set('#btn-new-file', T('ui.newFileHere'), 'title');
  set('#btn-refresh', T('ui.refresh'), 'title');
  set('#btn-open-folder', T('ui.openFolder') + keyHint('open-folder'), 'title');
  set('#tree-empty p', T('ui.noFolderYet'));
  set('#btn-open-folder2', T('ui.openFolder'));
  set('#search-input', T('ui.searchPh'), 'placeholder');
  set('#search-case, #find-case', T('ui.caseSensitive'), 'title');
  set('#search-regex', T('ui.regex'), 'title');
  set('#find-input', T('ui.findPh'), 'placeholder');
  set('#replace-input', T('ui.replacePh'), 'placeholder');
  set('#find-prev', T('ui.prev'), 'title');
  set('#find-next', T('ui.next'), 'title');
  set('#find-toggle-replace', T('ui.replace'), 'title');
  set('#find-close, #modal-close, #ai-close', T('ui.close'), 'title');
  set('#replace-one', T('ui.replace'));
  set('#replace-all', T('ui.replaceAll'));
  set('#mm-fit', T('ui.fit'));
  set('#mm-export', T('ui.exportSvg'));
  set('#mm-close', T('ui.backToEdit'));
  set('.mm-hint', T('ui.mmHint'));
  set('#sb-toggle', T('ui.sidebar') + keyHint('toggle-sidebar'), 'title');
  set('#st-ai', L('ai-chat'), 'title');
  set('#ai-send', T('ui.aiSend'));
  set('#ai-stop', T('ui.aiStop'));
  set('#ai-replace', T('ui.aiReplace'));
  set('#ai-insert', T('ui.aiInsert'));
  set('#ai-copy', T('ui.aiCopy'));
  set('#ai-retry', T('ui.aiRetry'));
  set('#ai-settings-btn', L('ai-settings'), 'title');
  if (!vdReady) set('#loading', T('ui.loading'));
}

// ───────────────────────── 工具函数 ─────────────────────────
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function debounce(fn, ms) {
  let t;
  const d = (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
  d.cancel = () => clearTimeout(t);
  d.now = (...a) => {
    clearTimeout(t);
    return fn(...a);
  };
  return d;
}
const isMac = () => S.platform === 'darwin';
const sep = () => (S.platform === 'win32' ? '\\' : '/');
const basename = (p) => String(p || '').split(/[\\/]/).pop();
function dirname(p) {
  const parts = String(p || '').split(/[\\/]/);
  parts.pop();
  return parts.join(sep());
}
const stem = (p) => basename(p).replace(/\.[^.]+$/, '');
function samePath(a, b) {
  if (!a || !b) return false;
  const n = (x) => x.replace(/[\\/]+/g, '/').replace(/\/$/, '');
  return S.platform === 'win32' ? n(a).toLowerCase() === n(b).toLowerCase() : n(a) === n(b);
}
const isMd = (p) => /\.(md|markdown|mdown|mkdn?|mdx|txt|mdz|textpack)$/i.test(p || '');
const escapeHTML = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function joinPath(dir, rel) {
  const parts = `${dir}${sep()}${rel}`.split(/[\\/]+/);
  const out = [];
  for (const p of parts) {
    if (p === '..') out.pop();
    else if (p !== '.') out.push(p);
  }
  return (S.platform === 'win32' ? '' : '/') + out.filter((x, i) => x || i === 0).join(sep()).replace(/^\/+/, '');
}
function fsUrlBase(dir) {
  if (!dir) return '';
  const posix = dir.replace(/\\/g, '/').replace(/^\/+/, '');
  return `app://local/@fs${S.fsVer ? `~${S.fsVer}` : ''}/${encodeURI(posix)}/`;
}
let toastTimer;
function toast(text, ms = 1800) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), ms);
}

// ───────────────────────── 主题 ─────────────────────────
const darkMQ = window.matchMedia('(prefers-color-scheme: dark)');
function isDark() {
  if (S.userThemeDark !== null) return S.userThemeDark;
  return S.settings.theme === 'system' ? darkMQ.matches : S.settings.theme === 'dark';
}
const contentTheme = () => (S.settings.contentTheme && S.settings.contentTheme !== 'auto' ? S.settings.contentTheme : isDark() ? 'dark' : 'light');
const codeTheme = () => (S.settings.codeTheme && S.settings.codeTheme !== 'auto' ? S.settings.codeTheme : isDark() ? 'github-dark' : 'github');

function applyTheme() {
  document.documentElement.dataset.theme = isDark() ? 'dark' : 'light';
  if (vd && vdReady) {
    try {
      vd.setTheme(isDark() ? 'dark' : 'classic', contentTheme(), codeTheme());
      vd.vditor.options.theme = isDark() ? 'dark' : 'classic';
      vd.vditor.options.preview.theme.current = contentTheme();
      vd.vditor.options.preview.hljs.style = codeTheme();
    } catch (err) {
      console.warn(err);
    }
  }
  if (S.reader) renderReader();
  if (S.mindmap) renderMindmap();
  scheduleMinimap();
}

function applyLayout() {
  const s = S.settings;
  const app = $('#app');
  app.classList.toggle('show-sidebar', !!s.showSidebar);
  app.classList.toggle('no-toolbar', !s.showToolbar);
  app.classList.toggle('no-statusbar', s.showStatusbar === false);
  app.classList.toggle('no-tabs', s.showTabs === false);
  document.documentElement.style.setProperty('--vp-font-size', `${s.fontSize || 16}px`);
  setSidebarTab(s.sidebarTab || 'outline', false);
  $('#minimap').hidden = !s.showMinimap;
  updateFocusDim();
  updateStatus();
  scheduleMinimap();
}

// ───────────────────────── Vditor ─────────────────────────
const TOOLBAR = [
  'emoji', 'headings', 'bold', 'italic', 'strike', 'link', '|',
  'list', 'ordered-list', 'check', 'outdent', 'indent', '|',
  'quote', 'line', 'code', 'inline-code', 'insert-before', 'insert-after', '|',
  'upload', 'table', '|', 'undo', 'redo', '|', 'edit-mode', 'both', 'code-theme', 'content-theme',
  {
    name: 'vp-reader',
    tip: '阅读模式 (Ctrl+Alt+R)',
    tipPosition: 'nw',
    icon: '<svg viewBox="0 0 24 24"><path d="M12 5C6.5 5 2.7 9.3 1.5 12c1.2 2.7 5 7 10.5 7s9.3-4.3 10.5-7C21.3 9.3 17.5 5 12 5zm0 11.5A4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 0 1 0 9zm0-7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/></svg>',
    click: () => run('toggle-reader'),
  },
  {
    name: 'vp-mindmap',
    tip: '脑图视图 (Ctrl+Alt+M)',
    tipPosition: 'nw',
    icon: '<svg viewBox="0 0 24 24"><path d="M10 4h4v4h-1v3h6v3h1v4h-4v-4h1v-1H7v1h1v4H4v-4h1v-3h6V8h-1z"/></svg>',
    click: () => run('toggle-mindmap'),
  },
  {
    name: 'vp-whiteboard',
    tip: '插入白板 (Ctrl+Alt+W)',
    tipPosition: 'nw',
    icon: '<svg viewBox="0 0 24 24"><path d="M3 4h18v12H3zm2 2v8h14V6zm3 12h8v2H8zM7 12l3-3 2 2 3-4 2 3"/></svg>',
    click: () => run('whiteboard'),
  },
  {
    name: 'vp-ai',
    tip: 'AI 改写 (Ctrl+J)',
    tipPosition: 'nw',
    icon: '<svg viewBox="0 0 24 24"><path d="M12 2l2.2 6.3L20 10l-5.8 1.7L12 18l-2.2-6.3L4 10l5.8-1.7zM19 15l1 2.5 2.5 1-2.5 1L19 22l-1-2.5-2.5-1 2.5-1z"/></svg>',
    click: () => run('ai-rewrite'),
  },
  {
    name: 'vp-palette',
    tip: '命令面板 (Ctrl+Shift+P)',
    tipPosition: 'nw',
    icon: '<svg viewBox="0 0 24 24"><path d="M4 5h16v2H4zm0 6h16v2H4zm0 6h10v2H4z"/></svg>',
    click: () => run('palette'),
  },
];

function stripLinkBase(md) {
  const t = cur();
  if (!t || !t.path) return md;
  const posix = dirname(t.path).replace(/\\/g, '/').replace(/^\/+/, '');
  const variants = new Set([encodeURI(posix), posix]);
  let out = md;
  for (const v of variants) out = out.replace(new RegExp(`app://local/@fs(?:~\\d+)?/${escapeRe(v)}/`, 'g'), '');
  return out;
}

function getMarkdown() {
  if (!vd || !vdReady) return cur()?.value || '';
  return stripLinkBase(vd.getValue());
}

function createEditor(value) {
  return new Promise((resolve) => {
    if (vd) {
      try {
        vd.destroy();
      } catch (_) {
        /* ignore */
      }
    }
    vdReady = false;
    $('#loading').classList.remove('hide');
    const mode = S.settings.mode || 'ir';
    if (mode !== 'sv') S.lastRichMode = mode;
    vd = new Vditor('editor', {
      cdn: CDN,
      lang: S.settings._vditorLang || 'zh_CN',
      mode,
      value,
      height: '100%',
      placeholder: T('ui.editorPh'),
      theme: isDark() ? 'dark' : 'classic',
      icon: 'ant',
      typewriterMode: !!S.settings.typewriter,
      toolbar: TOOLBAR,
      toolbarConfig: { pin: true },
      cache: { enable: false },
      counter: { enable: false },
      outline: { enable: false, position: 'left' },
      undoDelay: 600,
      preview: {
        delay: 300,
        maxWidth: S.settings.editorMaxWidth || 860,
        mode: 'both',
        actions: [],
        theme: { current: contentTheme(), path: `${CDN}/dist/css/content-theme` },
        hljs: { style: codeTheme(), lineNumber: true, enable: true },
        math: { engine: 'KaTeX', inlineDigit: true },
        markdown: {
          linkBase: S.linkBase,
          toc: true,
          mark: true,
          footnotes: true,
          sup: true,
          sub: true,
          gfmAutoLink: true,
          codeBlockPreview: true,
          mathBlockPreview: true,
        },
      },
      hint: { emojiPath: `${CDN}/dist/images/emoji`, parse: true },
      upload: { accept: 'image/*', multiple: true, max: 50 * 1024 * 1024, handler: (files) => handleUpload(files) },
      link: { isOpen: false, click: (el) => onLinkClick(el) },
      image: { isPreview: true },
      input: () => onInput(),
      after: () => {
        vdReady = true;
        $('#loading').classList.add('hide');
        applyTheme();
        bindEditorEvents();
        resolve();
      },
    });
  });
}

function setLinkBaseFor(tab) {
  const base = tab && tab.path ? fsUrlBase(dirname(tab.path)) : '';
  S.linkBase = base;
  if (vd && vdReady) {
    try {
      vd.vditor.lute.SetLinkBase(base);
      vd.vditor.options.preview.markdown.linkBase = base;
    } catch (err) {
      console.warn('SetLinkBase', err);
    }
  }
}

/** 重新渲染当前文档（链接基址或图片变化后） */
function rerenderCurrent() {
  const t = cur();
  if (!t || !vdReady) return;
  const md = getMarkdown();
  setLinkBaseFor(t);
  vd.setValue(md, false);
  onInput(true);
}

async function recreateEditor() {
  const value = getMarkdown();
  const t = cur();
  const wasDirty = t?.dirty;
  await createEditor(value);
  if (t && !wasDirty) t.savedValue = getMarkdown();
  onInput(true);
}

async function setMode(mode, { persist = true } = {}) {
  if (!['ir', 'wysiwyg', 'sv'].includes(mode)) return;
  if (S.reader) toggleReader(false);
  if (S.mindmap) toggleMindmap(false);
  const current = vd && vdReady ? vd.getCurrentMode() : null;
  S.settings.mode = mode;
  if (persist) vp.setSettings({ mode });
  if (current === mode) return updateStatus();
  await recreateEditor();
  updateStatus();
  pushUiState();
  toast(MODE_LABEL[mode]);
}

function toggleSource() {
  const curMode = vd && vdReady ? vd.getCurrentMode() : S.settings.mode;
  return curMode === 'sv' ? setMode(S.lastRichMode || 'ir') : setMode('sv');
}

// 工具栏上的“编辑模式 / 内容主题 / 代码主题”由 Vditor 内部切换，轮询同步到设置
setInterval(() => {
  if (!vd || !vdReady) return;
  const patch = {};
  const mode = vd.getCurrentMode();
  if (mode !== S.settings.mode) {
    patch.mode = mode;
    if (mode !== 'sv') S.lastRichMode = mode;
  }
  const ct = vd.vditor.options.preview.theme.current;
  if (ct && ct !== contentTheme()) patch.contentTheme = ct;
  const hl = vd.vditor.options.preview.hljs.style;
  if (hl && hl !== codeTheme()) patch.codeTheme = hl;
  if (Object.keys(patch).length) {
    Object.assign(S.settings, patch);
    vp.setSettings(patch);
    updateStatus();
    pushUiState();
    scheduleOutline();
  }
}, 1000);

// ───────────────────────── 标签页 ─────────────────────────
const cur = () => S.tabs.find((t) => t.id === S.active) || null;

function makeTab(doc = {}) {
  return {
    id: ++tabSeq,
    path: doc.path || null,
    encoding: doc.encoding || 'utf8',
    bom: !!doc.bom,
    eol: doc.eol || 'lf',
    value: doc.content || '',
    savedValue: doc.content || '',
    dirty: false,
    normalized: false,
    scroll: 0,
    folded: new Set(),
    untitled: doc.path ? 0 : ++untitledSeq,
  };
}

const isPristine = (t) => t && !t.path && !t.dirty && !(t === cur() ? getMarkdown() : t.value).trim();
const tabTitle = (t) => (t.path ? basename(t.path) : `${T('ui.untitled')}${t.untitled > 1 ? `-${t.untitled}` : ''}`);

function scroller() {
  if (!vd || !vdReady) return null;
  const mode = vd.getCurrentMode();
  const el = vd.vditor[mode]?.element;
  if (!el) return null;
  if (mode === 'sv') return el;
  return el.scrollHeight > el.clientHeight + 2 ? el : el.parentElement;
}

function stashActive() {
  const t = cur();
  if (!t || !vdReady) return;
  t.value = getMarkdown();
  t.scroll = scroller()?.scrollTop || 0;
}

async function activateTab(id, { force = false } = {}) {
  if (S.active === id && !force) return;
  if (S.active !== id) stashActive();
  S.active = id;
  const t = cur();
  if (!t) return;
  if (S.find.open) closeFind();
  setLinkBaseFor(t);
  if (!vd || !vdReady) await createEditor(t.value);
  else vd.setValue(t.value, true);
  const md = getMarkdown();
  if (!t.normalized) {
    // Vditor 会规范化 Markdown：以规范化后的内容作为“已保存”基准，避免一打开就显示未保存
    if (!t.dirty) t.savedValue = md;
    t.normalized = true;
  }
  t.dirty = md !== t.savedValue;
  renderTabs();
  reportState();
  updateStatus();
  scheduleStats.now();
  scheduleOutline.now();
  highlightTree();
  applyFolding();
  requestAnimationFrame(() => {
    const sc = scroller();
    if (sc) sc.scrollTop = t.scroll || 0;
    scheduleMinimap();
  });
  if (S.reader) renderReader();
  if (S.mindmap) renderMindmap();
  try {
    if (!S.reader && !S.mindmap) vd.focus();
  } catch (_) {
    /* ignore */
  }
}

async function addTab(doc, { activate = true, replacePristine = true } = {}) {
  const c = cur();
  if (replacePristine && c && isPristine(c)) {
    const t = makeTab(doc);
    t.id = c.id;
    S.tabs[S.tabs.indexOf(c)] = t;
    S.active = null;
    await activateTab(t.id);
    return t;
  }
  const t = makeTab(doc);
  const idx = c ? S.tabs.indexOf(c) + 1 : S.tabs.length;
  S.tabs.splice(idx, 0, t);
  if (activate) await activateTab(t.id);
  else renderTabs();
  return t;
}

async function closeTab(id, { skipConfirm = false } = {}) {
  const t = S.tabs.find((x) => x.id === id);
  if (!t) return false;
  if (t.id === S.active) stashActive();
  if (!skipConfirm && t.dirty) {
    await activateTab(t.id);
    const r = await vp.confirmUnsaved(tabTitle(t));
    if (r === 'cancel') return false;
    if (r === 'save' && !(await saveTab(t))) return false;
  }
  const idx = S.tabs.indexOf(t);
  S.tabs.splice(idx, 1);
  if (t.path) S.closed.push(t.path);
  if (!S.tabs.length) {
    S.active = null;
    await addTab({}, { replacePristine: false });
    return true;
  }
  if (S.active === t.id) {
    S.active = null;
    await activateTab(S.tabs[Math.min(idx, S.tabs.length - 1)].id);
  } else {
    renderTabs();
    reportState();
  }
  return true;
}

async function closeOthers(id, rightOnly = false) {
  const idx = S.tabs.findIndex((t) => t.id === id);
  const targets = S.tabs.filter((t, i) => t.id !== id && (!rightOnly || i > idx));
  for (const t of targets) if (!(await closeTab(t.id))) return;
  await activateTab(id);
}

function cycleTab(dir) {
  if (S.tabs.length < 2) return;
  const idx = S.tabs.findIndex((t) => t.id === S.active);
  activateTab(S.tabs[(idx + dir + S.tabs.length) % S.tabs.length].id);
}

let dragTabId = null;
function renderTabs() {
  const bar = $('#tabbar');
  bar.innerHTML = '';
  for (const t of S.tabs) {
    const el = document.createElement('div');
    el.className = `tab${t.id === S.active ? ' active' : ''}${t.dirty ? ' dirty' : ''}`;
    el.draggable = true;
    el.title = t.path || T('ui.notSaved');
    el.dataset.id = t.id;
    el.innerHTML = `<span class="tab-name"></span><button class="tab-close" title="${escapeHTML(L('close-tab'))}">×</button>`;
    el.querySelector('.tab-name').textContent = tabTitle(t);
    el.onmousedown = (e) => {
      if (e.button === 1) {
        e.preventDefault();
        closeTab(t.id);
      }
    };
    el.onclick = (e) => {
      if (e.target.classList.contains('tab-close')) closeTab(t.id);
      else activateTab(t.id);
    };
    el.oncontextmenu = (e) => {
      e.preventDefault();
      showCtxMenu(e.clientX, e.clientY, [
        { label: L('close-tab'), run: () => closeTab(t.id) },
        { label: T('ui.closeOthers'), run: () => closeOthers(t.id) },
        { label: T('ui.closeRight'), run: () => closeOthers(t.id, true) },
        '-',
        { label: T('ui.openInWindow'), disabled: !t.path, run: () => moveTabToWindow(t) },
        { label: L('copy-path'), disabled: !t.path, run: () => navigator.clipboard.writeText(t.path) },
        { label: L('reveal'), disabled: !t.path, run: () => vp.showItem(t.path) },
      ]);
    };
    el.ondragstart = (e) => {
      dragTabId = t.id;
      e.dataTransfer.effectAllowed = 'move';
    };
    el.ondragover = (e) => {
      if (dragTabId === null) return;
      e.preventDefault();
      el.classList.add('drop');
    };
    el.ondragleave = () => el.classList.remove('drop');
    el.ondrop = (e) => {
      e.preventDefault();
      el.classList.remove('drop');
      if (dragTabId === null || dragTabId === t.id) return;
      const from = S.tabs.findIndex((x) => x.id === dragTabId);
      const [moved] = S.tabs.splice(from, 1);
      S.tabs.splice(S.tabs.findIndex((x) => x.id === t.id) + (from <= S.tabs.findIndex((x) => x.id === t.id) ? 1 : 0), 0, moved);
      dragTabId = null;
      renderTabs();
      reportState();
    };
    el.ondragend = () => (dragTabId = null);
    bar.appendChild(el);
  }
  const plus = document.createElement('button');
  plus.className = 'tab-new';
  plus.title = T('ui.newTab');
  plus.textContent = '+';
  plus.onclick = () => run('new-tab');
  bar.appendChild(plus);
  bar.ondblclick = (e) => {
    if (e.target === bar) run('new-tab');
  };
  bar.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

async function moveTabToWindow(t) {
  if (t.dirty && !(await saveTab(t))) return;
  const p = t.path;
  await closeTab(t.id, { skipConfirm: true });
  S.closed.pop();
  vp.newWindow({ files: [p] });
}

// ───────────────────────── 文档状态 ─────────────────────────
function reportState() {
  const t = cur();
  vp.reportState({
    tabs: S.tabs.map((x) => ({ path: x.path, dirty: x.dirty, active: x.id === S.active })),
    title: t ? tabTitle(t) : '未命名',
    dirty: !!t?.dirty,
  });
}

function pushUiState() {
  const mode = vd && vdReady ? vd.getCurrentMode() : S.settings.mode;
  vp.uiState({ mode, source: mode === 'sv', reader: S.reader, mindmap: S.mindmap });
}

function setDirty(t, d) {
  if (t.dirty === d) return;
  t.dirty = d;
  renderTabs();
  reportState();
  updateStatus();
}

const autoSave = debounce(() => {
  const t = cur();
  if (S.settings.autoSave && t && t.path && t.dirty) saveTab(t, { quiet: true });
}, 1500);

function onInput(silent) {
  if (!vdReady) return;
  const t = cur();
  if (!t) return;
  const dirty = getMarkdown() !== t.savedValue;
  setDirty(t, dirty);
  scheduleStats();
  scheduleOutline();
  scheduleFold();
  scheduleMinimap();
  if (!silent && dirty) autoSave();
  if (S.find.open) scheduleFind();
}

function guessName(md) {
  const h = /^#{1,6}\s+(.+)$/m.exec(md);
  const first = h ? h[1] : md.split('\n').find((l) => l.trim() && !/^---\s*$/.test(l)) || '';
  return first.replace(/[\\/:*?"<>|#`*_[\]()=~^]/g, '').trim().slice(0, 40) || '未命名';
}

async function saveTab(t, { saveAs = false, quiet = false } = {}) {
  if (!t || t.saving) return false;
  t.saving = true;
  try {
    const isActive = t.id === S.active;
    const content = isActive ? getMarkdown() : t.value;
    const enc = t.encoding === 'utf8-bom' ? 'utf8' : t.encoding;
    const res = await vp.saveDoc({ path: t.path, content, encoding: enc, bom: t.bom, eol: t.eol, saveAs, defaultName: guessName(content) });
    if (!res || res.canceled) return false;
    const changed = !samePath(res.path, t.path);
    t.path = res.path;
    t.savedValue = content;
    t.untitled = 0;
    if (isActive && changed) {
      rerenderCurrent(); // 让相对路径图片按新目录重新渲染
      t.savedValue = getMarkdown();
      refreshTree();
    }
    t.dirty = (isActive ? getMarkdown() : t.value) !== t.savedValue;
    renderTabs();
    reportState();
    updateStatus();
    if (!quiet) toast(T('ui.savedToast', { n: basename(res.path) }));
    return true;
  } catch (err) {
    toast(`保存失败：${err.message || err}`, 4000);
    return false;
  } finally {
    t.saving = false;
  }
}

async function saveAll() {
  stashActive();
  let n = 0;
  for (const t of S.tabs) if (t.dirty && (await saveTab(t, { quiet: true }))) n++;
  toast(n ? `已保存 ${n} 个文档` : '没有需要保存的文档');
}

/** 关闭窗口前：逐个处理未保存的标签 */
async function confirmCloseWindow() {
  stashActive();
  for (const t of [...S.tabs]) {
    if (!t.dirty) continue;
    if (S.settings.autoSave && t.path) {
      if (!(await saveTab(t, { quiet: true }))) return false;
      continue;
    }
    await activateTab(t.id);
    const r = await vp.confirmUnsaved(tabTitle(t));
    if (r === 'cancel') return false;
    if (r === 'save' && !(await saveTab(t))) return false;
  }
  return true;
}

async function openPath(p, encoding) {
  if (!p) return;
  const existing = S.tabs.find((t) => samePath(t.path, p));
  if (existing && !encoding) return activateTab(existing.id);
  try {
    const doc = await vp.readDoc(p, encoding);
    if (existing) {
      Object.assign(existing, { encoding: doc.encoding, bom: doc.bom, eol: doc.eol, value: doc.content, savedValue: doc.content, dirty: false, normalized: false });
      await activateTab(existing.id, { force: true });
      return;
    }
    if (S.mindmap) toggleMindmap(false);
    await addTab(doc);
  } catch (err) {
    toast(`无法打开：${err.message || err}`, 4000);
  }
}

// ───────────────────────── 图片粘贴 / 拖入 ─────────────────────────
async function ensureSavedForAssets() {
  const t = cur();
  if (t.path) return true;
  toast('文档尚未保存：请先保存，图片会放到文档旁的 assets 目录');
  return saveTab(t);
}

async function storeImages(list) {
  if (!(await ensureSavedForAssets())) return [];
  const t = cur();
  const out = [];
  for (const f of list) {
    try {
      const { rel, file } = await vp.saveImage({ docPath: t.path, name: f.name || 'image.png', data: f.data });
      out.push({ rel, file, name: f.name || 'image' });
    } catch (err) {
      toast(`图片保存失败：${err.message || err}`, 4000);
    }
  }
  if (out.length && S.settings.imageUploader === 'picgo') {
    try {
      const urls = await vp.picgo(out.map((x) => x.file));
      urls.forEach((u, i) => u && (out[i].rel = u));
      toast(`已上传 ${urls.length} 张图片到图床`);
    } catch (err) {
      toast(`${err.message || err}（已保留本地图片）`, 4000);
    }
  }
  return out;
}

async function handleUpload(files) {
  const list = [];
  for (const f of files) list.push({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) });
  const saved = await storeImages(list);
  if (saved.length) {
    vd.insertValue(saved.map((x) => `![${stem(x.name)}](${/^https?:/.test(x.rel) ? x.rel : encodeURI(x.rel)})`).join('\n'));
    onInput();
  }
  return null;
}

window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener(
  'drop',
  (e) => {
    const files = [...(e.dataTransfer?.files || [])];
    if (!files.length) return;
    const paths = files.map((f) => vp.pathForFile(f)).filter(Boolean);
    const docs = paths.filter(isMd);
    const isImage = files.every((f) => (f.type || '').startsWith('image/'));
    if (docs.length) {
      e.preventDefault();
      e.stopPropagation();
      docs.forEach((p) => openPath(p));
    } else if (!isImage && paths.length === 1 && !/\.[^\\/]+$/.test(paths[0])) {
      e.preventDefault();
      e.stopPropagation();
      openFolder(paths[0]);
    } else if (!isImage) e.preventDefault();
  },
  true,
);

function onLinkClick(el) {
  const href =
    el?.getAttribute?.('href') ||
    el?.querySelector?.('.vditor-ir__marker--link')?.textContent ||
    el?.parentElement?.querySelector?.('.vditor-ir__marker--link')?.textContent ||
    el?.textContent ||
    '';
  if (!href) return;
  if (href.startsWith('#')) {
    const id = decodeURIComponent(href.slice(1));
    const target = [...document.querySelectorAll('#editor h1,#editor h2,#editor h3,#editor h4,#editor h5,#editor h6')].find(
      (h) => h.id === id || h.textContent.trim().replace(/\s+/g, '-').toLowerCase() === id.toLowerCase(),
    );
    target?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    return;
  }
  try {
    window.open(new URL(href, S.linkBase || undefined).href); // 主进程统一处理：网址 → 浏览器；本地 .md → 新标签
  } catch (_) {
    /* ignore */
  }
}

// ───────────────────────── 字数统计 / 状态栏 ─────────────────────────
function textStats(md) {
  const text = md
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_`~\-|=]+/g, ' ');
  const cjkRe = /[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/g;
  const cjk = (text.match(cjkRe) || []).length;
  const words = (text.replace(cjkRe, ' ').match(/[A-Za-z0-9\u00c0-\u024f'’]+/g) || []).length;
  return {
    words: cjk + words,
    cjk,
    latin: words,
    chars: md.replace(/\s/g, '').length,
    charsAll: md.length,
    lines: md ? md.split('\n').length : 0,
    paragraphs: md.split(/\n\s*\n/).filter((p) => p.trim()).length,
    minutes: Math.max(1, Math.round(cjk / 400 + words / 220)),
  };
}

const scheduleStats = debounce(() => {
  const st = textStats(getMarkdown());
  const el = $('#st-words');
  el.textContent = T('ui.words', { n: st.words.toLocaleString() });
  el.title = `字数 ${st.words}（中日韩 ${st.cjk} + 词 ${st.latin}）\n字符 ${st.chars}（不含空白）\n行数 ${st.lines}\n预计阅读 ${st.minutes} 分钟\n点击查看详情`;
}, 250);

function updateStatus() {
  const t = cur();
  if (!t) return;
  const p = $('#st-path');
  p.textContent = t.path || tabTitle(t);
  p.title = t.path || T('ui.notSaved');
  const mode = vd && vdReady ? vd.getCurrentMode() : S.settings.mode;
  $('#st-mode').textContent = S.mindmap ? T('ui.mindmap') : S.reader ? T('ui.reader') : modeLabel(mode);
  $('#st-encoding').textContent = (ENC_LABEL[t.encoding] || t.encoding) + (t.bom ? ' BOM' : '');
  $('#st-eol').textContent = t.eol === 'crlf' ? 'CRLF' : 'LF';
  const saved = $('#st-saved');
  saved.classList.toggle('dirty', t.dirty);
  saved.textContent = t.dirty ? T('ui.unsaved') : t.path ? (S.settings.autoSave ? T('ui.savedAuto') : T('ui.saved')) : T('ui.newDoc');
  const ai = S.settings.ai || {};
  $('#st-ai').title = `AI 助手 (Ctrl+Shift+J)\n${ai.model ? `模型：${ai.model}` : '尚未配置模型'}`;
}

// ───────────────────────── 命令分发（统一命令表） ─────────────────────────
const HANDLERS = {};

/** 执行命令：先查渲染进程处理函数，没有的交给主进程（新窗口、全屏、退出等） */
function run(id, argOverride) {
  const c = CMD.BY_ID[id];
  const name = (c && c.cmd) || id;
  const arg = argOverride !== undefined ? argOverride : c && c.arg;
  const h = HANDLERS[name];
  if (h) {
    try {
      const r = h(arg, id);
      if (r && r.catch) r.catch((err) => toast(`${c?.label || id} 失败：${err.message || err}`, 4000));
      return r;
    } catch (err) {
      toast(`${c?.label || id} 失败：${err.message || err}`, 4000);
      return undefined;
    }
  }
  if (c && c.role) return document.execCommand(c.role === 'pasteAndMatchStyle' ? 'paste' : c.role);
  vp.command(id, arg);
  return undefined;
}

const KEYMAP = CMD.COMMANDS.filter((c) => c.key && !c.role).map((c) => ({ c, k: CMD.parseKey(c.key) }));

function selectionNode() {
  const sel = window.getSelection();
  const n = sel && sel.anchorNode;
  return n ? (n.nodeType === 3 ? n.parentElement : n) : null;
}
const inEditor = (el) => !!el && !!el.closest && !!el.closest('#editor .vditor-content');
const inTable = () => !!selectionNode()?.closest?.('#editor td, #editor th');
const inHeading = () => !!selectionNode()?.closest?.('#editor h1,#editor h2,#editor h3,#editor h4,#editor h5,#editor h6');

function nativeApplies(c) {
  if (c.cmd === 'table-op') return inTable();
  if (c.id === 'heading-up' || c.id === 'heading-down') return inHeading();
  return true;
}

window.addEventListener(
  'keydown',
  (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      if (!$('#palette').hidden) return closePalette();
      if (!$('#modal').hidden) return closeModal();
      if (!$('#ai-panel').hidden) return closeAI();
      if (S.find.open) return closeFind();
      if (S.mindmap) return toggleMindmap(false);
      if (S.reader) return toggleReader(false);
      return;
    }
    const mod = isMac() ? e.metaKey : e.ctrlKey;
    const hits = KEYMAP.filter(({ k }) => k.code === e.code && k.mod === mod && k.shift === e.shiftKey && k.alt === e.altKey);
    if (!hits.length) return;
    // 同一快捷键在当前上下文由 Vditor 处理（如表格内 Ctrl+= 插入行），则不拦截
    if (hits.some(({ c }) => c.native && nativeApplies(c))) return;
    const hit = hits.find(({ c }) => !c.native);
    if (!hit) return;
    const t = e.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') && !inEditor(t);
    if (typing && !hit.c.global) return;
    e.preventDefault();
    e.stopPropagation();
    run(hit.c.id);
  },
  true,
);

// ───────────────────────── 设置同步 / 启动 ─────────────────────────
async function applySettings(next) {
  const prev = S.settings;
  S.settings = next;
  const langChanged = prev._lang !== next._lang;
  if (langChanged) {
    applyI18n();
    renderTabs();
  }
  const needRecreate = vd && vdReady && (langChanged || prev.typewriter !== next.typewriter || prev.editorMaxWidth !== next.editorMaxWidth);
  if (prev.mode !== next.mode && vd && vdReady && vd.getCurrentMode() !== next.mode) await setMode(next.mode, { persist: false });
  else if (needRecreate) await recreateEditor();
  if (prev.userTheme !== next.userTheme) await applyUserTheme();
  if (prev.theme !== next.theme || prev.contentTheme !== next.contentTheme || prev.codeTheme !== next.codeTheme) applyTheme();
  if (prev.focusMode !== next.focusMode) toast(next.focusMode ? '专注模式：开' : '专注模式：关', 900);
  if (prev.typewriter !== next.typewriter) toast(next.typewriter ? '打字机模式：开' : '打字机模式：关', 900);
  applyLayout();
}

async function boot() {
  if (typeof Vditor === 'undefined') {
    $('#loading').textContent = 'Vditor 加载失败，请检查安装包是否完整。';
    return;
  }
  const init = await vp.ready();
  S.settings = init.settings;
  S.platform = init.platform;
  S.version = init.version;
  S.vditorVersion = init.vditorVersion;
  S.themesDir = init.themesDir;
  S.smoke = init.smoke;
  document.documentElement.dataset.platform = init.platform;
  applyI18n();
  await applyUserTheme();
  applyLayout();
  applyTheme();
  const first = init.sample || {};
  S.tabs = [makeTab(first)];
  S.active = null;
  await activateTab(S.tabs[0].id);
  for (const p of init.files || []) await openPath(p);
  if (init.folder) {
    S.folder = init.folder;
    S.expanded = new Set([init.folder]);
  }
  refreshTree();
  pushUiState();

  vp.onCommand((name, arg) => run(name, arg));
  vp.onSettings((s) => applySettings(s));
  vp.onThemeUpdated(() => applyTheme());
  darkMQ.addEventListener('change', () => applyTheme());
  vp.onExternalChange(onExternalChange);
  vp.onWhiteboardSaved(onWhiteboardSaved);
  window.__vpBooted = true;
}

async function onExternalChange(doc) {
  const t = S.tabs.find((x) => samePath(x.path, doc.path));
  if (!t) return;
  if (doc.deleted) {
    toast(`“${tabTitle(t)}”已在磁盘上被删除或移动`, 4000);
    setDirty(t, true);
    return;
  }
  const apply = async () => {
    Object.assign(t, { value: doc.content, savedValue: doc.content, encoding: doc.encoding, bom: doc.bom, eol: doc.eol, dirty: false, normalized: false });
    if (t.id === S.active) await activateTab(t.id, { force: true });
    else renderTabs();
  };
  if (!t.dirty) {
    await apply();
    toast(`“${tabTitle(t)}”已在外部修改，已重新加载`);
  } else if (confirm(`“${tabTitle(t)}”已在外部被修改。是否放弃当前修改并重新加载？`)) await apply();
}
