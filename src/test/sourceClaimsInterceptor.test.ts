import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios'

/**
 * The REAL response interceptor (`src/api/axios.ts`) with a source-claims 401: a visitor on a public `?via=` page or the
 * verify-success page keeps the page and the session (no clearing, no hard redirect to /login, no toast). A normal call's 401 still
 * signs out and redirects, so the flag is what makes the difference.
 */

describe('axios interceptor: source claims 401', () => {
  const realLocation = window.location
  let toastError: ReturnType<typeof vi.fn>
  let hrefSet: string[]

  function stubLocation(pathname: string) {
    hrefSet = []
    const loc = { ...realLocation, pathname, search: '?via=code1234', assign: vi.fn() }
    Object.defineProperty(loc, 'href', {
      get: () => `http://localhost${pathname}`,
      set: (v: string) => hrefSet.push(v),
      configurable: true,
    })
    vi.stubGlobal('location', loc)
  }

  function failWith(status: number): AxiosAdapter {
    return (config) =>
      Promise.reject(
        new AxiosError('failed', String(status), config as InternalAxiosRequestConfig, undefined, {
          status,
          statusText: '',
          headers: {},
          config: config as InternalAxiosRequestConfig,
          data: { message: 'Unauthenticated.' },
        }),
      )
  }

  async function freshModules() {
    vi.resetModules()
    toastError = vi.fn()
    vi.doMock('@/lib/toast', () => ({ default: { error: toastError, warning: vi.fn(), success: vi.fn(), message: vi.fn() } }))
    const { default: client } = await import('@/api/axios')
    client.defaults.adapter = failWith(401)
    const claims = await import('@/api/sourceClaimsApi')

    return { client, claims }
  }

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    localStorage.setItem('emc_token', 'expired-token')
    localStorage.setItem('emc_user', JSON.stringify({ id: 5, name: 'مستخدم تجريبي' }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.doUnmock('@/lib/toast')
    localStorage.clear()
  })

  it('a 401 on POST /marketing/source-claims keeps the visitor on the page and the session untouched', async () => {
    stubLocation('/workshops/example-workshop')
    const { claims } = await freshModules()

    await expect(claims.sendSourceClaims([{ itemType: 'course', itemId: 12, code: 'code1234', seenAt: '2027-01-10T09:00:00.000Z' }])).resolves.toBeNull()

    expect(hrefSet).toEqual([])
    expect(localStorage.getItem('emc_token')).toBe('expired-token')
    expect(localStorage.getItem('emc_user')).not.toBeNull()
    expect(toastError).not.toHaveBeenCalled()
  })

  it('the same 401 on an ordinary call still signs out and redirects (the flag is what differs)', async () => {
    stubLocation('/dashboard/profile')
    const { client } = await freshModules()

    await expect(client.get('/profile')).rejects.toBeTruthy()

    expect(hrefSet).toEqual(['/login?reason=session&next=%2Fdashboard%2Fprofile'])
    expect(localStorage.getItem('emc_token')).toBeNull()
  })
})
