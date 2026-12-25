'use strict';

// 冒烟测试：VP_SMOKE=<输出目录> 时启用。使用临时配置目录与临时文档，自动验证各项功能、截图后退出。
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const OUT = process.env.VP_SMOKE;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** 截图失败（窗口被遮挡 / 不可见）不影响测试结果 */
async function snap(win, name) {
  try {
    if (!win.isVisible()) win.show();
    fs.writeFileSync(path.join(OUT, name), (await win.webContents.capturePage()).toPNG());
  } catch (err) {
    console.warn(`[smoke] 截图 ${name} 失败：${err.message}`);
  }
}

/** 模拟 OpenAI 兼容的流式接口，用于测试 AI 功能 */
function mockAI() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      if (req.url.endsWith('/models')) {
        res.setHeader('Content-Type', 'application/json');
        return res.end(JSON.stringify({ data: [{ id: 'mock-model' }] }));
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const parts = ['你好', '，这是', '模拟回复。'];
      parts.forEach((p, i) => setTimeout(() => res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: p } }] })}\n\n`), 30 * i));
      setTimeout(() => res.end('data: [DONE]\n\n'), 150);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

function setup() {
  if (!OUT) return false;
  fs.mkdirSync(OUT, { recursive: true });
  app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'vditorpad-smoke-')));
  const docDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vditorpad-doc-'));
  fs.mkdirSync(path.join(docDir, 'assets'));
  fs.copyFileSync(path.join(__dirname, '..', '..', 'assets', 'icon-64.png'), path.join(docDir, 'assets', 'p.png'));
  const docPath = path.join(docDir, '测试文档.md');
  fs.writeFileSync(
    docPath,
    '# 测试文档\n\n第一段 alpha 文字。\n\n第二段 beta 文字，用于格式测试。\n\n## 图片\n\n![p](assets/p.png)\n\n## 表格\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n## 列表\n\n- 苹果\n- 香蕉\n  - 小香蕉\n',
    'utf8',
  );
  fs.writeFileSync(path.join(docDir, '另一个.md'), '# 另一个\n\n这里也有 alpha。\n', 'utf8');

  const logs = [];
  app.on('web-contents-created', (_e, wc) => {
    wc.on('console-message', (event) => {
      const level = event.level ?? '';
      if (level === 'error' || level === 3) logs.push(`[${level}] ${event.message}`);
    });
  });
  app.whenReady().then(async () => {
    const ai = await mockAI();
    const aiBase = `http://127.0.0.1:${ai.address().port}/v1`;
    const result = { ok: false };
    const done = (code) => {
      result.console = logs.slice(0, 40);
      fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(result, null, 2), 'utf8');
      app.exit(code);
    };
    setTimeout(() => {
      result.error = 'timeout';
      done(2);
    }, 170000);
    let win;
    for (let i = 0; i < 120; i++) {
      win = BrowserWindow.getAllWindows()[0];
      if (win && !win.webContents.isLoading() && (await win.webContents.executeJavaScript('!!window.__vpBooted').catch(() => false))) break;
      await wait(500);
    }
    try {
      win.setSize(1300, 860);
      Object.assign(result, await win.webContents.executeJavaScript(test(docPath, docDir, aiBase), true));
      // 白板：插入后由白板窗口保存，文档自动插入引用
      await win.webContents.executeJavaScript('run("whiteboard")', true);
      let board;
      for (let i = 0; i < 40 && !board; i++) {
        await wait(500);
        board = BrowserWindow.getAllWindows().find((w) => w.__board);
      }
      if (board) {
        for (let i = 0; i < 40; i++) {
          if (await board.webContents.executeJavaScript('!!window.__wbReady && !!window.__wbApi').catch(() => false)) break;
          await wait(500);
        }
        result.wbLoaded = await board.webContents.executeJavaScript('typeof ExcalidrawLib');
        await board.webContents.executeJavaScript(
          `(async () => { const els = ExcalidrawLib.convertToExcalidrawElements([{ type: 'rectangle', x: 40, y: 40, width: 220, height: 120, label: { text: 'VditorPad' } }]);
             window.__wbApi.updateScene({ elements: els }); await new Promise(r => setTimeout(r, 300)); await window.__wbSave(true); return true; })()`,
          true,
        );
        await wait(800);
        await snap(board, 'whiteboard.png');
        result.wbFile = board.__board.file;
        result.wbFileSize = fs.existsSync(board.__board.file) ? fs.statSync(board.__board.file).size : 0;
        result.wbEmbedded = result.wbFileSize ? fs.readFileSync(board.__board.file, 'utf8').includes('excalidraw') : false;
        board.destroy();
        await wait(800);
        result.wbInserted = await win.webContents.executeJavaScript('getMarkdown().includes(".excalidraw.svg")');
        result.wbYamlIntact = await win.webContents.executeJavaScript('/^---\\ntitle:/.test(getMarkdown())');
      }
      // 多语言：切换后检查菜单栏、侧边栏、命令名与 Vditor 语言
      const { Menu } = require('electron');
      result.i18n = {};
      for (const lang of ['en', 'ja', 'ko', 'fr', 'de', 'es', 'it', 'pt', 'ru', 'ms', 'th', 'zh-TW', 'zh-CN']) {
        await win.webContents.executeJavaScript(`vp.setSettings({ language: '${lang}' }); 1`);
        await wait(lang === 'zh-CN' || lang === 'en' || lang === 'th' ? 1800 : 700);
        const r = await win.webContents.executeJavaScript(`({ lang: S.settings._lang, outline: document.querySelector('.sb-tab[data-tab="outline"]').textContent, bold: L('bold'), h2: L('h2'), status: document.querySelector('#st-saved').textContent, vditor: vd.vditor.options.lang })`);
        r.menus = Menu.getApplicationMenu().items.map((i) => i.label).join(' | ');
        result.i18n[lang] = r;
        if (lang === 'en') await snap(win, 'lang-en.png');
        if (lang === 'th') await snap(win, 'lang-th.png');
      }
      await win.webContents.executeJavaScript(`(async () => { S.settings.theme='light'; S.userThemeDark=null; await activateTab(S.tabs.find(t=>t.path).id); toggleSidebar(true); setSidebarTab('outline'); vp.setSettings({ showMinimap: true }); return 1; })()`);
      await wait(1500);
      await snap(win, 'light.png');
      await win.webContents.executeJavaScript(`run('toggle-mindmap'); 1`);
      await wait(1500);
      await snap(win, 'mindmap.png');
      await win.webContents.executeJavaScript(`toggleMindmap(false); vp.setSettings({ userTheme: 'Night.css' }); 1`);
      await wait(1500);
      await snap(win, 'dark.png');
      await win.webContents.executeJavaScript(`openAI('chat'); 1`);
      await wait(600);
      await snap(win, 'ai.png');
      result.ok = true;
    } catch (err) {
      result.error = String(err && err.stack ? err.stack : err);
    }
    ai.close();
    done(result.ok ? 0 : 1);
  });
  return true;
}

function test(docPath, docDir, aiBase) {
  return `(async () => {
  const out = {};
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const md = () => getMarkdown();
  const placeCaret = (el, offset = 1) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n = walker.nextNode();
    while (n && !n.data.trim()) n = walker.nextNode();
    const r = document.createRange(); r.setStart(n, Math.min(offset, n.data.length)); r.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    document.dispatchEvent(new Event('selectionchange'));
  };
  const selectWord = (word) => {
    const root = editorRoot();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const i = n.data.indexOf(word);
      if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + word.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; }
    }
    return false;
  };
  S.settings.autoSave = false;
  out.menuIdsValid = VP_COMMANDS.MENUS.every(function check(m) { return m.items.every((it) => typeof it === 'string' ? (it === '-' || !!VP_COMMANDS.BY_ID[it]) : (!it.items || it.items.every((x) => x === '-' || typeof x !== 'string' || !!VP_COMMANDS.BY_ID[x]))); });
  const MAIN_CMDS = ['new-window','quit','close-window','fullscreen','devtools','toggle-setting','set-setting','open-theme-folder','vditor-docs','homepage','open-config','check-update','about'];
  out.unhandled = VP_COMMANDS.COMMANDS.filter((c) => !c.role && !HANDLERS[c.cmd || c.id] && !MAIN_CMDS.includes(c.cmd || c.id)).map((c) => c.id);
  out.commandCount = VP_COMMANDS.COMMANDS.length;

  // ── 多标签 ──
  await run('open-sample'); await wait(600);
  await openPath(${JSON.stringify(docPath)}); await wait(900);
  out.tabs = S.tabs.length;
  out.tabTitles = S.tabs.map(tabTitle);
  out.dirtyAfterOpen = cur().dirty;
  const docTab = cur();
  await run('new-tab'); await wait(400);
  vd.insertValue('临时内容'); onInput(true);
  out.newTabDirty = cur().dirty;
  await activateTab(docTab.id); await wait(500);
  out.backToDocKept = md().includes('第一段 alpha');
  out.otherTabStillDirty = S.tabs[S.tabs.length - 1].dirty;
  out.tabbarItems = document.querySelectorAll('#tabbar .tab').length;

  // ── 键盘分发：Ctrl+Shift+P 打开命令面板 ──
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', key: 'P', ctrlKey: true, shiftKey: true, bubbles: true }));
  await wait(200);
  out.paletteByKey = !document.querySelector('#palette').hidden;
  out.paletteItems = document.querySelectorAll('#palette-list li').length;
  closePalette();

  // ── 段落 / 格式（Typora 菜单） ──
  const p1 = [...editorRoot().children].find((el) => el.textContent.includes('第一段'));
  placeCaret(p1, 2); await wait(150);
  run('h3'); await wait(400);
  out.heading3 = /^### 第一段/m.test(md());
  placeCaret([...editorRoot().children].find((el) => el.textContent.includes('第一段')), 2); await wait(300);
  run('paragraph'); await wait(400);
  out.paragraphBack = /^第一段/m.test(md());
  selectWord('beta'); run('highlight'); await wait(400);
  out.highlight = md().includes('==beta==');
  selectWord('格式测试'); run('underline'); await wait(400);
  out.underline = md().includes('<u>格式测试</u>');
  run('yaml'); await wait(400);
  out.yaml = md().startsWith('---\\ntitle:');

  // ── 表格操作 ──
  const td = editorRoot().querySelector('td');
  placeCaret(td, 0); await wait(200);
  const rowsBefore = editorRoot().querySelectorAll('tr').length;
  run('row-below'); await wait(400);
  out.tableRowAdded = editorRoot().querySelectorAll('tr').length === rowsBefore + 1;

  // ── 图片缩放 ──
  const img = [...editorRoot().querySelectorAll('img')].find((i) => (i.getAttribute('src') || '').includes('p.png'));
  out.imgSrcLocal = img ? img.getAttribute('src').startsWith('app://local/@fs') : false;
  S.ctxImage = img; await run('img-zoom-50'); await wait(600);
  out.imgZoom = md().includes('style="zoom:50%;"');
  const img2 = [...editorRoot().querySelectorAll('img')].find((i) => (i.getAttribute('src') || '').includes('p.png'));
  out.imgZoomRendered = !!img2 && (img2.getAttribute('src') || '').startsWith('app://local/@fs') && img2.complete && img2.naturalWidth > 0;
  out.imgZoomStyle = img2 ? (img2.getAttribute('style') || '') : '';

  // ── 保存 + 版本历史 ──
  await saveTab(cur(), { quiet: true });
  out.savedClean = !cur().dirty;
  out.history = (await vp.historyList(cur().path)).length;

  // ── 大纲 / 折叠 / Minimap / 脑图 ──
  toggleSidebar(true); setSidebarTab('outline'); await wait(500);
  out.outlineItems = document.querySelectorAll('#outline .ol-item').length;
  foldCmd('all'); await wait(200);
  out.foldRules = document.querySelector('#vp-fold-style').textContent.length > 0;
  foldCmd('none');
  out.mdUnchangedByFold = md() === cur().savedValue;
  S.settings.showMinimap = true; applyLayout(); drawMinimap();
  out.minimap = document.querySelector('#minimap').width > 0;
  toggleMindmap(true); await wait(1500);
  out.mindmapNodes = document.querySelectorAll('#mindmap-svg g.markmap-node').length;
  toggleMindmap(false);
  toggleReader(true); await wait(1500);
  out.readerImg = !!document.querySelector('#reader img');
  toggleReader(false);

  // ── 文件夹搜索 ──
  S.folder = ${JSON.stringify(docDir)};
  const sr = await vp.searchFolder(S.folder, 'alpha', {});
  out.searchFiles = sr.results.length; out.searchTotal = sr.total;

  // ── 导出 ──
  for (const k of ['html', 'pdf', 'docx', 'png', 'mdz', 'textbundle']) {
    const r = await exportAs(k);
    out['export_' + k] = r && r.size ? r.size : 0;
    if (r && r.assets !== undefined) out['export_' + k + '_assets'] = r.assets;
  }

  // ── 中文排版 ──
  out.opencc = await vp.opencc('简体中文转换测试', 's2t');
  out.punct = punctFull('你好,世界!');
  out.autoSpace = autoSpace('使用Vditor编辑');

  // ── 主题 ──
  out.themes = await vp.themeList();
  await vp.setSettings({ userTheme: 'Night.css' }); await wait(800);
  out.userThemeDark = S.userThemeDark === true && document.documentElement.dataset.theme === 'dark';
  await vp.setSettings({ userTheme: '' }); await wait(500);

  // ── AI（模拟流式接口） ──
  await vp.setSettings({ ai: { provider: 'custom', baseURL: ${JSON.stringify(aiBase)}, model: 'mock-model', temperature: 0.5 } });
  await wait(300);
  out.aiModels = await vp.aiModels({ baseURL: ${JSON.stringify(aiBase)} });
  out.aiReply = await new Promise((resolve) => {
    const id = 't' + Date.now(); let text = '';
    vp.onAiChunk((c) => c.id === id && (text += c.text));
    vp.onAiDone((d) => d.id === id && resolve(text));
    vp.onAiError((d) => d.id === id && resolve('ERR ' + d.error));
    vp.aiChat({ id, messages: [{ role: 'user', content: 'hi' }] });
  });
  selectWord('alpha');
  openAI('selection'); await wait(100);
  aiRun('润色：alpha'); await wait(800);
  out.aiPanelOutput = AI.output;
  out.aiReplaceEnabled = !document.querySelector('#ai-replace').disabled;
  closeAI();

  // ── 关闭标签 ──
  const n = S.tabs.length;
  await closeTab(S.tabs[0].id);
  out.closeTab = S.tabs.length === n - 1;
  out.statusMode = document.querySelector('#st-mode').textContent;
  return out;
})()`;
}

module.exports = { setup };
