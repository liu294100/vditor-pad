/* 统一命令表：主进程（菜单栏 / 右键菜单 / 托盘）与渲染进程（快捷键 / 命令面板）共用。
 * 每条命令只在这里定义一次：
 *   id       命令 ID，渲染进程 HANDLERS[id](arg) 执行
 *   label    显示名称
 *   key      快捷键，Mod = Ctrl（macOS 为 ⌘），按 KeyboardEvent.code 匹配
 *   arg      传给处理函数的参数
 *   native   true：快捷键交给 Vditor 自己处理（只在菜单上显示）
 *   check    'setting:<key>' 或 'state:<key>'：菜单上显示勾选状态
 *   radio    { setting|state: key, value }：单选组
 *   role     Electron 内置角色（剪切 / 复制 / 粘贴等）
 *   palette  false：不出现在命令面板
 *   global   true：输入框聚焦时也生效
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.VP_COMMANDS = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const C = [];
  const add = (id, label, key, extra = {}) => C.push({ id, label, key, ...extra });

  // ── 文件 ──
  add('new-tab', '新建', 'Mod+N');
  add('new-window', '新建窗口', 'Mod+Shift+N', { global: true });
  add('open', '打开…', 'Mod+O', { global: true });
  add('open-folder', '打开文件夹…', 'Mod+Shift+O', { global: true });
  add('quick-open', '快速打开…', 'Mod+P', { global: true });
  add('reopen-closed', '重新打开关闭的标签', 'Mod+Shift+T', { global: true });
  add('save', '保存', 'Mod+S', { global: true });
  add('save-as', '另存为…', 'Mod+Shift+S', { global: true });
  add('save-all', '全部保存', 'Mod+Alt+S', { global: true });
  add('reload-file', '从磁盘重新加载');
  add('history', '版本历史…', 'Mod+Alt+H');
  add('reveal', '在文件夹中显示');
  add('copy-path', '复制文件路径');
  add('preferences', '偏好设置…', 'Mod+Comma', { global: true });
  add('close-tab', '关闭标签', 'Mod+W', { global: true });
  add('close-window', '关闭窗口', 'Mod+Shift+W', { global: true });
  add('quit', '退出', 'Mod+Q', { global: true });
  add('next-tab', '下一个标签', 'Mod+Tab', { global: true });
  add('prev-tab', '上一个标签', 'Mod+Shift+Tab', { global: true });
  for (let i = 1; i <= 8; i++) add(`goto-tab-${i}`, `切换到第 ${i} 个标签`, `Alt+Digit${i}`, { arg: i - 1, palette: false });
  // 编码 / 换行
  add('reopen-utf8', '以 UTF-8 重新打开', '', { cmd: 'reopen-encoding', arg: 'utf8' });
  add('reopen-gb18030', '以 GB18030 / GBK 重新打开', '', { cmd: 'reopen-encoding', arg: 'gb18030' });
  add('reopen-big5', '以 Big5 重新打开', '', { cmd: 'reopen-encoding', arg: 'big5' });
  add('reopen-sjis', '以 Shift-JIS 重新打开', '', { cmd: 'reopen-encoding', arg: 'shift_jis' });
  add('convert-utf8', '转换为 UTF-8 保存', '', { cmd: 'convert-encoding', arg: 'utf8' });
  add('convert-utf8bom', '转换为 UTF-8 BOM 保存', '', { cmd: 'convert-encoding', arg: 'utf8-bom' });
  add('convert-gb18030', '转换为 GB18030 保存', '', { cmd: 'convert-encoding', arg: 'gb18030' });
  add('eol-lf', '换行符：LF', '', { cmd: 'set-eol', arg: 'lf' });
  add('eol-crlf', '换行符：CRLF', '', { cmd: 'set-eol', arg: 'crlf' });
  // 导出
  add('export-pdf', '导出 PDF…');
  add('export-html', '导出 HTML…');
  add('export-docx', '导出 Word (.docx)…');
  add('export-png', '导出长图 PNG…');
  add('export-mdz', '导出 MDZip (.mdz)…');
  add('export-textbundle', '导出 TextBundle (.textpack)…');
  add('copy-html', '复制为 HTML（公众号 / 邮件）');

  // ── 编辑 ──
  add('undo', '撤销', 'Mod+Z', { native: true });
  add('redo', '重做', 'Mod+Y', { native: true });
  add('cut', '剪切', 'Mod+X', { role: 'cut' });
  add('copy', '复制', 'Mod+C', { role: 'copy' });
  add('paste', '粘贴', 'Mod+V', { role: 'paste' });
  add('paste-plain', '粘贴为纯文本', 'Mod+Shift+V', { role: 'pasteAndMatchStyle' });
  add('select-all', '全选', 'Mod+A', { role: 'selectAll' });
  add('copy-markdown', '复制为 Markdown');
  add('find', '查找', 'Mod+F', { global: true });
  add('find-next', '查找下一个', 'F3', { global: true });
  add('find-prev', '查找上一个', 'Shift+F3', { global: true });
  add('replace', '替换', 'Mod+H', { global: true });
  add('search-folder', '在文件夹中搜索', 'Mod+Shift+F', { global: true });
  add('palette', '命令面板…', 'Mod+Shift+P', { global: true });
  add('insert-date', '插入当前日期时间', 'Mod+Shift+D');
  add('cc-s2t', '简体 → 繁体', '', { cmd: 'opencc', arg: 's2t' });
  add('cc-s2tw', '简体 → 台湾正体（含用词）', '', { cmd: 'opencc', arg: 's2twp' });
  add('cc-s2hk', '简体 → 香港繁体', '', { cmd: 'opencc', arg: 's2hk' });
  add('cc-t2s', '繁体 → 简体', '', { cmd: 'opencc', arg: 't2s' });
  add('punct-full', '中文语境标点转为全角', '', { cmd: 'punct', arg: 'full' });
  add('punct-half', '标点转为半角', '', { cmd: 'punct', arg: 'half' });
  add('auto-space', '中英文之间自动加空格', '', { cmd: 'punct', arg: 'space' });

  // ── 段落 ──
  for (let i = 1; i <= 6; i++) add(`h${i}`, `${i} 级标题`, `Mod+Digit${i}`, { cmd: 'heading', arg: i });
  add('paragraph', '段落', 'Mod+Digit0', { cmd: 'heading', arg: 0 });
  add('heading-up', '提升标题级别', 'Mod+Equal', { native: true });
  add('heading-down', '降低标题级别', 'Mod+Minus', { native: true });
  add('table', '表格', 'Mod+T', { cmd: 'toolbar', arg: 'table' });
  add('code-block', '代码块', 'Mod+Shift+K', { cmd: 'toolbar', arg: 'code' });
  add('math-block', '公式块', 'Mod+Shift+M', { cmd: 'insert-block', arg: 'math' });
  add('quote', '引用', 'Mod+Shift+Q', { cmd: 'toolbar', arg: 'quote' });
  add('ordered-list', '有序列表', 'Mod+Shift+BracketLeft', { cmd: 'toolbar', arg: 'ordered-list' });
  add('unordered-list', '无序列表', 'Mod+Shift+BracketRight', { cmd: 'toolbar', arg: 'list' });
  add('task-list', '任务列表', 'Mod+Alt+X', { cmd: 'toolbar', arg: 'check' });
  add('indent', '增加缩进', '', { cmd: 'toolbar', arg: 'indent' });
  add('outdent', '减少缩进', '', { cmd: 'toolbar', arg: 'outdent' });
  add('insert-before', '在上方插入段落', 'Mod+Shift+B', { native: true, cmd: 'toolbar', arg: 'insert-before' });
  add('insert-after', '在下方插入段落', 'Mod+Shift+E', { native: true, cmd: 'toolbar', arg: 'insert-after' });
  add('hr', '水平分割线', 'Mod+Shift+H', { native: true, cmd: 'toolbar', arg: 'line' });
  add('toc', '内容目录 [toc]', '', { cmd: 'insert-block', arg: 'toc' });
  add('footnote', '脚注', '', { cmd: 'insert-block', arg: 'footnote' });
  add('yaml', 'YAML Front Matter', '', { cmd: 'insert-block', arg: 'yaml' });
  add('callout', '提示块（Callout）', '', { cmd: 'insert-block', arg: 'callout' });
  add('row-above', '上方插入行', 'Mod+Shift+F', { cmd: 'table-op', arg: 'row-above', native: true, palette: false });
  add('row-below', '下方插入行', 'Mod+Equal', { cmd: 'table-op', arg: 'row-below', native: true });
  add('col-left', '左侧插入列', 'Mod+Shift+G', { cmd: 'table-op', arg: 'col-left', native: true });
  add('col-right', '右侧插入列', 'Mod+Shift+Equal', { cmd: 'table-op', arg: 'col-right', native: true });
  add('del-row', '删除行', 'Mod+Minus', { cmd: 'table-op', arg: 'del-row', native: true });
  add('del-col', '删除列', 'Mod+Shift+Minus', { cmd: 'table-op', arg: 'del-col', native: true });
  add('align-left', '列左对齐', 'Mod+Shift+L', { cmd: 'table-op', arg: 'align-left', native: true, palette: false });
  add('align-center', '列居中', 'Mod+Shift+C', { cmd: 'table-op', arg: 'align-center', native: true, palette: false });
  add('align-right', '列右对齐', 'Mod+Shift+R', { cmd: 'table-op', arg: 'align-right', native: true, palette: false });

  // ── 格式 ──
  add('bold', '加粗', 'Mod+B', { native: true, cmd: 'toolbar', arg: 'bold' });
  add('italic', '斜体', 'Mod+I', { native: true, cmd: 'toolbar', arg: 'italic' });
  add('underline', '下划线', 'Mod+U', { cmd: 'wrap', arg: ['<u>', '</u>'] });
  add('strike', '删除线', 'Alt+Shift+Digit5', { cmd: 'toolbar', arg: 'strike' });
  add('highlight', '高亮', 'Mod+Alt+Equal', { cmd: 'wrap', arg: ['==', '=='] });
  add('inline-code', '行内代码', 'Mod+Shift+Backquote', { cmd: 'toolbar', arg: 'inline-code' });
  add('inline-math', '行内公式', '', { cmd: 'wrap', arg: ['$', '$'] });
  add('sup', '上标', '', { cmd: 'wrap', arg: ['^', '^'] });
  add('sub', '下标', '', { cmd: 'wrap', arg: ['~', '~'] });
  add('comment', '注释', '', { cmd: 'wrap', arg: ['<!-- ', ' -->'] });
  add('link', '超链接', 'Mod+K', { native: true, cmd: 'toolbar', arg: 'link' });
  add('image', '插入图片…', 'Mod+Shift+I', { cmd: 'insert-image' });
  add('clear-format', '清除样式', 'Mod+Backslash', { cmd: 'clear-format' });

  // ── 视图 ──
  add('mode-ir', '即时渲染（Typora 风格）', 'Mod+Alt+Digit8', { cmd: 'set-mode', arg: 'ir', radio: { state: 'mode', value: 'ir' } });
  add('mode-wysiwyg', '所见即所得', 'Mod+Alt+Digit7', { cmd: 'set-mode', arg: 'wysiwyg', radio: { state: 'mode', value: 'wysiwyg' } });
  add('mode-sv', '分屏预览', 'Mod+Alt+Digit9', { cmd: 'set-mode', arg: 'sv', radio: { state: 'mode', value: 'sv' } });
  add('toggle-source', '源代码模式', 'Mod+Slash', { check: 'state:source' });
  add('toggle-reader', '阅读模式', 'Mod+Alt+R', { check: 'state:reader' });
  add('toggle-mindmap', '脑图视图', 'Mod+Alt+M', { check: 'state:mindmap' });
  add('toggle-sidebar', '侧边栏', 'Mod+Shift+Backslash', { check: 'setting:showSidebar', global: true });
  add('sidebar-outline', '大纲', 'Mod+Shift+Digit1', { cmd: 'sidebar-tab', arg: 'outline', global: true });
  add('sidebar-files', '文件树', 'Mod+Shift+Digit2', { cmd: 'sidebar-tab', arg: 'files', global: true });
  add('sidebar-search', '搜索', 'Mod+Shift+Digit3', { cmd: 'sidebar-tab', arg: 'search', global: true });
  add('toggle-toolbar', '工具栏', '', { cmd: 'toggle-setting', arg: 'showToolbar', check: 'setting:showToolbar' });
  add('toggle-tabs', '标签栏', '', { cmd: 'toggle-setting', arg: 'showTabs', check: 'setting:showTabs' });
  add('toggle-statusbar', '状态栏', '', { cmd: 'toggle-setting', arg: 'showStatusbar', check: 'setting:showStatusbar' });
  add('toggle-minimap', '文档缩略图（Minimap）', '', { cmd: 'toggle-setting', arg: 'showMinimap', check: 'setting:showMinimap' });
  add('fold-section', '折叠 / 展开当前章节', 'Mod+Alt+BracketLeft', { cmd: 'fold', arg: 'toggle' });
  add('fold-all', '折叠全部章节', 'Mod+Alt+Shift+BracketLeft', { cmd: 'fold', arg: 'all' });
  add('unfold-all', '展开全部章节', 'Mod+Alt+Shift+BracketRight', { cmd: 'fold', arg: 'none' });
  add('focus-mode', '专注模式', 'F8', { cmd: 'toggle-setting', arg: 'focusMode', check: 'setting:focusMode', global: true });
  add('typewriter', '打字机模式', 'F9', { cmd: 'toggle-setting', arg: 'typewriter', check: 'setting:typewriter', global: true });
  add('zoom-in', '放大', 'Mod+Shift+Equal', { cmd: 'font-size', arg: 1, global: true });
  add('zoom-out', '缩小', 'Mod+Shift+Minus', { cmd: 'font-size', arg: -1, global: true });
  add('zoom-reset', '实际大小', 'Mod+Shift+Digit0', { cmd: 'font-size', arg: 0, global: true });
  add('fullscreen', '全屏', 'F11', { global: true });
  add('devtools', '开发者工具', 'F12', { global: true });

  // ── 主题 ──
  add('theme-system', '跟随系统', '', { cmd: 'set-setting', arg: ['theme', 'system'], radio: { setting: 'theme', value: 'system' } });
  add('theme-light', '浅色', '', { cmd: 'set-setting', arg: ['theme', 'light'], radio: { setting: 'theme', value: 'light' } });
  add('theme-dark', '深色', '', { cmd: 'set-setting', arg: ['theme', 'dark'], radio: { setting: 'theme', value: 'dark' } });
  for (const [v, t] of [['auto', '自动'], ['light', 'Light'], ['dark', 'Dark'], ['wechat', 'WeChat'], ['ant-design', 'Ant Design']]) {
    add(`ctheme-${v}`, `内容样式：${t}`, '', { cmd: 'set-setting', arg: ['contentTheme', v], radio: { setting: 'contentTheme', value: v } });
  }
  add('utheme-none', '不使用自定义主题', '', { cmd: 'set-setting', arg: ['userTheme', ''], radio: { setting: 'userTheme', value: '' } });
  add('open-theme-folder', '打开主题文件夹', '');
  add('reload-themes', '重新加载主题', '');

  // ── 工具（SoloMD / AI） ──
  add('ai-rewrite', 'AI 改写选中内容…', 'Mod+J', { cmd: 'ai', arg: 'selection' });
  add('ai-chat', 'AI 助手（问当前文档）…', 'Mod+Shift+J', { cmd: 'ai', arg: 'chat', global: true });
  add('ai-continue', 'AI 续写', '', { cmd: 'ai', arg: 'continue' });
  add('ai-settings', 'AI 设置…', '', { cmd: 'preferences', arg: 'ai' });
  add('whiteboard', '插入白板（Excalidraw）…', 'Mod+Alt+W');
  add('word-stats', '字数统计…');
  add('toggle-autosave', '自动保存', '', { cmd: 'toggle-setting', arg: 'autoSave', check: 'setting:autoSave' });
  add('toggle-tray', '关闭窗口时最小化到托盘', '', { cmd: 'toggle-setting', arg: 'closeToTray', check: 'setting:closeToTray' });
  add('toggle-login', '开机启动', '', { cmd: 'toggle-setting', arg: 'openAtLogin', check: 'setting:openAtLogin' });
  add('toggle-restore', '启动时恢复上次的标签', '', { cmd: 'toggle-setting', arg: 'restoreLast', check: 'setting:restoreLast' });
  add('toggle-spell', '拼写检查', '', { cmd: 'toggle-setting', arg: 'spellcheck', check: 'setting:spellcheck' });
  add('imgdir-assets', './assets', '', { cmd: 'set-setting', arg: ['imageDir', 'assets'], radio: { setting: 'imageDir', value: 'assets' } });
  add('imgdir-fname', './${文件名}.assets（Typora 默认）', '', { cmd: 'set-setting', arg: ['imageDir', '${filename}.assets'], radio: { setting: 'imageDir', value: '${filename}.assets' } });
  add('imgdir-images', './images', '', { cmd: 'set-setting', arg: ['imageDir', 'images'], radio: { setting: 'imageDir', value: 'images' } });
  add('upload-local', '只保存到本地', '', { cmd: 'set-setting', arg: ['imageUploader', 'local'], radio: { setting: 'imageUploader', value: 'local' } });
  add('upload-picgo', '本地保存后上传到 PicGo 图床', '', { cmd: 'set-setting', arg: ['imageUploader', 'picgo'], radio: { setting: 'imageUploader', value: 'picgo' } });

  // ── 帮助 ──
  add('open-sample', 'Markdown 语法示例');
  add('shortcuts', '快捷键一览');
  add('vditor-docs', 'Vditor 文档');
  add('homepage', '项目主页');
  add('open-config', '打开配置目录');
  add('check-update', '检查更新…');
  add('about', '关于 VditorPad');

  // ── 右键菜单专用 ──
  for (const z of [25, 33, 50, 67, 80, 100, 150]) add(`img-zoom-${z}`, `缩放 ${z}%`, '', { cmd: 'image-op', arg: `zoom:${z}`, palette: false });
  add('img-align-left', '左对齐', '', { cmd: 'image-op', arg: 'align:left', palette: false });
  add('img-align-center', '居中', '', { cmd: 'image-op', arg: 'align:center', palette: false });
  add('img-align-right', '右对齐', '', { cmd: 'image-op', arg: 'align:right', palette: false });
  add('img-reset', '恢复为 Markdown 图片语法', '', { cmd: 'image-op', arg: 'reset', palette: false });
  add('img-open', '用默认程序打开图片', '', { cmd: 'image-op', arg: 'open', palette: false });
  add('img-reveal', '在文件夹中显示图片', '', { cmd: 'image-op', arg: 'reveal', palette: false });
  add('img-copy-path', '复制图片路径', '', { cmd: 'image-op', arg: 'copy-path', palette: false });
  add('img-whiteboard', '编辑白板', '', { cmd: 'image-op', arg: 'whiteboard', palette: false });
  add('img-upload', '上传到图床（PicGo）', '', { cmd: 'image-op', arg: 'upload', palette: false });

  const BY_ID = Object.fromEntries(C.map((c) => [c.id, c]));

  // 菜单栏结构：字符串 = 命令 ID；'-' = 分隔线；{ label, items } = 子菜单；{ dynamic } = 运行时生成
  const MENUS = [
    {
      key: 'menu.file',
      label: '文件(&F)',
      items: ['new-tab', 'new-window', '-', 'open', 'open-folder', 'quick-open', { label: '最近打开', key: 'sub.recent', dynamic: 'recent' }, 'reopen-closed', '-',
        'save', 'save-as', 'save-all', 'reload-file', 'history', '-',
        { label: '编码与换行', key: 'sub.encoding', items: ['reopen-utf8', 'reopen-gb18030', 'reopen-big5', 'reopen-sjis', '-', 'convert-utf8', 'convert-utf8bom', 'convert-gb18030', '-', 'eol-lf', 'eol-crlf'] },
        { label: '导出', key: 'sub.export', items: ['export-pdf', 'export-html', 'export-docx', 'export-png', '-', 'export-mdz', 'export-textbundle', '-', 'copy-html'] },
        'reveal', 'copy-path', '-', 'preferences', '-', 'close-tab', 'close-window', 'quit'],
    },
    {
      key: 'menu.edit',
      label: '编辑(&E)',
      items: ['undo', 'redo', '-', 'cut', 'copy', 'paste', 'paste-plain', 'copy-markdown', 'copy-html', 'select-all', '-',
        'find', 'find-next', 'find-prev', 'replace', 'search-folder', '-',
        { label: '中文排版', key: 'sub.cjk', items: ['cc-s2t', 'cc-s2tw', 'cc-s2hk', 'cc-t2s', '-', 'punct-full', 'punct-half', 'auto-space'] },
        'insert-date', '-', 'palette'],
    },
    {
      key: 'menu.paragraph',
      label: '段落(&P)',
      items: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', '-', 'paragraph', '-', 'heading-up', 'heading-down', '-',
        'table', 'code-block', 'math-block', '-', 'quote', 'callout', '-', 'ordered-list', 'unordered-list', 'task-list', 'indent', 'outdent', '-',
        { label: '表格操作', key: 'sub.tableops', items: ['row-above', 'row-below', 'col-left', 'col-right', '-', 'del-row', 'del-col', '-', 'align-left', 'align-center', 'align-right'] },
        '-', 'insert-before', 'insert-after', '-', 'hr', 'toc', 'footnote', 'yaml'],
    },
    {
      key: 'menu.format',
      label: '格式(&O)',
      items: ['bold', 'italic', 'underline', 'strike', 'highlight', '-', 'inline-code', 'inline-math', 'sup', 'sub', 'comment', '-', 'link', 'image', 'whiteboard', '-', 'clear-format'],
    },
    {
      key: 'menu.view',
      label: '视图(&V)',
      items: ['mode-ir', 'mode-wysiwyg', 'mode-sv', '-', 'toggle-source', 'toggle-reader', 'toggle-mindmap', '-',
        'toggle-sidebar', 'sidebar-outline', 'sidebar-files', 'sidebar-search', '-', 'toggle-tabs', 'toggle-toolbar', 'toggle-statusbar', 'toggle-minimap', '-',
        'fold-section', 'fold-all', 'unfold-all', '-', 'focus-mode', 'typewriter', '-', 'zoom-in', 'zoom-out', 'zoom-reset', '-', 'fullscreen', 'devtools'],
    },
    {
      key: 'menu.theme',
      label: '主题(&T)',
      items: ['theme-system', 'theme-light', 'theme-dark', '-', 'ctheme-auto', 'ctheme-light', 'ctheme-dark', 'ctheme-wechat', 'ctheme-ant-design', '-',
        'utheme-none', { dynamic: 'themes' }, '-', 'open-theme-folder', 'reload-themes'],
    },
    {
      key: 'menu.tools',
      label: '工具(&L)',
      items: ['ai-rewrite', 'ai-continue', 'ai-chat', 'ai-settings', '-', 'whiteboard', 'history', 'word-stats', '-',
        { label: '图片', key: 'sub.images', items: ['imgdir-assets', 'imgdir-fname', 'imgdir-images', '-', 'upload-local', 'upload-picgo'] },
        'toggle-autosave', 'toggle-tray', 'toggle-login', 'toggle-restore', 'toggle-spell'],
    },
    {
      key: 'menu.help',
      label: '帮助(&H)',
      items: ['open-sample', 'shortcuts', '-', { label: '界面语言 (Language)', key: 'sub.language', dynamic: 'languages' }, '-', 'vditor-docs', 'homepage', 'open-config', '-', 'check-update', 'about'],
    },
  ];

  /** 'Mod+Shift+P' → Electron accelerator 'CmdOrCtrl+Shift+P' */
  function toAccelerator(key) {
    if (!key) return undefined;
    const map = { Equal: '=', Minus: '-', Slash: '/', Backslash: '\\', BracketLeft: '[', BracketRight: ']', Backquote: '`', Comma: ',', Semicolon: ';' };
    return key
      .split('+')
      .map((p) => (p === 'Mod' ? 'CmdOrCtrl' : p.startsWith('Digit') ? p.slice(5) : map[p] || p))
      .join('+');
  }

  /** 显示用：'Mod+Shift+P' → 'Ctrl+Shift+P' */
  function displayKey(key, mac) {
    if (!key) return '';
    const map = { Equal: '=', Minus: '-', Slash: '/', Backslash: '\\', BracketLeft: '[', BracketRight: ']', Backquote: '`', Comma: ',', Semicolon: ';' };
    return key
      .split('+')
      .map((p) => (p === 'Mod' ? (mac ? '⌘' : 'Ctrl') : p === 'Alt' && mac ? '⌥' : p === 'Shift' && mac ? '⇧' : p.startsWith('Digit') ? p.slice(5) : map[p] || p))
      .join(mac ? '' : '+');
  }

  /** 解析为 { mod, shift, alt, code } 用于匹配 KeyboardEvent */
  function parseKey(key) {
    const parts = key.split('+');
    const code = parts.pop();
    const fixed = /^[A-Z]$/.test(code) ? `Key${code}` : code;
    return { mod: parts.includes('Mod'), shift: parts.includes('Shift'), alt: parts.includes('Alt'), code: fixed };
  }

  return { COMMANDS: C, BY_ID, MENUS, toAccelerator, displayKey, parseKey };
});
