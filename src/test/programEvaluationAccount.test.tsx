import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import ProgramEvaluationPage, { SIGNIN_RETURN_KEY } from '@/pages/public/ProgramEvaluationPage'
import apiClient from '@/api/axios'

/**
 * The evaluation link is bound to its invitee on the server, so /evaluate needs a session: a guest is asked to sign in (no API call,
 * the token stays in this tab only, never in the URL), comes back to /evaluate and the same link opens. A change of account while
 * the page is open asks the server again (it answers NOT_INVITEE for anyone else). This replaced, on purpose, the older behaviour
 * that closed the link on any account change.
 */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))

const auth = vi.hoisted(() => ({ value: { isLoading: false, user: { id: 1 } } as { isLoading: boolean; user: { id: number } | null } }))
vi.mock('@/contexts/AuthContext', () => ({ useOptionalAuth: () => auth.value }))

const post = apiClient.post as unknown as ReturnType<typeof vi.fn>
const TOKEN = 'Q'.repeat(48)
const STORAGE_KEY = 'emc:program-evaluation-token'
const OPEN = { state: 'open', program: { title: 'ورشة', kind: 'workshop' }, questions: [] }
const ok = (data: unknown) => ({ status: 200, data: { success: true, data } })
const failed = (status: number, data: unknown) => Object.assign(new Error('failed'), { response: { status, data } })

beforeEach(() => {
  post.mockReset()
  sessionStorage.clear()
  auth.value = { isLoading: false, user: { id: 1 } }
})

function Where() {
  const l = useLocation()

  return <p data-testid="where">{l.pathname + l.search + l.hash}</p>
}

function ui() {
  return (
    <MemoryRouter initialEntries={['/evaluate']}>
      <Routes>
        <Route path="/evaluate" element={<ProgramEvaluationPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>
  )
}

describe('/evaluate needs the invitee signed in', () => {
  it('a guest gets «سجّل الدخول لتقييم البرنامج» without any API call; the sign-in link carries no token', async () => {
    auth.value = { isLoading: false, user: null }
    window.history.replaceState(null, '', `/evaluate#t=${TOKEN}`)
    render(ui())

    const box = await screen.findByTestId('evaluation-unusable')
    expect(box).toHaveAttribute('data-status', 'signin_required')
    expect(box).toHaveTextContent('سجّل الدخول لتقييم البرنامج')
    expect(post).not.toHaveBeenCalled()
    const link = screen.getByTestId('evaluation-signin')
    expect(link).toHaveAttribute('href', '/login?redirect=%2Fevaluate')
    expect(link.getAttribute('href')).not.toContain(TOKEN)
    expect(window.location.hash).toBe('')
    expect(sessionStorage.getItem(STORAGE_KEY)).toBe(TOKEN)
  })

  it('pressing «تسجيل الدخول» leaves for /login?redirect=/evaluate and KEEPS the token; back from sign-in the same link opens', async () => {
    auth.value = { isLoading: false, user: null }
    window.history.replaceState(null, '', `/evaluate#t=${TOKEN}`)
    const first = render(ui())
    await userEvent.click(await screen.findByTestId('evaluation-signin'))

    expect(await screen.findByTestId('where')).toHaveTextContent('/login?redirect=%2Fevaluate')
    expect(screen.getByTestId('where').textContent).not.toContain(TOKEN)
    // the page was left, but on the way to sign in: the token is still there for the way back
    expect(sessionStorage.getItem(STORAGE_KEY)).toBe(TOKEN)
    expect(sessionStorage.getItem(SIGNIN_RETURN_KEY)).toBe('1')
    first.unmount()

    // signed in, Login sends the user back to /evaluate (no fragment any more)
    auth.value = { isLoading: false, user: { id: 1 } }
    window.history.replaceState(null, '', '/evaluate')
    post.mockResolvedValueOnce(ok(OPEN))
    const second = render(ui())

    expect(await screen.findByTestId('evaluation-form')).toBeInTheDocument()
    expect(post).toHaveBeenCalledWith('/program-evaluations/inspect', { token: TOKEN }, expect.anything())
    expect(sessionStorage.getItem(SIGNIN_RETURN_KEY)).toBeNull()

    // leaving normally afterwards forgets the token again
    second.unmount()
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('an expired session (401 on inspect) is the same sign-in page, not an error', async () => {
    post.mockRejectedValueOnce(failed(401, { message: 'Unauthenticated.' }))
    window.history.replaceState(null, '', `/evaluate#t=${TOKEN}`)
    render(ui())

    expect(await screen.findByTestId('evaluation-unusable')).toHaveAttribute('data-status', 'signin_required')
    expect(screen.getByTestId('evaluation-signin')).toBeInTheDocument()
  })

  it('waits for the session to be known before asking the server', async () => {
    auth.value = { isLoading: true, user: null }
    window.history.replaceState(null, '', `/evaluate#t=${TOKEN}`)
    const { rerender } = render(ui())
    expect(screen.getByTestId('evaluation-loading')).toBeInTheDocument()
    expect(post).not.toHaveBeenCalled()

    post.mockResolvedValueOnce(ok(OPEN))
    auth.value = { isLoading: false, user: { id: 1 } }
    rerender(ui())
    expect(await screen.findByTestId('evaluation-form')).toBeInTheDocument()
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('another account signing in asks the server again, which refuses with NOT_INVITEE (no program detail shown)', async () => {
    post.mockResolvedValueOnce(ok(OPEN))
    window.history.replaceState(null, '', `/evaluate#t=${TOKEN}`)
    const { rerender } = render(ui())
    await screen.findByTestId('evaluation-form')

    post.mockRejectedValueOnce(failed(403, { success: false, code: 'NOT_INVITEE', message: 'x' }))
    auth.value = { isLoading: false, user: { id: 2 } }
    rerender(ui())

    const box = await screen.findByTestId('evaluation-unusable')
    expect(box).toHaveAttribute('data-status', 'not_invitee')
    expect(box).toHaveTextContent('هذا الرابط مرسل إلى حساب آخر. سجّل الدخول بالحساب الذي وصلته الدعوة.')
    expect(box).not.toHaveTextContent('ورشة')
    expect(post).toHaveBeenLastCalledWith('/program-evaluations/inspect', { token: TOKEN }, expect.anything())
  })

  it('signing out while the form is open turns the page into the sign-in page', async () => {
    post.mockResolvedValueOnce(ok(OPEN))
    window.history.replaceState(null, '', `/evaluate#t=${TOKEN}`)
    const { rerender } = render(ui())
    await screen.findByTestId('evaluation-form')

    auth.value = { isLoading: false, user: null }
    rerender(ui())
    await waitFor(() => expect(screen.getByTestId('evaluation-unusable')).toHaveAttribute('data-status', 'signin_required'))
    expect(screen.queryByTestId('evaluation-form')).not.toBeInTheDocument()
    expect(post).toHaveBeenCalledTimes(1)
  })
})
