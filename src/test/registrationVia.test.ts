import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import apiClient from '@/api/axios'
import { initiateCheckout } from '@/api/checkoutApi'
import { checkoutLearningPath, enrollInLearningPath } from '@/api/learningPathsApi'
import { registerForCourse, registerSignedInForCourse, submitCourseRegistration } from '@/api/registrationsApi'
import { normalizeViaCode, rememberedViaCode, rememberViaFromVisit, viaCodeFromSearch } from '@/utils/registrationSource'

/**
 * «مصدر رابط التسجيل» on the public side: the claim of a program (`?via=CODE`, first-touch, see registrationViaClaim.test.ts) goes as
 * `source_code` + `source_seen_at` with that program's own register / checkout / enroll call, never another program's, and stays stored
 * after the call (the server keeps the earliest valid claim and fixes the source at completion — tested there).
 */

vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), defaults: { baseURL: '/api' } } }))
const post = vi.mocked(apiClient.post)

const T0 = Date.UTC(2027, 0, 10, 9, 0, 0)
const SEEN = new Date(T0).toISOString()
const BASE = { full_name: 'سارة', phone: '+31600000000', email: 's@example.test', city: 'Amsterdam', gender: 'female', notes: '' }
const axiosError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } })

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  post.mockReset()
  vi.useFakeTimers()
  vi.setSystemTime(T0)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('reading ?via=', () => {
  it('accepts only the server code shape (4–16 letters or digits, case-insensitive)', () => {
    expect(viaCodeFromSearch('?via=Ab12cd')).toBe('ab12cd')
    expect(viaCodeFromSearch('?src=wa&via=k9x2m4')).toBe('k9x2m4')
    expect(viaCodeFromSearch('?via=ab')).toBeNull()
    expect(viaCodeFromSearch('?via=<script>')).toBeNull()
    expect(viaCodeFromSearch('?via=')).toBeNull()
    expect(viaCodeFromSearch('')).toBeNull()
    expect(normalizeViaCode('x'.repeat(17))).toBeNull()
    expect(normalizeViaCode(42)).toBeNull()
  })
})

describe('course registration and checkout send the claim of the same course only', () => {
  it('a free registration sends it, and it stays stored', async () => {
    rememberViaFromVisit('course', 12, '?via=wa12code')
    rememberViaFromVisit('course', 99, '?via=other999')
    post.mockResolvedValueOnce({ status: 201, data: { data: { id: 5, checkout_url: null } } })

    await registerForCourse(12, BASE)

    expect(post).toHaveBeenCalledWith('/courses/12/register', expect.objectContaining({ source_code: 'wa12code', source_seen_at: SEEN }), expect.anything())
    expect(rememberedViaCode('course', 12)).toBe('wa12code')
    expect(rememberedViaCode('course', 99)).toBe('other999')
  })

  it('a course with no stored claim sends none, even when another program has one', async () => {
    rememberViaFromVisit('course', 99, '?via=other999')
    post.mockResolvedValueOnce({ status: 201, data: { data: { id: 6, checkout_url: null } } })

    await registerForCourse(12, BASE)

    const body = post.mock.calls[0][1] as Record<string, unknown>
    expect(body).not.toHaveProperty('source_code')
    expect(body).not.toHaveProperty('source_seen_at')
  })

  it('the legacy POST /register (with course_id) carries it too', async () => {
    rememberViaFromVisit('course', 12, '?via=wa12code')
    post.mockRejectedValueOnce(axiosError(404))
    post.mockResolvedValueOnce({ status: 201, data: { data: { id: 7 } } })

    await submitCourseRegistration({ course_id: 12, ...BASE })

    expect(post).toHaveBeenLastCalledWith('/register', expect.objectContaining({ course_id: 12, source_code: 'wa12code', source_seen_at: SEEN }), expect.anything())
  })

  it('register then checkout (paid, then a free coupon retry) all send the same first claim', async () => {
    rememberViaFromVisit('course', 12, '?via=wa12code')
    post.mockResolvedValueOnce({ status: 201, data: { data: { id: 5, checkout_url: 'https://checkout.stripe.test/x' } } })
    await registerForCourse(12, BASE)

    // a later link for the same course (another platform) does not replace the first
    vi.setSystemTime(T0 + 60_000)
    rememberViaFromVisit('course', 12, '?via=ig12code')

    post.mockResolvedValueOnce({ data: { success: true, checkout_url: 'https://checkout.stripe.test/y', free: false } })
    await initiateCheckout(12)
    expect(post).toHaveBeenLastCalledWith('/courses/12/checkout', expect.objectContaining({ source_code: 'wa12code', source_seen_at: SEEN }), { skipErrorToast: true })

    post.mockResolvedValueOnce({ data: { success: true, checkout_url: null, free: true } })
    await initiateCheckout(12, 'FREE100')
    expect(post).toHaveBeenLastCalledWith(
      '/courses/12/checkout',
      expect.objectContaining({ coupon_code: 'FREE100', source_code: 'wa12code', source_seen_at: SEEN }),
      { skipErrorToast: true },
    )
    expect(rememberedViaCode('course', 12)).toBe('wa12code')
  })

  it('a checkout without any claim or coupon sends no body', async () => {
    post.mockResolvedValueOnce({ data: { success: true, checkout_url: 'https://checkout.stripe.test/z', free: false } })
    await initiateCheckout(12)
    expect(post).toHaveBeenLastCalledWith('/courses/12/checkout', undefined, { skipErrorToast: true })
  })

  it('the signed-in quick registration sends it, and «already registered» (409) keeps it', async () => {
    rememberViaFromVisit('course', 3, '?via=tt33code')
    post.mockRejectedValueOnce(Object.assign(axiosError(409), { response: { status: 409, data: {} } }))

    const result = await registerSignedInForCourse(3, 'share_link')

    expect(result.alreadyRegistered).toBe(true)
    expect(post).toHaveBeenCalledWith('/courses/3/register', { source: 'share_link', source_code: 'tt33code', source_seen_at: SEEN }, expect.anything())
    expect(rememberedViaCode('course', 3)).toBe('tt33code')
  })
})

describe('learning path enrol and checkout send the claim of the same path only', () => {
  it('a free enrolment sends the claim stored for that path id, and it stays stored', async () => {
    rememberViaFromVisit('path', 4, '?via=ig44code')
    rememberViaFromVisit('path', 5, '?via=ig55code')
    post.mockResolvedValueOnce({ data: { success: true } })

    await enrollInLearningPath('data-path', 4)

    expect(post).toHaveBeenCalledWith('/learning-paths/data-path/enroll', { source_code: 'ig44code', source_seen_at: SEEN }, { skipErrorToast: true })
    expect(rememberedViaCode('path', 4)).toBe('ig44code')
    expect(rememberedViaCode('path', 5)).toBe('ig55code')
  })

  it('a course claim with the same id is never sent for a path', async () => {
    rememberViaFromVisit('course', 4, '?via=course44')
    post.mockResolvedValueOnce({ data: { success: true } })

    await enrollInLearningPath('data-path', 4)

    expect(post).toHaveBeenCalledWith('/learning-paths/data-path/enroll', {}, { skipErrorToast: true })
  })

  it('without the path id nothing is sent (a code is never guessed from another program)', async () => {
    rememberViaFromVisit('path', 4, '?via=ig44code')
    post.mockResolvedValueOnce({ data: { success: true } })

    await enrollInLearningPath('data-path')

    expect(post).toHaveBeenCalledWith('/learning-paths/data-path/enroll', {}, { skipErrorToast: true })
  })

  it('«already enrolled» (409) answers enrolled and keeps the claim', async () => {
    rememberViaFromVisit('path', 4, '?via=ig44code')
    post.mockRejectedValueOnce({ response: { status: 409, data: { message: 'مسجل' } } })

    await expect(enrollInLearningPath('data-path', 4)).resolves.toEqual({ success: false, enrolled: true, message: 'مسجل' })
    expect(rememberedViaCode('path', 4)).toBe('ig44code')
  })

  it('a paid path checkout sends it and keeps it (a cancelled payment retried still carries it)', async () => {
    rememberViaFromVisit('path', 4, '?via=ig44code')
    post.mockResolvedValueOnce({ data: { success: true, checkout_url: 'https://checkout.stripe.test/p' } })

    await checkoutLearningPath('data-path', 4)

    expect(post).toHaveBeenCalledWith('/learning-paths/data-path/checkout', { source_code: 'ig44code', source_seen_at: SEEN }, { skipErrorToast: true })
    expect(rememberedViaCode('path', 4)).toBe('ig44code')
  })
})
