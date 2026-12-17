import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import ProgramSharePage from '@/pages/public/ProgramSharePage'
import ShareLinkCard from '@/components/programs/details/ShareLinkCard'
import apiClient from '@/api/axios'
import { normalizeOverview } from '@/api/programAdminApi'

/**
 * Name-based program links: an old (alias) slug lands on the canonical address (keeping `/sessions/{code}`, `?src=wa`, the hash), and the
 * share card copies the REAL (percent-encoded) address while showing the readable one.
 */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))
vi.mock('@/components/profile/TimezonePrompt', () => ({ default: () => null }))
vi.mock('@/components/profile/TimezoneSelect', () => ({ default: () => null }))
vi.mock('@/contexts/AuthContext', () => {
  const auth = () => ({ refreshUser: vi.fn().mockResolvedValue(null) })
  return { useAuth: auth, useOptionalAuth: auth }
})
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>

const CANONICAL = 'التسويق-الرقمي'
const ENC = encodeURIComponent(CANONICAL)

function sharePayload(extra: Record<string, unknown> = {}) {
  return {
    success: true,
    data: {
      program: { id: 7, slug: CANONICAL, kind: 'course', title: 'التسويق الرقمي', is_free: true, price: 0, currency: 'EUR' },
      canonical_slug: CANONICAL,
      occurrences: [
        { id: 1, code: 'AB12CD', sequence: 1, title: null, starts_at_utc: '2026-12-20T20:00:00Z', ends_at_utc: '2026-12-20T21:30:00Z', schedule_timezone: 'Europe/Amsterdam', status: 'scheduled', revision: 0 },
      ],
      focus_code: null,
      viewer: { authenticated: false, timezone: 'Asia/Riyadh', registration_status: null, needs_timezone: false },
      action: { type: 'register', label_ar: 'سجّل', reason_ar: null, href: null, opens_at: null },
      registration: { is_open: true, seats_left: null },
      links: { share_url: null, session_url: null },
      ...extra,
    },
  }
}

function Where() {
  const l = useLocation()

  return <output data-testid="where">{`${l.pathname}${l.search}${l.hash}`}</output>
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/programs/:slug" element={<><ProgramSharePage /><Where /></>} />
        <Route path="/programs/:slug/sessions/:code" element={<><ProgramSharePage /><Where /></>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  get.mockReset()
  sessionStorage.clear()
})

describe('ProgramSharePage: an old slug moves to the canonical address', () => {
  it('keeps /sessions/{code}, ?src=wa and the hash, once, and still remembers WhatsApp as the source', async () => {
    get.mockResolvedValue({ data: sharePayload({ via_alias: true }) })
    renderAt('/programs/digital-marketing-old/sessions/AB12CD?src=wa#when')

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(`/programs/${ENC}/sessions/AB12CD?src=wa#when`))
    expect(get).toHaveBeenCalledWith('/programs/digital-marketing-old/sessions/AB12CD/share', expect.anything())
    await waitFor(() => expect(get).toHaveBeenCalledWith(`/programs/${ENC}/sessions/AB12CD/share`, expect.anything()))
    expect(get).toHaveBeenCalledTimes(2)
    expect(sessionStorage.getItem('emc:registration-source:7')).toBe('whatsapp')
  })

  it('the canonical Arabic address (encoded in the bar, decoded by the router) stays where it is', async () => {
    get.mockResolvedValue({ data: sharePayload() })
    renderAt(`/programs/${ENC}?src=wa`)

    await screen.findByTestId('occurrence-row-AB12CD')
    expect(screen.getByTestId('where')).toHaveTextContent(`/programs/${ENC}?src=wa`)
    expect(get).toHaveBeenCalledTimes(1)
    // the meeting link shown is readable; the copied one is the real (encoded) address
    expect(screen.getByTestId('share-link-AB12CD')).toHaveTextContent(`${window.location.origin}/programs/${CANONICAL}/sessions/AB12CD`)
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    await user.click(screen.getByTestId('copy-AB12CD'))
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/programs/${ENC}/sessions/AB12CD`)
  })
})

function overview(kind: 'workshop' | 'course', programUrl: string) {
  return normalizeOverview({
    data: {
      program: { id: 7, slug: CANONICAL, kind, title: 'التسويق الرقمي', status: 'published' },
      schedule: {
        timezone: 'Europe/Amsterdam',
        confirmed: true,
        occurrences: [{ id: 11, code: 'AB12CD', sequence: 1, title: 'اللقاء الافتتاحي', starts_at_utc: '2026-12-20T17:30:00Z', ends_at_utc: '2026-12-20T19:00:00Z' }],
      },
      share: { program_url: programUrl, registration_is_open: true },
      counts: {},
    },
  })
}

describe('ShareLinkCard: readable to people, real when copied or shared', () => {
  it('names the program as the link, copies the real URL and builds the WhatsApp link with src=wa', async () => {
    // the card hands out the joining page the server sends (/programs/{slug}), real (percent-encoded): never the public /workshops page,
    // which has no join button
    const real = `https://emc.test/programs/${ENC}`
    render(<ShareLinkCard overview={overview('workshop', `https://emc.test/programs/${ENC}`)} />)

    const row = screen.getByTestId('program-share-link')
    const open = within(row).getByTestId('program-share-link-open')
    expect(open).toHaveTextContent('التسويق الرقمي')
    expect(open).toHaveTextContent('فتح صفحة الانضمام للورشة')
    expect(open).toHaveAttribute('href', real)
    expect(open).toHaveAttribute('target', '_blank')
    expect(open).toHaveAttribute('rel', 'noopener noreferrer')
    // the field shows the readable path (no origin, so the name shows on a phone) in the normal font
    const field = within(row).getByDisplayValue(`/programs/${CANONICAL}`)
    expect(field.className).not.toMatch(/font-mono/)

    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await userEvent.click(within(row).getByRole('button', { name: 'نسخ الرابط' }))
    expect(writeText).toHaveBeenCalledWith(real)

    // a manual copy from the readable field still puts the real address on the clipboard
    const setData = vi.fn()
    fireEvent.copy(within(row).getByRole('textbox'), { clipboardData: { setData } })
    expect(setData).toHaveBeenCalledWith('text/plain', real)

    const wa = screen.getByTestId('share-whatsapp')
    expect(wa).toHaveTextContent('مشاركة عبر واتساب')
    expect(wa).toHaveAttribute('rel', 'noopener noreferrer')
    expect(wa).toHaveAttribute('target', '_blank')
    const href = wa.getAttribute('href') ?? ''
    expect(href.startsWith('https://wa.me/?text=')).toBe(true)
    expect(decodeURIComponent(href.slice('https://wa.me/?text='.length))).toBe(`التسويق الرقمي\n${real}?src=wa`)
  })

  it('an answer without program_url: the joining page is built from the stored slug on this origin, never /workshops', async () => {
    const real = `${window.location.origin}/programs/${ENC}`
    render(<ShareLinkCard overview={overview('workshop', '')} />)

    const row = screen.getByTestId('program-share-link')
    expect(within(row).getByTestId('program-share-link-open')).toHaveAttribute('href', real)
    expect(within(row).getByDisplayValue(`/programs/${CANONICAL}`)).toBeInTheDocument()
    expect(document.body.innerHTML).not.toContain('/workshops/')
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await userEvent.click(within(row).getByRole('button', { name: 'نسخ الرابط' }))
    expect(writeText).toHaveBeenCalledWith(real)
  })

  it('an unencoded Arabic program_url from the server: copy, WhatsApp and the open link are encoded; the field stays readable', async () => {
    const real = `https://emc.test/programs/${ENC}`
    render(<ShareLinkCard overview={overview('workshop', `https://emc.test/programs/${CANONICAL}`)} />)

    const row = screen.getByTestId('program-share-link')
    expect(within(row).getByTestId('program-share-link-open')).toHaveAttribute('href', real)
    expect(within(row).getByDisplayValue(`/programs/${CANONICAL}`)).toBeInTheDocument()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await userEvent.click(within(row).getByRole('button', { name: 'نسخ الرابط' }))
    expect(writeText).toHaveBeenCalledWith(real)
    const href = screen.getByTestId('share-whatsapp').getAttribute('href') ?? ''
    expect(decodeURIComponent(href.slice('https://wa.me/?text='.length))).toBe(`التسويق الرقمي\n${real}?src=wa`)
  })

  it('a course without program_url: the main link, WhatsApp and every meeting are built on the same joining page', () => {
    const base = `${window.location.origin}/programs/${ENC}`
    render(<ShareLinkCard overview={overview('course', '')} />)

    expect(screen.getByTestId('program-share-link-open')).toHaveAttribute('href', base)
    const href = screen.getByTestId('share-whatsapp').getAttribute('href') ?? ''
    expect(decodeURIComponent(href.slice('https://wa.me/?text='.length))).toBe(`التسويق الرقمي\n${base}?src=wa`)
    expect(within(screen.getByTestId('meeting-share-AB12CD')).getByTestId('meeting-share-AB12CD-open')).toHaveAttribute('href', `${base}/sessions/AB12CD`)
  })

  it('a server address with no program segment is not handed out: the card builds the joining page from the slug', () => {
    render(<ShareLinkCard overview={overview('workshop', 'https://emc.test/programs/')} />)
    expect(screen.getByTestId('program-share-link-open')).toHaveAttribute('href', `${window.location.origin}/programs/${ENC}`)
  })

  it('a course meeting row: its name opens /programs/{slug}/sessions/{code}, and «نسخ رابط اللقاء» copies the real URL', async () => {
    const real = `https://emc.test/programs/${ENC}/sessions/AB12CD`
    render(<ShareLinkCard overview={overview('course', `https://emc.test/programs/${ENC}`)} />)

    expect(screen.getByTestId('program-share-link-open')).toHaveTextContent('فتح صفحة الانضمام للدورة')
    const row = screen.getByTestId('meeting-share-AB12CD')
    const open = within(row).getByTestId('meeting-share-AB12CD-open')
    expect(open).toHaveTextContent('اللقاء الافتتاحي')
    expect(open).toHaveAttribute('href', real)

    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await userEvent.click(within(row).getByRole('button', { name: 'نسخ رابط اللقاء' }))
    expect(writeText).toHaveBeenCalledWith(real)
  })
})
