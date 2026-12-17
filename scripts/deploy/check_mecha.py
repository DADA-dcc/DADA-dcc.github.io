#!/usr/bin/env python3
"""T206 P0-3 mecha GLB 门禁：对 _site 跑（data-glb-src / data-glb-bytes / glTF / extensions）。

R4 起：GLB 的 extensionsUsed/Required 含 EXT_meshopt_compression 时，还要联动校验页面已接
setMeshoptDecoder( + meshopt_decoder.module.js 文件存在 + 页面若有 CSP meta 则放行 wasm / blob。
"""
import json
import hashlib
import re
import struct
import sys
from html.parser import HTMLParser

# R4 起：GLB 字节预算 = T206 §9.2「基线 1,475,188 B × 50%」。
GLB_BUDGET_BYTES = 737594
# R4.2 起：旧 GLB 是回滚与「WASM 不可用」回退资产（T206 §5.5：R5 之前不得删）。
OLD_GLB_REL = "space/mecha/mecha_hero_opt.glb"
OLD_GLB_BYTES = 1475188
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
    # R4.1：字节预算（T206 §9.2，基线 1,475,188 × 50%）。先于内容检查。
    if size > GLB_BUDGET_BYTES:
        return f"size over budget: {size} > {GLB_BUDGET_BYTES}"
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
    # R4.1：文件名 hash8 必须等于文件 sha256 前 8 位（防改名/换文件不同步）。
    # 放在内容检查之后，避免坏 magic/Draco 等改字节的负例先命中 hash8。
    m = re.search(r"\.([0-9a-f]{8})\.glb$", t.name)
    if not m:
        return f"filename hash8 missing: {t.name}"
    if m.group(1) != hashlib.sha256(data).hexdigest()[:8]:
        return f"hash8 mismatch: name={t.name} sha256={hashlib.sha256(data).hexdigest()[:8]}"
    exts = set(doc.get("extensionsUsed") or []) | set(doc.get("extensionsRequired") or [])
    if "EXT_meshopt_compression" in exts:
        return check_meshopt_linkage(site, page)
    return None


class CspMetas(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.contents = []

    def handle_starttag(self, tag, attrs):
        if tag.lower() != "meta":
            return
        a = {k.lower(): (v or "") for k, v in attrs}
        if a.get("http-equiv", "").strip().lower() == "content-security-policy":
            self.contents.append(a.get("content", ""))


def check_meshopt_linkage(site, page):
    """GLB 用了 EXT_meshopt_compression → 页面必须真的接上 meshopt 解码器（防假绿）。"""
    html = page.read_text(encoding="utf-8", errors="replace")
    if "setMeshoptDecoder(" not in html:
        return "meshopt linkage: page 无 setMeshoptDecoder( 调用"
    if "meshopt_decoder.module.js" not in html:
        return "meshopt linkage: page 未引用 meshopt_decoder.module.js"
    m = re.search(r"""['"]([^'"]*meshopt_decoder\.module\.js)['"]""", html)
    if not m:
        return "meshopt linkage: 无法解析 meshopt_decoder.module.js 路径"
    target = (page.parent / m.group(1)).resolve()
    try:
        inside = target == site or site in target.parents
    except OSError:
        return f"meshopt linkage: decoder 路径无法解析: {m.group(1)}"
    if not inside:
        return f"meshopt linkage: decoder 逃出 _site: {m.group(1)}"
    if not target.is_file():
        return f"meshopt linkage: decoder 文件不存在: {m.group(1)}"
    if not target.stat().st_size:
        return f"meshopt linkage: decoder 文件为空: {m.group(1)}"

    # 页面有 enforced CSP meta 时必须放行 wasm / blob；没有 meta（当前分支 A 无 CSP）不强制。
    csp_parser = CspMetas()
    csp_parser.feed(html)
    csp_parser.close()
    for content in csp_parser.contents:
        directives = {}
        for part in content.split(";"):
            bits = part.split()
            if bits:
                directives.setdefault(bits[0].lower(), " ".join(bits[1:]).lower())
        script_src = directives.get("script-src", directives.get("default-src", ""))
        if "'wasm-unsafe-eval'" not in script_src or "'unsafe-eval'" in script_src:
            return "meshopt linkage: CSP script-src 未放行 'wasm-unsafe-eval'（或含 'unsafe-eval'）"
        for name in ("img-src", "connect-src"):
            if "blob:" not in directives.get(name, directives.get("default-src", "")):
                return f"meshopt linkage: CSP {name} 未放行 blob:"

    if not csp_parser.contents:
        # 无 enforced meta（当前 mecha 走分支 A）：核对候选策略文件仍放行 wasm。
        policy = Path(__file__).resolve().parents[2] / "ops" / "csp" / "policy-webgl.txt"
        if policy.is_file() and "'wasm-unsafe-eval'" not in policy.read_text(encoding="utf-8"):
            return "meshopt linkage: policy-webgl.txt 未含 'wasm-unsafe-eval'"
    return None


def check_old_glb(site: Path) -> list[str]:
    """R4.2：旧 GLB 是回滚 / 无 WASM 回退资产——存在、字节、真·非 meshopt；
    并对账 viewer.html 的回退常量与接线（preflight/onFallback）。R5 删除时须同提交删：旧 GLB + 本守卫 + viewer 回退逻辑。"""
    fails = []
    old = site / OLD_GLB_REL
    if not old.is_file():
        fails.append(f"old GLB missing: {OLD_GLB_REL}（回滚/无 WASM 回退资产，R5 前不得删）")
        return fails
    if old.stat().st_size != OLD_GLB_BYTES:
        fails.append(f"old GLB size mismatch: actual={old.stat().st_size} expected={OLD_GLB_BYTES}")
    data = old.read_bytes()
    if data[:4] != b"glTF":
        fails.append("old GLB magic: 前 4 字节不是 glTF")
    else:
        # R4.2e：解析 GLB JSON chunk 看 extensionsRequired（比扫字节准；旧 GLB 不能依赖任何解码器）
        try:
            jl, jt = struct.unpack_from("<I4s", data, 12)
            if jt != b"JSON":
                fails.append("old GLB: 第一个 chunk 不是 JSON")
            else:
                doc = json.loads(data[20:20 + jl].decode("utf-8"))
                required = set(doc.get("extensionsRequired") or [])
                for x in sorted(required):
                    if x in ("EXT_meshopt_compression", "KHR_draco_mesh_compression", "KHR_texture_basisu", "KHR_meshopt_compression"):
                        fails.append(f"old GLB extensionsRequired 含 {x}（回退资产必须无解码器依赖）")
        except (struct.error, ValueError) as exc:
            fails.append(f"old GLB JSON chunk 无法解析: {exc}")
    # 对账 viewer.html 的回退常量与接线
    for page in sorted(site.rglob("*.html")):
        html = page.read_text(encoding="utf-8", errors="replace")
        if "data-glb-src" not in html:
            continue
        rel = page.relative_to(site).as_posix()
        if "OLD_GLB=" not in html:
            fails.append(f"{rel}: 有 data-glb-src 但无 OLD_GLB 回退常量")
            continue
        m = re.search(r"OLD_GLB='([^']+)'", html)
        mb = re.search(r"OLD_GLB_BYTES=(\d+)", html)
        if not m or not mb:
            fails.append(f"{rel}: 无法解析 OLD_GLB/OLD_GLB_BYTES")
            continue
        p = (page.parent / m.group(1)).resolve()
        if p != (site / OLD_GLB_REL).resolve():
            fails.append(f"{rel}: OLD_GLB 路径 {m.group(1)} 与门禁 {OLD_GLB_REL} 不一致")
        if int(mb.group(1)) != OLD_GLB_BYTES:
            fails.append(f"{rel}: OLD_GLB_BYTES={mb.group(1)} 与门禁 {OLD_GLB_BYTES} 不一致")
        for needle in ("preflight", "onFallback", "onNoFallback", "glbSrcOrig"):
            if needle not in html:
                fails.append(f"{rel}: 回退接线缺 {needle}（有人删了回退逻辑，守卫不能假绿）")
    return fails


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
    # R4.2：旧 GLB 必须保留（回滚 / 无 WASM 回退资产），R5 之前不得删。
    fails.extend(check_old_glb(site))
    for f in fails:
        print("FAIL:", f)
    print(f"check_mecha: {'OK' if not fails else 'FAIL'} ({seen} data-glb-src)")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
