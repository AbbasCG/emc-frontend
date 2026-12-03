import { imageSize, normalizedPng } from './imageCanvas'
import { detectInLines, type Box, type OcrLine, type PrivateFinding } from './privateData'

/**
 * Local, in-browser OCR (tesseract.js, Arabic + English) used ONLY to find likely private data in a screenshot
 * before the user decides to send it.
 *
 * Nothing here reaches a network that carries image data: the worker, the WASM core and the two language files are
 * SELF-HOSTED under `/ocr/` (copied from the npm packages by the Vite plugin in vite.config.ts), never a CDN. The
 * whole engine is loaded lazily, on the first scan, so it costs nothing until someone chooses the image option.
 * The recognised text is never stored or logged: only categories and boxes leave `scanImageForPrivateData`.
 */

export type OcrOutcome = { status: 'ok'; findings: PrivateFinding[]; width: number; height: number } | { status: 'failed' }

const OCR_TIMEOUT_MS = 90_000

type RawWord = { text?: string; bbox?: Partial<Box> }
type RawLine = { words?: RawWord[] }
type RawBlock = { paragraphs?: Array<{ lines?: RawLine[] }> }
type TesseractWorker = {
  recognize: (image: Blob, options: Record<string, never>, output: { blocks: boolean }) => Promise<{ data: { blocks?: RawBlock[] | null } }>
  terminate: () => Promise<unknown>
}
type TesseractModule = {
  createWorker: (langs: string[], oem: number, options: Record<string, unknown>) => Promise<TesseractWorker>
}

/** Absolute URL of a self-hosted OCR asset (tesseract.js resolves relative paths against the page anyway). */
function assetUrl(file: string): string {
  const base = import.meta.env.BASE_URL ?? '/'

  return new URL(`${base.replace(/\/?$/, '/')}ocr/${file}`, window.location.href).href
}

async function loadTesseract(): Promise<TesseractModule> {
  const mod = (await import('tesseract.js')) as unknown as TesseractModule & { default?: TesseractModule }

  return typeof mod.createWorker === 'function' ? mod : (mod.default as TesseractModule)
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

/** Flatten the OCR output into lines of plain words (text + box), dropping everything else. */
export function linesFromBlocks(blocks: readonly RawBlock[] | null | undefined): OcrLine[] {
  const lines: OcrLine[] = []
  for (const block of blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        const words = (line.words ?? [])
          .filter((w): w is RawWord & { text: string } => typeof w.text === 'string' && w.text.trim() !== '' && !!w.bbox)
          .map((w) => ({ text: w.text, bbox: { x0: num(w.bbox?.x0), y0: num(w.bbox?.y0), x1: num(w.bbox?.x1), y1: num(w.bbox?.y1) } }))
        if (words.length > 0) lines.push({ words })
      }
    }
  }

  return lines
}

/**
 * OCR the image and report where private-looking data is. Any failure (engine missing, unsupported browser, a CSP
 * that blocks WASM, an unreadable image, a timeout, an abort) is `{ status: 'failed' }`: the dialog then asks the user
 * to review the picture by hand. It never throws and never blocks the page.
 *
 * `signal` aborts the scan (the user chose another image or closed the dialog): the engine is terminated at once, and
 * a worker that finishes starting AFTER the scan ended (timeout or abort) is terminated too, so none is left running.
 */
export async function scanImageForPrivateData(file: Blob, signal?: AbortSignal): Promise<OcrOutcome> {
  const state: { worker: TesseractWorker | null; done: boolean } = { worker: null, done: false }
  let timer: ReturnType<typeof setTimeout> | undefined
  let onAbort: (() => void) | undefined

  const stopped = (): boolean => state.done || signal?.aborted === true

  const run = async (): Promise<OcrOutcome> => {
    // One plain PNG: the same orientation and pixel grid the preview and the redaction use.
    const png = await normalizedPng(file)
    const { width, height } = await imageSize(png)
    if (stopped()) throw new Error('stopped')
    const { createWorker } = await loadTesseract()

    // OEM 1 = LSTM only; the core, worker and data below are the matching LSTM builds.
    const worker = await createWorker(['ara', 'eng'], 1, {
      workerPath: assetUrl('worker.min.js'),
      corePath: assetUrl('tesseract-core-simd-lstm.wasm.js'),
      langPath: assetUrl('').replace(/\/$/, ''),
      gzip: true,
    })
    state.worker = worker
    // The scan ended (timeout / abort) while the engine was still starting: do not leave it running.
    if (stopped()) {
      await worker.terminate().catch(() => undefined)
      throw new Error('stopped')
    }

    const result = await worker.recognize(png, {}, { blocks: true })

    return { status: 'ok', findings: detectInLines(linesFromBlocks(result.data.blocks)), width, height }
  }

  try {
    const ended = new Promise<OcrOutcome>((resolve) => {
      timer = setTimeout(() => resolve({ status: 'failed' }), OCR_TIMEOUT_MS)
      onAbort = () => resolve({ status: 'failed' })
      if (signal?.aborted) onAbort()
      else signal?.addEventListener('abort', onAbort, { once: true })
    })

    return await Promise.race([run().catch((): OcrOutcome => ({ status: 'failed' })), ended])
  } finally {
    state.done = true
    if (timer) clearTimeout(timer)
    if (onAbort) signal?.removeEventListener('abort', onAbort)
    void state.worker?.terminate().catch(() => undefined)
  }
}
