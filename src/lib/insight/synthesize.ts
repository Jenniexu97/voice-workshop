import type {
  BestSelf,
  Candidate,
  CheckItem,
  Confidence,
  HumanTruth,
  PreparedComment,
  Tension,
  Theme,
  Voice,
} from "./types"
import { bigrams, jaccard } from "./text"

const SLANG = ["松弛感", "松驰感", "智商税", "出片", "班味", "情绪价值", "平替", "内卷", "躺平", "emo", "种草", "精致穷", "打工人"]

const ERA_MARKERS = [
  "内卷",
  "加班",
  "熬夜",
  "独居",
  "松弛感",
  "松驰感",
  "情绪价值",
  "智商税",
  "打工人",
  "精致穷",
  "躺平",
  "班味",
  "种草",
  "出片",
  "平替",
  "内耗",
  "一个人住",
  "失眠",
]

const PRAISE_WORDS = ["安心", "回购", "舒服", "喜欢", "好喝", "坐下来", "坐下", "肩膀会下去"]
const CRITICISM_WORDS = ["难喝", "智商税", "花瓶", "不值得", "味道普通", "味道淡", "也就那样", "氛围感税"]
const SELF_WORDS = ["坐下来", "坐下", "安心", "舒服", "休息", "陪伴", "热的", "肩膀"]

type Frame = {
  id: string
  name: string
  groups: string[][]
  whatIs: string
  whatShould: string
  clause: string
  english: string
}

const FRAMES: Frame[] = [
  {
    id: "performed-rest",
    name: "休息被做成了样子",
    groups: [
      ["松弛感", "松驰感", "松弛", "休息"],
      ["装", "人设", "出片", "精致", "做作"],
    ],
    whatIs: "休息被要求长成一种可以被看出来的样子，做不到就被说成在装。",
    whatShould: "人可以只是歇一会儿，不必先成为一个看起来会生活的人。",
    clause: "休息可以只是休息，而不必先变成一种给别人看的样子",
    english: "rest could simply be rest, and not a look arranged for other people",
  },
  {
    id: "owed-time",
    name: "时间先属于别人",
    groups: [
      ["加班", "打工人", "下班", "通勤"],
      ["休息", "仪式感", "松弛", "烧水"],
    ],
    whatIs: "一天的时间先被工作占掉，属于自己的往往只剩烧水前后的一小段。",
    whatShould: "一天里可以有一段不必向任何人交代的时间。",
    clause: "一天里可以有一段不属于工作的时间",
    english: "a day could hold a stretch of time that does not belong to work",
  },
  {
    id: "night-company",
    name: "夜里要有人，但不必社交",
    groups: [
      ["一个人", "独居", "孤独", "陪伴"],
      ["失眠", "熬夜", "睡不着", "焦虑", "内耗"],
    ],
    whatIs: "夜里是醒着的，人常常是一个人的，而社交又是不想做的。",
    whatShould: "可以有陪伴，而不必把孤独表演成独立，也不必出门见人。",
    clause: "一个人的夜里也可以被陪伴，而不必先去表演独立",
    english: "a person could be kept company at night without having to perform independence",
  },
  {
    id: "private-use",
    name: "没人看着也要有用",
    groups: [
      ["出片", "包装", "花瓶", "氛围感"],
      ["味道", "好喝", "普通", "淡"],
    ],
    whatIs: "东西先要好看、能被拍，喝进去怎样被放在后面。",
    whatShould: "一件东西可以在没人看着的时候仍然有用。",
    clause: "一件东西可以在没人看着的时候仍然有用",
    english: "a thing could still matter when nobody is looking at it",
  },
  {
    id: "money-accountable",
    name: "花钱要向自己交代",
    groups: [
      ["智商税", "值得", "平替", "浪费", "贵"],
      ["安心", "回购", "舒服"],
    ],
    whatIs: "花钱买一种看起来会生活的东西时，人先怀疑自己是不是被收割。",
    whatShould: "一笔花在自己身上的钱，只要能让人安心，就不必先证明它很高明。",
    clause: "把钱花在自己身上，不必先证明这笔花费很高明",
    english: "money spent on oneself did not have to be proven clever",
  },
  {
    id: "gift-proof",
    name: "好意要被证明",
    groups: [
      ["送礼", "领导", "孝顺", "妈妈"],
      ["内疚", "失落", "廉价", "刻意"],
    ],
    whatIs: "一份礼物先要在关系里站得住，送的人比收的人更紧张。",
    whatShould: "对亲近的人好，可以就是好，不必先变成一份得体的礼物。",
    clause: "对亲近的人好，不必先靠一份得体的礼物来证明",
    english: "care for someone close did not have to be proven with a correct gift",
  },
  {
    id: "body-not-atonement",
    name: "身体不是用来赎的",
    groups: [
      ["养生", "奶茶", "健康", "自律"],
      ["熬夜", "失眠", "累"],
    ],
    whatIs: "白天透支，晚上用一种更“正确”的吃喝来补，好像身体可以被买通。",
    whatShould: "照顾身体不必先变成赎罪，累了就可以累，不必再演一个会养生的人。",
    clause: "照顾身体不必先变成一种赎罪",
    english: "looking after the body did not have to become an act of atonement",
  },
]

function embedQuote(text: string): string {
  const trimmed = text.replace(/[。！？!?\s]+$/g, "")
  return `「${trimmed}」`
}

function distinctQuotes(comments: PreparedComment[], indexes: number[], limit: number): Voice[] {
  const ordered = indexes
    .map((index) => comments[index])
    .sort((a, b) => b.likes - a.likes || a.text.length - b.text.length)
  const chosen: Voice[] = []
  const grams: Array<Set<string>> = []
  for (const comment of ordered) {
    const gram = bigrams(comment.text)
    if (grams.some((previous) => jaccard(gram, previous) > 0.72)) continue
    chosen.push({ likes: comment.likes, sourceFile: comment.sourceFile || "—", text: comment.text })
    grams.push(gram)
    if (chosen.length === limit) break
  }
  return chosen
}

const TOPIC_FAMILIES: string[][] = [
  ["加班", "下班", "打工人", "工位", "通勤"],
  ["松弛", "休息"],
  ["松弛感", "松驰感", "人设", "精致", "做作", "精致穷", "装"],
  ["失眠", "熬夜", "睡不着", "内耗"],
  ["一个人", "独居", "陪伴", "孤独"],
  ["出片", "包装", "花瓶", "氛围感", "好看"],
  ["味道", "好喝", "难喝"],
  ["智商税", "值得", "平替", "浪费"],
  ["送礼", "礼物", "孝顺", "礼盒", "送领导", "送妈妈"],
  ["养生", "奶茶", "健康", "自律"],
]

function themeName(keywords: string[], df: Map<string, number>, usedNames: Set<string>): string {
  const ranked = [...keywords].sort((a, b) => (df.get(b) ?? 0) - (df.get(a) ?? 0))
  for (const word of ranked) {
    const chars = [...word]
    if (chars.length < 2 || chars.length > 5) continue
    if (!usedNames.has(word)) return word
  }
  const fallback = ranked[0] ?? "主题"
  const trimmed = [...fallback].slice(0, 5).join("")
  if (!usedNames.has(trimmed)) return trimmed
  return `${trimmed}${usedNames.size + 1}`.slice(0, 5)
}

function commentHits(comments: PreparedComment[], word: string): Set<number> {
  const hits = new Set<number>()
  comments.forEach((comment, index) => {
    if ([...word].length >= 2) {
      if (comment.text.includes(word)) hits.add(index)
    } else if (comment.tokens.includes(word)) hits.add(index)
  })
  return hits
}

function materializeTheme(
  comments: PreparedComment[],
  keywords: string[],
  indexes: Set<number>,
  df: Map<string, number>,
  usedNames: Set<string>,
  themes: Theme[],
): void {
  if (indexes.size < 3 || keywords.length === 0) return
  const quotes = distinctQuotes(comments, [...indexes], 4)
  const emotionCounts = new Map<string, { hits: number; entry: PreparedComment["emotions"][number] }>()
  let emotionTotal = 0
  for (const index of indexes) {
    const seen = new Set<string>()
    for (const emotion of comments[index].emotions) {
      if (seen.has(emotion.word)) continue
      seen.add(emotion.word)
      emotionTotal += 1
      const row = emotionCounts.get(emotion.word) ?? { hits: 0, entry: emotion }
      row.hits += 1
      emotionCounts.set(emotion.word, row)
    }
  }
  const top = [...emotionCounts.values()].sort((a, b) => {
    const gate = Number(b.hits >= 2) - Number(a.hits >= 2)
    if (gate !== 0) return gate
    return b.hits * b.entry.weight - a.hits * a.entry.weight || b.hits - a.hits
  })[0]
  const share = top && emotionTotal ? top.hits / emotionTotal : 0
  let confidence: Confidence = "低"
  if (indexes.size >= 8 && quotes.length >= 3 && emotionTotal >= 4 && share >= 0.22) confidence = "高"
  else if (indexes.size >= 4 && quotes.length >= 3) confidence = "中"
  if (quotes.length < 3 || !top) confidence = "低"
  const name = themeName(keywords, df, usedNames)
  usedNames.add(name)
  const keywordText = keywords.map((word) => `「${word}」`).join("")
  themes.push({
    id: `theme-${themes.length + 1}`,
    name,
    keywords,
    summary: `在 ${indexes.size} 条评论里，人们把${keywordText}放在同一类话里说。这里只记录他们在讨论什么。`,
    support: indexes.size,
    quotes,
    commentIndexes: [...indexes],
    confidence,
    dominant: top
      ? {
          word: top.entry.word,
          domain: top.entry.domain,
          valence: top.entry.valence,
          motive: top.entry.motive,
          hits: top.hits,
          share,
        }
      : null,
  })
}

export function buildThemes(comments: PreparedComment[]): Theme[] {
  const df = new Map<string, number>()
  comments.forEach((comment) => {
    const seen = new Set(comment.tokens)
    for (const family of TOPIC_FAMILIES) {
      for (const word of family) {
        if ([...word].length >= 2 && comment.text.includes(word)) seen.add(word)
      }
    }
    for (const word of seen) df.set(word, (df.get(word) ?? 0) + 1)
  })
  const usedNames = new Set<string>()
  const covered = new Set<number>()
  const themes: Theme[] = []
  const families = TOPIC_FAMILIES.map((words) => {
    const sets = words.map((word) => ({ word, hits: commentHits(comments, word) }))
    const indexes = new Set<number>()
    for (const item of sets) for (const index of item.hits) indexes.add(index)
    return { words, sets, indexes }
  })
    .filter((family) => family.indexes.size >= 3)
    .sort((a, b) => b.indexes.size - a.indexes.size)

  for (const family of families) {
    if (themes.length >= 10) break
    const keywords = family.sets
      .filter((item) => item.hits.size >= 2 && [...item.word].length >= 2 && [...item.word].length <= 5)
      .sort((a, b) => b.hits.size - a.hits.size || (df.get(b.word) ?? 0) - (df.get(a.word) ?? 0))
      .slice(0, 4)
      .map((item) => item.word)
    if (keywords.length === 0) continue
    materializeTheme(comments, keywords, family.indexes, df, usedNames, themes)
    for (const index of family.indexes) covered.add(index)
  }

  if (themes.length < 6) {
    const residual = [...df.entries()]
      .filter(([word, count]) => count >= 3 && [...word].length >= 2 && [...word].length <= 5)
      .filter(([word]) => !TOPIC_FAMILIES.some((family) => family.includes(word)))
      .sort((a, b) => b[1] - a[1])
    for (const [word] of residual) {
      if (themes.length >= 8) break
      const hits = commentHits(comments, word)
      let overlap = 0
      for (const index of hits) if (covered.has(index)) overlap += 1
      if (hits.size > 0 && overlap / hits.size > 0.7) continue
      materializeTheme(comments, [word], hits, df, usedNames, themes)
    }
  }
  return themes
}

export function buildTruths(themes: Theme[]): HumanTruth[] {
  return themes.map((theme) => {
    if (!theme.dominant) {
      return {
        themeId: theme.id,
        themeName: theme.name,
        emotion: "未检出明确情绪词",
        emotionFact: "这个主题的原音没有命中内置情绪词典。",
        need: "证据不足，不下动机判断。",
        sentence: `表面上，他们在谈论的是${theme.name}，但在底层，他们真正焦虑/渴望的是什么，这批原音没有写明。`,
        confidence: "低",
        inferred: false,
      }
    }
    const verb =
      theme.dominant.valence === "positive" ? "渴望" : theme.dominant.valence === "negative" ? "焦虑" : "焦虑/渴望"
    return {
      themeId: theme.id,
      themeName: theme.name,
      emotion: `${theme.dominant.word}（${theme.dominant.domain}）`,
      emotionFact: `原音命中情绪词「${theme.dominant.word}」${theme.dominant.hits} 次，归入「${theme.dominant.domain}」。这是计数，不是诊断。`,
      need: `推测/待验证：${theme.dominant.motive}`,
      sentence: `表面上，他们在谈论的是${theme.name}，但在底层，他们真正${verb}的是${theme.dominant.motive.replace(/^(渴望|害怕)/, "")}。`,
      confidence: theme.confidence,
      inferred: true,
    }
  })
}

function intersection(a: number[], b: number[]): number {
  const right = new Set(b)
  return a.filter((index) => right.has(index)).length
}

function tensionIndexes(themes: Theme[]): Set<number> {
  const indexes = new Set<number>()
  for (const theme of themes) for (const index of theme.commentIndexes) indexes.add(index)
  return indexes
}

function wordCount(comments: PreparedComment[], indexes: Set<number>, word: string): number {
  let count = 0
  for (const index of indexes) {
    const comment = comments[index]
    if ([...word].length >= 2) {
      if (comment.text.includes(word)) count += 1
    } else if (comment.tokens.includes(word)) count += 1
  }
  return count
}

function tensionText(themes: Theme[], comments: PreparedComment[]): string {
  const chunks: string[] = []
  for (const index of tensionIndexes(themes)) chunks.push(comments[index].text)
  return chunks.join("\n")
}

function matchFrame(themes: Theme[], comments: PreparedComment[]): { frame: Frame; hits: number } | null {
  const indexes = tensionIndexes(themes)
  let best: { frame: Frame; hits: number } | null = null
  for (const frame of FRAMES) {
    const matched = frame.groups.map((group) => group.filter((word) => wordCount(comments, indexes, word) >= 2))
    if (matched.some((group) => group.length === 0)) continue
    const carriers = frame.groups.map((group) =>
      themes
        .filter((theme) => group.some((word) => wordCount(comments, new Set(theme.commentIndexes), word) >= 2))
        .map((theme) => theme.name)
        .sort(),
    )
    if (carriers.some((carrier) => carrier.length === 0)) continue
    const distinct = new Set(carriers.map((carrier) => carrier.join("|")))
    if (themes.length >= 2 && distinct.size < 2) continue
    const hits = matched.reduce((sum, group) => sum + group.length, 0)
    if (!best || hits > best.hits) best = { frame, hits }
  }
  return best
}

function whyNow(text: string): string {
  const found = ERA_MARKERS.filter((marker) => text.includes(marker))
  if (found.length === 0) {
    return "原音没有直接解释“为什么是现在”。推测/待验证：这条张力来自评论内部的对照，数据本身没有写明时代原因。"
  }
  const bits: string[] = []
  if (found.some((marker) => ["加班", "熬夜", "失眠", "打工人"].includes(marker))) bits.push("工作把时间占满")
  if (found.some((marker) => ["松弛感", "松驰感", "出片", "精致穷"].includes(marker))) bits.push("休息被要求看起来像那么回事")
  if (found.some((marker) => ["独居", "一个人住"].includes(marker))) bits.push("一个人过生活")
  if (found.some((marker) => ["智商税", "平替", "种草"].includes(marker))) bits.push("花钱要被审判")
  const scene = bits.length ? bits.join("、") : "这几件私事"
  return `原音里已经出现这些时代用语：${found.slice(0, 8).join("、")}。它们是评论自己用来描述眼下生活的。推测/待验证：原音把${scene}说成了现在的日常，所以这个裂口不是某一条评论的脾气。`
}

export function buildTensions(themes: Theme[], comments: PreparedComment[]): Tension[] {
  const pairs: Array<{ left: number; right: number; score: number; inter: number }> = []
  for (let left = 0; left < themes.length; left += 1) {
    for (let right = left + 1; right < themes.length; right += 1) {
      const a = themes[left]
      const b = themes[right]
      const inter = intersection(a.commentIndexes, b.commentIndexes)
      const union = new Set([...a.commentIndexes, ...b.commentIndexes]).size
      const overlap = union ? inter / union : 0
      const valenceA = a.dominant?.valence ?? "none"
      const valenceB = b.dominant?.valence ?? "none"
      const oppose =
        valenceA !== "none" &&
        valenceB !== "none" &&
        valenceA !== "mixed" &&
        valenceB !== "mixed" &&
        valenceA !== valenceB
      const sameDomain = Boolean(a.dominant && b.dominant && a.dominant.domain === b.dominant.domain)
      let score = 0
      if (oppose) score += 3
      if (oppose && a.support >= 6 && b.support >= 6) score += 2
      if (sameDomain && oppose) score += 1
      if (inter >= 1) score += 2
      if (inter >= 3) score += 2
      if (a.dominant && b.dominant && a.dominant.domain !== b.dominant.domain && inter >= 1) score += 1
      if (inter === 0 && !oppose) score -= 4
      if (overlap > 0.82) score -= 5
      if (score >= 4) pairs.push({ left, right, score, inter })
    }
  }
  pairs.sort((a, b) => b.score - a.score || b.inter - a.inter)
  const usedCount = new Map<number, number>()
  const chosen: Array<{ indexes: number[]; score: number }> = []
  for (const pair of pairs) {
    if (chosen.length >= 8) break
    if ((usedCount.get(pair.left) ?? 0) >= 2 || (usedCount.get(pair.right) ?? 0) >= 2) continue
    const indexes = [pair.left, pair.right]
    let score = pair.score
    let bestThird: { index: number; score: number } | null = null
    for (let third = 0; third < themes.length; third += 1) {
      if (indexes.includes(third) || (usedCount.get(third) ?? 0) >= 2) continue
      const withLeft = intersection(themes[third].commentIndexes, themes[pair.left].commentIndexes)
      const withRight = intersection(themes[third].commentIndexes, themes[pair.right].commentIndexes)
      const thirdScore = (withLeft > 0 ? 2 : 0) + (withRight > 0 ? 2 : 0) + (withLeft + withRight >= 3 ? 1 : 0)
      if (thirdScore >= 4 && (!bestThird || thirdScore > bestThird.score)) bestThird = { index: third, score: thirdScore }
    }
    if (bestThird && chosen.length < 4) {
      indexes.push(bestThird.index)
      score += bestThird.score
    }
    for (const index of indexes) usedCount.set(index, (usedCount.get(index) ?? 0) + 1)
    chosen.push({ indexes, score })
  }
  if (chosen.length < 10) {
    const usedPairs = new Set(chosen.map((item) => [...item.indexes].sort((a, b) => a - b).join("-")))
    for (let left = 0; left < themes.length && chosen.length < 10; left += 1) {
      for (let right = left + 1; right < themes.length && chosen.length < 10; right += 1) {
        const key = `${left}-${right}`
        if (usedPairs.has(key)) continue
        const matched = matchFrame([themes[left], themes[right]], comments)
        if (!matched || matched.hits < 3) continue
        usedPairs.add(key)
        chosen.push({ indexes: [left, right], score: 4 + matched.hits })
      }
    }
  }

  const usedTensionNames = new Set<string>()
  const built = chosen.map((item, index) => {
    const group = item.indexes.map((themeIndex) => themes[themeIndex])
    const text = tensionText(group, comments)
    const matched = matchFrame(group, comments)
    const quotes: Voice[] = []
    const seen = new Set<string>()
    for (const theme of group) {
      for (const quote of theme.quotes.slice(0, 2)) {
        if (seen.has(quote.text)) continue
        seen.add(quote.text)
        quotes.push(quote)
      }
    }
    const negative = group.find((theme) => theme.dominant?.valence === "negative") ?? group[0]
    const positive =
      group.find((theme) => theme.dominant?.valence === "positive") ??
      group.find((theme) => theme !== negative) ??
      group[0]
    const bridges: string[] = []
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        bridges.push(
          `「${group[i].name}」与「${group[j].name}」有 ${intersection(group[i].commentIndexes, group[j].commentIndexes)} 条评论同时写到两侧`,
        )
      }
    }
    const quoteNeg = negative.quotes[0]?.text ?? ""
    const quotePos = positive.quotes.find((quote) => quote.text !== quoteNeg)?.text ?? positive.quotes[0]?.text ?? quoteNeg
    const bothPain = group.every((theme) => theme.dominant?.valence !== "positive")
    const whatIsFact = `人们被困在这样的说法里：${embedQuote(quoteNeg)}`
    const whatShouldFact = bothPain
      ? `另一侧也是难受：${embedQuote(quotePos)}`
      : `原音里更接近愿望的说法是：${embedQuote(quotePos)}`
    const interpretationIs = matched
      ? matched.frame.whatIs
      : `「${group.map((theme) => theme.name).join("」和「")}」不是互不相干的话题，它们在同一批生活里同时发生。`
    const interpretationShould = matched
      ? matched.frame.whatShould
      : bothPain
        ? "原音没有直接写出世界应该怎样，只是两个痛处一起出现。更稳妥的读法是：他们不想再被这两件事同时抓住。"
        : "一侧在说过不去的现实，一侧在说想留下来的感觉。理想不是品牌替他们许的愿，是这些原音自己的方向。"
    let name = matched?.frame.name ?? `${group[0].name}与${group[1].name}`
    if (usedTensionNames.has(name)) name = `${name}·${group.map((theme) => theme.name).join("")}`.slice(0, 18)
    usedTensionNames.add(name)
    return {
      id: `tension-${index + 1}`,
      name,
      whatIs: `${whatIsFact}。推测/待验证：${interpretationIs}`,
      whatShould: `${whatShouldFact}。推测/待验证：${interpretationShould}`,
      whyNow: whyNow(text),
      themeNames: group.map((theme) => theme.name),
      bridge: `${bridges.join("；")}。${bridges.every((item) => item.includes("有 0 条")) ? "两侧没有写在同一条评论里。把它们看成一个张力，是跨主题判断，不是同一人的原话。" : ""}`,
      quotes,
      score: item.score,
      frameId: matched?.frame.id ?? null,
    }
  })
  const kept: Tension[] = []
  const seenFrames = new Set<string>()
  const seenSets = new Set<string>()
  for (const tension of [...built].sort((a, b) => b.score - a.score)) {
    const setKey = [...tension.themeNames].sort().join("|")
    const overlaps = [...tension.bridge.matchAll(/有 (\d+) 条/g)].map((match) => Number(match[1]))
    if (!tension.frameId && overlaps.every((count) => count === 0)) continue
    if (seenSets.has(setKey)) continue
    if (tension.frameId && seenFrames.has(tension.frameId)) continue
    seenSets.add(setKey)
    if (tension.frameId) seenFrames.add(tension.frameId)
    kept.push(tension)
  }
  return kept.slice(0, 4).map((tension, index) => ({ ...tension, id: `tension-${index + 1}` }))
}

export function buildBestSelf(comments: PreparedComment[], brand: string): BestSelf {
  const praise = comments
    .filter((comment) => PRAISE_WORDS.some((word) => comment.text.includes(word)))
    .sort((a, b) => b.likes - a.likes)
  const criticism = comments
    .filter((comment) => CRITICISM_WORDS.some((word) => comment.text.includes(word)))
    .sort((a, b) => b.likes - a.likes)
  const all = comments.map((comment) => comment.text).join("\n")
  const sits = all.includes("坐下来") || all.includes("坐下")
  const warm = all.includes("安心") || all.includes("舒服") || all.includes("热的") || all.includes("暖")
  const watched = all.includes("出片") || all.includes("人设") || all.includes("包装")
  let discovered: string
  if (sits && warm && watched) {
    discovered = `${brand}最像自己的时候，是让人在一天的末尾坐下来，喝到一点热的、能让身体先松下来的东西，而不是在被观看时证明自己会生活。`
  } else if (sits && warm) {
    discovered = `${brand}最像自己的时候，是让人坐下来，喝到一点热的、能让身体先松下来的东西。`
  } else if (praise[0]) {
    discovered = `${brand}最像自己的时候，写在称赞它的原音里，而不是写在一份没有出现在数据中的品牌简介里。`
  } else {
    discovered = "这批评论还没有把品牌最像自己的时刻说清楚。没有这一段，大理想就容易变成只借文化张力的机会主义。"
  }
  const praiseQuotes = praise.slice(0, 2).map((comment) => comment.text)
  const criticismQuotes = criticism.slice(0, 2).map((comment) => comment.text)
  const narrative = [
    "本次数据没有品牌历史，也没有竞品档案。品牌最佳自我只能从原音里被发现，不能被编造。下面这段是判断，需要品牌方拿自己的历史再确认一次。",
    praiseQuotes.length
      ? `原音里被重复确认的时刻，例如：${embedQuote(praiseQuotes[0])}。`
      : "称赞句不够集中，最佳自我因此要写得更窄。",
    criticismQuotes.length
      ? `同时被质疑的时刻不能拿掉，例如：${embedQuote(criticismQuotes[0])}。看不见这句，最佳自我就会变成自说自话。`
      : "这批原音里没有集中的质疑句。",
    `由此读到的最佳自我：${discovered}`,
  ].join("\n\n")
  return { narrative, praiseQuotes, criticismQuotes, discovered }
}

function checklist(clause: string, tension: Tension, fit: Candidate["fit"]): CheckItem[] {
  const slang = SLANG.filter((word) => clause.includes(word))
  return [
    {
      item: "它是否让人倒吸一口冷气？（震撼力）",
      result: tension.themeNames.length >= 3 ? "有结构，但句子本身还不会" : "尚未成立",
      note:
        tension.themeNames.length >= 3
          ? "它跨过了多个表层主题，结构上有对照。震撼力仍要人读完以后自己判断，程序不能宣布自己让人倒吸一口气。"
          : "对照还不够宽，句子也还是工作稿。不要把它写成已经震撼。",
    },
    {
      item: "我是否希望这是我想出来的？",
      result: "留给人判断",
      note: "这一问是策划的自尊心，不由程序点头。",
    },
    {
      item: "它是否独特？（区别于其他品牌）",
      result: tension.frameId ? "部分" : "弱",
      note: tension.frameId
        ? "句子抓住的是这批原音里的对照，不是行业口号。别的品牌仍可能说出相近的话，所以只到“部分”。"
        : "没有更具体的证据框架时，这句话太容易被任何品牌借用。",
    },
    {
      item: "它是否完美契合战略？",
      result: fit === "机会主义" ? "偏机会主义" : fit === "契合" ? "部分契合" : "部分契合",
      note:
        fit === "机会主义"
          ? "文化张力在，但原音里被确认的品牌时刻没有接上。只有张力、没有品牌根基，先不要用。"
          : "它和评论里被确认的使用时刻有重叠。仍然不是“完美”：品牌历史不在这批数据里。",
    },
    {
      item: "它是否能用 30 年？",
      result: slang.length ? "否" : "部分",
      note: slang.length
        ? `句子借了当下说法：${slang.join("、")}。这些词过几年就会旧。证据里可以保留它们，大理想正文不要靠它们活。`
        : "正文没有依赖当下黑话。能不能用三十年，仍要看它是不是这品牌自己的信念，而不是一句正确的话。",
    },
  ]
}

export function buildCandidates(
  tensions: Tension[],
  comments: PreparedComment[],
  themes: Theme[],
  brand: string,
  discovered: string,
): { candidates: Candidate[]; recommendedId: string | null; recommendation: string } {
  if (tensions.length === 0) {
    return {
      candidates: [],
      recommendedId: null,
      recommendation: "张力没有收成。证据不够时不填写 Brand Big IdeaL，避免用空句子假装有战略。",
    }
  }
  const ranked = tensions
    .map((tension) => {
      const group = themes.filter((theme) => tension.themeNames.includes(theme.name))
      const text = tensionText(group, comments)
      const frame = FRAMES.find((item) => item.id === tension.frameId) ?? null
      const overlap = SELF_WORDS.filter((word) => text.includes(word))
      const fit: Candidate["fit"] = overlap.length >= 2 ? "契合" : overlap.length === 1 ? "部分" : "机会主义"
      const clause = frame?.clause ?? `人们可以认真面对「${tension.themeNames[0]}」，而不必同时被「${tension.themeNames[1] ?? tension.themeNames[0]}」审判`
      const english = frame?.english ?? `people could face “${tension.themeNames[0]}” without being judged through “${tension.themeNames[1] ?? "the other demand"}”`
      const slangPenalty = SLANG.some((word) => clause.includes(word)) ? 2 : 0
      const fitScore = fit === "契合" ? 3 : fit === "部分" ? 1 : -3
      const watchedBoost = discovered.includes("被观看") && (frame?.id === "performed-rest" || frame?.id === "private-use") ? 5 : 0
      const sitBoost = (discovered.includes("坐下来") || discovered.includes("坐下")) && (frame?.id === "owed-time" || frame?.id === "night-company" || frame?.id === "performed-rest") ? 2 : 0
      return {
        tension,
        fit,
        clause,
        english,
        rank: tension.score + fitScore - slangPenalty + (frame ? 1 : 0) + watchedBoost + sitBoost,
      }
    })
    .sort((a, b) => b.rank - a.rank)
  const uniqueRanked: typeof ranked = []
  const seenClauses = new Set<string>()
  for (const item of ranked) {
    if (seenClauses.has(item.clause)) continue
    seenClauses.add(item.clause)
    uniqueRanked.push(item)
    if (uniqueRanked.length === 3) break
  }

  const candidates: Candidate[] = uniqueRanked.map((item, index) => ({
    id: `ideal-${index + 1}`,
    tensionName: item.tension.name,
    english: `${brand} believes the world would be a better place if ${item.english}.`,
    chinese: `${brand} 相信，如果${item.clause}，这个世界会变得更美好。`,
    checks: checklist(item.clause, item.tension, item.fit),
    fit: item.fit,
  }))

  const recommended = candidates[0]
  const sourceThemes = tensions.find((item) => item.name === recommended.tensionName)?.themeNames ?? []
  const others = candidates.slice(1)
  const intersectionNote =
    recommended.fit === "机会主义"
      ? "它和文化张力接上了，和原音里被确认的使用时刻接得不紧。可以当作方向，不要当作已经定稿的大理想。"
      : `它和从原音里读到的最佳自我是同一件事：${discovered}`
  const recommendation = [
    `推荐这一条：${recommended.chinese}`,
    `它从文化张力「${recommended.tensionName}」里来，来源主题是 ${sourceThemes.map((name) => `「${name}」`).join("、") || "见张力"}。`,
    intersectionNote,
    others.length
      ? `另外保留了 ${others.map((item) => `「${item.tensionName}」`).join("、")}。它们也能回到原音，但和上面这句话的重叠没有这一条直接。`
      : "目前只有这一条候选同时站得住。",
    "策划还要用品牌自己的历史再问一次：这是不是它本来就相信的。数据回答不了这一问。",
  ].join("\n\n")

  return { candidates, recommendedId: recommended.id, recommendation }
}

export function summaryLines(input: {
  themes: Theme[]
  truths: HumanTruth[]
  tensions: Tension[]
  candidates: Candidate[]
}): string[] {
  const strongest = [...input.truths].sort((a, b) => rankConfidence(b.confidence) - rankConfidence(a.confidence))[0]
  const lines = [
    `Level 1：原音收成 ${input.themes.length} 个主题，包括 ${input.themes
      .slice(0, 6)
      .map((theme) => theme.name)
      .join("、")}。这一层只描述讨论，不解释动机。`,
  ]
  if (strongest) {
    lines.push(`Level 2：证据相对最完整的一句是「${strongest.themeName}」（置信度${strongest.confidence}）。${strongest.sentence}`)
  }
  if (input.tensions.length) {
    lines.push(
      `Level 3：跨主题收成的文化张力是 ${input.tensions.map((tension) => tension.name).join("、")}。解释性的句子都标了推测/待验证。`,
    )
  } else {
    lines.push("Level 3：主题之间没有形成够得上文化张力的对照，这一层留空。")
  }
  if (input.candidates[0]) {
    lines.push(`Level 4：当前更值得往下写的大理想是：${input.candidates[0].chinese}`)
  } else {
    lines.push("Level 4：没有足够证据时，不产出 Brand Big IdeaL。")
  }
  return lines
}

function rankConfidence(value: Confidence): number {
  if (value === "高") return 3
  if (value === "中") return 2
  return 1
}
