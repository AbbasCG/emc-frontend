import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import Login from '@/pages/Login'
import VerifyEmail from '@/pages/VerifyEmail'
import { AFTER_VERIFY_KEY, peekAfterVerify, rememberAfterVerify } from '@/utils/afterVerifyReturn'
import type { User } from '@/types'

/**
 * The way back to a program after sign-in or email verification: `?redirect=` is the canonical parameter, it keeps its own query and
 * hash, and only an internal path is ever followed (no open redirect).
 */
const login = vi.hoisted(() => vi.fn())
const authState = vi.hoisted(() => ({ user: null as { role: string } | null }))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ login, user: authState.user }) }))
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))

const BACKSLASH = String.fromCharCode(92)
const student = (): User => ({ id: 5, name: 'علي', email: 'ali@example.com', role: 'student' })

function Where() {
  const l = useLocation()

  return <p data-testid="where">{l.pathname + l.search + l.hash}</p>
}

function renderLogin(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

async function submitCredentials() {
  await userEvent.type(document.querySelector('input[type="email"]') as HTMLInputElement, 'ali@example.com')
  await userEvent.type(document.querySelector('input[type="password"]') as HTMLInputElement, 'Str0ng-Pass-9')
  await userEvent.click(document.querySelector('button[type="submit"]') as HTMLButtonElement)
}

beforeEach(() => {
  vi.clearAllMocks()
  authState.user = null
  sessionStorage.clear()
  localStorage.clear()
})

describe('Login return path', () => {
  it('returns to the program path with its query string and hash intact', async () => {
    login.mockResolvedValueOnce({ token: 't', user: student() })
    const target = '/programs/ws-1/sessions/AB12?ref=mail#top'
    renderLogin(`/login?redirect=${encodeURIComponent(target)}`)

    await submitCredentials()

    expect(await screen.findByTestId('where')).toHaveTextContent(target)
  })

  it('hands the whole encoded path on to the sign-up link', () => {
    const target = '/programs/ws-1?ref=mail#top'
    renderLogin(`/login?redirect=${encodeURIComponent(target)}`)

    expect(screen.getByRole('link', { name: /auth\.login\.signupLink/ })).toHaveAttribute('href', `/signup?redirect=${encodeURIComponent(target)}`)
  })

  it.each([
    ['a protocol-relative URL', '//evil.com'],
    ['a protocol-relative URL with a path', '//evil.com/programs/x'],
    ['a backslash path', `/${BACKSLASH}evil.com`],
    ['a backslash after a slash', `/${BACKSLASH}/evil.com`],
    ['an encoded backslash', '/%5Cevil.com'],
    ['a javascript: URL', 'javascript:alert(1)'],
    ['an absolute URL', 'https://evil.com/programs/x'],
    ['a path with a control character', '/\t/evil.com'],
  ])('refuses %s and lands on the dashboard instead', async (_label, bad) => {
    login.mockResolvedValueOnce({ token: 't', user: student() })
    renderLogin(`/login?redirect=${encodeURIComponent(bad)}`)

    // the sign-up link carries no unsafe target either
    expect(screen.getByRole('link', { name: /auth\.login\.signupLink/ })).toHaveAttribute('href', '/signup')
    await submitCredentials()

    const where = await screen.findByTestId('where')
    expect(where).toHaveTextContent(/^\/dashboard/)
    expect(where.textContent ?? '').not.toContain('evil')
  })

  it('refuses an unsafe `next` and an unsafe router state as well', async () => {
    login.mockResolvedValueOnce({ token: 't', user: student() })
    renderLogin(`/login?next=${encodeURIComponent('//evil.com')}`)
    await submitCredentials()

    expect(await screen.findByTestId('where')).toHaveTextContent(/^\/dashboard/)
  })
})

describe('VerifyEmail return', () => {
  function renderVerify(status: string) {
    return render(
      <MemoryRouter initialEntries={[`/verify-email?status=${status}`]}>
        <Routes>
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it('offers «العودة إلى البرنامج» to the remembered internal path, then clears it once used', async () => {
    authState.user = { role: 'student' }
    rememberAfterVerify('/programs/ws-1/sessions/AB12?ref=mail#top')
    renderVerify('success')

    const back = screen.getByTestId('verify-email-return')
    expect(back).toHaveTextContent('العودة إلى البرنامج')
    expect(back).toHaveAttribute('href', '/programs/ws-1/sessions/AB12?ref=mail#top')
    expect(peekAfterVerify()).not.toBeNull()

    await userEvent.click(back)
    expect(await screen.findByTestId('where')).toHaveTextContent('/programs/ws-1/sessions/AB12?ref=mail#top')
    expect(sessionStorage.getItem(AFTER_VERIFY_KEY)).toBeNull()
    expect(localStorage.getItem(AFTER_VERIFY_KEY)).toBeNull()
  })

  it('works for an already-verified account too', () => {
    authState.user = { role: 'student' }
    rememberAfterVerify('/programs/ws-1')
    renderVerify('already')

    expect(screen.getByTestId('verify-email-return')).toHaveAttribute('href', '/programs/ws-1')
  })

  it('a signed-out visitor is sent to sign in with the way back preserved', () => {
    rememberAfterVerify('/programs/ws-1?ref=mail')
    renderVerify('success')

    expect(screen.getByTestId('verify-email-return')).toHaveAttribute('href', `/login?redirect=${encodeURIComponent('/programs/ws-1?ref=mail')}`)
  })

  it('never offers a tampered or external path', () => {
    authState.user = { role: 'student' }
    sessionStorage.setItem(AFTER_VERIFY_KEY, JSON.stringify({ path: '//evil.com', at: Date.now() }))
    renderVerify('success')

    expect(screen.queryByTestId('verify-email-return')).not.toBeInTheDocument()
    expect(document.body.innerHTML).not.toContain('evil.com')
  })

  it('shows no return button when nothing was remembered, or when the link failed', () => {
    authState.user = { role: 'student' }
    renderVerify('success')
    expect(screen.queryByTestId('verify-email-return')).not.toBeInTheDocument()
  })

  it('does not offer the return on an invalid link', () => {
    authState.user = { role: 'student' }
    rememberAfterVerify('/programs/ws-1')
    renderVerify('invalid')

    expect(screen.queryByTestId('verify-email-return')).not.toBeInTheDocument()
  })
})
