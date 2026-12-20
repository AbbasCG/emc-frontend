import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios'

/**
 * The REAL response interceptor (`src/api/axios.ts`) with `stayOnPage` (the ambassador application submit): a 401, a forced
 * password-change 403 and a suspended-account 403 never take the person away from a form full of unsent data. The same answers on
 * an ordinary call still redirect, so the flag is what makes the difference.
 */

describe('axios interceptor: stayOnPage', () => {
  const realLocation = window.location
  let hrefSet: string[]
  let assign: ReturnType<typeof vi.fn>

  function stubLocation(pathname: string) {
    hrefSet = []
    assign = vi.fn()
    const loc = { ...realLocation, pathname, search: '', assign }
    Object.defineProperty(loc, 'href', {
      get: () => `http://localhost${pathname}`,
      set: (v: string) => hrefSet.push(v),
      configurable: true,
    })
    vi.stubGlobal('location', loc)
  }

  function failWith(status: number, data: unknown): AxiosAdapter {
    return (config) =>
      Promise.reject(
        new AxiosError('failed', String(status), config as InternalAxiosRequestConfig, undefined, {
          status,
          statusText: '',
          headers: {},
          config: config as InternalAxiosRequestConfig,
          data,
        }),
      )
  }

  async function clientFailingWith(status: number, data: unknown) {
    vi.resetModules()
    vi.doMock('@/lib/toast', () => ({ default: { error: vi.fn(), warning: vi.fn(), success: vi.fn(), message: vi.fn() } }))
    const { default: client } = await import('@/api/axios')
    client.defaults.adapter = failWith(status, data)

    return client
  }

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    localStorage.setItem('emc_token', 'a-token')
    localStorage.setItem('emc_user', JSON.stringify({ id: 5, name: 'مستخدم تجريبي' }))
    stubLocation('/ambassador/apply')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.doUnmock('@/lib/toast')
    localStorage.clear()
    sessionStorage.clear()
  })

  it('a forced password-change 403 does not leave the page with stayOnPage, and still does without it', async () => {
    const data = { code: 'PASSWORD_CHANGE_REQUIRED', message: 'يجب تغيير كلمة المرور.' }
    const client = await clientFailingWith(403, data)
    await expect(client.post('/ambassador-applications', {}, { stayOnPage: true })).rejects.toBeTruthy()
    expect(assign).not.toHaveBeenCalled()

    const ordinary = await clientFailingWith(403, data)
    await expect(ordinary.get('/profile')).rejects.toBeTruthy()
    expect(assign).toHaveBeenCalledTimes(1)
  })

  it('a suspended-account 403 does not leave the page with stayOnPage, and still does without it', async () => {
    const data = { message: 'Account is suspended.' }
    const client = await clientFailingWith(403, data)
    await expect(client.post('/ambassador-applications', {}, { stayOnPage: true })).rejects.toBeTruthy()
    expect(hrefSet).toEqual([])

    const ordinary = await clientFailingWith(403, data)
    await expect(ordinary.get('/profile')).rejects.toBeTruthy()
    expect(hrefSet).toEqual(['/login?reason=suspended'])
  })

  it('a 401 does not leave the page with stayOnPage', async () => {
    const client = await clientFailingWith(401, { message: 'Unauthenticated.' })
    await expect(client.post('/ambassador-applications', {}, { stayOnPage: true })).rejects.toBeTruthy()
    expect(hrefSet).toEqual([])
    expect(localStorage.getItem('emc_token')).toBe('a-token')
  })
})
