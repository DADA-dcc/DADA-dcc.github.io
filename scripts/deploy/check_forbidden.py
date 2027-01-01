#!/usr/bin/env python3
"""检查最终 _site 的禁止路径、敏感文本和异常体积。"""

import argparse
from functools import lru_cache
import os
from pathlib import Path
import re
import sys

TEXT_SUFFIXES = {".html", ".js", ".css", ".json", ".xml", ".txt", ".webmanifest"}
LARGE_FILE = 10 * 1024 * 1024
SECTIONS = {"[path:FAIL]", "[path:WARN]", "[path:ALLOW]", "[size:ALLOW]", "[content:FAIL]", "[content:ALLOW]", "[allow]"}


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


def load_rules(path):
    rules = {
        "[path:FAIL]": [],
        "[path:WARN]": [],
        "[path:ALLOW]": [],
        "[size:ALLOW]": [],
        "[content:FAIL]": [],
        "[content:ALLOW]": [],
        "[allow]": [],
    }
    section = None
    for number, raw in enumerate(Path(path).read_text(encoding="utf-8-sig").splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line in SECTIONS:
            section = line
            continue
        if section is None:
            raise ValueError(f"规则文件第 {number} 行不在任何 section 中")
        if section == "[content:FAIL]":
            re.compile(line)
        if section == "[content:ALLOW]":
            fields = line.split("\t")
            if len(fields) != 2 or not all(fields):
                raise ValueError(f"规则文件第 {number} 行应为：路径<TAB>内容规则")
            path_pattern, content_rule = fields
            if content_rule not in rules["[content:FAIL]"]:
                raise ValueError(f"规则文件第 {number} 行引用了未知内容规则")
            rules[section].append((path_pattern, content_rule))
            continue
        rules[section].append(line)
    return rules


def write_summary(lines):
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with Path(summary).open("a", encoding="utf-8") as handle:
            handle.write("\n".join(lines) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root")
    parser.add_argument("rules")
    parser.add_argument("--previous", help="上一次成功构建的 site-files.txt")
    args = parser.parse_args()
    root = Path(args.root).resolve()
    if not root.is_dir():
        print(f"FAIL: 产物目录不存在：{root}")
        return 1
    try:
        rules = load_rules(args.rules)
    except (OSError, ValueError, re.error) as error:
        print(f"FAIL: 禁止规则无效：{error}")
        return 1

    files = []
    for directory, dirnames, filenames in os.walk(root, followlinks=False):
        dirnames.sort()
        for filename in sorted(filenames):
            absolute = Path(directory) / filename
            relative = absolute.relative_to(root).as_posix()
            files.append((relative, absolute))

    failures = []
    warnings = []
    used_content_exceptions = set()
    used_path_exceptions = set()
    used_size_exceptions = set()
    for relative, absolute in files:
        if absolute.is_symlink():
            failures.append(f"{relative}（符号链接）")
            continue
        if matches(relative, rules["[path:FAIL]"]):
            failures.append(relative)
        path_exception = matches(relative, rules["[path:ALLOW]"])
        if matches(relative, rules["[path:WARN]"]) and not path_exception:
            warnings.append(f"路径审查：{relative}")
        elif path_exception and matches(relative, rules["[path:WARN]"]):
            used_path_exceptions.add(relative)
        try:
            size = absolute.stat().st_size
        except OSError as error:
            failures.append(f"{relative}（无法读取：{error}）")
            continue
        if size > LARGE_FILE:
            if matches(relative, rules["[size:ALLOW]"]):
                used_size_exceptions.add(relative)
            else:
                warnings.append(f"超过 10MB：{relative}（{size} bytes）")
        if absolute.suffix.lower() not in TEXT_SUFFIXES or matches(relative, rules["[allow]"]):
            continue
        try:
            text = absolute.read_text(encoding="utf-8", errors="replace")
        except OSError as error:
            failures.append(f"{relative}（无法读取：{error}）")
            continue
        for number, line in enumerate(text.splitlines(), 1):
            if "deploy-scan: allow" in line:
                continue
            for pattern in rules["[content:FAIL]"]:
                if not re.search(pattern, line):
                    continue
                excepted = any(
                    matches(relative, [path_pattern]) and pattern == content_rule
                    for path_pattern, content_rule in rules["[content:ALLOW]"]
                )
                if excepted:
                    used_content_exceptions.add((relative, pattern))
                    continue
                # 公开 Actions 日志不能回显匹配内容或规则本身。
                failures.append(f"{relative}:{number}（敏感内容）")

    for relative in sorted(used_path_exceptions):
        print(f"ALLOW: 路径例外：{relative}")
    for relative in sorted(used_size_exceptions):
        print(f"ALLOW: 体积例外：{relative}")
    for relative, _pattern in sorted(used_content_exceptions):
        warnings.append(f"内容例外：{relative}（仅豁免指定规则）")

    if args.previous:
        try:
            previous = len([
                line for line in Path(args.previous).read_text(encoding="utf-8").splitlines()
                if line.strip()
            ])
            if previous and len(files) > previous * 1.2:
                warnings.append(f"文件数较上次 {previous} 增长超过 20%：当前 {len(files)}")
        except OSError as error:
            failures.append(f"无法读取上次文件清单：{error}")

    for path in failures:
        print(f"FAIL: {path}")
    for warning in warnings:
        print(f"WARN: {warning}")
    write_summary([
        "## Forbidden 检查",
        "",
        f"- 文件数：{len(files)}",
        f"- FAIL：{len(failures)}",
        f"- WARN：{len(warnings)}",
        *[f"- WARN：{warning}" for warning in warnings],
    ])
    print(f"检查 {len(files)} 个文件：{len(failures)} FAIL，{len(warnings)} WARN")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
