#!/usr/bin/env python3
"""白名单漂移校验：_site 产物与 manifest/exclude 规则对账，并诊断「引用漂移」。

三类漂移：
  1) 正向漂移：_site 里有文件，但 manifest∩tracked∖exclude 不该产出它（白名单外泄漏）。
  2) 反向漂移：manifest∩tracked∖exclude 该产出的文件，_site 里没有（组装漏文件）。
  3) 引用漂移：_site 里页面/sitemap 引用的目标缺失；若该目标在仓库 tracked 文件里存在
     → 说明文件在仓库但被 manifest/exclude 挡在白名单外（线上 404 的根因，直接报「白名单漂移」）。

用法：python3 scripts/deploy/check_manifest_drift.py <root> <manifest> <exclude> <allow>
"""

import argparse
from pathlib import Path
import posixpath
import sys

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import assemble  # noqa: E402
import check_refs  # noqa: E402

GENERATED = "space/__version.txt"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root")
    parser.add_argument("manifest")
    parser.add_argument("exclude")
    parser.add_argument("allow")
    args = parser.parse_args()

    root = Path(args.root).resolve()
    if not root.is_dir():
        print(f"FAIL: 产物目录不存在：{root}")
        return 1
    repo = SCRIPT_DIR.parents[1]

    manifest = assemble.read_patterns(args.manifest)
    exclude = assemble.read_patterns(args.exclude)
    tracked = assemble.tracked_files(repo)
    tracked_set = set(tracked)

    expected = {
        path for path in tracked
        if assemble.matches(path, manifest) and not assemble.matches(path, exclude)
    }
    expected.add(GENERATED)

    actual = {
        path.relative_to(root).as_posix()
        for path in root.rglob("*")
        if path.is_file()
    }

    failures = []

    # 1) 正向漂移
    for extra in sorted(actual - expected):
        failures.append(f"白名单外泄漏（_site 有但规则不该有）：{extra}")
    # 2) 反向漂移
    for missing in sorted(expected - actual):
        failures.append(f"组装漏文件（规则该有但 _site 没有）：{missing}")

    # 3) 引用漂移：复用 check_refs 的提取器，把「缺失目标」分成两类
    allow = [
        line.strip() if line.strip().startswith("/") else "/" + line.strip()
        for line in Path(args.allow).read_text(encoding="utf-8-sig").splitlines()
        if line.strip() and not line.strip().startswith("#")
    ]
    drift = 0
    broken = 0
    for source in sorted(actual):
        suffix = posixpath.splitext(source)[1].lower()
        if suffix not in {".html", ".css", ".js", ".mjs", ".json", ".webmanifest", ".xml"}:
            continue
        try:
            text = (root / source).read_text(encoding="utf-8")
            refs = check_refs.extract_refs(source, text)
        except Exception as error:
            failures.append(f"解析失败：{source}（{error}）")
            continue
        for raw in dict.fromkeys(refs):
            try:
                target = check_refs.resolve_ref(source, raw)
            except (ValueError, UnicodeError) as error:
                failures.append(f"{source} -> {raw}（{error}）")
                continue
            if target is None or check_refs.matches("/" + target, allow):
                continue
            if target in actual or target + "/index.html" in actual:
                continue
            # 目标不在 _site：查仓库是否 tracked
            if target in tracked_set or target + "/index.html" in tracked_set:
                drift += 1
                failures.append(
                    f"白名单漂移：{source} 引用 /{target}，仓库有该文件但不在 _site（被 manifest/exclude 挡掉，线上 404）"
                )
            else:
                broken += 1
                failures.append(f"引用缺失：{source} -> /{target}")

    # 统计信息（不 FAIL）
    excluded = sorted(
        path for path in tracked
        if assemble.matches(path, manifest) and assemble.matches(path, exclude)
    )
    outside = sorted(
        path for path in tracked if not assemble.matches(path, manifest)
    )

    for failure in failures:
        print(f"FAIL: {failure}")
    print(
        f"白名单漂移校验：_site {len(actual)} 个文件 / 期望 {len(expected)} 个；"
        f"引用漂移 {drift} 条，引用缺失 {broken} 条；"
        f"exclude 命中 {len(excluded)} 个 tracked 文件；白名单外 tracked 文件 {len(outside)} 个；"
        f"{len(failures)} FAIL"
    )
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
