import axios, { type InternalAxiosRequestConfig } from 'axios'
import toast from '@/lib/toast'
import { getApiErrorMessage } from './apiErrors'
import { PASSWORD_CHANGE_PATH, PASSWORD_CHANGE_REQUIRED_CODE } from '@/lib/passwordChangeGate'
import { getSessionGate } from './sessionGate'

// Storage keys — must stay in sync with `src/lib/impersonationSession.ts` (+ AuthContext exports).
const TOKEN_KEY = 'emc_token'
const USER_KEY = 'emc_user'
const SESSION_HINT_KEY = 'emc_session_hint'
const IMPERSONATION_ACTIVE_KEY = 'emc_sa_impersonation_active'
const IMPERSONATION_ORIGINAL_TOKEN_KEY = 'emc_sa_original_token'
const IMPERSONATION_ORIGINAL_USER_KEY = 'emc_sa_original_user_json'

function clearAuthStorage(): void {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
  localStorage.removeItem(SESSION_HINT_KEY)
  try {
    sessionStorage.removeItem(IMPERSONATION_ACTIVE_KEY)
    sessionStorage.removeItem(IMPERSONATION_ORIGINAL_TOKEN_KEY)
    sessionStorage.removeItem(IMPERSONATION_ORIGINAL_USER_KEY)
  } catch { /* ignore */ }
}

const apiBaseUrl = import.meta.env.VITE_API_URL ?? import.meta.env.VITE_API_BASE_URL
if (!apiBaseUrl && !import.meta.env.DEV) {
  throw new Error('[EMC] VITE_API_URL is not set. Add it to your .env file.')
}

/**
 * Set once the first PASSWORD_CHANGE_REQUIRED answer has started the redirect: the dozens of calls a dashboard
 * fires at once all get the same 403, and only the first may navigate (no storm, no loop).
 */
let passwordGateRedirecting = false

/** Remember the flag in the cached user, so the router guard keeps the user on the page even if /auth/me is slow. */
function markCachedUserMustChangePassword(): void {
  try {
    const raw = localStorage.getItem(USER_KEY)
    if (!raw) return
    const cached = JSON.parse(raw) as Record<string, unknown>
    if (cached && typeof cached === 'object') {
      localStorage.setItem(USER_KEY, JSON.stringify({ ...cached, must_change_password: true }))
    }
  } catch { /* an unreadable cache is replaced by /auth/me on the next load */ }
}

const GATE_REDIRECT_AT_KEY = 'emc_pw_gate_redirect_at'
const GATE_REDIRECT_COOLDOWN_MS = 10_000

/**
 * One-shot breaker across page loads: the redirect above resets with every reload, so if /auth/me ever disagrees
 * with the 403 (the router sends the user back to their home, which calls the API, which answers 403 again) the
 * app would reload forever. A second redirect within the cooldown is refused.
 */
function gateRedirectAllowed(): boolean {
  try {
    const last = Number(sessionStorage.getItem(GATE_REDIRECT_AT_KEY) ?? 0)
    if (last && Date.now() - last < GATE_REDIRECT_COOLDOWN_MS) return false
    sessionStorage.setItem(GATE_REDIRECT_AT_KEY, String(Date.now()))
  } catch { /* no sessionStorage: the in-memory flag still holds within this page load */ }
  return true
}

/** Nobody is signed in on this tab: no stored token AND no stored user. */
function isAnonymous(): boolean {
  return !localStorage.getItem(TOKEN_KEY) && !localStorage.getItem(USER_KEY)
}

function isAuthAttemptUrl(url: string): boolean {
  return url.includes('/auth/login') || url.includes('/auth/register')
}

const apiClient = axios.create({
  baseURL: apiBaseUrl,
  timeout: 20000,
  withCredentials: true,
  withXSRFToken: true,
  headers: {
    Accept: 'application/json',
  },
})

// ── Request interceptor ─────────────────────────────────────────────────────
// Session gate (see ./sessionGate): with no XSRF-TOKEN cookie yet, the first requests of a page load wait for ONE shared
// /sanctum/csrf-cookie so they all share one session instead of each starting its own (the first-login 419). Registered
// before the header interceptor below; axios runs request interceptors last-registered-first, so the headers are set
// first and the gate is the last thing awaited before the request leaves. Never rejects, never blocks on a failure.
apiClient.interceptors.request.use(async (config) => {
  await getSessionGate().ready()
  return config
})

apiClient.interceptors.request.use((config) => {
  // remembered for the 419 resend below: only a request sent with no identity at stake may be resent automatically
  config._anonymousAtSend = isAnonymous()
  const token = localStorage.getItem(TOKEN_KEY)
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  const activeLang = localStorage.getItem('emc_lang') || document.documentElement.lang || 'ar'
  config.headers['Accept-Language'] = activeLang
  return config
})

// ── Response interceptor ────────────────────────────────────────────────────
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error.response?.status as number | undefined

    // 419 (CSRF token mismatch / expired session): Laravel rejects it before the action runs, so one resend is safe.
    // Fresh priming (not the page-load one), then resend once; the flag stops any loop. No toast for this first 419:
    // if the resend fails too, its own error (handled by this interceptor with the flag set) is what surfaces.
    // Only when NO identity is at stake: a sign-in / sign-up attempt, or a request sent (and about to be resent) while
    // nobody is signed in. A signed-in user's 419 surfaces as before: right after an impersonation start/stop a late
    // response can put an older session cookie back, and an automatic resend would then succeed as the wrong account.
    const retryConfig = error.config as InternalAxiosRequestConfig | undefined
    if (status === 419 && retryConfig && !retryConfig._csrfRetried) {
      const authAttempt = isAuthAttemptUrl(String(retryConfig.url ?? ''))
      if (authAttempt || (retryConfig._anonymousAtSend === true && isAnonymous())) {
        retryConfig._csrfRetried = true
        await getSessionGate().reprime()
        // re-checked after the priming: someone may have signed in on this tab meanwhile
        if (authAttempt || isAnonymous()) return apiClient.request(retryConfig)
      }
    }

    const url: string = error.config?.url ?? ''
    const skipToast = Boolean(error.config?.skipErrorToast)

    const msg = getApiErrorMessage(error)
    error.apiMessage = msg

    const isAuthAttempt = isAuthAttemptUrl(url)

    const isSilentAuthProbe = url.includes('/auth/me')

    const pathOnly = url.split('?')[0] ?? ''
    const method = String(error.config?.method ?? 'get').toLowerCase()

    const isScopedCourseLmsPath =
      /^\/admin\/courses\/\d+(?:\/|$)/.test(pathOnly) ||
      /^\/instructor\/courses\/\d+(?:\/|$)/.test(pathOnly)
    if (isScopedCourseLmsPath && import.meta.env.DEV) {
      console.log('LMS API ERROR', error.config?.method, error.config?.url, error.response?.status, error.response?.data)
    }

    // 401: restore impersonation backup if active, otherwise clear session.
    // `skipAuthRedirect`: a background call (source claims) whose 401 must not clear the session or leave the page.
    // `stayOnPage`: a form that must never be left with unsent data (the ambassador application) handles 401/403 itself.
    const stayOnPage = Boolean(error.config?.stayOnPage)
    if (status === 401 && !isAuthAttempt && !error.config?.skipAuthRedirect && !stayOnPage) {
      const impersonating = sessionStorage.getItem(IMPERSONATION_ACTIVE_KEY) === '1'
      const originalToken = sessionStorage.getItem(IMPERSONATION_ORIGINAL_TOKEN_KEY)?.trim()
      const originalUser = sessionStorage.getItem(IMPERSONATION_ORIGINAL_USER_KEY)

      if (impersonating && originalToken) {
        localStorage.setItem(TOKEN_KEY, originalToken)
        if (originalUser) localStorage.setItem(USER_KEY, originalUser)
        try {
          sessionStorage.removeItem(IMPERSONATION_ACTIVE_KEY)
          sessionStorage.removeItem(IMPERSONATION_ORIGINAL_TOKEN_KEY)
          sessionStorage.removeItem(IMPERSONATION_ORIGINAL_USER_KEY)
        } catch { /* ignore */ }
        if (!isSilentAuthProbe) {
          window.location.href = '/login?reason=impersonation_expired'
        }
      } else {
        clearAuthStorage()
        const path = window.location.pathname
        const shouldHardRedirect =
          !isSilentAuthProbe &&
          !path.startsWith('/login') &&
          !path.startsWith('/signup') &&
          !path.startsWith('/register')
        if (shouldHardRedirect) {
          window.location.href = `/login?reason=session&next=${encodeURIComponent(path)}`
        }
      }
    }

    // 403 PASSWORD_CHANGE_REQUIRED: the account still has its temporary password. Not an error to show: send the
    // user to the one page that can fix it, once, and let every other pending call fail quietly.
    if (status === 403 && (error.response?.data as { code?: unknown } | undefined)?.code === PASSWORD_CHANGE_REQUIRED_CODE) {
      // Only a signed-in session can be gated; an anonymous visitor sent to a protected page would bounce back to
      // /login and, if something kept answering 403, reload forever.
      const signedIn = Boolean(localStorage.getItem(TOKEN_KEY)) || localStorage.getItem(SESSION_HINT_KEY) === '1'
      if (stayOnPage) {
        // the form explains it and stays: leaving now would lose everything the person typed
      } else if (window.location.pathname === PASSWORD_CHANGE_PATH) {
        passwordGateRedirecting = false // already where the user belongs
      } else if (signedIn && !passwordGateRedirecting && gateRedirectAllowed()) {
        passwordGateRedirecting = true
        markCachedUserMustChangePassword()
        window.location.assign(PASSWORD_CHANGE_PATH)
      }
      return Promise.reject(error)
    }

    // 403: suspended account — clear session and redirect before toast
    if (status === 403 && !isAuthAttempt) {
      const responseMsg =
        (error.response?.data as { message?: string } | undefined)?.message ?? ''
      if (responseMsg === 'Account is suspended.' || responseMsg.toLowerCase().includes('suspended')) {
        clearAuthStorage()
        if (!stayOnPage && !window.location.pathname.startsWith('/login')) {
          window.location.href = '/login?reason=suspended'
        }
        return Promise.reject(error)
      }
    }

    // Global toast (Arabic) — skip forms, probes, silent flags, optional `/notifications*`, `/finance*` GET probes
    if (!skipToast && status !== 401 && !isAuthAttempt) {
      const silentFinanceGet =
        method === 'get' &&
        (status === 403 || status === 404) &&
        /^\/finance(\/|$)/i.test(pathOnly)
      if (silentFinanceGet) {
        return Promise.reject(error)
      }
      if ((status === 404 || status === 403) && /^\/notifications(\/|$)/.test(pathOnly)) {
        return Promise.reject(error)
      }
      if (status && status >= 500) {
        toast.error(msg)
      } else if (status === 403 || status === 404) {
        toast.warning(msg)
      } else if (status === 422 || status === 429) {
        toast.warning(msg)
      } else if (status && status >= 400) {
        toast.error(msg)
      } else if (!status) {
        toast.error(msg)
      }
    }

    return Promise.reject(error)
  },
)

export default apiClient
