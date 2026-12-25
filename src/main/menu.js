'use strict';

// 菜单栏 / 右键菜单：全部由统一命令表（src/renderer/commands.js）生成，文字经 i18n 翻译。
// 快捷键只用于显示（registerAccelerator:false），实际按键由渲染进程统一分发，避免与 Vditor 冲突。
const { Menu } = require('electron');
const path = require('path');
const { BY_ID, MENUS, toAccelerator } = require('../renderer/commands');
const i18n = require('./i18n');

const isMac = process.platform === 'darwin';

/** 顶层菜单加 Windows 助记符：英文等以首字母为 &，中日韩等追加 (&F) */
function withMnemonic(text, zhLabel) {
  const m = /\(&(\w)\)/.exec(zhLabel || '');
  if (!m || isMac) return text;
  const letter = m[1];
  if (text[0] && text[0].toUpperCase() === letter.toUpperCase()) return `&${text}`;
  return `${text}(&${letter})`;
}

function itemFor(id, ctx, extra = {}) {
  const c = BY_ID[id];
  if (!c) return { label: `? ${id}`, enabled: false };
  const s = ctx.settings();
  const ui = ctx.uiState() || {};
  const item = { label: i18n.cmdLabel(ctx.dict(), id), accelerator: toAccelerator(c.key), registerAccelerator: false, ...extra };
  if (c.role) {
    item.role = c.role;
    return item;
  }
  if (c.check) {
    const [scope, key] = c.check.split(':');
    item.type = 'checkbox';
    item.checked = !!(scope === 'setting' ? s[key] : ui[key]);
  } else if (c.radio) {
    item.type = 'radio';
    item.checked = c.radio.setting ? s[c.radio.setting] === c.radio.value : ui[c.radio.state] === c.radio.value;
  }
  item.click = (_mi, win) => ctx.run(win, id);
  return item;
}

function buildItems(list, ctx) {
  const d = ctx.dict();
  const out = [];
  for (const entry of list) {
    if (entry === '-') out.push({ type: 'separator' });
    else if (typeof entry === 'string') out.push(itemFor(entry, ctx));
    else if (entry.dynamic === 'recent') out.push({ label: i18n.t(d, entry.key), submenu: recentItems(ctx) });
    else if (entry.dynamic === 'themes') out.push(...themeItems(ctx));
    else if (entry.dynamic === 'languages') out.push({ label: i18n.t(d, entry.key), submenu: languageItems(ctx) });
    else if (entry.items) out.push({ label: entry.key ? i18n.t(d, entry.key) : entry.label, submenu: buildItems(entry.items, ctx) });
  }
  return out;
}

function recentItems(ctx) {
  const list = ctx.recent().slice(0, 15);
  const items = list.map((p) => ({ label: p.length > 80 ? `…${p.slice(-78)}` : p, click: () => ctx.openRecent(p) }));
  if (items.length) items.push({ type: 'separator' });
  items.push({ label: i18n.t(ctx.dict(), 'ui.clearRecent'), enabled: list.length > 0, click: () => ctx.clearRecent() });
  return items;
}

function themeItems(ctx) {
  const s = ctx.settings();
  return ctx.themes().map((name) => ({
    label: i18n.t(ctx.dict(), 'tpl.utheme', { n: path.basename(name, '.css') }),
    type: 'radio',
    checked: s.userTheme === name,
    click: (_mi, win) => ctx.runWith(win, 'set-setting', ['userTheme', name]),
  }));
}

function languageItems(ctx) {
  const s = ctx.settings();
  const cur = s.language || 'auto';
  return [
    { label: `${i18n.t(ctx.dict(), 'ui.followSystem')} (Auto)`, type: 'radio', checked: cur === 'auto', click: (_mi, win) => ctx.runWith(win, 'set-setting', ['language', 'auto']) },
    { type: 'separator' },
    ...i18n.LANGS.map(([code, name]) => ({ label: name, type: 'radio', checked: cur === code, click: (_mi, win) => ctx.runWith(win, 'set-setting', ['language', code]) })),
  ];
}

function buildMenu(ctx) {
  const d = ctx.dict();
  const template = MENUS.map((m) => ({ label: withMnemonic(i18n.t(d, m.key), m.label), submenu: buildItems(m.items, ctx) }));
  if (isMac) {
    template.unshift({
      label: 'VditorPad',
      submenu: [
        itemFor('about', ctx),
        itemFor('check-update', ctx),
        { type: 'separator' },
        itemFor('preferences', ctx),
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { label: i18n.cmdLabel(d, 'quit'), accelerator: 'Cmd+Q', click: (_mi, win) => ctx.run(win, 'quit') },
      ],
    });
    template.splice(template.length - 1, 0, { role: 'windowMenu', label: i18n.t(d, 'menu.window') });
  }
  return Menu.buildFromTemplate(template);
}

/** 右键菜单：items 为命令 ID / '-' / { label, key, items } */
function buildPopup(items, ctx) {
  return Menu.buildFromTemplate(buildItems(items, ctx));
}

module.exports = { buildMenu, buildPopup };
