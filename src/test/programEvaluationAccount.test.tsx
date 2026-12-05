import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import ProgramEvaluationPage from '@/pages/public/ProgramEvaluationPage'
import apiClient from '@/api/axios'

/** The evaluation link belongs to the session it was opened in: another account signing in (or this one signing out) closes it. */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))

const auth = vi.hoisted(() => ({ value: { isLoading: false, user: { id: 1 } } as { isLoading: boolean; user: { id: number } | null } }))
vi.mock('@/contexts/AuthContext', () => ({ useOptionalAuth: () => auth.value }))

const post = apiClient.post as unknown as ReturnType<typeof vi.fn>
const TOKEN = 'Q'.repeat(48)
const OPEN = { state: 'open', program: { title: 'ورشة', kind: 'workshop' }, questions: [] }

beforeEach(() => {
  post.mockReset()
  auth.value = { isLoading: false, user: { id: 1 } }
})

function ui() {
  return (
    <MemoryRouter>
      <ProgramEvaluationPage />
    </MemoryRouter>
  )
}

describe('/evaluate when the signed-in account changes', () => {
  it('drops the token and the form, and never sends the token again', async () => {
    post.mockResolvedValueOnce({ status: 200, data: { success: true, data: OPEN } })
    window.history.replaceState(null, '', `/evaluate#t=${TOKEN}`)
    const { rerender } = render(ui())
    await screen.findByTestId('evaluation-form')

    auth.value = { isLoading: false, user: { id: 2 } }
    rerender(ui())

    const box = await screen.findByTestId('evaluation-error')
    expect(box).toHaveTextContent('تغيّر الحساب')
    expect(screen.queryByTestId('evaluation-retry')).not.toBeInTheDocument()
    expect(sessionStorage.getItem('emc:program-evaluation-token')).toBeNull()
  })

  it('does not treat the session finishing its load as a change', async () => {
    post.mockResolvedValueOnce({ status: 200, data: { success: true, data: OPEN } })
    auth.value = { isLoading: true, user: null }
    window.history.replaceState(null, '', `/evaluate#t=${TOKEN}`)
    const { rerender } = render(ui())
    await screen.findByTestId('evaluation-form')

    auth.value = { isLoading: false, user: { id: 1 } }
    rerender(ui())
    expect(screen.getByTestId('evaluation-form')).toBeInTheDocument()
  })
})
