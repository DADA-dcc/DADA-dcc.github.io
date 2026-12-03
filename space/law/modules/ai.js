/**
 * modules/ai.js — BYOK 双模型互检（OpenAI 兼容 /chat/completions）
 *
 * 约束（design.md D7）：
 *  - 设置项 endpoint/model/key 全部存 localStorage（版本化 key），仅本机。
 *  - 两次调用并发；任一失败不影响另一份展示。
 *  - 无 Key 时 UI 禁用并提示「未配置模型」；**不发出任何第三方请求**。
 *  - Key 只走 Authorization 头，不进 URL、不进日志、不进异常信息。
 */

import { KEYS, readJSON, writeJSON } from './store.js';

export const NOT_CONFIGURED = '未配置模型';
export const MISSING_ENDPOINT = '缺少端点（endpoint）';
export const MISSING_KEY = '缺少 API Key';

export const DEFAULT_TIMEOUT_MS = 60000;

export function emptySlot() {
  return { endpoint: '', model: '', key: '' };
}

export function defaultSettings() {
  return { a: emptySlot(), b: emptySlot() };
}

function normalizeSlot(raw) {
  const slot = raw && typeof raw === 'object' ? raw : {};
  return {
    endpoint: typeof slot.endpoint === 'string' ? slot.endpoint.trim() : '',
    model: typeof slot.model === 'string' ? slot.model.trim() : '',
    key: typeof slot.key === 'string' ? slot.key.trim() : ''
  };
}

/** 兼容缺字段的旧结构，永远返回 {a,b} 两槽。 */
export function normalizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return { a: normalizeSlot(src.a), b: normalizeSlot(src.b) };
}

export function loadSettings() {
  return normalizeSettings(readJSON(KEYS.settings, defaultSettings()));
}

export function saveSettings(settings) {
  return writeJSON(KEYS.settings, normalizeSettings(settings));
}

/** 任一槽有 Key → 允许打开 AI 区块。 */
export function hasAnyKey(settings) {
  const s = normalizeSettings(settings);
  return Boolean(s.a.key || s.b.key);
}

/** 某个槽是否「可用」（endpoint + key 都在）。 */
export function slotReady(slot) {
  const s = normalizeSlot(slot);
  return Boolean(s.endpoint && s.key);
}

/** 两槽都可用 → 可做完整互检。 */
export function hasPair(settings) {
  const s = normalizeSettings(settings);
  return slotReady(s.a) && slotReady(s.b);
}

/** 拼出 OpenAI 兼容的 chat completions 地址。 */
export function resolveChatUrl(endpoint) {
  const raw = String(endpoint || '').trim();
  if (!raw) throw new Error(MISSING_ENDPOINT);
  const base = raw.replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(base)) return base;
  return `${base}/chat/completions`;
}

/**
 * BYOK 风险提示：端点非 https 时，Key 会以明文发出。
 * 返回提示文案（null 表示无需提示）。只做提示，不阻断——用户可能确实在用本地端点。
 */
export function insecureEndpointWarning(slot) {
  const cfg = normalizeSlot(slot);
  const ep = String(cfg.endpoint || '').trim();
  if (!ep) return null;
  if (/^https:\/\//i.test(ep)) return null;
  if (/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(ep)) {
    return '端点是本机地址，走 http 不加密；仅建议用于本地自建服务。';
  }
  return '该端点不是 https：你的 API Key 会以明文发送，请确认此域名可信。';
}

function snippet(text, max = 200) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

/**
 * 调用单个模型。
 * @returns {Promise<{slot:'a'|'b', ok:boolean, text:string|null, error:string|null, model:string, ms:number}>}
 */
export async function callModel(slotName, slot, messages, options = {}) {
  const fetchImpl = options.fetchImpl || (typeof fetch === 'function' ? fetch : null);
  const timeoutMs = Number.isInteger(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
  const started = Date.now();
  const cfg = normalizeSlot(slot);
  const base = { slot: slotName, model: cfg.model || '(未填写)', ok: false, text: null, error: null, ms: 0 };

  if (!fetchImpl) return { ...base, error: '当前环境不支持 fetch' };
  // Key 是启用 AI 的前置条件（AC8）：没有 Key 时直接返回，绝不发起任何请求
  if (!cfg.key) return { ...base, error: MISSING_KEY };
  if (!cfg.endpoint) return { ...base, error: MISSING_ENDPOINT };

  let url;
  try {
    url = resolveChatUrl(cfg.endpoint);
  } catch (err) {
    return { ...base, error: err.message };
  }

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Key 只在请求头里，内存传递，不写日志
        Authorization: `Bearer ${cfg.key}`
      },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        temperature: 0.2,
        stream: false
      }),
      signal: controller ? controller.signal : undefined
    });
    const ms = Date.now() - started;
    if (!res.ok) {
      let body = '';
      try {
        body = await res.text();
      } catch (_err) {
        body = '';
      }
      return {
        ...base,
        ms,
        error: `HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}${body ? `：${snippet(body)}` : ''}`
      };
    }
    let data;
    try {
      data = await res.json();
    } catch (err) {
      return { ...base, ms, error: `响应不是合法 JSON：${snippet(err && err.message)}` };
    }
    const content = data
      && data.choices
      && data.choices[0]
      && data.choices[0].message
      && data.choices[0].message.content;
    if (typeof content !== 'string' || !content.trim()) {
      return { ...base, ms, error: '响应格式异常：缺少 choices[0].message.content' };
    }
    return { ...base, ok: true, text: content.trim(), ms };
  } catch (err) {
    const ms = Date.now() - started;
    const aborted = err && (err.name === 'AbortError' || /abort/i.test(String(err.message || '')));
    const reason = aborted
      ? `请求超时（>${Math.round(timeoutMs / 1000)}s）`
      : `网络错误：${snippet(err && err.message ? err.message : err)}（可能是 CORS 限制或端点不可达）`;
    return { ...base, ms, error: reason };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function normForCompare(text) {
  return String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\u3000]+/g, '')
    .replace(/[^\p{Script=Han}\p{L}\p{N}]/gu, '');
}

function bigramSet(text) {
  const s = normForCompare(text);
  const set = new Set();
  if (s.length < 2) {
    if (s) set.add(s);
    return set;
  }
  for (let i = 0; i < s.length - 1; i += 1) set.add(s.slice(i, i + 2));
  return set;
}

/** 两段文本的字符二元组 Jaccard 相似度（0–1）。 */
export function similarity(textA, textB) {
  const a = bigramSet(textA);
  const b = bigramSet(textB);
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const item of a) if (b.has(item)) inter += 1;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

/** 差异摘要：两份都成功时给相似度 + 长度差；否则给缺失原因。 */
export function diffSummary(a, b) {
  if (a && a.ok && b && b.ok) {
    const sim = similarity(a.text, b.text);
    const lenA = a.text.length;
    const lenB = b.text.length;
    const verdict = sim >= 0.6 ? '两份结论高度一致' : sim >= 0.3 ? '两份存在部分差异，需人工比对' : '两份差异较大，需人工复核';
    return {
      ok: true,
      similarity: Number(sim.toFixed(3)),
      summary: `相似度 ${(sim * 100).toFixed(1)}%（字符二元组 Jaccard）· 长度 ${lenA} / ${lenB} 字 · ${verdict}`
    };
  }
  const failed = [];
  if (!a || !a.ok) failed.push(`模型A：${(a && a.error) || '未执行'}`);
  if (!b || !b.ok) failed.push(`模型B：${(b && b.error) || '未执行'}`);
  return {
    ok: false,
    similarity: null,
    summary: `无法比对（${failed.join('；')}）。另一份成功结果仍正常展示。`
  };
}

/**
 * 双模型互检：并发调用 A / B，任一失败不影响另一份。
 * @returns {Promise<{a:object, b:object, diff:object}>}
 */
export async function crossCheck(messages, settings, options = {}) {
  const s = normalizeSettings(settings);
  const tasks = [
    callModel('a', s.a, messages, options),
    callModel('b', s.b, messages, options)
  ];
  const [a, b] = await Promise.all(tasks);
  return { a, b, diff: diffSummary(a, b) };
}

/** 组装默认消息体（系统提示 + 用户文本）。 */
export function buildMessages(userText) {
  return [
    {
      role: 'system',
      content: '你是一名严谨的中国法律文书审校助手。只依据给定文本作答，不要编造法条原文；如无法确认，请明确说「无法确认」。'
    },
    { role: 'user', content: String(userText || '') }
  ];
}
