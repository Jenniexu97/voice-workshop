"use client"

import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { Confidence, Report } from "@/lib/insight/types"
import { DOMAINS } from "@/lib/insight/types"

const NAV = [
  ["overview", "概要"],
  ["wash", "初洗"],
  ["level1", "主题"],
  ["level2", "人性真相"],
  ["level3", "文化张力"],
  ["level4", "大理想"],
]

function confidenceVariant(value: Confidence): "default" | "secondary" | "outline" {
  if (value === "高") return "default"
  if (value === "中") return "secondary"
  return "outline"
}

export function ReportView({ report }: { report: Report }) {
  const [showAllVoices, setShowAllVoices] = useState(false)
  const voices = showAllVoices ? report.phase1.voices : report.phase1.voices.slice(0, 8)
  const { meta } = report

  return (
    <article className="flex flex-col gap-12">
      <nav className="sticky top-0 z-10 -mx-4 flex flex-wrap gap-2 border-b border-border bg-background px-4 py-3 sm:-mx-0 sm:px-0" aria-label="报告章节">
        {NAV.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="shrink-0 border border-border bg-card px-3 py-1 text-sm hover:border-primary">
            {label}
          </a>
        ))}
      </nav>

      <section id="overview" className="scroll-mt-24">
        <p className="text-xs tracking-[0.18em] text-muted-foreground uppercase">Preface</p>
        <h3 className="font-display mt-2 text-3xl">前言</h3>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["日期", meta.dateLabel],
            ["来源", meta.source],
            ["去重后", `${meta.dedupedComments} 条`],
            ["评论列", meta.commentColumn],
          ].map(([label, value]) => (
            <div key={label} className="border-t border-foreground/15 pt-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="mt-1">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 max-w-3xl text-sm leading-7 text-muted-foreground">
          原始 {meta.rawRows} 行，剔除空白 {meta.blankDropped} 条、过短 {meta.shortDropped} 条、重复 {meta.duplicateDropped} 条。
          {meta.likeColumn ? `点赞列是「${meta.likeColumn}」。` : "没有点赞列，原音不按热度排序。"}
          Level 1 记事实，Level 2 推动机，Level 3 做文化判断，Level 4 给战略建议。
        </p>
        <ul className="mt-4 flex flex-col gap-3">
          {report.summary.map((item) => (
            <li key={item} className="text-sm leading-7">
              {item}
            </li>
          ))}
        </ul>
      </section>

      <section id="wash" className="scroll-mt-24">
        <p className="text-xs tracking-[0.18em] text-muted-foreground uppercase">Phase 1</p>
        <h3 className="font-display mt-2 text-3xl">初洗</h3>
        <p className="mt-2 max-w-3xl text-sm leading-7 text-muted-foreground">机械层只交代词、情绪域和原音。完整表格在下载的初洗报告里。</p>
        <ul className="mt-4 flex flex-col border-t border-border md:hidden">
          {report.phase1.topWords.map((word) => (
            <li key={word.word} className="flex items-baseline justify-between gap-3 border-b border-border py-2 text-sm">
              <span>{word.word}</span>
              <span className="text-right text-muted-foreground">
                {word.tf} 次 · {word.domain}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-4 hidden overflow-x-auto border border-border md:block">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/60 text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">词</th>
                <th className="px-3 py-2 font-medium">词性</th>
                <th className="px-3 py-2 font-medium">词频</th>
                <th className="px-3 py-2 font-medium">覆盖</th>
                <th className="px-3 py-2 font-medium">张力域</th>
              </tr>
            </thead>
            <tbody>
              {report.phase1.topWords.map((word) => (
                <tr key={word.word} className="border-t border-border">
                  <td className="px-3 py-2">{word.word}</td>
                  <td className="px-3 py-2 text-muted-foreground">{word.pos}</td>
                  <td className="px-3 py-2">{word.tf}</td>
                  <td className="px-3 py-2">{word.df}</td>
                  <td className="px-3 py-2">{word.domain}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {DOMAINS.map((domain) => {
            const rows = report.phase1.emotions.filter((row) => row.domain === domain)
            return (
              <details key={domain} open={rows.length > 0} className="border border-border bg-card px-3 py-2">
                <summary className="cursor-pointer text-sm">
                  {domain}
                  <span className="ml-2 text-muted-foreground">{rows.length} 个词</span>
                </summary>
                {rows.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">这一域没有命中。</p> : null}
                <ul className="mt-2 flex flex-col gap-2">
                  {rows.slice(0, 6).map((row) => (
                    <li key={row.word} className="text-sm leading-6">
                      <span>{row.word}</span>
                      <span className="ml-2 text-muted-foreground">
                        {row.hits} 条 · 权重 {row.weight}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )
          })}
        </div>
        <div className="mt-4 flex flex-col gap-4">
          {voices.map((voice) => (
            <blockquote key={`${voice.likes}-${voice.text}`} className="voice text-sm leading-7">
              {voice.text}
              <footer className="mt-1 text-xs text-muted-foreground">
                {meta.likeColumn ? `${voice.likes} 赞` : "无点赞"}
                {voice.sourceFile ? ` · ${voice.sourceFile}` : ""}
              </footer>
            </blockquote>
          ))}
        </div>
        {report.phase1.voices.length > 8 ? (
          <Button type="button" variant="outline" className="mt-4 bg-background" onClick={() => setShowAllVoices((value) => !value)}>
            {showAllVoices ? "收起原音" : `展开其余 ${report.phase1.voices.length - 8} 条原音`}
          </Button>
        ) : null}
      </section>

      <section id="level1" className="scroll-mt-24">
        <p className="text-xs tracking-[0.18em] text-muted-foreground uppercase">Level 1 · 事实</p>
        <h3 className="font-display mt-2 text-3xl">表层主题</h3>
        <div className="mt-6 flex flex-col gap-8">
          {report.themes.map((theme, index) => (
            <article key={theme.id}>
              <div className="flex flex-wrap items-baseline gap-3">
                <h4 className="font-display text-2xl">
                  {index + 1}. {theme.name}
                </h4>
                <span className="text-sm text-muted-foreground">{theme.support} 条</span>
              </div>
              <p className="mt-2 max-w-3xl text-sm leading-7">{theme.summary}</p>
              <p className="mt-1 text-xs text-muted-foreground">{theme.keywords.join("、")}</p>
              <div className="mt-3 flex flex-col gap-3">
                {theme.quotes.map((quote) => (
                  <blockquote key={quote.text} className="voice text-sm leading-7">
                    {quote.text}
                  </blockquote>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="level2" className="scroll-mt-24">
        <p className="text-xs tracking-[0.18em] text-muted-foreground uppercase">Level 2 · 推断</p>
        <h3 className="font-display mt-2 text-3xl">人性真相</h3>
        <div className="mt-6 flex flex-col gap-6">
          {report.truths.map((truth) => (
            <article key={truth.themeId} className="border-t border-foreground/15 pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-lg">{truth.themeName}</h4>
                <Badge variant={confidenceVariant(truth.confidence)}>{truth.confidence}置信度</Badge>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">{truth.emotionFact}</p>
              <p className="mt-2 text-sm">{truth.need}</p>
              <p className="font-display mt-3 max-w-3xl text-xl leading-8">{truth.sentence}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="level3" className="scroll-mt-24">
        <p className="text-xs tracking-[0.18em] text-muted-foreground uppercase">Level 3 · 判断</p>
        <h3 className="font-display mt-2 text-3xl">文化张力</h3>
        <div className="mt-6 flex flex-col gap-6">
          {report.tensions.length === 0 ? <p className="text-sm">主题之间没有形成够格的张力，这一层留空。</p> : null}
          {report.tensions.map((tension, index) => (
            <article key={tension.id} className="bg-card border border-border p-4 sm:p-5">
              <h4 className="font-display text-2xl">
                张力 {index + 1}：{tension.name}
              </h4>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                来源主题：{tension.themeNames.join("、")}。{tension.bridge}
              </p>
              <dl className="mt-4 grid gap-4">
                <div>
                  <dt className="text-xs text-muted-foreground">What is · 现实</dt>
                  <dd className="mt-1 text-sm leading-7">{tension.whatIs}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">What should be · 理想</dt>
                  <dd className="mt-1 text-sm leading-7">{tension.whatShould}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Why now</dt>
                  <dd className="mt-1 text-sm leading-7">{tension.whyNow}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      </section>

      <section id="level4" className="scroll-mt-24">
        <p className="text-xs tracking-[0.18em] text-muted-foreground uppercase">Level 4 · 建议</p>
        <h3 className="font-display mt-2 text-3xl">Brand Big IdeaL</h3>
        <div className="mt-4 max-w-3xl whitespace-pre-wrap text-sm leading-7">{report.bestSelf.narrative}</div>
        <div className="mt-8 flex flex-col gap-6">
          {report.candidates.map((candidate) => {
            const recommended = candidate.id === report.recommendedId
            return (
              <article key={candidate.id} className={`border p-4 sm:p-5 ${recommended ? "border-primary bg-primary/5" : "border-border bg-card"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  {recommended ? <Badge>推荐</Badge> : <Badge variant="outline">候选</Badge>}
                  <span className="text-xs text-muted-foreground">{candidate.tensionName}</span>
                </div>
                <p className="font-display mt-3 text-2xl leading-9">{candidate.chinese}</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{candidate.english}</p>
                <ul className="mt-4 flex flex-col gap-2">
                  {candidate.checks.map((check) => (
                    <li key={check.item} className="text-sm leading-6">
                      <span className="text-foreground">{check.item}</span>
                      <span className="ml-2 text-primary">{check.result}</span>
                      <span className="mt-1 block text-muted-foreground">{check.note}</span>
                    </li>
                  ))}
                </ul>
              </article>
            )
          })}
        </div>
        <div className="mt-6 max-w-3xl whitespace-pre-wrap border-l-2 border-primary pl-4 text-sm leading-7">{report.recommendation}</div>
      </section>
    </article>
  )
}
