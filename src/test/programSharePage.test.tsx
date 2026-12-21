import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import ProgramSharePage from '@/pages/public/ProgramSharePage'
import { fetchProgramShare } from '@/api/programJourneyApi'
import apiClient from '@/api/axios'
import { AFTER_VERIFY_KEY } from '@/utils/afterVerifyReturn'

/**
 * The public share + join page of a program. The share payload decides ONE primary action; the meeting link is returned only by the
 * join call, opened in a new tab after the click, and never rendered before it.
 */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))
vi.mock('@/components/profile/TimezonePrompt', () => ({
  default: ({ onSaved }: { onSaved?: (tz: string) => void }) => (
    <button type="button" data-testid="tz-prompt" onClick={() => onSaved?.('Asia/Riyadh')}>prompt</button>
  ),
}))
vi.mock('@/components/profile/TimezoneSelect', () => ({ default: () => <div data-testid="tz-select" /> }))
vi.mock('@/contexts/AuthContext', () => {
  const auth = () => ({ refreshUser: vi.fn().mockResolvedValue(null) })
  return { useAuth: auth, useOptionalAuth: auth }
})

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>
const post = apiClient.post as unknown as ReturnType<typeof vi.fn>

const MEETING_URL = 'https://zoom.example.com/j/123456789?pwd=secret'

type Over = {
  kind?: 'workshop' | 'course'
  action?: Record<string, unknown>
  viewer?: Record<string, unknown>
  occurrences?: Record<string, unknown>[]
  focus_code?: string | null
  registration?: Record<string, unknown>
}

function occ(code: string, sequence: number, start: string, end: string, extra: Record<string, unknown> = {}) {
  return {
    id: sequence,
    code,
    sequence,
    title: null,
    starts_at_utc: start,
    ends_at_utc: end,
    schedule_timezone: 'Europe/Amsterdam',
    starts_at_nl: start,
    ends_at_nl: end,
    status: 'scheduled',
    revision: 0,
    ...extra,
  }
}

function payload(o: Over = {}) {
  const kind = o.kind ?? 'workshop'

  return {
    success: true,
    data: {
      program: {
        id: 7,
        slug: kind === 'course' ? 'design-course' : 'ws-1',
        kind,
        title: kind === 'course' ? 'دورة التصميم' : 'ورشة التسويق',
        cover_url: 'https://cdn.example.com/cover.jpg',
        excerpt: 'وصف قصير',
        instructor_name: 'سارة',
        is_free: true,
        price: 0,
        currency: 'EUR',
      },
      occurrences: o.occurrences ?? [occ('AB12CD', 1, '2026-12-20T20:00:00Z', '2026-12-20T21:30:00Z')],
      focus_code: o.focus_code ?? null,
      viewer: { authenticated: true, timezone: 'Asia/Riyadh', registration_status: 'registered', needs_timezone: false, ...(o.viewer ?? {}) },
      action: { type: 'join', label_ar: 'انضم', reason_ar: null, href: null, opens_at: null, ...(o.action ?? {}) },
      registration: { is_open: true, seats_left: null, ...(o.registration ?? {}) },
      links: { share_url: 'https://emc.test/programs/ws-1', session_url: null },
    },
  }
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/programs/:slug" element={<ProgramSharePage />} />
        <Route path="/programs/:slug/sessions/:code" element={<ProgramSharePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

/**
 * The fixtures are dated 2026-12-20 (the first meeting 20:00Z, the join opening 19:50Z) and the page reads the real clock (an «ended»
 * program, a «wait» that turns into «join»): «now» is pinned before them so each test means the same on any day. Only `Date` is faked;
 * timers stay real. «the share page after review» is left on the real clock: its fixtures are relative to `Date.now()`.
 */
const FIXTURE_NOW = new Date('2026-12-20T19:00:00Z')
function pinFixtureClock() {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(FIXTURE_NOW)
  })
  afterEach(() => {
    vi.useRealTimers()
  })
}

const failed = (status: number, data: unknown) => Object.assign(new Error('failed'), { response: { status, data } })

beforeEach(() => {
  get.mockReset()
  post.mockReset()
  sessionStorage.clear()
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('/programs/:slug — the program and its time', () => {
  pinFixtureClock()

  it('shows the program, the kind badge, the cover and the meeting in the viewer zone first, Amsterdam as a reference', async () => {
    get.mockResolvedValueOnce(payload({ occurrences: [occ('AB12CD', 1, '2026-12-20T22:30:00Z', '2026-12-21T00:30:00Z')] }))
    renderAt('/programs/ws-1')

    expect(await screen.findByTestId('program-share')).toBeInTheDocument()
    expect(get).toHaveBeenCalledWith('/programs/ws-1/share', expect.anything())
    expect(screen.getByTestId('program-title')).toHaveTextContent('ورشة التسويق')
    expect(screen.getByTestId('program-kind')).toHaveTextContent('ورشة')
    expect(screen.getByTestId('program-cover')).toHaveAttribute('src', 'https://cdn.example.com/cover.jpg')
    // Riyadh 01:30 → 03:30 (UTC+3); Amsterdam 23:30 → 01:30 next day
    expect(screen.getByTestId('occurrence-range')).toHaveTextContent('01:30 – 03:30')
    expect(screen.getByTestId('occurrence-zone')).toHaveTextContent('توقيت الرياض')
    expect(screen.getByTestId('occurrence-reference')).toHaveTextContent('بتوقيت هولندا')
    expect(screen.getByTestId('occurrence-reference')).toHaveTextContent('23:30')
    // the date differs between the two zones: said so
    expect(screen.getByTestId('occurrence-date-differs')).toBeInTheDocument()
    expect(screen.getByTestId('program-zone-label')).toHaveTextContent('توقيت الرياض')
    expect(screen.getByTestId('program-share').closest('[dir="rtl"]')).not.toBeNull()
  })

  it('says when a meeting ends on the next day in the viewer zone', async () => {
    get.mockResolvedValueOnce(payload({ occurrences: [occ('AB12CD', 1, '2026-12-20T20:00:00Z', '2026-12-20T21:30:00Z')] }))
    renderAt('/programs/ws-1')

    await screen.findByTestId('program-share')
    expect(screen.getByTestId('occurrence-range')).toHaveTextContent('23:00 – 00:30')
    expect(screen.getByTestId('occurrence-next-day')).toHaveTextContent('ينتهي في اليوم التالي')
  })

  it('a viewer with no zone sees Amsterdam time, named as such, with no duplicate reference', async () => {
    get.mockResolvedValueOnce(payload({ viewer: { timezone: null, needs_timezone: true } }))
    renderAt('/programs/ws-1')

    await screen.findByTestId('program-share')
    expect(screen.getByTestId('occurrence-range')).toHaveTextContent('21:00 – 22:30')
    expect(screen.getByTestId('program-zone-label')).toHaveTextContent('بتوقيت هولندا')
    expect(screen.queryByTestId('occurrence-reference')).not.toBeInTheDocument()
  })

  it('offers the timezone prompt only when the server says the viewer needs one, and uses the zone once it is saved', async () => {
    get.mockResolvedValueOnce(payload({ viewer: { timezone: null, needs_timezone: true } }))
    get.mockResolvedValueOnce(payload({ viewer: { timezone: 'Asia/Riyadh', needs_timezone: false } }))
    renderAt('/programs/ws-1')

    await userEvent.click(await screen.findByTestId('tz-prompt'))
    await waitFor(() => expect(screen.getByTestId('program-zone-label')).toHaveTextContent('توقيت الرياض'))
    expect(screen.queryByTestId('tz-prompt')).not.toBeInTheDocument()
  })

  it('a signed-in viewer can change the zone; a guest cannot', async () => {
    get.mockResolvedValueOnce(payload())
    const { unmount } = renderAt('/programs/ws-1')
    await userEvent.click(await screen.findByTestId('program-change-zone'))
    expect(screen.getByTestId('program-zone-changer')).toBeInTheDocument()
    unmount()

    get.mockResolvedValueOnce(payload({ viewer: { authenticated: false, timezone: null, registration_status: null }, action: { type: 'login' } }))
    renderAt('/programs/ws-1')
    await screen.findByTestId('program-share')
    expect(screen.queryByTestId('program-change-zone')).not.toBeInTheDocument()
  })

  it('a program that is not public is one neutral «not found»', async () => {
    get.mockRejectedValueOnce(failed(404, { message: 'Not found' }))
    renderAt('/programs/nope')

    expect(await screen.findByTestId('program-not-found')).toHaveTextContent('هذا البرنامج غير متاح')
  })

  it('a server error is shown as an error with a retry, not as not-found', async () => {
    get.mockRejectedValueOnce(failed(500, { message: 'boom' }))
    renderAt('/programs/ws-1')

    expect(await screen.findByTestId('program-error')).toBeInTheDocument()
    expect(screen.queryByTestId('program-not-found')).not.toBeInTheDocument()
  })

  it('no meeting link is ever part of the rendered page', async () => {
    get.mockResolvedValueOnce(payload())
    renderAt('/programs/ws-1')

    await screen.findByTestId('program-share')
    expect(document.body.innerHTML).not.toMatch(/zoom\.example|meeting_link|meeting_url/)
  })
})

describe('the one primary action', () => {
  pinFixtureClock()

  it('login → «سجّل الدخول للتسجيل», returning to this exact path (query kept)', async () => {
    get.mockResolvedValueOnce(payload({ viewer: { authenticated: false, timezone: null, registration_status: null }, action: { type: 'login' } }))
    renderAt('/programs/ws-1?ref=mail')

    const link = await screen.findByTestId('action-login')
    expect(link).toHaveTextContent('سجّل الدخول للتسجيل')
    expect(link).toHaveAttribute('href', `/login?redirect=${encodeURIComponent('/programs/ws-1?ref=mail')}`)
  })

  it('register → «سجّل الآن» into the existing enrol flow (workshop and course)', async () => {
    get.mockResolvedValueOnce(payload({ action: { type: 'register' } }))
    const { unmount } = renderAt('/programs/ws-1')
    expect(await screen.findByTestId('action-register')).toHaveAttribute('href', '/workshops/ws-1#enroll')
    unmount()

    get.mockResolvedValueOnce(payload({ kind: 'course', action: { type: 'register' } }))
    renderAt('/programs/design-course')
    expect(await screen.findByTestId('action-register')).toHaveAttribute('href', '/courses/design-course#enroll')
    expect(screen.getByTestId('action-register')).toHaveTextContent('سجّل الآن')
  })

  it('verify_email → explanation, resend through the existing endpoint, and the way back is remembered', async () => {
    get.mockResolvedValueOnce(payload({ action: { type: 'verify_email' } }))
    post.mockResolvedValueOnce({ data: { message: 'أرسلنا رابطًا جديدًا.' } })
    renderAt('/programs/ws-1?ref=mail')

    // under a loaded CI run (the coverage pass) the page and the resend answer can take longer than the 1 s default
    const box = await screen.findByTestId('action-verify-email', {}, { timeout: 5000 })
    expect(box).toHaveTextContent('وثّق بريدك الإلكتروني')
    // remembered by an effect after the render: wait for it instead of reading it in the same tick
    await waitFor(() => expect(JSON.parse(sessionStorage.getItem(AFTER_VERIFY_KEY) ?? '{}').path).toBe('/programs/ws-1?ref=mail'), { timeout: 5000 })

    await userEvent.click(screen.getByTestId('action-resend-verification'))
    expect(post).toHaveBeenCalledWith('/auth/email/resend', {}, expect.anything())
    expect(await screen.findByTestId('resend-message', {}, { timeout: 5000 })).toHaveTextContent('أرسلنا رابطًا جديدًا.')
  })

  it('pay → «أكمل الدفع» with the payload href when it is internal; an off-site href is ignored', async () => {
    get.mockResolvedValueOnce(payload({ action: { type: 'pay', href: '/checkout/42' } }))
    const { unmount } = renderAt('/programs/ws-1')
    const link = await screen.findByTestId('action-pay')
    expect(link).toHaveTextContent('أكمل الدفع')
    expect(link).toHaveAttribute('href', '/checkout/42')
    unmount()

    get.mockResolvedValueOnce(payload({ action: { type: 'pay', href: 'https://evil.example/pay' } }))
    renderAt('/programs/ws-1')
    expect(await screen.findByTestId('action-pay')).toHaveAttribute('href', '/workshops/ws-1#enroll')
  })

  it('wait → «يفتح الانضمام في <local time>» as static text, no join button', async () => {
    get.mockResolvedValueOnce(payload({ action: { type: 'wait', opens_at: '2026-12-20T19:50:00Z' } }))
    renderAt('/programs/ws-1')

    const box = await screen.findByTestId('action-wait')
    expect(box).toHaveTextContent('يفتح الانضمام في')
    expect(box).toHaveTextContent('22:50')
    expect(box).toHaveTextContent('توقيت الرياض')
    expect(screen.queryByTestId('action-join')).not.toBeInTheDocument()
  })

  it.each([
    ['closed', 'التسجيل مغلق حاليًا', 'action-closed'],
    ['ended', 'انتهى هذا اللقاء', 'action-ended'],
    ['cancelled', 'أُلغي هذا اللقاء', 'action-cancelled'],
    ['unavailable', 'البرنامج غير متاح للتسجيل الآن', 'action-unavailable'],
  ])('%s → a clear message and no action button', async (type, text, testId) => {
    get.mockResolvedValueOnce(payload({ action: { type, reason_ar: 'سبب من الخادم' } }))
    renderAt('/programs/ws-1')

    const box = await screen.findByTestId(testId)
    expect(box).toHaveTextContent(text)
    expect(box).toHaveTextContent('سبب من الخادم')
    expect(screen.queryByRole('button', { name: /انضم/ })).not.toBeInTheDocument()
  })
})

describe('an ended or cancelled program keeps its page', () => {
  pinFixtureClock()

  const PAST = occ('OLD111', 1, '2020-03-01T17:00:00Z', '2020-03-01T18:30:00Z')

  it('ended: the details (title, price, meeting time) stay, the join is closed and the notice says «انتهى»; never the 404 text', async () => {
    get.mockResolvedValueOnce(payload({ occurrences: [PAST], action: { type: 'ended', reason_ar: 'انتهت الورشة.' }, registration: { is_open: false } }))
    renderAt('/programs/ws-1')

    expect(await screen.findByTestId('program-share')).toBeInTheDocument()
    expect(screen.getByTestId('program-title')).toHaveTextContent('ورشة التسويق')
    expect(screen.getByTestId('program-price')).toHaveTextContent('مجاني')
    expect(screen.getByTestId('occurrence-range')).toBeInTheDocument()
    expect(screen.getByTestId('action-ended')).toHaveTextContent('انتهى هذا البرنامج')
    expect(screen.getByTestId('action-ended')).toHaveTextContent('انتهت الورشة.')
    for (const id of ['action-join', 'action-register', 'action-login', 'action-pay', 'action-wait']) expect(screen.queryByTestId(id)).not.toBeInTheDocument()
    expect(screen.queryByTestId('program-not-found')).not.toBeInTheDocument()
  })

  it('ended course with one meeting still ahead: «انتهى هذا اللقاء» (the program as a whole has not ended)', async () => {
    get.mockResolvedValueOnce(payload({ kind: 'course', occurrences: [PAST, occ('NEW222', 2, '2099-01-01T17:00:00Z', '2099-01-01T18:00:00Z')], action: { type: 'ended' } }))
    renderAt('/programs/design-course')

    expect(await screen.findByTestId('action-ended')).toHaveTextContent('انتهى هذا اللقاء')
    expect(screen.getByTestId('occurrence-row-OLD111')).toBeInTheDocument()
    expect(screen.queryByTestId('action-join')).not.toBeInTheDocument()
  })

  it('cancelled program: every meeting is marked, the details stay, no join / register action', async () => {
    get.mockResolvedValueOnce(payload({ occurrences: [occ('CAN111', 1, '2026-12-20T20:00:00Z', '2026-12-20T21:30:00Z', { status: 'cancelled' })], action: { type: 'cancelled', reason_ar: 'أُلغيت الورشة.' }, registration: { is_open: false } }))
    renderAt('/programs/ws-1')

    expect(await screen.findByTestId('program-title')).toHaveTextContent('ورشة التسويق')
    expect(screen.getByTestId('action-cancelled')).toHaveTextContent('أُلغي هذا البرنامج')
    expect(screen.getByTestId('action-cancelled')).toHaveTextContent('أُلغيت الورشة.')
    expect(screen.getByTestId('program-meetings')).toHaveTextContent('أُلغي هذا اللقاء')
    for (const id of ['action-join', 'action-register', 'action-login', 'action-pay']) expect(screen.queryByTestId(id)).not.toBeInTheDocument()
    expect(screen.queryByTestId('program-not-found')).not.toBeInTheDocument()
  })
})

describe('join', () => {
  pinFixtureClock()

  function fakeTab() {
    return { closed: false, opener: {} as unknown, location: { href: 'about:blank' }, close: vi.fn() }
  }

  it('opens a blank tab on the click, points it at the returned URL, and never renders the URL', async () => {
    get.mockResolvedValueOnce(payload())
    const tab = fakeTab()
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    let finish!: (v: unknown) => void
    post.mockReturnValueOnce(new Promise((res) => { finish = res }))
    renderAt('/programs/ws-1')

    const button = await screen.findByTestId('action-join')
    expect(button).toHaveTextContent('انضم الآن')
    // nothing opens, and no URL exists anywhere, before the click
    expect(open).not.toHaveBeenCalled()
    expect(post).not.toHaveBeenCalled()
    expect(document.body.innerHTML).not.toContain('zoom.example')

    await userEvent.click(button)
    // the blank tab is opened synchronously (before the server answers); the meeting is not opened yet
    expect(open).toHaveBeenCalledWith('about:blank', '_blank')
    expect(tab.location.href).toBe('about:blank')
    expect(post).toHaveBeenCalledWith('/programs/ws-1/join', {}, expect.anything())

    finish({ data: { success: true, data: { url: MEETING_URL } } })
    await waitFor(() => expect(tab.location.href).toBe(MEETING_URL))
    expect(tab.opener).toBeNull()
    expect(document.body.innerHTML).not.toContain('zoom.example')
    expect(screen.queryByTestId('join-fallback')).not.toBeInTheDocument()
  })

  it('one click sends one request even if pressed twice quickly', async () => {
    get.mockResolvedValueOnce(payload())
    vi.spyOn(window, 'open').mockReturnValue(fakeTab() as unknown as Window)
    let finish!: (v: unknown) => void
    post.mockReturnValueOnce(new Promise((res) => { finish = res }))
    renderAt('/programs/ws-1')

    const button = await screen.findByTestId('action-join')
    await userEvent.dblClick(button)
    expect(post).toHaveBeenCalledTimes(1)
    finish({ data: { data: { url: MEETING_URL } } })
  })

  it('a blocked popup falls back to a link to open and copy, shown only after the join succeeded', async () => {
    get.mockResolvedValueOnce(payload())
    vi.spyOn(window, 'open').mockReturnValue(null)
    post.mockResolvedValueOnce({ data: { success: true, data: { url: MEETING_URL } } })
    renderAt('/programs/ws-1')

    expect(screen.queryByTestId('join-fallback')).not.toBeInTheDocument()
    await userEvent.click(await screen.findByTestId('action-join'))

    const box = await screen.findByTestId('join-fallback')
    expect(screen.getByTestId('join-fallback-open')).toHaveAttribute('href', MEETING_URL)
    expect(screen.getByTestId('join-fallback-open')).toHaveAttribute('rel', expect.stringContaining('noopener'))
    expect(screen.getByTestId('join-fallback-input')).toHaveValue(MEETING_URL)
    expect(box).toHaveTextContent('منع المتصفح')
  })

  it('refuses a non-http meeting URL', async () => {
    get.mockResolvedValueOnce(payload())
    const tab = { closed: false, opener: null, location: { href: 'about:blank' }, close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    post.mockResolvedValueOnce({ data: { data: { url: 'javascript:alert(1)' } } })
    renderAt('/programs/ws-1')

    await userEvent.click(await screen.findByTestId('action-join'))
    expect(await screen.findByTestId('join-error')).toHaveAttribute('data-code', 'NO_LINK')
    expect(tab.location.href).toBe('about:blank')
    expect(tab.close).toHaveBeenCalled()
  })

  it.each([
    ['NOT_ENROLLED', 'لا يوجد تسجيل فعّال'],
    ['NOT_YET_OPEN', 'لم يفتح الانضمام بعد'],
    ['ENDED', 'انتهى هذا اللقاء'],
    ['CANCELLED', 'أُلغي هذا اللقاء'],
    ['NO_LINK', 'لم يُضَف رابط اللقاء'],
    ['EMAIL_NOT_VERIFIED', 'وثّق بريدك الإلكتروني'],
  ])('%s is shown in Arabic and the blank tab is closed', async (code, text) => {
    get.mockResolvedValueOnce(payload())
    const tab = fakeTab()
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    post.mockRejectedValueOnce(failed(code === 'NOT_ENROLLED' ? 403 : 422, { code, message: 'english message', opens_at: '2026-12-20T19:50:00Z' }))
    renderAt('/programs/ws-1')

    await userEvent.click(await screen.findByTestId('action-join'))
    const box = await screen.findByTestId('join-error')
    expect(box).toHaveAttribute('data-code', code)
    expect(box).toHaveTextContent(text)
    expect(box).not.toHaveTextContent('english message')
    expect(tab.close).toHaveBeenCalled()
    expect(tab.location.href).toBe('about:blank')
  })

  it('NOT_YET_OPEN names the local opening time; NOT_ENROLLED offers to register; EMAIL_NOT_VERIFIED remembers the way back', async () => {
    get.mockResolvedValueOnce(payload())
    vi.spyOn(window, 'open').mockReturnValue(fakeTab() as unknown as Window)
    post.mockRejectedValueOnce(failed(422, { code: 'NOT_YET_OPEN', opens_at: '2026-12-20T19:50:00Z' }))
    renderAt('/programs/ws-1')

    await userEvent.click(await screen.findByTestId('action-join'))
    expect(await screen.findByTestId('join-opens-at')).toHaveTextContent('22:50')

    post.mockRejectedValueOnce(failed(403, { code: 'NOT_ENROLLED' }))
    await userEvent.click(screen.getByTestId('action-join'))
    await waitFor(() => expect(screen.getByTestId('join-enroll')).toHaveAttribute('href', '/workshops/ws-1#enroll'))

    post.mockRejectedValueOnce(failed(403, { code: 'EMAIL_NOT_VERIFIED' }))
    await userEvent.click(screen.getByTestId('action-join'))
    await screen.findByTestId('join-recheck')
    expect(JSON.parse(sessionStorage.getItem(AFTER_VERIFY_KEY) ?? '{}').path).toBe('/programs/ws-1')
  })

  it('a network failure is a message, not a crash', async () => {
    get.mockResolvedValueOnce(payload())
    vi.spyOn(window, 'open').mockReturnValue(fakeTab() as unknown as Window)
    post.mockRejectedValueOnce(new Error('Network Error'))
    renderAt('/programs/ws-1')

    await userEvent.click(await screen.findByTestId('action-join'))
    expect(await screen.findByTestId('join-error')).toHaveTextContent('تعذّر الاتصال بالخادم')
  })
})

describe('a course', () => {
  pinFixtureClock()

  const COURSE_OCCS = [
    occ('AAA111', 1, '2026-12-20T20:00:00Z', '2026-12-20T21:00:00Z'),
    occ('BBB222', 2, '2026-12-27T20:00:00Z', '2026-12-27T21:00:00Z', { status: 'cancelled' }),
    occ('CCC333', 3, '2027-01-03T20:00:00Z', '2027-01-03T21:00:00Z'),
  ]

  it('lists every meeting with its own link and a copy button, marks a cancelled one and the focused one', async () => {
    get.mockResolvedValueOnce(payload({ kind: 'course', occurrences: COURSE_OCCS, focus_code: 'CCC333', action: { type: 'register' } }))
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    renderAt('/programs/design-course/sessions/CCC333')

    expect(await screen.findByTestId('program-share')).toBeInTheDocument()
    expect(get).toHaveBeenCalledWith('/programs/design-course/sessions/CCC333/share', expect.anything())
    expect(screen.getByTestId('program-kind')).toHaveTextContent('دورة')
    for (const c of ['AAA111', 'BBB222', 'CCC333']) expect(screen.getByTestId(`occurrence-row-${c}`)).toBeInTheDocument()
    expect(screen.getByTestId('occurrence-row-BBB222')).toHaveTextContent('أُلغي')
    expect(screen.getByTestId('occurrence-row-CCC333')).toHaveAttribute('data-focused', 'true')
    expect(screen.getByTestId('share-link-AAA111')).toHaveTextContent(`${window.location.origin}/programs/design-course/sessions/AAA111`)

    await user.click(screen.getByTestId('copy-AAA111'))
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/programs/design-course/sessions/AAA111`)
    expect(await screen.findByText('تم النسخ')).toBeInTheDocument()
  })

  it('«نسخ رابط الصفحة» copies this joining page itself, never the public /workshops page', async () => {
    get.mockResolvedValueOnce(payload({ kind: 'workshop' }))
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    renderAt('/programs/ws-1')

    await user.click(await screen.findByTestId('copy-program-link'))
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/programs/ws-1`)
  })

  it('the share answer\'s public page link is read as the joining page on the same host', async () => {
    const body = payload({ kind: 'workshop' })
    body.data.links = { share_url: 'https://emc.test/workshops/ws-1?x=1', session_url: null }
    get.mockResolvedValueOnce(body)
    const share = await fetchProgramShare('ws-1')
    expect(share.links.shareUrl).toBe('https://emc.test/programs/ws-1')
    const bad = payload({ kind: 'workshop' })
    bad.data.links = { share_url: 'javascript:alert(1)', session_url: null }
    get.mockResolvedValueOnce(bad)
    expect((await fetchProgramShare('ws-1')).links.shareUrl).toBeNull()
  })

  it('joins THIS meeting through its own route', async () => {
    get.mockResolvedValueOnce(payload({ kind: 'course', occurrences: COURSE_OCCS, focus_code: 'CCC333' }))
    const tab = { closed: false, opener: null, location: { href: 'about:blank' }, close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    post.mockResolvedValueOnce({ data: { data: { url: MEETING_URL } } })
    renderAt('/programs/design-course/sessions/CCC333')

    await userEvent.click(await screen.findByTestId('action-join'))
    expect(post).toHaveBeenCalledWith('/programs/design-course/sessions/CCC333/join', {}, expect.anything())
    await waitFor(() => expect(tab.location.href).toBe(MEETING_URL))
  })
})

describe('the share page after review', () => {
  it('«غير توقيتي» is never a dead end: it opens the changer even when the account still needs a zone (prompt hidden meanwhile)', async () => {
    get.mockResolvedValueOnce(payload({ viewer: { timezone: null, needs_timezone: true } }))
    renderAt('/programs/ws-1')

    expect(await screen.findByTestId('tz-prompt')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('program-change-zone'))
    expect(screen.getByTestId('program-zone-changer')).toBeInTheDocument()
    expect(screen.queryByTestId('tz-prompt')).not.toBeInTheDocument()
  })

  it('a saved zone the runtime rejects opens the changer by itself instead of a silent fallback', async () => {
    get.mockResolvedValueOnce(payload({ viewer: { timezone: 'Mars/Olympus', needs_timezone: false } }))
    renderAt('/programs/ws-1')

    expect(await screen.findByTestId('program-zone-changer')).toBeInTheDocument()
    expect(screen.getByTestId('program-zone-label')).toHaveTextContent('بتوقيت هولندا')
  })

  it('«wait» becomes «join» by itself when the opening time passes (timer), without a reload', async () => {
    get.mockResolvedValueOnce(payload({ action: { type: 'wait', opens_at: new Date(Date.now() + 700).toISOString() } }))
    renderAt('/programs/ws-1')

    expect(await screen.findByTestId('action-wait')).toBeInTheDocument()
    expect(await screen.findByTestId('action-join', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.queryByTestId('action-wait')).not.toBeInTheDocument()
    expect(screen.getByTestId('program-action')).toHaveAttribute('data-action', 'join')
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('«wait» becomes «join» when a hidden tab becomes visible again after the opening time', async () => {
    const opens = Date.now() + 60_000
    get.mockResolvedValueOnce(payload({ action: { type: 'wait', opens_at: new Date(opens).toISOString() } }))
    renderAt('/programs/ws-1')
    await screen.findByTestId('action-wait')

    vi.spyOn(Date, 'now').mockReturnValue(opens + 1000)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(await screen.findByTestId('action-join')).toBeInTheDocument()
  })

  it('a refused clipboard says so instead of failing silently', async () => {
    get.mockResolvedValueOnce(payload({ kind: 'course', occurrences: [occ('AB12CD', 1, '2026-12-20T20:00:00Z', '2026-12-20T21:30:00Z')] }))
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } })
    const exec = vi.fn().mockReturnValue(false)
    Object.defineProperty(document, 'execCommand', { configurable: true, value: exec })
    renderAt('/programs/design-course')

    await userEvent.click(await screen.findByTestId('copy-AB12CD'))
    expect(await screen.findByText('تعذّر النسخ، انسخه يدويًا')).toBeInTheDocument()
    if (original) Object.defineProperty(navigator, 'clipboard', original)
  })
})

describe('the program-level button follows the meeting the SERVER named', () => {
  pinFixtureClock()

  const OCCS = [
    occ('AAA111', 1, '2026-12-20T20:00:00Z', '2026-12-20T21:00:00Z'),
    occ('CCC333', 3, '2027-01-03T20:00:00Z', '2027-01-03T21:00:00Z'),
  ]

  it('sends action.target_code in the body of the program-level join, not a meeting worked out from the clock', async () => {
    get.mockResolvedValueOnce(payload({ kind: 'course', occurrences: OCCS, action: { type: 'join', target_code: 'CCC333' } }))
    const tab = { closed: false, opener: null, location: { href: 'about:blank' }, close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    post.mockResolvedValueOnce({ data: { data: { url: MEETING_URL } } })
    renderAt('/programs/design-course')

    await userEvent.click(await screen.findByTestId('action-join'))
    expect(post).toHaveBeenCalledWith('/programs/design-course/join', { code: 'CCC333' }, expect.anything())
    await waitFor(() => expect(tab.location.href).toBe(MEETING_URL))
  })

  it('a course the server could not point at a meeting is refused with SESSION_REQUIRED, said in Arabic', async () => {
    get.mockResolvedValueOnce(payload({ kind: 'course', occurrences: OCCS, action: { type: 'join', target_code: null } }))
    vi.spyOn(window, 'open').mockReturnValue(null)
    post.mockRejectedValueOnce(failed(422, { success: false, code: 'SESSION_REQUIRED', message: 'اختر اللقاء' }))
    renderAt('/programs/design-course')

    await userEvent.click(await screen.findByTestId('action-join'))
    expect(post).toHaveBeenCalledWith('/programs/design-course/join', {}, expect.anything())
    const error = await screen.findByTestId('join-error')
    expect(error).toHaveAttribute('data-code', 'SESSION_REQUIRED')
    expect(error).toHaveTextContent('اختر اللقاء')
  })
})
