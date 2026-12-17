export const DOMAINS = ["身份认同", "社会角色", "情感缺失", "生活方式"] as const

export type Domain = (typeof DOMAINS)[number]

export type Valence = "positive" | "negative" | "mixed"

export type Confidence = "高" | "中" | "低"

export type EmotionEntry = {
  word: string
  domain: Domain
  label: string
  weight: number
  valence: Valence
  motive: string
}

export type UserWord = {
  word: string
  freq: number
  pos: string
}

export type Voice = {
  likes: number
  sourceFile: string
  text: string
}

export type LoadedRow = {
  text: string
  likes: number
  sourceFile: string
}

export type PreparedComment = LoadedRow & {
  tokens: string[]
  pos: Map<string, string>
  emotions: EmotionEntry[]
}

export type TopWord = {
  rank: number
  word: string
  pos: string
  tf: number
  df: number
  domain: string
  label: string
  weight: string
  excerpts: string[]
}

export type EmotionStat = {
  word: string
  domain: Domain
  label: string
  weight: number
  valence: Valence
  motive: string
  hits: number
  quote: string
}

export type Phase1 = {
  topWords: TopWord[]
  emotions: EmotionStat[]
  voices: Voice[]
  markdown: string
}

export type Theme = {
  id: string
  name: string
  keywords: string[]
  summary: string
  support: number
  quotes: Voice[]
  commentIndexes: number[]
  confidence: Confidence
  dominant: {
    word: string
    domain: Domain | "未归类"
    valence: Valence | "none"
    motive: string
    hits: number
    share: number
  } | null
}

export type HumanTruth = {
  themeId: string
  themeName: string
  emotion: string
  emotionFact: string
  need: string
  sentence: string
  confidence: Confidence
  inferred: boolean
}

export type Tension = {
  id: string
  name: string
  whatIs: string
  whatShould: string
  whyNow: string
  themeNames: string[]
  bridge: string
  quotes: Voice[]
  score: number
  frameId: string | null
}

export type CheckItem = {
  item: string
  result: string
  note: string
}

export type Candidate = {
  id: string
  tensionName: string
  english: string
  chinese: string
  checks: CheckItem[]
  fit: "契合" | "部分" | "机会主义"
}

export type BestSelf = {
  narrative: string
  praiseQuotes: string[]
  criticismQuotes: string[]
  discovered: string
}

export type ReportMeta = {
  dateLabel: string
  brand: string
  source: string
  fileName: string
  rawRows: number
  validComments: number
  dedupedComments: number
  shortDropped: number
  blankDropped: number
  duplicateDropped: number
  truncated: boolean
  commentColumn: string
  likeColumn: string | null
  sourceColumn: string | null
  headers: string[]
  extraStopwords: string[]
  sample: boolean
}

export type Report = {
  meta: ReportMeta
  phase1: Phase1
  themes: Theme[]
  truths: HumanTruth[]
  tensions: Tension[]
  bestSelf: BestSelf
  candidates: Candidate[]
  recommendedId: string | null
  recommendation: string
  summary: string[]
  strategyMarkdown: string
}
