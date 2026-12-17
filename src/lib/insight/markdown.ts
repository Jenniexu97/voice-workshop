import type { Report } from "./types"

function quoteBlock(text: string): string {
  return text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n")
}

export function strategyMarkdown(report: Report): string {
  const { meta } = report
  const lines: string[] = []
  lines.push(`# ${meta.brand} · 社交情绪洞察与战略提炼报告`)
  lines.push("")
  lines.push("## 前言：报告溯源与核心洞察概要")
  lines.push("")
  lines.push(`1. 报告基本信息：${meta.dateLabel} / ${meta.brand} / ${meta.source}`)
  lines.push(
    `2. 数据源说明：本报告采用的原始数据来自 **${meta.source}** 的用户评论，共 ${meta.dedupedComments} 条（原始数据行 ${meta.rawRows}，剔除过短 ${meta.shortDropped} 条、重复 ${meta.duplicateDropped} 条后进入分析）。`,
  )
  lines.push("3. 结论摘要：")
  for (const item of report.summary) lines.push(`   - ${item}`)
  lines.push("")
  lines.push(
    "阅读约定：Level 1 是事实层；Level 2 是动机推断，后半句凡是词典动机都标了推测/待验证；Level 3 是文化判断；Level 4 是战略建议。置信度按证据量标注，证据薄的地方不撑大叙事。",
  )
  if (meta.sample) {
    lines.push("")
    lines.push("这是一份示例数据报告。评论为虚构的小红书口吻，用来走通方法，不是真实用户。")
  }
  lines.push("")
  lines.push("## 模块一：Diverge 发散洞察")
  lines.push("")
  lines.push("### Level 1 — 表层模式：主题与信号")
  lines.push("")
  lines.push("层级说明：事实层。只归类用户在讨论什么，不解释他们为什么这样说。")
  lines.push("")
  if (report.themes.length === 0) {
    lines.push("没有收成可被原音支撑的主题。")
  }
  report.themes.forEach((theme, index) => {
    lines.push(`#### ${index + 1}. ${theme.name}`)
    lines.push("")
    lines.push(theme.summary)
    lines.push("")
    lines.push(`关键词：${theme.keywords.join("、")}。支撑评论 ${theme.support} 条。`)
    lines.push("")
    if (theme.quotes.length === 0) {
      lines.push("没有可独立引用的原音。")
    }
    for (const quote of theme.quotes) {
      lines.push(quoteBlock(quote.text))
      lines.push("")
    }
  })
  lines.push("### Level 2 — 人性真相：情绪与动机")
  lines.push("")
  lines.push("层级说明：动机推断层。情绪词的出现是事实；“他们真正焦虑/渴望的是……”是推断。")
  lines.push("")
  for (const truth of report.truths) {
    lines.push(`#### ${truth.themeName}`)
    lines.push("")
    lines.push(`- 主导情绪：${truth.emotion}`)
    lines.push(`- 情绪依据：${truth.emotionFact}`)
    lines.push(`- 心理需求或恐惧：${truth.need}`)
    lines.push(`- 人性真相：${truth.sentence}`)
    lines.push(`- 置信度：${truth.confidence}`)
    lines.push("")
  }
  lines.push("### Level 3 — 文化张力")
  lines.push("")
  lines.push("层级说明：文化判断层。张力必须能回到 Level 1 的主题和原音。跨主题串联写在“来源”里。解释句标了推测/待验证。")
  lines.push("")
  if (report.tensions.length === 0) {
    lines.push("主题之间没有形成够格的文化张力。这里留空，不强行配平。")
    lines.push("")
  }
  report.tensions.forEach((tension, index) => {
    lines.push(`#### 张力 ${index + 1}：${tension.name}`)
    lines.push("")
    lines.push(`- What is (现实)：${tension.whatIs}`)
    lines.push(`- What should be (理想)：${tension.whatShould}`)
    lines.push(`- Why now (为什么是现在)：${tension.whyNow}`)
    lines.push(`- 来源主题：${tension.themeNames.join("、")}。${tension.bridge}`)
    lines.push("")
  })
  lines.push("## 模块二：Converge 收敛提炼")
  lines.push("")
  lines.push("### Level 4 — Brand Big IdeaL")
  lines.push("")
  lines.push("层级说明：战略决策层。Brand Big IdeaL = 文化张力 ∩ 品牌最佳自我。只有张力是机会主义，只有品牌自说是自说自话。")
  lines.push("")
  lines.push("#### 品牌最佳自我 (Brand's Best Self)")
  lines.push("")
  lines.push(report.bestSelf.narrative)
  lines.push("")
  lines.push("#### 候选 Brand Big IdeaL")
  lines.push("")
  if (report.candidates.length === 0) {
    lines.push(report.recommendation)
    lines.push("")
  }
  for (const candidate of report.candidates) {
    lines.push(`##### ${candidate.chinese}`)
    lines.push("")
    lines.push(candidate.english)
    lines.push("")
    lines.push(`对应张力：${candidate.tensionName}。与品牌最佳自我的关系：${candidate.fit}。`)
    lines.push("")
    lines.push("奥美 5 点检查：")
    lines.push("")
    for (const check of candidate.checks) {
      lines.push(`- ${check.item} **${check.result}**。${check.note}`)
    }
    lines.push("")
  }
  lines.push("#### 推荐大理想")
  lines.push("")
  lines.push(report.recommendation)
  lines.push("")
  return lines.join("\n")
}
