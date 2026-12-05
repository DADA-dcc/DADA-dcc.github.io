/**
 * modules/lawdb.js — 法条库加载、规范化、索引与检索
 *
 * 设计约束（design.md D4）：
 *  - 加载时对 `law + 条号` 建精确 Map；对 `text` 建中文二元组（bigram）倒排索引。
 *  - 查询先判「是否条号形态」，命中走精确 Map；否则走 bigram 召回 + 打分。
 *  - 无命中返回空态；**永不返回库里不存在的条文**（AC3）。
 *
 * 除 loadLibrary() 外全部为纯函数，不触碰 DOM / window，可直接在 Node 中 import 做自测。
 */

const CN_DIGIT = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const CN_UNIT = { 十: 10, 百: 100, 千: 1000, 万: 10000 };

const ARTICLE_TOKEN = /第?\s*([零〇一二三四五六七八九十百千万两\d]{1,12})\s*条/;
const CN_DIGITS_STR = '零一二三四五六七八九';

/** 空态 / 未收录文案（集中管理，UI 与测试共用同一字符串） */
export const TEXT = {
  idle: '输入条号或关键词后按「检索」。',
  empty: '未检索到相关条文',
  emptyHint: '未检索到相关条文。请换一个关键词，或改用「民法典 第五百七十七条」这样的条号写法。',
  notFound: '未收录',
  noQuery: '请输入检索内容。',
  lawOnly: '已列出该法条文（静态快照，按条号升序）。'
};

/**
 * 中文数字 / 阿拉伯数字 → 整数。支持 577、第五百七十七、一千二百六十、第九九九九、第一万。
 * 无法解析返回 null。
 */
export function cnToInt(input) {
  if (input === null || input === undefined) return null;
  const s = String(input).trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) return Number(s);
  // 逐位写法（「九九九九」= 9999、「一〇〇」= 100）：不含任何单位字时按位拼接
  if (/^[零〇一二三四五六七八九]+$/.test(s)) {
    let digits = '';
    for (const ch of s) digits += String(CN_DIGIT[ch]);
    return Number(digits);
  }
  let total = 0;
  let section = 0;
  let num = 0;
  let seen = false;
  for (const ch of s) {
    if (Object.prototype.hasOwnProperty.call(CN_DIGIT, ch)) {
      num = CN_DIGIT[ch];
      seen = true;
    } else if (Object.prototype.hasOwnProperty.call(CN_UNIT, ch)) {
      seen = true;
      const unit = CN_UNIT[ch];
      if (unit === 10000) {
        total += (section + num) * 10000;
        section = 0;
        num = 0;
      } else {
        section += (num || 1) * unit;
        num = 0;
      }
    } else {
      return null;
    }
  }
  if (!seen) return null;
  return total + section + num;
}

/** 整数 → 中文条号数字（577 → 五百七十七），用于展示与提示文案。 */
export function intToCn(input) {
  const n = Number(input);
  if (!Number.isInteger(n) || n <= 0) return '';
  if (n >= 10000) {
    const high = Math.floor(n / 10000);
    const rest = n % 10000;
    return `${intToCn(high)}万${rest ? (rest < 1000 ? '零' : '') + intToCn(rest) : ''}`;
  }
  const digits = String(n);
  const units = ['', '十', '百', '千'];
  let out = '';
  let pendingZero = false;
  for (let i = 0; i < digits.length; i += 1) {
    const d = Number(digits[i]);
    const unit = units[digits.length - 1 - i];
    if (d === 0) {
      pendingZero = Boolean(out);
      continue;
    }
    if (pendingZero) out += '零';
    pendingZero = false;
    out += CN_DIGITS_STR[d] + unit;
  }
  if (out.startsWith('一十')) out = out.slice(1);
  return out;
}

/** 从任意字符串中解析条号（"第五百七十七条" / "第577条" / "577条" → 577）。 */
export function parseArticleNumber(input) {
  if (input === null || input === undefined) return null;
  const m = ARTICLE_TOKEN.exec(String(input));
  if (!m) return null;
  const n = cnToInt(m[1]);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * 检索用归一化：NFKC（全角→半角、全角数字→半角）+ 去全部空白 + 去标点符号。
 * 展示永远用原文，归一化只用于匹配（来源页标点多为半角逗号，见 data-source.md）。
 */
export function normalizeText(input) {
  if (input === null || input === undefined) return '';
  let s = String(input).normalize('NFKC').toLowerCase();
  s = s.replace(/[\s\u00a0\u3000\u200b\u200c\u200d\ufeff]+/g, '');
  s = s.replace(/[^\p{Script=Han}\p{L}\p{N}]/gu, '');
  return s;
}

/** 中文二元组（bigram）。长度 < 2 时返回单字数组。 */
export function bigramsOf(input) {
  const s = normalizeText(input);
  if (!s) return [];
  if (s.length < 2) return [s];
  const out = [];
  for (let i = 0; i < s.length - 1; i += 1) out.push(s.slice(i, i + 2));
  return out;
}

/** 法名别名：全称 + 去掉「中华人民共和国」前缀后的简称。 */
export function lawAliases(fullName) {
  const name = String(fullName || '').trim();
  if (!name) return [];
  const aliases = new Set([name]);
  const short = name.replace(/^中华人民共和国/, '');
  if (short && short !== name) aliases.add(short);
  return [...aliases];
}

function exactKey(law, num) {
  return `${law}#${num}`;
}

/**
 * 由 laws.json 的原始数据建立索引库。
 * @returns {{meta:object, articles:Array, exact:Map, byLaw:Map, aliasToLaw:Map, bigram:Map, laws:Array, size:number}}
 */
export function createLibrary(data) {
  const meta = (data && data.meta) || {};
  const rawArticles = Array.isArray(data && data.articles) ? data.articles : [];
  const articles = [];
  const exact = new Map();
  const byLaw = new Map();
  const aliasToLaw = new Map();
  const bigram = new Map();

  rawArticles.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object') return;
    const law = String(raw.law || '').trim();
    const article = String(raw.article || '').trim();
    const text = String(raw.text || '');
    if (!law || !article || !text) return;
    const articleNum = parseArticleNumber(article);
    if (!Number.isInteger(articleNum) || articleNum <= 0) return;

    const record = {
      index: articles.length,
      law,
      article,
      articleNum,
      text,
      heading: String(raw.heading || '').trim(),
      effectiveDate: raw.effectiveDate || '',
      source: raw.source || '',
      fetchedAt: raw.fetchedAt || '',
      normText: normalizeText(text)
    };
    articles.push(record);
    exact.set(exactKey(law, articleNum), record);

    if (!byLaw.has(law)) byLaw.set(law, []);
    byLaw.get(law).push(record);
    for (const alias of lawAliases(law)) aliasToLaw.set(alias, law);

    const seen = new Set();
    for (const bg of bigramsOf(text)) {
      if (seen.has(bg)) continue;
      seen.add(bg);
      if (!bigram.has(bg)) bigram.set(bg, new Set());
      bigram.get(bg).add(record.index);
    }
  });

  const laws = [...byLaw.keys()].map((name) => ({
    name,
    aliases: lawAliases(name),
    count: byLaw.get(name).length
  }));

  return {
    meta,
    articles,
    exact,
    byLaw,
    aliasToLaw,
    bigram,
    laws,
    size: articles.length
  };
}

/** 加载 laws.json（注入 fetch，便于 Node 自测）。 */
export async function loadLibrary(fetchImpl, url = './data/laws.json') {
  if (typeof fetchImpl !== 'function') throw new Error('loadLibrary 需要注入 fetch 实现');
  const res = await fetchImpl(url, { cache: 'no-cache' });
  if (!res || !res.ok) {
    const status = res && res.status ? res.status : 'N/A';
    throw new Error(`法条库加载失败：HTTP ${status}（${url}）`);
  }
  let data;
  try {
    data = await res.json();
  } catch (err) {
    throw new Error(`法条库解析失败：${err && err.message ? err.message : err}`);
  }
  if (!data || !Array.isArray(data.articles) || data.articles.length === 0) {
    throw new Error('法条库格式异常：缺少 articles 数组');
  }
  const lib = createLibrary(data);
  if (lib.size === 0) throw new Error('法条库为空：没有任何可用条文');
  return lib;
}

/** 在查询中识别法名（最长别名优先）。查询需已归一化。 */
export function detectLaw(lib, normalizedQuery) {
  if (!lib || !normalizedQuery) return null;
  let best = null;
  for (const [alias, law] of lib.aliasToLaw) {
    const at = normalizedQuery.indexOf(alias);
    if (at < 0) continue;
    if (!best || alias.length > best.alias.length) best = { alias, law, at };
  }
  return best;
}

function toResult(record, extra) {
  return {
    law: record.law,
    article: record.article,
    articleNum: record.articleNum,
    text: record.text,
    heading: record.heading || '',
    effectiveDate: record.effectiveDate,
    source: record.source,
    fetchedAt: record.fetchedAt,
    ...extra
  };
}

/**
 * 检索主入口。
 * @param {object} lib createLibrary 的产物
 * @param {string} rawQuery 用户输入
 * @param {{limit?:number}} [options]
 * @returns {{mode:'idle'|'article'|'keyword'|'empty'|'not-found'|'law', query:string, keyword:string|null,
 *            results:Array, total:number, notice:string|null, law:{name:string,num:number}|null}}
 */
export function searchLibrary(lib, rawQuery, options = {}) {
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : 20;
  const raw = rawQuery === null || rawQuery === undefined ? '' : String(rawQuery).trim();
  const base = { query: raw, keyword: null, results: [], total: 0, notice: null, law: null };
  if (!lib || !lib.size) {
    return { ...base, mode: 'empty', notice: '法条库尚未加载完成，请稍候重试。' };
  }
  const q = normalizeText(raw);
  if (!q) return { ...base, mode: 'idle', notice: TEXT.idle };

  const lawHit = detectLaw(lib, q);
  const num = parseArticleNumber(q);

  // —— 条号形态：精确命中优先 ——
  if (num !== null) {
    if (lawHit) {
      const record = lib.exact.get(exactKey(lawHit.law, num));
      if (record) {
        return {
          ...base,
          mode: 'article',
          results: [toResult(record, { score: 1, matched: 1, exact: true })],
          total: 1,
          law: { name: lawHit.law, num }
        };
      }
      return {
        ...base,
        mode: 'not-found',
        notice: `${TEXT.notFound}：《${lawHit.law}》第${intToCn(num)}条 不在当前法条库快照中（共 ${lib.size} 条），本页不会生成任何正文。`,
        law: { name: lawHit.law, num }
      };
    }
    // 条号前出现「库里没有的法名」（例如 刑法 第二百六十四条）：判未收录，
    // 不允许悄悄返回同名条号的其他法条文，避免误导（AC1/AC3）。
    const foreign = detectForeignLaw(q);
    if (foreign) {
      return {
        ...base,
        mode: 'not-found',
        notice: `${TEXT.notFound}：《${foreign}》第${intToCn(num)}条 不在当前法条库快照中（当前仅收录 ${lib.laws.map((l) => l.name).join('、')}），本页不会生成任何正文。`,
        law: { name: foreign, num }
      };
    }
    const hits = lib.articles.filter((a) => a.articleNum === num);
    if (hits.length > 0) {
      return {
        ...base,
        mode: 'article',
        results: hits.map((r) => toResult(r, { score: 1, matched: 1, exact: true })),
        total: hits.length,
        law: null
      };
    }
    return {
      ...base,
      mode: 'not-found',
      notice: `${TEXT.notFound}：第${intToCn(num)}条 不在当前法条库快照中（共 ${lib.size} 条），本页不会生成任何正文。`,
      law: null
    };
  }

  // —— 只输入法名：列出该法条文 ——
  if (lawHit && normalizeText(lawHit.alias) === q) {
    const list = lib.byLaw.get(lawHit.law) || [];
    return {
      ...base,
      mode: 'law',
      results: list.slice(0, limit).map((r) => toResult(r, { score: 0, matched: 0, exact: false })),
      total: list.length,
      notice: `${TEXT.lawOnly}共 ${list.length} 条，先显示前 ${Math.min(limit, list.length)} 条。`,
      law: { name: lawHit.law, num: null }
    };
  }

  // —— 法名存在但不在库中（例如「刑法」）：直接判未收录，绝不编造 ——
  if (!lawHit) {
    const foreign = detectForeignLaw(q);
    if (foreign && normalizeText(foreign) === q) {
      return {
        ...base,
        mode: 'not-found',
        notice: `${TEXT.notFound}：《${foreign}》不在当前法条库快照中（当前仅收录 ${lib.laws.map((l) => l.name).join('、')}），本页不会生成任何正文。`,
        law: { name: foreign, num: null }
      };
    }
  }

  // —— 关键词召回 ——
  const grams = bigramsOf(q);
  const candidateIndexes = new Set();
  for (const bg of grams) {
    const set = lib.bigram.get(bg);
    if (!set) continue;
    for (const idx of set) candidateIndexes.add(idx);
  }

  const need = grams.length <= 1 ? Infinity : Math.max(2, Math.ceil(grams.length * 0.6));
  const scored = [];
  for (const idx of candidateIndexes) {
    const record = lib.articles[idx];
    if (lawHit && record.law !== lawHit.law) continue;
    let matched = 0;
    for (const bg of grams) if (record.normText.includes(bg)) matched += 1;
    const full = record.normText.includes(q);
    const pass = grams.length <= 1 ? full : matched >= need;
    if (!pass) continue;
    scored.push({
      record,
      matched,
      full,
      score: matched * 10 + (full ? 40 : 0) - Math.min(record.normText.length, 600) * 0.01
    });
  }

  if (scored.length === 0) {
    return { ...base, mode: 'empty', notice: TEXT.emptyHint, keyword: raw };
  }

  scored.sort((a, b) => (b.score - a.score) || (a.record.articleNum - b.record.articleNum));
  const results = scored.slice(0, limit).map((s) => toResult(s.record, {
    score: Number(s.score.toFixed(2)),
    matched: s.matched,
    exact: false
  }));

  return {
    ...base,
    mode: 'keyword',
    keyword: raw,
    results,
    total: scored.length,
    notice: null,
    law: lawHit ? { name: lawHit.law, num: null } : null
  };
}

/**
 * 识别「看起来是法名但库里没有」的片段（如 刑法 / 民事诉讼法）。
 * 仅用于给出「未收录」提示，绝不用于生成条文。
 */
const FOREIGN_LAW_STOPWORDS = new Set([
  '法律规定', '本法', '该法', '依法', '行政法规', '地方性法规', '司法解释',
  '本办法', '有关规定', '上述规定', '前述规定', '相关规定', '本办法规定', '合同约定'
]);

export function detectForeignLaw(normalizedQuery) {
  const q = normalizeText(normalizedQuery);
  if (!q) return null;
  const re = /[\u4e00-\u9fa5]{1,15}?(?:法典|法|条例|规定|解释|办法)/g;
  let m;
  while ((m = re.exec(q)) !== null) {
    const token = m[0];
    if (token.length < 2) continue;
    if (FOREIGN_LAW_STOPWORDS.has(token)) continue;
    return token;
  }
  return null;
}

export { exactKey };
