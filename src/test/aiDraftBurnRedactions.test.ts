import { afterEach, describe, expect, it, vi } from 'vitest'
import { burnRedactions } from '@/components/aiDraft/imageCanvas'

/**
 * The image that may leave the page is the CANVAS output (black boxes burned into new pixels), never the attachment File:
 * jsdom has no canvas, so the canvas and the bitmap decoder are stubbed and we check what burnRedactions hands back.
 */
const readText = (file: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsText(file)
  })

afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(globalThis, 'createImageBitmap')
})

describe('burnRedactions', () => {
  it('returns a NEW file made from the canvas blob, with the boxes painted black and a generic name', async () => {
    const original = new File(['ORIGINAL-BYTES'], 'my-id-card.png', { type: 'image/png' })
    const bitmap = { width: 400, height: 200, close: vi.fn() }
    Object.assign(globalThis, { createImageBitmap: vi.fn(async () => bitmap) })

    const ctx = { drawImage: vi.fn(), fillRect: vi.fn(), fillStyle: '' }
    const canvasBlob = new Blob(['CANVAS-PIXELS'], { type: 'image/png' })
    const realCreate = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      if (tag !== 'canvas') return realCreate(tag)
      return {
        width: 0,
        height: 0,
        getContext: () => ctx,
        toBlob: (cb: (b: Blob | null) => void) => cb(canvasBlob),
      } as unknown as HTMLCanvasElement
    }) as typeof document.createElement)

    const out = await burnRedactions(original, [{ x0: 20, y0: 20, x1: 220, y1: 40 }], { acceptedMimes: ['image/png'], maxBytes: 1024 })

    expect(out).not.toBe(original)
    expect(out).toBeInstanceOf(File)
    expect(out.name).toBe('screenshot-redacted.png')
    expect(await readText(out)).toBe('CANVAS-PIXELS')
    expect(ctx.drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 400, 200)
    expect(ctx.fillStyle).toBe('black')
    expect(ctx.fillRect).toHaveBeenCalledWith(20, 20, 200, 20)
    // the attachment itself is untouched
    expect(await readText(original)).toBe('ORIGINAL-BYTES')
    expect(bitmap.close).toHaveBeenCalled()
  })
})
