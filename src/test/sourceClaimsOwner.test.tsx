import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthProvider, useAuth, TOKEN_KEY, USER_KEY } from '@/contexts/AuthContext'
import * as authApi from '@/api/authApi'
import apiClient from '@/api/axios'
import { claimsBelongToAnotherAccount, resetSentSourceClaims, sendSourceClaims } from '@/api/sourceClaimsApi'
import { rememberedViaCode, rememberViaFromVisit, VIA_STORE_KEY, viaStoreOwnerId } from '@/utils/registrationSource'
import type { User } from '@/types'

/**
 * The via store belongs to ONE account (`owner_id`): a session that ends without `logout()` (expired token, a 401 elsewhere) leaves the
 * candidates in place, and the next account signing in on this browser must not get them. Anonymous candidates go to the first login.
 */

vi.mock('@/api/authApi', () => ({
  login: vi.fn(),
  registerAccount: vi.fn(),
  fetchMe: vi.fn(),
  postImpersonateUser: vi.fn(),
  postImpersonateStop: vi.fn(),
  logoutRemote: vi.fn(),
  forgotPassword: vi.fn(),
  resetPassword: vi.fn(),
}))
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn() } }))

const mockedLogin = vi.mocked(authApi.login)
const mockedRegister = vi.mocked(authApi.registerAccount)
const post = vi.mocked(apiClient.post)
const OK = { data: { success: true, data: { kept: [], ignored: [] } } }

const user = (id: number): User => ({ id, name: `حساب ${id}`, email: `user${id}@emc.test`, role: 'student' })

function Harness() {
  const auth = useAuth()

  return (
    <div>
      <p>{`user: ${auth.user?.id ?? 'none'}`}</p>
      <button onClick={() => void auth.login('a@emc.test', 'pw')}>login</button>
      <button
        onClick={() =>
          void auth.registerAccount({
            name: 'حساب تجريبي',
            email: 'new@emc.test',
            password: 'Secret123!',
            password_confirmation: 'Secret123!',
            country_code: 'SA',
            phone_country_code: '+966',
            phone: '500000000',
            city: 'الرياض',
            gender: 'male',
            accept_terms: true,
            age_confirmed: true,
          })
        }
      >
        register
      </button>
    </div>
  )
}

/** A fresh page life (new tab, reload): a new provider and nothing marked as sent. */
async function signIn(button: 'login' | 'register', id: number) {
  resetSentSourceClaims()
  const view = render(
    <AuthProvider>
      <Harness />
    </AuthProvider>,
  )
  await userEvent.click(screen.getByRole('button', { name: button }))
  await waitFor(() => expect(screen.getByText(`user: ${id}`)).toBeInTheDocument())
  // the share is fire-and-forget: let it settle
  await waitFor(() => expect(post.mock.results.every((r) => r.type !== 'incomplete')).toBe(true))
  await Promise.resolve()
  view.unmount()
}

/** The session ends WITHOUT logout(): the 401 handler / expiry clears the auth keys only. */
function sessionEndsWithoutLogout() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}

const sentCodes = (call: number) => (post.mock.calls[call][1] as { claims: Array<{ code: string }> }).claims.map((c) => c.code)

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  sessionStorage.clear()
  resetSentSourceClaims()
  post.mockResolvedValue(OK)
})

describe('the platform link store follows one account', () => {
  it('anonymous candidates go to the first login, which then owns them', async () => {
    rememberViaFromVisit('course', 12, '?via=course12')
    expect(viaStoreOwnerId()).toBeNull()
    mockedLogin.mockResolvedValue({ token: 't-7', user: user(7) })

    await signIn('login', 7)

    expect(sentCodes(0)).toEqual(['course12'])
    await waitFor(() => expect(viaStoreOwnerId()).toBe(7))
    expect(JSON.parse(localStorage.getItem(VIA_STORE_KEY) ?? '{}').owner_id).toBe(7)
  })

  it('the same account signing in again after its session expired keeps its candidates', async () => {
    rememberViaFromVisit('course', 12, '?via=course12')
    mockedLogin.mockResolvedValue({ token: 't-7', user: user(7) })
    await signIn('login', 7)
    await waitFor(() => expect(viaStoreOwnerId()).toBe(7))

    sessionEndsWithoutLogout()
    mockedLogin.mockResolvedValue({ token: 't-7b', user: user(7) })
    await signIn('login', 7)

    expect(rememberedViaCode('course', 12)).toBe('course12')
    expect(post).toHaveBeenCalledTimes(2)
    expect(sentCodes(1)).toEqual(['course12'])
    expect(viaStoreOwnerId()).toBe(7)
  })

  it('another account signing in after a session ended without logout gets nothing (login)', async () => {
    rememberViaFromVisit('course', 12, '?via=course12')
    mockedLogin.mockResolvedValue({ token: 't-7', user: user(7) })
    await signIn('login', 7)
    await waitFor(() => expect(viaStoreOwnerId()).toBe(7))

    sessionEndsWithoutLogout()
    mockedLogin.mockResolvedValue({ token: 't-8', user: user(8) })
    await signIn('login', 8)

    expect(post).toHaveBeenCalledTimes(1)
    expect(rememberedViaCode('course', 12)).toBeNull()
    expect(localStorage.getItem(VIA_STORE_KEY)).toBeNull()
  })

  it('another account created on this browser gets nothing either (sign-up)', async () => {
    rememberViaFromVisit('path', 4, '?via=path4444')
    mockedLogin.mockResolvedValue({ token: 't-7', user: user(7) })
    await signIn('login', 7)
    await waitFor(() => expect(viaStoreOwnerId()).toBe(7))

    sessionEndsWithoutLogout()
    mockedRegister.mockResolvedValue({ token: 't-9', user: user(9) })
    await signIn('register', 9)

    expect(post).toHaveBeenCalledTimes(1)
    expect(rememberedViaCode('path', 4)).toBeNull()
  })

  it('no other caller sends another account’s candidates (page view, verification)', async () => {
    rememberViaFromVisit('course', 12, '?via=course12')
    await sendSourceClaims([{ itemType: 'course', itemId: 12, code: 'course12', seenAt: new Date().toISOString() }], 7)
    expect(viaStoreOwnerId()).toBe(7)
    resetSentSourceClaims()
    post.mockClear()

    expect(claimsBelongToAnotherAccount(8)).toBe(true)
    expect(claimsBelongToAnotherAccount(7)).toBe(false)
    localStorage.setItem(USER_KEY, JSON.stringify(user(8)))
    await expect(sendSourceClaims([{ itemType: 'course', itemId: 12, code: 'course12', seenAt: new Date().toISOString() }])).resolves.toBeNull()
    expect(post).not.toHaveBeenCalled()
  })

  it('a failed answer binds nothing; an emptied store forgets its owner', async () => {
    rememberViaFromVisit('course', 12, '?via=course12')
    post.mockRejectedValueOnce(new Error('network'))
    await sendSourceClaims([{ itemType: 'course', itemId: 12, code: 'course12', seenAt: new Date().toISOString() }], 7)
    expect(viaStoreOwnerId()).toBeNull()

    await sendSourceClaims([{ itemType: 'course', itemId: 12, code: 'course12', seenAt: new Date().toISOString() }], 7)
    expect(viaStoreOwnerId()).toBe(7)
    post.mockResolvedValueOnce({ data: { success: true, data: { kept: [], ignored: [{ index: 0, reason: 'invalid' }] } } })
    resetSentSourceClaims()
    await sendSourceClaims([{ itemType: 'course', itemId: 12, code: 'course12', seenAt: new Date().toISOString() }], 7)
    expect(rememberedViaCode('course', 12)).toBeNull()
    expect(viaStoreOwnerId()).toBeNull()
    expect(localStorage.getItem(VIA_STORE_KEY)).toBeNull()
  })
})
