import type { RedactedFile } from '@/api/aiDraftApi'
import { normalizeBox, type Box } from './privateData'

/**
 * Pixel work for the screenshot privacy gate. Everything happens in memory in the browser: the original file is
 * only READ (decoded into a bitmap); the redaction is burned into the pixels of a NEW canvas and exported as a NEW
 * File, so the attachment the user keeps on the form is never modified.
 */

type Decoded = { source: CanvasImageSource; width: number; height: number; close: () => void }

/** Decode a file, honouring its EXIF orientation exactly as the preview <img> shows it. */
async function decode(file: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file)

    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() }
  }

  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()

    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => undefined }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function imageSize(file: Blob): Promise<{ width: number; height: number }> {
  const d = await decode(file)
  d.close()

  return { width: d.width, height: d.height }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), type, quality)
  })
}

/** An upper bound on pixels the browser is asked to hold (about 50 megapixels). */
export const MAX_PIXELS = 50_000_000

/** The image as a plain PNG, so the OCR engine sees the same orientation and pixel grid the user does. */
export async function normalizedPng(file: Blob): Promise<Blob> {
  const d = await decode(file)
  try {
    if (d.width * d.height > MAX_PIXELS) throw new Error('too-large')
    const canvas = document.createElement('canvas')
    canvas.width = d.width
    canvas.height = d.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no-canvas')
    ctx.drawImage(d.source, 0, 0)

    return await toBlob(canvas, 'image/png')
  } finally {
    d.close()
  }
}

const EXTENSION: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'png' }

/** The output type: the source's own type when it is a safe raster type, otherwise PNG. GIF becomes PNG (a still). */
export function redactedType(sourceType: string, accepted: readonly string[]): string {
  const type = sourceType === 'image/jpg' ? 'image/jpeg' : sourceType
  if (type === 'image/gif') return accepted.includes('image/png') ? 'image/png' : 'image/jpeg'

  return accepted.includes(type) && type in EXTENSION ? type : 'image/png'
}

export type BurnOptions = {
  /** Accepted by the server (from the status endpoint). */
  acceptedMimes: readonly string[]
  maxBytes: number
}

/**
 * Burn black rectangles into a NEW canvas and export it as a NEW file. The generic name is deliberate: the
 * original filename can itself carry a name or an id.
 *
 * Re-encoding also drops EXIF and other metadata. If the result is above the size limit it is scaled down (same
 * type) until it fits, rather than refusing the user's screenshot.
 */
export async function burnRedactions(original: Blob, rects: readonly Box[], opts: BurnOptions): Promise<RedactedFile> {
  const type = redactedType(original.type, opts.acceptedMimes)
  const d = await decode(original)
  try {
    if (d.width * d.height > MAX_PIXELS) throw new Error('too-large')

    for (const scale of [1, 0.75, 0.5, 0.35]) {
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(d.width * scale))
      canvas.height = Math.max(1, Math.round(d.height * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('no-canvas')

      ctx.drawImage(d.source, 0, 0, canvas.width, canvas.height)
      ctx.fillStyle = 'black' // solid, opaque black: the redaction must never be a tint the data can show through
      for (const r of rects.map(normalizeBox)) {
        const x = Math.floor(r.x0 * scale)
        const y = Math.floor(r.y0 * scale)
        ctx.fillRect(x, y, Math.ceil(r.x1 * scale) - x, Math.ceil(r.y1 * scale) - y)
      }

      const blob = await toBlob(canvas, type, 0.92)
      if (blob.size <= opts.maxBytes || scale === 0.35) {
        if (blob.size > opts.maxBytes) throw new Error('too-big')

        return new File([blob], `screenshot-redacted.${EXTENSION[type] ?? 'png'}`, { type, lastModified: Date.now() }) as RedactedFile
      }
    }
  } finally {
    d.close()
  }

  throw new Error('too-big')
}
