/**
 * modules/cite.js — 法条引用抽取与核验
 *
 * 设计（design.md D5）：
 *  - 正则族：`《法名》第N条`，另支持省略书名号的「法名第N条」「第N条」（继承上文法名）。
 *  - 判定：库中存在同 law+条号 → 通过；法名存在但条号不存在 → 存疑（不存在）；
 *          法名不存在 → 存疑（未收录）。
 *  - 输出：逐条列表 + 共/通过/存疑 统计。
 *
 * 纯函数，不触碰 DOM，可在 Node 中直接 import 自测。
 */

import { cnToInt, intToCn, normalizeText, exactKey, detectForeignLaw } from './lawdb.js';

export const STATUS = {
  PASS: '通过',
  DOUBT: '存疑'
};

export const DETAIL = {
  EXISTS: '存在',
  MISSING: '不存在',
  NOT_IN_LIB: '未收录',
  UNKNOWN: '无法判定',
  UNSUPPORTED: '不支持'
};

export const TEXT = {
  noCitation: '未识别到法条引用',
  noCitationHint: '未识别到法条引用。可试试：《中华人民共和国民法典》第五百七十七条，或 民法典577条。'
};

const BOOK_RE = /《([^》]{2,60})》/g;
const GENERIC_LAW_RE = /[\u4e00-\u9fa5]{1,15}?(?:法典|法|条例|规定|解释|办法)/g;
const ARTICLE_RE = /(第\s*)?([零〇一二三四五六七八九十百千万两\d]{1,12})\s*条/g;

const CN_DIGIT_MAP = { 零: '0', 〇: '0', 一: '1', 二: '2', 三: '3', 四: '4', 五: '5', 六: '6', 七: '7', 八: '8', 九: '9' };

/** 规范化条号中文数字串：〇→零、两→二（用于「反向格式化」比对）。 */
function normCn(s) {
  return String(s).replace(/〇/g, '零').replace(/两/g, '二');
}

/**
 * 判断纯中文条号是否为「非规范写法」。
 *  - 逐位写法（全为数字字，如「九九九九」）：要求去掉前导零后与整数一致（「零零一」→ 非规范）。
 *  - 含单位写法（如「五百七十七」）：与 intToCn(num) 反向比对，不等则非规范。
 * 阿拉伯数字写法不经过本函数。
 */
function nonStandardNumeral(numStr, num) {
  const raw = String(numStr);
  if (/^[零〇一二三四五六七八九]+$/.test(raw)) {
    // F5：逐位写法里出现「〇」即非规范（规范写法应用「零」或单位「十」），如「第一〇条」应判不支持。
    // 不含「〇」的逐位写法（如「九九九九」）仍按位拼接比对，以保留 AC5「第九九九九条→不存在」口径。
    if (/〇/.test(raw)) return true;
    let digitStr = '';
    for (const ch of raw) digitStr += CN_DIGIT_MAP[ch];
    return digitStr !== String(num);
  }
  return normCn(raw) !== intToCn(num);
}

const LAW_STOPWORDS = new Set([
  '法律规定', '本法', '该法', '依法', '行政法规', '地方性法规', '司法解释',
  '本办法', '有关规定', '上述规定', '前述规定', '相关规定', '合同约定', '该条规定',
  '本条', '前条', '上述法', '本办法规定'
]);

const SENTENCE_BREAK = /[。！？\n]/;

/**
 * 数量状语识别：「共1260条」「本法共3条」「合计 25 条」这类是计数陈述，
 * 不是法条引用；其后的「N条」不得计入引用核验统计（否则污染 共/通过/存疑）。
 */
const QUANTITY_BEFORE = /(?:共|总共|合计|共计|总计|计有|一共|约|近|逾|超过|不足|多达|累计|总计有|合共有)\s*(?:有|为|计)?\s*$/;

/** 法名前的连接词/动词：避免把「另见民法典」当成法名。 */
const PREFIX_WORDS = [
  '另见', '参见', '参见见', '依据', '根据', '按照', '参照', '适用', '违反', '符合',
  '关于', '对于', '属于', '基于', '鉴于', '以及', '或者', '并且', '而且', '同时',
  '本法', '该法', '本规定', '本办法', '有关规定', '现依', '特此', '为此'
];
const PREFIX_CHARS = new Set([...'另见参依按根照据与和及或第本该其上下前此后在于对为是不得由从就并且而则之所将把被给以即还也都更最再又等者这那些·']);

function trimLawPrefix(token) {
  let name = token;
  let offset = 0;
  let changed = true;
  while (changed) {
    changed = false;
    for (const word of PREFIX_WORDS) {
      if (name.startsWith(word) && name.length - word.length >= 2) {
        name = name.slice(word.length);
        offset += word.length;
        changed = true;
      }
    }
    if (name.length > 2 && PREFIX_CHARS.has(name[0])) {
      name = name.slice(1);
      offset += 1;
      changed = true;
    }
  }
  return { name, offset };
}

/**
 * 找出文本中的法名提及（按出现位置排序，重叠时保留更长的）。
 * @returns {Array<{name:string,start:number,end:number,kind:'book'|'known'|'generic'}>}
 */
export function lawMentions(text, lib) {
  const src = String(text || '');
  const found = [];

  BOOK_RE.lastIndex = 0;
  let m;
  while ((m = BOOK_RE.exec(src)) !== null) {
    const name = m[1].trim();
    if (!name) continue;
    found.push({ name, start: m.index, end: m.index + m[0].length, kind: 'book' });
  }

  if (lib && lib.aliasToLaw) {
    for (const alias of lib.aliasToLaw.keys()) {
      let from = 0;
      for (;;) {
        const at = src.indexOf(alias, from);
        if (at < 0) break;
        found.push({ name: alias, start: at, end: at + alias.length, kind: 'known' });
        from = at + alias.length;
      }
    }
  }

  GENERIC_LAW_RE.lastIndex = 0;
  while ((m = GENERIC_LAW_RE.exec(src)) !== null) {
    const trimmed = trimLawPrefix(m[0]);
    if (trimmed.name.length < 2) continue;
    if (LAW_STOPWORDS.has(trimmed.name)) continue;
    found.push({
      name: trimmed.name,
      start: m.index + trimmed.offset,
      end: m.index + m[0].length,
      kind: 'generic'
    });
  }

  // 先合并「书名号」与「库内已知法名」（这两类更精确），再用 generic 补库外法名；
  // generic 只在不与已保留区间重叠时加入，避免「另见民法典」盖掉精确的「民法典」。
  const precise = found
    .filter((item) => item.kind !== 'generic')
    .sort((a, b) => (a.start - b.start) || (b.end - a.end) || rank(a.kind) - rank(b.kind));
  const kept = [];
  for (const item of precise) {
    const last = kept[kept.length - 1];
    if (last && item.start < last.end) {
      if (item.end > last.end) last.end = item.end;
      continue;
    }
    kept.push({ ...item });
  }
  const generic = found
    .filter((item) => item.kind === 'generic')
    .sort((a, b) => (a.start - b.start) || (b.end - a.end));
  for (const item of generic) {
    const overlaps = kept.some((k) => item.start < k.end && k.start < item.end);
    if (!overlaps) kept.push({ ...item });
  }
  kept.sort((a, b) => a.start - b.start);
  return kept;
}

function rank(kind) {
  if (kind === 'book') return 0;
  if (kind === 'known') return 1;
  return 2;
}

function pickLaw(mentions, at, src) {
  let best = null;
  for (const item of mentions) {
    if (item.end > at) break;
    if (!best || item.end > best.end) best = item;
  }
  if (!best) return null;
  const gap = src.slice(best.end, at);
  if (SENTENCE_BREAK.test(gap)) return null;
  if (gap.length <= 15) return best;
  // 跨句/跨段但仍在同一自然段内：按「继承上文法名」处理
  if (gap.length <= 80) return best;
  return null;
}

/**
 * 抽取法条引用。
 * @returns {Array<{raw:string, lawName:string|null, articleNum:number, label:string, start:number, end:number, inherited:boolean}>}
 */
export function extractCitations(text, lib) {
  const src = String(text || '');
  const mentions = lawMentions(src, lib);
  const out = [];
  ARTICLE_RE.lastIndex = 0;
  let m;
  while ((m = ARTICLE_RE.exec(src)) !== null) {
    const hasDi = Boolean(m[1]);
    const num = cnToInt(m[2]);
    if (!Number.isInteger(num) || num <= 0) continue;
    const start = m.index;
    const end = m.index + m[0].length;
    // 过滤「共1260条」这类数量陈述，避免误判为第1260条引用
    if (QUANTITY_BEFORE.test(src.slice(Math.max(0, start - 8), start))) continue;
    const law = pickLaw(mentions, start, src);
    if (!hasDi && !law) continue; // 光秃秃的「1260条」不算引用
    const lawName = law ? law.name : null;
    const inherited = Boolean(law && law.end < start);
    const tail = src.slice(end);
    let unsupported = false;
    let unsupportedReason = '';
    if (/^\s*之\s*[零〇一二三四五六七八九十百千两\d]+/.test(tail)) {
      // 「第 N 条之 M」：现有库按条号精确匹配，无法核验「条之 N」子条，判不支持
      // F4：允许「条」与「之」之间有半角/全角空白（如「第五百七十七条 之一」），避免空格变体绕过守卫
      unsupported = true;
      unsupportedReason = '「条之 N」写法暂不支持核验，请拆分为「第N条」与具体款项后再核验。';
    } else if (/^条(?![文款项目例])/.test(tail)) {
      // 重复的「条」字（如「第577条条」）：条号不明确，判不支持
      // F3：排除「条文 / 条款 / 条目 / 条例 / 条件」等正常法律表述，避免误伤合法引用
      unsupported = true;
      unsupportedReason = '检测到重复的「条」字（如「第N条条」），无法按条号核验。';
    } else if (!/\d/.test(m[2]) && nonStandardNumeral(m[2], num)) {
      // 非规范中文数字写法（如「第零零一条」「第〇〇一条」被折叠成 1）：判不支持
      unsupported = true;
      unsupportedReason = `条号数字写法不规范（「${m[2]}」），请使用规范中文数字或阿拉伯数字（如「第${intToCn(num)}条」）。`;
    }
    out.push({
      raw: src.slice(start, end),
      lawName,
      articleNum: num,
      label: `第${intToCn(num)}条`,
      start,
      end,
      inherited,
      unsupported,
      unsupportedReason,
      // 供 UI 展示的完整写法
      display: lawName ? `《${lawName}》${src.slice(start, end)}` : src.slice(start, end)
    });
  }
  return out;
}

/** 把引用里的法名解析成库中的法名（支持简称）。 */
export function resolveLaw(lib, name) {
  if (!lib || !name) return null;
  const clean = String(name).replace(/[《》\s]/g, '');
  if (!clean) return null;
  if (lib.aliasToLaw.has(clean)) return lib.aliasToLaw.get(clean);
  const norm = normalizeText(clean);
  for (const [alias, law] of lib.aliasToLaw) {
    if (normalizeText(alias) === norm) return law;
  }
  return null;
}

/**
 * 逐条核验。
 * @returns {{citations:Array, stats:{total:number,pass:number,doubt:number}, notice:string|null}}
 */
export function verify(text, lib) {
  const citations = extractCitations(text, lib).map((c) => {
    if (c.unsupported) {
      // D1：条之 N / 重复条字 / 非规范数字 —— 不进入 lib.exact.get 判定分支
      return {
        ...c,
        status: STATUS.DOUBT,
        detail: DETAIL.UNSUPPORTED,
        reason: c.unsupportedReason || '该引用写法暂不支持核验。',
        record: null
      };
    }
    if (!lib || !lib.size) {
      return { ...c, status: STATUS.DOUBT, detail: DETAIL.UNKNOWN, reason: '法条库尚未加载完成，无法核验。', record: null };
    }
    if (!c.lawName) {
      return {
        ...c,
        status: STATUS.DOUBT,
        detail: DETAIL.UNKNOWN,
        reason: '未能确定所属法律（前文没有可继承的法名）。',
        record: null
      };
    }
    const law = resolveLaw(lib, c.lawName);
    if (!law) {
      return {
        ...c,
        status: STATUS.DOUBT,
        detail: DETAIL.NOT_IN_LIB,
        reason: `该法未收录：《${c.lawName}》。当前快照仅含 ${lib.laws.map((l) => l.name).join('、')}。`,
        record: null
      };
    }
    const record = lib.exact.get(exactKey(law, c.articleNum));
    const shown = c.raw; // 用用户原文展示，存疑项才能「明确指向」他写的那一条
    if (!record) {
      const normalizeHint = shown === c.label ? '' : `（即第 ${c.articleNum} 条）`;
      return {
        ...c,
        lawName: law,
        display: `《${law}》${shown}`,
        status: STATUS.DOUBT,
        detail: DETAIL.MISSING,
        reason: `该条在库中不存在（未收录）：《${law}》${shown}${normalizeHint}。库内该法共 ${(lib.byLaw.get(law) || []).length} 条。`,
        record: null
      };
    }
    return {
      ...c,
      lawName: law,
      display: `《${law}》${shown}`,
      status: STATUS.PASS,
      detail: DETAIL.EXISTS,
      reason: `该条号在库快照中存在（施行日期 ${record.effectiveDate || '未标注'}）。注意：本工具仅校验「条号存在性」，不比对被引正文是否与官方条文一致，也不判断法律适用。`,
      record: {
        law: record.law,
        article: record.article,
        text: record.text,
        effectiveDate: record.effectiveDate,
        source: record.source
      }
    };
  });

  const stats = { total: citations.length, pass: 0, doubt: 0 };
  for (const c of citations) {
    if (c.status === STATUS.PASS) stats.pass += 1;
    else stats.doubt += 1;
  }

  return {
    citations,
    stats,
    notice: citations.length === 0 ? TEXT.noCitationHint : null
  };
}

/** 「共 3 条 / 通过 2 / 存疑 1」 */
export function formatStats(stats) {
  const s = stats || { total: 0, pass: 0, doubt: 0 };
  return `共 ${s.total} 条 / 通过 ${s.pass} / 存疑 ${s.doubt}`;
}

export { detectForeignLaw };
