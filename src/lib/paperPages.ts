/**
 * Turns uploaded papers (PDFs and photos) into clear page images for the document reader.
 *
 * Why not send the PDF itself? The reader sees a PDF page at only about 110 dpi, which is weak for small Hindi print.
 * Drawn here first, the same page can be sent at up to about 200 dpi, and a heavy 10 MB scan becomes a smaller upload.
 * The amount of detail is shared between the pages so one reading stays in the cheaper price band (under 100K tokens).
 */

/** One page as the reader receives it. */
export type PaperPage = { name: string; media_type: string; data: string; label: string; text?: string }
export type Papers = { pages: PaperPage[]; pageCount: number; skipped: number }
export type Progress = (done: number, total: number) => void

export const MAX_FILE_MB = 25
export const MAX_FILES = 12
const MAX_PAGES = 120
/** Image detail for a whole reading, in the reader's 28×28 px tiles, and the most / least one page may use. */
const DETAIL_TOTAL = 72_000
const DETAIL_MAX = 4_700
const DETAIL_MIN = 1_500
const LONG_EDGE = 2_576
/** Upload size aimed for across all pages. */
const BYTES_TOTAL = 9 * 1024 * 1024
/** Typed text taken from digital PDFs, in characters for the whole reading. */
const TEXT_TOTAL = 40_000

type PdfDoc = import('pdfjs-dist').PDFDocumentProxy
type Source = { file: File; pdf?: PdfDoc; pages: number }

export const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
export const isPaper = (f: File) => isPdf(f) || f.type.startsWith('image/')

let pdfLib: Promise<typeof import('pdfjs-dist')> | null = null
/** The PDF drawing library is large, so it is only downloaded when the first paper is read. */
export function loadPdfLib() {
  pdfLib ??= (async () => {
    const [lib, worker] = await Promise.all([
      import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as Promise<typeof import('pdfjs-dist')>,
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    ])
    lib.GlobalWorkerOptions.workerSrc = worker.default
    return lib
  })().catch((e) => { pdfLib = null; throw e })
  return pdfLib
}

async function openPdf(file: File): Promise<PdfDoc> {
  const lib = await loadPdfLib()
  try {
    return await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), verbosity: 0, isEvalSupported: false }).promise
  } catch (e) {
    const name = (e as { name?: string })?.name
    if (name === 'PasswordException') throw new Error(`“${file.name}” is locked with a password. Remove the password and upload it again.`)
    throw new Error(`“${file.name}” could not be opened. It may be damaged; try saving or scanning it again.`)
  }
}

/** Size that uses the page's share of detail without passing the reader's limits. */
function fit(w: number, h: number, detail: number, maxScale = Infinity) {
  const scale = Math.min(Math.sqrt((detail * 784) / (w * h)) * 0.985, LONG_EDGE / Math.max(w, h), maxScale)
  return { scale, width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) }
}

/**
 * Save as JPEG, lowering quality only if the page is over its share of the upload.
 * `toDataURL` on purpose: the browser delays `toBlob` by a second or more while the tab is in the background.
 */
function encode(c: HTMLCanvasElement, budget: number) {
  let data = ''
  for (const q of [0.82, 0.68, 0.54, 0.42]) {
    data = c.toDataURL('image/jpeg', q).split(',')[1] ?? ''
    if (data.length * 0.75 <= budget) break
  }
  if (!data) throw new Error('A page could not be prepared. Try a smaller scan of it.')
  return data
}

/** Typed text helps with long numbers, but old Hindi fonts come out as nonsense. Keep it only if it reads like language. */
function usableText(raw: string) {
  const t = raw.replace(/[ \t]+/g, ' ').trim()
  if (t.length < 150) return ''
  const hindi = (t.match(/[ऀ-ॿ]/g) ?? []).length
  if (hindi > t.length * 0.3) return t
  const words = t.toLowerCase().split(/[^a-z]+/).filter(Boolean)
  const common = words.filter((w) => /^(the|of|and|to|in|is|by|for|on|with|loan|date|bank|name|amount|no|shall|account|limited)$/.test(w)).length
  return words.length > 25 && common / words.length > 0.12 ? t : ''
}

export async function preparePapers(files: File[], onProgress?: Progress, signal?: AbortSignal): Promise<Papers> {
  const stop = () => { if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError') }
  const big = files.find((f) => f.size > MAX_FILE_MB * 1024 * 1024)
  if (big) throw new Error(`“${big.name}” is ${(big.size / 1048576).toFixed(0)} MB. The limit is ${MAX_FILE_MB} MB for one file.`)
  if (files.length > MAX_FILES) throw new Error(`Choose up to ${MAX_FILES} files at a time. You selected ${files.length}.`)

  const sources: Source[] = []
  try {
    for (const file of files) {
      stop()
      if (isPdf(file)) { const pdf = await openPdf(file); sources.push({ file, pdf, pages: pdf.numPages }) }
      else sources.push({ file, pages: 1 })
    }
    const pageCount = sources.reduce((s, x) => s + x.pages, 0)
    // Very long sets: parties are at the start of a deed, witnesses and registration at the end, so skip from the middle.
    const share = Math.min(1, MAX_PAGES / pageCount)
    const plan = sources.flatMap((s) => {
      const keep = Math.max(1, Math.floor(s.pages * share)), head = Math.ceil(keep * 0.65), tail = keep - head
      return Array.from({ length: s.pages }, (_, i) => i + 1).filter((n) => n <= head || n > s.pages - tail).map((n) => ({ s, n }))
    })
    const detail = Math.min(DETAIL_MAX, Math.max(DETAIL_MIN, Math.floor(DETAIL_TOTAL / plan.length)))
    const bytes = BYTES_TOTAL / plan.length
    let textLeft = TEXT_TOTAL
    const pages: PaperPage[] = []
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { alpha: false })!
    onProgress?.(0, plan.length)

    for (const { s, n } of plan) {
      stop()
      const label = s.pages > 1 ? `${s.file.name} – page ${n} of ${s.pages}` : s.file.name
      let text: string | undefined
      if (s.pdf) {
        const page = await s.pdf.getPage(n)
        const base = page.getViewport({ scale: 1 })
        const { scale } = fit(base.width, base.height, detail)
        const viewport = page.getViewport({ scale })
        canvas.width = Math.floor(viewport.width); canvas.height = Math.floor(viewport.height)
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
        // 'print' keeps drawing when the user switches to another tab; the normal mode waits until the tab is visible again
        await page.render({ canvasContext: ctx, viewport, intent: 'print' }).promise
        if (textLeft > 0) {
          const items = (await page.getTextContent()).items as { str?: string; hasEOL?: boolean }[]
          text = usableText(items.map((i) => (i.str ?? '') + (i.hasEOL ? '\n' : ' ')).join('')).slice(0, textLeft) || undefined
          textLeft -= text?.length ?? 0
        }
        page.cleanup()
      } else {
        let bmp: ImageBitmap
        try { bmp = await createImageBitmap(s.file, { imageOrientation: 'from-image' }) }
        catch { throw new Error(`“${s.file.name}” is not a photo this browser can open. Save it as JPG or PDF and try again.`) }
        const size = fit(bmp.width, bmp.height, detail, 1)
        canvas.width = size.width; canvas.height = size.height
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size.width, size.height)
        ctx.drawImage(bmp, 0, 0, size.width, size.height)
        bmp.close()
      }
      pages.push({ name: s.file.name, media_type: 'image/jpeg', data: encode(canvas, bytes), label, text })
      onProgress?.(pages.length, plan.length)
    }
    canvas.width = canvas.height = 0
    return { pages, pageCount, skipped: pageCount - plan.length }
  } finally {
    sources.forEach((s) => void s.pdf?.destroy())
  }
}
