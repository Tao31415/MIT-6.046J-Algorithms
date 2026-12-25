#!/usr/bin/env python3
"""把仓库中的 .md 打包为静态 JS 内容包，并让 index.html 的笔记链接走渲染视图。

用法：python3 scripts/build_md_bundle.py
生成：md-content.js（可由 file:// 直接 <script src> 加载，无需 fetch / HTTP 服务）
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from urllib.parse import quote, unquote

ROOT = Path(__file__).resolve().parent.parent
BUNDLE = ROOT / "md-content.js"
INDEX = ROOT / "index.html"
VIEWER = "md-viewer.html"


def md_files() -> list[Path]:
    return sorted(
        p for p in ROOT.rglob("*.md")
        if ".git" not in p.parts and p.name != "MEMORY.md"
    )


def main() -> None:
    data = {p.relative_to(ROOT).as_posix(): p.read_bytes().decode("utf-8") for p in md_files()}
    BUNDLE.write_text(
        "// 由 scripts/build_md_bundle.py 生成，请勿手工编辑\n"
        "window.MD_BUNDLE = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )
    print(f"md-content.js: {len(data)} 篇 / {BUNDLE.stat().st_size / 1024:.0f} KiB")

    s = INDEX.read_text(encoding="utf-8")
    count = 0

    def rewrite(m: re.Match[str]) -> str:
        nonlocal count
        href = m.group(2)
        if href.endswith(".md") and not href.startswith(VIEWER + "#"):
            assert href in data, f"index.html 中的 md 链接不存在: {href}"
            count += 1
            return f'{m.group(1)}{VIEWER}#{quote(href, safe="/")}{m.group(3)}'
        return m.group(0)

    s = re.sub(r'(href=")([^"]*)(")', rewrite, s)
    for href in re.findall(r'href="' + VIEWER + r'#([^"]*)"', s):
        target = unquote(href)
        assert target in data, f"index.html 中的渲染视图链接不存在: {target}"
    INDEX.write_text(s, encoding="utf-8")
    print(f"index.html: 已转换 {count} 个 md 链接为 {VIEWER}#<path>")


if __name__ == "__main__":
    main()
