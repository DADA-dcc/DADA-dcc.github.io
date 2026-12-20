#!/usr/bin/env node
/**
 * 将 space/notes.json 拆成轻量目录页与分页正文。
 *
 * 用法：node space/tools/build-notes.mjs [--check] [--pages-only]
 * 约束：Node.js 20+，仅使用内置模块；重复运行不产生内容差异。
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const flags = new Set(process.argv.slice(2));
for (const flag of flags) {
  if (!["--check", "--pages-only"].includes(flag)) throw new Error("未知参数 " + flag);
}
const checkOnly = flags.has("--check");
const SPACE = path.resolve(__dirname, "..");
const SOURCE = path.join(SPACE, "notes.json");
const ENTRY = path.join(SPACE, "notes.html");
const OUTPUT_DIR = path.join(SPACE, "notes");
const SITE = "https://xs06.is-a.dev";
const SITE_NAME = "XS 空间站";
const SPACE_URL = `${SITE}/space/`;
const WEBSITE_ID = `${SPACE_URL}#website`;
const AUTHOR_ID = `${SPACE_URL}#author`;
const OG_IMAGE = `${SITE}/space/assets/og-cover.png`;
const DATE_PUBLISHED = "2026-11-10T00:00:00+08:00";
const DATE_MODIFIED = "2026-12-15T00:00:00+08:00";
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; "
  + "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com; "
  + "img-src 'self' data:; connect-src 'self' https://cloudflareinsights.com; "
  + "base-uri 'self'; form-action 'self'";
const ENTRY_NAME = "法考总纲";
const ENTRY_DESCRIPTION =
  "法考总纲与 Gemini 法考推送对话存档，按日期整理，纯静态可分享。";
const ENTRY_TITLE = `${ENTRY_NAME} · ${SITE_NAME}`;
const PAGE_LIMIT = 70 * 1024;
// 渲染后完整页面上限略宽于拆分阈值，给 CSP/JSON-LD 等公共头部留出余量。
const RENDER_LIMIT = 72 * 1024;
const PACK_LIMIT = 64 * 1024;
const SPLIT_TARGET = 60 * 1024;
const ENTRY_LIMIT = 100 * 1024;

// 保留原页面样式，只追加入口目录、面包屑与分页导航所需规则。
const CSS = "body{margin:0;background:#0b0f14;color:#e7eef7;"
  + "font-family:-apple-system,\"PingFang SC\",system-ui,sans-serif;padding:14px}"
  + ".hd{font-size:18px;font-weight:800;margin:6px 0 10px;color:#49e6ff}"
  + ".sub{color:#7f97b5;font-size:13px;margin-bottom:10px}"
  + ".card{background:#111823;border:1px solid #22304a;border-radius:12px;"
  + "padding:10px 12px;margin:10px 0}"
  + "summary{cursor:pointer;font-weight:700;color:#cfe8ff;line-height:1.5}"
  + "pre{white-space:pre-wrap;word-break:break-word;font-family:inherit;"
  + "color:#c7d3e3;font-size:14px;line-height:1.75;margin:10px 0 0}"
  + "a{color:#49e6ff;text-decoration:none}a:hover{text-decoration:underline}"
  + "h2{font-size:16px;line-height:1.5;margin:0 0 8px;color:#cfe8ff}"
  + ".toc,.toc ul{list-style:none;padding:0;margin:0}"
  + ".toc>li+li{border-top:1px solid #22304a;margin-top:10px;padding-top:10px}"
  + ".toc ul{margin-top:4px}.toc li li{margin:6px 0}"
  + ".page,.crumb{color:#7f97b5;font-size:13px}"
  + ".toc p{color:#7f97b5;font-size:13px;line-height:1.6;margin:2px 0 0}"
  + ".crumb{margin:6px 0 10px;line-height:1.6}"
  + ".pager{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;"
  + "margin:16px 0;font-size:14px}"
  + ".card section+section{border-top:1px solid #22304a;margin-top:16px;padding-top:6px}";

// Apply navigation affordances to detail pages independently of the index.
const PAGE_CSS = CSS
  + ".crumb a,.pager a,.sub a{display:inline-flex;align-items:center;min-height:44px;"
  + "text-decoration:underline;text-underline-offset:3px}"
  + ".pager a{padding:0 6px;border-radius:6px}"
  + "a:focus-visible{outline:2px solid #49e6ff;outline-offset:2px}";

const bytes = (value) => Buffer.byteLength(value, "utf8");
const hash = (value) => createHash("sha256").update(value, "utf8").digest("hex");
const escapeHtml = (value) => value
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll("\"", "&quot;");
const escAttr = (value) => escapeHtml(String(value)).replaceAll("'", "&#39;");
const serializeJsonLd = (value) => JSON.stringify(value).replace(/</g, "\\u003c");
const escapedBytes = (value) => bytes(escapeHtml(value));
const kib = (value) => `${(value / 1024).toFixed(2)} KiB`;

function readNotes() {
  const notes = JSON.parse(fs.readFileSync(SOURCE, "utf8"));
  if (!Array.isArray(notes) || !notes.length) throw new Error("notes.json 必须是非空数组");
  const ids = new Set();
  for (const note of notes) {
    if (!note || !/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(note.id || "")) {
      throw new Error(`无效分组 id: ${note?.id || "(空)"}`);
    }
    if (ids.has(note.id)) throw new Error(`重复分组 id: ${note.id}`);
    if (typeof note.title !== "string" || !note.title.trim()) {
      throw new Error(`${note.id} 缺少标题`);
    }
    if (typeof note.body !== "string" || !note.body) {
      throw new Error(`${note.id} 缺少正文`);
    }
    ids.add(note.id);
  }
  return notes;
}

function makeSection(note, title, raw) {
  return {
    title,
    raw,
    id: `s-${hash(`${note.id}\n${title}`).slice(0, 16)}`,
    bytes: escapedBytes(raw),
  };
}

function splitNaturalSections(note) {
  // 仅把整行的日期/推送标记视为边界，题目中的【民法单选】等不会误切。
  const marker = /^【[^】\r\n]*(?:\d{1,2}月\d{1,2}日|推送)[^】\r\n]*】[ \t]*\r?$/gm;
  const matches = [...note.body.matchAll(marker)];
  if (!matches.length) return [makeSection(note, note.title, note.body)];

  const sections = [];
  const firstMarker = matches[0].index;
  const hasPreface = note.body.slice(0, firstMarker).trim().length > 0;
  if (hasPreface) {
    sections.push(makeSection(
      note,
      `${note.title} · 前言`,
      note.body.slice(0, firstMarker),
    ));
  }

  matches.forEach((match, index) => {
    // 第一处标记前的纯空白归入第一节，保证正文逐字保留。
    const start = index === 0 && !hasPreface ? 0 : match.index;
    const end = index + 1 < matches.length ? matches[index + 1].index : note.body.length;
    sections.push(makeSection(note, match[0].trim(), note.body.slice(start, end)));
  });

  if (sections.map((section) => section.raw).join("") !== note.body) {
    throw new Error(`${note.id} 自然分节后正文不一致`);
  }
  return sections;
}

function blankLineBlocks(raw) {
  // 分隔空白留在前一块，所有块重新拼接后与原文完全相同。
  const boundary = /\r?\n[ \t]*\r?\n(?:[ \t]*\r?\n)*/g;
  const blocks = [];
  let start = 0;
  for (const match of raw.matchAll(boundary)) {
    const end = match.index + match[0].length;
    blocks.push(raw.slice(start, end));
    start = end;
  }
  blocks.push(raw.slice(start));
  return blocks.filter((block) => block.length > 0);
}

function splitOversizeSection(note, section) {
  if (section.bytes <= PAGE_LIMIT) {
    return [{ ...section, continuation: false, key: section.id }];
  }

  const blocks = blankLineBlocks(section.raw);
  const chunks = [];
  let current = "";
  for (const block of blocks) {
    if (current && escapedBytes(current + block) > SPLIT_TARGET) {
      chunks.push(current);
      current = block;
    } else {
      current += block;
    }
    if (escapedBytes(current) > PAGE_LIMIT) {
      throw new Error(`${note.id} / ${section.title} 的单个空行块超过 70 KiB，无法继续安全拆分`);
    }
  }
  if (current) chunks.push(current);
  if (chunks.length < 2 || chunks.join("") !== section.raw) {
    throw new Error(`${note.id} / ${section.title} 空行拆分失败`);
  }

  return chunks.map((raw, index) => {
    const firstParagraph = (raw.trim().split(/\r?\n[ \t]*\r?\n/, 1)[0] || raw.slice(0, 256));
    return {
      ...section,
      raw,
      bytes: escapedBytes(raw),
      continuation: index > 0,
      // 续页文件名取自稳定小节 id 与首个段落，而非页码。
      key: index === 0 ? section.id : `${section.id}-${hash(`${section.title}\n${firstParagraph}`).slice(0, 10)}`,
    };
  });
}

function packPages(note, fragments) {
  const groups = [];
  let current = [];
  let currentBytes = 0;
  for (const fragment of fragments) {
    if (current.length && currentBytes + fragment.bytes > PACK_LIMIT) {
      groups.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(fragment);
    currentBytes += fragment.bytes;
  }
  if (current.length) groups.push(current);

  return groups.map((items) => ({
    note,
    fragments: items,
    file: `${note.id}-${items[0].key}.html`,
    bodyBytes: items.reduce((total, item) => total + item.bytes, 0),
  }));
}

function fragmentTitle(fragment) {
  return fragment.continuation ? `${fragment.title}（续）` : fragment.title;
}

function summarize(fragment) {
  let text = fragment.raw;
  const titleAt = text.indexOf(fragment.title);
  if (titleAt >= 0 && !text.slice(0, titleAt).trim()) text = text.slice(titleAt + fragment.title.length);
  const chars = [...text.trim().replace(/\s+/g, " ")];
  if (!chars.length) return "正文见本页。";
  return chars.slice(0, 120).join("") + (chars.length > 120 ? "…" : "");
}

function pageDescription(page) {
  return `${page.note.title}：${page.fragments.map(fragmentTitle).join("、")}。`;
}

function pageTitle(page, pageNumber) {
  return pageNumber > 1 ? `${page.note.title} · 第 ${pageNumber} 页` : page.note.title;
}

function metaName(name, content) {
  return `<meta name="${escAttr(name)}" content="${escAttr(content)}">`;
}

function metaProperty(property, content) {
  return `<meta property="${escAttr(property)}" content="${escAttr(content)}">`;
}

function siteEntities() {
  return [
    {
      "@type": "WebSite",
      "@id": WEBSITE_ID,
      url: SPACE_URL,
      name: SITE_NAME,
      inLanguage: "zh-CN",
    },
    {
      "@type": "Organization",
      "@id": AUTHOR_ID,
      url: SPACE_URL,
      name: SITE_NAME,
    },
  ];
}

function articleJsonLd(title, description, canonical) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      ...siteEntities(),
      {
        "@type": "BlogPosting",
        "@id": `${canonical}#article`,
        url: canonical,
        mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
        headline: title,
        description,
        image: OG_IMAGE,
        datePublished: DATE_PUBLISHED,
        dateModified: DATE_MODIFIED,
        author: { "@id": AUTHOR_ID },
        publisher: { "@id": AUTHOR_ID },
        isPartOf: { "@id": WEBSITE_ID },
        inLanguage: "zh-CN",
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${canonical}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: SITE_NAME, item: SPACE_URL },
          { "@type": "ListItem", position: 2, name: "笔记", item: `${SITE}/space/notes.html` },
          { "@type": "ListItem", position: 3, name: title },
        ],
      },
    ],
  };
}

function entryJsonLd(pages, pagesByNote, canonical) {
  const itemListId = `${canonical}#itemlist`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      ...siteEntities(),
      {
        "@type": "CollectionPage",
        "@id": canonical,
        url: canonical,
        name: ENTRY_NAME,
        description: ENTRY_DESCRIPTION,
        image: OG_IMAGE,
        isPartOf: { "@id": WEBSITE_ID },
        inLanguage: "zh-CN",
        mainEntity: { "@id": itemListId },
      },
      {
        "@type": "ItemList",
        "@id": itemListId,
        name: "法考笔记列表",
        numberOfItems: pages.length,
        itemListElement: pages.map((page, index) => {
          const groupPages = pagesByNote.get(page.note.id);
          return {
            "@type": "ListItem",
            position: index + 1,
            url: `${SITE}/space/notes/${page.file}`,
            name: pageTitle(page, groupPages.indexOf(page) + 1),
          };
        }),
      },
    ],
  };
}

function renderSeoHead({ title, description, canonical, ogType, structuredData }) {
  const imageAlt = `${SITE_NAME}笔记封面`;
  return [
    `<meta http-equiv="Content-Security-Policy" content="${escAttr(CSP)}">`,
    metaName("robots", "index,follow,max-image-preview:large"),
    metaName("theme-color", "#05070f"),
    metaName("referrer", "strict-origin-when-cross-origin"),
    metaName("color-scheme", "dark light"),
    metaName("description", description),
    `<link rel="canonical" href="${escAttr(canonical)}">`,
    metaProperty("og:site_name", SITE_NAME),
    metaProperty("og:locale", "zh_CN"),
    metaProperty("og:type", ogType),
    metaProperty("og:title", title),
    metaProperty("og:description", description),
    metaProperty("og:url", canonical),
    metaProperty("og:image", OG_IMAGE),
    metaProperty("og:image:width", "1200"),
    metaProperty("og:image:height", "630"),
    metaProperty("og:image:type", "image/png"),
    metaProperty("og:image:alt", imageAlt),
    metaName("twitter:card", "summary_large_image"),
    metaName("twitter:title", title),
    metaName("twitter:description", description),
    metaName("twitter:image", OG_IMAGE),
    metaName("twitter:image:alt", imageAlt),
    `<script type="application/ld+json">${serializeJsonLd(structuredData)}</script>`,
  ];
}

function renderPage(page, previous, next, pageNumber) {
  const { note } = page;
  const title = pageTitle(page, pageNumber);
  const description = pageDescription(page);
  const canonical = `${SITE}/space/notes/${page.file}`;
  const previousLink = previous
    ? `<a rel="prev" href="${previous.file}">← 上一页</a>`
    : "<span></span>";
  const nextLink = next
    ? `<a rel="next" href="${next.file}">下一页 →</a>`
    : "<span></span>";
  const sections = page.fragments.map((fragment) => (
    `<section id="${fragment.key}"><pre>${escapeHtml(fragment.raw)}</pre></section>`
  )).join("\n");

  return [
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    ...renderSeoHead({
      title,
      description,
      canonical,
      ogType: "article",
      structuredData: articleJsonLd(title, description, canonical),
    }),
    `<title>${escapeHtml(`${title} · ${SITE_NAME}`)}</title>`,
    `<style>${PAGE_CSS}</style></head><body><main>`,
    '<nav class="crumb" aria-label="面包屑"><a href="../notes.html">法考总纲</a>',
    '<span aria-hidden="true"> / </span>',
    `<span>${escapeHtml(note.title)}</span></nav>`,
    `<h1 class="hd">${escapeHtml(note.title)}</h1>`,
    '<div class="sub">按日期与推送标记分节 · 正文直接展开</div>',
    `<article class="card">${sections}</article>`,
    `<nav class="pager" aria-label="分页导航">${previousLink}`,
    `<a href="../notes.html">返回目录</a>${nextLink}</nav>`,
    '<p class="sub" style="margin-top:18px">',
    '<a href="../" style="color:#49e6ff">← 返回空间站</a></p>',
    '</main></body></html>\n',
  ].join("");
}

function renderEntry(notes, pagesByNote, anchorMap, pages) {
  const canonical = `${SITE}/space/notes.html`;
  const groups = notes.map((note) => {
    const notePages = pagesByNote.get(note.id);
    const pageItems = notePages.map((page, index) => {
      const links = page.fragments.map((fragment) => {
        const href = `notes/${page.file}#${fragment.key}`;
        return `<li><a href="${href}">${escapeHtml(fragmentTitle(fragment))}</a>`
          + `<p>${escapeHtml(summarize(fragment))}</p></li>`;
      }).join("");
      return `<li><span class="page">第 ${index + 1} / ${notePages.length} 页</span>`
        + `<ul>${links}</ul></li>`;
    }).join("");
    const title = escapeHtml(note.title);
    return `<section class="card" id="${note.id}"><h2>`
      + `<a href="notes/${notePages[0].file}">${title}</a></h2>`
      + `<ol class="toc">${pageItems}</ol></section>`;
  }).join("\n");
  const redirectTable = JSON.stringify(anchorMap);
  const script = `<script>const N=${redirectTable};function H(){let h;`
    + "try{h=decodeURIComponent(location.hash.slice(1))}catch{return}"
    + "if(N[h])location.replace(N[h])}addEventListener(\"hashchange\",H);H()</script>";

  return [
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    ...renderSeoHead({
      title: ENTRY_NAME,
      description: ENTRY_DESCRIPTION,
      canonical,
      ogType: "website",
      structuredData: entryJsonLd(pages, pagesByNote, canonical),
    }),
    `<title>${ENTRY_TITLE}</title><style>${CSS}</style>${script}</head>`,
    '<body><main><h1 class="hd">📚 法考总纲 · XS 空间站</h1>',
    '<div class="sub">按日期顺序整理 · 点击标题阅读</div>',
    groups,
    '<p class="sub" style="margin-top:18px">',
    '<a href="./" style="color:#49e6ff">← 返回空间站</a></p>',
    '</main></body></html>\n',
  ].join("");
}

function writeIfChanged(file, content) {
  if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === content) return false;
  if (checkOnly) {
    console.error("待重新生成", path.relative(SPACE, file));
    process.exitCode = 1;
    return true;
  }
  fs.writeFileSync(file, content, "utf8");
  return true;
}

const notes = readNotes();
const pagesByNote = new Map();
const allPages = [];
const allFiles = new Set();
const sectionIds = new Set();
const anchorMap = {};

for (const note of notes) {
  const sections = splitNaturalSections(note);
  const fragments = sections.flatMap((section) => splitOversizeSection(note, section));
  if (fragments.map((fragment) => fragment.raw).join("") !== note.body) {
    throw new Error(`${note.id} 分页后正文不一致`);
  }
  for (const fragment of fragments) {
    if (sectionIds.has(fragment.key)) throw new Error(`小节锚点冲突: ${fragment.key}`);
    sectionIds.add(fragment.key);
  }

  const pages = packPages(note, fragments);
  for (const page of pages) {
    if (allFiles.has(page.file)) throw new Error(`分页文件名冲突: ${page.file}`);
    allFiles.add(page.file);
    allPages.push(page);
  }
  pagesByNote.set(note.id, pages);
  if (anchorMap[note.id]) throw new Error(`目录锚点冲突: ${note.id}`);
  anchorMap[note.id] = `notes/${pages[0].file}`;
  for (const page of pages) {
    for (const fragment of page.fragments) {
      anchorMap[fragment.key] = `notes/${page.file}#${fragment.key}`;
    }
  }
}

if (!checkOnly) fs.mkdirSync(OUTPUT_DIR, { recursive: true });
let changed = 0;
for (let index = 0; index < allPages.length; index++) {
  const page = allPages[index];
  // 上一页/下一页只在同组内导航。
  const groupPages = pagesByNote.get(page.note.id);
  const groupIndex = groupPages.indexOf(page);
  const html = renderPage(
    page,
    groupPages[groupIndex - 1],
    groupPages[groupIndex + 1],
    groupIndex + 1,
  );
  const size = bytes(html);
  if (size > RENDER_LIMIT) {
    throw new Error(`${page.file} 完整页面 ${kib(size)}，超过 ${RENDER_LIMIT / 1024} KiB`);
  }
  changed += Number(writeIfChanged(path.join(OUTPUT_DIR, page.file), html));
  console.log(`${page.file}: ${kib(size)}，正文转义 ${kib(page.bodyBytes)}`);
}

const entry = renderEntry(notes, pagesByNote, anchorMap, allPages);
const entrySize = bytes(entry);
if (entrySize > ENTRY_LIMIT) throw new Error(`notes.html ${kib(entrySize)}，超过 100 KiB`);
if (!flags.has("--pages-only")) changed += Number(writeIfChanged(ENTRY, entry));
console.log(`notes.html: ${kib(entrySize)}；${notes.length} 组，${allPages.length} 个子页面，${sectionIds.size} 个稳定小节锚点`);
if (checkOnly) console.log(`笔记检查完成，${changed} 个文件有差异`);
else console.log(changed ? `✅ 构建完成，更新 ${changed} 个文件` : "✅ 构建完成，所有文件均已是最新");
