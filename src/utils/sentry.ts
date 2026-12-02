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
type ReplayControl = { stop?: (options?: { forceFlush?: boolean }) => Promise<void> | void } | undefined

let sentry: SentryModule | null = null
let replayAllowed: boolean | null = null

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
      if (!replay) Sentry.addIntegration(Sentry.replayIntegration())
    } else if (replay) {
      void replay.stop?.({ forceFlush: false })   // no last batch after the visitor withdrew
    }
  } catch {
    /* monitoring must never take the app down */
  }
}
