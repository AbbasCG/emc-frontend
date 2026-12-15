import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

/**
 * The automatic text-only ticket suggestion (useAutoTicketDraft): when it asks, what it sends, and how it stays quiet
 * (no repeats, abort on edit, stale replies dropped, throttling honoured). The form integration is in
 * aiDraftAutoTicketForm.test.tsx.
 */

const mocks = vi.hoisted(() => ({ request: vi.fn() }))

vi.mock('@/api/aiDraftApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/aiDraftApi')>()

  return { ...real, requestAiDraft: mocks.request }
})

import { AiDraftError, type AiDraftResult } from '@/api/aiDraftApi'
import {
  AUTO_DRAFT_DEBOUNCE_MS,
  AUTO_DRAFT_MIN_CHARS,
  AUTO_DRAFT_NOTES,
  meaningfulLength,
  normalizeDraftText,
  useAutoTicketDraft,
} from '@/components/aiDraft/useAutoTicketDraft'

const LONG_A = 'عند رفع صورة في صفحة طلب الورشة تظهر رسالة خطأ ولا يكتمل الرفع أبدًا مهما حاولت'
const LONG_B = 'لا يمكن تسجيل الدخول من الجوال بعد تغيير كلمة المرور وتظهر صفحة بيضاء فارغة دائمًا'
const LONG_C = 'زر حفظ الملف الشخصي لا يستجيب عند تعديل رقم الجوال ولا تظهر أي رسالة توضح السبب'

const result = (title: string): AiDraftResult => ({
  kind: 'ticket',
  draft: { title, problemDescription: 'وصف', expectedBehavior: 'متوقع', acceptanceCriteria: ['معيار'], stepsToReproduce: null },
  needsConfirmation: [],
})

type Deferred = { resolve: (v: AiDraftResult) => void; reject: (e: unknown) => void; signal: AbortSignal }

/** Each call returns a promise the test settles by hand, and records the signal it was given. */
function deferredCalls(): Deferred[] {
  const calls: Deferred[] = []
  mocks.request.mockImplementation((_kind: string, _req: unknown, signal: AbortSignal) =>
    new Promise<AiDraftResult>((resolve, reject) => calls.push({ resolve, reject, signal })),
  )

  return calls
}

const flush = () => act(async () => {
  for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0)
})

/** The request goes through a dynamic import, which can take a little real time under a loaded test run. */
const requested = async (n: number) => {
  await vi.waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(n))
  await flush()
}

const setup = (enabled = true) =>
  renderHook(() => useAutoTicketDraft({ enabled, category: 'OLD_ISSUE', maxTextChars: 4000 }))

beforeEach(() => {
  vi.useFakeTimers()
  mocks.request.mockReset()
  mocks.request.mockResolvedValue(result('عنوان مقترح'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('helpers', () => {
  it('normalises whitespace and counts letters / digits only', () => {
    expect(normalizeDraftText('  نص \n\n  آخر\t ')).toBe('نص آخر')
    expect(meaningfulLength('أ ب، ج! 12')).toBe(5)
    expect(meaningfulLength(LONG_A)).toBeGreaterThanOrEqual(AUTO_DRAFT_MIN_CHARS)
  })
})

describe('useAutoTicketDraft', () => {
  it('debounces: one request after the user stops typing, text only', async () => {
    const { result: hook } = setup()
    act(() => hook.current.handleChange(LONG_A.slice(0, 60)))
    act(() => vi.advanceTimersByTime(800))
    act(() => hook.current.handleChange(LONG_A))
    act(() => vi.advanceTimersByTime(AUTO_DRAFT_DEBOUNCE_MS - 1))
    await flush()
    expect(mocks.request).not.toHaveBeenCalled()

    act(() => vi.advanceTimersByTime(1))
    await requested(1)
    const [kind, req] = mocks.request.mock.calls[0]
    expect(kind).toBe('ticket')
    expect(req).toEqual({ text: LONG_A, category: 'OLD_ISSUE' })
    expect('image' in req).toBe(false)
    expect(hook.current.suggestion?.draft.title).toBe('عنوان مقترح')

    act(() => vi.advanceTimersByTime(10_000))
    await requested(1)
  })

  it('does not ask for short text, on timer or on blur', async () => {
    const { result: hook } = setup()
    act(() => hook.current.handleChange('الصفحة لا تعمل عندي'))
    act(() => vi.advanceTimersByTime(5000))
    act(() => hook.current.handleBlur())
    await flush()
    expect(mocks.request).not.toHaveBeenCalled()
  })

  it('does nothing while the feature is off for the user', async () => {
    const { result: hook } = setup(false)
    act(() => hook.current.handleChange(LONG_A))
    act(() => vi.advanceTimersByTime(5000))
    act(() => hook.current.handleBlur())
    await flush()
    expect(mocks.request).not.toHaveBeenCalled()
  })

  it('never re-sends the same text (whitespace differences included)', async () => {
    const { result: hook } = setup()
    act(() => hook.current.handleChange(LONG_A))
    act(() => vi.advanceTimersByTime(AUTO_DRAFT_DEBOUNCE_MS))
    await requested(1)

    act(() => hook.current.handleChange(`  ${LONG_A.replace(/ /g, '   ')}\n\n`))
    act(() => vi.advanceTimersByTime(AUTO_DRAFT_DEBOUNCE_MS))
    act(() => hook.current.handleBlur())
    await requested(1)
  })

  it('blur asks at once instead of waiting, and the timer does not ask again', async () => {
    const { result: hook } = setup()
    act(() => hook.current.handleChange(LONG_A))
    act(() => hook.current.handleBlur())
    await requested(1)

    act(() => vi.advanceTimersByTime(AUTO_DRAFT_DEBOUNCE_MS * 2))
    await requested(1)
  })

  it('an edit while a request is pending aborts it, and its late reply is ignored', async () => {
    const calls = deferredCalls()
    const { result: hook } = setup()
    act(() => hook.current.handleChange(LONG_A))
    act(() => vi.advanceTimersByTime(AUTO_DRAFT_DEBOUNCE_MS))
    await requested(1)
    expect(calls).toHaveLength(1)
    expect(hook.current.pending).toBe(true)

    act(() => hook.current.handleChange(LONG_B))
    expect(calls[0].signal.aborted).toBe(true)

    // The server answers the old text anyway: dropped.
    await act(async () => calls[0].resolve(result('قديم')))
    await flush()
    expect(hook.current.suggestion).toBeNull()

    act(() => vi.advanceTimersByTime(AUTO_DRAFT_DEBOUNCE_MS))
    await requested(2)
    expect(calls).toHaveLength(2)
    expect(mocks.request.mock.calls[1][1]).toEqual({ text: LONG_B, category: 'OLD_ISSUE' })
    await act(async () => calls[1].resolve(result('جديد')))
    await flush()
    expect(hook.current.suggestion?.draft.title).toBe('جديد')
    expect(hook.current.pending).toBe(false)
  })

  it('a 429 pauses auto requests for the returned wait, with a quiet note', async () => {
    mocks.request.mockRejectedValueOnce(new AiDraftError('ai_draft_throttled', 429, undefined, 30))
    const { result: hook } = setup()
    act(() => hook.current.handleChange(LONG_A))
    act(() => vi.advanceTimersByTime(AUTO_DRAFT_DEBOUNCE_MS))
    await requested(1)
    expect(hook.current.note).toBe(AUTO_DRAFT_NOTES.throttled)
    expect(hook.current.suggestion).toBeNull()

    act(() => hook.current.handleChange(LONG_B))
    act(() => vi.advanceTimersByTime(AUTO_DRAFT_DEBOUNCE_MS))
    act(() => hook.current.handleBlur())
    await requested(1)

    act(() => vi.advanceTimersByTime(30_000))
    act(() => hook.current.handleChange(LONG_C))
    act(() => vi.advanceTimersByTime(AUTO_DRAFT_DEBOUNCE_MS))
    await requested(2)
    expect(hook.current.note).toBeNull()
  })

  it('a disabled answer stops auto requests for this form', async () => {
    mocks.request.mockRejectedValueOnce(new AiDraftError('ai_draft_disabled', 403))
    const { result: hook } = setup()
    act(() => hook.current.handleChange(LONG_A))
    act(() => hook.current.handleBlur())
    await requested(1)
    expect(hook.current.note).toBe(AUTO_DRAFT_NOTES.unavailable)

    act(() => vi.advanceTimersByTime(120_000))
    act(() => hook.current.handleChange(LONG_B))
    act(() => hook.current.handleBlur())
    await requested(1)
  })

  it('text the form wrote itself (an accepted suggestion) is not sent back', async () => {
    const { result: hook } = setup()
    act(() => hook.current.markApplied(LONG_B))
    act(() => hook.current.handleBlur())
    act(() => vi.advanceTimersByTime(5000))
    await flush()
    expect(mocks.request).not.toHaveBeenCalled()
  })
})
