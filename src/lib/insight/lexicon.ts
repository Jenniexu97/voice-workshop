import emotionsJson from "../../../OgilvySkill/Ogilvy-social-insight-strategy/lexicon/emotions.json"
import stopwordsJson from "../../../OgilvySkill/Ogilvy-social-insight-strategy/lexicon/stopwords.json"
import userdictJson from "../../../OgilvySkill/Ogilvy-social-insight-strategy/lexicon/userdict.json"
import type { EmotionEntry, UserWord } from "./types"

export const EMOTIONS = emotionsJson as EmotionEntry[]
export const STOPWORDS = stopwordsJson as string[]
export const USERDICT = userdictJson as UserWord[]

const emotionWords = new Set(EMOTIONS.map((entry) => entry.word))

export function baseStopwords(): Set<string> {
  const stop = new Set<string>()
  for (const word of STOPWORDS) {
    if (!emotionWords.has(word)) stop.add(word)
  }
  return stop
}

export function singleCharEmotions(): Set<string> {
  return new Set(EMOTIONS.filter((entry) => [...entry.word].length === 1).map((entry) => entry.word))
}
