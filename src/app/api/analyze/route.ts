import { NextResponse } from "next/server"
import { ParseError } from "@/lib/insight/parse"
import { analyzeComments, readSampleBuffer } from "@/lib/insight/run"
import { refusesCrossSite, safeFileName } from "@/lib/insight/text"

export async function POST(request: Request) {
  if (refusesCrossSite(request)) {
    return NextResponse.json({ ok: false, error: "请求被拒绝。" }, { status: 403 })
  }
  const length = Number(request.headers.get("content-length") || 0)
  if (length > 9_000_000) {
    return NextResponse.json({ ok: false, error: "文件超过 8MB。" }, { status: 413 })
  }
  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return NextResponse.json({ ok: false, error: "没有读到表单。" }, { status: 400 })
  }
  const brand = String(form.get("brand") ?? "")
  const source = String(form.get("source") ?? "")
  const stopwords = String(form.get("stopwords") ?? "")
  const sample = String(form.get("sample") ?? "") === "1"
  try {
    let buffer: Buffer
    let filename: string
    if (sample) {
      buffer = readSampleBuffer()
      filename = "banyerxian-xiaohongshu.csv"
    } else {
      const file = form.get("file")
      if (!(file instanceof File)) {
        return NextResponse.json({ ok: false, error: "请上传评论文件，或改用示例数据。" }, { status: 400 })
      }
      if (file.size > 8 * 1024 * 1024) {
        return NextResponse.json({ ok: false, error: "文件超过 8MB。请先拆小再分析。" }, { status: 413 })
      }
      buffer = Buffer.from(await file.arrayBuffer())
      filename = safeFileName(file.name || "评论.csv")
    }
    const report = analyzeComments({ buffer, filename, brand, source, stopwords, sample })
    return NextResponse.json({ ok: true, report })
  } catch (error) {
    const message = error instanceof ParseError || error instanceof Error ? error.message : "分析没有完成。"
    const status = error instanceof ParseError || error instanceof Error ? 400 : 500
    return NextResponse.json({ ok: false, error: message }, { status })
  }
}
