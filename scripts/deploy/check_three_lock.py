#!/usr/bin/env python3
"""校验 three-lock.json 中声明的运行时引用在 _site 产物里都存在。

用于 Pages 产物完整性闸门：viewer.html 的 LIBS 与 ../shared/viewer-boot.js 是运行时
动态 import 拼出来的路径，静态 check_refs 扫不到，由本脚本兜底。
用法: python3 scripts/deploy/check_three_lock.py _site
"""
import json
import sys
from pathlib import Path


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: check_three_lock.py <site-root>", file=sys.stderr)
        return 2
    site = Path(sys.argv[1])
    lock = json.loads((Path(__file__).resolve().parents[2] / "ops" / "three-lock.json").read_text(encoding="utf-8"))
    missing: list[str] = []
    for entry in lock.get("entries", []):
        for ref in entry.get("resolved", []):
            # resolved 以 / 开头：site-root + ref
            target = site / ref.lstrip("/")
            if not target.is_file():
                missing.append(f"{entry.get('id')}: {ref}")
    if missing:
        print("three-lock: missing in _site:", file=sys.stderr)
        for m in missing:
            print("  -", m, file=sys.stderr)
        return 1
    print(f"three-lock: OK ({sum(len(e.get('resolved', [])) for e in lock.get('entries', []))} refs)")
    return 0


if __name__ == "__main__":
    sys.exit(main())