/**
 * modules/draft.js — 文书模板、必填校验与生成
 *
 * 硬约束（spec AC5）：生成文本末尾**强制**包含 AI 生成标识。
 * 该标识由 AI_MARKER 常量直接拼接，模板本身没有「关闭标识」的开关，
 * 也没有任何配置项能绕过 ensureMarker()，导出/复制走的都是 generate() 的产物。
 */

/** AI 生成标识（不可配置、不可关闭）。 */
export const AI_MARKER = '本文由人工智能辅助生成';

/** 标识前的空行分隔，保证「末尾」语义清晰。 */
const MARKER_BLOCK = `\n\n${AI_MARKER}\n`;

function splitLines(value) {
  return String(value || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function numbered(value) {
  const lines = splitLines(value);
  if (lines.length === 0) return '';
  if (lines.length === 1) return lines[0];
  return lines.map((line, i) => (/^\d+[.、)]/.test(line) ? line : `${i + 1}. ${line}`)).join('\n');
}

/** 文书模板表。字段 required 为 true 时必须填写（AC4）。 */
export const TEMPLATES = [
  {
    id: 'civil-complaint',
    name: '民事起诉状',
    title: '民事起诉状',
    summary: '一审民事起诉，含原告/被告/诉讼请求/事实与理由/此致法院五个结构段。',
    fields: [
      { key: 'plaintiff', label: '原告', required: true, multiline: false, placeholder: '姓名、性别、出生日期、民族、住所、联系方式' },
      { key: 'defendant', label: '被告', required: true, multiline: false, placeholder: '姓名/名称、住所、联系方式' },
      { key: 'claims', label: '诉讼请求', required: true, multiline: true, placeholder: '逐行列明请求事项，例如：判令被告支付违约金人民币 50,000 元' },
      { key: 'facts', label: '事实与理由', required: true, multiline: true, placeholder: '按时间顺序写明事实经过，并说明法律依据' },
      { key: 'court', label: '受理法院', required: true, multiline: false, placeholder: '例如：宜宾市翠屏区人民法院' }
    ],
    render(values) {
      return [
        '民事起诉状',
        '',
        `原告：${values.plaintiff}`,
        '',
        `被告：${values.defendant}`,
        '',
        '诉讼请求：',
        numbered(values.claims),
        '',
        '事实与理由：',
        String(values.facts || '').trim(),
        '',
        '此致',
        String(values.court || '').trim(),
        '',
        '附：',
        '1. 本起诉状副本一份；',
        '2. 证据材料清单及证据复印件各一份。'
      ].join('\n');
    }
  },
  {
    id: 'civil-answer',
    name: '民事答辩状',
    title: '民事答辩状',
    summary: '针对起诉状的答辩意见，含答辩人/被答辩人/答辩请求/事实与理由/此致法院。',
    fields: [
      { key: 'respondent', label: '答辩人', required: true, multiline: false, placeholder: '姓名/名称、住所、联系方式' },
      { key: 'opponent', label: '被答辩人', required: true, multiline: false, placeholder: '姓名/名称、住所、联系方式' },
      { key: 'requests', label: '答辩请求', required: true, multiline: true, placeholder: '逐行列明答辩请求，例如：请求驳回原告全部诉讼请求' },
      { key: 'facts', label: '事实与理由', required: true, multiline: true, placeholder: '针对起诉状的事实与理由逐项答辩' },
      { key: 'court', label: '受理法院', required: true, multiline: false, placeholder: '例如：宜宾市翠屏区人民法院' }
    ],
    render(values) {
      return [
        '民事答辩状',
        '',
        `答辩人：${values.respondent}`,
        '',
        `被答辩人：${values.opponent}`,
        '',
        '答辩请求：',
        numbered(values.requests),
        '',
        '事实与理由：',
        String(values.facts || '').trim(),
        '',
        '此致',
        String(values.court || '').trim(),
        '',
        '答辩人（签名/盖章）：',
        '日期：      年    月    日'
      ].join('\n');
    }
  },
  {
    id: 'lawyer-letter',
    name: '律师函',
    title: '律师函',
    summary: '以委托人名义发出的催告/警示函，含委托人/收件人/事实概述/法律意见与要求/发函单位。',
    fields: [
      { key: 'client', label: '委托人', required: true, multiline: false, placeholder: '委托人姓名/名称' },
      { key: 'recipient', label: '收件人', required: true, multiline: false, placeholder: '收件人姓名/名称、送达地址' },
      { key: 'facts', label: '事实概述', required: true, multiline: true, placeholder: '简述争议事实与证据' },
      { key: 'demands', label: '法律意见与要求', required: true, multiline: true, placeholder: '逐行列明要求与履行期限' },
      { key: 'sender', label: '发函单位', required: true, multiline: false, placeholder: '例如：XX 律师事务所' }
    ],
    render(values) {
      return [
        '律师函',
        '',
        `致：${values.recipient}`,
        '',
        `本所受${values.client}委托，就下列事项函告如下：`,
        '',
        '一、事实概述',
        String(values.facts || '').trim(),
        '',
        '二、法律意见与要求',
        numbered(values.demands),
        '',
        '本函不构成对任何权利的放弃。',
        '',
        String(values.sender || '').trim(),
        '日期：      年    月    日'
      ].join('\n');
    }
  }
];

/** 按 id 取模板；找不到返回 null。 */
export function getTemplate(templateId) {
  return TEMPLATES.find((t) => t.id === templateId) || null;
}

/** 模板的必填字段列表。 */
export function requiredFields(templateId) {
  const tpl = getTemplate(templateId);
  if (!tpl) return [];
  return tpl.fields.filter((f) => f.required);
}

/**
 * 必填校验。空白（含全角空格）视为缺失。
 * @returns {{ok:boolean, missing:Array<{key:string,label:string}>, missingCount:number, requiredCount:number}}
 */
export function validate(templateId, values) {
  const tpl = getTemplate(templateId);
  if (!tpl) {
    return { ok: false, missing: [], missingCount: 0, requiredCount: 0, error: `未知模板：${templateId}` };
  }
  const source = values || {};
  const missing = [];
  for (const field of tpl.fields) {
    if (!field.required) continue;
    const raw = source[field.key];
    const text = raw === null || raw === undefined ? '' : String(raw).replace(/[\s\u3000\u00a0]+/g, '');
    if (!text) missing.push({ key: field.key, label: field.label });
  }
  const requiredCount = tpl.fields.filter((f) => f.required).length;
  return { ok: missing.length === 0, missing, missingCount: missing.length, requiredCount };
}

/** 强制追加 AI 标识（幂等）。任何出口都必须经过这里。 */
export function ensureMarker(text) {
  const body = String(text === null || text === undefined ? '' : text);
  // 仅当标识确实出现在**末尾**时才视为已具备；否则一律在末尾补一条，
  // 防止把标识混在某个字段正文中却让结尾没有标识（规避标识要求）。
  if (body.replace(/\s+$/, '').endsWith(AI_MARKER)) return body;
  return body.replace(/\s+$/, '') + MARKER_BLOCK;
}

/**
 * 生成文书。
 * @returns {{ok:boolean, text:string|null, missing:Array, missingCount:number, requiredCount:number, template:object|null}}
 */
export function generate(templateId, values) {
  const tpl = getTemplate(templateId);
  const check = validate(templateId, values);
  if (!tpl || !check.ok) {
    return {
      ok: false,
      text: null,
      missing: check.missing,
      missingCount: check.missingCount,
      requiredCount: check.requiredCount,
      template: tpl,
      error: check.error || null
    };
  }
  const normalized = {};
  for (const field of tpl.fields) {
    const raw = values[field.key];
    normalized[field.key] = raw === null || raw === undefined ? '' : String(raw).trim();
  }
  const body = tpl.render(normalized);
  return {
    ok: true,
    text: ensureMarker(body),
    missing: [],
    missingCount: 0,
    requiredCount: check.requiredCount,
    template: tpl,
    error: null
  };
}

/** 导出用文件名（纯 ASCII 安全 + 中文标题）。 */
export function exportFileName(templateId, now = new Date()) {
  const tpl = getTemplate(templateId);
  const name = tpl ? tpl.name : '文书';
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `${name}-${stamp}.txt`;
}
