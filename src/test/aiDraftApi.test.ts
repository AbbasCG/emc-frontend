import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))

import {
  AiDraftError,
  buildAiDraftFormData,
  fetchAiDraftStatus,
  normalizeAiDraftError,
  parseAiDraftResult,
  parseAiDraftStatus,
  type RedactedFile,
  requestAiDraft,
} from '@/api/aiDraftApi'

const refusal = (status: number, data: unknown, headers: Record<string, string> = {}) =>
  new AxiosError('x', String(status), undefined, undefined, { status, statusText: '', headers, config: { headers: new AxiosHeaders() }, data })

const noResponse = (code?: string) => new AxiosError('x', code)

beforeEach(() => {
  http.get.mockReset()
  http.post.mockReset()
})

describe('status', () => {
  it('maps the contract shape and forces both permissions off when the feature is off', () => {
    expect(
      parseAiDraftStatus({ success: true, data: { enabled: true, can: { ticket: true, task: false }, limits: { max_text_chars: 3000, max_image_bytes: 1000, accepted_mimes: ['image/png'] } } }),
    ).toEqual({ enabled: true, can: { ticket: true, task: false }, limits: { maxTextChars: 3000, maxImageBytes: 1000, acceptedMimes: ['image/png'] } })

    const off = parseAiDraftStatus({ success: true, data: { enabled: false, can: { ticket: true, task: true } } })
    expect(off.enabled).toBe(false)
    expect(off.can).toEqual({ ticket: false, task: false })
  })

  it('treats a malformed body as «not available»', () => {
    expect(parseAiDraftStatus(null).enabled).toBe(false)
    expect(parseAiDraftStatus({ data: 'x' }).can).toEqual({ ticket: false, task: false })
  })

  it('never throws: a failed call is «not available», and the call does not toast', async () => {
    http.get.mockRejectedValue(noResponse())
    const status = await fetchAiDraftStatus()
    expect(status.enabled).toBe(false)
    expect(http.get).toHaveBeenCalledWith('/v1/ai-drafts/status', expect.objectContaining({ skipErrorToast: true }))
  })
})

describe('request body', () => {
  it('a text-only request has the text and NO image field at all', () => {
    const fd = buildAiDraftFormData('ticket', { text: 'الزر لا يعمل', category: 'OLD_ISSUE', image: null })
    expect(fd.get('text')).toBe('الزر لا يعمل')
    expect(fd.get('category')).toBe('OLD_ISSUE')
    expect(fd.has('image')).toBe(false)
    expect([...fd.keys()]).toEqual(['text', 'category'])
  })

  it('a task request carries no category even if one is passed', () => {
    const fd = buildAiDraftFormData('task', { text: 'مهمة', category: 'OLD_ISSUE' })
    expect(fd.has('category')).toBe(false)
  })

  it('an image request has exactly one `image` part: the file it was given', () => {
    const redacted = new File(['REDACTED'], 'screenshot-redacted.png', { type: 'image/png' }) as RedactedFile
    const fd = buildAiDraftFormData('task', { text: 'مهمة', image: redacted })
    expect(fd.getAll('image')).toHaveLength(1)
    expect((fd.get('image') as File).name).toBe('screenshot-redacted.png')
  })

  it('posts multipart to the kind endpoint, silently, with an abort signal', async () => {
    http.post.mockResolvedValue({ data: { success: true, data: { kind: 'task', draft: { title: 'ت', requirement: 'م', deliverables: 'خ', acceptance_criteria: [] }, needs_confirmation: [] } } })
    const controller = new AbortController()
    await requestAiDraft('task', { text: 'x' }, controller.signal)
    const [url, body, config] = http.post.mock.calls[0]
    expect(url).toBe('/v1/ai-drafts/task')
    expect(body).toBeInstanceOf(FormData)
    expect(config).toMatchObject({ skipErrorToast: true, signal: controller.signal, headers: { 'Content-Type': 'multipart/form-data' } })
  })
})

describe('response', () => {
  it('maps a ticket draft and its needs_confirmation list', () => {
    const r = parseAiDraftResult('ticket', {
      success: true,
      data: {
        kind: 'ticket',
        draft: { title: ' عنوان ', problem_description: 'مشكلة', expected_behavior: 'متوقع', acceptance_criteria: ['أ', 3, ' ب '], steps_to_reproduce: null },
        needs_confirmation: ['هل الخطأ 500؟', ''],
        usage: { model: 'm', input_tokens: 1, output_tokens: 2 },
      },
    })
    expect(r.draft).toEqual({ title: 'عنوان', problemDescription: 'مشكلة', expectedBehavior: 'متوقع', acceptanceCriteria: ['أ', 'ب'], stepsToReproduce: null })
    expect(r.needsConfirmation).toEqual(['هل الخطأ 500؟'])
  })

  it.each([null, {}, { data: {} }, { data: { draft: 'x' } }, { data: { draft: { title: '', problem_description: '' } } }])('rejects an unusable body as ai_invalid_output (%#)', (body) => {
    expect(() => parseAiDraftResult('ticket', body)).toThrowError(AiDraftError)
    try {
      parseAiDraftResult('ticket', body)
    } catch (e) {
      expect((e as AiDraftError).code).toBe('ai_invalid_output')
    }
  })
})

describe('error normalisation → contract code + short Arabic message', () => {
  const cases: Array<[string, AxiosError, string]> = [
    ['disabled', refusal(403, { success: false, code: 'ai_draft_disabled', message: 'x' }), 'ai_draft_disabled'],
    ['forbidden', refusal(403, { success: false, message: 'Forbidden' }), 'forbidden'],
    ['throttled', refusal(429, { success: false, code: 'ai_draft_throttled' }, { 'retry-after': '30' }), 'ai_draft_throttled'],
    ['unavailable', refusal(502, { success: false, code: 'ai_unavailable' }), 'ai_unavailable'],
    ['invalid output', refusal(502, { success: false, code: 'ai_invalid_output' }), 'ai_invalid_output'],
    ['timeout', refusal(504, { success: false, code: 'ai_timeout' }), 'ai_timeout'],
    ['network', noResponse('ERR_NETWORK'), 'network'],
    ['client timeout', noResponse('ECONNABORTED'), 'ai_timeout'],
    ['cancelled', noResponse('ERR_CANCELED'), 'aborted'],
    ['server error', refusal(500, { message: 'SQLSTATE[HY000] secret' }), 'unknown'],
  ]

  it.each(cases)('%s', (_name, err, code) => {
    const e = normalizeAiDraftError(err)
    expect(e.code).toBe(code)
    // Always a short Arabic sentence; never the server's raw (possibly English / internal) message.
    expect(e.message).toMatch(/[؀-ۿ]/)
    expect(e.message).not.toMatch(/SQLSTATE|Forbidden/)
  })

  it('shows the wait on a 429 when the server sent Retry-After', () => {
    const e = normalizeAiDraftError(refusal(429, { code: 'ai_draft_throttled' }, { 'retry-after': '30' }))
    expect(e.retryAfter).toBe(30)
    expect(e.message).toContain('30')
  })

  it('uses the first Arabic validation message from a 422, ignoring English ones', () => {
    const e = normalizeAiDraftError(refusal(422, { success: false, errors: { text: ['The text field is required.', 'النص مطلوب.'] } }))
    expect(e.code).toBe('validation')
    expect(e.message).toBe('النص مطلوب.')
    expect(normalizeAiDraftError(refusal(422, { errors: { text: ['The text field is required.'] } })).message).toMatch(/[؀-ۿ]/)
  })

  it('requestAiDraft rejects with a normalised AiDraftError', async () => {
    http.post.mockRejectedValue(refusal(504, {}))
    await expect(requestAiDraft('ticket', { text: 'x' })).rejects.toMatchObject({ code: 'ai_timeout', name: 'AiDraftError' })
  })
})
