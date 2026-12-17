"use client"

import { useEffect, useRef, useState } from "react"
import { Upload } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { ReportView } from "@/components/report-view"
import type { Report } from "@/lib/insight/types"

const PHASES = [
  {
    index: "01",
    title: "脚本清洗",
    body: "识别评论列，用分词统计高频词，按身份认同、社会角色、情感缺失、生活方式扫描情绪，并摘下高赞原音。",
  },
  {
    index: "02",
    title: "发散洞察",
    body: "先归主题，再写人性真相，最后把跨主题的裂口收成文化张力。动机和时代判断会标明推测。",
  },
  {
    index: "03",
    title: "收敛提炼",
    body: "品牌最佳自我只从原音里发现。它和文化张力重叠的地方，才写成 2 到 3 条 Brand Big IdeaL。",
  },
]

function download(filename: string, text: string) {
  const blob = new Blob([text], { type: "text/markdown;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function Studio() {
  const [brand, setBrand] = useState("")
  const [source, setSource] = useState("")
  const [stopwords, setStopwords] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [report, setReport] = useState<Report | null>(null)
  const reportRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!report || !reportRef.current) return
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    reportRef.current.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" })
  }, [report])

  async function run(sample: boolean) {
    const nextBrand = sample ? "半日闲" : brand.trim()
    const nextSource = sample ? "小红书" : source.trim()
    if (!nextBrand || !nextSource) {
      setError("品牌和数据来源都要填。来源按这批评论的真实平台写，例如小红书、抖音、微博或京东评价。")
      return
    }
    if (!sample && !file) {
      setError("请上传评论文件，或改用示例数据走一遍。")
      return
    }
    if (sample) {
      setBrand("半日闲")
      setSource("小红书")
    }
    setLoading(true)
    setError("")
    try {
      const body = new FormData()
      body.set("brand", nextBrand)
      body.set("source", nextSource)
      body.set("stopwords", stopwords)
      if (sample) body.set("sample", "1")
      else if (file) body.set("file", file)
      const response = await fetch("/api/analyze", { method: "POST", body })
      const payload = (await response.json()) as { ok: boolean; error?: string; report?: Report }
      if (!response.ok || !payload.ok || !payload.report) {
        setError(payload.error || "分析没有完成。")
        return
      }
      setReport(payload.report)
    } catch {
      setError("网络中断了，报告没有回来。")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-6 sm:py-10">
      <header className="flex flex-col gap-4 border-b border-foreground/15 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs tracking-[0.22em] text-muted-foreground uppercase">Social insight</p>
          <h1 className="font-display text-4xl leading-none sm:text-5xl">原音工坊</h1>
        </div>
        <p className="max-w-sm text-sm leading-6 text-muted-foreground">
          把口语评论洗成证据，再按文化张力走到 Brand Big IdeaL。平台名称不写死，跟着你填的来源走。
        </p>
      </header>

      <section className="mt-8 grid gap-4 md:grid-cols-3" aria-label="三个阶段">
        {PHASES.map((phase) => (
          <article key={phase.index} className="border-t border-foreground/20 pt-3">
            <p className="font-display text-sm text-primary">{phase.index}</p>
            <h2 className="mt-1 text-lg">{phase.title}</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{phase.body}</p>
          </article>
        ))}
      </section>

      <form
        className="mt-8 grid gap-6 border border-border bg-card/90 p-4 sm:p-6 lg:grid-cols-[1.1fr_0.9fr]"
        onSubmit={(event) => {
          event.preventDefault()
          void run(false)
        }}
      >
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="brand">品牌 / 产品 / IP</Label>
            <Input id="brand" value={brand} onChange={(event) => setBrand(event.target.value)} placeholder="例如：半日闲" className="h-10 bg-background" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="source">数据来源</Label>
            <Input
              id="source"
              value={source}
              onChange={(event) => setSource(event.target.value)}
              placeholder="小红书、抖音、微博、京东评价……按实际平台填"
              className="h-10 bg-background"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="stopwords">额外停用词</Label>
            <Textarea
              id="stopwords"
              value={stopwords}
              onChange={(event) => setStopwords(event.target.value)}
              placeholder="可选，用逗号分开"
              className="min-h-20 bg-background"
            />
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <div
            className={`flex min-h-40 flex-1 flex-col items-center justify-center gap-2 border border-dashed px-4 py-6 text-center ${dragging ? "border-primary bg-primary/5" : "border-border bg-background"}`}
            onDragOver={(event) => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault()
              setDragging(false)
              const next = event.dataTransfer.files?.[0]
              if (next) setFile(next)
            }}
          >
            <Upload aria-hidden="true" />
            <p className="text-sm">拖入 Excel、CSV、TSV 或 TXT</p>
            <p className="text-xs leading-5 text-muted-foreground">需要一列不少于 3 个字的评论。点赞、来源文件可以没有。单文件不超过 8MB。</p>
            <label className="mt-2 cursor-pointer text-sm text-primary underline-offset-4 hover:underline">
              选择文件
              <input
                className="sr-only"
                type="file"
                accept=".xls,.xlsx,.xlsm,.csv,.tsv,.txt,text/plain,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
            </label>
            {file ? <p className="text-xs text-foreground">{file.name}</p> : null}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" className="h-11 min-h-11 w-full shrink-0 sm:flex-1" disabled={loading}>
              {loading ? "正在清洗并升维…" : "开始分析"}
            </Button>
            <Button type="button" variant="outline" className="h-11 min-h-11 w-full shrink-0 bg-background sm:flex-1" disabled={loading} onClick={() => void run(true)}>
              用示例评论走一遍
            </Button>
          </div>
        </div>
      </form>

      <p className="mt-3 text-xs leading-5 text-muted-foreground" role="status">
        {loading
          ? "先做机械层：分词、词频、情绪扫描、原音摘录。然后才归纳主题、人性真相、文化张力和大理想。"
          : "示例是虚构品牌「半日闲」的小红书口吻评论，用来看清四个层级，不是真实用户。"}
      </p>
      {error ? (
        <p role="alert" className="mt-3 border border-primary/40 bg-primary/5 px-3 py-2 text-sm text-primary">
          {error}
        </p>
      ) : null}

      {report ? (
        <div ref={reportRef} className="mt-10 scroll-mt-6">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-3xl">{report.meta.brand}</h2>
              {report.meta.sample ? <Badge variant="outline">示例数据</Badge> : null}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                className="h-11 min-h-11 bg-background"
                onClick={() => download(`${report.meta.brand}-初洗报告.md`, report.phase1.markdown)}
              >
                下载初洗报告
              </Button>
              <Button type="button" className="h-11 min-h-11" onClick={() => download(`${report.meta.brand}-战略报告.md`, report.strategyMarkdown)}>
                下载战略报告
              </Button>
            </div>
          </div>
          <ReportView report={report} />
        </div>
      ) : null}
    </div>
  )
}
