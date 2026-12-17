import type { EmotionEntry } from "./types"

export function parseLikes(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.round(value))
  }
  if (value == null) return 0
  const raw = String(value).trim().replace(/[,，+\s]/g, "")
  if (!raw) return 0
  const wan = raw.match(/^([\d.]+)[万wW]$/)
  if (wan) return Math.max(0, Math.round(Number(wan[1]) * 10000))
  const qian = raw.match(/^([\d.]+)[千kK]$/)
  if (qian) return Math.max(0, Math.round(Number(qian[1]) * 1000))
  const match = raw.match(/[\d.]+/)
  if (!match) return 0
  const num = Number(match[0])
  return Number.isFinite(num) ? Math.max(0, Math.round(num)) : 0
}

export function normalizeKey(text: string): string {
  return text
    .replace(/\s+/g, "")
    .replace(/[，。！？、,.!?;；:：~～“”"「」『』‘’'（）()【】[\]…—\-]/g, "")
    .toLowerCase()
}

export function visibleLength(text: string): number {
  return [...text.replace(/\s+/g, "")].length
}

export function decodeBuffer(buf: Buffer): string {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3).toString("utf8")
  }
  const utf8 = buf.toString("utf8")
  const broken = utf8.match(/\uFFFD/g)?.length ?? 0
  if (broken === 0) return utf8
  try {
    return new TextDecoder("gb18030").decode(buf)
  } catch {
    return utf8
  }
}

export function detectDelimiter(text: string): "\t" | "," | "|" | ";" | null {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 25)
  if (lines.length === 0) return null
  const score = (delimiter: string) =>
    lines.filter((line) => splitDelimitedLine(line, delimiter).length > 1).length
  const ranked = [
    { delimiter: "\t" as const, hits: score("\t") },
    { delimiter: "," as const, hits: score(",") },
    { delimiter: ";" as const, hits: score(";") },
    { delimiter: "|" as const, hits: score("|") },
  ].sort((a, b) => b.hits - a.hits)
  if (ranked[0].hits < Math.max(2, Math.ceil(lines.length * 0.5))) return null
  return ranked[0].delimiter
}

export function splitDelimitedLine(line: string, delimiter: string): string[] {
  const cells: string[] = []
  let current = ""
  let quoted = false
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]
    if (quoted) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          current += '"'
          i += 1
        } else {
          quoted = false
        }
      } else {
        current += char
      }
      continue
    }
    if (char === '"') {
      quoted = true
      continue
    }
    if (char === delimiter) {
      cells.push(current)
      current = ""
      continue
    }
    current += char
  }
  cells.push(current)
  return cells.map((cell) => cell.trim())
}

export function parseDelimited(text: string, delimiter: string): string[][] {
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0)
  return lines.map((line) => splitDelimitedLine(line, delimiter))
}

export function cellPlain(value: unknown): string {
  if (value == null) return ""
  if (typeof value === "string") return value.trim()
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  if (value instanceof Date) return value.toISOString()
  if (typeof value === "object" && "text" in value && value.text != null) {
    return String(value.text).trim()
  }
  return String(value).trim()
}

export function scanEmotions(
  text: string,
  tokens: string[],
  entries: EmotionEntry[],
): EmotionEntry[] {
  const tokenSet = new Set(tokens)
  const found: EmotionEntry[] = []
  const seen = new Set<string>()
  const occupied: Array<[number, number]> = []
  const long = entries
    .filter((entry) => entry.word.length >= 2)
    .sort((a, b) => b.word.length - a.word.length || b.weight - a.weight)
  for (const entry of long) {
    let from = 0
    while (from <= text.length - entry.word.length) {
      const index = text.indexOf(entry.word, from)
      if (index < 0) break
      const end = index + entry.word.length
      const overlaps = occupied.some(([start, stop]) => index < stop && end > start)
      if (!overlaps) {
        occupied.push([index, end])
        if (!seen.has(entry.word)) {
          seen.add(entry.word)
          found.push(entry)
        }
      }
      from = index + entry.word.length
    }
  }
  for (const entry of entries) {
    if (entry.word.length !== 1 || seen.has(entry.word)) continue
    if (tokenSet.has(entry.word)) {
      seen.add(entry.word)
      found.push(entry)
    }
  }
  return found
}

export function sliceAround(text: string, word: string, radius = 26): string {
  const clean = text.replace(/\s+/g, " ").trim()
  const index = clean.indexOf(word)
  if (index < 0 || [...clean].length <= 72) return clean
  const start = Math.max(0, index - radius)
  const end = Math.min(clean.length, index + word.length + radius)
  const prefix = start > 0 ? "…" : ""
  const suffix = end < clean.length ? "…" : ""
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`
}

export function mdCell(value: string, max = 90): string {
  const flat = value.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim()
  if ([...flat].length <= max) return flat
  return `${[...flat].slice(0, max).join("")}…`
}

export function bigrams(text: string): Set<string> {
  const compact = text.replace(/\s+/g, "")
  const grams = new Set<string>()
  for (let i = 0; i < compact.length - 1; i += 1) grams.add(compact.slice(i, i + 2))
  return grams
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1
  let inter = 0
  for (const item of a) if (b.has(item)) inter += 1
  const union = a.size + b.size - inter
  return union === 0 ? 0 : inter / union
}

export function singaporeDate(date = new Date()): string {
  const formatted = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Singapore",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date)
  return `${formatted}（新加坡时间）`
}

export function splitList(value: string): string[] {
  return value
    .split(/[,，、]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

export function refusesCrossSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site")
  if (!site) return false
  return site !== "same-origin" && site !== "none"
}

export function safeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "评论"
  return base.replace(/[^\w\u4e00-\u9fff.+-]+/g, "_").slice(0, 80) || "评论"
}
