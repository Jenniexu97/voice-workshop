import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { analyzeComments, readSampleBuffer } from "./run"
import { parseLikes, refusesCrossSite, scanEmotions } from "./text"
import { EMOTIONS } from "./lexicon"
import { rowsToTable } from "./parse"

describe("parse helpers", () => {
  it("reads Chinese like counts", () => {
    assert.equal(parseLikes("1.2万"), 12000)
    assert.equal(parseLikes("3,400"), 3400)
    assert.equal(parseLikes("8千"), 8000)
    assert.equal(parseLikes(""), 0)
  })

  it("does not treat 评论时间 as the comment column", () => {
    const table = rowsToTable(
      [
        ["评论时间", "留言", "点赞数"],
        ["周一", "加班以后只想把鞋脱掉", "12"],
        ["周二", "一个人住，烧水就算陪伴", "3"],
        ["周三", "包装很美，味道一般", "8"],
        ["周四", "送领导会不会太刻意", "1"],
        ["周五", "失眠的时候治愈两个字很假", "9"],
      ],
      "",
    )
    assert.equal(table.commentColumn, "留言")
    assert.equal(table.likeColumn, "点赞数")
    assert.equal(table.records[0].text, "加班以后只想把鞋脱掉")
    assert.equal(table.records[0].likes, 12)
  })

  it("does not count 装 inside 包装", () => {
    const entry = EMOTIONS.find((item) => item.word === "装")
    const longer = EMOTIONS.find((item) => item.word === "松弛感")
    assert.ok(entry && longer)
    const onlyPackage = scanEmotions("包装很美", ["包装"], EMOTIONS).map((item) => item.word)
    assert.equal(onlyPackage.includes("装"), false)
    const performed = scanEmotions("这就是在装", ["装"], EMOTIONS).map((item) => item.word)
    assert.equal(performed.includes("装"), true)
    const both = scanEmotions("松弛感不是松弛", ["松弛感", "松弛"], EMOTIONS).map((item) => item.word)
    assert.deepEqual(both.filter((word) => word === "松弛感" || word === "松弛").sort(), ["松弛", "松弛感"])
  })

  it("allows same-origin writes and refuses cross-site ones", () => {
    assert.equal(refusesCrossSite(new Request("http://localhost/api/analyze", { headers: { "sec-fetch-site": "same-origin" } })), false)
    assert.equal(refusesCrossSite(new Request("http://localhost/api/analyze", { headers: { "sec-fetch-site": "cross-site" } })), true)
    assert.equal(refusesCrossSite(new Request("http://localhost/api/analyze")), false)
  })
})

describe("sample corpus", () => {
  it("produces a traceable four-level report", () => {
    const report = analyzeComments({
      buffer: readSampleBuffer(),
      filename: "banyerxian-xiaohongshu.csv",
      brand: "半日闲",
      source: "小红书",
      stopwords: "便利店",
      sample: true,
    })
    assert.ok(report.meta.dedupedComments >= 80)
    assert.equal(report.meta.sample, true)
    assert.equal(report.phase1.topWords.some((word) => word.word === "半日闲"), false)
    assert.equal(report.phase1.topWords.some((word) => word.word === "便利店"), false)
    assert.ok(report.phase1.emotions.some((row) => row.word === "失眠" && row.hits > 0))
    assert.ok(report.themes.length >= 6 && report.themes.length <= 10)
    assert.equal(report.themes.some((theme) => theme.name === "喝完" || theme.name === "不想"), false)
    assert.ok(report.themes.some((theme) => theme.name === "加班" || theme.keywords.includes("加班")))
    const clauses = report.candidates.map((candidate) => candidate.chinese)
    assert.equal(new Set(clauses).size, clauses.length)
    for (const theme of report.themes) {
      assert.ok([...theme.name].length >= 2 && [...theme.name].length <= 5)
      assert.ok(theme.quotes.length >= 1)
      for (const quote of theme.quotes) {
        assert.ok(quote.text.length >= 3)
      }
    }
    const truthPattern = /^表面上，他们在谈论的是.+，但在底层，他们真正(焦虑|渴望|焦虑\/渴望)的是.+/
    for (const truth of report.truths) {
      assert.match(truth.sentence, truthPattern)
      if (truth.inferred) assert.match(truth.need, /推测\/待验证/)
    }
    assert.ok(report.tensions.length >= 2 && report.tensions.length <= 4)
    const themeNames = new Set(report.themes.map((theme) => theme.name))
    for (const tension of report.tensions) {
      assert.ok(tension.themeNames.length >= 2)
      for (const name of tension.themeNames) assert.ok(themeNames.has(name))
      assert.match(tension.whatIs, /推测\/待验证/)
      assert.match(tension.whyNow, /推测\/待验证|时代用语/)
      for (const quote of tension.quotes) {
        assert.ok(report.themes.some((theme) => theme.quotes.some((item) => item.text === quote.text)))
      }
    }
    assert.ok(report.candidates.length >= 2 && report.candidates.length <= 3)
    for (const candidate of report.candidates) {
      assert.match(candidate.english, /^半日闲 believes the world would be a better place if .+/)
      assert.match(candidate.chinese, /^半日闲 相信，如果.+，这个世界会变得更美好。/)
      assert.equal(candidate.checks.length, 5)
    }
    assert.ok(report.recommendedId)
    assert.match(report.phase1.markdown, /高频词矩阵/)
    assert.match(report.strategyMarkdown, /Brand Big IdeaL/)
    assert.match(report.bestSelf.narrative, /不能被编造/)
    const lowEvidence = report.truths.filter((truth) => truth.confidence === "低")
    assert.ok(lowEvidence.length >= 0)
  })
})
