import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import axios from 'axios'
import toast from '@/lib/toast'
import { invalidateTicketDetail } from '@/services/ticketDetailCache'
import * as authApi from '../api/authApi'
import { claimsBelongToAnotherAccount, resetSentSourceClaims, shareStoredSourceClaims } from '../api/sourceClaimsApi'
import { clearViaClaims } from '@/utils/registrationSource'
import type { RegisterAccountInput } from '../api/authApi'
import type { User } from '../types'
import {
  TOKEN_KEY,
  USER_KEY,
  SESSION_HINT_KEY,
  clearImpersonationSessionMarks,
  readCurrentAuthBackupFromLocal,
  readStoredImpersonationOriginal,
  writeImpersonationSessionBackup,
} from '@/lib/impersonationSession'
import { normalizeAuthLoginPayload, normalizeAuthUser } from '../utils/userIdentity'

export { TOKEN_KEY, USER_KEY } from '@/lib/impersonationSession'

interface AuthContextValue {
  user: User | null
  token: string | null
  isAuthenticated: boolean
  isLoading: boolean
  login: (email: string, password: string) => Promise<{ user: User; token: string }>
  registerAccount: (input: RegisterAccountInput) => Promise<{ user: User; token: string }>
  logout: () => void
  /** True when JWT represents a target user previewed by super_admin (session markers present). */
  isImpersonating: boolean
  /** Super-admin profile stored before impersonation snapshot — never the impersonated user. */
  impersonationOriginalUser: User | null
  startImpersonationPreview: (targetUserId: number) => Promise<void>
  stopImpersonationPreview: () => Promise<void>
  /** Re-fetch `/auth/me` after profile / avatar changes. Returns null if probe fails while session persists. */
  refreshUser: () => Promise<User | null>
}

const AuthContext = createContext<AuthContextValue | null>(null)

/**
 * Cached `/auth/me` payload from a previous session — only trusted while a token is
 * present, and refreshed by `hydrate()` on mount. A malformed entry is dropped.
 */
/** Sign-in: platform link claims handed to ANOTHER account on this browser are dropped (anonymous ones stay for this account). */
function forgetClaimsOfAnotherAccount(userId: number): void {
  if (!claimsBelongToAnotherAccount(userId)) return
  clearViaClaims()
  resetSentSourceClaims()
}

function readCachedUser(): User | null {
  if (!localStorage.getItem(TOKEN_KEY) && localStorage.getItem(SESSION_HINT_KEY) !== '1') return null
  const cached = localStorage.getItem(USER_KEY)
  if (!cached) return null
  try {
    return normalizeAuthUser(JSON.parse(cached) as unknown)
  } catch {
    localStorage.removeItem(USER_KEY)
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // Session bootstrap reads localStorage in lazy initialisers rather than from the
  // mount effect: the first render already reflects the stored session, so there is
  // no logged-out frame to flash and no cascading re-render.
  const [user, setUser] = useState<User | null>(readCachedUser)
  // Cached ticket details belong to one signed-in identity: any change of user (login, impersonation, restore, logout) drops them.
  const cacheOwner = user?.id ?? null
  useEffect(() => invalidateTicketDetail(), [cacheOwner])
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY))
  const [isLoading, setIsLoading] = useState(
    () => localStorage.getItem(TOKEN_KEY) != null || localStorage.getItem(SESSION_HINT_KEY) === '1',
  )
  const [impersonationOriginalUser, setImpersonationOriginalUser] = useState<User | null>(
    () => readStoredImpersonationOriginal()?.originalUser ?? null,
  )

  const isImpersonating = impersonationOriginalUser != null

  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY) && localStorage.getItem(SESSION_HINT_KEY) !== '1') return

    let cancelled = false

    async function hydrate() {
      try {
        const freshUser = await authApi.fetchMe()
        if (cancelled) return
        setUser(freshUser)
        localStorage.setItem(USER_KEY, JSON.stringify(freshUser))
      } catch (err) {
        if (cancelled) return
        // Only a definitive rejection of the credentials (401/419) means the
        // session is dead. A rate limit (429), a server error, or a dropped
        // connection says nothing about the session — wiping it there logged
        // users out on a busy /auth/me. Keep the cached identity instead.
        const status = axios.isAxiosError(err) ? err.response?.status : undefined
        if (status === 401 || status === 419) {
          localStorage.removeItem(TOKEN_KEY)
          localStorage.removeItem(USER_KEY)
          localStorage.removeItem(SESSION_HINT_KEY)
          setToken(null)
          setUser(null)
          clearImpersonationSessionMarks()
          setImpersonationOriginalUser(null)
        }
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    void hydrate()
    return () => {
      cancelled = true
    }
  }, [])

  // Every handler below closes only over stable setters/localStorage, so they are
  // identity-stable for the provider's lifetime — a requirement for the useMemo'd
  // context value to actually hold still between state changes.
  const login = useCallback(async (email: string, password: string) => {
    const payload = await authApi.login(email, password)
    const { token: newToken, user: newUser } = payload
    if (newToken) {
      localStorage.setItem(TOKEN_KEY, newToken)
      localStorage.removeItem(SESSION_HINT_KEY)
    } else {
      localStorage.removeItem(TOKEN_KEY)
      localStorage.setItem(SESSION_HINT_KEY, '1')
    }
    localStorage.setItem(USER_KEY, JSON.stringify(newUser))
    setToken(newToken || null)
    setUser(newUser)
    clearImpersonationSessionMarks()
    setImpersonationOriginalUser(null)
    // platform link claims made before signing in follow the account (never awaited, failures ignored); claims already handed to
    // ANOTHER account (its session ended without logout) are dropped first
    forgetClaimsOfAnotherAccount(newUser.id)
    void shareStoredSourceClaims(newUser.id)
    return payload
  }, [])

  const registerAccount = useCallback(async (input: RegisterAccountInput) => {
    const payload = await authApi.registerAccount(input)
    const { token: newToken, user: newUser } = payload
    if (newToken) {
      localStorage.setItem(TOKEN_KEY, newToken)
      localStorage.removeItem(SESSION_HINT_KEY)
    } else {
      localStorage.removeItem(TOKEN_KEY)
      localStorage.setItem(SESSION_HINT_KEY, '1')
    }
    localStorage.setItem(USER_KEY, JSON.stringify(newUser))
    setToken(newToken || null)
    setUser(newUser)
    clearImpersonationSessionMarks()
    setImpersonationOriginalUser(null)
    forgetClaimsOfAnotherAccount(newUser.id)
    void shareStoredSourceClaims(newUser.id)
    return payload
  }, [])

  const logout = useCallback(() => {
    void (async () => {
      try {
        await authApi.logoutRemote()
      } catch {
        /* always clear locally */
      }
      try {
        localStorage.removeItem(TOKEN_KEY)
        localStorage.removeItem(USER_KEY)
        localStorage.removeItem(SESSION_HINT_KEY)
      } catch {
        /* ignore */
      }
      try {
        sessionStorage.clear()
      } catch {
        /* ignore */
      }
      // platform link claims on this device belong to the person who opened the links, never to the next account
      clearViaClaims()
      resetSentSourceClaims()
      setToken(null)
      setUser(null)
      clearImpersonationSessionMarks()
      setImpersonationOriginalUser(null)
      window.location.assign('/login')
    })()
  }, [])

  const startImpersonationPreview = useCallback(async (targetUserId: number) => {
    if (readStoredImpersonationOriginal()) {
      toast.warning('وضع معاينة نشط بالفعل. أنِهِ الحالي قبل البدء بآخر.')
      throw new Error('already_impersonating')
    }

    const cur = readCurrentAuthBackupFromLocal()
    if (!cur?.user) {
      toast.error('تعذر قراءة الجلسة الحالية.')
      throw new Error('missing_session')
    }

    writeImpersonationSessionBackup(cur.token, cur.user)
    setImpersonationOriginalUser(cur.user)

    try {
      const raw = await authApi.postImpersonateUser(targetUserId)
      const { token: nextToken, user: nextUser } = normalizeAuthLoginPayload(raw)

      const usingCookieSession = localStorage.getItem(SESSION_HINT_KEY) === '1'
      if (!nextToken.trim() && !usingCookieSession) {
        throw new Error('missing_impersonation_token')
      }

      if (nextToken) localStorage.setItem(TOKEN_KEY, nextToken)
      else localStorage.removeItem(TOKEN_KEY)
      localStorage.setItem(USER_KEY, JSON.stringify(nextUser))
      setToken(nextToken || null)
      setUser(nextUser)

      toast.success(`تم بدء المعاينة عرض المنصّة كـ ${nextUser.name || 'مستخدم مستهدَف'}.`)
    } catch (e) {
      clearImpersonationSessionMarks()
      setImpersonationOriginalUser(null)
      throw e
    }
  }, [])

  const stopImpersonationPreview = useCallback(async () => {
    const fallback = readStoredImpersonationOriginal()

    try {
      const raw = await authApi.postImpersonateStop()
      try {
        const { token: restoredToken, user: restoredUser } = normalizeAuthLoginPayload(raw)
        const usingCookieSession = localStorage.getItem(SESSION_HINT_KEY) === '1'
        if (restoredToken.trim() || usingCookieSession) {
          if (restoredToken) localStorage.setItem(TOKEN_KEY, restoredToken)
          else localStorage.removeItem(TOKEN_KEY)
          localStorage.setItem(USER_KEY, JSON.stringify(restoredUser))
          setToken(restoredToken || null)
          setUser(restoredUser)
          clearImpersonationSessionMarks()
          setImpersonationOriginalUser(null)
          return
        }
      } catch {
        /* fall through — restore fallback */
      }
    } catch {
      /* fallback below */
    }

    if (fallback?.originalToken && fallback.originalUser?.id) {
      localStorage.setItem(TOKEN_KEY, fallback.originalToken)
      localStorage.setItem(USER_KEY, JSON.stringify(fallback.originalUser))
      setToken(fallback.originalToken)
      setUser(fallback.originalUser)
      clearImpersonationSessionMarks()
      setImpersonationOriginalUser(null)
      return
    }

    clearImpersonationSessionMarks()
    setImpersonationOriginalUser(null)
    throw new Error('stop_impersonation_failed')
  }, [])

  const refreshUser = useCallback(async () => {
    try {
      const fresh = await authApi.fetchMe()
      setUser(fresh)
      localStorage.setItem(USER_KEY, JSON.stringify(fresh))
      return fresh
    } catch {
      try {
        const cached = localStorage.getItem(USER_KEY)
        if (!cached) return null
        return normalizeAuthUser(JSON.parse(cached) as unknown)
      } catch {
        return null
      }
    }
  }, [])

  // 41+ consumers hang off this context — keep the value's identity tied to actual
  // auth-state changes, not to incidental re-renders of the provider's subtree host.
  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(user),
      isLoading,
      login,
      registerAccount,
      logout,
      isImpersonating,
      impersonationOriginalUser,
      startImpersonationPreview,
      stopImpersonationPreview,
      refreshUser,
    }),
    [
      user,
      token,
      isLoading,
      isImpersonating,
      impersonationOriginalUser,
      login,
      registerAccount,
      logout,
      startImpersonationPreview,
      stopImpersonationPreview,
      refreshUser,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// Provider + hook must share one module; Fast Refresh wants components-only exports.
// eslint-disable-next-line react-refresh/only-export-components -- paired hook for AuthProvider
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

/** Like `useAuth`, but null outside an `<AuthProvider>`: for public pages that only react to who is signed in. */
// eslint-disable-next-line react-refresh/only-export-components -- paired hook for AuthProvider
export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext)
}
