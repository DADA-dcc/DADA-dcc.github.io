#!/usr/bin/env python3
"""按白名单从 git 受控文件组装 Pages artifact。"""

import argparse
from datetime import datetime, timezone
from functools import lru_cache
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys


@lru_cache(maxsize=None)
def glob_regex(pattern):
    """把路径通配转换为完整匹配；** 可跨目录，* 不跨目录。"""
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


def read_patterns(path):
    patterns = []
    for raw in Path(path).read_text(encoding="utf-8-sig").splitlines():
        line = raw.strip()
        if line and not line.startswith("#"):
            patterns.append(line.replace("\\", "/").lstrip("/"))
    return patterns


def tracked_files(repo):
    result = subprocess.run(
        ["git", "ls-files", "-z"],
        cwd=repo,
        check=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    return sorted(
        item.decode("utf-8", errors="surrogateescape")
        for item in result.stdout.split(b"\0")
        if item
    )


def write_summary(lines):
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with Path(summary).open("a", encoding="utf-8") as handle:
            handle.write("\n".join(lines) + "\n")


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--exclude", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--sha", default=os.environ.get("GITHUB_SHA", "local"))
    return parser.parse_args()


def main():
    args = parse_args()
    repo = Path(__file__).resolve().parents[2]
    out = Path(args.out).resolve()
    if out == repo or out == Path(out.anchor):
        print(f"FAIL: 拒绝清空危险输出目录 {out}")
        return 1

    try:
        manifest = read_patterns(args.manifest)
        exclude = read_patterns(args.exclude)
        candidates = tracked_files(repo)
    except (OSError, subprocess.CalledProcessError) as error:
        print(f"FAIL: 无法读取清单或 git 文件列表：{error}")
        return 1
    if not manifest:
        print("FAIL: manifest 为空")
        return 1

    included = set()
    unmatched = []
    for pattern in manifest:
        hits = {path for path in candidates if matches(path, [pattern])}
        if not hits:
            unmatched.append(pattern)
        included.update(hits)
    if unmatched:
        for pattern in unmatched:
            print(f"FAIL: manifest 规则没有匹配任何受控文件：{pattern}")
        return 1

    selected = sorted(path for path in included if not matches(path, exclude))
    if not selected:
        print("FAIL: 白名单与排除规则组合后没有文件")
        return 1

    try:
        if out.is_symlink() or (out.exists() and not out.is_dir()):
            raise OSError(f"输出路径不是普通目录：{out}")
        if out.exists():
            shutil.rmtree(out)
        out.mkdir(parents=True)
        for relative in selected:
            source = repo.joinpath(*relative.split("/"))
            target = out.joinpath(*relative.split("/"))
            if source.is_symlink():
                raise OSError(f"不支持符号链接：{relative}")
            if not source.is_file():
                raise OSError(f"受控路径不是普通文件：{relative}")
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)

        sha = args.sha.replace("\r", "").replace("\n", "")
        built = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
        version = out / "space" / "__version.txt"
        version.parent.mkdir(parents=True, exist_ok=True)
        version.write_text(f"sha={sha}\nbuilt={built}\n", encoding="utf-8")
    except OSError as error:
        print(f"FAIL: 组装失败：{error}")
        return 1

    final_files = sorted(selected + ["space/__version.txt"])
    prefix = Path(args.out).as_posix().rstrip("/")
    listing = [f"{prefix}/{relative}" for relative in final_files]
    total_bytes = sum(out.joinpath(*relative.split("/")).stat().st_size for relative in final_files)
    list_path = out.with_name("site-files.txt")
    list_path.write_text("\n".join(listing) + "\n", encoding="utf-8")
    write_summary([
        "## Pages artifact",
        "",
        f"- 文件数：{len(final_files)}",
        f"- 总大小：{total_bytes} bytes",
        f"- SHA：`{sha}`",
        "",
        "```text",
        *listing,
        "```",
    ])
    print(f"PASS: assembled {len(final_files)} files, {total_bytes} bytes; 0 FAIL")
    print(f"版本标记：{version.relative_to(out).as_posix()}；文件清单：{list_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
