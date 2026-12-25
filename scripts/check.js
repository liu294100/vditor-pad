#!/usr/bin/env node
'use strict';

// 静态检查：JS 语法、版本号、必要资源。CI 与本地打包前都会执行。
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
let failed = 0;
const ok = (m) => console.log(`  ✔ ${m}`);
const bad = (m) => {
  failed++;
  console.error(`  ✘ ${m}`);
};

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(js|cjs|mjs)$/.test(e.name)) out.push(p);
  }
  return out;
}

console.log('[1/3] JavaScript 语法');
for (const f of [...walk(path.join(ROOT, 'src')), ...walk(path.join(ROOT, 'scripts'))]) {
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
    ok(path.relative(ROOT, f));
  } catch (err) {
    bad(`${path.relative(ROOT, f)}\n${err.stderr || err.message}`);
  }
}

console.log('[2/3] package.json');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
if (/^\d+\.\d+\.\d+([-.][0-9A-Za-z.]+)?$/.test(pkg.version)) ok(`version ${pkg.version}`);
else bad(`非法版本号：${pkg.version}`);
const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
if (changelog.includes(`## v${pkg.version}`)) ok(`CHANGELOG 含 v${pkg.version}`);
else bad(`CHANGELOG.md 缺少 “## v${pkg.version}” 小节（发布时用作 Release Notes）`);

console.log('[3/3] 资源文件');
const required = [
  'build/icon.ico',
  'build/icon.icns',
  'build/icon.png',
  'build/md.ico',
  'assets/icon.png',
  'assets/icon.ico',
  'assets/tray.png',
  'assets/trayTemplate.png',
  'assets/sample.md',
  'assets/themes/GitHub.css',
  'assets/themes/Night.css',
  'src/renderer/index.html',
  'src/renderer/whiteboard.html',
  'node_modules/vditor/dist/index.min.js',
  'node_modules/vditor/dist/index.css',
  'node_modules/vditor/dist/js/lute/lute.min.js',
  'node_modules/vditor/dist/js/i18n/zh_CN.js',
  'node_modules/vditor/dist/js/markmap/markmap.min.js',
  'node_modules/@excalidraw/excalidraw/dist/excalidraw.production.min.js',
  'node_modules/react/umd/react.production.min.js',
  'node_modules/react-dom/umd/react-dom.production.min.js',
];
for (const r of required) {
  if (fs.existsSync(path.join(ROOT, r))) ok(r);
  else bad(`缺少 ${r}${r.startsWith('node_modules') ? '（请先 npm ci）' : r.startsWith('build') || r.startsWith('assets/i') || r.startsWith('assets/t') ? '（运行 npm run icons 生成）' : ''}`);
}

console.log('[4/4] 多语言词条');
{
  const i18n = require(path.join(ROOT, 'src', 'main', 'i18n.js'));
  const keys = Object.keys(i18n.dict('zh-CN')).filter((k) => k !== '@lang');
  for (const [code] of i18n.LANGS) {
    if (code.startsWith('zh')) continue;
    const d = i18n.load(code);
    const miss = keys.filter((k) => d[k] === undefined);
    if (miss.length) bad(`${code} 缺少 ${miss.length} 条：${miss.slice(0, 10).join(', ')}`);
    else ok(`${code} ${Object.keys(d).length} 条`);
  }
}

if (failed) {
  console.error(`\n检查失败：${failed} 项`);
  process.exit(1);
}
console.log('\n全部检查通过');
