/**
 * modules/redact.js — 敏感信息脱敏 / 可逆还原 / 审计
 *
 * 规则（design.md D6）：身份证（18 位含校验位）、手机号、案号、邮箱、银行卡（16–19 位）。
 * 标记：`【身份证1】`、`【手机号1】`…；映射与审计存 localStorage（版本化 key），支持一键还原。
 * 还原必须与原文逐字一致（AC7）。
 *
 * 纯函数，不触碰 DOM，可在 Node 中直接 import 自测。
 */

export const AUDIT_LIMIT = 200;

export const TYPES = {
  email: { key: 'email', label: '邮箱', priority: 1 },
  idcard: { key: 'idcard', label: '身份证', priority: 2 },
  caseno: { key: 'caseno', label: '案号', priority: 3 },
  phone: { key: 'phone', label: '手机号', priority: 4 },
  bankcard: { key: 'bankcard', label: '银行卡', priority: 5 }
};

const ID_WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
const ID_CHECK = '10X98765432';

const RE_EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const RE_IDCARD = /(?<![\dXx])\d{17}[\dXx](?![\dXx])/g;
const RE_CASENO = /[（(]\s*\d{4}\s*[）)][\u4e00-\u9fa5\d]{1,20}号/g;
const RE_PHONE = /(?<!\d)1[3-9]\d{9}(?!\d)/g;
const RE_BANKCARD = /(?<!\d)\d{16,19}(?!\d)/g;

/** 18 位身份证校验（GB 11643 加权模 11）。 */
export function idCardValid(value) {
  const s = String(value || '').toUpperCase();
  if (!/^\d{17}[\dX]$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 17; i += 1) sum += Number(s[i]) * ID_WEIGHTS[i];
  return ID_CHECK[sum % 11] === s[17];
}

/** Luhn 校验（银行卡）。 */
export function luhnValid(value) {
  const s = String(value || '').replace(/\D/g, '');
  if (s.length < 12) return false;
  let sum = 0;
  let double = false;
  for (let i = s.length - 1; i >= 0; i -= 1) {
    let d = Number(s[i]);
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

function collect(text, re, type, accept) {
  const out = [];
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m[0].length === 0) {
      re.lastIndex += 1;
      continue;
    }
    if (accept && !accept(m[0])) continue;
    out.push({
      type: type.key,
      label: type.label,
      priority: type.priority,
      value: m[0],
      start: m.index,
      end: m.index + m[0].length
    });
  }
  return out;
}

/**
 * 找出全部敏感片段（已按优先级去重叠）。
 * @returns {Array<{type:string,label:string,priority:number,value:string,start:number,end:number}>}
 */
export function findSensitive(text) {
  const src = String(text === null || text === undefined ? '' : text);
  if (!src) return [];
  const candidates = [
    ...collect(src, RE_EMAIL, TYPES.email),
    ...collect(src, RE_IDCARD, TYPES.idcard, idCardValid),
    ...collect(src, RE_CASENO, TYPES.caseno),
    ...collect(src, RE_PHONE, TYPES.phone),
    ...collect(src, RE_BANKCARD, TYPES.bankcard, luhnValid)
  ];
  candidates.sort((a, b) => (a.start - b.start) || (a.priority - b.priority) || (b.end - a.end));
  const kept = [];
  let cursor = -1;
  for (const item of candidates) {
    if (item.start < cursor) continue;
    kept.push(item);
    cursor = item.end;
  }
  return kept;
}

/**
 * 脱敏。替换为 `【类型N】` 标记，N 按类型从 1 递增。
 * @returns {{text:string, tokens:Array<{type:string,label:string,index:number,marker:string,value:string}>, count:number, byType:object}}
 */
export function redact(text) {
  const src = String(text === null || text === undefined ? '' : text);
  const hits = findSensitive(src);
  const counters = {};
  const tokens = [];
  let out = '';
  let cursor = 0;
  for (const hit of hits) {
    out += src.slice(cursor, hit.start);
    counters[hit.type] = (counters[hit.type] || 0) + 1;
    const index = counters[hit.type];
    const marker = `【${hit.label}${index}】`;
    out += marker;
    tokens.push({ type: hit.type, label: hit.label, index, marker, value: hit.value });
    cursor = hit.end;
  }
  out += src.slice(cursor);
  const byType = {};
  for (const token of tokens) byType[token.type] = (byType[token.type] || 0) + 1;
  return { text: out, tokens, count: tokens.length, byType };
}

/**
 * 还原。标记逐个替换回原值，结果必须与原文逐字一致（AC7）。
 * 标记缺失时返回 null，由 UI 提示「无可还原的脱敏记录」。
 */
export function restore(redactedText, tokens) {
  if (!Array.isArray(tokens) || tokens.length === 0) return null;
  let out = String(redactedText === null || redactedText === undefined ? '' : redactedText);
  for (const token of tokens) {
    if (!token || typeof token.marker !== 'string' || !token.marker) continue;
    out = out.split(token.marker).join(String(token.value));
  }
  return out;
}

/** 生成审计条目（内存 / localStorage 共用结构）。 */
export function auditEntries(tokens, ts = new Date().toISOString()) {
  if (!Array.isArray(tokens)) return [];
  return tokens.map((t) => ({
    type: t.type,
    label: t.label,
    index: t.index,
    marker: t.marker,
    ts
  }));
}

/** 审计条目摘要文案，例如「3 条：身份证 1 / 手机号 1 / 案号 1」。 */
export function describeAudit(entries) {
  if (!Array.isArray(entries) || entries.length === 0) return '暂无脱敏记录';
  const counts = {};
  for (const e of entries) counts[e.label] = (counts[e.label] || 0) + 1;
  const parts = Object.keys(counts).map((k) => `${k} ${counts[k]}`);
  return `${entries.length} 条：${parts.join(' / ')}`;
}
