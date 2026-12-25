/* global Vditor, vp, S, CMD, vd, vdReady, $, run, HANDLERS, toast, debounce, sleep, cur, getMarkdown, stripLinkBase, basename, dirname, stem, joinPath,
   samePath, escapeHTML, escapeRe, isMd, isDark, contentTheme, codeTheme, applyTheme, applyLayout, setMode, toggleSource, activateTab, addTab, closeTab,
   cycleTab, saveTab, saveAll, openPath, tabTitle, onInput, storeImages, setLinkBaseFor, rerenderCurrent, scroller, selectionNode, inEditor, inTable,
   isMac, renderTabs, reportState, pushUiState, updateStatus, textStats, guessName, confirmCloseWindow, MODE_LABEL, ENC_LABEL */
'use strict';

// ════════════════════════════════════════════════════════════════
//  功能模块：Typora 式段落 / 格式 / 右键菜单、图片、阅读与脑图视图、专注、大纲与折叠、
//  Minimap、文件树、全文搜索、查找替换、导出、版本历史、主题、中文排版、命令面板、偏好设置
// ════════════════════════════════════════════════════════════════

function editorRoot() {
  if (S.reader) return $('#reader');
  if (!vd || !vdReady) return null;
  return vd.vditor[vd.getCurrentMode()]?.element || null;
}

function focusEditor() {
  const root = editorRoot();
  if (root && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
}

/** 在光标处插入 Markdown；光标不在普通段落（如 YAML 头、代码块、编辑区外）时追加到文末 */
function insertMarkdown(text) {
  const node = selectionNode();
  const root = editorRoot();
  const bad =
    !node ||
    !root ||
    !root.contains(node) ||
    !!node.closest('[data-type="yaml-front-matter"], [data-type="code-block"], [data-type="math-block"], [data-type="html-block"], pre code, .vditor-ir__marker');
  if (bad) {
    vd.setValue(`${getMarkdown().replace(/\s*$/, '')}\n\n${text.trim()}\n`);
    const sc = scroller();
    if (sc) requestAnimationFrame(() => (sc.scrollTop = sc.scrollHeight));
  } else vd.insertValue(text);
  onInput();
}

// ───────────────────────── 段落 / 格式（复用 Vditor 工具栏实现，保证三种模式行为一致） ─────────────────────────
function toolbarBtn(name) {
  const el = vd?.vditor?.toolbar?.elements?.[name];
  return el ? el.children[0] : null;
}

function clickToolbar(name) {
  if (S.reader || S.mindmap) return toast('请先返回编辑模式');
  const btn = toolbarBtn(name);
  if (!btn) return toast(`当前模式不支持：${name}`);
  btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  setTimeout(() => onInput(), 50);
}

function setHeading(level) {
  if (S.reader || S.mindmap) return toast('请先返回编辑模式');
  const box = vd.vditor.toolbar.elements.headings;
  const main = box.children[0];
  if (level === 0) {
    if (main.classList.contains('vditor-menu--current')) main.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return setTimeout(() => onInput(), 50);
  }
  const panel = box.querySelector('.vditor-hint');
  panel?.children[level - 1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  setTimeout(() => onInput(), 50);
}

/** 向编辑区派发 Vditor 快捷键（表格行列、标题级别等） */
function sendVditorKey(key, { shift = false } = {}) {
  const root = editorRoot();
  if (!root) return;
  root.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: !isMac(), metaKey: isMac(), shiftKey: shift, bubbles: true, cancelable: true }));
  setTimeout(() => onInput(), 50);
}

const TABLE_KEYS = {
  'row-above': ['f', true],
  'row-below': ['=', false],
  'col-left': ['g', true],
  'col-right': ['+', true],
  'del-row': ['-', false],
  'del-col': ['_', true],
  'align-left': ['l', true],
  'align-center': ['c', true],
  'align-right': ['r', true],
};

function selectedText() {
  const sel = window.getSelection();
  return sel && !sel.isCollapsed && inEditor(selectionNode()) ? sel.toString() : '';
}

function wrapSelection([pre, post]) {
  if (S.reader || S.mindmap) return toast('请先返回编辑模式');
  if (!inEditor(selectionNode())) focusEditor();
  const text = selectedText();
  if (text.startsWith(pre) && text.endsWith(post) && text.length >= pre.length + post.length) {
    document.execCommand('insertText', false, text.slice(pre.length, text.length - post.length));
  } else {
    document.execCommand('insertText', false, pre + (text || '') + post);
    if (!text) for (let i = 0; i < post.length; i++) window.getSelection().modify('move', 'backward', 'character');
  }
  setTimeout(() => onInput(), 50);
}

function clearFormat() {
  const text = selectedText();
  if (!text) return toast('请先选中要清除样式的文字');
  const plain = text
    .replace(/<\/?(u|mark|sup|sub|span|font|b|i|strong|em)\b[^>]*>/gi, '')
    .replace(/(\*\*|__|~~|==)(.+?)\1/g, '$2')
    .replace(/(\*|_|~|\^)(.+?)\1/g, '$2')
    .replace(/`([^`]+)`/g, '$1');
  document.execCommand('insertText', false, plain);
  setTimeout(() => onInput(), 50);
}

function insertBlock(kind) {
  if (S.reader || S.mindmap) return toast('请先返回编辑模式');
  const md = getMarkdown();
  switch (kind) {
    case 'math':
      vd.insertValue('\n$$\nE = mc^2\n$$\n');
      break;
    case 'toc':
      vd.insertValue('\n[toc]\n');
      break;
    case 'callout':
      vd.insertValue('\n> [!NOTE]\n> 提示内容\n');
      break;
    case 'footnote': {
      const used = [...md.matchAll(/\[\^(\d+)\]/g)].map((m) => Number(m[1]));
      const n = (used.length ? Math.max(...used) : 0) + 1;
      vd.insertValue(`[^${n}]`);
      setTimeout(() => {
        vd.setValue(`${getMarkdown().replace(/\s*$/, '')}\n\n[^${n}]: 脚注内容\n`);
        onInput();
        toast(`已在文末添加脚注 [^${n}] 的定义`);
      }, 80);
      return;
    }
    case 'yaml': {
      if (/^---\n[\s\S]*?\n---/.test(md)) return toast('文档已有 YAML Front Matter');
      const d = new Date();
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      vd.setValue(`---\ntitle: ${guessName(md)}\ndate: ${date}\ntags: []\n---\n\n${md}`);
      break;
    }
    default:
      return;
  }
  setTimeout(() => onInput(), 50);
}

async function insertImageFiles() {
  const range = saveSel();
  const files = await vp.pickImages();
  if (!files.length) return;
  const saved = await storeImages(files);
  if (saved.length) {
    if (range) restoreSel(range);
    insertMarkdown(saved.map((x) => `![${stem(x.name)}](${/^https?:/.test(x.rel) ? x.rel : encodeURI(x.rel)})`).join('\n'));
  }
}

function insertDate() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  vd.insertValue(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`);
  onInput();
}

// ───────────────────────── 图片：缩放 / 对齐 / 打开 / 图床 ─────────────────────────
function imageDest(img) {
  const node = img.closest('[data-type="img"]');
  const marker = node?.querySelector('.vditor-ir__marker--link');
  if (marker) return marker.textContent.trim();
  return stripLinkBase(img.getAttribute('src') || '');
}

function imagePath(dest) {
  const t = cur();
  if (!dest || /^[a-z][a-z0-9+.-]*:/i.test(dest) || !t.path) return null;
  let d = dest;
  try {
    d = decodeURI(dest);
  } catch (_) {
    /* ignore */
  }
  return joinPath(dirname(t.path), d.split(/[?#]/)[0]);
}

/** 在 Markdown 中找到这张图片的写法（![]() 或 <img>），返回 { start, end, alt, style } */
function findImageInMd(md, dest) {
  const variants = new Set([dest]);
  try {
    variants.add(decodeURI(dest));
    variants.add(encodeURI(decodeURI(dest)));
  } catch (_) {
    /* ignore */
  }
  for (const v of variants) {
    const e = escapeRe(v);
    let m = new RegExp(`!\\[([^\\]]*)\\]\\(<?${e}>?(?:\\s+"[^"]*")?\\)`).exec(md);
    if (m) return { start: m.index, end: m.index + m[0].length, alt: m[1], style: '' };
    m = new RegExp(`<img\\b[^>]*?\\bsrc="${e}"[^>]*>`, 'i').exec(md);
    if (m) {
      const alt = /\balt="([^"]*)"/i.exec(m[0])?.[1] || '';
      const style = /\bstyle="([^"]*)"/i.exec(m[0])?.[1] || '';
      return { start: m.index, end: m.index + m[0].length, alt, style };
    }
  }
  return null;
}

function rewriteImage(dest, fn) {
  const md = getMarkdown();
  const hit = findImageInMd(md, dest);
  if (!hit) return toast('没有在 Markdown 中找到这张图片');
  const styles = Object.fromEntries(
    hit.style
      .split(';')
      .map((s) => s.split(':').map((x) => x.trim()))
      .filter((p) => p[0]),
  );
  const next = fn(styles);
  let out;
  if (next === null) out = `![${hit.alt}](${dest})`;
  else {
    const style = Object.entries(next)
      .map(([k, v]) => `${k}:${v}`)
      .join(';');
    out = style ? `<img src="${dest}" alt="${escapeHTML(hit.alt)}" style="${style};" />` : `![${hit.alt}](${dest})`;
  }
  const sc = scroller();
  const top = sc?.scrollTop || 0;
  vd.setValue(md.slice(0, hit.start) + out + md.slice(hit.end));
  onInput();
  requestAnimationFrame(() => sc && (sc.scrollTop = top));
}

async function imageOp(op) {
  const img = S.ctxImage;
  if (!img) return toast('请在图片上右键');
  const dest = imageDest(img);
  const file = imagePath(dest);
  const [kind, val] = op.split(':');
  switch (kind) {
    case 'zoom':
      return rewriteImage(dest, (st) => {
        if (val === '100') delete st.zoom;
        else st.zoom = `${val}%`;
        return st;
      });
    case 'align':
      return rewriteImage(dest, (st) => {
        st.display = 'block';
        st.margin = val === 'center' ? '0 auto' : val === 'right' ? '0 0 0 auto' : '0';
        return st;
      });
    case 'reset':
      return rewriteImage(dest, () => null);
    case 'open':
      return file ? vp.openPath(file) : vp.openExternal(dest);
    case 'reveal':
      return file ? vp.showItem(file) : toast('这是网络图片');
    case 'copy-path':
      await navigator.clipboard.writeText(file || dest);
      return toast('已复制图片路径');
    case 'whiteboard':
      return file ? vp.openWhiteboard({ file, isNew: false }) : toast('只能编辑本地白板文件');
    case 'upload': {
      if (!file) return toast('这已经是网络图片');
      const urls = await vp.picgo([file]);
      if (!urls[0]) return toast('图床没有返回链接');
      const md = getMarkdown();
      vd.setValue(md.split(`(${dest})`).join(`(${urls[0]})`).split(`src="${dest}"`).join(`src="${urls[0]}"`));
      onInput();
      return toast('已上传并替换为图床链接');
    }
    default:
      return undefined;
  }
}

// 内联 HTML 图片（<img src="相对路径">）在编辑区预览时按文档目录解析
const imgFixer = new MutationObserver(() => fixRelativeImages());
function fixRelativeImages() {
  if (!S.linkBase) return;
  document.querySelectorAll('#editor img, #reader img').forEach((img) => {
    const raw = img.getAttribute('src') || '';
    if (!raw || /^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith('/') || raw.startsWith('#')) return;
    img.setAttribute('src', S.linkBase + raw);
  });
}

// ───────────────────────── 编辑区事件：右键菜单 / 双击白板 / 滚动 ─────────────────────────
let editorEventsBound = false;
function bindEditorEvents() {
  fixRelativeImages();
  if (editorEventsBound) return;
  editorEventsBound = true;
  imgFixer.observe($('#editor'), { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });
  const host = $('#editor');
  host.addEventListener('contextmenu', (e) => {
    if (!e.target.closest('.vditor-content')) return;
    e.preventDefault();
    const img = e.target.closest('img');
    S.ctxImage = img || null;
    const hasSel = !!selectedText();
    const items = [];
    if (img) {
      const dest = imageDest(img);
      const isBoard = /\.excalidraw\.svg$/i.test(decodeURI(dest));
      if (isBoard) items.push('img-whiteboard', '-');
      items.push(
        { label: '图片缩放', key: 'sub.imgzoom', items: ['img-zoom-25', 'img-zoom-33', 'img-zoom-50', 'img-zoom-67', 'img-zoom-80', 'img-zoom-100', 'img-zoom-150'] },
        { label: '图片对齐', key: 'sub.imgalign', items: ['img-align-left', 'img-align-center', 'img-align-right'] },
        'img-reset',
        '-',
        'img-open',
        'img-reveal',
        'img-copy-path',
        'img-upload',
        '-',
      );
    }
    if (inTable()) items.push({ label: '表格', key: 'sub.table', items: ['row-above', 'row-below', 'col-left', 'col-right', '-', 'del-row', 'del-col', '-', 'align-left', 'align-center', 'align-right'] }, '-');
    items.push('cut', 'copy', 'paste', 'paste-plain', '-');
    if (hasSel) {
      items.push(
        { label: '格式', key: 'sub.format', items: ['bold', 'italic', 'underline', 'strike', 'highlight', 'inline-code', 'inline-math', 'sup', 'sub', 'comment', '-', 'clear-format'] },
        'link',
        '-',
        'ai-rewrite',
        { label: '中文排版', key: 'sub.cjk', items: ['cc-s2t', 'cc-s2tw', 'cc-s2hk', 'cc-t2s', '-', 'punct-full', 'punct-half', 'auto-space'] },
        'copy-markdown',
        'copy-html',
        '-',
      );
    }
    items.push(
      { label: '段落', key: 'sub.paragraph', items: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'paragraph', '-', 'quote', 'callout', 'ordered-list', 'unordered-list', 'task-list', '-', 'code-block', 'math-block', 'table', 'hr'] },
      { label: '插入', key: 'sub.insert', items: ['image', 'whiteboard', '-', 'toc', 'footnote', 'yaml', 'insert-date', '-', 'insert-before', 'insert-after'] },
      '-',
      'ai-continue',
      'ai-chat',
      '-',
      'fold-section',
      'palette',
    );
    vp.popupMenu(items);
  });
  host.addEventListener('dblclick', (e) => {
    const img = e.target.closest('img');
    if (!img) return;
    const dest = imageDest(img);
    if (/\.excalidraw\.svg$/i.test(decodeURI(dest))) {
      e.preventDefault();
      e.stopPropagation();
      S.ctxImage = img;
      imageOp('whiteboard');
    }
  }, true);
  host.addEventListener('scroll', () => scheduleMinimap(), true);
}

// ───────────────────────── 阅读模式 ─────────────────────────
function renderReader() {
  const el = $('#reader');
  el.style.fontSize = `${S.settings.fontSize || 16}px`;
  Vditor.preview(el, getMarkdown(), {
    cdn: CDN,
    mode: isDark() ? 'dark' : 'light',
    lang: S.settings._vditorLang || 'zh_CN',
    theme: { current: contentTheme(), path: `${CDN}/dist/css/content-theme` },
    hljs: { style: codeTheme(), lineNumber: true },
    math: { inlineDigit: true },
    markdown: { linkBase: S.linkBase, toc: true, mark: true, footnotes: true, sup: true, sub: true },
    emojiPath: `${CDN}/dist/images/emoji`,
    anchor: 1,
    after: () => {
      fixRelativeImages();
      scheduleOutline.now();
    },
  });
}

function toggleReader(force) {
  const on = typeof force === 'boolean' ? force : !S.reader;
  if (on && S.mindmap) toggleMindmap(false);
  S.reader = on;
  $('#reader-scroll').hidden = !on;
  $('#editor').style.visibility = on ? 'hidden' : '';
  if (on) renderReader();
  else vd?.focus();
  updateStatus();
  pushUiState();
  scheduleOutline.now();
  if (S.find.open) scheduleFind();
}

// ───────────────────────── 脑图视图（整篇文档的标题 + 列表结构，基于 Markmap） ─────────────────────────
function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error(`加载失败：${src}`));
    document.head.appendChild(s);
  });
}

function outlineMarkdown(md) {
  const t = cur();
  const lines = [];
  let fence = false;
  let hasH1 = false;
  for (const raw of md.replace(/^---\n[\s\S]*?\n---\n/, '').split('\n')) {
    if (/^\s*(```|~~~)/.test(raw)) fence = !fence;
    if (fence) continue;
    const h = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(raw);
    if (h) {
      if (h[1].length === 1) hasH1 = true;
      lines.push(`${h[1]} ${h[2]}`);
    } else if (/^\s*([-*+]|\d+[.)])\s+\S/.test(raw)) {
      lines.push(raw.replace(/^(\s*)\d+[.)]\s+/, '$1- ').replace(/^(\s*)[*+]\s+/, '$1- ').replace(/\[[ xX]\]\s*/, ''));
    }
  }
  const title = t?.path ? stem(t.path) : guessName(md);
  if (!hasH1) return `# ${title}\n${lines.map((l) => (/^#/.test(l) ? `#${l}` : l)).join('\n')}`;
  return lines.join('\n');
}

async function renderMindmap() {
  await loadScript(`${CDN}/dist/js/markmap/markmap.min.js`);
  const mm = window.markmap;
  if (!mm || !mm.Transformer) throw new Error('Markmap 组件加载失败');
  const svg = $('#mindmap-svg');
  const { root } = new mm.Transformer().transform(outlineMarkdown(getMarkdown()));
  if (!S.mm) S.mm = mm.Markmap.create(svg, { duration: 300, maxWidth: 320, paddingX: 12 });
  S.mm.setData(root);
  await S.mm.fit();
}

function toggleMindmap(force) {
  const on = typeof force === 'boolean' ? force : !S.mindmap;
  if (on && S.reader) toggleReader(false);
  S.mindmap = on;
  $('#mindmap-view').hidden = !on;
  $('#editor').style.visibility = on ? 'hidden' : '';
  if (on) renderMindmap().catch((err) => toast(err.message, 4000));
  else vd?.focus();
  updateStatus();
  pushUiState();
}

$('#mm-fit').onclick = () => S.mm?.fit();
$('#mm-close').onclick = () => toggleMindmap(false);
$('#mm-export').onclick = async () => {
  const svg = $('#mindmap-svg').cloneNode(true);
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const css = [...document.querySelectorAll('style')].map((s) => s.textContent).filter((t) => t.includes('markmap')).join('\n');
  svg.insertAdjacentHTML('afterbegin', `<style>${css}</style>`);
  await navigator.clipboard.writeText(new XMLSerializer().serializeToString(svg));
  toast('脑图 SVG 已复制到剪贴板');
};
$('#mindmap-svg').addEventListener('click', (e) => {
  const fo = e.target.closest('foreignObject');
  if (!fo) return;
  const text = fo.textContent.trim();
  toggleMindmap(false);
  setTimeout(() => {
    const h = collectHeadings().find((x) => x.text === text);
    h?.el?.scrollIntoView({ block: 'start' });
  }, 100);
});

// ───────────────────────── 专注模式（CSS Highlight API，不改动编辑器 DOM） ─────────────────────────
function updateFocusDim() {
  if (!window.CSS?.highlights) return;
  const root = editorRoot();
  const on = S.settings.focusMode && root && !S.reader && vd?.getCurrentMode() !== 'sv';
  if (!on) return CSS.highlights.delete('vp-dim');
  const node0 = window.getSelection()?.anchorNode;
  if (!node0 || !root.contains(node0)) return;
  let node = node0;
  while (node && node.parentNode !== root) node = node.parentNode;
  if (!node) return;
  const r1 = document.createRange();
  r1.setStart(root, 0);
  r1.setEndBefore(node);
  const r2 = document.createRange();
  r2.setStartAfter(node);
  r2.setEnd(root, root.childNodes.length);
  const hl = new Highlight(r1, r2);
  hl.priority = 0;
  CSS.highlights.set('vp-dim', hl);
}
document.addEventListener('selectionchange', debounce(updateFocusDim, 30));

// ───────────────────────── 大纲 + 章节折叠 ─────────────────────────
const scheduleOutline = debounce(renderOutline, 400);

function collectHeadings() {
  const root = editorRoot();
  if (!root) return [];
  const mode = S.reader ? 'reader' : vd.getCurrentMode();
  if (mode === 'sv') {
    const out = [];
    let fence = false;
    for (const line of getMarkdown().split('\n')) {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence;
      if (fence) continue;
      const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
      if (m) out.push({ level: m[1].length, text: m[2] });
    }
    const marks = [...root.querySelectorAll('[data-type="heading-marker"]')];
    out.forEach((h, i) => (h.el = marks[i]?.parentElement || marks[i] || null));
    return out;
  }
  const list = mode === 'reader' ? [...root.querySelectorAll('h1,h2,h3,h4,h5,h6')] : [...root.children].filter((el) => /^H[1-6]$/.test(el.tagName));
  return list.map((el, index) => {
    const clone = el.cloneNode(true);
    clone.querySelectorAll('.vditor-ir__marker, .vditor-anchor, svg').forEach((n) => n.remove());
    return { level: Number(el.tagName[1]), text: clone.textContent.trim(), el, index };
  });
}

function renderOutline() {
  if (!S.settings.showSidebar || S.settings.sidebarTab !== 'outline') return;
  const list = collectHeadings();
  const box = $('#outline');
  box.innerHTML = '';
  $('#outline-empty').hidden = list.length > 0;
  const min = Math.min(...list.map((h) => h.level), 6);
  const t = cur();
  list.forEach((h, i) => {
    const item = document.createElement('div');
    item.className = `ol-item l${h.level}`;
    item.style.paddingLeft = `${6 + (h.level - min) * 14}px`;
    const hasKids = list[i + 1] && list[i + 1].level > h.level;
    const folded = t?.folded.has(h.index);
    item.innerHTML = `<span class="ol-fold">${hasKids || h.el?.nextElementSibling ? (folded ? '▸' : '▾') : ''}</span><span class="ol-text"></span>`;
    item.querySelector('.ol-text').textContent = h.text || '（空标题）';
    item.title = h.text;
    item.querySelector('.ol-fold').onclick = (e) => {
      e.stopPropagation();
      if (h.index !== undefined) toggleFold(h.index);
    };
    item.onclick = () => {
      if (t?.folded.has(h.index)) toggleFold(h.index);
      h.el?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    };
    box.appendChild(item);
  });
}

const scheduleFold = debounce(applyFolding, 200);

/** 折叠通过生成 nth-child 样式实现，不改动编辑器 DOM，因此不会影响保存的 Markdown */
function applyFolding() {
  const style = $('#vp-fold-style');
  const t = cur();
  const mode = vd && vdReady ? vd.getCurrentMode() : 'sv';
  if (!t || !t.folded.size || mode === 'sv' || S.reader) {
    style.textContent = '';
    return;
  }
  const root = editorRoot();
  const kids = [...root.children];
  const heads = kids.map((el, i) => ({ el, i, level: /^H([1-6])$/.exec(el.tagName)?.[1] })).filter((x) => x.level);
  const sel = `#editor .vditor-${mode} pre.vditor-reset`;
  const rules = [];
  heads.forEach((h, hi) => {
    if (!t.folded.has(hi)) return;
    let end = kids.length;
    for (let j = hi + 1; j < heads.length; j++) {
      if (Number(heads[j].level) <= Number(h.level)) {
        end = heads[j].i;
        break;
      }
    }
    if (end > h.i + 1) {
      rules.push(`${sel} > :nth-child(n+${h.i + 2}):nth-child(-n+${end}) { display: none !important; }`);
      rules.push(`${sel} > :nth-child(${h.i + 1})::after { content: " ⋯ ${end - h.i - 1} 段已折叠"; font-size: 12px; color: var(--muted); font-weight: normal; margin-left: 8px; }`);
    }
  });
  style.textContent = rules.join('\n');
  scheduleMinimap();
}

function toggleFold(index) {
  const t = cur();
  if (t.folded.has(index)) t.folded.delete(index);
  else t.folded.add(index);
  applyFolding();
  renderOutline();
}

function foldCmd(arg) {
  const t = cur();
  const heads = collectHeadings();
  if (vd.getCurrentMode() === 'sv' || S.reader) return toast('折叠仅在即时渲染 / 所见即所得模式下可用');
  if (arg === 'all') heads.forEach((h) => t.folded.add(h.index));
  else if (arg === 'none') t.folded.clear();
  else {
    const root = editorRoot();
    let node = selectionNode();
    while (node && node.parentElement !== root) node = node.parentElement;
    if (!node) return toast('请把光标放在要折叠的章节中');
    const kids = [...root.children];
    const pos = kids.indexOf(node);
    const h = [...heads].reverse().find((x) => kids.indexOf(x.el) <= pos);
    if (!h) return toast('光标所在位置之前没有标题');
    toggleFold(h.index);
    return;
  }
  applyFolding();
  renderOutline();
}

// ───────────────────────── Minimap（文档缩略图） ─────────────────────────
let mmFrame = 0;
function scheduleMinimap() {
  if (!S.settings.showMinimap) return;
  cancelAnimationFrame(mmFrame);
  mmFrame = requestAnimationFrame(drawMinimap);
}

function drawMinimap() {
  const canvas = $('#minimap');
  const sc = scroller();
  const root = editorRoot();
  if (!sc || !root || canvas.hidden) return;
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, W, H);
  const total = Math.max(sc.scrollHeight, 1);
  const scale = Math.min(H / total, 0.12);
  const rootTop = root.getBoundingClientRect().top + sc.scrollTop - sc.getBoundingClientRect().top;
  const style = getComputedStyle(document.documentElement);
  const fg = style.getPropertyValue('--fg').trim() || '#333';
  const accent = style.getPropertyValue('--accent').trim() || '#3b72f6';
  const blocks = vd.getCurrentMode() === 'sv' ? [] : [...root.children];
  for (const el of blocks) {
    if (!el.offsetHeight) continue;
    const y = (rootTop + el.offsetTop) * scale;
    const h = Math.max(el.offsetHeight * scale, 1.5);
    const tag = el.tagName;
    if (/^H[1-6]$/.test(tag)) {
      ctx.fillStyle = accent;
      const lvl = Number(tag[1]);
      ctx.fillRect(6 + (lvl - 1) * 3, y, Math.min(W - 14, 10 + el.textContent.length * (7 - lvl) * 0.9), Math.max(h, 3));
    } else if (tag === 'PRE' || el.dataset.type === 'code-block' || el.dataset.type === 'math-block') {
      ctx.fillStyle = 'rgba(128,128,128,0.25)';
      ctx.fillRect(6, y, W - 14, h);
    } else if (el.querySelector && el.querySelector('img')) {
      ctx.fillStyle = 'rgba(59,114,246,0.18)';
      ctx.fillRect(6, y, W - 30, h);
    } else {
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = fg;
      const lines = Math.max(1, Math.round(el.offsetHeight / 26));
      const step = h / lines;
      for (let i = 0; i < lines; i++) ctx.fillRect(6, y + i * step, (W - 14) * (i === lines - 1 ? 0.6 : 1), Math.max(step * 0.55, 1));
      ctx.globalAlpha = 1;
    }
  }
  ctx.fillStyle = 'rgba(128,128,128,0.18)';
  ctx.strokeStyle = 'rgba(128,128,128,0.5)';
  const vy = sc.scrollTop * scale;
  const vh = Math.max(sc.clientHeight * scale, 8);
  ctx.fillRect(0, vy, W, vh);
  ctx.strokeRect(0.5, vy + 0.5, W - 1, vh - 1);
  canvas.dataset.scale = String(scale);
}

(() => {
  const canvas = $('#minimap');
  const jump = (e) => {
    const sc = scroller();
    if (!sc) return;
    const scale = Number(canvas.dataset.scale) || 0.1;
    const y = e.clientY - canvas.getBoundingClientRect().top;
    sc.scrollTop = y / scale - sc.clientHeight / 2;
  };
  canvas.addEventListener('mousedown', (e) => {
    jump(e);
    const move = (ev) => jump(ev);
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  });
  window.addEventListener('resize', () => scheduleMinimap());
})();

// ───────────────────────── 侧边栏 / 文件树 ─────────────────────────
function setSidebarTab(tab, persist = true) {
  S.settings.sidebarTab = tab;
  document.querySelectorAll('.sb-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  for (const name of ['files', 'outline', 'search']) $(`#sb-${name}`).classList.toggle('active', tab === name);
  if (tab === 'outline') renderOutline();
  if (tab === 'search') setTimeout(() => $('#search-input').focus(), 30);
  if (persist) vp.setSettings({ sidebarTab: tab });
}

function toggleSidebar(force) {
  const show = typeof force === 'boolean' ? force : !S.settings.showSidebar;
  S.settings.showSidebar = show;
  vp.setSettings({ showSidebar: show });
  applyLayout();
  if (show) renderOutline();
  scheduleMinimap();
}

async function openFolder(dir) {
  if (!dir) dir = await vp.openFolderDialog();
  if (!dir) return;
  S.folder = dir;
  S.expanded = new Set([dir]);
  vp.setFolder(dir);
  if (!S.settings.showSidebar) toggleSidebar(true);
  setSidebarTab('files');
  await refreshTree();
}

async function refreshTree() {
  const tree = $('#tree');
  $('#tree-empty').hidden = !!S.folder;
  $('#folder-name').textContent = S.folder ? basename(S.folder) || S.folder : '未打开文件夹';
  $('#folder-name').title = S.folder || '';
  tree.innerHTML = '';
  if (!S.folder) return;
  try {
    await renderDir(tree, S.folder, 0);
  } catch (err) {
    tree.innerHTML = `<div class="sb-empty">无法读取文件夹：${escapeHTML(err.message || err)}</div>`;
  }
  highlightTree();
}

async function renderDir(container, dir, depth) {
  const items = await vp.listDir(dir);
  for (const it of items) {
    const row = document.createElement('div');
    row.className = 'tree-row';
    row.dataset.path = it.path;
    row.style.paddingLeft = `${8 + depth * 14}px`;
    row.title = it.path;
    row.innerHTML = `<span class="caret">${it.dir ? '▶' : ''}</span><span>${it.dir ? '📁' : '📄'}</span><span class="name"></span>`;
    row.querySelector('.name').textContent = it.dir ? it.name : it.name.replace(/\.(md|markdown)$/i, '');
    container.appendChild(row);
    if (it.dir) {
      const kids = document.createElement('div');
      kids.hidden = !S.expanded.has(it.path);
      container.appendChild(kids);
      if (!kids.hidden) {
        row.classList.add('open');
        await renderDir(kids, it.path, depth + 1);
      }
      row.onclick = async () => {
        if (kids.hidden) {
          S.expanded.add(it.path);
          kids.innerHTML = '';
          await renderDir(kids, it.path, depth + 1);
          highlightTree();
        } else S.expanded.delete(it.path);
        kids.hidden = !kids.hidden;
        row.classList.toggle('open', !kids.hidden);
      };
    } else row.onclick = () => openPath(it.path);
    row.oncontextmenu = (e) => {
      e.preventDefault();
      showCtxMenu(e.clientX, e.clientY, [
        ...(it.dir
          ? [
              { label: '在此新建文档', run: () => createFileIn(it.path) },
              { label: '在此新建文件夹', run: () => createDirIn(it.path) },
            ]
          : [
              { label: '打开', run: () => openPath(it.path) },
              { label: '在新窗口中打开', run: () => vp.newWindow({ files: [it.path] }) },
            ]),
        '-',
        { label: '重命名…', run: () => renameEntry(it) },
        { label: '在文件夹中显示', run: () => vp.showItem(it.path) },
        { label: '复制路径', run: () => navigator.clipboard.writeText(it.path) },
        '-',
        {
          label: '移到回收站',
          run: async () => {
            if (!confirm(`确定把“${it.name}”移到回收站？`)) return;
            await vp.trash(it.path);
            refreshTree();
          },
        },
      ]);
    };
  }
}

function highlightTree() {
  const t = cur();
  document.querySelectorAll('.tree-row').forEach((r) => r.classList.toggle('active', samePath(r.dataset.path, t?.path)));
}

async function createFileIn(dir) {
  dir = dir || S.folder;
  if (!dir) return openFolder();
  const name = await promptText('新建文档', '文件名', '未命名.md');
  if (!name) return;
  const file = await vp.createFile(dir, name);
  S.expanded.add(dir);
  await refreshTree();
  openPath(file);
}

async function createDirIn(dir) {
  const name = await promptText('新建文件夹', '文件夹名', '新建文件夹');
  if (!name) return;
  await vp.createDir(dir, name);
  S.expanded.add(dir);
  refreshTree();
}

async function renameEntry(it) {
  const name = await promptText('重命名', '新名称', it.name);
  if (!name || name === it.name) return;
  try {
    const target = await vp.rename(it.path, name);
    const tab = S.tabs.find((t) => samePath(t.path, it.path));
    if (tab) {
      tab.path = target;
      renderTabs();
      reportState();
      updateStatus();
    }
    refreshTree();
  } catch (err) {
    toast(`重命名失败：${err.message || err}`, 3000);
  }
}

/** DOM 菜单（标签页、文件树等非编辑区使用） */
function showCtxMenu(x, y, items) {
  const m = $('#ctxmenu');
  m.innerHTML = '';
  for (const it of items) {
    if (it === '-') {
      m.appendChild(Object.assign(document.createElement('div'), { className: 'ctx-sep' }));
      continue;
    }
    const b = document.createElement('button');
    b.textContent = it.label;
    b.disabled = !!it.disabled;
    b.onclick = () => {
      m.hidden = true;
      it.run();
    };
    m.appendChild(b);
  }
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = `${Math.max(4, Math.min(x, window.innerWidth - r.width - 8))}px`;
  m.style.top = `${Math.max(4, Math.min(y, window.innerHeight - r.height - 8))}px`;
}
document.addEventListener('mousedown', (e) => {
  if (!$('#ctxmenu').contains(e.target)) $('#ctxmenu').hidden = true;
});

(() => {
  const rz = $('#resizer');
  rz.addEventListener('mousedown', (e) => {
    const startX = e.clientX;
    const startW = $('#sidebar').getBoundingClientRect().width;
    rz.classList.add('dragging');
    const move = (ev) => document.documentElement.style.setProperty('--sb-width', `${Math.max(160, Math.min(560, startW + ev.clientX - startX))}px`);
    const up = () => {
      rz.classList.remove('dragging');
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      localStorage.setItem('vp-sb-width', getComputedStyle(document.documentElement).getPropertyValue('--sb-width'));
      scheduleMinimap();
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  });
  const saved = localStorage.getItem('vp-sb-width');
  if (saved) document.documentElement.style.setProperty('--sb-width', saved.trim());
})();

// ───────────────────────── 文件夹全文搜索 ─────────────────────────
const searchOpts = { caseSensitive: false, regex: false };

async function runFolderSearch() {
  const q = $('#search-input').value;
  const box = $('#search-results');
  box.innerHTML = '';
  if (!q) return ($('#search-summary').textContent = '');
  if (!S.folder) {
    $('#search-summary').textContent = '请先打开文件夹';
    return;
  }
  $('#search-summary').textContent = '搜索中…';
  const r = await vp.searchFolder(S.folder, q, searchOpts);
  if (r.error) {
    $('#search-summary').textContent = r.error;
    return;
  }
  $('#search-summary').textContent = `${r.results.length} 个文件，${r.total} 处匹配${r.truncated ? '（已截断）' : ''}`;
  for (const f of r.results) {
    const head = document.createElement('div');
    head.className = 'sr-file';
    head.title = f.path;
    head.innerHTML = `<span>📄</span><span class="name"></span><span class="sr-count">${f.matches.length}</span>`;
    head.querySelector('.name').textContent = f.rel;
    head.onclick = () => openPath(f.path);
    box.appendChild(head);
    for (const m of f.matches.slice(0, 50)) {
      const row = document.createElement('div');
      row.className = 'sr-line';
      row.innerHTML = `<span class="sr-ln">${m.line}</span><span class="sr-text">${escapeHTML(m.before)}<mark>${escapeHTML(m.hit)}</mark>${escapeHTML(m.after)}</span>`;
      row.onclick = async () => {
        await openPath(f.path);
        await sleep(150);
        openFind(false, m.hit);
      };
      box.appendChild(row);
    }
  }
}

$('#search-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') runFolderSearch();
});
$('#search-case').onclick = () => {
  searchOpts.caseSensitive = !searchOpts.caseSensitive;
  $('#search-case').classList.toggle('on', searchOpts.caseSensitive);
  runFolderSearch();
};
$('#search-regex').onclick = () => {
  searchOpts.regex = !searchOpts.regex;
  $('#search-regex').classList.toggle('on', searchOpts.regex);
  runFolderSearch();
};

// ───────────────────────── 查找 / 替换（CSS Highlight API） ─────────────────────────
const scheduleFind = debounce(() => runFind(false), 150);

function openFind(replace = false, term) {
  S.find.open = true;
  $('#findbar').hidden = false;
  $('#replace-row').hidden = !replace;
  const sel = term || window.getSelection()?.toString();
  if (sel && sel.length < 200 && !sel.includes('\n')) $('#find-input').value = sel;
  $('#find-input').focus();
  $('#find-input').select();
  runFind(true);
}

function closeFind() {
  S.find.open = false;
  $('#findbar').hidden = true;
  CSS.highlights?.delete('vp-find');
  CSS.highlights?.delete('vp-find-cur');
  vd?.focus();
}

function runFind(jump = true) {
  const term = $('#find-input').value;
  S.find.ranges = [];
  S.find.idx = -1;
  CSS.highlights?.delete('vp-find');
  CSS.highlights?.delete('vp-find-cur');
  const root = editorRoot();
  if (!term || !root) return updateFindCount();
  const needle = S.find.cs ? term : term.toLowerCase();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const parent = n.parentElement;
    if (!parent || (!S.reader && parent.closest('.vditor-wysiwyg__preview, .vditor-ir__preview')) || !parent.getClientRects().length) continue;
    const hay = S.find.cs ? n.data : n.data.toLowerCase();
    let i = hay.indexOf(needle);
    while (i !== -1) {
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + term.length);
      S.find.ranges.push(r);
      i = hay.indexOf(needle, i + needle.length);
    }
  }
  if (S.find.ranges.length) CSS.highlights?.set('vp-find', new Highlight(...S.find.ranges));
  if (jump && S.find.ranges.length) findStep(1);
  else updateFindCount();
}

function findStep(dir) {
  const n = S.find.ranges.length;
  if (!n) return updateFindCount();
  S.find.idx = (S.find.idx + dir + n) % n;
  const r = S.find.ranges[S.find.idx];
  const hl = new Highlight(r);
  hl.priority = 2;
  CSS.highlights?.set('vp-find-cur', hl);
  r.startContainer.parentElement?.scrollIntoView({ block: 'center' });
  updateFindCount();
}

function updateFindCount() {
  $('#find-count').textContent = `${S.find.ranges.length ? S.find.idx + 1 : 0}/${S.find.ranges.length}`;
}

function replaceOne() {
  if (S.reader) return toast('阅读模式下不能替换');
  if (S.find.idx < 0) findStep(1);
  const r = S.find.ranges[S.find.idx];
  if (!r) return;
  editorRoot().focus();
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  document.execCommand('insertText', false, $('#replace-input').value);
  setTimeout(() => {
    onInput();
    runFind(false);
    findStep(1);
  }, 60);
}

function replaceAll() {
  if (S.reader) return toast('阅读模式下不能替换');
  const term = $('#find-input').value;
  if (!term) return;
  const md = getMarkdown();
  const re = new RegExp(escapeRe(term), S.find.cs ? 'g' : 'gi');
  const count = (md.match(re) || []).length;
  if (!count) return toast('没有匹配项');
  const repl = $('#replace-input').value;
  vd.setValue(md.replace(re, () => repl));
  onInput();
  runFind(false);
  toast(`已替换 ${count} 处`);
}

$('#find-input').addEventListener('input', () => runFind(true));
$('#find-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    findStep(e.shiftKey ? -1 : 1);
  }
});
$('#replace-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) replaceAll();
    else replaceOne();
  }
});
$('#find-next').onclick = () => findStep(1);
$('#find-prev').onclick = () => findStep(-1);
$('#find-close').onclick = closeFind;
$('#find-case').onclick = () => {
  S.find.cs = !S.find.cs;
  $('#find-case').classList.toggle('on', S.find.cs);
  runFind(true);
};
$('#find-toggle-replace').onclick = () => ($('#replace-row').hidden = !$('#replace-row').hidden);
$('#replace-one').onclick = replaceOne;
$('#replace-all').onclick = replaceAll;

// ───────────────────────── 导出 ─────────────────────────
async function renderHolder({ linkBase }) {
  const holder = document.createElement('div');
  holder.className = 'vditor-reset';
  holder.style.cssText = 'position:fixed;left:-20000px;top:0;width:860px;visibility:hidden';
  document.body.appendChild(holder);
  const theme = contentTheme() === 'dark' ? 'light' : contentTheme();
  await new Promise((resolve) => {
    Vditor.preview(holder, getMarkdown(), {
      cdn: CDN,
      mode: 'light',
      lang: 'zh_CN',
      theme: { current: theme, path: `${CDN}/dist/css/content-theme` },
      hljs: { style: 'github', lineNumber: false },
      math: { inlineDigit: true },
      markdown: { linkBase, toc: true, mark: true, footnotes: true, sup: true, sub: true },
      emojiPath: `${CDN}/dist/images/emoji`,
      after: resolve,
    });
  });
  await sleep(1000); // mermaid / echarts / markmap 等异步渲染
  holder.querySelectorAll('.vditor-copy, .vditor-linenumber').forEach((n) => n.remove());
  if (linkBase) {
    holder.querySelectorAll('img').forEach((img) => {
      const raw = img.getAttribute('src') || '';
      if (raw && !/^[a-z][a-z0-9+.-]*:/i.test(raw)) img.setAttribute('src', linkBase + raw);
    });
  }
  return { holder, theme };
}

async function standaloneHTML({ forPrint }) {
  const { holder, theme } = await renderHolder({ linkBase: forPrint ? S.linkBase : '' });
  const body = holder.innerHTML;
  holder.remove();
  const [indexCss, themeCss, hlCss] = await Promise.all([
    vp.readVditorAsset('dist/index.css'),
    vp.readVditorAsset(`dist/css/content-theme/${theme}.css`),
    vp.readVditorAsset('dist/js/highlight.js/styles/github.min.css'),
  ]);
  const katex = forPrint ? `${CDN}/dist/js/katex/katex.min.css` : `https://unpkg.com/vditor@${S.vditorVersion}/dist/js/katex/katex.min.css`;
  const t = cur();
  const title = t.path ? stem(t.path) : guessName(getMarkdown());
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="VditorPad ${S.version} / Vditor ${S.vditorVersion}">
<title>${escapeHTML(title)}</title>
<link rel="stylesheet" href="${katex}">
<style>
${indexCss}
${themeCss}
${hlCss}
body { margin: 0; background: #fff; }
.vp-doc { max-width: 860px; margin: 0 auto; padding: ${forPrint ? '24px 28px' : '40px 32px'}; }
.vditor-reset { font-size: 15px; }
@media print { .vp-doc { padding: 0; } pre, code { white-space: pre-wrap !important; word-break: break-all; } h1, h2, h3 { break-after: avoid; } img, table, pre { break-inside: avoid; } }
</style>
</head>
<body><article class="vp-doc vditor-reset">${body}</article></body>
</html>`;
}

/** 给 Word 用的 HTML：公式改为 TeX 文本，SVG / Canvas 图表栅格化为 PNG */
async function docxHTML() {
  const { holder } = await renderHolder({ linkBase: S.linkBase });
  holder.querySelectorAll('.katex').forEach((k) => {
    const tex = k.querySelector('annotation')?.textContent || k.textContent;
    const code = document.createElement('code');
    code.textContent = tex;
    k.replaceWith(code);
  });
  const toPng = async (svg) => {
    const xml = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
    await img.decode();
    const w = Math.min(svg.getBoundingClientRect().width || img.width || 600, 1200);
    const h = (svg.getBoundingClientRect().height || img.height || 300) * (w / (svg.getBoundingClientRect().width || w));
    const c = document.createElement('canvas');
    c.width = w * 2;
    c.height = h * 2;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return { url: c.toDataURL('image/png'), w, h };
  };
  for (const svg of holder.querySelectorAll('svg')) {
    if (svg.closest('.katex') || (svg.getBoundingClientRect().width || 0) < 30) continue;
    try {
      const { url, w, h } = await toPng(svg);
      const img = Object.assign(document.createElement('img'), { src: url, width: Math.round(w), height: Math.round(h) });
      svg.replaceWith(img);
    } catch (_) {
      /* 无法栅格化时保留原样 */
    }
  }
  holder.querySelectorAll('canvas').forEach((c) => {
    try {
      const img = Object.assign(document.createElement('img'), { src: c.toDataURL('image/png'), width: c.width, height: c.height });
      c.replaceWith(img);
    } catch (_) {
      /* ignore */
    }
  });
  const html = holder.innerHTML;
  holder.remove();
  return html;
}

async function exportAs(kind) {
  const t = cur();
  toast(`正在导出 ${kind.toUpperCase()}…`, 4000);
  const title = t.path ? stem(t.path) : guessName(getMarkdown());
  const defaultPath = t.path ? t.path.replace(/\.[^.\\/]+$/, '') : title;
  let payload = { kind, docPath: t.path, title, defaultPath };
  if (kind === 'html') payload.html = await standaloneHTML({ forPrint: false });
  else if (kind === 'pdf' || kind === 'png') payload.html = await standaloneHTML({ forPrint: true });
  else if (kind === 'docx') payload.html = await docxHTML();
  else payload.md = getMarkdown();
  const res = await vp.exportFile(payload);
  if (res && res.path) {
    S.lastExport = res;
    const extra = res.assets !== undefined ? `，含 ${res.assets} 个附件` : res.truncated ? '（长图超过 16000px 已截断）' : '';
    toast(`已导出：${basename(res.path)}${extra}`, 3000);
    if (!S.smoke) vp.showItem(res.path);
  }
  return res;
}

async function copyHTML() {
  const html = vd.getHTML();
  await navigator.clipboard.write([
    new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([getMarkdown()], { type: 'text/plain' }) }),
  ]);
  toast('已复制为 HTML，可直接粘贴到公众号 / 邮件 / Word');
}

async function copyMarkdown() {
  const sel = selectedText();
  if (sel) {
    // 选区对应的 Markdown：借助 Lute 把选中 HTML 转回 Markdown
    const range = window.getSelection().getRangeAt(0);
    const div = document.createElement('div');
    div.appendChild(range.cloneContents());
    div.querySelectorAll('.vditor-ir__marker, .vditor-ir__preview').forEach((n) => n.remove());
    let md = sel;
    try {
      md = vd.html2md(div.innerHTML) || sel;
    } catch (_) {
      /* ignore */
    }
    await navigator.clipboard.writeText(md.trim());
  } else await navigator.clipboard.writeText(getMarkdown());
  toast(sel ? '已复制选中内容的 Markdown' : '已复制整篇 Markdown');
}

// ───────────────────────── 版本历史 ─────────────────────────
async function showHistory() {
  const t = cur();
  if (!t.path) return toast('文档保存后才会记录版本历史');
  if (t.dirty) await saveTab(t, { quiet: true });
  const list = await vp.historyList(t.path);
  openModal(
    `版本历史 · ${tabTitle(t)}`,
    `<div class="hist">
      <div class="hist-list" id="hist-list">${list.length ? '' : '<div class="muted" style="padding:12px">还没有历史版本</div>'}</div>
      <div class="hist-main">
        <div class="hist-bar"><span id="hist-info" class="muted">每次保存自动创建快照（2 分钟内的连续保存会合并），保留最近 200 个版本</span>
          <span class="st-spacer"></span>
          <button class="btn" id="hist-snap">立即创建快照</button>
          <button class="btn" id="hist-open" disabled>在新标签打开</button>
          <button class="btn primary" id="hist-restore" disabled>恢复此版本</button></div>
        <div class="hist-diff" id="hist-diff"></div>
      </div>
    </div>`,
    'wide',
  );
  let selected = null;
  const box = $('#hist-list');
  list.forEach((h, i) => {
    const row = document.createElement('div');
    row.className = 'hist-item';
    const d = new Date(h.time);
    row.innerHTML = `<div>${d.toLocaleString('zh-CN', { hour12: false })}</div><div class="muted">${(h.size / 1024).toFixed(1)} KB${i === 0 ? ' · 最新' : ''}</div>`;
    row.onclick = async () => {
      box.querySelectorAll('.hist-item').forEach((r) => r.classList.remove('sel'));
      row.classList.add('sel');
      const content = await vp.historyRead(t.path, h.id);
      selected = content;
      const diff = await vp.historyDiff(content, getMarkdown());
      $('#hist-info').textContent = `与当前内容相比：当前多 ${diff.added} 行，少 ${diff.removed} 行`;
      $('#hist-diff').innerHTML = diff.html || '<div class="muted">与当前内容相同</div>';
      $('#hist-restore').disabled = false;
      $('#hist-open').disabled = false;
    };
    box.appendChild(row);
  });
  $('#hist-snap').onclick = async () => {
    await vp.historySnapshot(t.path, getMarkdown());
    toast('已创建快照');
    showHistory();
  };
  $('#hist-restore').onclick = () => {
    if (selected === null) return;
    vd.setValue(selected);
    onInput();
    closeModal();
    toast('已恢复为所选版本（尚未保存）');
  };
  $('#hist-open').onclick = async () => {
    if (selected === null) return;
    closeModal();
    const tab = await addTab({ content: selected }, { replacePristine: false });
    tab.dirty = true;
    renderTabs();
  };
  box.querySelector('.hist-item')?.click();
}

// ───────────────────────── 自定义 CSS 主题 ─────────────────────────
async function applyUserTheme(reload = false) {
  const link = $('#vp-user-theme');
  const name = S.settings.userTheme;
  const info = name ? await vp.themeInfo(name) : null;
  if (!info) {
    link.removeAttribute('href');
    S.userThemeDark = null;
  } else {
    const posix = info.file.replace(/\\/g, '/').replace(/^\/+/, '');
    link.href = `app://local/@fs/${encodeURI(posix)}?t=${reload ? Date.now() : 0}`;
    S.userThemeDark = info.dark ? true : null;
  }
  document.documentElement.dataset.userTheme = info ? stem(name) : '';
  if (vdReady) applyTheme();
}

// ───────────────────────── 中文排版：简繁转换 / 标点 / 中英文空格 ─────────────────────────
const CJK = '[\\u3400-\\u9fff\\uf900-\\ufaff]';
function punctFull(s) {
  const map = { ',': '，', '.': '。', '?': '？', '!': '！', ':': '：', ';': '；', '(': '（', ')': '）' };
  return s
    .replace(new RegExp(`(${CJK})([,.?!:;])(?!\\d)`, 'g'), (_m, a, p) => a + map[p])
    .replace(new RegExp(`([,?!:;])(${CJK})`, 'g'), (_m, p, b) => map[p] + b)
    .replace(new RegExp(`\\((${CJK}[^()]*)\\)`, 'g'), '（$1）');
}
function punctHalf(s) {
  const map = { '，': ', ', '。': '. ', '？': '? ', '！': '! ', '：': ': ', '；': '; ', '（': ' (', '）': ') ', '“': '"', '”': '"', '‘': "'", '’': "'" };
  return s.replace(/[，。？！：；（）“”‘’]/g, (c) => map[c]).replace(/ +\n/g, '\n').replace(/ {2,}/g, ' ');
}
function autoSpace(s) {
  return s.replace(new RegExp(`(${CJK})([A-Za-z0-9])`, 'g'), '$1 $2').replace(new RegExp(`([A-Za-z0-9%])(${CJK})`, 'g'), '$1 $2');
}

/** 只转换正文，跳过代码块 / 行内代码 / 链接地址 / YAML 头 */
function transformProse(md, fn) {
  const keep = [];
  const masked = md.replace(/^---\n[\s\S]*?\n---\n|```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`|\]\([^)]*\)|<[^>\n]+>|https?:\/\/\S+|\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g, (m) => {
    keep.push(m);
    return `\u0000${keep.length - 1}\u0000`;
  });
  return fn(masked).replace(/\u0000(\d+)\u0000/g, (_m, i) => keep[Number(i)]);
}

async function convertText(kind, fn) {
  const sel = selectedText();
  if (sel) {
    const out = kind ? await vp.opencc(sel, kind) : fn(sel);
    document.execCommand('insertText', false, out);
    setTimeout(() => onInput(), 50);
    return toast('已转换选中内容');
  }
  const md = getMarkdown();
  const out = kind ? await convertProseAsync(md, (s) => vp.opencc(s, kind)) : transformProse(md, fn);
  if (out === md) return toast('没有需要转换的内容');
  vd.setValue(out);
  onInput();
  toast('已转换全文（代码与链接保持不变）');
}

async function convertProseAsync(md, fnAsync) {
  const keep = [];
  const masked = md.replace(/^---\n[\s\S]*?\n---\n|```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`|\]\([^)]*\)|<[^>\n]+>|https?:\/\/\S+/g, (m) => {
    keep.push(m);
    return `\u0000${keep.length - 1}\u0000`;
  });
  return (await fnAsync(masked)).replace(/\u0000(\d+)\u0000/g, (_m, i) => keep[Number(i)]);
}

// ───────────────────────── 白板（Excalidraw） ─────────────────────────
async function insertWhiteboard() {
  if (!(await ensureSavedForAssetsFeature())) return;
  const t = cur();
  const d = new Date();
  const id = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;
  const relDir = (S.settings.imageDir || 'assets').replace(/\$\{filename\}/g, stem(t.path));
  const rel = `${relDir}/whiteboard-${id}.excalidraw.svg`;
  S.pendingBoards = S.pendingBoards || new Map();
  S.pendingBoards.set(joinPath(dirname(t.path), rel).toLowerCase(), { tabId: t.id, rel, range: saveSel() });
  await vp.openWhiteboard({ file: joinPath(dirname(t.path), rel), isNew: true });
  toast('白板已在新窗口打开，保存后会自动插入到文档中');
}

async function ensureSavedForAssetsFeature() {
  return ensureSavedForAssets();
}

function saveSel() {
  const sel = window.getSelection();
  return sel && sel.rangeCount && inEditor(selectionNode()) ? sel.getRangeAt(0).cloneRange() : null;
}
function restoreSel(range) {
  try {
    if (!range || !document.contains(range.startContainer)) return;
    editorRoot()?.focus({ preventScroll: true });
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  } catch (_) {
    /* ignore */
  }
}

function _unusedEnsure() {
  const t = cur();
  if (t.path) return true;
  toast('请先保存文档，白板文件会放在文档旁的 assets 目录');
  return saveTab(t);
}

async function onWhiteboardSaved({ file, isNew }) {
  const pending = S.pendingBoards?.get(file.toLowerCase());
  if (isNew && pending) {
    S.pendingBoards.delete(file.toLowerCase());
    const tab = S.tabs.find((x) => x.id === pending.tabId);
    if (tab && tab.id !== S.active) await activateTab(tab.id);
    if (pending.range) restoreSel(pending.range);
    insertMarkdown(`\n![白板](${encodeURI(pending.rel)})\n`);
  }
  S.fsVer++;
  rerenderCurrent(); // 换一个图片 URL，强制刷新白板预览
}

// ───────────────────────── 弹窗：通用 / 输入 / 偏好设置 / 快捷键 / 字数 ─────────────────────────
function openModal(title, html, size = '') {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = html;
  $('#modal .modal-box').className = `modal-box ${size}`;
  $('#modal').hidden = false;
}
function closeModal() {
  $('#modal').hidden = true;
}
$('#modal-close').onclick = closeModal;
$('#modal').addEventListener('mousedown', (e) => {
  if (e.target.id === 'modal') closeModal();
});

function promptText(title, label, value = '') {
  return new Promise((resolve) => {
    openModal(
      title,
      `<div class="pref-row"><label>${escapeHTML(label)}</label><input id="prompt-input" type="text" value="${escapeHTML(value)}"></div>
       <div style="text-align:right;margin-top:12px"><button class="btn primary" id="prompt-ok">确定</button></div>`,
    );
    const input = $('#prompt-input');
    input.focus();
    input.setSelectionRange(0, value.replace(/\.md$/i, '').length);
    const done = (v) => {
      closeModal();
      resolve(v);
    };
    $('#prompt-ok').onclick = () => done(input.value.trim());
    input.onkeydown = (e) => {
      if (e.key === 'Enter') done(input.value.trim());
      if (e.key === 'Escape') done(null);
    };
  });
}

const CODE_THEMES = ['auto', 'github', 'github-dark', 'github-dark-dimmed', 'atom-one-light', 'atom-one-dark', 'vs', 'vs2015', 'xcode', 'monokai', 'monokai-sublime', 'nord', 'night-owl', 'tokyo-night-dark', 'tokyo-night-light', 'stackoverflow-light', 'stackoverflow-dark', 'idea', 'intellij-light', 'androidstudio'];

async function showPreferences(section) {
  const s = S.settings;
  const themes = await vp.themeList();
  const opt = (list, curVal) => list.map(([v, t]) => `<option value="${escapeHTML(v)}" ${v === curVal ? 'selected' : ''}>${escapeHTML(t)}</option>`).join('');
  const chk = (k) => `<input type="checkbox" data-k="${k}" ${s[k] ? 'checked' : ''}>`;
  const ai = s.ai || {};
  openModal(
    '偏好设置',
    `<div class="pref-tabs">${['通用', '编辑器', '外观', '图片', 'AI'].map((n, i) => `<button class="pref-tab" data-sec="${i}">${n}</button>`).join('')}</div>
    <div class="pref-sec" data-sec="0">
      <div class="pref-row"><label>${escapeHTML(T('ui.language'))} / Language<small>${escapeHTML(T('ui.languageHint'))}</small></label>
        <select data-k="language">${opt([['auto', `${T('ui.followSystem')} (Auto)`], ...(S.settings._langs || [])], s.language || 'auto')}</select></div>
      <div class="pref-row"><label>自动保存<small>停止输入约 1.5 秒后、窗口失焦时自动保存已命名文档</small></label>${chk('autoSave')}</div>
      <div class="pref-row"><label>启动时恢复上次打开的标签</label>${chk('restoreLast')}</div>
      <div class="pref-row"><label>关闭窗口时最小化到托盘</label>${chk('closeToTray')}</div>
      <div class="pref-row"><label>开机启动（静默到托盘）</label>${chk('openAtLogin')}</div>
      <div class="pref-row"><label>拼写检查</label>${chk('spellcheck')}</div>
    </div>
    <div class="pref-sec" data-sec="1">
      <div class="pref-row"><label>默认编辑模式<small>即时渲染 = Typora 风格；所见即所得 = 富文本；分屏 = 源码 + 预览</small></label>
        <select data-k="mode">${opt([['ir', '即时渲染'], ['wysiwyg', '所见即所得'], ['sv', '分屏预览']], s.mode)}</select></div>
      <div class="pref-row"><label>专注模式 (F8)<small>淡化当前段落以外的内容</small></label>${chk('focusMode')}</div>
      <div class="pref-row"><label>打字机模式 (F9)<small>光标所在行始终保持在屏幕中部</small></label>${chk('typewriter')}</div>
      <div class="pref-row"><label>正文最大宽度 (px)</label><input type="number" min="600" max="2000" step="20" data-k="editorMaxWidth" value="${s.editorMaxWidth || 860}"></div>
      <div class="pref-row"><label>显示标签栏</label>${chk('showTabs')}</div>
      <div class="pref-row"><label>显示工具栏</label>${chk('showToolbar')}</div>
      <div class="pref-row"><label>显示状态栏</label>${chk('showStatusbar')}</div>
      <div class="pref-row"><label>显示文档缩略图（Minimap）</label>${chk('showMinimap')}</div>
    </div>
    <div class="pref-sec" data-sec="2">
      <div class="pref-row"><label>界面主题</label><select data-k="theme">${opt([['system', '跟随系统'], ['light', '浅色'], ['dark', '深色']], s.theme)}</select></div>
      <div class="pref-row"><label>自定义 CSS 主题<small>放在配置目录 themes/ 下的 .css 文件，可在 主题 菜单中切换</small></label>
        <select data-k="userTheme">${opt([['', '不使用'], ...themes.map((t) => [t, t.replace(/\.css$/, '')])], s.userTheme || '')}</select></div>
      <div class="pref-row"><label>内容样式</label><select data-k="contentTheme">${opt([['auto', '自动'], ['light', 'Light'], ['dark', 'Dark'], ['wechat', 'WeChat'], ['ant-design', 'Ant Design']], s.contentTheme)}</select></div>
      <div class="pref-row"><label>代码高亮主题</label><select data-k="codeTheme">${opt(CODE_THEMES.map((t) => [t, t === 'auto' ? '自动' : t]), s.codeTheme)}</select></div>
      <div class="pref-row"><label>字号<small>Ctrl+Shift+= / - / 0 快速调整</small></label><input type="number" min="12" max="28" data-k="fontSize" value="${s.fontSize || 16}"></div>
    </div>
    <div class="pref-sec" data-sec="3">
      <div class="pref-row"><label>图片保存目录<small>粘贴 / 拖入 / 插入图片时保存到文档旁的相对目录，可用 \${filename}</small></label>
        <input type="text" data-k="imageDir" value="${escapeHTML(s.imageDir || 'assets')}"></div>
      <div class="pref-row"><label>上传方式</label><select data-k="imageUploader">${opt([['local', '只保存到本地'], ['picgo', '本地保存后上传到 PicGo 图床']], s.imageUploader || 'local')}</select></div>
      <div class="pref-row"><label>PicGo Server 地址<small>PicGo → 设置 → 设置 Server，默认 http://127.0.0.1:36677</small></label>
        <input type="text" data-k="picgoServer" value="${escapeHTML(s.picgoServer || 'http://127.0.0.1:36677')}"></div>
    </div>
    <div class="pref-sec" data-sec="4">
      <div class="pref-row"><label>服务商<small>都使用 OpenAI 兼容接口；本地模型无需 Key，数据不出本机</small></label>
        <select id="ai-provider">${opt(AI_PROVIDERS.map((p) => [p.id, p.name]), ai.provider || 'ollama')}</select></div>
      <div class="pref-row"><label>接口地址 Base URL</label><input type="text" id="ai-base" value="${escapeHTML(ai.baseURL || '')}"></div>
      <div class="pref-row"><label>模型<small>可点“获取模型”从服务端读取列表</small></label>
        <span><input type="text" id="ai-model-input" list="ai-model-list" value="${escapeHTML(ai.model || '')}"><datalist id="ai-model-list"></datalist>
        <button class="btn" id="ai-fetch-models">获取模型</button></span></div>
      <div class="pref-row"><label>API Key<small>${ai.hasKey ? '已保存（使用系统钥匙串加密存储）' : '本地模型可留空；云端服务必填'}</small></label>
        <span><input type="password" id="ai-key" placeholder="${ai.hasKey ? '••••••••（留空表示不修改）' : 'sk-...'}"><button class="btn" id="ai-save-key">保存 Key</button></span></div>
      <div class="pref-row"><label>温度 Temperature</label><input type="number" id="ai-temp" min="0" max="2" step="0.1" value="${ai.temperature ?? 0.7}"></div>
      <div class="pref-row"><label>本地模型<small>自动检测 Ollama / LM Studio / Jan / llama.cpp</small></label>
        <span><button class="btn" id="ai-detect">检测本地模型</button> <button class="btn primary" id="ai-test">测试连接</button></span></div>
      <div id="ai-pref-msg" class="muted" style="padding:8px 0;white-space:pre-wrap"></div>
    </div>
    <div style="margin-top:12px;color:var(--muted)">VditorPad v${S.version} · Vditor ${S.vditorVersion}</div>`,
  );
  const body = $('#modal-body');
  const showSec = (i) => {
    body.querySelectorAll('.pref-tab').forEach((b) => b.classList.toggle('active', b.dataset.sec === String(i)));
    body.querySelectorAll('.pref-sec').forEach((b) => (b.hidden = b.dataset.sec !== String(i)));
  };
  body.querySelectorAll('.pref-tab').forEach((b) => (b.onclick = () => showSec(b.dataset.sec)));
  showSec(section === 'ai' ? 4 : 0);
  body.querySelectorAll('[data-k]').forEach((el) => {
    el.addEventListener('change', () => {
      const k = el.dataset.k;
      let v = el.type === 'checkbox' ? el.checked : el.value;
      if (el.type === 'number') v = Number(v);
      if (k === 'mode') return setMode(v);
      vp.setSettings({ [k]: v });
    });
  });
  bindAiPrefs();
}

function showShortcuts() {
  const groups = CMD.MENUS.map((m) => {
    const ids = [];
    const walk = (items) => items.forEach((it) => (typeof it === 'string' ? it !== '-' && ids.push(it) : it.items && walk(it.items)));
    walk(m.items);
    const rows = ids.map((id) => CMD.BY_ID[id]).filter((c) => c && c.key);
    return { label: T(m.key), rows };
  }).filter((g) => g.rows.length);
  const fmt = (k) => `<kbd>${escapeHTML(CMD.displayKey(k, isMac()))}</kbd>`;
  openModal(
    L('shortcuts'),
    `<div class="keys-grid">${groups
      .map((g) => `<div><div class="pref-group">${escapeHTML(g.label)}</div><table class="keys">${g.rows.map((c) => `<tr><td>${escapeHTML(L(c.id))}</td><td>${fmt(c.key)}</td></tr>`).join('')}</table></div>`)
      .join('')}</div><p class="muted">所有菜单、右键菜单、命令面板与快捷键都来自同一张命令表（src/renderer/commands.js）。</p>`,
    'wide',
  );
}

function showStats() {
  const st = textStats(getMarkdown());
  const sel = selectedText();
  const ss = sel ? textStats(sel) : null;
  const row = (k, v, v2) => `<tr><td>${k}</td><td>${v.toLocaleString()}</td>${ss ? `<td>${(v2 ?? 0).toLocaleString()}</td>` : ''}</tr>`;
  openModal(
    '字数统计',
    `<table class="keys"><tr><td></td><td><b>全文</b></td>${ss ? '<td><b>选中</b></td>' : ''}</tr>
    ${row('字数（中日韩字 + 英文词）', st.words, ss?.words)}${row('中日韩字符', st.cjk, ss?.cjk)}${row('英文单词', st.latin, ss?.latin)}
    ${row('字符（不含空白）', st.chars, ss?.chars)}${row('字符（含空白）', st.charsAll, ss?.charsAll)}${row('段落', st.paragraphs, ss?.paragraphs)}
    ${row('行数', st.lines, ss?.lines)}${row('预计阅读（分钟）', st.minutes, ss?.minutes)}</table>`,
  );
}

function changeFontSize(delta) {
  const cur0 = S.settings.fontSize || 16;
  const next = delta === 0 ? 16 : Math.max(12, Math.min(28, cur0 + delta));
  vp.setSettings({ fontSize: next });
  toast(`字号 ${next}px`, 900);
}

// ───────────────────────── 命令面板 / 快速打开 ─────────────────────────
const pal = { mode: 'commands', items: [], sel: 0, files: [] };

function fuzzyScore(text, q) {
  if (!q) return 1;
  text = text.toLowerCase();
  q = q.toLowerCase();
  const idx = text.indexOf(q);
  if (idx !== -1) return 1000 - idx;
  let ti = 0;
  let score = 0;
  for (const ch of q) {
    const f = text.indexOf(ch, ti);
    if (f === -1) return 0;
    score += f === ti ? 3 : 1;
    ti = f + 1;
  }
  return score;
}

async function openPalette(mode) {
  pal.mode = mode;
  pal.sel = 0;
  if (mode === 'files') {
    if (!S.folder) {
      toast('请先打开文件夹（Ctrl+Shift+O）');
      return openFolder();
    }
    pal.files = await vp.scanFolder(S.folder);
  }
  $('#palette').hidden = false;
  const input = $('#palette-input');
  input.value = '';
  input.placeholder = mode === 'files' ? `${basename(S.folder)} · ${T('ui.filesPh')}` : T('ui.palettePh');
  input.focus();
  renderPalette();
}

function closePalette() {
  $('#palette').hidden = true;
  vd?.focus();
}

function renderPalette() {
  let q = $('#palette-input').value.trim();
  let mode = pal.mode;
  if (mode === 'files' && q.startsWith('>')) {
    mode = 'commands';
    q = q.slice(1).trim();
  }
  const groupOf = {};
  CMD.MENUS.forEach((m) => {
    const walk = (items) => items.forEach((it) => (typeof it === 'string' ? (groupOf[it] = groupOf[it] || T(m.key)) : it.items && walk(it.items)));
    walk(m.items);
  });
  const src =
    mode === 'files'
      ? pal.files.map((f) => ({ label: f.name, hint: f.rel, run: () => openPath(f.path), text: f.rel }))
      : CMD.COMMANDS.filter((c) => c.palette !== false && !c.role).map((c) => ({
          label: `${groupOf[c.id] ? `${groupOf[c.id]}: ` : ''}${L(c.id)}`,
          hint: CMD.displayKey(c.key, isMac()),
          text: `${groupOf[c.id] || ''} ${L(c.id)} ${c.label} ${c.id}`,
          run: () => run(c.id),
        }));
  pal.items = src
    .map((it) => ({ it, s: fuzzyScore(it.text, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 100)
    .map((x) => x.it);
  pal.sel = Math.min(pal.sel, Math.max(0, pal.items.length - 1));
  const ul = $('#palette-list');
  ul.innerHTML = '';
  if (!pal.items.length) {
    ul.innerHTML = `<li class="none">${escapeHTML(T('ui.noMatch'))}</li>`;
    return;
  }
  pal.items.forEach((it, i) => {
    const li = document.createElement('li');
    li.className = i === pal.sel ? 'sel' : '';
    li.innerHTML = '<span></span><span class="hint"></span>';
    li.children[0].textContent = it.label;
    li.children[1].textContent = it.hint || '';
    li.onmousedown = (e) => {
      e.preventDefault();
      closePalette();
      it.run();
    };
    ul.appendChild(li);
  });
  ul.children[pal.sel]?.scrollIntoView({ block: 'nearest' });
}

$('#palette-input').addEventListener('input', () => {
  pal.sel = 0;
  renderPalette();
});
$('#palette-input').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const n = pal.items.length || 1;
    pal.sel = (pal.sel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
    renderPalette();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const it = pal.items[pal.sel];
    closePalette();
    it?.run();
  }
});
$('#palette').addEventListener('mousedown', (e) => {
  if (e.target.id === 'palette') closePalette();
});

// ───────────────────────── 状态栏 / 侧边栏按钮 ─────────────────────────
$('#sb-toggle').onclick = () => toggleSidebar();
$('#st-ai').onclick = () => run('ai-chat');
$('#st-words').onclick = () => showStats();
$('#st-mode').onclick = () => {
  if (S.mindmap) return toggleMindmap(false);
  if (S.reader) return toggleReader(false);
  const order = ['ir', 'wysiwyg', 'sv'];
  setMode(order[(order.indexOf(vd.getCurrentMode()) + 1) % order.length]);
};
$('#st-eol').onclick = () => run(cur().eol === 'crlf' ? 'eol-lf' : 'eol-crlf');
$('#st-encoding').onclick = () => vp.popupMenu(['reopen-utf8', 'reopen-gb18030', 'reopen-big5', 'reopen-sjis', '-', 'convert-utf8', 'convert-utf8bom', 'convert-gb18030']);
$('#st-path').ondblclick = () => cur()?.path && vp.showItem(cur().path);
document.querySelectorAll('.sb-tab').forEach((b) => (b.onclick = () => setSidebarTab(b.dataset.tab)));
$('#btn-open-folder').onclick = () => openFolder();
$('#btn-open-folder2').onclick = () => openFolder();
$('#btn-refresh').onclick = () => refreshTree();
$('#btn-new-file').onclick = () => createFileIn(S.folder);
$('#btn-fold-all').onclick = () => foldCmd('all');
$('#btn-unfold-all').onclick = () => foldCmd('none');

window.addEventListener('blur', () => {
  const t = cur();
  if (S.settings.autoSave && t?.path && t.dirty) saveTab(t, { quiet: true });
});
window.addEventListener('focus', () => {
  if (S.folder && S.settings.showSidebar && S.settings.sidebarTab === 'files') refreshTree();
});

// ───────────────────────── 命令处理函数注册 ─────────────────────────
Object.assign(HANDLERS, {
  'new-tab': () => addTab({}, { replacePristine: false }),
  open: async () => {
    const files = await vp.openDialog();
    for (const p of files) await openPath(p);
  },
  'open-path': (p) => openPath(p),
  'activate-path': (p) => {
    const t = S.tabs.find((x) => samePath(x.path, p));
    if (t) activateTab(t.id);
  },
  'open-folder': (dir) => openFolder(dir),
  'quick-open': () => openPalette('files'),
  'reopen-closed': () => {
    const p = S.closed.pop();
    return p ? openPath(p) : toast('没有最近关闭的标签');
  },
  save: () => saveTab(cur()),
  'save-as': () => saveTab(cur(), { saveAs: true }),
  'save-all': () => saveAll(),
  'reload-file': async () => {
    const t = cur();
    if (!t.path) return;
    if (t.dirty && !confirm('放弃未保存的修改并重新加载？')) return;
    await openPath(t.path, t.encoding === 'utf8-bom' ? 'utf8' : t.encoding);
  },
  history: () => showHistory(),
  reveal: () => (cur().path ? vp.showItem(cur().path) : toast('当前文档还没有保存到磁盘')),
  'copy-path': async () => {
    if (!cur().path) return toast('当前文档还没有保存到磁盘');
    await navigator.clipboard.writeText(cur().path);
    toast('已复制文件路径');
  },
  preferences: (sec) => showPreferences(sec),
  'close-tab': () => closeTab(S.active),
  'next-tab': () => cycleTab(1),
  'prev-tab': () => cycleTab(-1),
  'reopen-encoding': async (enc) => {
    const t = cur();
    if (!t.path) return toast('当前文档还没有保存到磁盘');
    if (t.dirty && !confirm('放弃未保存的修改并按新编码重新打开？')) return;
    await openPath(t.path, enc);
  },
  'convert-encoding': async (enc) => {
    const t = cur();
    t.encoding = enc === 'utf8-bom' ? 'utf8' : enc;
    t.bom = enc === 'utf8-bom';
    updateStatus();
    if (t.path) {
      await saveTab(t, { quiet: true });
      toast(`已转换为 ${enc === 'utf8-bom' ? 'UTF-8 BOM' : ENC_LABEL[enc] || enc}`);
    }
  },
  'set-eol': async (eol) => {
    const t = cur();
    t.eol = eol;
    updateStatus();
    if (t.path) {
      await saveTab(t, { quiet: true });
      toast(`换行符：${eol.toUpperCase()}`);
    }
  },
  'export-pdf': () => exportAs('pdf'),
  'export-html': () => exportAs('html'),
  'export-docx': () => exportAs('docx'),
  'export-png': () => exportAs('png'),
  'export-mdz': () => exportAs('mdz'),
  'export-textbundle': () => exportAs('textbundle'),
  'copy-html': () => copyHTML(),
  'copy-markdown': () => copyMarkdown(),
  undo: () => vd?.vditor?.undo?.undo(vd.vditor),
  redo: () => vd?.vditor?.undo?.redo(vd.vditor),
  'heading-up': () => sendVditorKey('='),
  'heading-down': () => sendVditorKey('-'),
  find: () => openFind(false),
  'find-next': () => (S.find.open ? findStep(1) : openFind(false)),
  'find-prev': () => (S.find.open ? findStep(-1) : openFind(false)),
  replace: () => openFind(true),
  'search-folder': () => {
    if (!S.settings.showSidebar) toggleSidebar(true);
    setSidebarTab('search');
    const sel = selectedText();
    if (sel && !sel.includes('\n')) $('#search-input').value = sel;
  },
  palette: () => openPalette('commands'),
  'insert-date': () => insertDate(),
  opencc: (kind) => convertText(kind),
  punct: (kind) => convertText(null, kind === 'full' ? punctFull : kind === 'half' ? punctHalf : autoSpace),
  heading: (level) => setHeading(level),
  toolbar: (name) => clickToolbar(name),
  'insert-block': (kind) => insertBlock(kind),
  'table-op': (op) => {
    if (!inTable()) return toast('请把光标放在表格中');
    const [key, shift] = TABLE_KEYS[op];
    sendVditorKey(key, { shift });
  },
  wrap: (pair) => wrapSelection(pair),
  'insert-image': () => insertImageFiles(),
  'clear-format': () => clearFormat(),
  'set-mode': (m) => setMode(m),
  'toggle-source': () => toggleSource(),
  'toggle-reader': () => toggleReader(),
  'toggle-mindmap': () => toggleMindmap(),
  'toggle-sidebar': () => toggleSidebar(),
  'sidebar-tab': (tab) => {
    if (!S.settings.showSidebar) toggleSidebar(true);
    setSidebarTab(tab);
  },
  'toggle-setting': (key) => vp.setSettings({ [key]: !S.settings[key] }),
  'set-setting': ([key, value]) => vp.setSettings({ [key]: value }),
  fold: (arg) => foldCmd(arg),
  'font-size': (d) => changeFontSize(d),
  'reload-themes': async () => {
    await applyUserTheme(true);
    toast('已重新加载主题');
  },
  whiteboard: () => insertWhiteboard(),
  'word-stats': () => showStats(),
  'open-sample': async () => {
    const doc = await vp.readSample();
    const t = await addTab({ ...doc, path: null }, { replacePristine: true });
    t.untitled = 0;
    renderTabs();
    toast('这是示例文档的副本，保存时会提示另存为');
  },
  shortcuts: () => showShortcuts(),
  'image-op': (op) => imageOp(op),
  'request-close': async () => {
    if (await confirmCloseWindow()) vp.forceClose();
  },
});
for (let i = 1; i <= 8; i++) HANDLERS[`goto-tab-${i}`] = (idx) => S.tabs[idx] && activateTab(S.tabs[idx].id);
