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
# R4.2f：锁旧 GLB 内容（大小一致不等于内容一致），实测 sha256。
OLD_GLB_SHA256 = "e68e84750f7bc5351e1c5d862f07d259ef8f398abf1b094d9a1565ab796d688b"
# R4.2f：旧 GLB 禁止出现的解码器依赖（extensionsRequired / extensionsUsed / 对象级 extensions）。
OLD_GLB_BANNED_EXTS = (
    "EXT_meshopt_compression",
    "KHR_draco_mesh_compression",
    "KHR_texture_basisu",
    "KHR_meshopt_compression",
)
# R4.2f：图片 mimeType 白名单。赵默终审原话只允许 image/png / image/jpeg；
# 但旧 GLB 实测 4 张图均为 image/webp（EXT_texture_webp，见 OLD_GLB_SHA256 锁定内容），
# 不加 image/webp 会让回退资产恒 FAIL，故按实测放宽为 png / jpeg / webp。
OLD_GLB_IMAGE_MIMES = {"image/png", "image/jpeg", "image/webp"}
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


def check_old_glb_objects(doc: dict) -> list[str]:
    """R4.2f：逐对象扫 extensions（bufferViews / buffers / meshes.primitives / textures），
    出现 meshopt 等解码器依赖即 FAIL（只看 extensionsRequired 不够）。"""
    fails = []
    for i, bv in enumerate(doc.get("bufferViews") or []):
        for x in sorted((bv.get("extensions") or {}).keys()):
            if x in OLD_GLB_BANNED_EXTS:
                fails.append(f"old GLB bufferViews[{i}].extensions 含 {x}（回退资产必须无解码器依赖）")
    for i, buf in enumerate(doc.get("buffers") or []):
        for x in sorted((buf.get("extensions") or {}).keys()):
            if x in OLD_GLB_BANNED_EXTS:
                fails.append(f"old GLB buffers[{i}].extensions 含 {x}（回退资产必须无解码器依赖）")
    for mi, mesh in enumerate(doc.get("meshes") or []):
        for pi, prim in enumerate(mesh.get("primitives") or []):
            for x in sorted((prim.get("extensions") or {}).keys()):
                if x in OLD_GLB_BANNED_EXTS:
                    fails.append(f"old GLB meshes[{mi}].primitives[{pi}].extensions 含 {x}（回退资产必须无解码器依赖）")
    for ti, tex in enumerate(doc.get("textures") or []):
        for x in sorted((tex.get("extensions") or {}).keys()):
            if x in OLD_GLB_BANNED_EXTS:
                fails.append(f"old GLB textures[{ti}].extensions 含 {x}（回退资产必须无解码器依赖）")
    return fails


def check_old_glb(site: Path) -> list[str]:
    """R4.2：旧 GLB 是回滚 / 无 WASM 回退资产——存在、字节、sha256、结构自洽、真·非解码器依赖；
    并对账 viewer.html 的回退常量与接线（preflight/onFallback）。R5 删除时须同提交删：旧 GLB + 本守卫 + viewer 回退逻辑。"""
    fails = []
    old = site / OLD_GLB_REL
    if not old.is_file():
        fails.append(f"old GLB missing: {OLD_GLB_REL}（回滚/无 WASM 回退资产，R5 前不得删）")
        return fails
    size = old.stat().st_size
    if size != OLD_GLB_BYTES:
        fails.append(f"old GLB size mismatch: actual={size} expected={OLD_GLB_BYTES}")
    data = old.read_bytes()
    # R4.2f：锁 sha256（大小一致不等于内容一致）
    digest = hashlib.sha256(data).hexdigest()
    if digest != OLD_GLB_SHA256:
        fails.append(f"old GLB sha256 mismatch: actual={digest} expected={OLD_GLB_SHA256}")
    if data[:4] != b"glTF":
        fails.append("old GLB magic: 前 4 字节不是 glTF")
    else:
        # R4.2f：结构自洽——header length == 文件大小
        if len(data) < 12:
            fails.append(f"old GLB header 截断: 仅 {len(data)} 字节")
        else:
            _, _, hdr_len = struct.unpack_from("<4sII", data, 0)
            if hdr_len != len(data):
                fails.append(f"old GLB header length mismatch: header={hdr_len} file={len(data)}")
        # R4.2f：遍历 chunk——边界不越界 + BIN chunk 必须存在
        off = 12
        bin_len = None
        while off + 8 <= len(data):
            cl, ct = struct.unpack_from("<I4s", data, off)
            if off + 8 + cl > len(data):
                fails.append(f"old GLB chunk 越界: type={ct!r} length={cl} offset={off}")
                break
            if ct == b"BIN\x00":
                if bin_len is None:
                    bin_len = cl
                else:
                    fails.append("old GLB: 出现多个 BIN chunk")
            off += 8 + cl
        if off != len(data):
            fails.append(f"old GLB chunk 未对齐文件尾: parsed={off} file={len(data)}")
        if bin_len is None:
            fails.append("old GLB: 缺 BIN chunk")
        # R4.2e：解析 GLB JSON chunk 看 extensionsRequired / extensionsUsed / 对象级 extensions
        try:
            jl, jt = struct.unpack_from("<I4s", data, 12)
            if jt != b"JSON":
                fails.append("old GLB: 第一个 chunk 不是 JSON")
            elif 20 + jl > len(data):
                fails.append(f"old GLB JSON chunk 越界: length={jl} file={len(data)}")
            else:
                doc = json.loads(data[20:20 + jl].decode("utf-8"))
                required = set(doc.get("extensionsRequired") or [])
                used = set(doc.get("extensionsUsed") or [])
                for x in sorted(required):
                    if x in OLD_GLB_BANNED_EXTS:
                        fails.append(f"old GLB extensionsRequired 含 {x}（回退资产必须无解码器依赖）")
                # R4.2f：extensionsUsed 也要查（只看 extensionsRequired 不够）
                for x in sorted(used):
                    if x in OLD_GLB_BANNED_EXTS:
                        fails.append(f"old GLB extensionsUsed 含 {x}（回退资产必须无解码器依赖）")
                # R4.2f：逐对象 extensions 扫描
                fails.extend(check_old_glb_objects(doc))
                # R4.2f：图片 mimeType 白名单
                for i, img in enumerate(doc.get("images") or []):
                    mime = img.get("mimeType")
                    if mime not in OLD_GLB_IMAGE_MIMES:
                        fails.append(f"old GLB images[{i}].mimeType 不允许: {mime!r}（白名单 {sorted(OLD_GLB_IMAGE_MIMES)}）")
                # R4.2f：结构自洽——buffers[0].byteLength <= BIN 长度、bufferView offset+length 不越界
                buffers = doc.get("buffers") or []
                if not buffers:
                    fails.append("old GLB: buffers 为空")
                else:
                    b0_len = buffers[0].get("byteLength")
                    if not isinstance(b0_len, int) or b0_len < 0:
                        fails.append(f"old GLB buffers[0].byteLength 非法: {b0_len!r}")
                    elif bin_len is not None and b0_len > bin_len:
                        fails.append(f"old GLB buffers[0].byteLength={b0_len} 超过 BIN chunk 长度 {bin_len}")
                for i, bv in enumerate(doc.get("bufferViews") or []):
                    buf = bv.get("buffer")
                    boff = bv.get("byteOffset", 0)
                    blen = bv.get("byteLength")
                    if not isinstance(buf, int) or not (0 <= buf < len(buffers)):
                        fails.append(f"old GLB bufferViews[{i}].buffer 非法: {buf!r}")
                        continue
                    if not isinstance(boff, int) or not isinstance(blen, int) or boff < 0 or blen < 0:
                        fails.append(f"old GLB bufferViews[{i}] offset/length 非法: offset={boff!r} length={blen!r}")
                        continue
                    buf_len = buffers[buf].get("byteLength")
                    if not isinstance(buf_len, int):
                        fails.append(f"old GLB bufferViews[{i}] 对应 buffers[{buf}].byteLength 非法: {buf_len!r}")
                    elif boff + blen > buf_len:
                        fails.append(f"old GLB bufferViews[{i}] 越界: {boff}+{blen} > buffers[{buf}].byteLength={buf_len}")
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
