'use strict';

// 文件读写：自动识别编码（UTF-8 / UTF-8 BOM / UTF-16 LE/BE / GB18030），保存时保留原编码与换行符
const fs = require('fs');
const path = require('path');
const iconv = require('iconv-lite');

const MD_EXTS = new Set(['.md', '.markdown', '.mdown', '.mkd', '.mkdn', '.mdx', '.txt']);
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.ico', '.avif']);

function isMarkdown(p) {
  return MD_EXTS.has(path.extname(p).toLowerCase());
}

function detectEncoding(buf) {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return { encoding: 'utf8', bom: true };
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return { encoding: 'utf16le', bom: true };
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) return { encoding: 'utf16be', bom: true };
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buf);
    return { encoding: 'utf8', bom: false };
  } catch (_) {
    // 非法 UTF-8：中文环境下绝大多数是 GBK/GB2312，用 GB18030（GBK 超集）解码
    return { encoding: 'gb18030', bom: false };
  }
}

function decode(buf, encoding, bom) {
  let body = buf;
  if (bom) {
    if (encoding === 'utf8') body = buf.subarray(3);
    else body = buf.subarray(2);
  }
  return iconv.decode(body, encoding === 'utf8' ? 'utf8' : encoding);
}

function detectEol(text) {
  const crlf = (text.match(/\r\n/g) || []).length;
  const lf = (text.match(/(?<!\r)\n/g) || []).length;
  return crlf > lf ? 'crlf' : 'lf';
}

async function readDocument(filePath, forceEncoding) {
  const buf = await fs.promises.readFile(filePath);
  let { encoding, bom } = detectEncoding(buf);
  if (forceEncoding) {
    encoding = forceEncoding;
    bom = false;
  }
  const raw = decode(buf, encoding, bom);
  const eol = detectEol(raw);
  const stat = await fs.promises.stat(filePath);
  return {
    path: filePath,
    content: raw.replace(/\r\n/g, '\n'),
    encoding,
    bom,
    eol,
    mtimeMs: stat.mtimeMs,
  };
}

async function writeDocument({ path: filePath, content, encoding = 'utf8', bom = false, eol = 'lf' }) {
  let text = String(content ?? '').replace(/\r\n/g, '\n');
  if (eol === 'crlf') text = text.replace(/\n/g, '\r\n');
  let body = iconv.encode(text, encoding === 'utf8' ? 'utf8' : encoding);
  if (bom) {
    const marks = { utf8: [0xef, 0xbb, 0xbf], utf16le: [0xff, 0xfe], utf16be: [0xfe, 0xff] };
    if (marks[encoding]) body = Buffer.concat([Buffer.from(marks[encoding]), body]);
  }
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  // 先写临时文件再替换，避免写一半断电导致文档损坏
  const tmp = path.join(path.dirname(filePath), `.${path.basename(filePath)}.vp-tmp`);
  await fs.promises.writeFile(tmp, body);
  try {
    await fs.promises.rename(tmp, filePath);
  } catch (err) {
    // Windows 上目标被占用时 rename 可能失败，退化为直接写
    await fs.promises.writeFile(filePath, body);
    fs.promises.unlink(tmp).catch(() => {});
  }
  const stat = await fs.promises.stat(filePath);
  return { path: filePath, mtimeMs: stat.mtimeMs };
}

const SKIP_DIRS = new Set(['node_modules', '.git', '.svn', '.hg', '.idea', '.vscode', 'dist', 'build', 'target', '__pycache__']);

async function listDir(dir, showAll = false) {
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });
  const out = [];
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      out.push({ name: e.name, path: full, dir: true });
    } else if (showAll || isMarkdown(full)) {
      out.push({ name: e.name, path: full, dir: false });
    }
  }
  out.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name, 'zh-CN', { numeric: true }) : a.dir ? -1 : 1));
  return out;
}

// 递归收集 Markdown 文件，用于 Ctrl+P 快速打开
async function scanMarkdown(root, limit = 5000, maxDepth = 10) {
  const result = [];
  async function walk(dir, depth) {
    if (result.length >= limit || depth > maxDepth) return;
    let entries;
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch (_) {
      return;
    }
    for (const e of entries) {
      if (result.length >= limit) return;
      if (e.name.startsWith('.')) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) await walk(full, depth + 1);
      } else if (isMarkdown(full)) {
        result.push({ name: e.name, path: full, rel: path.relative(root, full) });
      }
    }
  }
  await walk(root, 0);
  return result;
}

function sanitizeName(name) {
  return String(name || 'image').replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '') || 'image';
}

// 粘贴 / 拖入图片：按 Typora 习惯保存到文档旁的 assets 目录，返回相对路径
async function saveImage({ docPath, name, data, imageDir = 'assets' }) {
  const docDir = path.dirname(docPath);
  const base = path.basename(docPath, path.extname(docPath));
  const relDir = (imageDir || 'assets').replace(/\$\{filename\}/g, base);
  const targetDir = path.resolve(docDir, relDir);
  await fs.promises.mkdir(targetDir, { recursive: true });
  let ext = path.extname(name || '').toLowerCase();
  if (!IMAGE_EXTS.has(ext)) ext = '.png';
  let stem = sanitizeName(path.basename(name || 'image', path.extname(name || '')));
  if (/^image$/i.test(stem)) stem = `image-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}`;
  let file = path.join(targetDir, stem + ext);
  for (let i = 1; fs.existsSync(file); i++) file = path.join(targetDir, `${stem}-${i}${ext}`);
  await fs.promises.writeFile(file, Buffer.from(data));
  const rel = path.relative(docDir, file).split(path.sep).join('/');
  return { file, rel };
}

module.exports = { readDocument, writeDocument, listDir, scanMarkdown, saveImage, isMarkdown, MD_EXTS, IMAGE_EXTS };
