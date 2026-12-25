'use strict';

// 界面多语言：zh-CN 为基准（命令名来自 commands.js），zh-TW 由 OpenCC 自动转换，其余语言见 locales/*.js。
// 缺失的词条依次回退到英文、简体中文。
const { BY_ID, COMMANDS } = require('../renderer/commands');

const LANGS = [
  ['zh-CN', '简体中文'],
  ['zh-TW', '繁體中文'],
  ['en', 'English'],
  ['ja', '日本語'],
  ['ko', '한국어'],
  ['fr', 'Français'],
  ['de', 'Deutsch'],
  ['es', 'Español'],
  ['it', 'Italiano'],
  ['pt', 'Português'],
  ['ru', 'Русский'],
  ['ms', 'Bahasa Melayu'],
  ['th', 'ไทย'],
];

const ZH_UI = {
  'menu.file': '文件', 'menu.edit': '编辑', 'menu.paragraph': '段落', 'menu.format': '格式', 'menu.view': '视图',
  'menu.theme': '主题', 'menu.tools': '工具', 'menu.help': '帮助', 'menu.window': '窗口',
  'sub.recent': '最近打开', 'sub.encoding': '编码与换行', 'sub.export': '导出', 'sub.cjk': '中文排版', 'sub.tableops': '表格操作',
  'sub.images': '图片', 'sub.imgzoom': '图片缩放', 'sub.imgalign': '图片对齐', 'sub.format': '格式', 'sub.paragraph': '段落',
  'sub.insert': '插入', 'sub.table': '表格', 'sub.language': '界面语言 (Language)',
  'tpl.heading': '{n} 级标题', 'tpl.gotoTab': '切换到第 {n} 个标签', 'tpl.zoom': '缩放 {n}%', 'tpl.ctheme': '内容样式：{n}', 'tpl.utheme': '自定义主题：{n}',
  'ui.auto': '自动', 'ui.followSystem': '跟随系统', 'ui.clearRecent': '清空最近记录',
  'ui.outline': '大纲', 'ui.files': '文件', 'ui.search': '搜索', 'ui.foldAll': '折叠全部章节', 'ui.unfoldAll': '展开全部章节',
  'ui.noHeadings': '文档中没有标题', 'ui.noFolder': '未打开文件夹', 'ui.newFileHere': '在此文件夹新建文档', 'ui.refresh': '刷新',
  'ui.openFolder': '打开文件夹', 'ui.noFolderYet': '还没有打开文件夹', 'ui.searchPh': '在文件夹中搜索（回车）', 'ui.caseSensitive': '区分大小写',
  'ui.regex': '正则表达式', 'ui.findPh': '查找', 'ui.replacePh': '替换为', 'ui.replace': '替换', 'ui.replaceAll': '全部替换',
  'ui.prev': '上一个', 'ui.next': '下一个', 'ui.close': '关闭', 'ui.fit': '适应窗口', 'ui.exportSvg': '导出 SVG', 'ui.backToEdit': '返回编辑',
  'ui.mmHint': '点击节点文字跳转到对应章节 · 点击圆点折叠 / 展开 · 滚轮缩放', 'ui.loading': '正在加载编辑器…', 'ui.untitled': '未命名',
  'ui.newDoc': '新文档', 'ui.unsaved': '● 未保存', 'ui.saved': '已保存', 'ui.savedAuto': '已保存 · 自动', 'ui.words': '{n} 字',
  'ui.newTab': '新建标签', 'ui.closeOthers': '关闭其他标签', 'ui.closeRight': '关闭右侧标签', 'ui.openInWindow': '在新窗口中打开',
  'ui.editorPh': '开始写作…   Ctrl+/ 源码模式 · Ctrl+Shift+P 命令面板 · Ctrl+J AI 改写 · 右键查看更多',
  'ui.palettePh': '输入命令…', 'ui.filesPh': '搜索文件…（输入 > 切换到命令）', 'ui.noMatch': '没有匹配项',
  'ui.aiSend': '发送', 'ui.aiStop': '停止', 'ui.aiReplace': '替换选中内容', 'ui.aiInsert': '插入到下方', 'ui.aiCopy': '复制', 'ui.aiRetry': '重试',
  'ui.aiInputPh': '输入指令，例如：改成更正式的语气（Enter 发送，Shift+Enter 换行）', 'ui.savedToast': '已保存 {n}',
  'ui.reader': '阅读模式', 'ui.mindmap': '脑图视图', 'ui.notSaved': '尚未保存', 'ui.sidebar': '侧边栏',
  'ui.mode.ir': '即时渲染', 'ui.mode.wysiwyg': '所见即所得', 'ui.mode.sv': '分屏预览',
  'ui.language': '界面语言', 'ui.languageHint': '菜单、侧边栏、状态栏与 Vditor 工具栏随之切换',
  'tray.show': '显示主窗口', 'tray.newDoc': '新建文档', 'tray.openFile': '打开文件…', 'tray.empty': '（空）', 'tray.exit': '退出', 'tray.ai': 'AI 助手',
  'dlg.saveChanges': '是否保存对“{n}”的修改？', 'dlg.lost': '如果不保存，修改将会丢失。', 'dlg.save': '保存', 'dlg.dontSave': '不保存', 'dlg.cancel': '取消',
  'wb.title': '白板', 'wb.saveToDoc': '保存到文档 (Ctrl+S)',
};

const TEMPLATED = /^(h[1-6]|goto-tab-\d|img-zoom-\d+|ctheme-.+|imgdir-.+)$/;

function zhBase() {
  const d = { ...ZH_UI };
  for (const c of COMMANDS) if (!TEMPLATED.test(c.id)) d[c.id] = c.label;
  return d;
}

function load(lang) {
  try {
    return require(`./locales/${lang}.js`);
  } catch (_) {
    return {};
  }
}

const cache = {};
function dict(lang) {
  if (cache[lang]) return cache[lang];
  const zh = zhBase();
  let d;
  if (lang === 'zh-CN') d = zh;
  else if (lang === 'zh-TW') {
    try {
      const OpenCC = require('opencc-js');
      const conv = OpenCC.Converter({ from: 'cn', to: 'twp' });
      d = Object.fromEntries(Object.entries(zh).map(([k, v]) => [k, conv(v)]));
    } catch (_) {
      d = zh;
    }
  } else d = { ...zh, ...load('en'), ...load(lang) };
  d['@lang'] = lang;
  cache[lang] = d;
  return d;
}

function resolveLang(setting, locale) {
  if (setting && setting !== 'auto' && LANGS.some(([c]) => c === setting)) return setting;
  const l = String(locale || 'zh-CN').toLowerCase();
  if (l.startsWith('zh')) return /tw|hk|mo|hant/.test(l) ? 'zh-TW' : 'zh-CN';
  const hit = LANGS.find(([c]) => l.startsWith(c.toLowerCase()));
  return hit ? hit[0] : 'en';
}

function fmt(s, vars) {
  return vars ? String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m)) : s;
}

function t(d, key, vars) {
  return fmt(d[key] !== undefined ? d[key] : ZH_UI[key] !== undefined ? ZH_UI[key] : key, vars);
}

/** 命令显示名（含模板类命令） */
function cmdLabel(d, id) {
  let m;
  if ((m = /^h([1-6])$/.exec(id))) return t(d, 'tpl.heading', { n: m[1] });
  if ((m = /^goto-tab-(\d)$/.exec(id))) return t(d, 'tpl.gotoTab', { n: m[1] });
  if ((m = /^img-zoom-(\d+)$/.exec(id))) return t(d, 'tpl.zoom', { n: m[1] });
  if ((m = /^ctheme-(.+)$/.exec(id))) {
    const names = { auto: t(d, 'ui.auto'), light: 'Light', dark: 'Dark', wechat: 'WeChat', 'ant-design': 'Ant Design' };
    return t(d, 'tpl.ctheme', { n: names[m[1]] || m[1] });
  }
  if (/^imgdir-/.test(id)) return BY_ID[id].label.replace('${文件名}', '${filename}').replace('（Typora 默认）', d['@lang'].startsWith('zh') ? '（Typora 默认）' : ' (Typora)');
  return d[id] !== undefined ? d[id] : BY_ID[id] ? BY_ID[id].label : id;
}

const VDITOR_LANG = { 'zh-CN': 'zh_CN', 'zh-TW': 'zh_TW', en: 'en_US', ja: 'ja_JP', ko: 'ko_KR', fr: 'fr_FR', de: 'de_DE', es: 'es_ES', pt: 'pt_BR', ru: 'ru_RU' };
const EXCALIDRAW_LANG = { 'zh-CN': 'zh-CN', 'zh-TW': 'zh-TW', en: 'en', ja: 'ja-JP', ko: 'ko-KR', fr: 'fr-FR', de: 'de-DE', es: 'es-ES', it: 'it-IT', pt: 'pt-PT', ru: 'ru-RU', ms: 'id-ID', th: 'th-TH' };

module.exports = { LANGS, ZH_UI, TEMPLATED, dict, resolveLang, t, cmdLabel, VDITOR_LANG, EXCALIDRAW_LANG, load };
