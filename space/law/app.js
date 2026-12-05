/**
 * app.js — 入口：初始化 + 视图切换 + 各功能区事件绑定
 *
 * 只做编排：业务规则在 modules/*，DOM 细节在 modules/ui.js。
 */

import { loadLibrary, searchLibrary } from './modules/lawdb.js';
import { TEMPLATES, getTemplate, validate, generate, exportFileName, AI_MARKER } from './modules/draft.js';
import { verify } from './modules/cite.js';
import { redact, restore, auditEntries, describeAudit, AUDIT_LIMIT } from './modules/redact.js';
import {
  loadSettings, saveSettings, normalizeSettings, hasAnyKey, hasPair,
  crossCheck, buildMessages, NOT_CONFIGURED, insecureEndpointWarning
} from './modules/ai.js';
import { KEYS, readJSON, writeJSON, removeKey, storageAvailable, saveDraft, loadDraft, setDraftOptIn, isDraftOptIn, clearDraft, clearAll } from './modules/store.js';
import * as ui from './modules/ui.js';

const $ = (selector) => document.querySelector(selector);

const state = {
  lib: null,
  libError: null,
  settings: normalizeSettings(loadSettings()),
  lastDraft: null,
  lastRedact: null,
  busy: false
};

const SAMPLE_CITE = '依据《中华人民共和国民法典》第五百七十七条，被告应当承担继续履行的违约责任；参照《中华人民共和国民法典》第五百八十五条，可请求调整违约金；另据《中华人民共和国民法典》第九九九九条主张权利。';

const SAMPLE_REDACT = '原告张三，身份证号 11010519491231002X，手机号 13800138000，案号（2024）京0105民初1234号，邮箱 zhangsan@example.com，收款账户 6222021234567894。';

/* ============================ 视图切换 ============================ */

const TAB_IDS = ['search', 'draft', 'cite', 'redact', 'ai', 'about'];

function activateTab(name, focusTab = false) {
  for (const id of TAB_IDS) {
    const tab = document.getElementById(`tab-${id}`);
    const panel = document.getElementById(`panel-${id}`);
    if (!tab || !panel) continue;
    const active = id === name;
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
    tab.tabIndex = active ? 0 : -1;
    panel.hidden = !active;
    if (active && focusTab) tab.focus();
  }
}

function initTabs() {
  const nav = document.querySelector('[role="tablist"]');
  if (!nav) return;
  const tabs = [...nav.querySelectorAll('[role="tab"]')];
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activateTab(tab.dataset.tab));
    tab.addEventListener('keydown', (event) => {
      let next = null;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      if (next === null) return;
      event.preventDefault();
      activateTab(tabs[next].dataset.tab, true);
    });
  });
  activateTab('search');
}

/* ============================ 法条检索 ============================ */

function initSearch() {
  const form = $('#search-form');
  const input = $('#q');
  const status = $('#search-status');
  const list = $('#search-results');
  if (!form || !input) return;

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const query = input.value.trim();
    if (!query) {
      status.textContent = '请输入检索内容。';
      ui.renderSearchResults(list, { mode: 'empty', results: [], notice: '请输入检索内容。' });
      ui.announce('请输入检索内容');
      return;
    }
    if (!state.lib) {
      status.textContent = state.libError ? `法条库不可用：${state.libError}` : '法条库加载中，请稍候重试。';
      return;
    }
    const result = searchLibrary(state.lib, query);
    if (result.mode === 'not-found') {
      status.textContent = result.notice;
      ui.announce(result.notice);
    } else if (result.mode === 'empty') {
      status.textContent = result.notice || '未检索到相关条文';
      ui.announce('未检索到相关条文');
    } else if (result.mode === 'idle') {
      status.textContent = result.notice || '';
    } else {
      status.textContent = `命中 ${result.total} 条${result.mode === 'article' ? '（条号精确命中）' : '（关键词召回）'}`;
      ui.announce(`命中 ${result.total} 条`);
    }
    ui.renderSearchResults(list, result);
  });
}

/* ============================ 文书起草 ============================ */

function draftFieldElement(field, value) {
  const wrapper = ui.el('div', { class: 'field' });
  const id = `draft-${field.key}`;
  wrapper.appendChild(ui.el('label', { for: id, text: field.required ? `${field.label}（必填）` : field.label }));
  const control = field.multiline
    ? ui.el('textarea', { id, rows: 4, placeholder: field.placeholder || '' })
    : ui.el('input', { id, type: 'text', placeholder: field.placeholder || '', autocomplete: 'off' });
  control.dataset.key = field.key;
  control.value = value || '';
  wrapper.appendChild(control);
  return wrapper;
}

function collectDraftValues() {
  const values = {};
  document.querySelectorAll('#draft-fields [data-key]').forEach((node) => {
    values[node.dataset.key] = node.value;
  });
  return values;
}

function persistDraftValues() {
  const tpl = $('#template-select');
  if (!tpl) return;
  // 受 opt-in 门控：未开启「在本机保存草稿」时 store.saveDraft 不落盘（并清除旧草稿）
  saveDraft({ templateId: tpl.value, values: collectDraftValues() });
}

function renderDraftFields(templateId) {
  const holder = $('#draft-fields');
  const summary = $('#template-summary');
  const tpl = getTemplate(templateId);
  if (!holder || !tpl) return;
  ui.clear(holder);
  const saved = isDraftOptIn() ? loadDraft() : null;
  const savedValues = saved && saved.templateId === templateId && saved.values ? saved.values : {};
  for (const field of tpl.fields) {
    holder.appendChild(draftFieldElement(field, savedValues[field.key]));
  }
  if (summary) summary.textContent = tpl.summary;
  holder.querySelectorAll('[data-key]').forEach((node) => {
    node.addEventListener('input', () => {
      ui.setFieldError(node, null);
      persistDraftValues();
    });
  });
  const output = $('#draft-output');
  if (output) output.hidden = true;
  const copy = $('#draft-copy');
  const download = $('#draft-download');
  if (copy) copy.disabled = true;
  if (download) download.disabled = true;
  const status = $('#draft-status');
  if (status) status.textContent = '';
  state.lastDraft = null;
}

function initDraft() {
  const select = $('#template-select');
  const form = $('#draft-form');
  const status = $('#draft-status');
  const output = $('#draft-output');
  const copyBtn = $('#draft-copy');
  const downloadBtn = $('#draft-download');
  if (!select || !form) return;

  for (const tpl of TEMPLATES) {
    select.appendChild(ui.el('option', { value: tpl.id, text: tpl.name }));
  }
  select.addEventListener('change', () => renderDraftFields(select.value));
  renderDraftFields(select.value);

  // 草稿落盘 opt-in 勾选框：默认不保存；关闭时清除本机草稿
  const persistCheckbox = $('#draft-persist');
  if (persistCheckbox) {
    persistCheckbox.checked = isDraftOptIn();
    persistCheckbox.addEventListener('change', () => {
      const on = persistCheckbox.checked;
      setDraftOptIn(on);
      if (!on) {
        clearDraft();
        if (status) status.textContent = '已关闭「在本机保存草稿」，并删除本机已保存草稿。';
        ui.announce('已关闭草稿保存并清除本机草稿');
      } else {
        persistDraftValues();
        if (status) status.textContent = '已开启「在本机保存草稿」：起草内容将以明文保存在本机。';
        ui.announce('已开启草稿保存');
      }
    });
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const holder = $('#draft-fields');
    ui.clearFieldErrors(holder);
    const values = collectDraftValues();
    const check = validate(select.value, values);
    if (!check.ok) {
      for (const miss of check.missing) {
        const input = document.getElementById(`draft-${miss.key}`);
        ui.setFieldError(input, `「${miss.label}」为必填项`);
      }
      const names = check.missing.map((m) => m.label).join('、');
      const message = `未生成：缺失 ${check.missingCount} 个必填字段（共 ${check.requiredCount} 个必填）：${names}`;
      status.textContent = message;
      ui.announce(message, { assertive: true });
      output.hidden = true;
      copyBtn.disabled = true;
      downloadBtn.disabled = true;
      const firstMissing = check.missing.length > 0 ? document.getElementById(`draft-${check.missing[0].key}`) : null;
      if (firstMissing) firstMissing.focus();
      return;
    }

    const result = generate(select.value, values);
    if (!result.ok) {
      status.textContent = `生成失败：${result.error || '未知原因'}`;
      return;
    }
    state.lastDraft = { templateId: select.value, text: result.text };
    output.textContent = result.text;
    output.hidden = false;
    copyBtn.disabled = false;
    downloadBtn.disabled = false;
    persistDraftValues();
    const hasMarker = result.text.includes(AI_MARKER);
    status.textContent = `已生成《${result.template.name}》，共 ${result.text.length} 字${hasMarker ? '，末尾含 AI 生成标识' : ''}。`;
    ui.announce(`已生成《${result.template.name}》`);
    output.focus();
  });

  copyBtn.addEventListener('click', async () => {
    if (!state.lastDraft) return;
    const text = state.lastDraft.text;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const helper = ui.el('textarea', { class: 'sr-only' });
        helper.value = text;
        document.body.appendChild(helper);
        helper.select();
        document.execCommand('copy');
        helper.remove();
      }
      status.textContent = `已复制 ${text.length} 字（含 AI 生成标识）。`;
      ui.announce('已复制');
    } catch (err) {
      status.textContent = `复制失败：${err && err.message ? err.message : err}。可手动选中下方文本复制。`;
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (!state.lastDraft) return;
    const blob = new Blob([state.lastDraft.text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = ui.el('a', { href: url, download: exportFileName(state.lastDraft.templateId) });
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = '已下载 .txt（内容含 AI 生成标识）。';
  });
}

/* ============================ 引用核验 ============================ */

function initCite() {
  const textarea = $('#cite-text');
  const runBtn = $('#cite-run');
  const sampleBtn = $('#cite-sample');
  const stats = $('#cite-stats');
  const list = $('#cite-results');
  if (!textarea || !runBtn) return;

  const run = () => {
    if (!state.lib) {
      stats.textContent = state.libError ? `法条库不可用：${state.libError}` : '法条库加载中，请稍候重试。';
      return;
    }
    const text = textarea.value;
    if (!text.trim()) {
      stats.textContent = '请先粘贴待核验文本。';
      ui.renderCitations(list, { citations: [], stats: { total: 0, pass: 0, doubt: 0 }, notice: '未识别到法条引用' }, stats);
      return;
    }
    const result = verify(text, state.lib);
    ui.renderCitations(list, result, stats);
    ui.announce(result.citations.length === 0 ? '未识别到法条引用' : `共 ${result.stats.total} 条，通过 ${result.stats.pass}，存疑 ${result.stats.doubt}`);
  };

  runBtn.addEventListener('click', run);
  if (sampleBtn) {
    sampleBtn.addEventListener('click', () => {
      textarea.value = SAMPLE_CITE;
      run();
    });
  }
}

/* ============================ 脱敏 / 还原 ============================ */

function loadAudit() {
  const raw = readJSON(KEYS.redactAudit, []);
  return Array.isArray(raw) ? raw : [];
}

function appendAudit(entries) {
  const merged = [...entries, ...loadAudit()].slice(0, AUDIT_LIMIT);
  writeJSON(KEYS.redactAudit, merged);
  return merged;
}

function initRedact() {
  const textarea = $('#redact-text');
  const runBtn = $('#redact-run');
  const restoreBtn = $('#redact-restore');
  const sampleBtn = $('#redact-sample');
  const status = $('#redact-status');
  const output = $('#redact-output');
  // 迁移/隐私：清除旧版本可能写入 localStorage 的明文映射（含原始敏感值），改为仅本页内存。
  removeKey(KEYS.redactTokens);
  const auditList = $('#audit-list');
  const auditSummary = $('#audit-summary');
  if (!textarea || !runBtn) return;

  ui.renderAudit(auditList, auditSummary, loadAudit());

  runBtn.addEventListener('click', () => {
    const text = textarea.value;
    if (!text.trim()) {
      status.textContent = '请先粘贴待脱敏文本。';
      return;
    }
    const result = redact(text);
    if (result.count === 0) {
      status.textContent = '未识别到可脱敏的敏感信息（身份证 / 手机号 / 案号 / 邮箱 / 银行卡）。';
      output.hidden = true;
      state.lastRedact = null;
      return;
    }
    state.lastRedact = { original: text, redacted: result.text, tokens: result.tokens };
    // 隐私：含原始敏感值的映射**只存在本页内存**，不写入 localStorage，避免明文 PII 落盘。
    const audit = appendAudit(auditEntries(result.tokens));
    ui.renderAudit(auditList, auditSummary, audit);
    output.textContent = result.text;
    output.hidden = false;
    status.textContent = `已脱敏 ${result.count} 处（${describeAudit(auditEntries(result.tokens)).split('：')[1] || ''}），映射仅存于本页内存（刷新后清除），可一键还原。`;
    ui.announce(`已脱敏 ${result.count} 处`);
  });

  restoreBtn.addEventListener('click', () => {
    const tokens = state.lastRedact && state.lastRedact.tokens;
    if (!Array.isArray(tokens) || tokens.length === 0) {
      status.textContent = '没有可还原的脱敏记录（映射仅存于本页内存，刷新后需重新脱敏）。';
      return;
    }
    const source = state.lastRedact && state.lastRedact.redacted
      ? state.lastRedact.redacted
      : textarea.value;
    const restored = restore(source, tokens);
    if (restored === null) {
      status.textContent = '没有可还原的脱敏记录。';
      return;
    }
    output.textContent = restored;
    output.hidden = false;
    const original = state.lastRedact ? state.lastRedact.original : null;
    if (original !== null && restored === original) {
      status.textContent = `已还原 ${tokens.length} 处，与原文逐字一致（${restored.length} 字符）。`;
    } else if (original !== null) {
      status.textContent = `已还原 ${tokens.length} 处，但与当前原文不完全一致（原文可能已被修改）。`;
    } else {
      status.textContent = `已还原 ${tokens.length} 处。`;
    }
    ui.announce('已还原');
  });

  if (sampleBtn) {
    sampleBtn.addEventListener('click', () => {
      textarea.value = SAMPLE_REDACT;
      status.textContent = '已填入示例（1 身份证 + 1 手机号 + 1 案号 + 1 邮箱 + 1 银行卡）。';
    });
  }
}

/* ============================ AI 互检 ============================ */

function fillSettingsInputs(settings) {
  const s = normalizeSettings(settings);
  const map = {
    'set-a-endpoint': s.a.endpoint,
    'set-a-model': s.a.model,
    'set-a-key': s.a.key,
    'set-b-endpoint': s.b.endpoint,
    'set-b-model': s.b.model,
    'set-b-key': s.b.key
  };
  for (const [id, value] of Object.entries(map)) {
    const node = document.getElementById(id);
    if (node) node.value = value;
  }
}

function readSettingsInputs() {
  const get = (id) => {
    const node = document.getElementById(id);
    return node ? node.value.trim() : '';
  };
  return normalizeSettings({
    a: { endpoint: get('set-a-endpoint'), model: get('set-a-model'), key: get('set-a-key') },
    b: { endpoint: get('set-b-endpoint'), model: get('set-b-model'), key: get('set-b-key') }
  });
}

function updateAiGate() {
  const gate = $('#ai-gate');
  const runBtn = $('#ai-run');
  const any = hasAnyKey(state.settings);
  if (runBtn) runBtn.disabled = !any || state.busy;
  if (!gate) return;
  if (!any) {
    gate.textContent = NOT_CONFIGURED;
    gate.dataset.state = 'disabled';
  } else if (!hasPair(state.settings)) {
    gate.textContent = '仅配置了一个模型：双模型互检需要 A、B 两组端点与 Key（当前只发可用模型的请求）。';
    gate.dataset.state = 'partial';
  } else {
    gate.textContent = '已配置两个模型：可执行双模型互检（并发调用，任一失败不影响另一份）。';
    gate.dataset.state = 'ready';
  }
}

function initAi() {
  const form = $('#settings-form');
  const clearBtn = $('#settings-clear');
  const runBtn = $('#ai-run');
  const status = $('#ai-status');
  const promptInput = $('#ai-prompt');
  const cardA = $('#ai-a');
  const cardB = $('#ai-b');
  const diffEl = $('#ai-diff');
  if (!form) return;

  fillSettingsInputs(state.settings);
  updateAiGate();

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    state.settings = readSettingsInputs();
    const ok = saveSettings(state.settings);
    updateAiGate();
    status.textContent = ok
      ? '设置已保存到本机 localStorage（不上传、不写日志）。'
      : '设置已在本会话生效，但写入 localStorage 失败（可能被浏览器限制）。';
    // BYOK 风险告警：非 https 端点会把 Key 明文外发，按文案承诺动态提示
    const warn = insecureEndpointWarning(state.settings.a) || insecureEndpointWarning(state.settings.b);
    const warnEl = $('#ai-warn');
    if (warnEl) {
      warnEl.textContent = warn ? warn : '';
      warnEl.hidden = !warn;
    }
    if (warn) {
      ui.announce('检测到非 https 端点，已给出风险告警');
      status.textContent += '（注意：非 https 端点存在 Key 明文外发风险，已提示）';
    }
    ui.announce('设置已保存');
  });

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      removeKey(KEYS.settings);
      state.settings = normalizeSettings(loadSettings());
      fillSettingsInputs(state.settings);
      updateAiGate();
      status.textContent = '已清除本机模型设置。';
      ui.clear(cardA);
      ui.clear(cardB);
      diffEl.textContent = '';
      ui.announce('已清除模型设置');
    });
  }

  // 「清除本机全部数据」：删除全部应用键（含草稿、审计、opt-in），并重置内存态与 DOM，确保不残留任何明文
  const clearAllBtn = $('#settings-clear-all');
  if (clearAllBtn) {
    clearAllBtn.addEventListener('click', () => {
      const removed = clearAll();
      // 兜底删除历史明文映射键（已含于 clearAll，这里显式再删一次）
      removeKey(KEYS.redactTokens);
      state.settings = normalizeSettings(loadSettings());
      fillSettingsInputs(state.settings);
      updateAiGate();
      if (promptInput) promptInput.value = '';
      document.querySelectorAll('#draft-fields [data-key]').forEach((node) => { node.value = ''; });
      const persistCheckbox = $('#draft-persist');
      if (persistCheckbox) persistCheckbox.checked = isDraftOptIn();
      // —— 重置起草区：内存态、输出正文、复制/下载按钮、状态文案 ——
      state.lastDraft = null;
      const draftOut = $('#draft-output');
      if (draftOut) { draftOut.textContent = ''; draftOut.hidden = true; }
      const draftCopy = $('#draft-copy');
      if (draftCopy) draftCopy.disabled = true;
      const draftDownload = $('#draft-download');
      if (draftDownload) draftDownload.disabled = true;
      const draftStatus = $('#draft-status');
      if (draftStatus) draftStatus.textContent = '';
      // —— 重置脱敏区：内存态、原文/输出文本、还原按钮、状态文案、审计列表 ——
      state.lastRedact = null;
      const redactText = $('#redact-text');
      if (redactText) redactText.value = '';
      const redactOut = $('#redact-output');
      if (redactOut) { redactOut.textContent = ''; redactOut.hidden = true; }
      const redactRestore = $('#redact-restore');
      if (redactRestore) redactRestore.disabled = true;
      const redactStatus = $('#redact-status');
      if (redactStatus) redactStatus.textContent = '';
      const auditList = $('#audit-list');
      const auditSummary = $('#audit-summary');
      ui.renderAudit(auditList, auditSummary, []);
      ui.clear(cardA);
      ui.clear(cardB);
      diffEl.textContent = '';
      status.textContent = `已清除本机全部数据（删除 ${removed.length} 个应用键）。`;
      ui.announce('已清除本机全部数据');
    });
  }

  if (!runBtn) return;
  runBtn.addEventListener('click', async () => {
    if (state.busy) return;
    if (!hasAnyKey(state.settings)) {
      status.textContent = NOT_CONFIGURED;
      return;
    }
    const text = promptInput ? promptInput.value.trim() : '';
    if (!text) {
      status.textContent = '请先填写需要互检的文本。';
      return;
    }
    state.busy = true;
    runBtn.disabled = true;
    status.textContent = '正在并发调用两个模型…';
    ui.clear(cardA);
    ui.clear(cardB);
    diffEl.textContent = '';
    try {
      const result = await crossCheck(buildMessages(text), state.settings);
      ui.renderAiResult(cardA, '模型 A', result.a);
      ui.renderAiResult(cardB, '模型 B', result.b);
      diffEl.textContent = `差异摘要：${result.diff.summary}`;
      const okCount = (result.a.ok ? 1 : 0) + (result.b.ok ? 1 : 0);
      status.textContent = `互检完成：${okCount}/2 个模型返回成功。`;
      ui.announce(`互检完成，${okCount} 个模型成功`);
    } catch (err) {
      status.textContent = `互检失败：${err && err.message ? err.message : err}`;
    } finally {
      state.busy = false;
      updateAiGate();
    }
  });
}

/* ============================ 法条库 / SW / 启动 ============================ */

async function bootLibrary() {
  const refs = {
    count: document.getElementById('meta-count'),
    date: document.getElementById('meta-date'),
    laws: document.getElementById('meta-laws'),
    sources: document.getElementById('meta-sources'),
    flk: document.getElementById('meta-flk'),
    count2: document.getElementById('about-count'),
    date2: document.getElementById('about-date')
  };
  const aboutLaws = document.getElementById('about-laws');
  const aboutFlk = document.getElementById('about-flk');
  const aboutSources = document.getElementById('about-sources');
  const searchStatus = $('#search-status');

  try {
    state.lib = await loadLibrary((...args) => fetch(...args), './data/laws.json');
    ui.renderMeta(state.lib.meta, {
      ...refs,
      laws: refs.laws,
      sources: refs.sources,
      flk: refs.flk
    });
    if (aboutLaws) aboutLaws.textContent = state.lib.laws.map((l) => `${l.name}（${l.count} 条）`).join('、');
    if (aboutFlk && refs.flk) aboutFlk.textContent = refs.flk.textContent;
    if (aboutSources && refs.sources) aboutSources.innerHTML = refs.sources.innerHTML;
    if (searchStatus) {
      searchStatus.textContent = `法条库已就绪：${state.lib.size} 条，${state.lib.laws.length} 部法律。`;
    }
    ui.announce(`法条库已加载，共 ${state.lib.size} 条`);
  } catch (err) {
    state.libError = err && err.message ? err.message : String(err);
    if (searchStatus) searchStatus.textContent = `法条库加载失败：${state.libError}`;
    const count = document.getElementById('meta-count');
    if (count) count.textContent = '加载失败';
    const date = document.getElementById('meta-date');
    if (date) date.textContent = '加载失败';
  }
}

function registerServiceWorker() {
  const label = $('#sw-status');
  if (!('serviceWorker' in navigator)) {
    if (label) label.textContent = '离线缓存：当前浏览器不支持 Service Worker';
    return;
  }
  if (location.protocol === 'file:') {
    if (label) label.textContent = '离线缓存：file:// 下不可用，请用 http(s) 访问';
    return;
  }
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' })
      .then((reg) => {
        if (label) label.textContent = '离线缓存：已注册（断网刷新可用）';
        return reg;
      })
      .catch((err) => {
        if (label) label.textContent = `离线缓存：注册失败（${err && err.message ? err.message : err}）`;
      });
  });
  // SW 检测到新版本时提示刷新（避免用户长期停留在旧缓存）
  navigator.serviceWorker.addEventListener('message', (event) => {
    const data = event && event.data;
    if (!data || data.type !== 'SW_UPDATED') return;
    if (label) {
      label.textContent = `离线缓存：已更新到 ${data.version}，刷新页面即可用新版`;
    }
    const bar = $('#sw-update');
    if (bar) bar.hidden = false;
  });
}

function initStorageNotice() {
  if (storageAvailable()) return;
  const status = $('#ai-status');
  if (status) status.textContent = '本机存储不可用（隐私模式？）：模型设置只在本次会话生效。';
}

function main() {
  initTabs();
  initSearch();
  initDraft();
  initCite();
  initRedact();
  initAi();
  initStorageNotice();
  bootLibrary();
  registerServiceWorker();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', main);
} else {
  main();
}
