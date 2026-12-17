import csv
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import xlwt
from openpyxl import Workbook

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "analyze_social_comments.py"
SAMPLE = ROOT / "examples" / "banyerxian-xiaohongshu.csv"
sys.path.insert(0, str(ROOT))

from ogilvy.phase1 import InputError, analyze, load_comments, parse_likes  # noqa: E402


class Phase1Test(unittest.TestCase):
    def test_likes_and_columns(self):
        self.assertEqual(parse_likes("1.2万"), 12000)
        self.assertEqual(parse_likes("8千"), 8000)
        rows = [
            ["评论时间", "留言", "点赞"],
            ["周一", "加班以后只想把鞋脱掉", "12"],
            ["周二", "一个人住烧水就算陪伴呀", "3"],
            ["周三", "包装很美味道一般般", "1.2万"],
            ["周四", "送领导会不会太刻意啊", "4"],
            ["周五", "失眠的时候治愈两个字很假", "9"],
        ]
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "notes.csv"
            with path.open("w", encoding="utf-8", newline="") as handle:
                csv.writer(handle).writerows(rows)
            comments, meta = load_comments(path)
        self.assertEqual(meta["comment_column"], "留言")
        self.assertEqual(comments[0]["text"].startswith("加班"), True)
        self.assertEqual(max(comment["likes"] for comment in comments), 12000)

    def test_short_rows_dropped_and_brand_not_in_top(self):
        report = analyze(SAMPLE, "半日闲", "小红书", ["便利店"])
        self.assertGreaterEqual(report["meta"]["deduped"], 80)
        self.assertTrue(any(row["word"] == "失眠" and row["hits"] > 0 for row in report["emotions"]))
        self.assertFalse(any(word["word"] == "半日闲" for word in report["top_words"]))
        self.assertFalse(any(word["word"] == "便利店" for word in report["top_words"]))
        self.assertIn("高频词矩阵", __import__("ogilvy.phase1", fromlist=["render_markdown"]).render_markdown(report, "2026年12月17日（新加坡时间）"))

    def test_tsv_txt_xlsx_xls_and_cli(self):
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            tsv = folder / "comments.tsv"
            tsv.write_text(
                "内容\t点赞数\n加班夜只想下班\t3\n松弛感看起来像人设\t8\n一个人住靠烧水陪伴\t2\n包装好看味道一般\t4\n送礼给领导太刻意\t1\n",
                encoding="utf-8",
            )
            loaded, meta = load_comments(tsv)
            self.assertEqual(meta["comment_column"], "内容")
            self.assertEqual(len(loaded), 5)

            txt = folder / "notes.txt"
            txt.write_text("加班以后只想把今天喝完\n失眠到两点还在刷手机\n一个人住的晚上太静了\n这罐茶包装很美味道淡\n送妈妈又怕她说乱花钱\n", encoding="utf-8")
            loaded, _meta = load_comments(txt)
            self.assertEqual(len(loaded), 5)

            book = Workbook()
            sheet = book.active
            sheet.title = "评价"
            sheet.append(["评价", "赞"])
            for text, likes in [
                ("加班到十一点才下班", 3),
                ("松弛感是不是装出来的", 6),
                ("独居夜里想要一点陪伴", 2),
                ("出片很好看味道很普通", 4),
                ("智商税还是值得自己留", 1),
            ]:
                sheet.append([text, likes])
            xlsx = folder / "reviews.xlsx"
            book.save(xlsx)
            loaded, meta = load_comments(xlsx)
            self.assertEqual(meta["comment_column"], "评价")
            self.assertEqual(len(loaded), 5)

            xls = folder / "old.xls"
            legacy = xlwt.Workbook()
            legacy_sheet = legacy.add_sheet("留言")
            legacy_sheet.write(0, 0, "留言")
            legacy_sheet.write(0, 1, "点赞数")
            for index, text in enumerate(["加班写到没知觉", "人设比休息还累", "熬夜之后胃不舒服", "一个人的晚饭很静", "礼物送出去对方只说好看"], start=1):
                legacy_sheet.write(index, 0, text)
                legacy_sheet.write(index, 1, index)
            legacy.save(str(xls))
            loaded, meta = load_comments(xls)
            self.assertEqual(meta["comment_column"], "留言")
            self.assertEqual(len(loaded), 5)

            output = folder / "out" / "初洗报告.md"
            completed = subprocess.run(
                [sys.executable, str(SCRIPT), str(SAMPLE), str(output), "--source", "小红书", "--brand", "半日闲", "--stopwords", "便利店,罐子"],
                check=False,
                capture_output=True,
                text=True,
            )
            self.assertEqual(completed.returncode, 0, completed.stderr)
            text = output.read_text(encoding="utf-8")
            self.assertIn("初洗报告 · 半日闲", text)
            self.assertIn("小红书", text)
            self.assertIn("情绪标注矩阵", text)
            self.assertNotIn("### Level 4", text)

    def test_missing_comment_column(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "bad.csv"
            path.write_text("用户名,时间\n甲,周一\n乙,周二\n", encoding="utf-8")
            with self.assertRaises(InputError):
                load_comments(path)


if __name__ == "__main__":
    unittest.main()
