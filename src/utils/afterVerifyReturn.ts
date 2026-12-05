import { safeEnrollmentRedirect } from '@/utils/enrollmentRedirect'

/**
 * Where to send someone once their email is verified. Set just before a verification round trip (sign-up with a return path, or
 * «أعد إرسال رابط التوثيق» on a program page), read by /verify-email, and cleared as soon as it is used.
 *
 * Only an internal path is ever stored or returned (`safeEnrollmentRedirect`), so a tampered storage value cannot become an open redirect.
 * sessionStorage is the primary home; a short-lived localStorage copy covers the common case where the link in the email opens in a
 * NEW tab (which has an empty sessionStorage).
 */
export const AFTER_VERIFY_KEY = 'emc_after_verify'
const MAX_AGE_MS = 24 * 60 * 60 * 1000

type Stored = { path: string; at: number }

function read(storage: Storage | undefined, key: string): Stored | null {
  try {
    const raw = storage?.getItem(key)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const { path, at } = parsed as Partial<Stored>
    if (typeof path !== 'string' || typeof at !== 'number') return null

    return { path, at }
  } catch {
    return null
  }
}

function safeStorage(kind: 'session' | 'local'): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : kind === 'session' ? window.sessionStorage : window.localStorage
  } catch {
    return undefined
  }
}

/** Remembers a safe internal path; anything else (external, protocol-relative, backslash, javascript:) is ignored. */
export function rememberAfterVerify(path: string | null | undefined): boolean {
  const safe = safeEnrollmentRedirect(path)
  if (!safe) return false
  const value = JSON.stringify({ path: safe, at: Date.now() } satisfies Stored)
  try {
    safeStorage('session')?.setItem(AFTER_VERIFY_KEY, value)
    safeStorage('local')?.setItem(AFTER_VERIFY_KEY, value)
  } catch {
    return false
  }

  return true
}

/** The remembered safe path, or null. Does not clear it. */
export function peekAfterVerify(): string | null {
  const stored = read(safeStorage('session'), AFTER_VERIFY_KEY) ?? read(safeStorage('local'), AFTER_VERIFY_KEY)
  if (!stored) return null
  if (Date.now() - stored.at > MAX_AGE_MS) {
    clearAfterVerify()

    return null
  }

  return safeEnrollmentRedirect(stored.path)
}

export function clearAfterVerify(): void {
  try {
    safeStorage('session')?.removeItem(AFTER_VERIFY_KEY)
    safeStorage('local')?.removeItem(AFTER_VERIFY_KEY)
  } catch {
    /* storage unavailable */
  }
}
