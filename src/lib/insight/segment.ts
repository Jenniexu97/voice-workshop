import { Jieba, type TaggedWord } from "@node-rs/jieba"
import { dict } from "@node-rs/jieba/dict.js"
import { USERDICT, singleCharEmotions } from "./lexicon"

let jieba: Jieba | null = null

export function getSegmenter(): Jieba {
  if (!jieba) {
    const segmenter = Jieba.withDict(dict)
    const lines = USERDICT.map((item) => `${item.word} ${item.freq} ${item.pos}`).join("\n")
    segmenter.loadDict(Buffer.from(`${lines}\n`))
    jieba = segmenter
  }
  return jieba
}

function allowedPos(tag: string): boolean {
  if (tag.startsWith("n") || tag.startsWith("a") || tag.startsWith("v")) return true
  return tag === "i" || tag === "l" || tag === "j"
}

export function tagText(text: string): TaggedWord[] {
  return getSegmenter().tag(text, true)
}

export function contentTokens(
  text: string,
  stop: Set<string>,
): { tokens: string[]; pos: Map<string, string> } {
  const keepSingle = singleCharEmotions()
  const pos = new Map<string, string>()
  const tokens: string[] = []
  for (const item of tagText(text)) {
    const word = item.word.trim()
    if (!word || stop.has(word) || stop.has(word.toLowerCase())) continue
    if (/^\d+(\.\d+)?$/.test(word)) continue
    const chars = [...word]
    if (chars.length < 2 && !keepSingle.has(word)) continue
    if (!allowedPos(item.tag) && !keepSingle.has(word)) continue
    tokens.push(word)
    const previous = pos.get(word)
    if (!previous || item.tag.length >= previous.length) pos.set(word, item.tag)
  }
  return { tokens, pos }
}
