#!/usr/bin/env node
'use strict';

// 端到端冒烟测试：启动 Electron（独立临时配置目录与临时文档），自动验证各项功能并截图。
// 结果写入 tmp-smoke/result.json 以及 light / dark / mindmap / whiteboard / ai / lang-*.png
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'tmp-smoke');
fs.rmSync(OUT, { recursive: true, force: true });

const electron = require('electron'); // 在 Node 中 require 返回可执行文件路径
const res = spawnSync(electron, ['.'], { cwd: ROOT, env: { ...process.env, VP_SMOKE: OUT }, stdio: 'inherit', timeout: 200000 });

const file = path.join(OUT, 'result.json');
if (!fs.existsSync(file)) {
  console.error('冒烟测试没有产出结果', res.error || `exit ${res.status}`);
  process.exit(1);
}
const r = JSON.parse(fs.readFileSync(file, 'utf8'));
const truthy = (v) => v === true;
const positive = (v) => typeof v === 'number' && v > 0;
const expect = {
  ok: truthy,
  menuIdsValid: truthy,
  unhandled: (v) => Array.isArray(v) && v.length === 0,
  tabs: (v) => v === 2,
  dirtyAfterOpen: (v) => v === false,
  newTabDirty: truthy,
  backToDocKept: truthy,
  otherTabStillDirty: truthy,
  paletteByKey: truthy,
  heading3: truthy,
  paragraphBack: truthy,
  highlight: truthy,
  underline: truthy,
  yaml: truthy,
  tableRowAdded: truthy,
  imgSrcLocal: truthy,
  imgZoom: truthy,
  imgZoomRendered: truthy,
  savedClean: truthy,
  history: positive,
  outlineItems: positive,
  foldRules: truthy,
  mdUnchangedByFold: truthy,
  minimap: truthy,
  mindmapNodes: positive,
  readerImg: truthy,
  searchFiles: (v) => v === 2,
  export_html: positive,
  export_pdf: positive,
  export_docx: positive,
  export_png: positive,
  export_mdz: positive,
  export_mdz_assets: positive,
  export_textbundle: positive,
  opencc: (v) => v === '簡體中文轉換測試',
  punct: (v) => v === '你好，世界！',
  autoSpace: (v) => v === '使用 Vditor 编辑',
  userThemeDark: truthy,
  aiReply: (v) => v === '你好，这是模拟回复。',
  aiReplaceEnabled: truthy,
  closeTab: truthy,
  wbLoaded: (v) => v === 'object',
  wbEmbedded: truthy,
  wbInserted: truthy,
  wbYamlIntact: truthy,
  i18n: (v) => !!v && Object.keys(v).length === 13 && v.en.bold === 'Bold' && v.ja.bold === '太字' && v.th.bold === 'ตัวหนา' && v['zh-TW'].outline === '大綱' && v['zh-CN'].bold === '加粗',
  console: (v) => Array.isArray(v) && v.length === 0,
};
let failed = 0;
for (const [k, check] of Object.entries(expect)) {
  const pass = check(r[k]);
  if (!pass) failed++;
  const shown = k === 'i18n' ? Object.keys(r[k] || {}).join(',') : JSON.stringify(r[k]);
  console.log(`  ${pass ? '✔' : '✘'} ${k} = ${shown && shown.length > 120 ? `${shown.slice(0, 120)}…` : shown}`);
}
if (r.error) console.error(r.error);
if (failed) {
  console.error(`\n冒烟测试失败：${failed} 项`);
  process.exit(1);
}
console.log(`\n冒烟测试通过（${Object.keys(expect).length} 项）`);
