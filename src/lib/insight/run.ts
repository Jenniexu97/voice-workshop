import { readFileSync } from "node:fs"
import { join } from "node:path"
import { EMOTIONS, baseStopwords } from "./lexicon"
import { strategyMarkdown } from "./markdown"
import { loadComments } from "./parse"
import { buildPhase1, phase1Markdown, prepareComments } from "./phase1"
import { getSegmenter } from "./segment"
import { buildBestSelf, buildCandidates, buildTensions, buildThemes, buildTruths, summaryLines } from "./synthesize"
import type { Report, ReportMeta } from "./types"
import { singaporeDate, splitList } from "./text"

export const SAMPLE_PATH = join(
  process.cwd(),
  "OgilvySkill/Ogilvy-social-insight-strategy/examples/banyerxian-xiaohongshu.csv",
)

export function readSampleBuffer(): Buffer {
  return readFileSync(SAMPLE_PATH)
}

function stopSet(brand: string, source: string, extra: string[]): Set<string> {
  const stop = baseStopwords()
  const add = (value: string) => {
    const trimmed = value.trim()
    if (!trimmed) return
    stop.add(trimmed)
    for (const piece of getSegmenter().tag(trimmed, false)) {
      const word = piece.word.trim()
      if ([...word].length >= 2) stop.add(word)
    }
  }
  add(brand)
  add(source)
  for (const word of extra) add(word)
  for (const emotion of EMOTIONS) stop.delete(emotion.word)
  return stop
}

export function analyzeComments(input: {
  buffer: Buffer
  filename: string
  brand: string
  source: string
  stopwords?: string
  sample?: boolean
}): Report {
  const brand = input.brand.trim()
  const source = input.source.trim()
  if (!brand) throw new Error("请填写品牌或产品名。它会出现在报告抬头和大理想句子里。")
  if (!source) throw new Error("请填写数据来源，例如小红书、抖音、微博或京东评价。不要留空，也不要沿用上一次的平台。")
  if ([...brand].length > 40) throw new Error("品牌名请控制在 40 个字以内。")
  if ([...source].length > 40) throw new Error("数据来源请控制在 40 个字以内。")
  const extra = splitList(input.stopwords ?? "").slice(0, 40)
  const table = loadComments(input.buffer, input.filename)
  const comments = prepareComments(table.rows, stopSet(brand, source, extra))
  const likesKnown = Boolean(table.likeColumn) && comments.some((comment) => comment.likes > 0)
  const phasePartial = buildPhase1(comments, likesKnown)
  const metaBase = {
    dateLabel: singaporeDate(),
    brand,
    source,
    fileName: input.filename,
    rawRows: table.rawRows,
    validComments: table.rows.length + table.duplicateDropped,
    dedupedComments: comments.length,
    shortDropped: table.shortDropped,
    blankDropped: table.blankDropped,
    duplicateDropped: table.duplicateDropped,
    truncated: table.truncated,
    commentColumn: table.commentColumn,
    likeColumn: table.likeColumn,
    sourceColumn: table.sourceColumn,
    headers: table.headers,
    extraStopwords: extra,
    sample: Boolean(input.sample),
  } satisfies ReportMeta
  const phase1 = {
    ...phasePartial,
    markdown: phase1Markdown(phasePartial, {
      ...metaBase,
      likesKnown,
    }),
  }
  const themes = buildThemes(comments)
  const truths = buildTruths(themes)
  const tensions = buildTensions(themes, comments)
  const bestSelf = buildBestSelf(comments, brand)
  const ideals = buildCandidates(tensions, comments, themes, brand, bestSelf.discovered)
  const summary = summaryLines({ themes, truths, tensions, candidates: ideals.candidates })
  const report: Report = {
    meta: metaBase,
    phase1,
    themes,
    truths,
    tensions,
    bestSelf,
    candidates: ideals.candidates,
    recommendedId: ideals.recommendedId,
    recommendation: ideals.recommendation,
    summary,
    strategyMarkdown: "",
  }
  report.strategyMarkdown = strategyMarkdown(report)
  return report
}
