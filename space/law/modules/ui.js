/**
 * modules/ui.js — DOM 渲染与无障碍辅助
 *
 * 只做渲染与可访问性，不含业务规则。所有插入文本一律转义；
 * 高亮通过 <mark> 标注，且只在原文上做（展示保留原文，AC1/AC2）。
 */

import { normalizeText } from './lawdb.js';

const ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

/** HTML 转义（所有动态文本都必须过这里）。 */
export function escapeHtml(value) {
  return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, (ch) => ESCAPE_MAP[ch]);
}

function escapeRegExp(ch) {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function mergeRanges(ranges) {
  if (ranges.length === 0) return [];
  const sorted = [...ranges].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = [sorted[0].slice()];
  for (let i = 1; i < sorted.length; i += 1) {
    const last = out[out.length - 1];
    const cur = sorted[i];
    if (cur[0] <= last[1]) {
      last[1] = Math.max(last[1], cur[1]);
    } else {
      out.push(cur.slice());
    }
  }
  return out;
}

/**
 * 在原文上找高亮区间：先整词（允许字符间有空白，兼容来源页断行），
 * 找不到再退回「命中的二元组」，保证结果页永远有可见高亮。
 */
export function highlightRanges(rawText, keyword) {
  const text = String(rawText === null || rawText === undefined ? '' : rawText);
  const kw = String(keyword === null || keyword === undefined ? '' : keyword).trim();
  if (!text || !kw) return [];
  const chars = [...kw].filter((ch) => !/\s/.test(ch));
  if (chars.length === 0) return [];

  const flexible = chars.map(escapeRegExp).join('[\\s\\u00a0\\u3000]*');
  const whole = [];
  try {
    const re = new RegExp(flexible, 'gi');
    let m;
    while ((m = re.exec(text)) !== null) {
      if (!m[0].length) {
        re.lastIndex += 1;
        continue;
      }
      whole.push([m.index, m.index + m[0].length]);
      if (whole.length >= 200) break;
    }
  } catch (_err) {
    /* 忽略非法正则 */
  }
  if (whole.length > 0) return mergeRanges(whole);

  const norm = normalizeText(kw);
  if (norm.length < 2) return [];
  const grams = [];
  for (let i = 0; i < norm.length - 1; i += 1) grams.push(norm.slice(i, i + 2));
  const parts = [];
  for (const gram of grams) {
    const pattern = [...gram].map(escapeRegExp).join('[\\s\\u00a0\\u3000]*');
    try {
      const re = new RegExp(pattern, 'gi');
      let m;
      while ((m = re.exec(text)) !== null) {
        if (!m[0].length) {
          re.lastIndex += 1;
          continue;
        }
        parts.push([m.index, m.index + m[0].length]);
        if (parts.length >= 400) break;
      }
    } catch (_err) {
      /* 忽略 */
    }
  }
  return mergeRanges(parts);
}

/** 返回已转义的 HTML 片段，命中处包 <mark>。 */
export function highlight(rawText, keyword) {
  const text = String(rawText === null || rawText === undefined ? '' : rawText);
  const ranges = highlightRanges(text, keyword);
  if (ranges.length === 0) return escapeHtml(text);
  let html = '';
  let cursor = 0;
  for (const [start, end] of ranges) {
    html += escapeHtml(text.slice(cursor, start));
    html += `<mark>${escapeHtml(text.slice(start, end))}</mark>`;
    cursor = end;
  }
  html += escapeHtml(text.slice(cursor));
  return html;
}

/** 清空子节点。 */
export function clear(node) {
  if (!node) return;
  while (node.firstChild) node.removeChild(node.firstChild);
}

/** 生成元素。 */
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child === null || child === undefined) continue;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

/** 屏幕阅读器播报（aria-live 区域）。 */
export function announce(message, options = {}) {
  const region = document.getElementById(options.regionId || 'live-region');
  if (!region) return;
  region.setAttribute('aria-live', options.assertive ? 'assertive' : 'polite');
  region.textContent = '';
  // 强制读屏重新播报同一段文本
  window.setTimeout(() => {
    region.textContent = String(message || '');
  }, 30);
}

export function formatDate(value) {
  if (!value) return '未标注';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 编者主旨小标题（独立于正文展示，避免与法定正文混排）。无 heading 返回 null。 */
function headingEl(heading) {
  const text = String(heading === null || heading === undefined ? '' : heading).trim();
  if (!text) return null;
  return el('p', { class: 'result-heading', text: `【${text}】` });
}

// 保留快照的采集来源。核对链接仅用于阅读，不能替换原始来源字段。
const retiredSource = 'https://www.tljzhengzhou.jcy.gov.cn/sitesources/zztlfy/page_pc/gzdt/flfg/article4fd7ee3b397b4f59a7fad136db8ac065.html';
function sourceMarkup(url) {
  if (url === retiredSource) {
    return 'tljzhengzhou.jcy.gov.cn（原链接已失效） · <a href="https://www.court.gov.cn/zixun/xiangqing/233181.html" rel="noopener noreferrer" target="_blank">到最高人民法院核对民法典全文</a>';
  }
  const escaped = escapeHtml(url);
  return `<a href="${escaped}" rel="noopener noreferrer" target="_blank">${escaped}</a>`;
}

/** 检索结果列表。 */
export function renderSearchResults(listEl, result) {
  if (!listEl) return;
  clear(listEl);
  const items = (result && result.results) || [];
  if (items.length === 0) {
    const li = el('li', { class: 'result-empty' });
    li.innerHTML = `<p class="empty-title">${escapeHtml((result && result.notice) || '未检索到相关条文')}</p>`;
    if (result && result.mode === 'not-found') {
      li.innerHTML += '<p class="empty-hint">条号未收录时不会渲染任何正文，避免出现伪造条文。可改用关键词检索，或核对条号写法。</p>';
    } else if (result && result.mode === 'empty') {
      li.innerHTML += '<p class="empty-hint">试试更短的关键词（如「违约金」「善意取得」），或写成「民法典 第五百七十七条」。</p>';
    }
    listEl.appendChild(li);
    return;
  }
  const keyword = (result && (result.keyword || (result.mode === 'article' ? result.query : ''))) || '';
  items.forEach((item, i) => {
    const li = el('li', { class: 'result-card' });
    const head = el('div', { class: 'result-head' });
    head.innerHTML = [
      `<span class="result-index" aria-hidden="true">${i + 1}</span>`,
      `<span class="result-law">${escapeHtml(item.law)}</span>`,
      `<span class="result-article">${escapeHtml(item.article)}</span>`,
      item.exact
        ? '<span class="badge badge-pass">条号精确命中</span>'
        : '<span class="badge">关键词召回</span>'
    ].join('');
    li.appendChild(head);

    const body = el('p', { class: 'result-text' });
    body.innerHTML = keyword ? highlight(item.text, keyword) : escapeHtml(item.text);
    const itemHeading = headingEl(item.heading);
    if (itemHeading) li.appendChild(itemHeading);
    li.appendChild(body);

    const meta = el('dl', { class: 'result-meta' });
    meta.innerHTML = [
      `<div><dt>施行日期</dt><dd>${escapeHtml(item.effectiveDate || '未标注')}</dd></div>`,
      `<div><dt>抓取时间</dt><dd>${escapeHtml(formatDate(item.fetchedAt))}</dd></div>`,
      item.source
        ? `<div class="meta-source"><dt>来源</dt><dd>${sourceMarkup(item.source)}</dd></div>`
        : '<div><dt>来源</dt><dd>未标注</dd></div>'
    ].join('');
    li.appendChild(meta);
    listEl.appendChild(li);
  });
}

/** 引用核验结果。 */
export function renderCitations(container, verifyResult, statsEl) {
  if (statsEl) {
    if (!verifyResult || verifyResult.citations.length === 0) {
      statsEl.textContent = verifyResult && verifyResult.notice ? verifyResult.notice : '未识别到法条引用';
    } else {
      statsEl.textContent = `共 ${verifyResult.stats.total} 条 / 通过 ${verifyResult.stats.pass} / 存疑 ${verifyResult.stats.doubt}`;
    }
  }
  if (!container) return;
  clear(container);
  const citations = (verifyResult && verifyResult.citations) || [];
  if (citations.length === 0) {
    const li = el('li', { class: 'result-empty' });
    li.innerHTML = `<p class="empty-title">${escapeHtml((verifyResult && verifyResult.notice) || '未识别到法条引用')}</p>`;
    container.appendChild(li);
    return;
  }
  citations.forEach((c, i) => {
    const pass = c.status === '通过';
    const li = el('li', { class: `cite-card ${pass ? 'is-pass' : 'is-doubt'}` });
    const head = el('div', { class: 'cite-head' });
    head.innerHTML = [
      `<span class="result-index" aria-hidden="true">${i + 1}</span>`,
      `<span class="cite-display">${escapeHtml(c.display)}</span>`,
      `<span class="badge ${pass ? 'badge-pass' : 'badge-doubt'}">${escapeHtml(c.status)}</span>`,
      `<span class="badge badge-detail">${escapeHtml(c.detail)}</span>`
    ].join('');
    li.appendChild(head);
    const reason = el('p', { class: 'cite-reason' });
    reason.textContent = c.reason;
    li.appendChild(reason);
    if (pass && c.record) {
      const recordHeading = headingEl(c.record.heading);
      if (recordHeading) li.appendChild(recordHeading);
      const body = el('p', { class: 'result-text' });
      body.textContent = c.record.text;
      li.appendChild(body);
    }
    container.appendChild(li);
  });
}

/** 脱敏审计列表。 */
export function renderAudit(listEl, summaryEl, entries) {
  if (summaryEl) {
    const count = Array.isArray(entries) ? entries.length : 0;
    summaryEl.textContent = count === 0 ? '审计日志：暂无记录' : `审计日志：共 ${count} 条`;
  }
  if (!listEl) return;
  clear(listEl);
  const list = Array.isArray(entries) ? entries : [];
  if (list.length === 0) {
    const li = el('li', { class: 'result-empty' });
    li.textContent = '暂无脱敏记录。执行一次脱敏后会在这里留下类型与时间。';
    listEl.appendChild(li);
    return;
  }
  list.slice(0, 50).forEach((entry) => {
    const li = el('li', { class: 'audit-item' });
    li.innerHTML = [
      `<span class="badge">${escapeHtml(entry.label || entry.type)}</span>`,
      `<span class="audit-marker">${escapeHtml(entry.marker || '')}</span>`,
      `<time class="audit-time" datetime="${escapeHtml(entry.ts || '')}">${escapeHtml(formatDate(entry.ts))}</time>`
    ].join('');
    listEl.appendChild(li);
  });
}

/** AI 单份结果卡片。 */
export function renderAiResult(container, slotLabel, res) {
  if (!container) return;
  clear(container);
  const head = el('div', { class: 'ai-head' });
  head.innerHTML = [
    `<span class="ai-slot">${escapeHtml(slotLabel)}</span>`,
    res && res.model ? `<span class="ai-model">${escapeHtml(res.model)}</span>` : '',
    res && res.ok
      ? `<span class="badge badge-pass">成功 · ${Number(res.ms) || 0}ms</span>`
      : '<span class="badge badge-doubt">失败</span>'
  ].join('');
  container.appendChild(head);
  const body = el('p', { class: 'ai-body' });
  if (res && res.ok) {
    body.textContent = res.text;
  } else {
    body.className = 'ai-body ai-error';
    body.textContent = (res && res.error) || '未执行';
  }
  container.appendChild(body);
}

/** 把 meta 填进页脚 / 关于区。 */
export function renderMeta(meta, refs) {
  const m = meta || {};
  const laws = Array.isArray(m.laws) ? m.laws : [];
  const sources = Array.isArray(m.sources) ? m.sources : [];
  const total = Number.isInteger(m.totalArticles) ? m.totalArticles : 0;
  const fetched = m.fetchedAt || '';

  if (refs.count) refs.count.textContent = total ? `${total} 条` : '加载中…';
  if (refs.date) refs.date.textContent = fetched ? formatDate(fetched) : '未标注';
  if (refs.laws) refs.laws.textContent = laws.length ? laws.join('、') : '未标注';
  if (refs.count2) refs.count2.textContent = total ? `${total} 条` : '加载中…';
  if (refs.date2) refs.date2.textContent = fetched ? formatDate(fetched) : '未标注';

  if (refs.sources) {
    clear(refs.sources);
    if (sources.length === 0) {
      refs.sources.appendChild(el('li', { text: '未标注来源' }));
    } else {
      sources.forEach((s) => {
        const li = el('li');
        const role = s.role === 'primary' ? '主源' : s.role === 'fill-missing' ? '补漏源' : (s.role || '来源');
        li.innerHTML = `<span class="src-role">${escapeHtml(role)}</span> ${sourceMarkup(s.url || '')}`;
        refs.sources.appendChild(li);
      });
    }
  }
  if (refs.flk) {
    const flk = m.flk || {};
    const parts = [];
    if (flk.zdjgName) parts.push(`制定机关：${flk.zdjgName}`);
    if (flk.gbrq) parts.push(`公布：${flk.gbrq}`);
    if (flk.sxrq) parts.push(`施行：${flk.sxrq}`);
    refs.flk.textContent = parts.length ? `官方核对（flk.npc.gov.cn）${parts.join(' · ')}` : '官方核对信息未获取';
  }
}

/** 字段级错误提示：加 aria-invalid + 可见提示。 */
export function setFieldError(input, message) {
  if (!input) return;
  const holder = input.closest('.field') || input.parentElement;
  const errorId = `${input.id}-error`;
  if (message) {
    input.setAttribute('aria-invalid', 'true');
    input.classList.add('is-invalid');
    if (holder) holder.classList.add('has-error');
    let hint = document.getElementById(errorId);
    if (!hint) {
      hint = el('p', { class: 'field-error', id: errorId });
      if (holder) holder.appendChild(hint);
    }
    hint.textContent = message;
    input.setAttribute('aria-describedby', errorId);
  } else {
    input.removeAttribute('aria-invalid');
    input.classList.remove('is-invalid');
    if (holder) holder.classList.remove('has-error');
    const hint = document.getElementById(errorId);
    if (hint) hint.remove();
  }
}

/** 清空一组字段的错误态。 */
export function clearFieldErrors(scope) {
  if (!scope) return;
  scope.querySelectorAll('.is-invalid').forEach((node) => {
    node.classList.remove('is-invalid');
    node.removeAttribute('aria-invalid');
  });
  scope.querySelectorAll('.has-error').forEach((node) => node.classList.remove('has-error'));
  scope.querySelectorAll('.field-error').forEach((node) => node.remove());
}
