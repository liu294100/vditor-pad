/* global React, ReactDOM, ExcalidrawLib, vp */
'use strict';

// 白板窗口：Excalidraw 场景直接嵌入导出的 SVG（exportEmbedScene），一个 .excalidraw.svg 文件
// 既能在 Markdown 中当图片显示，又能再次打开编辑。
(async () => {
  const status = document.getElementById('status');
  const setStatus = (t) => (status.textContent = t);
  if (!window.ExcalidrawLib) {
    document.getElementById('root').innerHTML = '<div id="err">Excalidraw 加载失败，请检查安装包是否完整。</div>';
    return;
  }
  const { Excalidraw, exportToSvg, loadFromBlob, MainMenu } = ExcalidrawLib;
  const info = await vp.wbLoad();
  const qs = new URLSearchParams(location.search);
  document.title = `${info.name}`;
  let initialData = { appState: { viewBackgroundColor: '#ffffff' } };
  if (info.content) {
    try {
      const scene = await loadFromBlob(new Blob([info.content], { type: 'image/svg+xml' }), null, null);
      initialData = { elements: scene.elements, appState: { ...scene.appState, collaborators: new Map() }, files: scene.files, scrollToContent: true };
    } catch (err) {
      setStatus(`无法读取白板内容：${err.message}`);
    }
  }

  let api = null;
  let timer = null;
  let lastSaved = '';
  let saving = false;

  async function save(manual) {
    if (!api || saving) return;
    const elements = api.getSceneElements();
    if (!elements.length && !info.content && !manual) return; // 空白板不落盘
    saving = true;
    try {
      const appState = api.getAppState();
      const svg = await exportToSvg({
        elements,
        appState: { ...appState, exportEmbedScene: true, exportBackground: true, exportWithDarkMode: false },
        files: api.getFiles(),
        exportPadding: 16,
      });
      const text = new XMLSerializer().serializeToString(svg);
      if (text === lastSaved) return setStatus('已保存');
      await vp.wbSave(text);
      lastSaved = text;
      info.content = text;
      window.__wbSaved = (window.__wbSaved || 0) + 1;
      setStatus(`已保存 ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}`);
    } catch (err) {
      setStatus(`保存失败：${err.message}`);
    } finally {
      saving = false;
    }
  }

  const onChange = () => {
    setStatus('有未保存的修改…');
    clearTimeout(timer);
    timer = setTimeout(() => save(false), 1200);
  };

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save(true);
    }
  });
  window.addEventListener('beforeunload', () => {
    clearTimeout(timer);
    save(false);
  });

  const App = () =>
    React.createElement(
      Excalidraw,
      {
        initialData,
        langCode: qs.get('lang') || 'en',
        excalidrawAPI: (a) => {
          api = a;
          window.__wbApi = a;
        },
        onChange,
        UIOptions: { canvasActions: { loadScene: false, saveToActiveFile: false, export: { saveFileToDisk: true } } },
      },
      React.createElement(
        MainMenu,
        null,
        React.createElement(MainMenu.Item, { onSelect: () => save(true) }, qs.get('save') || 'Save (Ctrl+S)'),
        React.createElement(MainMenu.DefaultItems.SaveAsImage, null),
        React.createElement(MainMenu.DefaultItems.ClearCanvas, null),
        React.createElement(MainMenu.DefaultItems.ChangeCanvasBackground, null),
        React.createElement(MainMenu.DefaultItems.ToggleTheme, null),
        React.createElement(MainMenu.DefaultItems.Help, null),
      ),
    );
  ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(App));
  setStatus(info.content ? '已加载' : '新白板：画完会自动保存并插入文档');
  window.__wbSave = save;
  window.__wbReady = true;
})();
