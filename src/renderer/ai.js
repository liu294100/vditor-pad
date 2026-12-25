/* global vp, S, vd, vdReady, $, run, HANDLERS, toast, cur, getMarkdown, escapeHTML, onInput, selectedText, editorRoot, inEditor, selectionNode,
   showPreferences, tabTitle, Vditor, CDN */
'use strict';

// ════════════════════════════════════════════════════════════════
//  AI：选中改写 / 续写 / 问当前文档。OpenAI 兼容接口，支持本地 Ollama / LM Studio 与云端 BYOK。
//  API Key 由主进程用系统钥匙串（safeStorage）加密保存，渲染进程拿不到明文。
// ════════════════════════════════════════════════════════════════

const AI_PROVIDERS = [
  { id: 'ollama', name: 'Ollama（本地）', baseURL: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b' },
  { id: 'lmstudio', name: 'LM Studio（本地）', baseURL: 'http://127.0.0.1:1234/v1', model: '' },
  { id: 'deepseek', name: 'DeepSeek', baseURL: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { id: 'qwen', name: '通义千问（DashScope 兼容模式）', baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { id: 'moonshot', name: 'Kimi（Moonshot）', baseURL: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
  { id: 'zhipu', name: '智谱 GLM', baseURL: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
  { id: 'siliconflow', name: '硅基流动 SiliconFlow', baseURL: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-7B-Instruct' },
  { id: 'openai', name: 'OpenAI', baseURL: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { id: 'openrouter', name: 'OpenRouter', baseURL: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
  { id: 'custom', name: '自定义（OpenAI 兼容）', baseURL: '', model: '' },
];

const AI_ACTIONS = [
  { id: 'polish', label: '润色', prompt: '润色下面的文字，使其更通顺、准确、自然，保持原意和 Markdown 格式，只输出结果：' },
  { id: 'formal', label: '更正式', prompt: '把下面的文字改写成更正式、专业的书面语，保持 Markdown 格式，只输出结果：' },
  { id: 'simplify', label: '精简', prompt: '在不丢失关键信息的前提下精简下面的文字，保持 Markdown 格式，只输出结果：' },
  { id: 'expand', label: '扩写', prompt: '扩写下面的文字，补充细节和例子，保持风格和 Markdown 格式，只输出结果：' },
  { id: 'fix', label: '纠错', prompt: '修正下面文字中的错别字、语法和标点错误，不要改变原意和格式，只输出修正后的文字：' },
  { id: 'en', label: '译为英文', prompt: 'Translate the following into natural, fluent English. Keep Markdown formatting. Output only the translation:' },
  { id: 'zh', label: '译为中文', prompt: '把下面的内容翻译成自然流畅的简体中文，保持 Markdown 格式，只输出译文：' },
  { id: 'summary', label: '总结', prompt: '用简洁的要点（Markdown 列表）总结下面的内容：' },
  { id: 'title', label: '起标题', prompt: '为下面的内容拟 5 个标题候选，用 Markdown 列表输出：' },
  { id: 'table', label: '转表格', prompt: '把下面的内容整理成一个 Markdown 表格，只输出表格：' },
];

const AI = { id: null, mode: 'selection', range: null, source: '', output: '', running: false, history: [], lastPrompt: null };

function aiConfig() {
  return S.settings.ai || {};
}

function openAI(mode) {
  const cfg = aiConfig();
  if (!cfg.baseURL || !cfg.model) {
    toast('请先配置 AI 服务商和模型');
    return showPreferences('ai');
  }
  AI.mode = mode;
  const sel = window.getSelection();
  AI.range = sel && sel.rangeCount && inEditor(selectionNode()) ? sel.getRangeAt(0).cloneRange() : null;
  AI.source = mode === 'selection' ? selectedText() : '';
  if (mode === 'selection' && !AI.source) {
    toast('没有选中文字：将针对整篇文档');
    AI.mode = 'chat';
  }
  if (mode === 'continue') {
    const md = getMarkdown();
    AI.source = md.slice(-3000);
  }
  $('#ai-panel').hidden = false;
  $('#ai-panel').dataset.mode = AI.mode;
  $('#ai-title').textContent = { selection: '✦ AI 改写', continue: '✦ AI 续写', chat: '✦ AI 助手 · 问当前文档' }[AI.mode];
  $('#ai-model').textContent = `${cfg.model} · ${(AI_PROVIDERS.find((p) => p.id === cfg.provider) || {}).name || cfg.baseURL}`;
  $('#ai-source').textContent = AI.mode === 'selection' ? AI.source.slice(0, 400) + (AI.source.length > 400 ? '…' : '') : AI.mode === 'chat' ? `上下文：《${tabTitle(cur())}》全文（${getMarkdown().length} 字符）` : '根据文末内容继续写作';
  const actions = $('#ai-actions');
  actions.innerHTML = '';
  if (AI.mode === 'selection') {
    for (const a of AI_ACTIONS) {
      const b = document.createElement('button');
      b.className = 'chip';
      b.textContent = a.label;
      b.onclick = () => aiRun(`${a.prompt}\n\n${AI.source}`);
      actions.appendChild(b);
    }
  }
  if (AI.mode !== 'chat') AI.history = [];
  renderChat();
  setOutput('');
  $('#ai-input').value = '';
  $('#ai-input').placeholder =
    AI.mode === 'chat' ? '问问这篇文档，例如：帮我列出文中的待办事项（Enter 发送）' : AI.mode === 'continue' ? '可选：补充续写要求，例如“再写两段，偏技术细节”（Enter 开始）' : '自定义指令，例如：改成口语化的微博文案（Enter 发送）';
  $('#ai-input').focus();
  if (AI.mode === 'continue') aiRun(`请紧接着下面的文字继续写作，保持相同的语言、风格和 Markdown 格式，只输出续写部分：\n\n${AI.source}`);
}

function closeAI() {
  if (AI.running) vp.aiAbort(AI.id);
  $('#ai-panel').hidden = true;
  vd?.focus();
}

function setOutput(text, done = false) {
  AI.output = text;
  const el = $('#ai-output');
  el.hidden = AI.mode === 'chat' || !text;
  if (done && text) {
    Vditor.md2html(text, { cdn: CDN, mode: 'light', math: { inlineDigit: true } })
      .then((html) => (el.innerHTML = html))
      .catch(() => (el.textContent = text));
  } else el.textContent = text;
  el.scrollTop = el.scrollHeight;
  const has = !!text && !AI.running;
  $('#ai-replace').disabled = !has || AI.mode !== 'selection' || !AI.range;
  $('#ai-insert').disabled = !has;
  $('#ai-copy').disabled = !has;
  $('#ai-retry').disabled = !AI.lastPrompt || AI.running;
  $('#ai-stop').hidden = !AI.running;
  $('#ai-replace').hidden = AI.mode !== 'selection';
}

function renderChat() {
  const box = $('#ai-chat');
  box.hidden = AI.mode !== 'chat';
  box.innerHTML = AI.history
    .map((m) => `<div class="msg ${m.role}"><div class="bubble">${m.html || escapeHTML(m.content)}</div></div>`)
    .join('');
  box.scrollTop = box.scrollHeight;
}

function systemPrompt() {
  const base = '你是集成在 Markdown 编辑器 VditorPad 中的写作助手。回答使用 Markdown，默认使用与用户相同的语言，不要寒暄。';
  if (AI.mode !== 'chat') return base;
  const md = getMarkdown();
  const doc = md.length > 16000 ? `${md.slice(0, 12000)}\n\n……（中间省略 ${md.length - 16000} 字）……\n\n${md.slice(-4000)}` : md;
  return `${base}\n以下是用户当前正在编辑的文档《${tabTitle(cur())}》，请基于它回答：\n\n<document>\n${doc}\n</document>`;
}

function aiRun(prompt) {
  if (AI.running) return;
  AI.lastPrompt = prompt;
  AI.id = `ai-${Date.now()}`;
  AI.running = true;
  let messages;
  if (AI.mode === 'chat') {
    AI.history.push({ role: 'user', content: prompt });
    AI.history.push({ role: 'assistant', content: '' });
    renderChat();
    messages = [{ role: 'system', content: systemPrompt() }, ...AI.history.slice(0, -1).map(({ role, content }) => ({ role, content }))];
  } else messages = [{ role: 'system', content: systemPrompt() }, { role: 'user', content: prompt }];
  setOutput('');
  $('#ai-send').disabled = true;
  vp.aiChat({ id: AI.id, messages });
}

vp.onAiChunk(({ id, text }) => {
  if (id !== AI.id) return;
  if (AI.mode === 'chat') {
    AI.history[AI.history.length - 1].content += text;
    renderChat();
  } else setOutput(AI.output + text);
});

vp.onAiDone(async ({ id, aborted }) => {
  if (id !== AI.id) return;
  AI.running = false;
  $('#ai-send').disabled = false;
  if (AI.mode === 'chat') {
    const last = AI.history[AI.history.length - 1];
    try {
      last.html = await Vditor.md2html(last.content || '（无回复）', { cdn: CDN, mode: 'light' });
    } catch (_) {
      /* ignore */
    }
    renderChat();
    AI.output = last.content;
    setOutput(AI.output, true);
    $('#ai-output').hidden = true;
  } else setOutput(AI.output, true);
  if (aborted) toast('已停止生成');
});

vp.onAiError(({ id, error }) => {
  if (id !== AI.id) return;
  AI.running = false;
  $('#ai-send').disabled = false;
  if (AI.mode === 'chat') {
    AI.history[AI.history.length - 1].content = `⚠️ ${error}`;
    renderChat();
  } else setOutput(`⚠️ 请求失败：${error}\n\n请检查 AI 设置中的接口地址、模型名称和 API Key；本地模型请确认 Ollama / LM Studio 已启动。`);
  setOutput(AI.output);
});

function restoreRange() {
  const root = editorRoot();
  if (!root || !AI.range) return false;
  root.focus({ preventScroll: true });
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(AI.range);
  return true;
}

$('#ai-send').onclick = () => {
  const v = $('#ai-input').value.trim();
  if (!v && AI.mode !== 'continue') return;
  $('#ai-input').value = '';
  if (AI.mode === 'selection') aiRun(`${v}\n\n${AI.source}`);
  else if (AI.mode === 'continue') aiRun(`请紧接着下面的文字继续写作。额外要求：${v || '无'}。保持相同的语言、风格和 Markdown 格式，只输出续写部分：\n\n${AI.source}`);
  else aiRun(v);
};
$('#ai-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $('#ai-send').click();
  }
});
$('#ai-stop').onclick = () => vp.aiAbort(AI.id);
$('#ai-retry').onclick = () => {
  if (!AI.lastPrompt) return;
  if (AI.mode === 'chat') AI.history.splice(-2, 2);
  aiRun(AI.lastPrompt);
};
$('#ai-copy').onclick = async () => {
  await navigator.clipboard.writeText(AI.output);
  toast('已复制');
};
$('#ai-replace').onclick = () => {
  if (!restoreRange()) return toast('原选区已失效，请用“插入到下方”');
  document.execCommand('delete');
  vd.insertValue(AI.output);
  onInput();
  closeAI();
  toast('已替换');
};
$('#ai-insert').onclick = () => {
  if (AI.range && restoreRange()) {
    const sel = window.getSelection();
    sel.collapseToEnd();
    vd.insertValue(`\n\n${AI.output}\n`);
  } else {
    vd.setValue(`${getMarkdown().replace(/\s*$/, '')}\n\n${AI.output}\n`);
  }
  onInput();
  closeAI();
  toast('已插入');
};
$('#ai-close').onclick = () => closeAI();
$('#ai-settings-btn').onclick = () => showPreferences('ai');

// ── 偏好设置中的 AI 区域 ──
function bindAiPrefs() {
  const msg = (t) => ($('#ai-pref-msg').textContent = t);
  const save = (patch) => vp.setSettings({ ai: { ...aiConfig(), ...patch } });
  $('#ai-provider').onchange = (e) => {
    const p = AI_PROVIDERS.find((x) => x.id === e.target.value);
    $('#ai-base').value = p.baseURL;
    if (p.model) $('#ai-model-input').value = p.model;
    save({ provider: p.id, baseURL: p.baseURL, model: $('#ai-model-input').value });
  };
  $('#ai-base').onchange = (e) => save({ baseURL: e.target.value.trim() });
  $('#ai-model-input').onchange = (e) => save({ model: e.target.value.trim() });
  $('#ai-temp').onchange = (e) => save({ temperature: Number(e.target.value) });
  $('#ai-save-key').onclick = async () => {
    const k = $('#ai-key').value.trim();
    await vp.aiSetKey(k);
    $('#ai-key').value = '';
    msg(k ? 'API Key 已加密保存' : '已清除 API Key');
  };
  $('#ai-fetch-models').onclick = async () => {
    msg('正在获取模型列表…');
    try {
      const key = $('#ai-key').value.trim();
      const list = await vp.aiModels({ baseURL: $('#ai-base').value.trim(), apiKey: key, useStoredKey: !key });
      $('#ai-model-list').innerHTML = list.map((m) => `<option value="${escapeHTML(m)}">`).join('');
      msg(`共 ${list.length} 个模型：${list.slice(0, 12).join('、')}${list.length > 12 ? ' …' : ''}`);
      if (!$('#ai-model-input').value && list[0]) {
        $('#ai-model-input').value = list[0];
        save({ model: list[0] });
      }
    } catch (err) {
      msg(`获取失败：${err.message || err}`);
    }
  };
  $('#ai-detect').onclick = async () => {
    msg('正在检测本机的 Ollama / LM Studio / Jan / llama.cpp …');
    const found = await vp.aiDetect();
    if (!found.length) return msg('没有检测到正在运行的本地模型服务。\n安装 Ollama 后执行：ollama pull qwen2.5:7b');
    const f = found[0];
    $('#ai-base').value = f.baseURL;
    $('#ai-provider').value = f.name.startsWith('Ollama') ? 'ollama' : f.name.startsWith('LM') ? 'lmstudio' : 'custom';
    $('#ai-model-list').innerHTML = f.models.map((m) => `<option value="${escapeHTML(m)}">`).join('');
    if (f.models[0]) $('#ai-model-input').value = f.models[0];
    save({ provider: $('#ai-provider').value, baseURL: f.baseURL, model: $('#ai-model-input').value });
    msg(found.map((x) => `✔ ${x.name}：${x.baseURL}（${x.models.length} 个模型）`).join('\n'));
  };
  $('#ai-test').onclick = async () => {
    msg('正在测试…');
    const id = `test-${Date.now()}`;
    let text = '';
    const off1 = vp.onAiChunk((c) => c.id === id && (text += c.text));
    const done = new Promise((resolve) => {
      const off2 = vp.onAiDone((d) => d.id === id && (off2(), resolve({ ok: true })));
      const off3 = vp.onAiError((d) => d.id === id && (off3(), resolve({ ok: false, error: d.error })));
    });
    vp.aiChat({ id, messages: [{ role: 'user', content: '用一句话介绍你自己。' }], baseURL: $('#ai-base').value.trim(), model: $('#ai-model-input').value.trim() });
    const r = await done;
    off1();
    msg(r.ok ? `✔ 连接成功：${text.slice(0, 200)}` : `✘ 失败：${r.error}`);
  };
}

HANDLERS.ai = (mode) => {
  if (S.reader || S.mindmap) {
    if (mode !== 'chat') return toast('请先返回编辑模式');
  }
  openAI(mode);
};
