import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The OCR wrapper's lifecycle: an abort ends the scan, and an engine that finishes starting AFTER the scan ended is
 * terminated instead of being left running. The engine and the canvas work are mocked.
 */

const mocks = vi.hoisted(() => ({ createWorker: vi.fn(), png: vi.fn(), size: vi.fn() }))
vi.mock('tesseract.js', () => ({ createWorker: mocks.createWorker }))
vi.mock('@/components/aiDraft/imageCanvas', () => ({ normalizedPng: mocks.png, imageSize: mocks.size }))

import { scanImageForPrivateData } from '@/components/aiDraft/ocr'

const flush = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.png.mockResolvedValue(new Blob(['png']))
  mocks.size.mockResolvedValue({ width: 100, height: 50 })
})

describe('scanImageForPrivateData lifecycle', () => {
  it('returns «failed» at once on an abort and terminates a worker that was already running', async () => {
    const terminate = vi.fn().mockResolvedValue(undefined)
    mocks.createWorker.mockResolvedValue({ recognize: () => new Promise(() => undefined), terminate })
    const controller = new AbortController()

    const scan = scanImageForPrivateData(new Blob(['x']), controller.signal)
    await flush()
    await flush()
    controller.abort()

    await expect(scan).resolves.toEqual({ status: 'failed' })
    expect(terminate).toHaveBeenCalledTimes(1)
  })

  it('terminates a worker that finishes starting AFTER the scan was aborted (no leak)', async () => {
    const terminate = vi.fn().mockResolvedValue(undefined)
    let ready!: (w: unknown) => void
    mocks.createWorker.mockReturnValue(new Promise((r) => { ready = r }))
    const controller = new AbortController()

    const scan = scanImageForPrivateData(new Blob(['x']), controller.signal)
    await flush()
    await flush()
    controller.abort()
    await expect(scan).resolves.toEqual({ status: 'failed' })

    // The engine becomes ready only now: it must be shut down, not left running.
    ready({ recognize: vi.fn(), terminate })
    await flush()
    await flush()
    expect(terminate).toHaveBeenCalledTimes(1)
  })

  it('an already-aborted signal never starts an engine for the recognition', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(scanImageForPrivateData(new Blob(['x']), controller.signal)).resolves.toEqual({ status: 'failed' })
    await flush()
    expect(mocks.createWorker).not.toHaveBeenCalled()
  })

  it('returns the findings (categories and boxes only) when the scan completes', async () => {
    const terminate = vi.fn().mockResolvedValue(undefined)
    mocks.createWorker.mockResolvedValue({
      terminate,
      recognize: async () => ({ data: { blocks: [{ paragraphs: [{ lines: [{ words: [{ text: 'demo.student@example.test', bbox: { x0: 5, y0: 6, x1: 90, y1: 20 } }] }] }] }] } }),
    })
    const out = await scanImageForPrivateData(new Blob(['x']))
    expect(out).toEqual({ status: 'ok', findings: [{ category: 'email', box: { x0: 5, y0: 6, x1: 90, y1: 20 } }], width: 100, height: 50 })
    expect(JSON.stringify(out)).not.toContain('example')
    expect(terminate).toHaveBeenCalledTimes(1)
  })
})
