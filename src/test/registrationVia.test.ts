import { beforeEach, describe, expect, it, vi } from 'vitest'
import apiClient from '@/api/axios'
import { initiateCheckout } from '@/api/checkoutApi'
import { checkoutLearningPath, enrollInLearningPath } from '@/api/learningPathsApi'
import { registerForCourse, registerSignedInForCourse } from '@/api/registrationsApi'
import {
  forgetViaCode,
  normalizeViaCode,
  rememberedViaCode,
  rememberViaFromVisit,
  viaCodeFromSearch,
  withViaSourceCode,
} from '@/utils/registrationSource'

/**
 * «مصدر رابط التسجيل» on the public side: `?via=CODE` on a program / path page is remembered for THAT item (this tab only), sent as
 * `source_code` by the item's own register / checkout / enroll call, never for another item, and forgotten once the registration is
 * active. Whether the code really belongs to the item and when it becomes the registration's source is the backend's (tested there).
 */

vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), defaults: { baseURL: '/api' } } }))
const post = vi.mocked(apiClient.post)

const BASE = { full_name: 'سارة', phone: '+31600000000', email: 's@example.test', city: 'Amsterdam', gender: 'female', notes: '' }

beforeEach(() => {
  sessionStorage.clear()
  post.mockReset()
})

describe('reading and remembering ?via=', () => {
  it('accepts only the server code shape (4–16 letters or digits, case-insensitive)', () => {
    expect(viaCodeFromSearch('?via=Ab12cd')).toBe('ab12cd')
    expect(viaCodeFromSearch('?src=wa&via=k9x2m4')).toBe('k9x2m4')
    expect(viaCodeFromSearch('?via=ab')).toBeNull()
    expect(viaCodeFromSearch('?via=<script>')).toBeNull()
    expect(viaCodeFromSearch('?via=')).toBeNull()
    expect(viaCodeFromSearch('')).toBeNull()
    expect(normalizeViaCode('x'.repeat(17))).toBeNull()
  })

  it('remembers the code per item: a course id and a path id never share it', () => {
    rememberViaFromVisit('course', 12, '?via=wa12code')
    expect(rememberedViaCode('course', 12)).toBe('wa12code')
    expect(rememberedViaCode('course', 13)).toBeNull()
    expect(rememberedViaCode('path', 12)).toBeNull()
  })

  it('a later visit without ?via keeps the code (the login / sign-up detour and the Stripe return drop the query)', () => {
    rememberViaFromVisit('path', 4, '?via=ig44code')
    rememberViaFromVisit('path', 4, '')
    rememberViaFromVisit('path', 4, '?payment=cancelled')
    expect(rememberedViaCode('path', 4)).toBe('ig44code')
    rememberViaFromVisit('path', 4, '?via=tg55code')
    expect(rememberedViaCode('path', 4)).toBe('tg55code')
    forgetViaCode('path', 4)
    expect(rememberedViaCode('path', 4)).toBeNull()
  })

  it('withViaSourceCode adds the code of THIS item only and keeps an explicit one', () => {
    rememberViaFromVisit('course', 7, '?via=li77code')
    expect(withViaSourceCode('course', 7, { a: 1 })).toEqual({ a: 1, source_code: 'li77code' })
    expect(withViaSourceCode('course', 8, { a: 1 })).toEqual({ a: 1 })
    expect(withViaSourceCode('course', 7, { source_code: 'mine1234' })).toEqual({ source_code: 'mine1234' })
    expect(withViaSourceCode('course', undefined, {})).toEqual({})
  })
})

describe('course registration and checkout send source_code for the same course only', () => {
  it('a free registration sends the code of this course and forgets it once done', async () => {
    rememberViaFromVisit('course', 12, '?via=wa12code')
    rememberViaFromVisit('course', 99, '?via=other999')
    post.mockResolvedValueOnce({ status: 201, data: { data: { id: 5, checkout_url: null } } })

    await registerForCourse(12, BASE)

    expect(post).toHaveBeenCalledWith('/courses/12/register', expect.objectContaining({ source_code: 'wa12code' }), expect.anything())
    expect(rememberedViaCode('course', 12)).toBeNull()
    expect(rememberedViaCode('course', 99)).toBe('other999')
  })

  it('a course with no remembered code sends none, even when another item has one', async () => {
    rememberViaFromVisit('course', 99, '?via=other999')
    post.mockResolvedValueOnce({ status: 201, data: { data: { id: 6, checkout_url: null } } })

    await registerForCourse(12, BASE)

    const body = post.mock.calls[0][1] as Record<string, unknown>
    expect(body).not.toHaveProperty('source_code')
  })

  it('a paid registration keeps the code for the checkout; the checkout sends it and keeps it until the payment is done', async () => {
    rememberViaFromVisit('course', 12, '?via=wa12code')
    post.mockResolvedValueOnce({ status: 201, data: { data: { id: 5, checkout_url: 'https://checkout.stripe.test/x' } } })
    await registerForCourse(12, BASE)
    expect(rememberedViaCode('course', 12)).toBe('wa12code')

    post.mockResolvedValueOnce({ data: { success: true, checkout_url: 'https://checkout.stripe.test/y', free: false } })
    await initiateCheckout(12)
    expect(post).toHaveBeenLastCalledWith('/courses/12/checkout', expect.objectContaining({ source_code: 'wa12code' }), { skipErrorToast: true })
    expect(rememberedViaCode('course', 12)).toBe('wa12code')

    post.mockResolvedValueOnce({ data: { success: true, checkout_url: null, free: true } })
    await initiateCheckout(12, 'FREE100')
    expect(post).toHaveBeenLastCalledWith(
      '/courses/12/checkout',
      expect.objectContaining({ coupon_code: 'FREE100', source_code: 'wa12code' }),
      { skipErrorToast: true },
    )
    expect(rememberedViaCode('course', 12)).toBeNull()
  })

  it('the signed-in quick registration sends it too, and «already registered» (409) forgets it', async () => {
    rememberViaFromVisit('course', 3, '?via=tt33code')
    post.mockRejectedValueOnce(Object.assign(new Error('conflict'), { isAxiosError: true, response: { status: 409, data: {} } }))

    const result = await registerSignedInForCourse(3, 'share_link')

    expect(result.alreadyRegistered).toBe(true)
    expect(post).toHaveBeenCalledWith('/courses/3/register', { source: 'share_link', source_code: 'tt33code' }, expect.anything())
    expect(rememberedViaCode('course', 3)).toBeNull()
  })
})

describe('learning path enrol and checkout send source_code for the same path only', () => {
  it('a free enrolment sends the code remembered for that path id and forgets it', async () => {
    rememberViaFromVisit('path', 4, '?via=ig44code')
    rememberViaFromVisit('path', 5, '?via=ig55code')
    post.mockResolvedValueOnce({ data: { success: true } })

    await enrollInLearningPath('data-path', 4)

    expect(post).toHaveBeenCalledWith('/learning-paths/data-path/enroll', { source_code: 'ig44code' }, { skipErrorToast: true })
    expect(rememberedViaCode('path', 4)).toBeNull()
    expect(rememberedViaCode('path', 5)).toBe('ig55code')
  })

  it('without the path id nothing is sent (a code is never guessed from another item)', async () => {
    rememberViaFromVisit('path', 4, '?via=ig44code')
    post.mockResolvedValueOnce({ data: { success: true } })

    await enrollInLearningPath('data-path')

    expect(post).toHaveBeenCalledWith('/learning-paths/data-path/enroll', {}, { skipErrorToast: true })
    expect(rememberedViaCode('path', 4)).toBe('ig44code')
  })

  it('a paid path checkout sends it and keeps it (a cancelled payment retried still carries it)', async () => {
    rememberViaFromVisit('path', 4, '?via=ig44code')
    post.mockResolvedValueOnce({ data: { success: true, checkout_url: 'https://checkout.stripe.test/p' } })

    await checkoutLearningPath('data-path', 4)

    expect(post).toHaveBeenCalledWith('/learning-paths/data-path/checkout', { source_code: 'ig44code' }, { skipErrorToast: true })
    expect(rememberedViaCode('path', 4)).toBe('ig44code')
  })
})
