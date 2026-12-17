import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import apiClient from '@/api/axios'
import {
  captureViaVisit,
  normalizeSourceClaimsResult,
  resetSentSourceClaims,
  sendSourceClaims,
  shareStoredSourceClaims,
} from '@/api/sourceClaimsApi'
import { rememberedViaCode, rememberViaFromVisit, viaCandidates, viaClaimWindowDays } from '@/utils/registrationSource'

/**
 * POST /marketing/source-claims (contract §2): the stored claims follow a signed-in account (after login / sign-up / verification:
 * the newest unexpired claims; a page view with ?via= by a known signed-in person: that program's stored claim). Failures never
 * surface, the call never ends the visit (`skipAuthRedirect`), and a claim is not sent twice in one page life.
 */

vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
const post = vi.mocked(apiClient.post)
const get = vi.mocked(apiClient.get)
const CONFIG = { skipErrorToast: true, skipAuthRedirect: true }

const DAY = 24 * 60 * 60 * 1000
const T0 = Date.UTC(2027, 0, 10, 9, 0, 0)
const iso = (ms: number) => new Date(ms).toISOString()

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  post.mockReset()
  get.mockReset()
  resetSentSourceClaims()
  vi.useFakeTimers()
  vi.setSystemTime(T0)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('sharing the stored claims', () => {
  it('sends every unexpired claim, newest first, in the contract shape, never redirecting on 401', async () => {
    vi.setSystemTime(T0 - 40 * DAY)
    rememberViaFromVisit('course', 1, '?via=expired1')
    vi.setSystemTime(T0 - 5 * DAY)
    rememberViaFromVisit('course', 12, '?via=course12')
    vi.setSystemTime(T0 - 2 * DAY)
    rememberViaFromVisit('path', 4, '?via=path4444')
    vi.setSystemTime(T0)
    post.mockResolvedValueOnce({ data: { success: true, data: { kept: [], ignored: [] } } })

    await shareStoredSourceClaims()

    expect(post).toHaveBeenCalledWith(
      '/marketing/source-claims',
      {
        claims: [
          { item_type: 'learning_path', item_id: 4, code: 'path4444', seen_at: iso(T0 - 2 * DAY) },
          { item_type: 'course', item_id: 12, code: 'course12', seen_at: iso(T0 - 5 * DAY) },
        ],
      },
      CONFIG,
    )
  })

  it('nothing stored → no request', async () => {
    await expect(shareStoredSourceClaims()).resolves.toBeNull()
    expect(post).not.toHaveBeenCalled()
  })

  it('at most 20 claims are sent: the NEWEST 20', async () => {
    for (let id = 1; id <= 25; id++) {
      vi.setSystemTime(T0 - (30 - id) * 60_000)
      rememberViaFromVisit('course', id, `?via=code${String(id).padStart(4, '0')}`)
    }
    vi.setSystemTime(T0)
    post.mockResolvedValueOnce({ data: { success: true, data: {} } })

    await shareStoredSourceClaims()

    const sent = (post.mock.calls[0][1] as { claims: Array<{ item_id: number }> }).claims
    expect(sent).toHaveLength(20)
    expect(sent.map((c) => c.item_id).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 6))
  })

  it('a claim already sent is not sent again (effects that rerun, StrictMode); a failed send may be retried', async () => {
    rememberViaFromVisit('course', 12, '?via=course12')
    post.mockResolvedValue({ data: { success: true, data: {} } })
    await Promise.all([shareStoredSourceClaims(), shareStoredSourceClaims()])
    expect(post).toHaveBeenCalledTimes(1)

    resetSentSourceClaims() // signing out
    post.mockReset()
    post.mockRejectedValueOnce(new Error('Network Error'))
    await shareStoredSourceClaims()
    post.mockResolvedValueOnce({ data: { success: true, data: {} } })
    await shareStoredSourceClaims()
    expect(post).toHaveBeenCalledTimes(2)
  })

  it('every failure (401, 403 while impersonating, 429, network) is swallowed and the claims stay stored', async () => {
    rememberViaFromVisit('course', 12, '?via=course12')
    for (const status of [401, 403, 429]) {
      post.mockRejectedValueOnce(Object.assign(new Error('x'), { isAxiosError: true, response: { status, data: {} } }))
      await expect(shareStoredSourceClaims()).resolves.toBeNull()
    }
    post.mockRejectedValueOnce(new Error('Network Error'))
    await expect(sendSourceClaims([{ itemType: 'course', itemId: 12, code: 'course12', seenAt: iso(T0) }])).resolves.toBeNull()
    expect(rememberedViaCode('course', 12)).toBe('course12')
  })

  it('reads the answer defensively', () => {
    expect(
      normalizeSourceClaimsResult({
        success: true,
        data: {
          kept: [
            { index: 2, item_type: 'course', item_id: 12, claimed_at: '2027-01-08T09:00:00Z', result: 'recorded' },
            { index: null, item_type: 'learning_path', item_id: '4', claimed_at: null, result: 'something' },
            { item_type: 'event', item_id: 1 },
            { item_type: 'course', item_id: 0 },
          ],
          ignored: [{ index: 0, reason: 'not_earliest' }, { index: 1, reason: 'expired' }, { index: 3, reason: 'weird' }, { index: -1 }, 'x'],
        },
        meta: { attribution_window_days: 14 },
      }),
    ).toEqual({
      kept: [
        { index: 2, itemType: 'course', itemId: 12, claimedAt: '2027-01-08T09:00:00Z', result: 'recorded' },
        { index: null, itemType: 'learning_path', itemId: 4, claimedAt: null, result: null },
      ],
      ignored: [{ index: 0, reason: 'not_earliest' }, { index: 1, reason: 'expired' }, { index: 3, reason: null }],
      windowDays: 14,
    })
    expect(normalizeSourceClaimsResult(null)).toEqual({ kept: [], ignored: [], windowDays: null })
    expect(normalizeSourceClaimsResult({ meta: { attribution_window_days: 900 } }).windowDays).toBeNull()
  })
})

describe('several candidates per program (contract v3)', () => {
  it('sends a program’s candidates together, earliest first; drops `invalid` / `expired`, keeps `not_earliest`; stores the window', async () => {
    rememberViaFromVisit('course', 12, '?via=unknown1')
    vi.setSystemTime(T0 + 60_000)
    rememberViaFromVisit('course', 12, '?via=valid222')
    vi.setSystemTime(T0 + 120_000)
    rememberViaFromVisit('course', 12, '?via=later333')
    post.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          kept: [{ index: 1, item_type: 'course', item_id: 12, claimed_at: iso(T0 + 60_000), result: 'recorded' }],
          ignored: [{ index: 0, reason: 'invalid' }, { index: 2, reason: 'not_earliest' }],
        },
        meta: { attribution_window_days: 10 },
      },
    })

    const result = await shareStoredSourceClaims()

    expect((post.mock.calls[0][1] as { claims: Array<{ code: string }> }).claims.map((c) => c.code)).toEqual(['unknown1', 'valid222', 'later333'])
    expect(result?.kept[0]).toMatchObject({ index: 1, result: 'recorded' })
    expect(viaCandidates('course', 12).map((c) => c.code)).toEqual(['valid222', 'later333'])
    expect(rememberedViaCode('course', 12)).toBe('valid222')
    expect(viaClaimWindowDays()).toBe(10)
  })

  it('whole programs only within the 20 limit: a program never travels without its earliest candidate', async () => {
    for (let id = 1; id <= 7; id++) {
      vi.setSystemTime(T0 + id * 60_000)
      for (const n of [1, 2, 3]) rememberViaFromVisit('course', id, `?via=c${id}n${n}xx`)
    }
    post.mockResolvedValueOnce({ data: { success: true, data: {} } })

    await shareStoredSourceClaims()

    const sent = (post.mock.calls[0][1] as { claims: Array<{ item_id: number; code: string }> }).claims
    expect(sent).toHaveLength(18)
    expect([...new Set(sent.map((c) => c.item_id))].sort()).toEqual([2, 3, 4, 5, 6, 7])
    expect(sent.filter((c) => c.item_id === 7).map((c) => c.code)).toEqual(['c7n1xx', 'c7n2xx', 'c7n3xx'])
  })
})

describe('the window comes from the public program payload', () => {
  it('a learning path, workshop or share answer stores its top-level attribution_window_days', async () => {
    const { fetchPublicLearningPath } = await import('@/api/learningPathsApi')
    const { fetchPublicWorkshopBySlug } = await import('@/api/workshopsApi.public')
    get.mockResolvedValueOnce({ data: { success: true, data: { id: 4, slug: 'test-path' }, attribution_window_days: 21 } })
    await fetchPublicLearningPath('test-path')
    expect(viaClaimWindowDays()).toBe(21)

    get.mockResolvedValueOnce({ data: { success: true, data: { id: 9, slug: 'test-workshop', title: 'ورشة تجريبية' }, attribution_window_days: 12 } })
    await fetchPublicWorkshopBySlug('test-workshop')
    expect(viaClaimWindowDays()).toBe(12)

    // an answer without the field keeps the stored window
    get.mockResolvedValueOnce({ data: { success: true, data: { id: 4, slug: 'test-path' } } })
    await fetchPublicLearningPath('test-path')
    expect(viaClaimWindowDays()).toBe(12)
  })
})

describe('a page view', () => {
  it('not (yet) known as signed in: the claim is stored, nothing is sent, even with a stale local token', () => {
    localStorage.setItem('emc_token', 'stale-token')
    captureViaVisit('course', 12, '?via=course12', false)
    expect(rememberedViaCode('course', 12)).toBe('course12')
    expect(post).not.toHaveBeenCalled()
  })

  it('signed in with ?via=: the program’s stored candidates are sent (the first one first, then the link just opened), once', () => {
    rememberViaFromVisit('course', 12, '?via=first111')
    post.mockResolvedValue({ data: { success: true, data: {} } })

    captureViaVisit('course', 12, '?via=second22', true)
    captureViaVisit('course', 12, '?via=second22', true)

    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith('/marketing/source-claims', { claims: [{ item_type: 'course', item_id: 12, code: 'first111', seen_at: iso(T0) }, { item_type: 'course', item_id: 12, code: 'second22', seen_at: iso(T0) }] }, CONFIG)
  })

  it('signed in without ?via=: nothing is sent', () => {
    rememberViaFromVisit('path', 4, '?via=path4444')
    captureViaVisit('path', 4, '?payment=cancelled', true)
    expect(post).not.toHaveBeenCalled()
  })
})
