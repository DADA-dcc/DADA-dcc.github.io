#!/usr/bin/env python3
"""T206 P0-3 mecha GLB 门禁：对 _site 跑（data-glb-src / data-glb-bytes / glTF / extensions）。"""
import json
import struct
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ALLOWED = {"EXT_meshopt_compression", "EXT_texture_webp", "KHR_mesh_quantization"}
BANNED = {"KHR_draco_mesh_compression", "KHR_texture_basisu"}


class GlbAttrs(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hits = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if "data-glb-src" in a:
            self.hits.append((a.get("data-glb-src"), a.get("data-glb-bytes")))


def check_one(site, page, src, raw):
    p = unquote(urlsplit(src).path)
    t = (site / p.lstrip("/")) if p.startswith("/") else (page.parent / p).resolve()
    try:
        t = t.resolve()
        inside = t == site or site in t.parents
    except OSError:
        return f"data-glb-src 指向路径无法解析: {src}"
    if not inside:
        return f"data-glb-src 逃出 _site: {src}"
    if not t.is_file():
        return f"数据目录下无此文件: {src}"
    if raw is None or not str(raw).strip().isdigit():
        return f"data-glb-bytes 非数字: {raw!r}"
    size = t.stat().st_size
    if size != int(raw):
        return f"size mismatch: actual={size} data-glb-bytes={raw}"
    data = t.read_bytes()
    if data[:4] != b"glTF":
        return f"magic != glTF: {data[:4].hex()}"
    try:
        jl, jt = struct.unpack_from("<I4s", data, 12)
        if jt != b"JSON":
            return "GLB 第一个 chunk 不是 JSON"
        doc = json.loads(data[20:20 + jl].decode("utf-8"))
    except (struct.error, ValueError) as exc:
        return f"GLB JSON chunk 无法解析: {exc}"
    for x in doc.get("extensionsRequired") or []:
        if x in BANNED:
            return f"banned extension: {x}"
        if x not in ALLOWED and not x.startswith("KHR_materials_"):
            return f"不允许的 extensionsRequired: {x}"
    for x in doc.get("extensionsUsed") or []:
        if x in BANNED:
            return f"banned extension: {x}"
    return None


def main():
    if len(sys.argv) < 2:
        print("usage: check_mecha.py <site-root>", file=sys.stderr)
        return 2
    site = Path(sys.argv[1]).resolve()
    fails = []
    seen = 0
    for page in sorted(site.rglob("*.html")):
        parser = GlbAttrs()
        parser.feed(page.read_text(encoding="utf-8", errors="replace"))
        parser.close()
        for src, raw in parser.hits:
            seen += 1
            err = check_one(site, page, src, raw)
            if err:
                fails.append(f"{page.relative_to(site).as_posix()}: {err}")
    if seen == 0:
        fails.append("no data-glb-src in _site (删了属性也要拦)")
    for f in fails:
        print("FAIL:", f)
    print(f"check_mecha: {'OK' if not fails else 'FAIL'} ({seen} data-glb-src)")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
