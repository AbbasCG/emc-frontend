import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import apiClient from '@/api/axios'
import PublicPageJoinPanel from '@/components/programJoin/PublicPageJoinPanel'

/**
 * «انضم الآن» on the public workshop / course page: the same share read and join as /programs/{slug}. Loading the page only READS the
 * share (never joins); one click is one POST with no source in it; the button is disabled while it runs; a visitor sees nothing (the
 * page's own registration CTA stays the way in). Fake data only.
 */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))
const session = vi.hoisted(() => ({ user: { id: 9, name: 'مشارك' } as { id: number; name: string } | null }))
vi.mock('@/contexts/AuthContext', () => {
  const auth = () => ({ user: session.user, isLoading: false, refreshUser: vi.fn().mockResolvedValue(null) })

  return { useAuth: auth, useOptionalAuth: () => (session.user ? auth() : null) }
})

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>
const post = apiClient.post as unknown as ReturnType<typeof vi.fn>
const MEETING_URL = 'https://zoom.example.com/j/1?pwd=x'

function share(action: Record<string, unknown>, registration_status: string | null = 'registered') {
  return {
    data: {
      success: true,
      data: {
        program: { id: 7, slug: 'ai-basics', kind: 'workshop', title: 'ورشة', cover_url: null, excerpt: null, instructor_name: null, is_free: true, price: 0, currency: 'EUR' },
        occurrences: [{ id: 1, code: 'AB12CD', sequence: 1, title: null, starts_at_utc: '2026-12-20T20:00:00Z', ends_at_utc: '2026-12-20T21:30:00Z', schedule_timezone: 'Europe/Amsterdam', starts_at_nl: '2026-12-20T20:00:00Z', ends_at_nl: '2026-12-20T21:30:00Z', status: 'scheduled', revision: 0 }],
        focus_code: null,
        viewer: { authenticated: true, timezone: 'Asia/Riyadh', registration_status, needs_timezone: false },
        action: { label_ar: null, reason_ar: null, href: null, opens_at: null, ...action },
        registration: { is_open: true, seats_left: null },
        links: { share_url: 'https://emc.test/programs/ai-basics', session_url: null },
      },
    },
  }
}

const renderPanel = (slug: string | null = 'ai-basics') =>
  render(
    <MemoryRouter initialEntries={['/workshops/ai-basics?via=ig12']}>
      <PublicPageJoinPanel slug={slug} />
    </MemoryRouter>,
  )

beforeEach(() => {
  get.mockReset()
  post.mockReset()
  session.user = { id: 9, name: 'مشارك' }
  vi.restoreAllMocks()
})

describe('PublicPageJoinPanel', () => {
  it('a visitor sees nothing and nothing is read', async () => {
    session.user = null
    const { container } = renderPanel()
    await new Promise((r) => setTimeout(r, 20))
    expect(container).toBeEmptyDOMElement()
    expect(get).not.toHaveBeenCalled()
    expect(post).not.toHaveBeenCalled()
  })

  it('opening the page only reads the share: no join call on load', async () => {
    get.mockResolvedValue(share({ type: 'join', label_ar: 'انضم' }))
    renderPanel()
    expect(await screen.findByTestId('action-join')).toHaveTextContent('انضم الآن')
    expect(screen.getByTestId('public-join-panel')).toHaveTextContent('الانضمام إلى اللقاء')
    expect(get).toHaveBeenCalledTimes(1)
    expect(get.mock.calls[0][0]).toBe('/programs/ai-basics/share')
    await new Promise((r) => setTimeout(r, 20))
    expect(post).not.toHaveBeenCalled()
  })

  it('one click is one POST, with no source in it; the button is disabled while it runs', async () => {
    get.mockResolvedValue(share({ type: 'join', label_ar: 'انضم' }))
    const tab = { closed: false, opener: {} as unknown, location: { href: 'about:blank' }, close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    let finish!: (v: unknown) => void
    post.mockReturnValueOnce(new Promise((res) => { finish = res }))
    renderPanel()

    const button = await screen.findByTestId('action-join')
    await userEvent.dblClick(button)
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith('/programs/ai-basics/join', {}, expect.anything())
    expect(JSON.stringify(post.mock.calls[0])).not.toMatch(/via|ig12|source/)
    await waitFor(() => expect(screen.getByTestId('action-join')).toBeDisabled())

    finish({ data: { success: true, data: { url: MEETING_URL } } })
    await waitFor(() => expect(tab.location.href).toBe(MEETING_URL))
    await waitFor(() => expect(screen.getByTestId('action-join')).not.toBeDisabled())
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('not open yet: the opening time, no join button', async () => {
    get.mockResolvedValue(share({ type: 'wait', opens_at: '2099-12-20T19:45:00Z' }))
    renderPanel()
    expect(await screen.findByTestId('public-join-panel')).toHaveTextContent('يفتح الانضمام')
    expect(screen.queryByTestId('action-join')).toBeNull()
  })

  it('ended: shown to an active registration only; a cancelled registration or «unavailable» shows nothing', async () => {
    get.mockResolvedValue(share({ type: 'ended', reason_ar: 'انتهى اللقاء' }))
    const first = renderPanel()
    expect(await screen.findByTestId('public-join-panel')).toBeInTheDocument()
    first.unmount()

    get.mockResolvedValue(share({ type: 'ended', reason_ar: 'انتهى اللقاء' }, 'cancelled'))
    const second = renderPanel()
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2))
    await new Promise((r) => setTimeout(r, 20))
    expect(second.container).toBeEmptyDOMElement()
    second.unmount()

    get.mockResolvedValue(share({ type: 'unavailable', reason_ar: 'التسجيل غير متاح' }))
    const third = renderPanel()
    await waitFor(() => expect(get).toHaveBeenCalledTimes(3))
    await new Promise((r) => setTimeout(r, 20))
    expect(third.container).toBeEmptyDOMElement()
  })

  it('register / log in / pay stay with the page\'s own CTA', async () => {
    get.mockResolvedValue(share({ type: 'register', label_ar: 'سجّل' }, null))
    const { container } = renderPanel()
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1))
    await new Promise((r) => setTimeout(r, 20))
    expect(container).toBeEmptyDOMElement()
  })
})
