import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import axios, { AxiosError, type AxiosAdapter, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'

const toast = vi.hoisted(() => ({ error: vi.fn(), warning: vi.fn(), success: vi.fn(), info: vi.fn() }))
vi.mock('@/lib/toast', () => ({ default: toast }))

import apiClient from '@/api/axios'
import { login } from '@/api/authApi'
import { PRIMING_TIMEOUT_MS, createSessionGate, getSessionGate, setSessionGateForTests, type SessionGate } from '@/api/sessionGate'

/** A promise the test resolves / rejects by hand. */
function deferred<T = unknown>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const flush = () => new Promise((r) => setTimeout(r, 0))

function ok(config: InternalAxiosRequestConfig, data: unknown = { ok: true }): AxiosResponse {
  return { data, status: 200, statusText: 'OK', headers: {}, config }
}

function fail(config: InternalAxiosRequestConfig, status: number): AxiosError {
  return new AxiosError('failed', String(status), config, undefined, { status, statusText: '', headers: {}, config, data: { message: 'CSRF token mismatch.' } })
}

describe('createSessionGate (unit)', () => {
  it('parallel first requests: exactly one priming call, and all of them wait for it', async () => {
    const priming = deferred()
    const primer = vi.fn(() => priming.promise)
    const gate = createSessionGate({ primer, hasXsrfCookie: () => false })

    const passed: number[] = []
    const all = [1, 2, 3, 4, 5].map((n) => gate.ready().then(() => passed.push(n)))
    await flush()
    expect(primer).toHaveBeenCalledTimes(1)
    expect(passed).toEqual([]) // nobody left before the session exists

    priming.resolve(undefined)
    await Promise.all(all)
    expect(passed).toHaveLength(5)
    expect(primer).toHaveBeenCalledTimes(1)
  })

  it('a readable XSRF-TOKEN cookie: no priming at all', async () => {
    const primer = vi.fn(async () => undefined)
    const gate = createSessionGate({ primer, hasXsrfCookie: () => true })
    await Promise.all([gate.ready(), gate.ready()])
    expect(primer).not.toHaveBeenCalled()
  })

  it('a failed priming never blocks, and is not retried on the same page load (unreadable cross-site cookie)', async () => {
    const primer = vi.fn(async () => {
      throw new Error('network')
    })
    const gate = createSessionGate({ primer, hasXsrfCookie: () => false })
    await expect(gate.ready()).resolves.toBeUndefined()
    await expect(gate.ready()).resolves.toBeUndefined()
    await expect(gate.ready()).resolves.toBeUndefined()
    expect(primer).toHaveBeenCalledTimes(1)
  })

  it('reprime() is a fresh call (not the memoized one); concurrent callers share the one in flight', async () => {
    const primer = vi.fn(async () => undefined)
    const gate = createSessionGate({ primer, hasXsrfCookie: () => false })
    await gate.ready()
    expect(primer).toHaveBeenCalledTimes(1)

    await Promise.all([gate.reprime(), gate.reprime(), gate.reprime()])
    expect(primer).toHaveBeenCalledTimes(2)
    await gate.reprime()
    expect(primer).toHaveBeenCalledTimes(3)
  })

  it('a priming that never answers is given up on after the timeout: ready() and reprime() both resolve', async () => {
    vi.useFakeTimers()
    try {
      const primer = vi.fn(() => new Promise<never>(() => {}))
      const gate = createSessionGate({ primer, hasXsrfCookie: () => false })
      let readyDone = false
      void gate.ready().then(() => {
        readyDone = true
      })
      await vi.advanceTimersByTimeAsync(PRIMING_TIMEOUT_MS - 1)
      expect(readyDone).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      expect(readyDone).toBe(true)

      let reprimeDone = false
      void gate.reprime().then(() => {
        reprimeDone = true
      })
      await vi.advanceTimersByTimeAsync(PRIMING_TIMEOUT_MS)
      expect(reprimeDone).toBe(true)
      expect(primer).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('re-arms once when a cookie that WAS readable disappears (expired session), shared by concurrent requests', async () => {
    let cookie = true
    const primer = vi.fn(async () => undefined)
    const gate = createSessionGate({ primer, hasXsrfCookie: () => cookie })
    await gate.ready()
    expect(primer).not.toHaveBeenCalled()

    cookie = false // the session expired in this long-open tab
    await Promise.all([gate.ready(), gate.ready(), gate.ready()])
    expect(primer).toHaveBeenCalledTimes(1)
    // still unreadable: not repeated for the same disappearance
    await gate.ready()
    expect(primer).toHaveBeenCalledTimes(1)

    cookie = true
    await gate.ready()
    cookie = false // a new disappearance: one more priming
    await gate.ready()
    await gate.ready()
    expect(primer).toHaveBeenCalledTimes(2)
  })

  it('ready() waits for a reprime in flight, even with the cookie present', async () => {
    const priming = deferred()
    const primer = vi.fn(() => priming.promise)
    const gate = createSessionGate({ primer, hasXsrfCookie: () => true })
    const re = gate.reprime()
    let passed = false
    const r = gate.ready().then(() => {
      passed = true
    })
    await flush()
    expect(passed).toBe(false)
    priming.resolve(undefined)
    await Promise.all([re, r])
    expect(passed).toBe(true)
    expect(primer).toHaveBeenCalledTimes(1)
  })

  it('reprime() never rejects', async () => {
    const gate = createSessionGate({ primer: () => Promise.reject(new Error('down')), hasXsrfCookie: () => false })
    await expect(gate.reprime()).resolves.toBeUndefined()
  })

  it('is a passthrough under vitest unless a test installs one (no network from other tests)', async () => {
    setSessionGateForTests(null)
    const spy = vi.spyOn(axios, 'get')
    await getSessionGate().ready()
    await getSessionGate().reprime()
    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
  })
})

describe('shared API client: gate + one 419 retry', () => {
  const originalAdapter = apiClient.defaults.adapter
  let primer: ReturnType<typeof vi.fn<() => Promise<unknown>>>
  let gate: SessionGate

  beforeEach(() => {
    localStorage.clear()
    toast.error.mockClear()
    toast.warning.mockClear()
    primer = vi.fn<() => Promise<unknown>>(async () => undefined)
    gate = createSessionGate({ primer, hasXsrfCookie: () => false })
    setSessionGateForTests(gate)
  })

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter
    setSessionGateForTests(null)
    vi.restoreAllMocks()
  })

  it('concurrent first requests leave only after the single priming call', async () => {
    const priming = deferred()
    primer.mockImplementation(() => priming.promise)
    const sent: string[] = []
    apiClient.defaults.adapter = (async (config) => {
      sent.push(String(config.url))
      return ok(config)
    }) as AxiosAdapter

    const calls = Promise.all([apiClient.get('/courses'), apiClient.get('/workshops'), apiClient.post('/auth/login', {})])
    await flush()
    expect(primer).toHaveBeenCalledTimes(1)
    expect(sent).toEqual([])

    priming.resolve(undefined)
    await calls
    expect(sent.sort()).toEqual(['/auth/login', '/courses', '/workshops'])
    expect(primer).toHaveBeenCalledTimes(1)
  })

  it('a priming that never answers does not hold the requests past the timeout', async () => {
    vi.useFakeTimers()
    try {
      primer.mockImplementation(() => new Promise<never>(() => {}))
      const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => ok(config))
      apiClient.defaults.adapter = adapter as AxiosAdapter
      const call = apiClient.get('/courses')
      await vi.advanceTimersByTimeAsync(PRIMING_TIMEOUT_MS - 1)
      expect(adapter).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      await expect(call).resolves.toMatchObject({ status: 200 })
      expect(adapter).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a failed priming still sends the requests', async () => {
    primer.mockRejectedValue(new Error('csrf-cookie unreachable'))
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => ok(config))
    apiClient.defaults.adapter = adapter as AxiosAdapter
    await expect(apiClient.get('/courses')).resolves.toMatchObject({ status: 200 })
    expect(adapter).toHaveBeenCalledTimes(1)
  })

  it('419 → fresh priming, then the same request is resent once; no toast for that first 419', async () => {
    let n = 0
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      n += 1
      if (n === 1) throw fail(config, 419)
      return ok(config, { done: true })
    })
    apiClient.defaults.adapter = adapter as AxiosAdapter

    const res = await apiClient.post('/student/registrations', { course_id: 3 })
    expect(res.data).toEqual({ done: true })
    expect(adapter).toHaveBeenCalledTimes(2)
    expect(adapter.mock.calls[1]![0].url).toBe('/student/registrations')
    expect(primer).toHaveBeenCalledTimes(2) // page-load priming + the fresh one after the 419
    expect(toast.error).not.toHaveBeenCalled()
    expect(toast.warning).not.toHaveBeenCalled()
  })

  it('a second 419 surfaces (never loops)', async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw fail(config, 419)
    })
    apiClient.defaults.adapter = adapter as AxiosAdapter

    const err = await apiClient.post('/auth/login', {}).catch((e: unknown) => e)
    expect(axios.isAxiosError(err) && err.response?.status).toBe(419)
    expect(adapter).toHaveBeenCalledTimes(2)
    expect(primer).toHaveBeenCalledTimes(2)
  })

  it('a signed-in user\'s 419 is NOT resent automatically (identity at stake); it surfaces as before', async () => {
    localStorage.setItem('emc_token', 'tok-1')
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw fail(config, 419)
    })
    apiClient.defaults.adapter = adapter as AxiosAdapter
    const err = await apiClient.post('/student/registrations', {}).catch((e: unknown) => e)
    expect(axios.isAxiosError(err) && err.response?.status).toBe(419)
    expect(adapter).toHaveBeenCalledTimes(1)
    expect(primer).toHaveBeenCalledTimes(1) // the page-load priming only, no reprime
    expect(toast.error).toHaveBeenCalledTimes(1)
  })

  it('a stored user alone (no token) also counts as signed in', async () => {
    localStorage.setItem('emc_user', JSON.stringify({ id: 1 }))
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw fail(config, 419)
    })
    apiClient.defaults.adapter = adapter as AxiosAdapter
    await apiClient.get('/student/enrollments').catch(() => undefined)
    expect(adapter).toHaveBeenCalledTimes(1)
  })

  it('anonymous when sent but signed in by the time of the resend: not resent', async () => {
    primer.mockImplementation(async () => {
      if (primer.mock.calls.length > 1) localStorage.setItem('emc_token', 'tok-late') // a sign-in lands during the reprime
    })
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw fail(config, 419)
    })
    apiClient.defaults.adapter = adapter as AxiosAdapter
    const err = await apiClient.get('/courses').catch((e: unknown) => e)
    expect(axios.isAxiosError(err) && err.response?.status).toBe(419)
    expect(primer).toHaveBeenCalledTimes(2)
    expect(adapter).toHaveBeenCalledTimes(1)
  })

  it('an auth attempt is resent even with a stored token, and the Authorization header logic is untouched', async () => {
    localStorage.setItem('emc_token', 'tok-1')
    let n = 0
    const seen: unknown[] = []
    apiClient.defaults.adapter = (async (config: InternalAxiosRequestConfig) => {
      seen.push(config.headers.Authorization)
      n += 1
      if (n === 1) throw fail(config, 419)
      return ok(config)
    }) as AxiosAdapter
    await apiClient.post('/auth/login', {}, { skipErrorToast: true })
    expect(seen).toEqual(['Bearer tok-1', 'Bearer tok-1'])
  })
})

describe('login in cookie mode', () => {
  afterEach(() => {
    setSessionGateForTests(null)
    vi.restoreAllMocks()
  })

  it('waits for the page-load gate, then still primes right before the credential POST', async () => {
    const order: string[] = []
    const priming = deferred()
    setSessionGateForTests(
      createSessionGate({
        primer: () => {
          order.push('gate-prime')
          return priming.promise
        },
        hasXsrfCookie: () => false,
      }),
    )
    vi.spyOn(axios, 'get').mockImplementation(async (url: string) => {
      order.push(`prime:${url.replace(/^.*(\/sanctum\/csrf-cookie)$/, '$1')}`)
      return { data: {} }
    })
    const post = vi.spyOn(apiClient, 'post').mockImplementation(async () => {
      order.push('post')
      return { data: { data: { token: 't', user: { id: 1, name: 'أ', email: 'a@b.c' } } } }
    })

    const pending = login('a@b.c', 'pw')
    await flush()
    expect(order).toEqual(['gate-prime']) // the login priming does not start a second session meanwhile
    priming.resolve(undefined)
    await pending
    expect(order).toEqual(['gate-prime', 'prime:/sanctum/csrf-cookie', 'post'])
    expect(post).toHaveBeenCalledWith('/auth/login', { email: 'a@b.c', password: 'pw' }, expect.objectContaining({ skipErrorToast: true }))
  })
})
