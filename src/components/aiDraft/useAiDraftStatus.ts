import { useEffect, useState } from 'react'
import type { AiDraftStatus } from '@/api/aiDraftApi'

/**
 * The status is fetched once per session (per signed-in token) and shared by every form that asks, so opening the
 * ticket page, then the task modal, then the ticket page again makes ONE request. A failed call is cached as «not
 * available» until the token changes or the page reloads: the button simply stays hidden and nothing retries in a loop.
 */
const TOKEN_KEY = 'emc_token'
const USER_KEY = 'emc_user'

let cache: { key: string; promise: Promise<AiDraftStatus> } | null = null

/** Changes when someone else signs in on the same page (the cookie-mode session has no token, hence the user too). */
const sessionKey = (): string => {
  try {
    return `${localStorage.getItem(TOKEN_KEY) ?? ''}|${localStorage.getItem(USER_KEY) ?? ''}`
  } catch {
    return ''
  }
}

const DISABLED: AiDraftStatus = { enabled: false, can: { ticket: false, task: false }, limits: { maxTextChars: 4000, maxImageBytes: 5 * 1024 * 1024, acceptedMimes: ['image/jpeg', 'image/png', 'image/webp'] } }

const loadStatus = (): Promise<AiDraftStatus> =>
  import('@/api/aiDraftApi').then((api) => api.fetchAiDraftStatus()).catch(() => DISABLED)

export function getAiDraftStatus(): Promise<AiDraftStatus> {
  const key = sessionKey()
  // The API module is loaded on demand: a form that never gets the button never pulls it in, and a failure to load
  // it (or to reach the server) is simply «not available».
  if (!cache || cache.key !== key) cache = { key, promise: loadStatus() }

  return cache.promise
}

/** For tests (and sign-out flows): forget the cached answer. */
export function resetAiDraftStatusCache(): void {
  cache = null
}

/** `null` while the answer is on its way. */
export function useAiDraftStatus(): AiDraftStatus | null {
  const [status, setStatus] = useState<AiDraftStatus | null>(null)

  useEffect(() => {
    let live = true
    void getAiDraftStatus().then((s) => {
      if (live) setStatus(s)
    })

    return () => {
      live = false
    }
  }, [])

  return status
}
