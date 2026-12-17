import * as XLSX from "xlsx"
import type { LoadedRow } from "./types"
import {
  cellPlain,
  decodeBuffer,
  detectDelimiter,
  normalizeKey,
  parseDelimited,
  parseLikes,
  visibleLength,
} from "./text"

const COMMENT_HEADERS = [
  "评论内容",
  "用户评论",
  "评论正文",
  "评论",
  "留言",
  "评价内容",
  "评价",
  "反馈",
  "正文",
  "文本",
  "文案",
  "说说",
  "内容",
  "comment",
  "comments",
  "content",
  "text",
  "review",
  "reviews",
  "message",
  "body",
  "caption",
]

const LIKE_HEADERS = [
  "点赞数",
  "点赞量",
  "点赞",
  "赞数",
  "赞",
  "喜欢数",
  "喜欢",
  "热度",
  "likes",
  "like",
  "upvote",
  "upvotes",
]

const SOURCE_HEADERS = ["来源文件", "来源", "文件名", "sourcefile", "source", "文件"]

const HEADER_REJECT = ["时间", "日期", "date", "time", "id", "昵称", "用户名", "作者", "author", "链接", "url", "标题"]

export class ParseError extends Error {}

export type ParsedSheet = {
  records: LoadedRow[]
  commentColumn: string
  likeColumn: string | null
  sourceColumn: string | null
  headers: string[]
}

export type TableData = {
  rows: LoadedRow[]
  rawRows: number
  shortDropped: number
  blankDropped: number
  duplicateDropped: number
  truncated: boolean
  commentColumn: string
  likeColumn: string | null
  sourceColumn: string | null
  headers: string[]
}

const MAX_ROWS = 20000
const MAX_CHARS = 2000

function normHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_\-./]/g, "")
}

function headerScore(header: string, aliases: string[]): number {
  const norm = normHeader(header)
  if (!norm) return 0
  if (HEADER_REJECT.some((piece) => norm.includes(piece.toLowerCase()))) return 0
  let best = 0
  for (const alias of aliases) {
    const key = alias.toLowerCase()
    if (norm === key) best = Math.max(best, 100)
    else if (norm.includes(key) && key.length >= 2) best = Math.max(best, 60 + key.length)
  }
  return best
}

function pickColumn(headers: string[], aliases: string[]): number {
  let index = -1
  let best = 0
  headers.forEach((header, i) => {
    const score = headerScore(header, aliases)
    if (score > best) {
      best = score
      index = i
    }
  })
  return best > 0 ? index : -1
}

function looksLikeHeaderless(rows: string[][]): boolean {
  if (rows.length === 0) return false
  const width = Math.max(...rows.map((row) => row.length))
  if (width > 2) return false
  const first = rows[0][0] ?? ""
  return visibleLength(first) >= 8 && pickColumn(rows[0], COMMENT_HEADERS) < 0
}

export function rowsToTable(rows: string[][], sheetName: string): ParsedSheet {
  if (rows.length === 0) {
    throw new ParseError("文件里没有读到数据行。")
  }
  const headerless = looksLikeHeaderless(rows)
  const headers = headerless ? ["评论"] : rows[0].map((cell, index) => cell || `列${index + 1}`)
  const body = headerless ? rows : rows.slice(1)
  let commentIndex = headerless ? 0 : pickColumn(headers, COMMENT_HEADERS)
  if (commentIndex < 0 && headers.length === 1) commentIndex = 0
  if (commentIndex < 0) {
    throw new ParseError(
      `没有找到评论文本列。识别到的表头是：${headers.filter(Boolean).join("、") || "（空）"}。请保留一列「评论」「内容」或「留言」。`,
    )
  }
  const likeIndex = headerless ? -1 : pickColumn(headers, LIKE_HEADERS)
  const sourceIndex = headerless ? -1 : pickColumn(headers, SOURCE_HEADERS)
  if (likeIndex === commentIndex) {
    throw new ParseError("点赞列和评论列被识别成了同一列。请检查表头。")
  }
  const records = body.map((row) => {
    const text = cellPlain(row[commentIndex] ?? "")
    const sourceCell = sourceIndex >= 0 ? cellPlain(row[sourceIndex] ?? "") : ""
    return {
      text,
      likes: likeIndex >= 0 ? parseLikes(row[likeIndex]) : 0,
      sourceFile: sourceCell || sheetName,
    }
  })
  return {
    records,
    commentColumn: headers[commentIndex] || "评论",
    likeColumn: likeIndex >= 0 ? headers[likeIndex] : null,
    sourceColumn: sourceIndex >= 0 ? headers[sourceIndex] : null,
    headers,
  }
}

function worksheetRows(sheet: XLSX.WorkSheet): string[][] {
  const matrix = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(sheet, {
    header: 1,
    raw: false,
    defval: "",
    blankrows: false,
  })
  return matrix
    .slice(0, MAX_ROWS + 1)
    .map((row) => (Array.isArray(row) ? row.slice(0, 40).map((cell) => cellPlain(cell)) : []))
}

export function readTables(buffer: Buffer, filename: string): string[][][] {
  const lower = filename.toLowerCase()
  const excel =
    lower.endsWith(".xls") ||
    lower.endsWith(".xlsx") ||
    lower.endsWith(".xlsm") ||
    (buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b) ||
    (buffer.length >= 4 && buffer[0] === 0xd0 && buffer[1] === 0xcf)
  if (excel && !lower.endsWith(".csv") && !lower.endsWith(".tsv") && !lower.endsWith(".txt")) {
    const book = XLSX.read(buffer, {
      type: "buffer",
      cellFormula: false,
      cellHTML: false,
      cellNF: false,
      cellStyles: false,
      bookVBA: false,
      sheetRows: MAX_ROWS + 1,
      WTF: false,
    })
    if (book.SheetNames.length === 0) throw new ParseError("Excel 里没有工作表。")
    return book.SheetNames.map((name) => worksheetRows(book.Sheets[name]))
  }
  const text = decodeBuffer(buffer)
  const delimiter = lower.endsWith(".tsv")
    ? "\t"
    : lower.endsWith(".csv")
      ? ","
      : detectDelimiter(text)
  if (!delimiter) {
    const lines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, MAX_ROWS)
    return [lines.map((line) => [line])]
  }
  return [parseDelimited(text, delimiter).slice(0, MAX_ROWS + 1)]
}

export function loadComments(buffer: Buffer, filename: string): TableData {
  if (buffer.length === 0) throw new ParseError("文件是空的。")
  if (buffer.length > 8 * 1024 * 1024) throw new ParseError("文件超过 8MB。请先拆小再分析。")
  let tables: string[][][]
  try {
    tables = readTables(buffer, filename)
  } catch (error) {
    if (error instanceof ParseError) throw error
    throw new ParseError("这个文件没能按 Excel、CSV、TSV 或 TXT 读出来。")
  }
  const sheetNames = tables.map((_, index) => (tables.length > 1 ? `工作表${index + 1}` : ""))
  let chosen: ParsedSheet | null = null
  const merged: LoadedRow[] = []
  let rawRows = 0
  const headers = new Set<string>()
  for (let i = 0; i < tables.length; i += 1) {
    const table = tables[i]
    if (table.length === 0) continue
    let parsed: ParsedSheet
    try {
      parsed = rowsToTable(table, sheetNames[i])
    } catch (error) {
      if (tables.length === 1) throw error
      continue
    }
    chosen = parsed
    parsed.headers.forEach((header) => headers.add(header))
    rawRows += parsed.records.length
    merged.push(...parsed.records)
  }
  if (!chosen) throw new ParseError("没有找到评论文本列。")
  let blankDropped = 0
  let shortDropped = 0
  const cleaned: LoadedRow[] = []
  for (const row of merged) {
    const text = row.text.replace(/\s+/g, " ").trim()
    if (!text || text.startsWith("=")) {
      blankDropped += 1
      continue
    }
    if (visibleLength(text) < 3) {
      shortDropped += 1
      continue
    }
    cleaned.push({
      text: [...text].slice(0, MAX_CHARS).join(""),
      likes: row.likes,
      sourceFile: row.sourceFile,
    })
  }
  const best = new Map<string, LoadedRow>()
  let duplicateDropped = 0
  for (const row of cleaned) {
    const key = normalizeKey(row.text)
    const previous = best.get(key)
    if (!previous) {
      best.set(key, row)
      continue
    }
    duplicateDropped += 1
    if (row.likes > previous.likes) best.set(key, row)
  }
  const rows = [...best.values()]
  if (rows.length < 5) {
    throw new ParseError(
      `有效评论只有 ${rows.length} 条。需要至少 5 条不少于 3 个字的评论文本。已跳过空白 ${blankDropped} 条、过短 ${shortDropped} 条。`,
    )
  }
  return {
    rows: rows.slice(0, MAX_ROWS),
    rawRows,
    shortDropped,
    blankDropped,
    duplicateDropped,
    truncated: rows.length > MAX_ROWS,
    commentColumn: chosen.commentColumn,
    likeColumn: chosen.likeColumn,
    sourceColumn: chosen.sourceColumn,
    headers: [...headers],
  }
}
