import { beforeEach, describe, expect, it, vi } from 'vitest'

const post = vi.hoisted(() => vi.fn())
vi.mock('@/api/axios', () => ({ default: { post, get: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))

import { registerForCourse, registerSignedInForCourse } from '@/api/registrationsApi'
import { initiateCheckout } from '@/api/checkoutApi'
import {
  rememberRegistrationSource,
  rememberRegistrationSourceFromVisit,
  rememberedRegistrationSource,
  sourceFromProgramPageSearch,
} from '@/utils/registrationSource'

beforeEach(() => {
  sessionStorage.clear()
  post.mockReset().mockResolvedValue({ status: 201, data: { data: { id: 1 } } })
})

describe('registration source', () => {
  it('reads the program page link: ?src=wa / utm_source=whatsapp → whatsapp, ?src=dashboard → dashboard_suggestion, else share_link', () => {
    expect(sourceFromProgramPageSearch('?src=wa')).toBe('whatsapp')
    expect(sourceFromProgramPageSearch('?utm_source=WhatsApp&utm_medium=x')).toBe('whatsapp')
    expect(sourceFromProgramPageSearch('?src=dashboard')).toBe('dashboard_suggestion')
    expect(sourceFromProgramPageSearch('')).toBe('share_link')
    expect(sourceFromProgramPageSearch('?ref=mail')).toBe('share_link')
  })

  it('the course registration and checkout carry the source remembered for that course; an explicit one wins', async () => {
    rememberRegistrationSource(5, 'whatsapp')
    expect(rememberedRegistrationSource(5)).toBe('whatsapp')
    expect(rememberedRegistrationSource(6)).toBeNull()

    await registerForCourse(5, { full_name: 'a', phone: '1', email: 'a@b.c', city: '', gender: '', notes: '' })
    expect(post.mock.calls[0]?.[1]).toMatchObject({ source: 'whatsapp' })
    // the registration exists now: the remembered source is gone
    expect(rememberedRegistrationSource(5)).toBeNull()
    rememberRegistrationSource(5, 'whatsapp')
    await registerForCourse(6, { full_name: 'a', phone: '1', email: 'a@b.c', city: '', gender: '', notes: '' })
    expect(post.mock.calls[1]?.[1]).not.toHaveProperty('source')
    await registerForCourse(5, { full_name: 'a', phone: '1', email: 'a@b.c', city: '', gender: '', notes: '', source: 'share_link' })
    expect(post.mock.calls[2]?.[1]).toMatchObject({ source: 'share_link' })

    rememberRegistrationSource(5, 'whatsapp')
    post.mockResolvedValueOnce({ data: { success: true, checkout_url: null, free: false } })
    await initiateCheckout(5)
    expect(post.mock.calls[3]).toEqual(['/courses/5/checkout', { source: 'whatsapp' }, { skipErrorToast: true }])
    expect(rememberedRegistrationSource(5)).toBeNull()
    post.mockResolvedValueOnce({ data: { success: true, checkout_url: null, free: false } })
    await initiateCheckout(6)
    expect(post.mock.calls[4]).toEqual(['/courses/6/checkout', undefined, { skipErrorToast: true }])
  })

  it('a later plain visit never downgrades dashboard_suggestion / whatsapp; an explicit ?src replaces it', () => {
    rememberRegistrationSourceFromVisit(8, 'dashboard_suggestion')
    rememberRegistrationSourceFromVisit(8, 'share_link')
    expect(rememberedRegistrationSource(8)).toBe('dashboard_suggestion')
    rememberRegistrationSourceFromVisit(8, 'whatsapp')
    expect(rememberedRegistrationSource(8)).toBe('whatsapp')
    rememberRegistrationSourceFromVisit(8, 'share_link')
    expect(rememberedRegistrationSource(8)).toBe('whatsapp')
    rememberRegistrationSourceFromVisit(9, 'share_link')
    expect(rememberedRegistrationSource(9)).toBe('share_link')
  })

  it('the dashboard registration posts only the source (the server fills the account details) and reads the status', async () => {
    post.mockResolvedValueOnce({ status: 201, data: { success: true, registration: { id: 9, status: 'registered' } } })
    await expect(registerSignedInForCourse(3, 'dashboard_suggestion')).resolves.toEqual({ status: 'registered', checkoutUrl: null, alreadyRegistered: false })
    expect(post).toHaveBeenCalledWith('/courses/3/register', { source: 'dashboard_suggestion' }, { skipErrorToast: true })
  })
})
