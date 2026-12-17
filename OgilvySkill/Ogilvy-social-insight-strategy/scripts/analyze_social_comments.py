#!/usr/bin/env python3
"""Phase 1 mechanical cleaning: jieba, emotion scan, original voices.

Phase 2 and Phase 3 are not decided here. They run in the studio, from the
wash report this script writes.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from ogilvy.phase1 import InputError, analyze, render_markdown  # noqa: E402


def split_stopwords(value: str) -> list[str]:
    return [item.strip() for item in value.replace("，", ",").replace("、", ",").split(",") if item.strip()]


def main() -> int:
    parser = argparse.ArgumentParser(description="把社交评论洗成高频词、情绪矩阵和原音摘录。")
    parser.add_argument("input_file", help="评论文件：Excel / CSV / TSV / TXT")
    parser.add_argument("output_file", help="初洗报告 Markdown 路径")
    parser.add_argument("--source", required=True, help="数据平台，如小红书、抖音、微博、京东评价")
    parser.add_argument("--brand", required=True, help="被分析的品牌、产品或 IP")
    parser.add_argument("--stopwords", default="", help="额外停用词，逗号分隔")
    parser.add_argument("--json", dest="json_out", default="", help="可选：同时写出结构化 JSON")
    args = parser.parse_args()
    if not args.source.strip() or not args.brand.strip():
        parser.error("请填写 --source 和 --brand。平台和品牌都不要写死。")
    try:
        report = analyze(Path(args.input_file), args.brand.strip(), args.source.strip(), split_stopwords(args.stopwords))
    except InputError as error:
        print(str(error), file=sys.stderr)
        return 2
    now = datetime.now(ZoneInfo("Asia/Singapore"))
    date_label = f"{now.year}年{now.month}月{now.day}日（新加坡时间）"
    markdown = render_markdown(report, date_label)
    output = Path(args.output_file)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(markdown, encoding="utf-8")
    if args.json_out:
        target = Path(args.json_out)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"已写入初洗报告：{output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
