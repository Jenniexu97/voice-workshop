from __future__ import annotations

import json
import re
import warnings
from collections import Counter, defaultdict
from pathlib import Path

import jieba
import jieba.posseg as pseg
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
LEXICON = ROOT / "lexicon"
DOMAINS = ["身份认同", "社会角色", "情感缺失", "生活方式"]
COMMENT_ALIASES = [
    "评论内容", "用户评论", "评论正文", "评论", "留言", "评价内容", "评价", "反馈",
    "正文", "文本", "文案", "说说", "内容", "comment", "comments", "content", "text",
    "review", "reviews", "message", "body", "caption",
]
LIKE_ALIASES = ["点赞数", "点赞量", "点赞", "赞数", "赞", "喜欢数", "喜欢", "热度", "likes", "like", "upvote", "upvotes"]
SOURCE_ALIASES = ["来源文件", "来源", "文件名", "sourcefile", "source", "文件"]
HEADER_REJECT = ["时间", "日期", "date", "time", "id", "昵称", "用户名", "作者", "author", "链接", "url", "标题"]


class InputError(Exception):
    pass


def load_lexicon() -> tuple[list[dict], set[str], list[dict]]:
    emotions = json.loads((LEXICON / "emotions.json").read_text(encoding="utf-8"))
    stopwords = set(json.loads((LEXICON / "stopwords.json").read_text(encoding="utf-8")))
    userdict = json.loads((LEXICON / "userdict.json").read_text(encoding="utf-8"))
    emotion_words = {item["word"] for item in emotions}
    stopwords -= emotion_words
    return emotions, stopwords, userdict


def prepare_jieba(userdict: list[dict]) -> None:
    for item in userdict:
        jieba.add_word(item["word"], int(item["freq"]), item["pos"])


def norm_header(value: str) -> str:
    return re.sub(r"[\s_\-./]", "", str(value).strip().lower())


def header_score(header: str, aliases: list[str]) -> int:
    norm = norm_header(header)
    if not norm or any(piece in norm for piece in HEADER_REJECT):
        return 0
    best = 0
    for alias in aliases:
        key = alias.lower()
        if norm == key:
            best = max(best, 100)
        elif key in norm and len(key) >= 2:
            best = max(best, 60 + len(key))
    return best


def pick_column(headers: list[str], aliases: list[str]) -> int:
    best = 0
    index = -1
    for i, header in enumerate(headers):
        score = header_score(header, aliases)
        if score > best:
            best = score
            index = i
    return index


def parse_likes(value) -> int:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return 0
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return max(0, int(round(float(value))))
    raw = re.sub(r"[,，+\s]", "", str(value).strip())
    if not raw or raw.lower() == "nan":
        return 0
    wan = re.fullmatch(r"([\d.]+)[万wW]", raw)
    if wan:
        return max(0, int(round(float(wan.group(1)) * 10000)))
    qian = re.fullmatch(r"([\d.]+)[千kK]", raw)
    if qian:
        return max(0, int(round(float(qian.group(1)) * 1000)))
    match = re.search(r"[\d.]+", raw)
    if not match:
        return 0
    return max(0, int(round(float(match.group(0)))))


def visible_len(text: str) -> int:
    return len(re.sub(r"\s+", "", text))


def normalize_key(text: str) -> str:
    return re.sub(r"[\s，。！？、,.!?;；:：~～“”\"「」『』‘’'（）()【】\[\]…—\-]", "", text).lower()


def read_text(path: Path) -> str:
    raw = path.read_bytes()
    if raw.startswith(b"\xef\xbb\xbf"):
        raw = raw[3:]
    for encoding in ("utf-8", "gb18030"):
        try:
            return raw.decode(encoding)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")


def detect_delimiter(text: str) -> str | None:
    lines = [line for line in text.splitlines() if line.strip()][:25]
    if not lines:
        return None

    def score(delimiter: str) -> int:
        return sum(1 for line in lines if len(split_line(line, delimiter)) > 1)

    ranked = sorted((("\t", score("\t")), (",", score(",")), (";", score(";")), ("|", score("|"))), key=lambda item: item[1], reverse=True)
    if ranked[0][1] < max(2, (len(lines) + 1) // 2):
        return None
    return ranked[0][0]


def split_line(line: str, delimiter: str) -> list[str]:
    cells: list[str] = []
    current: list[str] = []
    quoted = False
    i = 0
    while i < len(line):
        char = line[i]
        if quoted:
            if char == '"':
                if i + 1 < len(line) and line[i + 1] == '"':
                    current.append('"')
                    i += 2
                    continue
                quoted = False
            else:
                current.append(char)
            i += 1
            continue
        if char == '"':
            quoted = True
        elif char == delimiter:
            cells.append("".join(current).strip())
            current = []
        else:
            current.append(char)
        i += 1
    cells.append("".join(current).strip())
    return cells


def frame_from_rows(rows: list[list[str]], sheet: str) -> tuple[list[dict], dict]:
    if not rows:
        raise InputError("文件里没有读到数据行。")
    width = max(len(row) for row in rows)
    headerless = width <= 2 and visible_len(rows[0][0] if rows[0] else "") >= 8 and pick_column(rows[0], COMMENT_ALIASES) < 0
    headers = ["评论"] if headerless else [(cell or f"列{index + 1}") for index, cell in enumerate(rows[0])]
    body = rows if headerless else rows[1:]
    comment_index = 0 if headerless else pick_column(headers, COMMENT_ALIASES)
    if comment_index < 0 and len(headers) == 1:
        comment_index = 0
    if comment_index < 0:
        shown = "、".join(header for header in headers if header) or "（空）"
        raise InputError(f"没有找到评论文本列。识别到的表头是：{shown}。请保留一列「评论」「内容」或「留言」。")
    like_index = -1 if headerless else pick_column(headers, LIKE_ALIASES)
    source_index = -1 if headerless else pick_column(headers, SOURCE_ALIASES)
    records = []
    for row in body:
        text = row[comment_index].strip() if comment_index < len(row) else ""
        source = row[source_index].strip() if source_index >= 0 and source_index < len(row) else ""
        likes = parse_likes(row[like_index]) if like_index >= 0 and like_index < len(row) else 0
        records.append({"text": re.sub(r"\s+", " ", text).strip(), "likes": likes, "source": source or sheet})
    meta = {
        "comment_column": headers[comment_index],
        "like_column": headers[like_index] if like_index >= 0 else None,
        "source_column": headers[source_index] if source_index >= 0 else None,
        "headers": headers,
    }
    return records, meta


def load_tables(path: Path) -> list[tuple[str, list[list[str]]]]:
    suffix = path.suffix.lower()
    if suffix in {".xlsx", ".xlsm", ".xls"}:
        engine = "xlrd" if suffix == ".xls" else "openpyxl"
        with warnings.catch_warnings():
            warnings.filterwarnings("ignore", message=".*xlrd engine is deprecated.*")
            sheets = pd.read_excel(path, sheet_name=None, engine=engine, dtype=object)
        tables = []
        for name, frame in sheets.items():
            frame = frame.fillna("")
            header = [str(col) for col in frame.columns]
            body = [[str(value) if value is not None else "" for value in row] for row in frame.itertuples(index=False, name=None)]
            tables.append((str(name), [header, *body]))
        return tables
    text = read_text(path)
    delimiter = "\t" if suffix == ".tsv" else "," if suffix == ".csv" else detect_delimiter(text)
    if delimiter is None:
        lines = [line.strip() for line in text.splitlines() if line.strip()]
        return [("", [[line] for line in lines])]
    rows = [split_line(line, delimiter) for line in text.splitlines() if line.strip()]
    return [("", rows)]


def load_comments(path: Path) -> tuple[list[dict], dict]:
    if not path.exists():
        raise InputError(f"找不到文件：{path}")
    tables = load_tables(path)
    merged: list[dict] = []
    meta = None
    raw_rows = 0
    for name, rows in tables:
        try:
            records, this_meta = frame_from_rows(rows, name if len(tables) > 1 else "")
        except InputError:
            if len(tables) == 1:
                raise
            continue
        meta = this_meta
        raw_rows += len(records)
        merged.extend(records)
    if meta is None:
        raise InputError("没有找到评论文本列。")
    blank = short = 0
    cleaned = []
    for row in merged:
        text = row["text"]
        if not text or text.startswith("="):
            blank += 1
            continue
        if visible_len(text) < 3:
            short += 1
            continue
        cleaned.append({**row, "text": text[:2000]})
    best: dict[str, dict] = {}
    duplicate = 0
    for row in cleaned:
        key = normalize_key(row["text"])
        previous = best.get(key)
        if previous is None:
            best[key] = row
            continue
        duplicate += 1
        if row["likes"] > previous["likes"]:
            best[key] = row
    rows = list(best.values())
    if len(rows) < 5:
        raise InputError(f"有效评论只有 {len(rows)} 条。需要至少 5 条不少于 3 个字的评论文本。")
    meta.update({
        "raw_rows": raw_rows,
        "short_dropped": short,
        "blank_dropped": blank,
        "duplicate_dropped": duplicate,
        "deduped": len(rows),
        "valid": len(cleaned),
    })
    return rows, meta


def allowed_pos(tag: str) -> bool:
    return tag.startswith(("n", "a", "v")) or tag in {"i", "l", "j"}


def content_tokens(text: str, stop: set[str], single: set[str]) -> list[tuple[str, str]]:
    tokens = []
    for word, tag in pseg.cut(text):
        word = word.strip()
        if not word or word in stop or word.lower() in stop or re.fullmatch(r"\d+(\.\d+)?", word):
            continue
        if len(word) < 2 and word not in single:
            continue
        if not allowed_pos(tag) and word not in single:
            continue
        tokens.append((word, tag))
    return tokens


def scan_emotions(text: str, tokens: list[str], emotions: list[dict]) -> list[dict]:
    token_set = set(tokens)
    found = []
    seen = set()
    occupied: list[tuple[int, int]] = []
    long = sorted((item for item in emotions if len(item["word"]) >= 2), key=lambda item: (-len(item["word"]), -item["weight"]))
    for entry in long:
        word = entry["word"]
        start = 0
        while start <= len(text) - len(word):
            index = text.find(word, start)
            if index < 0:
                break
            end = index + len(word)
            if not any(index < stop and end > begin for begin, stop in occupied):
                occupied.append((index, end))
                if word not in seen:
                    seen.add(word)
                    found.append(entry)
            start = end
    for entry in emotions:
        if len(entry["word"]) == 1 and entry["word"] not in seen and entry["word"] in token_set:
            seen.add(entry["word"])
            found.append(entry)
    return found


def slice_around(text: str, word: str) -> str:
    clean = re.sub(r"\s+", " ", text).strip()
    index = clean.find(word)
    if index < 0 or len(clean) <= 72:
        return clean
    start = max(0, index - 26)
    end = min(len(clean), index + len(word) + 26)
    return f"{'…' if start else ''}{clean[start:end].strip()}{'…' if end < len(clean) else ''}"


def cell(value: str, limit: int = 90) -> str:
    flat = re.sub(r"\s+", " ", str(value)).replace("|", "\\|").strip()
    return flat if len(flat) <= limit else flat[:limit] + "…"


def build_stop(base: set[str], emotions: list[dict], brand: str, source: str, extra: list[str]) -> set[str]:
    stop = set(base)
    for value in [brand, source, *extra]:
        value = value.strip()
        if not value:
            continue
        stop.add(value)
        for word, _tag in pseg.cut(value):
            if len(word.strip()) >= 2:
                stop.add(word.strip())
    for entry in emotions:
        stop.discard(entry["word"])
    return stop


def analyze(path: Path, brand: str, source: str, extra_stopwords: list[str]) -> dict:
    emotions, base_stop, userdict = load_lexicon()
    prepare_jieba(userdict)
    rows, meta = load_comments(path)
    stop = build_stop(base_stop, emotions, brand, source, extra_stopwords)
    single = {item["word"] for item in emotions if len(item["word"]) == 1}
    prepared = []
    for row in rows:
        tokens = content_tokens(row["text"], stop, single)
        prepared.append({
            **row,
            "tokens": tokens,
            "emotions": scan_emotions(row["text"], [word for word, _tag in tokens], emotions),
        })
    tf: Counter[str] = Counter()
    df: Counter[str] = Counter()
    pos_counts: dict[str, Counter[str]] = defaultdict(Counter)
    for comment in prepared:
        seen = set()
        for word, tag in comment["tokens"]:
            tf[word] += 1
            pos_counts[word][tag] += 1
            if word not in seen:
                seen.add(word)
                df[word] += 1
    emotion_by_word = {item["word"]: item for item in emotions}
    ranked = sorted((word for word, count in tf.items() if count >= 2 and df[word] >= 2), key=lambda word: (-tf[word], -df[word], word))[:25]
    top_words = []
    for rank, word in enumerate(ranked, start=1):
        holders = sorted((comment for comment in prepared if word in comment["text"] or any(token == word for token, _tag in comment["tokens"])), key=lambda comment: (-comment["likes"], len(comment["text"])))
        excerpts = []
        seen_text = set()
        for comment in holders:
            if comment["text"] in seen_text:
                continue
            seen_text.add(comment["text"])
            excerpts.append(slice_around(comment["text"], word))
            if len(excerpts) == 2:
                break
        emotion = emotion_by_word.get(word)
        top_words.append({
            "rank": rank,
            "word": word,
            "pos": pos_counts[word].most_common(1)[0][0] if pos_counts[word] else "—",
            "tf": tf[word],
            "df": df[word],
            "domain": emotion["domain"] if emotion else "—",
            "label": emotion["label"] if emotion else "—",
            "weight": str(emotion["weight"]) if emotion else "—",
            "excerpts": excerpts,
        })
    emotion_rows = []
    for entry in emotions:
        hits = [comment for comment in prepared if any(item["word"] == entry["word"] for item in comment["emotions"])]
        if not hits:
            continue
        hits.sort(key=lambda comment: -comment["likes"])
        emotion_rows.append({**entry, "hits": len(hits), "quote": hits[0]["text"]})
    emotion_rows.sort(key=lambda row: (-(row["hits"] * row["weight"]), -row["hits"]))
    likes_known = bool(meta["like_column"]) and any(comment["likes"] > 0 for comment in prepared)
    ordered = sorted(prepared, key=lambda comment: (-comment["likes"], comment["text"])) if likes_known else prepared
    voices = [{"likes": comment["likes"], "source": comment["source"] or "—", "text": comment["text"]} for comment in ordered[:100]]
    return {
        "brand": brand,
        "source": source,
        "extra": extra_stopwords,
        "meta": meta,
        "likes_known": likes_known,
        "top_words": top_words,
        "emotions": emotion_rows,
        "voices": voices,
    }


def render_markdown(report: dict, date_label: str) -> str:
    meta = report["meta"]
    lines = [
        f"# 初洗报告 · {report['brand']}",
        "",
        "| 项目 | 内容 |",
        "| --- | --- |",
        f"| 日期 | {cell(date_label)} |",
        f"| 品牌 | {cell(report['brand'])} |",
        f"| 数据源 | {cell(report['source'])} |",
        f"| 评论列 | {cell(meta['comment_column'])} |",
        f"| 点赞列 | {cell(meta['like_column']) if meta['like_column'] else '未识别，点赞按 0 计，原音不全按热度排序'} |",
        f"| 来源文件列 | {cell(meta['source_column']) if meta['source_column'] else '未识别'} |",
        f"| 原始数据行 | {meta['raw_rows']} |",
        f"| 有效评论 | {meta['valid']}（不少于 3 个字，已去空白） |",
        f"| 去重后 | {meta['deduped']} |",
        f"| 剔除过短 | {meta['short_dropped']} |",
        f"| 剔除重复 | {meta['duplicate_dropped']} |",
        f"| 额外停用词 | {'、'.join(report['extra']) if report['extra'] else '无'} |",
        "",
        "本报告是机械层中间产物：高频词、情绪标注、原音摘录。它不下动机结论，也不写文化张力或 Brand Big IdeaL。",
        "",
        "## 一、高频词矩阵（Top 25）",
        "",
        "jieba 词性标注后保留名词、形容词、动词及成语。已去掉停用词、品牌名和单字（情绪词典中的单字除外）。",
        "",
        "| 排名 | 词 | 词性 | 词频 | 覆盖评论 | 张力域 | 情绪标签 | 权重 | 原音切片 1 | 原音切片 2 |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    if not report["top_words"]:
        lines.append("| — | — | — | — | — | — | — | — | 没有足够重复的词 | — |")
    for word in report["top_words"]:
        excerpts = word["excerpts"] + ["—", "—"]
        lines.append(
            f"| {word['rank']} | {cell(word['word'], 12)} | {cell(word['pos'], 8)} | {word['tf']} | {word['df']} | {word['domain']} | {word['label']} | {word['weight']} | {cell(excerpts[0])} | {cell(excerpts[1])} |"
        )
    lines.extend(["", "## 二、情绪标注矩阵", "", "内置情绪词典按奥美四大张力域归类。命中数按评论计。两字及以上按原文最长匹配。权重是词典权重。", ""])
    for domain in DOMAINS:
        rows = [row for row in report["emotions"] if row["domain"] == domain]
        lines.append(f"### {domain}")
        lines.append("")
        if not rows:
            lines.extend(["这一域没有命中。", ""])
            continue
        lines.extend(["| 情绪词 | 标签 | 权重 | 倾向 | 命中评论 | 代表原音 |", "| --- | --- | --- | --- | --- | --- |"])
        for row in rows:
            lean = {"positive": "正向", "negative": "负向"}.get(row["valence"], "混杂")
            lines.append(f"| {cell(row['word'], 12)} | {cell(row['label'], 12)} | {row['weight']} | {lean} | {row['hits']} | {cell(row['quote'], 80)} |")
        lines.append("")
    lines.extend([
        "## 三、原音全览",
        "",
        "按点赞从高到低，全文去重后保留前 100 条。原文语气和错字保留。" if report["likes_known"] else "数据里没有点赞列，因此不能按热度排序。下面按读入顺序，去重后保留前 100 条。",
        "",
        "| # | 点赞 | 来源文件 | 原文 |",
        "| --- | --- | --- | --- |",
    ])
    for index, voice in enumerate(report["voices"], start=1):
        likes = voice["likes"] if report["likes_known"] else "—"
        lines.append(f"| {index} | {likes} | {cell(voice['source'], 20)} | {cell(voice['text'], 180)} |")
    lines.append("")
    return "\n".join(lines)
