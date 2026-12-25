'use strict';

// 主进程功能模块：主题、全文搜索、导出（Word / PNG / MDZip / TextBundle）、版本历史、简繁转换、AI、PicGo。
const { app, BrowserWindow, net, safeStorage } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fileio = require('./fileio');

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.bmp': 'image/bmp', '.ico': 'image/x-icon', '.avif': 'image/avif' };

// ───────────────────────── 自定义 CSS 主题 ─────────────────────────
function themesDir() {
  return path.join(app.getPath('userData'), 'themes');
}

function ensureThemes(builtinDir) {
  const dir = themesDir();
  fs.mkdirSync(dir, { recursive: true });
  try {
    for (const f of fs.readdirSync(builtinDir)) {
      const target = path.join(dir, f);
      if (f.endsWith('.css') && !fs.existsSync(target)) fs.copyFileSync(path.join(builtinDir, f), target);
    }
  } catch (_) {
    /* 内置主题目录缺失时忽略 */
  }
}

function listThemes() {
  try {
    return fs
      .readdirSync(themesDir())
      .filter((f) => f.toLowerCase().endsWith('.css'))
      .sort((a, b) => a.localeCompare(b, 'zh-CN'));
  } catch (_) {
    return [];
  }
}

function themeInfo(name) {
  if (!name) return null;
  const file = path.join(themesDir(), path.basename(name));
  if (!fs.existsSync(file)) return null;
  const head = fs.readFileSync(file, 'utf8').slice(0, 2000);
  return { name, file, dark: /@vp-dark/.test(head) };
}

// ───────────────────────── 文件夹全文搜索 ─────────────────────────
async function searchFolder(root, query, { caseSensitive = false, regex = false, limit = 800 } = {}) {
  if (!root || !query) return { results: [], total: 0, files: 0 };
  let re;
  try {
    re = new RegExp(regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), caseSensitive ? 'g' : 'gi');
  } catch (err) {
    return { error: `正则表达式错误：${err.message}`, results: [], total: 0 };
  }
  const files = await fileio.scanMarkdown(root, 5000);
  const results = [];
  let total = 0;
  let truncated = false;
  for (const f of files) {
    if (total >= limit) {
      truncated = true;
      break;
    }
    let content;
    try {
      const st = await fs.promises.stat(f.path);
      if (st.size > 3 * 1024 * 1024) continue;
      content = (await fileio.readDocument(f.path)).content;
    } catch (_) {
      continue;
    }
    const nameHit = re.test(f.rel);
    re.lastIndex = 0;
    const matches = [];
    const lines = content.split('\n');
    for (let i = 0; i < lines.length && total < limit; i++) {
      const line = lines[i];
      re.lastIndex = 0;
      const m = re.exec(line);
      if (!m) continue;
      const start = Math.max(0, m.index - 40);
      matches.push({ line: i + 1, col: m.index, len: m[0].length || 1, before: (start > 0 ? '…' : '') + line.slice(start, m.index), hit: m[0], after: line.slice(m.index + m[0].length, m.index + m[0].length + 120) });
      total++;
    }
    if (matches.length || nameHit) results.push({ path: f.path, rel: f.rel, name: f.name, matches });
  }
  return { results, total, files: files.length, truncated };
}

// ───────────────────────── 导出 ─────────────────────────
function fsUrlToPath(url) {
  const m = /^app:\/\/local\/@fs(?:~\d+)?\/(.+)$/.exec(url);
  if (!m) return null;
  let p = decodeURIComponent(m[1].split(/[?#]/)[0]);
  if (process.platform !== 'win32') p = `/${p.replace(/^\/+/, '')}`;
  return path.normalize(p);
}

function inlineImages(html) {
  return html.replace(/(<img\b[^>]*?\bsrc=")([^"]+)(")/gi, (all, a, src, b) => {
    const p = fsUrlToPath(src);
    if (!p || !fs.existsSync(p)) return all;
    const mime = MIME[path.extname(p).toLowerCase()] || 'application/octet-stream';
    return `${a}data:${mime};base64,${fs.readFileSync(p).toString('base64')}${b}`;
  });
}

async function exportDocx(html, title) {
  const HTMLtoDOCX = require('@turbodocx/html-to-docx');
  const body = inlineImages(html);
  const out = await HTMLtoDOCX(
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title || ''}</title></head><body>${body}</body></html>`,
    null,
    {
      title: title || 'VditorPad',
      creator: 'VditorPad',
      font: 'Microsoft YaHei',
      fontSize: 22,
      table: { row: { cantSplit: true } },
      pageNumber: true,
      footer: true,
      lineNumber: false,
    },
    '<p style="text-align:center;font-size:9pt;color:#888">VditorPad</p>',
  );
  return Buffer.isBuffer(out) ? out : Buffer.from(out instanceof ArrayBuffer ? new Uint8Array(out) : await out.arrayBuffer());
}

async function renderToWindow(html, { width = 900, offscreen = false } = {}) {
  const tmp = path.join(os.tmpdir(), `vditorpad-render-${Date.now()}-${Math.random().toString(16).slice(2)}.html`);
  await fs.promises.writeFile(tmp, html, 'utf8');
  const win = new BrowserWindow({ show: false, width, height: 1200, webPreferences: { sandbox: true, offscreen } });
  const url = `app://local/@fs/${encodeURI(tmp.split(path.sep).join('/').replace(/^\/+/, ''))}`;
  await win.loadURL(url);
  await new Promise((r) => setTimeout(r, 900));
  return {
    win,
    cleanup: () => {
      if (!win.isDestroyed()) win.destroy();
      fs.promises.unlink(tmp).catch(() => {});
    },
  };
}

async function exportPng(html) {
  const { win, cleanup } = await renderToWindow(html, { width: 900, offscreen: true });
  try {
    const height = await win.webContents.executeJavaScript('Math.ceil(document.documentElement.scrollHeight)');
    const h = Math.min(Math.max(height, 200), 16000);
    win.setContentSize(900, h);
    await new Promise((r) => setTimeout(r, 700));
    const img = await win.webContents.capturePage({ x: 0, y: 0, width: 900, height: h });
    return { png: img.toPNG(), truncated: height > 16000 };
  } finally {
    cleanup();
  }
}

async function exportPdf(html) {
  const { win, cleanup } = await renderToWindow(html);
  try {
    return await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      margins: { marginType: 'custom', top: 0.6, bottom: 0.6, left: 0.6, right: 0.6 },
      generateDocumentOutline: true,
    });
  } finally {
    cleanup();
  }
}

/** 收集文档引用的本地图片，并把链接改写为 assets/xxx */
function collectAssets(md, docDir) {
  const files = {};
  const used = new Map();
  const rewrite = (url) => {
    if (!docDir || /^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('#')) return url;
    let decoded = url;
    try {
      decoded = decodeURI(url);
    } catch (_) {
      /* ignore */
    }
    const abs = path.resolve(docDir, decoded.split(/[?#]/)[0]);
    if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) return url;
    if (used.has(abs)) return used.get(abs);
    let name = path.basename(abs);
    for (let i = 1; files[`assets/${name}`]; i++) name = `${path.basename(abs, path.extname(abs))}-${i}${path.extname(abs)}`;
    files[`assets/${name}`] = new Uint8Array(fs.readFileSync(abs));
    const rel = `assets/${encodeURI(name)}`;
    used.set(abs, rel);
    return rel;
  };
  const out = md
    .replace(/(!\[[^\]]*\]\()(<?)([^)\s>]+)(>?)/g, (_a, pre, lt, url, gt) => pre + lt + rewrite(url) + gt)
    .replace(/(<img\b[^>]*?\bsrc=")([^"]+)(")/gi, (_a, pre, url, post) => pre + rewrite(url) + post);
  return { md: out, files };
}

function exportArchive(kind, md, docPath, title) {
  const { zipSync, strToU8 } = require('fflate');
  const { md: content, files } = collectAssets(md, docPath ? path.dirname(docPath) : null);
  const base = (title || 'document').replace(/[\\/:*?"<>|]/g, '-');
  const entries = {};
  if (kind === 'textbundle') {
    const root = `${base}.textbundle/`;
    entries[`${root}text.md`] = strToU8(content);
    entries[`${root}info.json`] = strToU8(
      JSON.stringify({ version: 2, type: 'net.daringfireball.markdown', transient: false, creatorIdentifier: 'com.liu294100.vditorpad' }, null, 2),
    );
    for (const [k, v] of Object.entries(files)) entries[root + k] = v;
  } else {
    entries[`${base}.md`] = strToU8(content);
    entries['manifest.json'] = strToU8(JSON.stringify({ format: 'mdz', version: 1, main: `${base}.md`, generator: 'VditorPad' }, null, 2));
    for (const [k, v] of Object.entries(files)) entries[k] = v;
  }
  return { buffer: Buffer.from(zipSync(entries, { level: 6 })), assets: Object.keys(files).length };
}

/** 打开 .mdz / .textpack：解压到配置目录下，返回其中的 Markdown 路径 */
function unpackArchive(file) {
  const { unzipSync } = require('fflate');
  const data = unzipSync(new Uint8Array(fs.readFileSync(file)));
  const hash = crypto.createHash('sha1').update(path.resolve(file)).digest('hex').slice(0, 8);
  const dir = path.join(app.getPath('userData'), 'unpacked', `${path.basename(file, path.extname(file))}-${hash}`);
  fs.rmSync(dir, { recursive: true, force: true });
  let main = null;
  for (const [name, bytes] of Object.entries(data)) {
    if (name.endsWith('/')) continue;
    const target = path.resolve(dir, name);
    if (!target.startsWith(dir)) continue; // 防止 zip slip
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, Buffer.from(bytes));
    if (!main && /(^|\/)text\.(md|markdown)$/i.test(name)) main = target;
  }
  if (!main) {
    try {
      const manifest = JSON.parse(Buffer.from(data['manifest.json']).toString('utf8'));
      if (manifest.main) main = path.join(dir, manifest.main);
    } catch (_) {
      /* ignore */
    }
  }
  if (!main) main = fileio.MD_EXTS && Object.keys(data).map((n) => path.join(dir, n)).find((p) => fileio.isMarkdown(p));
  return main;
}

// ───────────────────────── 版本历史（AutoGit 式自动快照） ─────────────────────────
function histDir(docPath) {
  const key = process.platform === 'win32' ? path.resolve(docPath).toLowerCase() : path.resolve(docPath);
  return path.join(app.getPath('userData'), 'history', crypto.createHash('sha1').update(key).digest('hex').slice(0, 16));
}

function stamp(d = new Date()) {
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${p(d.getMilliseconds(), 3)}`;
}

function listSnapshots(docPath) {
  const dir = histDir(docPath);
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.md'))
      .sort()
      .reverse();
  } catch (_) {
    return [];
  }
}

async function snapshot(docPath, content, { merge = 120000, keep = 200 } = {}) {
  if (!docPath) return;
  const dir = histDir(docPath);
  await fs.promises.mkdir(dir, { recursive: true });
  const list = listSnapshots(docPath);
  const last = list[0] ? path.join(dir, list[0]) : null;
  if (last) {
    const prev = await fs.promises.readFile(last, 'utf8').catch(() => null);
    if (prev === content) return;
    const st = await fs.promises.stat(last).catch(() => null);
    // 连续编辑（2 分钟内）合并到同一个快照，避免自动保存产生大量版本
    if (st && Date.now() - st.mtimeMs < merge && list.length > 1) {
      await fs.promises.writeFile(last, content, 'utf8');
      return;
    }
  }
  await fs.promises.writeFile(path.join(dir, `${stamp()}.md`), content, 'utf8');
  await fs.promises.writeFile(path.join(dir, 'meta.json'), JSON.stringify({ path: docPath }, null, 2), 'utf8');
  for (const old of listSnapshots(docPath).slice(keep)) fs.promises.unlink(path.join(dir, old)).catch(() => {});
}

async function historyList(docPath) {
  const dir = histDir(docPath);
  const out = [];
  for (const f of listSnapshots(docPath)) {
    const st = await fs.promises.stat(path.join(dir, f)).catch(() => null);
    if (!st) continue;
    out.push({ id: f, time: st.mtimeMs, size: st.size });
  }
  return out;
}

function historyRead(docPath, id) {
  const file = path.join(histDir(docPath), path.basename(id));
  return fs.promises.readFile(file, 'utf8');
}

function escapeHtml(s) {
  return s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
}

/** 行级 diff，返回 HTML 与统计 */
function diffHtml(oldText, newText) {
  const DMP = require('diff-match-patch');
  const dmp = new DMP();
  const a = dmp.diff_linesToChars_(oldText, newText);
  const diffs = dmp.diff_main(a.chars1, a.chars2, false);
  dmp.diff_charsToLines_(diffs, a.lineArray);
  let added = 0;
  let removed = 0;
  const html = diffs
    .map(([op, text]) => {
      const lines = text.replace(/\n$/, '').split('\n');
      if (op === 1) added += lines.length;
      if (op === -1) removed += lines.length;
      const cls = op === 1 ? 'add' : op === -1 ? 'del' : 'same';
      const mark = op === 1 ? '+' : op === -1 ? '-' : ' ';
      if (op === 0 && lines.length > 8) {
        const head = lines.slice(0, 3);
        const tail = lines.slice(-3);
        return [...head.map((l) => `<div class="d-same"> ${escapeHtml(l)}</div>`), `<div class="d-skip">… 省略 ${lines.length - 6} 行未改动 …</div>`, ...tail.map((l) => `<div class="d-same"> ${escapeHtml(l)}</div>`)].join('');
      }
      return lines.map((l) => `<div class="d-${cls}">${mark}${escapeHtml(l)}</div>`).join('');
    })
    .join('');
  return { html, added, removed };
}

// ───────────────────────── 简繁转换（OpenCC） ─────────────────────────
const converters = {};
function opencc(text, kind) {
  const OpenCC = require('opencc-js');
  const conf = { s2t: ['cn', 't'], s2twp: ['cn', 'twp'], s2hk: ['cn', 'hk'], t2s: ['t', 'cn'] }[kind];
  if (!conf) throw new Error(`未知转换：${kind}`);
  if (!converters[kind]) converters[kind] = OpenCC.Converter({ from: conf[0], to: conf[1] });
  return converters[kind](text);
}

// ───────────────────────── AI（OpenAI 兼容接口：Ollama / LM Studio / DeepSeek / 通义 / OpenAI …） ─────────────────────────
const aborts = new Map();

function encryptKey(key) {
  if (!key) return '';
  if (safeStorage.isEncryptionAvailable()) return `enc:${safeStorage.encryptString(key).toString('base64')}`;
  return `b64:${Buffer.from(key, 'utf8').toString('base64')}`;
}

function decryptKey(stored) {
  if (!stored) return '';
  try {
    if (stored.startsWith('enc:')) return safeStorage.decryptString(Buffer.from(stored.slice(4), 'base64'));
    if (stored.startsWith('b64:')) return Buffer.from(stored.slice(4), 'base64').toString('utf8');
  } catch (_) {
    /* ignore */
  }
  return '';
}

function apiBase(baseURL) {
  return String(baseURL || '').replace(/\/+$/, '');
}

async function aiModels({ baseURL, apiKey }) {
  const res = await net.fetch(`${apiBase(baseURL)}/models`, {
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const json = await res.json();
  const list = json.data || json.models || [];
  return list.map((m) => m.id || m.name || m.model).filter(Boolean);
}

async function aiDetectLocal() {
  const found = [];
  for (const [name, baseURL] of [
    ['Ollama', 'http://127.0.0.1:11434/v1'],
    ['LM Studio', 'http://127.0.0.1:1234/v1'],
    ['Jan', 'http://127.0.0.1:1337/v1'],
    ['llama.cpp / vLLM', 'http://127.0.0.1:8080/v1'],
  ]) {
    try {
      const models = await aiModels({ baseURL });
      found.push({ name, baseURL, models });
    } catch (_) {
      /* 未运行 */
    }
  }
  return found;
}

/** 流式对话：通过 send(channel, payload) 回传 ai:chunk / ai:done / ai:error */
async function aiChat({ id, baseURL, apiKey, model, messages, temperature = 0.7 }, send) {
  const ctrl = new AbortController();
  aborts.set(id, ctrl);
  let full = '';
  try {
    const res = await net.fetch(`${apiBase(baseURL)}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
      body: JSON.stringify({ model, messages, temperature, stream: true }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}：${(await res.text()).slice(0, 300)}`);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;
        try {
          const json = JSON.parse(data);
          const delta = json.choices?.[0]?.delta?.content ?? json.choices?.[0]?.message?.content ?? json.message?.content ?? '';
          if (delta) {
            full += delta;
            send('ai:chunk', { id, text: delta });
          }
        } catch (_) {
          /* 忽略不完整的行 */
        }
      }
    }
    send('ai:done', { id, text: full });
  } catch (err) {
    if (err.name === 'AbortError') send('ai:done', { id, text: full, aborted: true });
    else send('ai:error', { id, error: String(err.message || err) });
  } finally {
    aborts.delete(id);
  }
}

function aiAbort(id) {
  aborts.get(id)?.abort();
}

// ───────────────────────── PicGo 图床 ─────────────────────────
async function picgoUpload(files, server = 'http://127.0.0.1:36677') {
  const res = await net.fetch(`${server.replace(/\/+$/, '')}/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ list: files }),
    signal: AbortSignal.timeout(60000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) throw new Error(json.message || `PicGo 上传失败（HTTP ${res.status}），请确认 PicGo 已启动并开启 Server`);
  return json.result || [];
}

module.exports = {
  ensureThemes,
  listThemes,
  themeInfo,
  themesDir,
  searchFolder,
  exportDocx,
  exportPng,
  exportPdf,
  exportArchive,
  unpackArchive,
  snapshot,
  historyList,
  historyRead,
  diffHtml,
  opencc,
  encryptKey,
  decryptKey,
  aiModels,
  aiDetectLocal,
  aiChat,
  aiAbort,
  picgoUpload,
  fsUrlToPath,
};
