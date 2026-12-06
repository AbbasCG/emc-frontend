import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Sentry session replay records what a visitor does, so it runs only while the analytics cookie category is accepted.
 * Error and performance reports (the «necessary» monitoring) are unaffected.
 */
const addIntegration = vi.fn()
const replayIntegration = vi.fn(() => ({ name: 'Replay' }))
const init = vi.fn()
const stop = vi.fn()
const start = vi.fn()
let installedReplay: { stop: typeof stop; start: typeof start } | undefined

vi.mock('@sentry/react', () => ({
  init: (...a: unknown[]) => init(...a),
  browserTracingIntegration: () => ({ name: 'BrowserTracing' }),
  replayIntegration: () => replayIntegration(),
  addIntegration: (...a: unknown[]) => {
    addIntegration(...a)
    installedReplay = { stop, start }
  },
  getClient: () => ({ getIntegrationByName: (name: string) => (name === 'Replay' ? installedReplay : undefined) }),
}))

let analyticsAccepted = false
vi.mock('@/lib/funnelEvents', () => ({ funnelTrackingAllowed: () => analyticsAccepted }))

async function load() {
  vi.resetModules()
  return import('@/utils/sentry')
}

async function flush() {
  await new Promise((r) => setTimeout(r, 0))
}

beforeEach(() => {
  vi.stubEnv('VITE_SENTRY_DSN', 'https://public@example.test/1')
  for (const fn of [addIntegration, replayIntegration, init, stop, start]) fn.mockClear()
  installedReplay = undefined
  analyticsAccepted = false
})

describe('Sentry session replay', () => {
  it('does nothing at all without a DSN', async () => {
    vi.stubEnv('VITE_SENTRY_DSN', '')
    const { initSentry } = await load()
    initSentry()
    await flush()

    expect(init).not.toHaveBeenCalled()
  })

  it('starts WITHOUT replay when the visitor has not accepted analytics', async () => {
    const { initSentry } = await load()
    initSentry()
    await flush()

    expect(init).toHaveBeenCalledTimes(1)
    const options = init.mock.calls[0][0] as { integrations: { name: string }[] }
    expect(options.integrations.map((i) => i.name)).toEqual(['BrowserTracing'])
    expect(addIntegration).not.toHaveBeenCalled()
  })

  it('adds replay as soon as the analytics consent is given, and stops it when it is withdrawn', async () => {
    const { initSentry, setSentryReplayConsent } = await load()
    initSentry()
    await flush()

    setSentryReplayConsent(true)
    expect(addIntegration).toHaveBeenCalledTimes(1)

    setSentryReplayConsent(false)
    expect(stop).toHaveBeenCalledTimes(1)
    expect(stop).toHaveBeenCalledWith({ flush: false })   // no last batch after the withdrawal

    // switching it back on within the same page load must NOT restart it (a restart records at 100%)
    setSentryReplayConsent(true)
    expect(start).not.toHaveBeenCalled()
    expect(addIntegration).toHaveBeenCalledTimes(1)
  })

  it('a returning visitor who already accepted analytics gets replay once Sentry has loaded', async () => {
    analyticsAccepted = true
    const { initSentry } = await load()
    initSentry()
    await flush()

    expect(addIntegration).toHaveBeenCalledTimes(1)
  })

  it('a choice made before Sentry finished loading wins over the stored one', async () => {
    analyticsAccepted = true
    const { initSentry, setSentryReplayConsent } = await load()
    initSentry()
    setSentryReplayConsent(false)   // withdrawn while the module was still loading
    await flush()

    expect(addIntegration).not.toHaveBeenCalled()
  })
})

describe('Sentry: link tokens in the address fragment never leave the browser', () => {
  it('scrubs «#t=…» from every string of an event, a breadcrumb and a replay record', async () => {
    const { scrubDeep, scrubFragmentTokens, scrubReplayRecord } = await load()
    const token = 'T'.repeat(48)

    expect(scrubFragmentTokens(`https://emc.test/evaluate#t=${token}`)).toBe('https://emc.test/evaluate#t=[Filtered]')
    expect(scrubFragmentTokens(`https://emc.test/evaluate#a=1&t=${token}&b=2`)).toBe('https://emc.test/evaluate#a=1&t=[Filtered]&b=2')
    expect(scrubFragmentTokens('https://emc.test/courses?t=abc')).toBe('https://emc.test/courses?t=abc')

    const event = scrubDeep({ request: { url: `https://emc.test/evaluate#t=${token}` }, breadcrumbs: [{ data: { from: '/', to: `/evaluate#t=${token}` } }], transaction: 'GET /evaluate' })
    expect(JSON.stringify(event)).not.toContain(token)

    const meta = scrubReplayRecord({ type: 4, data: { href: `https://emc.test/evaluate#t=${token}` } })
    expect(JSON.stringify(meta)).not.toContain(token)
  })

  it('installs the scrubbers on init and on the replay integration', async () => {
    const { initSentry, setSentryReplayConsent } = await load()
    initSentry()
    await flush()

    const options = init.mock.calls[0][0] as { beforeSend: (e: unknown) => unknown; beforeBreadcrumb: (b: unknown) => unknown; beforeSendTransaction: (e: unknown) => unknown }
    const token = 'U'.repeat(48)
    for (const hook of [options.beforeSend, options.beforeBreadcrumb, options.beforeSendTransaction]) {
      expect(JSON.stringify(hook({ message: `at /evaluate#t=${token}` }))).not.toContain(token)
    }
    setSentryReplayConsent(true)
    expect(replayIntegration).toHaveBeenCalled()
  })
})
