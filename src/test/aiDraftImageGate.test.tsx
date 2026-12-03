import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

/**
 * The gate hook on its own: the async gap between «prepare the copy» and «the copy is shown / sendable».
 * OCR and canvas work are mocked; the hook and the coverage maths are real.
 */

const mocks = vi.hoisted(() => ({ scan: vi.fn(), burn: vi.fn(), size: vi.fn() }))
vi.mock('@/components/aiDraft/ocr', () => ({ scanImageForPrivateData: mocks.scan }))
vi.mock('@/components/aiDraft/imageCanvas', () => ({ burnRedactions: mocks.burn, imageSize: mocks.size }))

import type { RedactedFile } from '@/api/aiDraftApi'
import { useImageGate } from '@/components/aiDraft/useImageGate'

const LIMITS = { acceptedMimes: ['image/png'], maxImageBytes: 5 * 1024 * 1024 }
const A = new File(['A'], 'a.png', { type: 'image/png' })
const B = new File(['B'], 'b.png', { type: 'image/png' })
const IMAGES = [
  { id: 'a', file: A },
  { id: 'b', file: B },
]
const BOX1 = { x0: 10, y0: 10, x1: 60, y1: 30 }
const BOX2 = { x0: 100, y0: 100, x1: 160, y1: 130 }

const copyFile = (name: string) => new File([name], name, { type: 'image/png' }) as RedactedFile

/** A burn that stays pending until the test resolves it. */
function deferredBurn() {
  const pending: Array<(f: RedactedFile) => void> = []
  mocks.burn.mockImplementation(() => new Promise<RedactedFile>((resolve) => pending.push(resolve)))

  return pending
}

const created: string[] = []
const revoked: string[] = []

beforeAll(() => {
  let n = 0
  Object.assign(URL, {
    createObjectURL: vi.fn(() => {
      const u = `blob:mock/${n++}`
      created.push(u)

      return u
    }),
    revokeObjectURL: vi.fn((u: string) => revoked.push(u)),
  })
})
afterAll(() => {
  Reflect.deleteProperty(URL, 'createObjectURL')
  Reflect.deleteProperty(URL, 'revokeObjectURL')
})

beforeEach(() => {
  vi.clearAllMocks()
  created.length = 0
  revoked.length = 0
  mocks.size.mockResolvedValue({ width: 400, height: 200 })
  mocks.scan.mockResolvedValue({ status: 'ok', findings: [], width: 400, height: 200 })
})

async function selected() {
  const hook = renderHook(() => useImageGate(IMAGES, LIMITS))
  act(() => hook.result.current.choose('a'))
  await waitFor(() => expect(hook.result.current.scan.state).toBe('done'))

  return hook
}

describe('the final copy is only usable for exactly the image and boxes it was made from', () => {
  it('a copy that finishes AFTER the boxes changed is discarded: nothing is sendable and the confirmation is reset', async () => {
    const pending = deferredBurn()
    const { result } = await selected()

    act(() => result.current.setRects([BOX1]))
    let done!: Promise<void>
    act(() => {
      done = result.current.prepare()
    })
    expect(result.current.preparing).toBe(true)

    // The user redraws the boxes while the copy is still being burned.
    act(() => result.current.setRects([BOX1, BOX2]))
    await act(async () => {
      pending[0](copyFile('stale.png'))
      await done
    })

    expect(result.current.copy).toBeNull()
    expect(result.current.sendable).toBeNull()
    expect(result.current.confirmed).toBe(false)
    expect(result.current.preparing).toBe(false)
    expect(created).toHaveLength(1) // only the original image's preview URL: no URL was made for the stale copy
    // Even an explicit confirmation cannot make the missing copy sendable.
    act(() => result.current.setConfirmed(true))
    expect(result.current.sendable).toBeNull()
  })

  it('a copy that finishes after ANOTHER IMAGE was chosen is discarded too', async () => {
    const pending = deferredBurn()
    const { result } = await selected()

    let done!: Promise<void>
    act(() => {
      done = result.current.prepare()
    })
    act(() => result.current.choose('b'))
    await act(async () => {
      pending[0](copyFile('stale.png'))
      await done
    })

    expect(result.current.copy).toBeNull()
    expect(result.current.sendable).toBeNull()
    expect(result.current.selectedId).toBe('b')
  })

  it('a copy made for the current image and boxes is shown, and is sendable only once confirmed', async () => {
    const pending = deferredBurn()
    const { result } = await selected()
    act(() => result.current.setRects([BOX1]))

    let done!: Promise<void>
    act(() => {
      done = result.current.prepare()
    })
    const good = copyFile('good.png')
    await act(async () => {
      pending[0](good)
      await done
    })

    expect(mocks.burn).toHaveBeenCalledWith(A, [BOX1], expect.anything())
    expect(result.current.copy?.file).toBe(good)
    expect(result.current.sendable).toBeNull()
    act(() => result.current.setConfirmed(true))
    expect(result.current.sendable).toBe(good)

    // Any later change drops it again.
    act(() => result.current.setRects([]))
    expect(result.current.copy).toBeNull()
    expect(result.current.sendable).toBeNull()
    expect(result.current.confirmed).toBe(false)
  })

  it('does not start a second copy while one is being burned', async () => {
    deferredBurn()
    const { result } = await selected()
    act(() => {
      void result.current.prepare()
    })
    act(() => {
      void result.current.prepare()
    })
    expect(mocks.burn).toHaveBeenCalledTimes(1)
  })

  it('revokes a copy\'s object URL when it is replaced, with the URL made once (not inside a state updater)', async () => {
    mocks.burn.mockResolvedValueOnce(copyFile('one.png')).mockResolvedValueOnce(copyFile('two.png'))
    const { result } = await selected()
    const before = created.length // the original's preview

    await act(async () => {
      await result.current.prepare()
    })
    const first = created[before]
    expect(created).toHaveLength(before + 1)

    act(() => result.current.setRects([BOX1]))
    expect(revoked).toContain(first)
    await act(async () => {
      await result.current.prepare()
    })
    expect(created).toHaveLength(before + 2)
  })

  it('aborts the OCR scan when another image is chosen', async () => {
    const { result } = await selected()
    const signal = mocks.scan.mock.calls[0][1] as AbortSignal
    expect(signal.aborted).toBe(false)
    act(() => result.current.choose('b'))
    await waitFor(() => expect(signal.aborted).toBe(true))
    expect(mocks.scan).toHaveBeenLastCalledWith(B, expect.any(AbortSignal))
  })
})
