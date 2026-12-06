import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const post = vi.hoisted(() => vi.fn())
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post } }))

import { ENGAGE_TIMEOUT_MS, reportSuggestionEngaged } from '@/api/studentProgramJoinApi'

beforeEach(() => {
  post.mockReset()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('reportSuggestionEngaged', () => {
  it('POSTs the cta quietly to the engage endpoint', async () => {
    post.mockResolvedValue({ status: 204, data: '' })
    await reportSuggestionEngaged(12, 'details_and_register')
    expect(post).toHaveBeenCalledWith(
      '/student/workshop-suggestions/12/engage',
      { cta: 'details_and_register' },
      expect.objectContaining({ skipErrorToast: true, signal: expect.any(AbortSignal) }),
    )
  })

  it('sends only the actions the endpoint accepts (`request` is not one)', async () => {
    await reportSuggestionEngaged(12, 'request')
    expect(post).not.toHaveBeenCalled()
  })

  it('never rejects when the report fails', async () => {
    post.mockRejectedValue(new Error('500'))
    await expect(reportSuggestionEngaged(12, 'pay')).resolves.toBeUndefined()
  })

  it('gives up after the short timeout (aborts the request) so the action is never held longer', async () => {
    vi.useFakeTimers()
    let signal: AbortSignal | undefined
    post.mockImplementation(
      (_url: string, _body: unknown, config: { signal: AbortSignal }) =>
        new Promise((_res, rej) => {
          signal = config.signal
          config.signal.addEventListener('abort', () => rej(new Error('aborted')))
        }),
    )
    let done = false
    const p = reportSuggestionEngaged(12, 'register_and_join').then(() => {
      done = true
    })
    await vi.advanceTimersByTimeAsync(ENGAGE_TIMEOUT_MS - 1)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await p
    expect(done).toBe(true)
    expect(signal?.aborted).toBe(true)
  })

  it('the click never waits past the timeout even when the request never settles (e.g. still held by an interceptor)', async () => {
    vi.useFakeTimers()
    post.mockImplementation(() => new Promise(() => {})) // ignores the abort signal entirely
    let done = false
    const p = reportSuggestionEngaged(12, 'pay').then(() => {
      done = true
    })
    await vi.advanceTimersByTimeAsync(ENGAGE_TIMEOUT_MS)
    await p
    expect(done).toBe(true)
  })
})
