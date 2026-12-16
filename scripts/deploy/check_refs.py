#!/usr/bin/env python3
"""检查 Pages 产物中的站内静态引用是否完整。"""

import argparse
from functools import lru_cache
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import posixpath
import re
import sys
from urllib.parse import unquote, urljoin, urlsplit
import xml.etree.ElementTree as ET

SITE_HOST = "xs06.is-a.dev"
IGNORED_SCHEMES = ("mailto:", "tel:", "javascript:", "data:", "blob:", "about:")
CSS_URL_RE = re.compile(r"\burl\(\s*(['\"]?)(.*?)\1\s*\)", re.I | re.S)
CSS_IMPORT_RE = re.compile(r"@import\s+(?!url\()\s*(['\"])(.*?)\1", re.I)
JS_CALL_RE = re.compile(
    r"(?:\bimport\s*\(\s*|\bnew\s+Worker\s*\(\s*"
    r"|\bserviceWorker\.register\s*\(\s*|\bfetch\s*\(\s*)"
    r"(['\"])([^'\"\r\n]+)\1"
)
JS_IMPORT_RE = re.compile(r"\bimport\s*(['\"])([^'\"\r\n]+)\1")
JS_FROM_RE = re.compile(
    r"\b(?:import|export)\s*[\w$*{}\s,]+\s*from\s*(['\"])([^'\"\r\n]+)\1"
)
STRING_RE = re.compile(r"(['\"])(.*?)\1", re.S)


@lru_cache(maxsize=None)
def glob_regex(pattern):
    parts = []
    index = 0
    while index < len(pattern):
        char = pattern[index]
        if char == "*":
            if index + 1 < len(pattern) and pattern[index + 1] == "*":
                index += 2
                if index < len(pattern) and pattern[index] == "/":
                    parts.append("(?:.*/)?")
                    index += 1
                else:
                    parts.append(".*")
                continue
            parts.append("[^/]*")
        elif char == "?":
            parts.append("[^/]")
        else:
            parts.append(re.escape(char))
        index += 1
    return re.compile("^" + "".join(parts) + "$")


def matches(path, patterns):
    return any(glob_regex(pattern).fullmatch(path) for pattern in patterns)


class PageParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.refs = []

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        for name in ("href", "src", "poster", "action", "data-glb-src"):
            value = values.get(name)
            if value:
                self.refs.append(value)
        srcset = values.get("srcset")
        if srcset and not srcset.lstrip().lower().startswith("data:"):
            for candidate in srcset.split(","):
                url = candidate.strip().split()
                if url:
                    self.refs.append(url[0])
        if tag.lower() == "meta":
            key = (values.get("property") or values.get("name") or "").lower()
            if key in {"og:image", "og:image:secure_url", "twitter:image"} and values.get("content"):
                self.refs.append(values["content"])


def extract_css(text):
    refs = [match.group(2).strip() for match in CSS_URL_RE.finditer(text)]
    refs.extend(match.group(2).strip() for match in CSS_IMPORT_RE.finditer(text))
    return refs


def extract_js(text, is_sw=False):
    refs = [match.group(2) for match in JS_CALL_RE.finditer(text)]
    refs.extend(match.group(2) for match in JS_IMPORT_RE.finditer(text))
    refs.extend(match.group(2) for match in JS_FROM_RE.finditer(text))
    if not is_sw:
        return refs

    constants = {
        match.group(1): match.group(3)
        for match in re.finditer(
            r"\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(['\"])(.*?)\2",
            text,
            re.S,
        )
    }
    arrays = list(re.finditer(
        r"\b(?:const|let|var)\s+(?:PRECACHE|CORE_ASSETS|VENDOR_ASSETS)\s*=\s*\[([\s\S]*?)\]",
        text,
    ))
    arrays.extend(re.finditer(r"\.\s*addAll\s*\(\s*\[([\s\S]*?)\]\s*\)", text))
    for array in arrays:
        for item in array.group(1).split(","):
            item = item.strip()
            literal = STRING_RE.fullmatch(item)
            if literal:
                refs.append(literal.group(2))
            elif item in constants:
                refs.append(constants[item])
    return refs


def walk_values(value, key):
    if isinstance(value, dict):
        if key in value and isinstance(value[key], str):
            yield value[key]
        for child in value.values():
            yield from walk_values(child, key)
    elif isinstance(value, list):
        for child in value:
            yield from walk_values(child, key)


def extract_json(text, source):
    value = json.loads(text)
    name = posixpath.basename(source)
    refs = []
    if isinstance(value, dict) and (name.endswith(".webmanifest") or name == "manifest.json"):
        refs.extend(item.get("src", "") for item in value.get("icons", []) if isinstance(item, dict))
        refs.extend(item.get("src", "") for item in value.get("screenshots", []) if isinstance(item, dict))
        refs.extend(str(value.get(key, "")) for key in ("start_url", "scope"))
    if name.startswith("search") and name.endswith(".json"):
        refs.extend(walk_values(value, "u"))
    return [ref for ref in refs if ref]


def extract_xml(text):
    root = ET.fromstring(text)
    refs = []
    for element in root.iter():
        tag = element.tag.rsplit("}", 1)[-1].lower()
        if tag in {"loc", "u"} and element.text:
            refs.append(element.text.strip())
        if tag == "link" and element.get("href"):
            refs.append(element.get("href"))
    return refs


def extract_refs(source, text):
    suffix = posixpath.splitext(source)[1].lower()
    name = posixpath.basename(source)
    if suffix == ".html":
        parser = PageParser()
        parser.feed(text)
        parser.close()
        refs = list(parser.refs)
        without_comments = re.sub(r"<!--[\s\S]*?-->", "", text)
        for match in re.finditer(r"<style\b[^>]*>([\s\S]*?)</style>", without_comments, re.I):
            refs.extend(extract_css(match.group(1)))
        for match in re.finditer(r"<script\b[^>]*>([\s\S]*?)</script>", without_comments, re.I):
            refs.extend(extract_js(match.group(1)))
        return refs
    if suffix == ".css":
        return extract_css(text)
    if suffix in {".js", ".mjs"}:
        return extract_js(text, is_sw=name == "sw.js")
    if suffix == ".webmanifest" or name == "manifest.json" or (
        name.startswith("search") and suffix == ".json"
    ):
        return extract_json(text, source)
    if name in {"sitemap.xml", "feed.xml"}:
        return extract_xml(text)
    return []


def resolve_ref(source, raw):
    raw = raw.strip()
    if not raw or raw.startswith("#") or raw.lower().startswith(IGNORED_SCHEMES):
        return None
    parts = urlsplit(raw)
    if parts.scheme and parts.scheme.lower() not in {"http", "https"}:
        return None
    if parts.netloc and (parts.hostname or "").lower() != SITE_HOST:
        return None
    if parts.scheme and not parts.netloc:
        return None
    path = parts.path
    if not path:
        return None
    if path.lower().startswith("/cdn-cgi/"):
        return None
    trailing = path.endswith("/")
    if not path.startswith("/"):
        base = "/" + posixpath.dirname(source) + "/"
        path = urljoin(base, path)
    if re.search(r"%(?![0-9A-Fa-f]{2})", path):
        raise ValueError("URL 百分号编码无效")
    decoded = unquote(path, encoding="utf-8", errors="strict")
    if "\0" in decoded:
        raise ValueError("URL 含空字符")
    normalized = posixpath.normpath("/" + decoded.lstrip("/"))
    target = normalized.lstrip("/")
    if trailing or not target:
        target = posixpath.join(target, "index.html") if target else "index.html"
    return target


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root")
    parser.add_argument("allow")
    args = parser.parse_args()
    root = Path(args.root).resolve()
    if not root.is_dir():
        print(f"FAIL: 产物目录不存在：{root}")
        return 1
    allow = []
    for raw in Path(args.allow).read_text(encoding="utf-8-sig").splitlines():
        line = raw.strip()
        if line and not line.startswith("#"):
            allow.append(line if line.startswith("/") else "/" + line)

    files = sorted(
        path.relative_to(root).as_posix()
        for path in root.rglob("*")
        if path.is_file()
    )
    file_set = set(files)
    failures = []
    checked = 0
    sources = 0
    for source in files:
        suffix = posixpath.splitext(source)[1].lower()
        name = posixpath.basename(source)
        if suffix not in {".html", ".css", ".js", ".mjs", ".json", ".webmanifest", ".xml"}:
            continue
        try:
            text = (root / source).read_text(encoding="utf-8")
            refs = extract_refs(source, text)
        except (OSError, UnicodeError, ValueError, ET.ParseError, json.JSONDecodeError) as error:
            failures.append(f"{source}（解析失败：{error}）")
            continue
        if refs:
            sources += 1
        for raw in dict.fromkeys(refs):
            try:
                target = resolve_ref(source, raw)
            except (ValueError, UnicodeError) as error:
                failures.append(f"{source} -> {raw}（{error}）")
                continue
            if target is None or matches("/" + target, allow):
                continue
            checked += 1
            if target not in file_set and target + "/index.html" not in file_set:
                failures.append(f"{source} -> /{target}")

    for failure in failures:
        print(f"FAIL: {failure}")
    print(
        f"检查 {sources} 个引用方文件、{checked} 条站内引用："
        f"{len(failures)} FAIL，产物共 {len(files)} 个文件"
    )
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
