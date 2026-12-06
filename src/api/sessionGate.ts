import axios from 'axios'

/**
 * Session gate for the shared API client (first-login 419 fix).
 *
 * Why it exists: on a fresh browser the home page fires several API calls at once before any response. None carries a
 * cookie yet, so the API (Sanctum, stateful origin) starts a NEW session for each, and every response replaces both
 * `emc-session` and `XSRF-TOKEN` in the jar, one after another. A login POST built in that window carries the
 * `X-XSRF-TOKEN` of session k but arrives with the cookie of session k+1 → `419 CSRF token mismatch`.
 *
 * The gate: before any request, when the browser has no `XSRF-TOKEN` cookie yet, every request waits for ONE shared
 * `GET /sanctum/csrf-cookie`, so they all leave with the same session. Rules:
 * - one priming per page load while the cookie has never been readable: after that first attempt (success OR failure) the
 *   gate stays open, even if JS still cannot read the cookie (cross-site deployments: the API cookie is not readable here);
 * - re-armed once per disappearance: if the cookie WAS readable on this page and is now gone (the session expired in a
 *   long-open tab), the next requests again wait for one shared priming. A priming that does not bring it back is not
 *   repeated until the cookie has been seen again;
 * - a priming failure or timeout (PRIMING_TIMEOUT_MS) never blocks a request;
 * - while any priming is in flight (including a `reprime()`), every request waits for it;
 * - independent of the auth mode (token or cookie). Token storage and the Authorization header are untouched.
 *
 * `reprime()` is the fresh priming used after a 419 (see the response interceptor in `./axios`). Concurrent callers
 * share the call already in flight, so a burst of 419s does not start one competing session per request.
 */

/** A priming call that has not answered by then is given up on (the request goes out anyway). */
export const PRIMING_TIMEOUT_MS = 5000

export type SessionPrimer = () => Promise<unknown>

export interface SessionGate {
  /** Resolves when a request may be sent. Never rejects. */
  ready(): Promise<void>
  /** A fresh priming call (joins one already in flight). Never rejects. */
  reprime(): Promise<void>
}

export interface SessionGateDeps {
  primer: SessionPrimer
  /** True when the browser already has a readable `XSRF-TOKEN` cookie. */
  hasXsrfCookie: () => boolean
  /** Upper bound for one priming; defaults to PRIMING_TIMEOUT_MS. */
  timeoutMs?: number
}

/** `{API origin}/sanctum/csrf-cookie`, derived from VITE_API_URL (`…/api` stripped). */
export function csrfCookieUrl(): string {
  const apiUrl = String(import.meta.env.VITE_API_URL ?? import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')
  return `${apiUrl.replace(/\/api$/, '')}/sanctum/csrf-cookie`
}

export function browserHasXsrfCookie(): boolean {
  if (typeof document === 'undefined') return false
  return /(?:^|;\s*)XSRF-TOKEN=/.test(document.cookie)
}

/** The real priming call. Bare axios on purpose: going through the shared client would loop through the gate. */
export function primeSessionCookie(): Promise<unknown> {
  return axios.get(csrfCookieUrl(), {
    headers: { Accept: 'application/json' },
    withCredentials: true,
    withXSRFToken: true,
    timeout: PRIMING_TIMEOUT_MS,
  })
}

export function createSessionGate({ primer, hasXsrfCookie, timeoutMs = PRIMING_TIMEOUT_MS }: SessionGateDeps): SessionGate {
  /** The one priming call in flight (page-load, re-armed or reprime); every caller shares it. */
  let inFlight: Promise<void> | null = null
  /** The page-load priming has been tried (success or failure). */
  let attempted = false
  /** The cookie has been readable at least once on this page. */
  let sawCookie = false
  /** The current disappearance of a once-readable cookie has already had its one priming. */
  let rearmed = false

  /** Settles (never rejects) when the primer answers, fails, or after `timeoutMs`, whichever comes first. */
  const start = (): Promise<void> => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const deadline = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, timeoutMs)
    })
    const call = Promise.resolve()
      .then(primer)
      .then(
        () => undefined,
        () => undefined, // best effort: the request goes out anyway and a true mismatch surfaces as its own 419
      )
    const run = Promise.race([call, deadline]).finally(() => {
      clearTimeout(timer)
      inFlight = null
    })
    inFlight = run
    return run
  }

  return {
    ready() {
      if (inFlight) return inFlight
      if (hasXsrfCookie()) {
        sawCookie = true
        attempted = true // a readable cookie settles the page-load priming; a later loss goes through the re-arm below
        rearmed = false
        return Promise.resolve()
      }
      if (!attempted) {
        attempted = true
        return start()
      }
      if (sawCookie && !rearmed) {
        rearmed = true
        return start()
      }
      return Promise.resolve()
    },
    reprime() {
      return inFlight ?? start()
    },
  }
}

/** Passthrough used under vitest so component/API tests never reach the network through the gate. */
const passthroughGate: SessionGate = {
  ready: () => Promise.resolve(),
  reprime: () => Promise.resolve(),
}

let activeGate: SessionGate =
  import.meta.env.MODE === 'test'
    ? passthroughGate
    : createSessionGate({ primer: primeSessionCookie, hasXsrfCookie: browserHasXsrfCookie })

export function getSessionGate(): SessionGate {
  return activeGate
}

/** Tests only: install a gate built with an injected primer (or `null` to restore the passthrough). */
export function setSessionGateForTests(gate: SessionGate | null): void {
  activeGate = gate ?? passthroughGate
}
