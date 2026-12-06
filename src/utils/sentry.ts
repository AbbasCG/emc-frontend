import { funnelTrackingAllowed } from '@/lib/funnelEvents'

/**
 * M7.D — Sentry readiness behind a non-blocking gate: initializes ONLY when
 * VITE_SENTRY_DSN is set (founder provides the DSN; nothing breaks without it).
 * The real dynamic import lets Vite split @sentry/react into its own lazy
 * chunk — zero cost to the initial bundle when the DSN is absent.
 *
 * Privacy: error and performance reports are the legitimate-interest monitoring the cookie policy lists as «necessary».
 * SESSION REPLAY records what the visitor does on the page, so it is added only while the visitor has accepted the analytics
 * category, and it stops again when that consent is withdrawn (see `setSentryReplayConsent`, called from `applyConsentScripts`).
 */
type SentryModule = typeof import('@sentry/react')
type ReplayControl = { stop?: (options?: { flush?: boolean }) => Promise<void> | void } | undefined

let sentry: SentryModule | null = null
let replayAllowed: boolean | null = null

/**
 * A link token in the address FRAGMENT (`#t=…`: the program evaluation link, the instructor invitation) is a credential. It leaves the
 * address bar right after the page reads it, but monitoring can still capture the original address (page-load transaction, a navigation
 * breadcrumb, an error's request URL, the replay's start URL). Every string in an outgoing event or replay record passes through this.
 */
const FRAGMENT_TOKEN = /(#(?:[^\s#&]*&)*t=)[A-Za-z0-9_-]+/g

export function scrubFragmentTokens(text: string): string {
  return text.includes('t=') ? text.replace(FRAGMENT_TOKEN, '$1[Filtered]') : text
}

/** Scrubs every string inside `value` in place (events and breadcrumbs are small, acyclic plain data; the depth is capped anyway). */
export function scrubDeep<T>(value: T, depth = 0): T {
  if (typeof value === 'string') return scrubFragmentTokens(value) as T
  if (value === null || typeof value !== 'object' || depth > 8) return value
  const bag = value as Record<string, unknown>
  for (const key of Object.keys(bag)) {
    const item = bag[key]
    if (typeof item === 'string') {
      const clean = scrubFragmentTokens(item)
      if (clean !== item) bag[key] = clean
    } else if (item !== null && typeof item === 'object') {
      scrubDeep(item, depth + 1)
    }
  }

  return value
}

/** Replay records: only the metadata/custom ones carry addresses (full DOM snapshots and mutations hold no address and are large). */
export function scrubReplayRecord<T extends { type?: number }>(event: T): T {
  return event.type === 4 || event.type === 5 ? scrubDeep(event) : event
}

export function initSentry(): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined
  if (!dsn) return

  import('@sentry/react')
    .then((Sentry) => {
      Sentry.init({
        dsn,
        environment: (import.meta.env.VITE_APP_ENV as string | undefined) ?? import.meta.env.MODE,
        // NO replayIntegration here: it is added only after the analytics consent
        integrations: [Sentry.browserTracingIntegration()],
        beforeSend: (event) => scrubDeep(event),
        beforeSendTransaction: (event) => scrubDeep(event),
        beforeBreadcrumb: (breadcrumb) => scrubDeep(breadcrumb),
        tracesSampleRate: 0.1,
        replaysSessionSampleRate: 0.05,
        replaysOnErrorSampleRate: 1.0,
      })
      sentry = Sentry
      // a returning visitor who already accepted analytics: apply it now (a choice made while the module loaded wins)
      syncReplay(replayAllowed ?? funnelTrackingAllowed())
    })
    .catch(() => { /* monitoring must never take the app down: silent skip */ })
}

/** Called whenever the visitor's cookie choice is applied. Replay runs only with the analytics consent. */
export function setSentryReplayConsent(allowed: boolean): void {
  replayAllowed = allowed
  syncReplay(allowed)
}

function syncReplay(allowed: boolean): void {
  const Sentry = sentry
  if (!Sentry) return

  try {
    const replay = Sentry.getClient()?.getIntegrationByName?.('Replay') as ReplayControl
    if (allowed) {
      // already added (running, or stopped by a withdrawal): never restart it on the same page; restarting would record at 100%.
      // A page reload with the consent in place starts it again at the normal sampling rate.
      if (!replay) Sentry.addIntegration(Sentry.replayIntegration({ beforeAddRecordingEvent: scrubReplayRecord }))
    } else if (replay) {
      void replay.stop?.({ flush: false })   // no last batch after the visitor withdrew
    }
  } catch {
    /* monitoring must never take the app down */
  }
}
