#!/usr/bin/env python3
from __future__ import annotations

import argparse
import csv
import hashlib
import html
import json
import re
import shutil
import tempfile
import zipfile
from collections import Counter
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path
from typing import Any


DEFAULT_INPUT = Path("/Users/mac/Downloads/6.006-spring-2020.zip")
COURSE_DIR_NAME = "09_6.006_Spring2020"
ARCHIVE_NAME = "6.006-spring-2020.zip"


@dataclass(frozen=True)
class LectureSpec:
    number: int
    title: str
    slug: str
    notes: tuple[str, ...]
    visualizers: tuple[str, ...]
    addition: str

    @property
    def code(self) -> str:
        return f"L{self.number:02d}"


LECTURES = (
    LectureSpec(
        1,
        "Algorithms and Computation",
        "Algorithms-and-Computation",
        ("03_二分查找.md", "08_比较排序.md"),
        ("binary-search-visualizer.html", "comparison-sort-lower-bound-visualizer.html"),
        "正确性、计算模型与问题—算法—程序三层框架",
    ),
    LectureSpec(
        2,
        "Data Structures and Dynamic Arrays",
        "Data-Structures-and-Dynamic-Arrays",
        ("59_摊还分析与缓存竞争分析.md", "60_链表栈与双指针专题.md"),
        ("amortized-analysis-visualizer.html",),
        "Sequence/Set 接口与动态数组倍增扩容",
    ),
    LectureSpec(
        3,
        "Sets and Sorting",
        "Sets-and-Sorting",
        (
            "06_归并排序.md",
            "08_比较排序.md",
            "09_快速排序.md",
            "51_插入排序与桶排序.md",
        ),
        (
            "insertion-sort-visualizer.html",
            "merge-sort-visualizer.html",
            "quicksort-visualizer.html",
            "comparison-sort-lower-bound-visualizer.html",
        ),
        "集合接口、比较模型与排序算法选型",
    ),
    LectureSpec(
        4,
        "Hashing",
        "Hashing",
        ("54_哈希表与哈希函数.md",),
        ("hash-table-visualizer.html",),
        "哈希链、动态负载因子与期望分析",
    ),
    LectureSpec(
        5,
        "Linear Sorting",
        "Linear-Sorting",
        ("08_比较排序.md", "11_计数排序.md", "12_基数排序.md", "51_插入排序与桶排序.md"),
        (
            "comparison-sort-lower-bound-visualizer.html",
            "counting-sort-visualizer.html",
            "radix-sort-visualizer.html",
            "bucket-sort-visualizer.html",
        ),
        "直接访问数组贯穿计数、基数与桶排序的统一视角",
    ),
    LectureSpec(
        6,
        "Binary Trees, Part 1",
        "Binary-Trees-Part-1",
        ("52_二叉搜索树.md",),
        (
            "bst-visualizer.html",
            "binary-tree-dfs-visualizer.html",
            "binary-tree-level-order-visualizer.html",
            "validate-bst-visualizer.html",
        ),
        "二叉树接口、遍历、序列嵌入与树高分析",
    ),
    LectureSpec(
        7,
        "Binary Trees, Part 2: AVL",
        "Binary-Trees-Part-2-AVL",
        ("17_AVL树.md",),
        ("avl-tree-visualizer.html",),
        "AVL 插入删除维护流程的课堂推导顺序",
    ),
    LectureSpec(
        8,
        "Binary Heaps",
        "Binary-Heaps",
        ("07_堆排序.md",),
        ("heap-sort-visualizer.html",),
        "优先队列接口、数组堆与对数高度",
    ),
    LectureSpec(
        9,
        "Breadth-First Search",
        "Breadth-First-Search",
        ("15_图的遍历.md",),
        ("graph-traversal-visualizer.html",),
        "图接口、路径树与 BFS 分层",
    ),
    LectureSpec(
        10,
        "Depth-First Search",
        "Depth-First-Search",
        ("15_图的遍历.md", "26_割点与桥.md", "57_拓扑排序与强连通分量.md"),
        (
            "graph-traversal-visualizer.html",
            "articulation-bridges-visualizer.html",
            "topological-sort-visualizer.html",
            "kosaraju-visualizer.html",
        ),
        "DFS 完成时间、边分类与连通性应用",
    ),
    LectureSpec(
        11,
        "Weighted Shortest Paths",
        "Weighted-Shortest-Paths",
        ("16_负权最短路.md", "55_Dijkstra与Floyd-Warshall.md"),
        ("dag-shortest-path-visualizer.html", "bellman-ford-visualizer.html"),
        "加权图接口、松弛与 DAG 最短路",
    ),
    LectureSpec(
        12,
        "Bellman-Ford",
        "Bellman-Ford",
        ("16_负权最短路.md",),
        ("bellman-ford-visualizer.html", "difference-constraints-visualizer.html"),
        "图复制版 Bellman-Ford、负环与最短路径树",
    ),
    LectureSpec(
        13,
        "Dijkstra",
        "Dijkstra",
        ("55_Dijkstra与Floyd-Warshall.md",),
        ("dijkstra-visualizer.html",),
        "距离界证明与 Dijkstra 定点选择",
    ),
    LectureSpec(
        14,
        "APSP and Johnson",
        "APSP-and-Johnson",
        ("16_负权最短路.md", "55_Dijkstra与Floyd-Warshall.md"),
        ("floyd-warshall-visualizer.html", "johnson-all-pairs-visualizer.html"),
        "Johnson 重加权、超源与全源最短路组合",
    ),
    LectureSpec(
        15,
        "Dynamic Programming, Part 1: SRTBOT, Fib, DAGs, Bowling",
        "Dynamic-Programming-Part-1-SRTBOT-Fib-DAGs-Bowling",
        ("02_斐波那契与矩阵快速幂.md", "13_动态规划.md", "18_经典动态规划模型.md", "61_SRTBOT与动态规划依赖图.md"),
        (
            "matrix-exponentiation-visualizer.html",
            "dp-visualizer.html",
            "house-robber-visualizer.html",
            "srtbot-dp-visualizer.html",
        ),
        "6.006 原生专题 `61`：SRTBOT 设计框架、子问题 DAG 与 Bowling 状态",
    ),
    LectureSpec(
        16,
        "Dynamic Programming, Part 2: LCS, LIS, Coins",
        "Dynamic-Programming-Part-2-LCS-LIS-Coins",
        ("13_动态规划.md", "18_经典动态规划模型.md", "62_交替取币与子问题约束.md"),
        (
            "lcs-visualizer.html",
            "longest-common-substring-visualizer.html",
            "patience-sorting-visualizer.html",
            "coin-change-visualizer.html",
            "dp-visualizer.html",
            "word-break-visualizer.html",
            "alternating-coin-game-visualizer.html",
        ),
        "6.006 原生专题 `62`：LIS、LCS、硬币找零与交替取币的前缀子问题建模",
    ),
    LectureSpec(
        17,
        "Dynamic Programming, Part 3: APSP, Parens, Piano",
        "Dynamic-Programming-Part-3-APSP-Parens-Piano",
        ("13_动态规划.md", "49_最优二叉搜索树.md", "63_算术括号化与负数区间DP.md", "64_钢琴指法与状态扩展.md"),
        (
            "floyd-warshall-visualizer.html",
            "matrix-chain-multiplication-visualizer.html",
            "longest-valid-parentheses-visualizer.html",
            "obst-visualizer.html",
            "arithmetic-parenthesization-visualizer.html",
            "piano-fingering-visualizer.html",
        ),
        "6.006 原生专题 `63`、`64`：算术括号化与钢琴指法的区间 DP 状态设计",
    ),
    LectureSpec(
        18,
        "Dynamic Programming, Part 4: Rods, Subset Sum, Pseudopolynomial",
        "Dynamic-Programming-Part-4-Rods-Subset-Sum-Pseudopolynomial",
        ("13_动态规划.md", "18_经典动态规划模型.md", "65_切钢条子集和与伪多项式.md"),
        ("dp-visualizer.html", "coin-change-visualizer.html", "held-karp-visualizer.html", "pseudopolynomial-dp-visualizer.html"),
        "6.006 原生专题 `65`：钢条切割、子集和与伪多项式时间边界",
    ),
    LectureSpec(
        19,
        "Complexity",
        "Complexity",
        ("08_比较排序.md", "50_近似算法.md", "66_计算复杂性与NP归约.md"),
        (
            "comparison-sort-lower-bound-visualizer.html",
            "vertex-cover-visualizer.html",
            "set-cover-visualizer.html",
            "tsp-approximation-visualizer.html",
            "complexity-reduction-visualizer.html",
        ),
        "6.006 原生专题 `66`：P、NP、NP-complete、归约与复杂度地图",
    ),
    LectureSpec(
        20,
        "Course Review",
        "Course-Review",
        ("17_AVL树.md", "51_插入排序与桶排序.md", "54_哈希表与哈希函数.md", "55_Dijkstra与Floyd-Warshall.md", "13_动态规划.md"),
        (
            "amortized-analysis-visualizer.html",
            "avl-tree-visualizer.html",
            "hash-table-visualizer.html",
            "dijkstra-visualizer.html",
            "dp-visualizer.html",
        ),
        "6.006 全课程知识地图与题型索引",
    ),
    LectureSpec(
        21,
        "Algorithms—Next Steps",
        "Algorithms-Next-Steps",
        ("24_凸包与最近点对.md", "30_线段相交扫描线.md"),
        (
            "convex-hull-visualizer.html",
            "closest-pair-visualizer.html",
            "line-segment-intersection-visualizer.html",
        ),
        "折纸、几何折叠、自组装与研究型算法导览",
    ),
)


RECITATION_SLUGS = {
    1: "Algorithms",
    2: "Sequence-Interface",
    3: "Set-Interface",
    4: "Data-Structure-Operations",
    5: "Comparison-Sorting",
    6: "Binary-Trees",
    7: "Balanced-Binary-Trees",
    8: "Priority-Queues",
    9: "Graphs",
    10: "Depth-First-Search",
    11: "Weighted-Graphs",
    12: "Bellman-Ford",
    13: "Dijkstra",
    14: "Single-Source-Shortest-Paths-Review",
    15: "Dynamic-Programming",
    16: "Dynamic-Programming-Exercises",
    17: "Treasureship",
    18: "Subset-Sum-Variants",
    19: "Complexity",
}


TRANSCRIPT_OVERRIDES = {
    "PS01": "IPSaG9RRc-k_transcript.pdf",
    "PS02": "KlQiwkhLBg0_transcript.pdf",
    "PS03": "g0bXSXuLVb0_transcript.pdf",
    "PS04": "MAyraVVYB64_transcript.pdf",
    "PS05": "ZLdooNwP7Pw_transcript.pdf",
    "PS07": "mit6_006s20_04_07_problem_session_7_transcript.pdf",
    "PS08": "mit6_006s20_04_17_problem_session_8_transcript.pdf",
    "PS09": "mit6_006s20_05_01_problem_session_9_transcript.pdf",
}


CAPTION_OVERRIDES = {
    "PS01": "26345826aaea5a729dcb245a5e472f98_IPSaG9RRc-k.vtt",
    "PS02": "5fa8fe5d137053709fa55b2f27670e21_KlQiwkhLBg0.vtt",
    "PS03": "bdedc121a8aa5712aea43f919e763a50_g0bXSXuLVb0.vtt",
    "PS04": "7fff61629022502b827799ebc475e577_MAyraVVYB64.vtt",
    "PS05": "3a3391943cf5569d9ac47694e9f78123_ZLdooNwP7Pw.vtt",
    "PS07": "mit6_006s20_04_07_problem_session_7_captions.vtt",
    "PS08": "mit6_006s20_04_17_problem_session_8_captions.vtt",
    "PS09": "mit6_006s20_05_01_problem_session_9_captions.vtt",
}


VIDEO_ORDER = (
    "L01",
    "L02",
    "PS01",
    "L03",
    "L04",
    "PS02",
    "L05",
    "PS03",
    "L06",
    "L07",
    "PS04",
    "L08",
    "L09",
    "Q1R",
    "L10",
    "L11",
    "PS05",
    "L12",
    "L13",
    "PS07",
    "L14",
    "Q2R",
    "L15",
    "L16",
    "PS08",
    "L17",
    "L18",
    "L19",
    "PS09",
    "Q3R",
    "L20",
    "L21",
)


@dataclass(frozen=True)
class CopiedFile:
    category: str
    code: str
    title: str
    archive_name: str
    archive_path: str
    source_path: str
    sha256: str


class TextParts(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []

    def handle_data(self, data: str) -> None:
        cleaned = " ".join(data.split())
        if cleaned:
            self.parts.append(cleaned)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load_entries(extracted_root: Path) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = []
    for path in sorted(extracted_root.rglob("data.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if isinstance(data, dict):
            entries.append(
                {
                    "source": path.relative_to(extracted_root).as_posix(),
                    "data": data,
                }
            )
    return entries


def static_file(extracted_root: Path, metadata_file: str | None) -> Path | None:
    if not metadata_file:
        return None
    candidate = extracted_root / "static_resources" / Path(metadata_file).name
    return candidate if candidate.is_file() else None


def find_metadata_file(
    entries: list[dict[str, Any]],
    extracted_root: Path,
    *,
    label: str,
    title: str | None = None,
    title_prefix: str | None = None,
    resource_type: str | None = None,
) -> Path:
    matches: dict[str, Path] = {}
    for entry in entries:
        data = entry["data"]
        entry_title = str(data.get("title") or "")
        if title is not None and entry_title != title:
            continue
        if title_prefix is not None and not entry_title.startswith(title_prefix):
            continue
        resource_types = data.get("learning_resource_types") or []
        if isinstance(resource_types, str):
            resource_types = [resource_types]
        if resource_type and resource_type not in resource_types:
            continue
        source = static_file(extracted_root, data.get("file"))
        if source is not None:
            matches[source.name] = source
    if len(matches) != 1:
        raise RuntimeError(
            f"无法唯一解析 {label}：找到 {len(matches)} 个候选 "
            f"{sorted(matches)}"
        )
    return next(iter(matches.values()))


def collect_video_entries(
    entries: list[dict[str, Any]],
) -> dict[str, dict[str, Any]]:
    videos: dict[str, tuple[int, dict[str, Any]]] = {}
    for entry in entries:
        data = entry["data"]
        metadata = data.get("video_metadata") or {}
        youtube_id = str(metadata.get("youtube_id") or "")
        if not youtube_id:
            continue
        video_files = data.get("video_files") or {}
        score = (
            int(bool(video_files)),
            len(video_files.get("video_captions_resources") or []),
            len(video_files.get("video_transcript_resources") or []),
            int(bool(video_files.get("archive_url"))),
        )
        current = videos.get(youtube_id)
        if current is None or score > current[0]:
            videos[youtube_id] = (score, entry)
    return {youtube_id: item[1] for youtube_id, item in videos.items()}


def video_code_from_title(title: str) -> str:
    lecture_match = re.match(r"^Lecture\s+(\d+):", title)
    if lecture_match:
        return f"L{int(lecture_match.group(1)):02d}"
    quiz_match = re.match(r"^Quiz\s+([123])\s+Review$", title)
    if quiz_match:
        return f"Q{quiz_match.group(1)}R"
    session_match = re.match(r"^Problem Session\s+(\d+)$", title)
    if session_match:
        return f"PS{int(session_match.group(1)):02d}"
    raise RuntimeError(f"无法识别视频标题：{title}")


def video_slug(code: str) -> str:
    if code.startswith("L"):
        return next(spec.slug for spec in LECTURES if spec.code == code)
    if code.startswith("Q"):
        return f"Quiz-{code[1]}-Review"
    if code.startswith("PS"):
        return f"Problem-Session-{int(code[2:])}"
    raise RuntimeError(f"未知视频编号：{code}")


def select_video_source(
    code: str,
    entry: dict[str, Any],
    extracted_root: Path,
    *,
    kind: str,
) -> Path:
    overrides = TRANSCRIPT_OVERRIDES if kind == "transcript" else CAPTION_OVERRIDES
    override = overrides.get(code)
    if override:
        candidate = extracted_root / "static_resources" / override
        if not candidate.is_file():
            raise RuntimeError(f"{code} 的 {kind} 指定文件不存在：{override}")
        return candidate

    video_files = entry["data"].get("video_files") or {}
    if kind == "transcript":
        resources = video_files.get("video_transcript_resources") or []
    else:
        resources = video_files.get("video_captions_resources") or []
    candidates: dict[str, Path] = {}
    for resource in resources:
        if not isinstance(resource, dict):
            continue
        source = static_file(extracted_root, resource.get("file"))
        if source is None:
            continue
        if kind == "transcript" and source.suffix.lower() != ".pdf":
            continue
        if kind == "captions" and source.suffix.lower() != ".vtt":
            continue
        candidates[source.name] = source
    if len(candidates) != 1:
        raise RuntimeError(
            f"{code} 无法唯一解析 canonical {kind}：{sorted(candidates)}"
        )
    return next(iter(candidates.values()))


def copy_resource(
    source: Path,
    destination: Path,
    course_dir: Path,
    *,
    category: str,
    code: str,
    title: str,
) -> CopiedFile:
    if not source.is_file():
        raise RuntimeError(f"原始文件不存在：{source}")
    if destination.exists():
        raise RuntimeError(f"归档目标重复：{destination}")
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, destination)
    return CopiedFile(
        category=category,
        code=code,
        title=title,
        archive_name=destination.name,
        archive_path=destination.relative_to(course_dir).as_posix(),
        source_path=source.relative_to(source.parents[1]).as_posix(),
        sha256=sha256_file(destination),
    )


def clean_cell(fragment: str) -> str:
    parser = TextParts()
    parser.feed(fragment)
    parser.close()
    return "；".join(parser.parts)


def calendar_rows(extracted_root: Path) -> list[list[str]]:
    data = json.loads(
        (extracted_root / "pages" / "calendar" / "data.json").read_text(
            encoding="utf-8"
        )
    )
    content = str(data.get("content") or "")
    rows: list[list[str]] = []
    for row_html in re.findall(r"<tr[^>]*>(.*?)</tr>", content, re.I | re.S):
        cells = re.findall(r"<td[^>]*>(.*?)</td>", row_html, re.I | re.S)
        if not cells:
            continue
        cleaned = [clean_cell(cell) for cell in cells]
        if len(cleaned) == 2:
            cleaned = [cleaned[0], "", "", "", cleaned[1]]
        if len(cleaned) != 5:
            raise RuntimeError(f"课程日历列数异常：{cleaned}")
        rows.append(cleaned)
    if len(rows) != 14:
        raise RuntimeError(f"课程日历应有 14 周，实际 {len(rows)} 行")
    return rows


def write_csv(path: Path, header: list[str], rows: list[list[Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(header)
        writer.writerows(rows)


def markdown_link(label: str, target: str) -> str:
    return f"[{label}]({target})"


def course_summary(
    count_rows: list[list[Any]],
    resource_count: int,
    calendar_count: int,
    video_count: int,
) -> str:
    count_table = "\n".join(
        f"| {category} | {count} |" for category, count, _ in count_rows
    )
    return f"""# MIT 6.006 Spring 2020 课程大纲摘要

> 课程：6.006 Introduction to Algorithms
>
> 学期：Spring 2020
>
> 教师：Erik Demaine、Jason Ku、Justin Solomon
>
> 机构：MIT OpenCourseWare
>
> 许可：[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)

## 1. 课程定位

6.006 是面向本科生的算法入门课，围绕“正确性、效率、可计算模型”训练学生解决计算问题。课程先建立动态数组、哈希表、平衡树、二叉堆等基础数据结构，再进入图搜索、最短路、动态规划与计算复杂性。

完整原始包见 {markdown_link("6.006-spring-2020.zip", "../../00_原始压缩包/6.006-spring-2020.zip")}，课程资源总览见 {markdown_link("00_课程索引.md", "../00_课程索引.md")}。

## 2. 先修要求

- 6.0001：具备 Python 3 编程经验。
- 6.042J：掌握集合、关系、逻辑、组合、证明、递归、数论、图论与概率基础。
- Problem Set 0 是强制先修诊断，不计入课程最终成绩，但未提交会影响后续作业评分。

## 3. 教材与授课形式

- 主要书面材料是讲义与 Recitation notes。
- 推荐参考书为 CLRS《Introduction to Algorithms》第 3 版，但并非必修教材。
- Lecture 每周 2 次，每次 1 小时；Recitation 每周 2 次，每次 1 小时。
- Problem Session 为可选练习课，用来讲解与作业配套的例题。
- 2020 春季学期中后期因 COVID-19 改为传统录制授课；OCW 明示 Problem Session 6 视频 unavailable。

## 4. 考核构成

| 项目 | 占比 |
|---|---:|
| Quiz 1 | 20% |
| Quiz 2 | 15% |
| Quiz 3 | 10% |
| Final Exam | 35% |
| Problem Sets | 18% |
| Recitation | 2% |

## 5. 课程主线

1. L01：问题、正确性、效率与计算模型。
2. L02–L05：Sequence/Set 接口、动态数组、哈希、比较排序与线性排序。
3. L06–L08：二叉树、AVL、二叉堆与优先队列。
4. L09–L14：BFS、DFS、加权最短路、Bellman-Ford、Dijkstra 与 Johnson。
5. L15–L18：SRTBOT、LCS、LIS、Coins、APSP、Parens、Piano、Rods、Subset Sum 与伪多项式时间。
6. L19：P、NP、NP-complete 与归约。
7. L20–L21：课程复习、折纸、几何折叠、自组装与研究型算法导览。

## 6. 归档统计

| 类别 | 文件数 |
|---|---:|
{count_table}

资源清单共记录 {resource_count} 个去重后的教学文件，课程日历共 {calendar_count} 周，视频清单共 {video_count} 条视频记录。

## 7. 使用说明

- 一讲的标准顺序：讲义 → 视频 → 逐字稿 → Recitation → 对应 Problem Set／Problem Session。
- `02_逐字稿与字幕/transcripts` 与 `captions` 各保留 32 份 canonical 文件，原始 ZIP 内仍保留重复稿、旧字幕与站点元数据。
- L21 没有 PDF 讲义，只有视频、逐字稿与字幕。
- 课程日历第 12 周列有 Recitation 20，但 OCW 资料中只有 Recitation 1–19 的 PDF。
- Problem Session 6 有题面和答案，但没有视频与配套文字稿。
- 原始包只含视频元数据，不含任何 MP4 本体；可用链接集中在 `视频清单.csv`。
"""


def course_index(
    assets: dict[str, dict[str, str]],
    video_rows: list[dict[str, str]],
) -> str:
    video_by_code = {row["code"]: row for row in video_rows}
    lecture_rows: list[str] = []
    for spec in LECTURES:
        current = assets[spec.code]
        materials: list[str] = []
        if "note" in current:
            materials.append(
                markdown_link("讲义", f"01_讲义_LectureNotes/{current['note']}")
            )
        else:
            materials.append("无讲义")
        materials.append(
            markdown_link(
                "文字稿",
                f"02_逐字稿与字幕/transcripts/{current['transcript']}",
            )
        )
        materials.append(
            markdown_link(
                "字幕",
                f"02_逐字稿与字幕/captions/{current['caption']}",
            )
        )
        video_row = video_by_code[spec.code]
        materials.append(markdown_link("视频", video_row["video_url"]))
        note_links = "、".join(
            markdown_link(name, f"../07_算法专题笔记/{name}") for name in spec.notes
        )
        viz_links = "、".join(
            markdown_link(name, f"../08_算法可视化/{name}")
            for name in spec.visualizers
        )
        lecture_rows.append(
            "| "
            + " | ".join(
                [
                    spec.code,
                    spec.title,
                    "；".join(materials),
                    note_links,
                    viz_links,
                    spec.addition,
                ]
            )
            + " |"
        )

    session_rows: list[str] = []
    for number in range(1, 10):
        code = f"PS{number:02d}"
        current = assets[code]
        materials = [
            markdown_link("题面", f"05_习题课与练习课/ProblemSessions/{current['questions']}"),
            markdown_link(
                "答案", f"05_习题课与练习课/ProblemSessions/{current['solutions']}"
            ),
        ]
        if "transcript" in current:
            materials.append(
                markdown_link(
                    "文字稿",
                    f"02_逐字稿与字幕/transcripts/{current['transcript']}",
                )
            )
            materials.append(
                markdown_link(
                    "字幕",
                    f"02_逐字稿与字幕/captions/{current['caption']}",
                )
            )
            materials.append(markdown_link("视频", video_by_code[code]["video_url"]))
            status = "有视频、题面与答案"
        else:
            status = "无视频（OCW 明示 unavailable），仅有题面与答案"
        session_rows.append(f"| {code} | {'；'.join(materials)} | {status} |")

    lecture_table = "\n".join(lecture_rows)
    session_table = "\n".join(session_rows)
    return f"""# MIT 6.006 Spring 2020 课程索引

本目录整理 MIT OCW 6.006 Spring 2020 的讲义、逐字稿、字幕、作业、测验与练习课资料，并把 21 讲映射到当前算法导论资料库中已有的专题与可视化器；6.006 独有教学视角已由专题 `61`–`66` 与对应可视化器补齐。

> 原始 ZIP：[`6.006-spring-2020.zip`](../00_原始压缩包/6.006-spring-2020.zip)
>
> 课程摘要：[`课程大纲_摘要.md`](06_课程信息/课程大纲_摘要.md)
>
> 视频目录：[`视频清单.csv`](06_课程信息/视频清单.csv)
>
> 完整资源清单：[`资源清单.csv`](06_课程信息/资源清单.csv)

## 1. 目录与数量

| 目录 | 数量 | 说明 |
|---|---:|---|
| `01_讲义_LectureNotes` | 20 | L01–L20；L21 无 PDF 讲义 |
| `02_逐字稿与字幕/transcripts` | 32 | canonical transcript；已去除 9 份重复稿 |
| `02_逐字稿与字幕/captions` | 32 | canonical VTT；已去除重复格式与旧视频 ID 副本 |
| `03_作业_ProblemSets` | 27 | PS00–PS08：9 题面、9 答案、9 模板 ZIP |
| `04_测验与考试_Quizzes` | 14 | Quiz 1–3、Quiz Review 1–3、Final 的题面与答案 |
| `05_习题课与练习课/Recitations` | 19 | R01–R19 |
| `05_习题课与练习课/ProblemSessions` | 18 | Problem Session 1–9：题面与答案 |
| `06_课程信息` | 4 | 课程日历、视频清单、资源清单、课程摘要 |

已知缺项：

- L21 只有视频、逐字稿和字幕，没有 PDF 讲义。
- 课程日历第 12 周列有 Recitation 20，但归档中实际只有 Recitation 1–19 的 PDF。
- Problem Session 6 有题面与答案，但 OCW 明示视频 unavailable，因此也没有文字稿和 VTT。
- 原始 ZIP 没有视频本体；视频清单中的 YouTube、Archive.org 链接与本地 MP4 缺失状态均单独标注。
- 原始 ZIP 保留了 1 份 L18 讲义重复文件、9 份重复 transcript、重复字幕及完整 OCW 站点数据。

## 2. 21 讲映射

专题与可视化器链接均为当前资料库中的实际文件。

| 讲次 | 主题 | 课程资料 | 现有专题 | 现有可视化器 | 6.006 教学补充 |
|---|---|---|---|---|---|
{lecture_table}

## 3. Recitation、Problem Session 与考核

- Recitation R01–R19 位于 `05_习题课与练习课/Recitations/`，按序号覆盖动态数组、排序、树、堆、图、最短路、动态规划与复杂性。
- Problem Set 0–8 位于 `03_作业_ProblemSets/`；每个编号均含 `Questions.pdf`、`Solutions.pdf` 与 `Template.zip`。
- Quiz 1–3、三次 Quiz Review 与 Final 位于 `04_测验与考试_Quizzes/`，题面与答案使用统一 `Questions`／`Solutions` 后缀。

| Problem Session | 题面与视频资料 | 状态 |
|---|---|---|
{session_table}

## 4. 6.006 与现有资料库的关系

现有资料库以 6.046J Fall 2005 的进阶课程为主体，6.006 的大量基础算法已有对应专题和可视化器，因此本目录采用“原始课程资料独立归档 + 复用现有知识点 + 用 6.006 原生专题补足独有教学视角”的方式，不复制现有 07、08 中的内容。

已新增的 6.006 原生专题：

1. `61_SRTBOT与动态规划依赖图.md` 与 `srtbot-dp-visualizer.html`：SRTBOT、子问题 DAG、memoization、Bowling。
2. `62_交替取币与子问题约束.md` 与 `alternating-coin-game-visualizer.html`：零和区间 DP 与显式行动者状态。
3. `63_算术括号化与负数区间DP.md` 与 `arithmetic-parenthesization-visualizer.html`：min/max 双表、负数与括号重建。
4. `64_钢琴指法与状态扩展.md` 与 `piano-fingering-visualizer.html`：状态维度扩展与路径回溯。
5. `65_切钢条子集和与伪多项式.md` 与 `pseudopolynomial-dp-visualizer.html`：Rod Cutting、Subset Sum 与伪多项式。
6. `66_计算复杂性与NP归约.md` 与 `complexity-reduction-visualizer.html`：证书验证、3-SAT→Clique 与 NP-complete。
"""


def build_course(
    input_zip: Path,
    repo_root: Path,
    course_dir: Path,
) -> list[CopiedFile]:
    with tempfile.TemporaryDirectory(prefix="mit6006-") as temporary:
        extracted_root = Path(temporary)
        with zipfile.ZipFile(input_zip) as archive:
            archive.extractall(extracted_root)

        entries = load_entries(extracted_root)
        videos_by_id = collect_video_entries(entries)
        videos_by_code: dict[str, dict[str, Any]] = {}
        for youtube_id, entry in videos_by_id.items():
            title = str(entry["data"].get("title") or "")
            code = video_code_from_title(title)
            if code in videos_by_code:
                raise RuntimeError(f"视频编号重复：{code}")
            videos_by_code[code] = entry
        if set(videos_by_code) != set(VIDEO_ORDER):
            missing = sorted(set(VIDEO_ORDER) - set(videos_by_code))
            extra = sorted(set(videos_by_code) - set(VIDEO_ORDER))
            raise RuntimeError(f"视频目录不一致：缺少 {missing}，多出 {extra}")

        copied: list[CopiedFile] = []
        assets: dict[str, dict[str, str]] = {
            code: {} for code in VIDEO_ORDER
        }
        for number in range(1, 10):
            assets[f"PS{number:02d}"] = {}

        for spec in LECTURES:
            if spec.number <= 20:
                source = find_metadata_file(
                    entries,
                    extracted_root,
                    label=f"{spec.code} 讲义",
                    title_prefix=f"Lecture {spec.number}:",
                    resource_type="Lecture Notes",
                )
                name = f"{spec.code}_{spec.slug}.pdf"
                copied.append(
                    copy_resource(
                        source,
                        course_dir / "01_讲义_LectureNotes" / name,
                        course_dir,
                        category="讲义",
                        code=spec.code,
                        title=f"Lecture {spec.number}: {spec.title}",
                    )
                )
                assets[spec.code]["note"] = name

        for code in VIDEO_ORDER:
            entry = videos_by_code[code]
            title = str(entry["data"].get("title") or "")
            slug = video_slug(code)
            transcript_source = select_video_source(
                code, entry, extracted_root, kind="transcript"
            )
            transcript_name = f"{code}_{slug}_transcript.pdf"
            copied.append(
                copy_resource(
                    transcript_source,
                    course_dir
                    / "02_逐字稿与字幕"
                    / "transcripts"
                    / transcript_name,
                    course_dir,
                    category="逐字稿",
                    code=code,
                    title=title,
                )
            )
            caption_source = select_video_source(
                code, entry, extracted_root, kind="captions"
            )
            caption_name = f"{code}_{slug}.vtt"
            copied.append(
                copy_resource(
                    caption_source,
                    course_dir
                    / "02_逐字稿与字幕"
                    / "captions"
                    / caption_name,
                    course_dir,
                    category="字幕",
                    code=code,
                    title=title,
                )
            )
            assets[code]["transcript"] = transcript_name
            assets[code]["caption"] = caption_name

        for number in range(9):
            code = f"PS{number:02d}"
            problem_specs = (
                (f"Problem Set {number}", f"{code}_Questions.pdf", "题面"),
                (
                    f"Problem Set {number} Solutions",
                    f"{code}_Solutions.pdf",
                    "答案",
                ),
                (
                    f"Problem Set {number} Template",
                    f"{code}_Template.zip",
                    "模板",
                ),
            )
            for title, name, label in problem_specs:
                source = find_metadata_file(
                    entries,
                    extracted_root,
                    label=f"{code} {label}",
                    title=title,
                )
                copied.append(
                    copy_resource(
                        source,
                        course_dir / "03_作业_ProblemSets" / name,
                        course_dir,
                        category=f"Problem Set {label}",
                        code=code,
                        title=title,
                    )
                )

        exam_specs: list[tuple[str, str, str]] = []
        for number in range(1, 4):
            exam_specs.extend(
                [
                    (
                        f"Quiz {number}",
                        f"Quiz{number}_Questions.pdf",
                        "Quiz 题面",
                    ),
                    (
                        f"Quiz {number} Solutions",
                        f"Quiz{number}_Solutions.pdf",
                        "Quiz 答案",
                    ),
                    (
                        f"Quiz {number} Review",
                        f"Quiz{number}-Review_Questions.pdf",
                        "Quiz Review",
                    ),
                    (
                        f"Quiz {number} Review Solutions",
                        f"Quiz{number}-Review_Solutions.pdf",
                        "Quiz Review 答案",
                    ),
                ]
            )
        exam_specs.extend(
            [
                ("Final Exam", "Final_Questions.pdf", "Final 题面"),
                ("Final Exam Solutions", "Final_Solutions.pdf", "Final 答案"),
            ]
        )
        for title, name, category in exam_specs:
            source = find_metadata_file(
                entries,
                extracted_root,
                label=category,
                title=title,
            )
            copied.append(
                copy_resource(
                    source,
                    course_dir / "04_测验与考试_Quizzes" / name,
                    course_dir,
                    category=category,
                    code="Exam",
                    title=title,
                )
            )

        for number in range(1, 20):
            code = f"R{number:02d}"
            source = find_metadata_file(
                entries,
                extracted_root,
                label=f"{code} Recitation",
                title=f"Recitation {number}",
                resource_type="Problem-solving Notes",
            )
            name = f"{code}_{RECITATION_SLUGS[number]}.pdf"
            copied.append(
                copy_resource(
                    source,
                    course_dir
                    / "05_习题课与练习课"
                    / "Recitations"
                    / name,
                    course_dir,
                    category="Recitation",
                    code=code,
                    title=f"Recitation {number}: {RECITATION_SLUGS[number].replace('-', ' ')}",
                )
            )

        for number in range(1, 10):
            code = f"PS{number:02d}"
            session_specs = (
                (
                    f"Problem Session {number}",
                    f"{code}_Questions.pdf",
                    "题面",
                ),
                (
                    f"Problem Session {number} Solutions",
                    f"{code}_Solutions.pdf",
                    "答案",
                ),
            )
            for title, name, label in session_specs:
                source = find_metadata_file(
                    entries,
                    extracted_root,
                    label=f"{code} Problem Session {label}",
                    title=title,
                )
                copied.append(
                    copy_resource(
                        source,
                        course_dir
                        / "05_习题课与练习课"
                        / "ProblemSessions"
                        / name,
                        course_dir,
                        category=f"Problem Session {label}",
                        code=code,
                        title=title,
                    )
                )
                key = "questions" if label == "题面" else "solutions"
                assets[code][key] = name

        video_rows: list[dict[str, str]] = []
        video_csv_rows: list[list[str]] = []
        for code in VIDEO_ORDER:
            entry = videos_by_code[code]
            data = entry["data"]
            title = str(data.get("title") or "")
            youtube_id = str(
                (data.get("video_metadata") or {}).get("youtube_id") or ""
            )
            video_files = data.get("video_files") or {}
            archive_url = str(video_files.get("archive_url") or "")
            youtube_url = f"https://www.youtube.com/watch?v={youtube_id}"
            transcript_rel = (
                "02_逐字稿与字幕/transcripts/" + assets[code]["transcript"]
            )
            caption_rel = "02_逐字稿与字幕/captions/" + assets[code]["caption"]
            local_video_note = str(data.get("file") or "")
            if archive_url:
                video_status = "Archive.org 下载地址可用；视频本体未打包"
            elif local_video_note:
                video_status = (
                    f"JSON 指向 {Path(local_video_note).name}；"
                    "压缩包未含该 MP4，仅保留 YouTube ID"
                )
            else:
                video_status = "仅保留 YouTube ID；视频本体未打包"
            if code.startswith("L"):
                kind = "Lecture"
            elif code.startswith("Q"):
                kind = "Quiz Review"
            else:
                kind = "Problem Session"
            video_url = archive_url or youtube_url
            row = {
                "code": code,
                "type": kind,
                "title": title,
                "youtube_id": youtube_id,
                "youtube_url": youtube_url,
                "archive_url": archive_url,
                "video_url": video_url,
                "transcript": transcript_rel,
                "caption": caption_rel,
                "status": video_status,
            }
            video_rows.append(row)
            video_csv_rows.append(
                [
                    code,
                    kind,
                    title,
                    youtube_id,
                    youtube_url,
                    archive_url,
                    transcript_rel,
                    caption_rel,
                    video_status,
                ]
            )

        course_info_dir = course_dir / "06_课程信息"
        course_info_dir.mkdir(parents=True, exist_ok=True)
        calendar = calendar_rows(extracted_root)
        write_csv(
            course_info_dir / "课程日历.csv",
            ["周次", "讲次", "Recitation", "Problem Session", "关键日期"],
            calendar,
        )
        write_csv(
            course_info_dir / "视频清单.csv",
            [
                "编号",
                "类型",
                "标题",
                "YouTube ID",
                "YouTube 链接",
                "Archive MP4",
                "Transcript",
                "VTT 字幕",
                "视频本体状态",
            ],
            video_csv_rows,
        )
        write_csv(
            course_info_dir / "资源清单.csv",
            ["类别", "编号", "标题", "归档文件名", "归档相对路径", "原始路径", "SHA-256"],
            [
                [
                    item.category,
                    item.code,
                    item.title,
                    item.archive_name,
                    item.archive_path,
                    item.source_path,
                    item.sha256,
                ]
                for item in copied
            ],
        )

        counts = Counter(item.category for item in copied)
        count_rows = [
            ("Lecture Notes", 20, "L01–L20"),
            ("Transcripts", 32, "canonical PDF"),
            ("Captions", 32, "canonical VTT"),
            ("Problem Sets", 27, "题面、答案与模板"),
            ("Quizzes & Exams", 14, "Quiz、Review 与 Final"),
            ("Recitations", 19, "R01–R19"),
            ("Problem Sessions", 18, "题面与答案"),
        ]
        if len(copied) != sum(row[1] for row in count_rows):
            raise RuntimeError(
                f"资源清单数量不一致：{len(copied)} != "
                f"{sum(row[1] for row in count_rows)}；分类 {dict(counts)}"
            )
        (course_info_dir / "课程大纲_摘要.md").write_text(
            course_summary(count_rows, len(copied), len(calendar), len(video_rows)),
            encoding="utf-8",
        )
        (course_dir / "00_课程索引.md").write_text(
            course_index(assets, video_rows),
            encoding="utf-8",
        )

        validate_archive(course_dir, repo_root, copied, video_rows, calendar)
        return copied


def update_root_manifest(
    repo_root: Path,
    course_dir: Path,
    copied: list[CopiedFile],
) -> None:
    manifest_path = repo_root / "资料清单.csv"
    manifest_bytes = manifest_path.read_bytes()
    has_bom = manifest_bytes.startswith(b"\xef\xbb\xbf")
    line_ending = "\r\n" if b"\r\n" in manifest_bytes else "\n"
    encoding = "utf-8-sig" if has_bom else "utf-8"
    with manifest_path.open(encoding=encoding, newline="") as handle:
        rows = list(csv.reader(handle))
    if not rows:
        raise RuntimeError("根资料清单为空")
    header = rows[0]
    course_prefix = f"{course_dir.relative_to(repo_root).as_posix()}/"
    raw_archive = repo_root / "00_原始压缩包" / ARCHIVE_NAME
    raw_archive_key = raw_archive.relative_to(repo_root).as_posix()
    previous = [
        row
        for row in rows[1:]
        if not row
        or (
            not row[0].startswith(course_prefix)
            and row[0] != raw_archive_key
        )
    ]

    def manifest_category(category: str) -> str:
        if category in {"讲义", "逐字稿", "字幕"}:
            return f"6.006{category}"
        if category.startswith("Problem Set "):
            return "6.006作业"
        if category.startswith(("Quiz ", "Final ")):
            return "6.006测验考试"
        if category == "Recitation":
            return "6.006习题课"
        if category.startswith("Problem Session "):
            return "6.006练习课"
        raise RuntimeError(f"未知的 6.006 资料分类：{category}")

    added = [
        [
            f"{course_dir.relative_to(repo_root).as_posix()}/{item.archive_path}",
            item.code,
            manifest_category(item.category),
            f"{(course_dir / item.archive_path).stat().st_size / 1024:.1f}",
        ]
        for item in copied
    ]
    added.append(
        [
            f"{course_dir.relative_to(repo_root).as_posix()}/06_课程信息/资源清单.csv",
            "",
            "6.006资料清单",
            f"{(course_dir / '06_课程信息' / '资源清单.csv').stat().st_size / 1024:.1f}",
        ]
    )
    added.insert(
        0,
        [
            raw_archive_key,
            "",
            "6.006原始资料包",
            f"{raw_archive.stat().st_size / 1024:.1f}",
        ],
    )
    with manifest_path.open("w", encoding=encoding, newline="") as handle:
        writer = csv.writer(handle, lineterminator=line_ending)
        writer.writerow(header)
        writer.writerows(previous)
        writer.writerows(added)


def validate_archive(
    course_dir: Path,
    repo_root: Path,
    copied: list[CopiedFile],
    video_rows: list[dict[str, str]],
    calendar: list[list[str]],
) -> None:
    expected = {
        "01_讲义_LectureNotes": 20,
        "02_逐字稿与字幕/transcripts": 32,
        "02_逐字稿与字幕/captions": 32,
        "03_作业_ProblemSets": 27,
        "04_测验与考试_Quizzes": 14,
        "05_习题课与练习课/Recitations": 19,
        "05_习题课与练习课/ProblemSessions": 18,
        "06_课程信息": 4,
    }
    for relative, expected_count in expected.items():
        actual_count = sum(
            path.is_file() for path in (course_dir / relative).iterdir()
        )
        if actual_count != expected_count:
            raise RuntimeError(
                f"{relative} 应有 {expected_count} 个文件，实际 {actual_count} 个"
            )
    if len(copied) != 162:
        raise RuntimeError(f"教学资源应复制 162 份，实际 {len(copied)} 份")
    if len(video_rows) != 32:
        raise RuntimeError(f"视频清单应有 32 条记录，实际 {len(video_rows)} 条")
    if len(calendar) != 14:
        raise RuntimeError(f"课程日历应有 14 周，实际 {len(calendar)} 周")
    for category, expected_unique in (
        ("讲义", 20),
        ("逐字稿", 32),
        ("字幕", 32),
    ):
        hashes = {item.sha256 for item in copied if item.category == category}
        if len(hashes) != expected_unique:
            raise RuntimeError(
                f"{category} 去重后应有 {expected_unique} 份，实际 {len(hashes)} 份"
            )
    for spec in LECTURES:
        for note in spec.notes:
            path = repo_root / "07_算法专题笔记" / note
            if not path.is_file():
                raise RuntimeError(f"课程索引引用了不存在的专题：{path}")
        for visualizer in spec.visualizers:
            path = repo_root / "08_算法可视化" / visualizer
            if not path.is_file():
                raise RuntimeError(f"课程索引引用了不存在的可视化器：{path}")
    required_links = [
        course_dir / "06_课程信息" / "课程大纲_摘要.md",
        course_dir / "06_课程信息" / "视频清单.csv",
        course_dir / "00_课程索引.md",
        course_dir.parent / "00_原始压缩包" / ARCHIVE_NAME,
    ]
    for path in required_links:
        if not path.is_file():
            raise RuntimeError(f"缺少必要输出：{path}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="导入 MIT OCW 6.006 Spring 2020 原始资料并生成课程索引"
    )
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT)
    parser.add_argument(
        "--repo-root",
        type=Path,
        default=Path(__file__).resolve().parents[1],
    )
    args = parser.parse_args()

    input_zip = args.input.expanduser().resolve()
    repo_root = args.repo_root.expanduser().resolve()
    if not input_zip.is_file():
        raise SystemExit(f"输入 ZIP 不存在：{input_zip}")
    if not repo_root.is_dir():
        raise SystemExit(f"仓库根目录不存在：{repo_root}")

    raw_target = repo_root / "00_原始压缩包" / ARCHIVE_NAME
    raw_target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(input_zip, raw_target)
    if sha256_file(input_zip) != sha256_file(raw_target):
        raise RuntimeError("原始 ZIP 复制后的 SHA-256 不一致")

    course_dir = repo_root / COURSE_DIR_NAME
    staging_dir = repo_root / f".{COURSE_DIR_NAME}.tmp"
    if staging_dir.exists():
        shutil.rmtree(staging_dir)
    staging_dir.mkdir(parents=True)
    copied = build_course(input_zip, repo_root, staging_dir)
    if course_dir.exists():
        shutil.rmtree(course_dir)
    staging_dir.rename(course_dir)
    update_root_manifest(repo_root, course_dir, copied)

    print("MIT 6.006 Spring 2020 导入完成")
    print(f"原始 ZIP：{raw_target.relative_to(repo_root)}")
    print(f"课程目录：{course_dir.relative_to(repo_root)}")
    print("教学文件：162（讲义 20、逐字稿 32、字幕 32、Problem Set 27、测验 14、Recitation 19、Problem Session 18）")
    print("课程信息：4；课程日历：14 周；视频记录：32")
    print("缺项：L21 无讲义；Problem Session 6 无视频；视频本体未打包")


if __name__ == "__main__":
    main()
