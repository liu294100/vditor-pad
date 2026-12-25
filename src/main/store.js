'use strict';

// 简单的 JSON 配置存储：%APPDATA%/VditorPad/settings.json（macOS: ~/Library/Application Support/VditorPad）
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULTS = Object.freeze({
  // 编辑
  mode: 'ir', // wysiwyg | ir | sv（ir = Typora 风格即时渲染）
  autoSave: true,
  autoSaveDelay: 1500,
  typewriter: false,
  focusMode: false,
  imageDir: 'assets', // assets | ${filename}.assets | 自定义相对目录
  imageUploader: 'local', // local | picgo
  picgoServer: 'http://127.0.0.1:36677',
  spellcheck: false,
  // 外观
  language: 'auto', // auto | zh-CN | zh-TW | en | ja | ko | fr | de | es | it | pt | ru | ms | th
  theme: 'system', // system | light | dark
  contentTheme: 'auto', // auto | light | dark | wechat | ant-design
  codeTheme: 'auto', // auto 或 highlight.js 样式名，例如 github / github-dark
  userTheme: '', // 自定义 CSS 主题文件名（配置目录 themes/ 下）
  fontSize: 16,
  editorMaxWidth: 860,
  showToolbar: true,
  showTabs: true,
  showSidebar: false,
  sidebarTab: 'outline', // outline | files | search
  showStatusbar: true,
  showMinimap: false,
  // 窗口 / 托盘
  closeToTray: true,
  openAtLogin: false,
  bounds: null,
  // 数据
  recent: [],
  lastFolder: null,
  restoreLast: true,
  lastSession: [], // [[窗口 1 的标签路径…], [窗口 2 …]]
  // AI（OpenAI 兼容接口）
  ai: {
    provider: 'ollama',
    baseURL: 'http://127.0.0.1:11434/v1',
    model: '',
    temperature: 0.7,
    keyEnc: '',
  },
});

class Store {
  constructor() {
    this.file = path.join(app.getPath('userData'), 'settings.json');
    this.data = { ...DEFAULTS };
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') this.data = { ...DEFAULTS, ...parsed };
    } catch (_) {
      /* 首次启动或文件损坏：使用默认值 */
    }
    this._timer = null;
  }

  get(key) {
    return key ? this.data[key] : { ...this.data };
  }

  set(patch) {
    Object.assign(this.data, patch);
    this.flushLater();
    return this.get();
  }

  flushLater() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.flush(), 300);
  }

  flush() {
    clearTimeout(this._timer);
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.error('[store] 保存配置失败', err);
    }
  }

  addRecent(filePath) {
    if (!filePath) return;
    const norm = path.resolve(filePath);
    const list = (this.data.recent || []).filter((p) => p.toLowerCase() !== norm.toLowerCase());
    list.unshift(norm);
    this.set({ recent: list.slice(0, 15) });
  }

  clearRecent() {
    this.set({ recent: [] });
  }
}

module.exports = { Store, DEFAULTS };
