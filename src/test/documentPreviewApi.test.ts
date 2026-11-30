import { beforeEach, describe, expect, it, vi } from 'vitest'
import apiClient from '@/api/axios'
import { AttachmentPreviewError, fetchDocumentPreviewBlob } from '@/api/assignmentAttachmentsApi'

/**
 * Asking for the preview of a Word file: 200 + the PDF when it is ready, 202 while the server prepares it (ask again), 422 / 503 + JSON
 * when it can never be previewed. Waiting is cancelable and bounded.
 */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>
const URL_OK = '/api/submissions/1/files/7/preview'
const pdf = () => new Blob(['%PDF-1.4'], { type: 'application/pdf' })
const answer = (status: number, data: Blob = new Blob(['{}']), headers: Record<string, string> = {}) => ({ status, data, headers })
const failed = (status: number, body: unknown) => Object.assign(new Error('failed'), { response: { status, data: new Blob([typeof body === 'string' ? body : JSON.stringify(body)]) } })
const fast = { delayMs: () => 1 }

beforeEach(() => {
  vi.clearAllMocks()
  Blob.prototype.text ??= function (this: Blob) {
    return new Promise<string>((resolve) => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result))
      r.readAsText(this)
    })
  }
})

describe('fetchDocumentPreviewBlob', () => {
  it('returns the PDF at once when it is ready, asking the authorized endpoint with the bearer-token client', async () => {
    get.mockResolvedValueOnce(answer(200, pdf()))

    const { blob } = await fetchDocumentPreviewBlob(URL_OK)

    expect(blob.size).toBeGreaterThan(0)
    expect(get).toHaveBeenCalledTimes(1)
    // the client's base URL already ends with /api, so the request path drops that prefix (same as every other attachment request)
    expect(get).toHaveBeenCalledWith('/submissions/1/files/7/preview', expect.objectContaining({ responseType: 'blob', skipErrorToast: true }))
  })

  it('keeps asking while the server says «preparing», tells the caller each time, then returns the PDF', async () => {
    get.mockResolvedValueOnce(answer(202)).mockResolvedValueOnce(answer(202, undefined, { 'retry-after': '2' })).mockResolvedValueOnce(answer(200, pdf()))
    const onPreparing = vi.fn()

    const { blob } = await fetchDocumentPreviewBlob(URL_OK, undefined, { ...fast, onPreparing })

    expect(get).toHaveBeenCalledTimes(3)
    expect(onPreparing).toHaveBeenCalledTimes(2)
    expect(blob.type).toBe('application/pdf')
  })

  it('reads the server\'s Retry-After (in ms) for the pause, and has no hint when the header is missing or unusable', async () => {
    get
      .mockResolvedValueOnce(answer(202, undefined, { 'retry-after': '3' }))
      .mockResolvedValueOnce(answer(202))
      .mockResolvedValueOnce(answer(202, undefined, { 'retry-after': 'soon' }))
      .mockResolvedValueOnce(answer(200, pdf()))
    const hints: Array<[number, number | null]> = []

    await fetchDocumentPreviewBlob(URL_OK, undefined, {
      delayMs: (attempt, hint) => {
        hints.push([attempt, hint])

        return 1
      },
    })

    expect(hints).toEqual([[0, 3000], [1, null], [2, null]])
  })

  it('gives up at once when it is told not to wait at all', async () => {
    get.mockResolvedValue(answer(202))

    await expect(fetchDocumentPreviewBlob(URL_OK, undefined, { ...fast, maxWaitMs: 0 })).rejects.toMatchObject({ failure: 'timeout' })
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('gives up with «timeout» when the preparation outlasts the patience, instead of waiting forever', async () => {
    get.mockResolvedValue(answer(202))

    await expect(fetchDocumentPreviewBlob(URL_OK, undefined, { ...fast, maxWaitMs: 30 })).rejects.toMatchObject({ failure: 'timeout' })
    expect(get.mock.calls.length).toBeGreaterThan(1)
  })

  it('stops asking as soon as the caller aborts (the window moved to another file)', async () => {
    get.mockResolvedValue(answer(202))
    const controller = new AbortController()
    const run = fetchDocumentPreviewBlob(URL_OK, controller.signal, { delayMs: () => 50, onPreparing: () => controller.abort() })

    await expect(run).rejects.toMatchObject({ name: 'AbortError' })
    const calls = get.mock.calls.length
    await new Promise((r) => setTimeout(r, 120))
    expect(get.mock.calls.length).toBe(calls)
  })

  it('turns the server\'s 422 into «document» with its own Arabic text and whether trying again can help', async () => {
    get.mockRejectedValueOnce(failed(422, { success: false, code: 'PREVIEW_FAILED', reason: 'PASSWORD_PROTECTED', message: 'الملف محمي بكلمة مرور.', retryable: false }))

    const error = await fetchDocumentPreviewBlob(URL_OK).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(AttachmentPreviewError)
    expect(error).toMatchObject({ failure: 'document', detail: { message: 'الملف محمي بكلمة مرور.', retryable: false } })
  })

  it('turns 503 into «unavailable» (no converter on the server), retryable as the server says', async () => {
    get.mockRejectedValueOnce(failed(503, { success: false, code: 'PREVIEW_FAILED', reason: 'UNAVAILABLE', message: 'معاينة ملفات Word غير متاحة حاليًا.', retryable: true }))

    await expect(fetchDocumentPreviewBlob(URL_OK)).rejects.toMatchObject({ failure: 'unavailable', detail: { retryable: true } })
  })

  it('does not present a 200 that is not a PDF (an error page from a proxy) as the document', async () => {
    get.mockResolvedValueOnce(answer(200, new Blob(['<html>oops</html>'], { type: 'text/html' }), { 'content-type': 'text/html; charset=utf-8' }))

    await expect(fetchDocumentPreviewBlob(URL_OK)).rejects.toMatchObject({ failure: 'network' })

    get.mockResolvedValueOnce(answer(200, pdf(), { 'content-type': 'application/pdf' }))
    await expect(fetchDocumentPreviewBlob(URL_OK)).resolves.toBeTruthy()
  })

  it('does not trust a 422 / 503 that is not the preview\'s own JSON: it is an ordinary failure', async () => {
    get.mockRejectedValueOnce(failed(503, '<html>maintenance</html>'))
    await expect(fetchDocumentPreviewBlob(URL_OK)).rejects.toMatchObject({ failure: 'network' })

    get.mockRejectedValueOnce(failed(422, { message: 'validation' }))
    await expect(fetchDocumentPreviewBlob(URL_OK)).rejects.toMatchObject({ failure: 'network' })
  })

  it.each([
    [401, 'session'],
    [403, 'forbidden'],
    [404, 'missing'],
    [429, 'throttled'],
  ])('maps HTTP %i to «%s» like every other preview', async (status, failure) => {
    get.mockRejectedValueOnce(failed(status, { message: 'x' }))

    await expect(fetchDocumentPreviewBlob(URL_OK)).rejects.toMatchObject({ failure })
  })

  it('never sends the bearer token to another origin', async () => {
    await expect(fetchDocumentPreviewBlob('https://evil.example/preview')).rejects.toMatchObject({ failure: 'forbidden' })
    expect(get).not.toHaveBeenCalled()
  })
})
