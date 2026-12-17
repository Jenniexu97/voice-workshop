import { EMOTIONS } from "./lexicon"
import { contentTokens } from "./segment"
import type { EmotionStat, LoadedRow, Phase1, PreparedComment, TopWord, Voice } from "./types"
import { DOMAINS } from "./types"
import { mdCell, scanEmotions, sliceAround } from "./text"

export function prepareComments(rows: LoadedRow[], stop: Set<string>): PreparedComment[] {
  return rows.map((row) => {
    const { tokens, pos } = contentTokens(row.text, stop)
    return {
      ...row,
      tokens,
      pos,
      emotions: scanEmotions(row.text, tokens, EMOTIONS),
    }
  })
}

function modePos(comments: PreparedComment[], word: string): string {
  const counts = new Map<string, number>()
  for (const comment of comments) {
    const tag = comment.pos.get(word)
    if (!tag) continue
    counts.set(tag, (counts.get(tag) ?? 0) + 1)
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
  return top?.[0] ?? "—"
}

export function buildPhase1(comments: PreparedComment[], likesKnown: boolean): Omit<Phase1, "markdown"> {
  const tf = new Map<string, number>()
  const df = new Map<string, number>()
  for (const comment of comments) {
    const seen = new Set<string>()
    for (const token of comment.tokens) {
      tf.set(token, (tf.get(token) ?? 0) + 1)
      if (!seen.has(token)) {
        seen.add(token)
        df.set(token, (df.get(token) ?? 0) + 1)
      }
    }
  }
  const emotionByWord = new Map(EMOTIONS.map((entry) => [entry.word, entry]))
  const ranked = [...tf.entries()]
    .filter(([word, count]) => count >= 2 && (df.get(word) ?? 0) >= 2)
    .sort((a, b) => b[1] - a[1] || (df.get(b[0]) ?? 0) - (df.get(a[0]) ?? 0) || a[0].localeCompare(b[0], "zh"))
    .slice(0, 25)

  const topWords: TopWord[] = ranked.map(([word, count], index) => {
    const emotion = emotionByWord.get(word)
    const holders = comments
      .filter((comment) => comment.text.includes(word) || comment.tokens.includes(word))
      .sort((a, b) => b.likes - a.likes || a.text.length - b.text.length)
    const excerpts: string[] = []
    const seen = new Set<string>()
    for (const comment of holders) {
      const key = comment.text
      if (seen.has(key)) continue
      seen.add(key)
      excerpts.push(sliceAround(comment.text, word))
      if (excerpts.length === 2) break
    }
    return {
      rank: index + 1,
      word,
      pos: modePos(comments, word),
      tf: count,
      df: df.get(word) ?? 0,
      domain: emotion?.domain ?? "—",
      label: emotion?.label ?? "—",
      weight: emotion ? String(emotion.weight) : "—",
      excerpts,
    }
  })

  const emotions: EmotionStat[] = EMOTIONS.map((entry) => {
    const hits = comments.filter((comment) => comment.emotions.some((item) => item.word === entry.word))
    const quote =
      hits.sort((a, b) => b.likes - a.likes)[0]?.text ?? ""
    return {
      word: entry.word,
      domain: entry.domain,
      label: entry.label,
      weight: entry.weight,
      valence: entry.valence,
      motive: entry.motive,
      hits: hits.length,
      quote,
    }
  })
    .filter((row) => row.hits > 0)
    .sort((a, b) => b.hits * b.weight - a.hits * a.weight || b.hits - a.hits)

  const ordered = likesKnown
    ? [...comments].sort((a, b) => b.likes - a.likes || a.text.localeCompare(b.text, "zh"))
    : comments
  const voices: Voice[] = ordered.slice(0, 100).map((comment) => ({
    likes: comment.likes,
    sourceFile: comment.sourceFile || "—",
    text: comment.text,
  }))

  return { topWords, emotions, voices }
}

export function phase1Markdown(
  partial: Omit<Phase1, "markdown">,
  heading: {
    brand: string
    source: string
    dateLabel: string
    rawRows: number
    validComments: number
    dedupedComments: number
    shortDropped: number
    duplicateDropped: number
    commentColumn: string
    likeColumn: string | null
    sourceColumn: string | null
    extraStopwords: string[]
    likesKnown: boolean
  },
): string {
  const lines: string[] = []
  lines.push(`# 初洗报告 · ${heading.brand}`)
  lines.push("")
  lines.push("| 项目 | 内容 |")
  lines.push("| --- | --- |")
  lines.push(`| 日期 | ${mdCell(heading.dateLabel)} |`)
  lines.push(`| 品牌 | ${mdCell(heading.brand)} |`)
  lines.push(`| 数据源 | ${mdCell(heading.source)} |`)
  lines.push(`| 评论列 | ${mdCell(heading.commentColumn)} |`)
  lines.push(`| 点赞列 | ${heading.likeColumn ? mdCell(heading.likeColumn) : "未识别，点赞按 0 计，原音不全按热度排序"} |`)
  lines.push(`| 来源文件列 | ${heading.sourceColumn ? mdCell(heading.sourceColumn) : "未识别"} |`)
  lines.push(`| 原始数据行 | ${heading.rawRows} |`)
  lines.push(`| 有效评论 | ${heading.validComments}（不少于 3 个字，已去空白） |`)
  lines.push(`| 去重后 | ${heading.dedupedComments} |`)
  lines.push(`| 剔除过短 | ${heading.shortDropped} |`)
  lines.push(`| 剔除重复 | ${heading.duplicateDropped} |`)
  lines.push(`| 额外停用词 | ${heading.extraStopwords.length ? heading.extraStopwords.map((word) => mdCell(word)).join("、") : "无"} |`)
  lines.push("")
  lines.push("本报告是机械层中间产物：高频词、情绪标注、原音摘录。它不下动机结论，也不写文化张力或 Brand Big IdeaL。")
  lines.push("")
  lines.push("## 一、高频词矩阵（Top 25）")
  lines.push("")
  lines.push("jieba 词性标注后保留名词、形容词、动词及成语。已去掉停用词、品牌名和单字（情绪词典中的单字除外）。词频是出现次数，覆盖评论是有多少条评论包含该词。")
  lines.push("")
  lines.push("| 排名 | 词 | 词性 | 词频 | 覆盖评论 | 张力域 | 情绪标签 | 权重 | 原音切片 1 | 原音切片 2 |")
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |")
  if (partial.topWords.length === 0) {
    lines.push("| — | — | — | — | — | — | — | — | 没有足够重复的词 | — |")
  }
  for (const word of partial.topWords) {
    lines.push(
      `| ${word.rank} | ${mdCell(word.word, 12)} | ${mdCell(word.pos, 8)} | ${word.tf} | ${word.df} | ${word.domain} | ${word.label} | ${word.weight} | ${mdCell(word.excerpts[0] ?? "—")} | ${mdCell(word.excerpts[1] ?? "—")} |`,
    )
  }
  lines.push("")
  lines.push("## 二、情绪标注矩阵")
  lines.push("")
  lines.push("内置情绪词典按奥美四大张力域归类。命中数按评论计：一条评论里同一个词只计一次。两字及以上的词按原文最长匹配，避免「松弛」被算进「松弛感」，也避免「装」被算进「包装」。单字只在分词把它单独切开时才计数。权重是词典权重，不是模型打分。")
  lines.push("")
  for (const domain of DOMAINS) {
    const rows = partial.emotions.filter((row) => row.domain === domain)
    lines.push(`### ${domain}`)
    lines.push("")
    if (rows.length === 0) {
      lines.push("这一域没有命中。")
      lines.push("")
      continue
    }
    lines.push("| 情绪词 | 标签 | 权重 | 倾向 | 命中评论 | 代表原音 |")
    lines.push("| --- | --- | --- | --- | --- | --- |")
    for (const row of rows) {
      const lean = row.valence === "positive" ? "正向" : row.valence === "negative" ? "负向" : "混杂"
      lines.push(`| ${mdCell(row.word, 12)} | ${mdCell(row.label, 12)} | ${row.weight} | ${lean} | ${row.hits} | ${mdCell(row.quote, 80)} |`)
    }
    lines.push("")
  }
  lines.push("## 三、原音全览")
  lines.push("")
  lines.push(
    heading.likesKnown
      ? "按点赞从高到低，全文去重后保留前 100 条。原文语气和错字保留。"
      : "数据里没有点赞列，因此不能按热度排序。下面按原文排序，去重后保留前 100 条。",
  )
  lines.push("")
  lines.push("| # | 点赞 | 来源文件 | 原文 |")
  lines.push("| --- | --- | --- | --- |")
  partial.voices.forEach((voice, index) => {
    lines.push(`| ${index + 1} | ${heading.likesKnown ? voice.likes : "—"} | ${mdCell(voice.sourceFile, 20)} | ${mdCell(voice.text, 180)} |`)
  })
  lines.push("")
  return lines.join("\n")
}
