import { StrictMode } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { AxiosError, AxiosHeaders } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { JoinCards, WorkshopSuggestions } from '@/api/studentProgramJoinApi'

const h = vi.hoisted(() => ({
  fetchCards: vi.fn(),
  fetchSuggestions: vi.fn(),
  reportSeen: vi.fn(),
  reportEngaged: vi.fn(),
  join: vi.fn(),
  register: vi.fn(),
  resend: vi.fn(),
  user: { id: 7 } as { id: number } | null,
  isImpersonating: false,
}))

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: h.user, isImpersonating: h.isImpersonating }) }))
vi.mock('@/api/studentProgramJoinApi', async (orig) => ({
  ...(await orig<typeof import('@/api/studentProgramJoinApi')>()),
  fetchProgramJoinCards: h.fetchCards,
  fetchWorkshopSuggestions: h.fetchSuggestions,
  reportSuggestionSeen: h.reportSeen,
  reportSuggestionEngaged: h.reportEngaged,
}))
vi.mock('@/api/programJourneyApi', async (orig) => ({
  ...(await orig<typeof import('@/api/programJourneyApi')>()),
  joinProgram: h.join,
}))
vi.mock('@/api/registrationsApi', () => ({ registerSignedInForCourse: h.register }))
vi.mock('@/api/authApi', async (orig) => ({ ...(await orig<typeof import('@/api/authApi')>()), resendMyVerification: h.resend }))

import { STUDENT_SCOPE_REFRESH_EVENT } from '@/api/studentApi'
import { ProgramJoinError } from '@/api/programJourneyApi'
import ProgramJoinProvider from '@/components/programJoin/ProgramJoinProvider'
import { resetJoinCardShownStore } from '@/components/programJoin/joinCardShownStore'
import { ProgramJoinContext } from '@/components/programJoin/programJoinContext'
import ProgramJoinStickyCard from '@/components/programJoin/ProgramJoinStickyCard'
import WorkshopSuggestionsSection from '@/components/programJoin/WorkshopSuggestionsSection'
import { normalizeJoinCards, normalizeWorkshopSuggestions } from '@/api/studentProgramJoinApi'

const MEETING_URL = 'https://meet.example/abc'
const T0 = Date.parse('2026-12-10T17:00:00Z')
const iso = (ms: number) => new Date(ms).toISOString()

function card(id: number, o: { opensAt: number; startsAt?: number; endsAt: number; state?: 'open' | 'upcoming'; title?: string; course?: string; blocked?: string | null; kind?: 'workshop' | 'course'; code?: string | null }) {
  return {
    course: { id: 100 + id, slug: `ws-${id}`, title: o.course ?? `ورشة ${id}`, kind: o.kind ?? 'workshop', cover_url: null },
    occurrence: { id, code: o.code ?? null, title: o.title ?? null, starts_at: iso(o.startsAt ?? o.opensAt + 10 * 60_000), ends_at: iso(o.endsAt), opens_at: iso(o.opensAt) },
    state: o.state ?? (o.opensAt <= Date.now() ? 'open' : 'upcoming'),
    blocked: o.blocked ?? null,
    join: { slug: `ws-${id}`, code: o.code ?? null },
  }
}

function cards(items: unknown[], hint: string | null = 'Asia/Riyadh'): JoinCards {
  return normalizeJoinCards({ data: { server_now: iso(Date.now()), timezone_hint: hint, items } })
}

function renderShell(children: React.ReactNode = <ProgramJoinStickyCard />) {
  return render(
    <MemoryRouter>
      <ProgramJoinProvider>{children}</ProgramJoinProvider>
    </MemoryRouter>,
  )
}

function fakeTab() {
  return { closed: false, opener: {} as unknown, location: { href: 'about:blank' }, close: vi.fn() }
}

beforeEach(() => {
  sessionStorage.clear()
  resetJoinCardShownStore()
  h.user = { id: 7 }
  h.fetchCards.mockReset()
  h.fetchSuggestions.mockReset()
  h.reportSeen.mockReset().mockResolvedValue(undefined)
  h.reportEngaged.mockReset().mockResolvedValue(undefined)
  h.isImpersonating = false
  h.join.mockReset()
  h.register.mockReset()
  h.resend.mockReset()
  localStorage.removeItem('emc_after_verify')
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('center join card', () => {
  it('opens once per meeting per session, names the time in the participant zone, «لاحقًا» closes it for good', async () => {
    const now = Date.now()
    h.fetchCards.mockResolvedValue(cards([card(1, { opensAt: now - 60_000, endsAt: now + 3600_000, course: 'ورشة الذكاء' })]))
    const first = renderShell(null)

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(within(dialog).getByRole('heading', { name: 'ورشة الذكاء' })).toBeInTheDocument()
    expect(within(dialog).getByTestId('join-center-time').textContent).toContain('توقيت الرياض')
    expect(sessionStorage.getItem('emc:join-card-shown:7:1')).toBe('1')

    fireEvent.click(within(dialog).getByTestId('join-center-later'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    first.unmount()

    // same session, same meeting: never again (a new dashboard mount, a refetch…)
    renderShell(null)
    await waitFor(() => expect(h.fetchCards).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('several open meetings = one card with a «انضم الآن» per row; a blocked one says why instead', async () => {
    const now = Date.now()
    h.fetchCards.mockResolvedValue(
      cards([
        card(1, { opensAt: now - 60_000, endsAt: now + 3600_000, course: 'دورة البيانات', kind: 'course', code: 'M2', title: 'اللقاء الثاني' }),
        card(2, { opensAt: now - 30_000, endsAt: now + 3600_000 }),
        card(3, { opensAt: now - 30_000, endsAt: now + 3600_000, blocked: 'NO_LINK' }),
      ]),
    )
    renderShell(null)

    const dialog = await screen.findByRole('dialog')
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(within(dialog).getAllByTestId('join-center-row')).toHaveLength(3)
    expect(within(dialog).getAllByTestId('join-now')).toHaveLength(2)
    expect(within(dialog).getByText('اللقاء الثاني')).toBeInTheDocument()
    expect(within(dialog).getByTestId('join-center-blocked').textContent).toContain('لم يُضَف رابط اللقاء بعد')
  })

  it('a blocked open meeting neither opens the card nor uses up its popup; it pops once the block clears', async () => {
    const now = Date.now()
    const blocked = card(5, { opensAt: now - 60_000, endsAt: now + 3600_000, blocked: 'NO_LINK' })
    h.fetchCards.mockResolvedValueOnce(cards([blocked])).mockResolvedValue(cards([{ ...blocked, blocked: null }]))
    renderShell()

    expect(await screen.findByTestId('join-sticky-blocked')).toHaveTextContent('لم يُضَف رابط اللقاء بعد')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(sessionStorage.getItem('emc:join-card-shown:7:5')).toBeNull()

    // the instructor adds the link: the next load clears the block and the card pops up (once)
    await act(async () => { window.dispatchEvent(new Event('emc-program-join-refresh')) })
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(sessionStorage.getItem('emc:join-card-shown:7:5')).toBe('1')
  })

  it('a blocked meeting shown as an extra row in a card opened for another is not marked', async () => {
    const now = Date.now()
    h.fetchCards.mockResolvedValue(
      cards([card(1, { opensAt: now - 60_000, endsAt: now + 3600_000 }), card(2, { opensAt: now - 60_000, endsAt: now + 3600_000, blocked: 'EMAIL_NOT_VERIFIED' })]),
    )
    renderShell(null)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getAllByTestId('join-center-row')).toHaveLength(2)
    expect(sessionStorage.getItem('emc:join-card-shown:7:1')).toBe('1')
    expect(sessionStorage.getItem('emc:join-card-shown:7:2')).toBeNull()
  })

  it('Escape closes the card and focus goes back to where it was', async () => {
    const opener = document.createElement('button')
    document.body.appendChild(opener)
    opener.focus()
    const now = Date.now()
    h.fetchCards.mockResolvedValue(cards([card(1, { opensAt: now - 60_000, endsAt: now + 3600_000 })]))
    renderShell(null)

    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })

  it('«انضم الآن» joins once however often it is clicked, through the popup-safe tab, then closes the card', async () => {
    const now = Date.now()
    h.fetchCards.mockResolvedValue(cards([card(1, { opensAt: now - 60_000, endsAt: now + 3600_000, kind: 'course', code: 'M1' })]))
    const tab = fakeTab()
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    let resolve: (u: string) => void = () => {}
    h.join.mockReturnValue(new Promise<string>((r) => { resolve = r }))
    renderShell(null)

    const button = await screen.findByTestId('join-now')
    fireEvent.click(button)
    fireEvent.click(button)
    fireEvent.click(button)
    expect(h.join).toHaveBeenCalledTimes(1)
    expect(h.join).toHaveBeenCalledWith('ws-1', 'M1', null)
    expect(button).toBeDisabled()
    expect(tab.location.href).toBe('about:blank')

    await act(async () => resolve(MEETING_URL))
    expect(tab.location.href).toBe(MEETING_URL)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('shows a refusal in Arabic (NOT_YET_OPEN with its opening time in the participant zone)', async () => {
    const now = Date.now()
    h.fetchCards.mockResolvedValue(cards([card(1, { opensAt: now - 60_000, endsAt: now + 3600_000 })]))
    vi.spyOn(window, 'open').mockReturnValue(fakeTab() as unknown as Window)
    h.join.mockRejectedValue(new ProgramJoinError('لم يفتح الانضمام بعد.', { code: 'NOT_YET_OPEN', opensAt: iso(now + 600_000) }))
    renderShell(null)

    fireEvent.click(await screen.findByTestId('join-now'))
    const alert = await screen.findByTestId('join-error')
    expect(alert).toHaveAttribute('data-code', 'NOT_YET_OPEN')
    expect(within(alert).getByTestId('join-opens-at').textContent).toContain('توقيت الرياض')
  })
})

describe('sticky join card (timers, no reload)', () => {
  it('upcoming → «انضم الآن» exactly at opens_at, gone at ends_at; the center card appears when it opens', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(T0)
    const opensAt = T0 + 5 * 60_000
    const endsAt = T0 + 20 * 60_000
    // a real server stamps every answer with its own clock
    h.fetchCards.mockImplementation(async () => cards([card(1, { opensAt, startsAt: opensAt + 10 * 60_000, endsAt, state: 'upcoming' })]))
    renderShell()

    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
    const row = screen.getByTestId('join-sticky-row')
    expect(row).toHaveAttribute('data-state', 'upcoming')
    expect(within(row).getByTestId('join-sticky-opens').textContent).toMatch(/يفتح الانضمام في .*\(توقيت الرياض\)/)
    expect(within(row).queryByTestId('join-now')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await act(async () => { await vi.advanceTimersByTimeAsync(opensAt - T0 - 100) })
    expect(screen.getByTestId('join-sticky-row')).toHaveAttribute('data-state', 'upcoming')
    await act(async () => { await vi.advanceTimersByTimeAsync(200) })
    expect(screen.getByTestId('join-sticky-row')).toHaveAttribute('data-state', 'open')
    expect(within(screen.getByTestId('join-sticky-row')).getByTestId('join-now')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    await act(async () => { await vi.advanceTimersByTimeAsync(endsAt - opensAt) })
    expect(screen.queryByTestId('join-sticky-card')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('refetches every 60 s while visible and on focus (debounced 2 s), never while the tab is hidden', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(T0)
    h.fetchCards.mockImplementation(async () => cards([]))
    renderShell()
    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
    expect(h.fetchCards).toHaveBeenCalledTimes(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
    expect(h.fetchCards).toHaveBeenCalledTimes(2)
    // focus + visibilitychange right after a load: ignored
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(h.fetchCards).toHaveBeenCalledTimes(2)
    await act(async () => { await vi.advanceTimersByTimeAsync(2_500) })
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(h.fetchCards).toHaveBeenCalledTimes(3)

    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000) })
    expect(h.fetchCards).toHaveBeenCalledTimes(3)
    hidden.mockRestore()
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
    expect(h.fetchCards).toHaveBeenCalledTimes(4)
    expect(screen.queryByTestId('join-sticky-card')).not.toBeInTheDocument()
  })

  it('a failed load is retried with backoff; the last good answer stays', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(T0)
    h.fetchCards.mockRejectedValueOnce(new Error('aborted')).mockImplementation(async () =>
      cards([card(1, { opensAt: T0 + 3600_000, endsAt: T0 + 7200_000, state: 'upcoming' })]),
    )
    renderShell()
    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
    expect(screen.queryByTestId('join-sticky-card')).not.toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(2_100) })
    expect(h.fetchCards).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('join-sticky-card')).toBeInTheDocument()
  })

  it('a join from the sticky card marks the meeting, so the center card never pops up for it', async () => {
    const now = Date.now()
    const value = { cards: cards([card(4, { opensAt: now - 60_000, endsAt: now + 3600_000 })]), offsetMs: 0, refresh: () => {} }
    vi.spyOn(window, 'open').mockReturnValue(fakeTab() as unknown as Window)
    h.join.mockResolvedValue(MEETING_URL)
    render(
      <MemoryRouter>
        <ProgramJoinContext.Provider value={value}>
          <ProgramJoinStickyCard />
        </ProgramJoinContext.Provider>
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByTestId('join-now'))
    await waitFor(() => expect(sessionStorage.getItem('emc:join-card-shown:7:4')).toBe('1'))

    // the shell (with its center card) loads afterwards: no modal for the meeting just joined
    h.fetchCards.mockResolvedValue(value.cards)
    renderShell(null)
    await waitFor(() => expect(h.fetchCards).toHaveBeenCalled())
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

// ── suggestions ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function suggestion(id: number, cta: string, o: { mode?: string; live?: boolean; status?: string } = {}) {
  const now = Date.now()
  return {
    course: { id, slug: `w-${id}`, title: `ورشة مقترحة ${id}`, cover_url: null, benefit: 'تتعلم فيها شيئًا مفيدًا.' },
    occurrence: { id: 900 + id, code: null, starts_at: iso(now + 3600_000), ends_at: iso(now + 7200_000), opens_at: iso(now + 3000_000) },
    live_now: o.live ?? false,
    join_open: cta === 'register_and_join',
    registration: { mode: o.mode ?? 'instant', price: o.mode === 'payment' ? 25 : null, currency: o.mode === 'payment' ? 'EUR' : null, status: o.status ?? 'none' },
    cta,
  }
}

function suggestions(items: unknown[]): WorkshopSuggestions {
  return normalizeWorkshopSuggestions({ server_now: iso(Date.now()), timezone_hint: 'Asia/Riyadh', items })
}

describe('«ورش يمكنك الانضمام إليها»', () => {
  it('is hidden with no suggestions, and never shows more than two', async () => {
    h.fetchSuggestions.mockResolvedValueOnce(suggestions([]))
    const { unmount } = render(<MemoryRouter><WorkshopSuggestionsSection /></MemoryRouter>)
    await waitFor(() => expect(h.fetchSuggestions).toHaveBeenCalled())
    expect(screen.queryByTestId('workshop-suggestions')).not.toBeInTheDocument()
    unmount()

    expect(suggestions([suggestion(1, 'pay'), suggestion(2, 'pay'), suggestion(3, 'pay')]).items).toHaveLength(2)
    expect(suggestions([{ ...suggestion(4, 'pay'), cta: 'something_else' }]).items).toHaveLength(0)
  })

  it('renders the action the server chose for each cta, carrying the source to the program page', async () => {
    h.fetchSuggestions.mockResolvedValueOnce(suggestions([suggestion(1, 'register_and_join', { live: true }), suggestion(2, 'details_and_register')]))
    const a = render(<MemoryRouter><WorkshopSuggestionsSection /></MemoryRouter>)
    expect(await screen.findByTestId('suggestion-register-join')).toHaveTextContent('سجّل وانضم')
    expect(screen.getByTestId('suggestion-live')).toHaveTextContent('جارية الآن')
    const details = screen.getByTestId('suggestion-details')
    expect(details).toHaveTextContent('عرض التفاصيل والتسجيل')
    expect(details).toHaveAttribute('href', '/programs/w-2?src=dashboard')
    expect(screen.getAllByTestId('suggestion-time')[0]?.textContent).toContain('توقيت الرياض')
    fireEvent.click(details)
    expect(sessionStorage.getItem('emc:registration-source:2')).toBe('dashboard_suggestion')
    a.unmount()

    h.fetchSuggestions.mockResolvedValueOnce(suggestions([suggestion(3, 'pay', { mode: 'payment' }), suggestion(4, 'request', { mode: 'approval' })]))
    const b = render(<MemoryRouter><WorkshopSuggestionsSection /></MemoryRouter>)
    expect(await screen.findByTestId('suggestion-pay')).toHaveAttribute('href', '/programs/w-3?src=dashboard')
    expect(screen.getByTestId('suggestion-request')).toHaveAttribute('href', '/programs/w-4?src=dashboard')
    b.unmount()

    h.fetchSuggestions.mockResolvedValueOnce(
      suggestions([suggestion(5, 'pending', { mode: 'payment', status: 'pending' }), suggestion(6, 'pending', { mode: 'approval', status: 'pending' })]),
    )
    render(<MemoryRouter><WorkshopSuggestionsSection /></MemoryRouter>)
    const pending = await screen.findAllByTestId('suggestion-pending')
    expect(pending.map((p) => p.textContent)).toEqual(['بانتظار الدفعأكمل الدفع', 'بانتظار الدفعأكمل الدفع'])
    expect(screen.getAllByTestId('suggestion-complete-payment')[0]).toHaveAttribute('href', '/programs/w-5?src=dashboard')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('«سجّل وانضم» registers with source dashboard_suggestion, joins, and refreshes both lists', async () => {
    const tab = fakeTab()
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    h.fetchSuggestions.mockResolvedValueOnce(suggestions([suggestion(1, 'register_and_join', { live: true })])).mockResolvedValue(suggestions([]))
    h.register.mockResolvedValue({ status: 'registered', checkoutUrl: null, alreadyRegistered: false })
    h.join.mockResolvedValue(MEETING_URL)
    const scope = vi.fn()
    window.addEventListener(STUDENT_SCOPE_REFRESH_EVENT, scope)
    // after the registration the workshop is a join card, open now (occurrence 901)
    const now = Date.now()
    h.fetchCards.mockResolvedValueOnce(cards([])).mockResolvedValue(
      cards([{ ...card(901, { opensAt: now - 60_000, endsAt: now + 3600_000 }), join: { slug: 'w-1', code: null } }]),
    )
    render(
      <MemoryRouter>
        <ProgramJoinProvider>
          <WorkshopSuggestionsSection />
          <ProgramJoinStickyCard />
        </ProgramJoinProvider>
      </MemoryRouter>,
    )
    await waitFor(() => expect(h.fetchCards).toHaveBeenCalledTimes(1))

    fireEvent.click(await screen.findByTestId('suggestion-register-join'))
    await waitFor(() => expect(tab.location.href).toBe(MEETING_URL))
    expect(h.register).toHaveBeenCalledWith(1, 'dashboard_suggestion')
    expect(h.join).toHaveBeenCalledWith('w-1', null, null)
    await waitFor(() => expect(h.fetchSuggestions).toHaveBeenCalledTimes(2))
    expect(scope).toHaveBeenCalled()
    await waitFor(() => expect(h.fetchCards).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByTestId('workshop-suggestions')).not.toBeInTheDocument())
    // it moved to the join card, and the center card does not pop up for the meeting just joined
    expect(await screen.findByTestId('join-sticky-row')).toHaveAttribute('data-state', 'open')
    expect(sessionStorage.getItem('emc:join-card-shown:7:901')).toBe('1')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    window.removeEventListener(STUDENT_SCOPE_REFRESH_EVENT, scope)
  })

  it('a registration left pending is not joined: the tab closes and the card says so', async () => {
    const tab = fakeTab()
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    h.fetchSuggestions.mockResolvedValue(suggestions([suggestion(1, 'register_and_join')]))
    h.register.mockResolvedValue({ status: 'pending_approval', checkoutUrl: null, alreadyRegistered: false })
    render(<MemoryRouter><WorkshopSuggestionsSection /></MemoryRouter>)

    fireEvent.click(await screen.findByTestId('suggestion-register-join'))
    expect(await screen.findByTestId('suggestion-register-pending')).toBeInTheDocument()
    expect(tab.close).toHaveBeenCalled()
    expect(h.join).not.toHaveBeenCalled()
  })

  it('reports a view once per session per workshop, when half the card is visible', async () => {
    const observers: { cb: IntersectionObserverCallback; el: Element | null }[] = []
    class IO {
      cb: IntersectionObserverCallback
      constructor(cb: IntersectionObserverCallback) {
        this.cb = cb
        observers.push({ cb, el: null })
      }
      observe(el: Element) {
        observers[observers.length - 1]!.el = el
      }
      disconnect() {}
      unobserve() {}
      takeRecords() { return [] }
    }
    vi.stubGlobal('IntersectionObserver', IO)
    h.fetchSuggestions.mockResolvedValue(suggestions([suggestion(1, 'details_and_register')]))
    const fire = (ratio: number) => {
      for (const o of observers) {
        act(() => o.cb([{ isIntersecting: ratio > 0, intersectionRatio: ratio, target: o.el } as unknown as IntersectionObserverEntry], {} as IntersectionObserver))
      }
    }
    const first = render(<MemoryRouter><WorkshopSuggestionsSection /></MemoryRouter>)
    const card = await screen.findByTestId('suggestion-card')
    // the card reaches the DOM before its effect creates the observer (a busy CI runner defers effects to a later task):
    // wait until THIS card is observed, or the events below reach nobody
    await waitFor(() => expect(observers.some((o) => o.el === card)).toBe(true))
    fire(0.3)
    expect(h.reportSeen).not.toHaveBeenCalled()
    fire(0.6)
    fire(0.9)
    expect(h.reportSeen).toHaveBeenCalledTimes(1)
    expect(h.reportSeen).toHaveBeenCalledWith(1)
    first.unmount()

    render(<MemoryRouter><WorkshopSuggestionsSection /></MemoryRouter>)
    await screen.findByTestId('suggestion-card')
    fire(1)
    expect(h.reportSeen).toHaveBeenCalledTimes(1)
    vi.unstubAllGlobals()
  })
})

describe('«ورش يمكنك الانضمام إليها» — freshness', () => {
  it('survives a failed first load (retry with backoff) and StrictMode', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(T0)
    h.fetchSuggestions.mockRejectedValueOnce(new Error('aborted')).mockImplementation(async () => suggestions([suggestion(1, 'details_and_register')]))
    render(<StrictMode><MemoryRouter><WorkshopSuggestionsSection /></MemoryRouter></StrictMode>)
    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
    expect(screen.queryByTestId('workshop-suggestions')).not.toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(2_100) })
    expect(screen.getByTestId('workshop-suggestions')).toBeInTheDocument()
  })

  it('refetches when a suggested workshop opens, so the server can switch the action', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(T0)
    const opensAt = T0 + 3 * 60_000
    const item = (cta: string) => ({
      ...suggestion(1, cta),
      occurrence: { id: 901, code: null, starts_at: iso(opensAt + 600_000), ends_at: iso(opensAt + 3600_000), opens_at: iso(opensAt) },
    })
    h.fetchSuggestions.mockImplementation(async () => suggestions([item(Date.now() >= opensAt ? 'register_and_join' : 'details_and_register')]))
    render(<MemoryRouter><WorkshopSuggestionsSection /></MemoryRouter>)
    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
    expect(screen.getByTestId('suggestion-details')).toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(opensAt - T0) })
    expect(screen.getByTestId('suggestion-register-join')).toBeInTheDocument()
  })

  it('shows the fee in the program currency and the times in the suggestions’ own zone hint', async () => {
    const paid = { ...suggestion(1, 'pay', { mode: 'payment' }), registration: { mode: 'payment', price: 25, currency: 'USD', status: 'none' } }
    h.fetchSuggestions.mockResolvedValue(normalizeWorkshopSuggestions({ server_now: iso(Date.now()), timezone_hint: 'Europe/Amsterdam', items: [paid] }))
    render(<MemoryRouter><WorkshopSuggestionsSection /></MemoryRouter>)
    const fee = await screen.findByTestId('suggestion-fee')
    expect(fee.textContent).toContain('25,00')
    expect(fee.textContent).toMatch(/US\$|USD/)
    expect(screen.getByTestId('suggestion-time').textContent).toContain('(توقيت هولندا)')
  })

  it('belongs to one account: another account never sees (or reports views of) the previous one’s suggestions', async () => {
    const observed: { cb: IntersectionObserverCallback; el: Element | null }[] = []
    class IO {
      cb: IntersectionObserverCallback
      constructor(cb: IntersectionObserverCallback) {
        this.cb = cb
        observed.push({ cb, el: null })
      }
      observe(el: Element) {
        observed[observed.length - 1]!.el = el
      }
      disconnect() {}
      unobserve() {}
      takeRecords() { return [] }
    }
    vi.stubGlobal('IntersectionObserver', IO)
    let resolveSecond: (v: WorkshopSuggestions) => void = () => {}
    h.fetchSuggestions
      .mockResolvedValueOnce(suggestions([suggestion(1, 'details_and_register')]))
      .mockReturnValueOnce(new Promise<WorkshopSuggestions>((r) => { resolveSecond = r }))
    const view = render(<MemoryRouter><WorkshopSuggestionsSection /></MemoryRouter>)
    const card = await screen.findByTestId('suggestion-card')
    await waitFor(() => expect(observed[0]?.el).toBe(card))
    const firstObserver = observed[0]!

    // impersonation ends: the account changes without a reload
    h.user = { id: 8 }
    view.rerender(<MemoryRouter><WorkshopSuggestionsSection /></MemoryRouter>)
    expect(screen.queryByTestId('workshop-suggestions')).not.toBeInTheDocument()
    await waitFor(() => expect(h.fetchSuggestions).toHaveBeenCalledTimes(2))
    // a late intersection from the old card is never reported under the new account
    act(() => firstObserver.cb([{ isIntersecting: true, intersectionRatio: 1, target: firstObserver.el } as unknown as IntersectionObserverEntry], {} as IntersectionObserver))
    expect(h.reportSeen).not.toHaveBeenCalledWith(1)
    expect(sessionStorage.getItem('emc:suggestion-seen:8:1')).toBeNull()

    await act(async () => resolveSecond(suggestions([suggestion(2, 'details_and_register')])))
    const cardsNow = await screen.findAllByTestId('suggestion-card')
    expect(cardsNow.map((c) => c.getAttribute('data-course'))).toEqual(['2'])
    vi.unstubAllGlobals()
  })
})

// ── engagement (server-attested «اقتراح اللوحة») ────────────────────────────────────────────────────────────────────────────────────

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

function Where() {
  const loc = useLocation()
  return <p data-testid="where">{`${loc.pathname}${loc.search}`}</p>
}

function renderSuggestionsWithRoutes() {
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Routes>
        <Route path="/dashboard" element={<><Where /><WorkshopSuggestionsSection /></>} />
        <Route path="/programs/:slug" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('«ورش يمكنك الانضمام إليها» — the click is reported before the action', () => {
  it('«عرض التفاصيل والتسجيل»: engage is awaited, THEN the program page opens (source still carried)', async () => {
    const engage = deferred()
    h.reportEngaged.mockReturnValue(engage.promise)
    h.fetchSuggestions.mockResolvedValue(suggestions([suggestion(2, 'details_and_register')]))
    renderSuggestionsWithRoutes()

    fireEvent.click(await screen.findByTestId('suggestion-details'))
    expect(h.reportEngaged).toHaveBeenCalledWith(2, 'details_and_register')
    expect(sessionStorage.getItem('emc:registration-source:2')).toBe('dashboard_suggestion')
    // still on the dashboard while the report is in flight; the link says it is busy
    expect(screen.getByTestId('where')).toHaveTextContent('/dashboard')
    expect(screen.getByTestId('suggestion-details')).toHaveAttribute('aria-busy', 'true')
    // a second click does not report twice
    fireEvent.click(screen.getByTestId('suggestion-details'))
    expect(h.reportEngaged).toHaveBeenCalledTimes(1)

    await act(async () => engage.resolve())
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/programs/w-2?src=dashboard'))
  })

  it('«سجّل وادفع الرسوم» and «أكمل الدفع» report their own cta', async () => {
    h.fetchSuggestions.mockResolvedValue(
      suggestions([suggestion(3, 'pay', { mode: 'payment' }), suggestion(5, 'pending', { mode: 'payment', status: 'pending' })]),
    )
    const view = renderSuggestionsWithRoutes()
    fireEvent.click(await screen.findByTestId('suggestion-pay'))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/programs/w-3?src=dashboard'))
    expect(h.reportEngaged).toHaveBeenCalledWith(3, 'pay')
    view.unmount()

    renderSuggestionsWithRoutes()
    fireEvent.click(await screen.findByTestId('suggestion-complete-payment'))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/programs/w-5?src=dashboard'))
    expect(h.reportEngaged).toHaveBeenLastCalledWith(5, 'pending')
    // the same tagged link and remembered source as the other suggestion actions (never a plain, share_link-claiming URL)
    expect(sessionStorage.getItem('emc:registration-source:5')).toBe('dashboard_suggestion')
  })

  it('a failed report never blocks the navigation', async () => {
    h.reportEngaged.mockRejectedValue(new Error('network'))
    h.fetchSuggestions.mockResolvedValue(suggestions([suggestion(2, 'details_and_register')]))
    renderSuggestionsWithRoutes()
    fireEvent.click(await screen.findByTestId('suggestion-details'))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/programs/w-2?src=dashboard'))
  })

  it('«سجّل وانضم»: the tab opens in the click, engage is awaited, then the registration is made', async () => {
    const tab = fakeTab()
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    const engage = deferred()
    h.reportEngaged.mockReturnValue(engage.promise)
    h.fetchSuggestions.mockResolvedValue(suggestions([suggestion(1, 'register_and_join', { live: true })]))
    h.register.mockResolvedValue({ status: 'registered', checkoutUrl: null, alreadyRegistered: false })
    h.join.mockResolvedValue(MEETING_URL)
    render(<MemoryRouter><WorkshopSuggestionsSection /></MemoryRouter>)

    fireEvent.click(await screen.findByTestId('suggestion-register-join'))
    expect(window.open).toHaveBeenCalledTimes(1) // popup-safe: still inside the click
    await waitFor(() => expect(h.reportEngaged).toHaveBeenCalledWith(1, 'register_and_join'))
    expect(h.register).not.toHaveBeenCalled()

    await act(async () => engage.resolve())
    await waitFor(() => expect(tab.location.href).toBe(MEETING_URL))
    expect(h.register).toHaveBeenCalledWith(1, 'dashboard_suggestion')
    expect(h.reportEngaged.mock.invocationCallOrder[0]!).toBeLessThan(h.register.mock.invocationCallOrder[0]!)
  })

  it('«سجّل وانضم» still registers when the report fails', async () => {
    const tab = fakeTab()
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    h.reportEngaged.mockRejectedValue(new Error('timeout'))
    h.fetchSuggestions.mockResolvedValue(suggestions([suggestion(1, 'register_and_join', { live: true })]))
    h.register.mockResolvedValue({ status: 'registered', checkoutUrl: null, alreadyRegistered: false })
    h.join.mockResolvedValue(MEETING_URL)
    render(<MemoryRouter><WorkshopSuggestionsSection /></MemoryRouter>)

    fireEvent.click(await screen.findByTestId('suggestion-register-join'))
    await waitFor(() => expect(tab.location.href).toBe(MEETING_URL))
    expect(h.register).toHaveBeenCalledWith(1, 'dashboard_suggestion')
  })

  it('impersonation (read-only preview): nothing is reported, the link still works', async () => {
    h.isImpersonating = true
    h.fetchSuggestions.mockResolvedValue(suggestions([suggestion(2, 'details_and_register')]))
    renderSuggestionsWithRoutes()
    fireEvent.click(await screen.findByTestId('suggestion-details'))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/programs/w-2?src=dashboard'))
    expect(h.reportEngaged).not.toHaveBeenCalled()
  })
})

// ── verify_email (old account with an earlier guest registration) ─────────────────────────────────────────────────────────────────────

const VERIFY_REASON = 'وثّق بريدك الإلكتروني لربط تسجيلك السابق بحسابك'

function verifySuggestion(id: number) {
  return { ...suggestion(id, 'verify_email'), reason_ar: VERIFY_REASON }
}

describe('«ورش يمكنك الانضمام إليها» — verify_email', () => {
  it('keeps the item with its reason; every other item has none', () => {
    const list = suggestions([verifySuggestion(8), { ...suggestion(9, 'pay'), reason_ar: null }])
    expect(list.items.map((i) => i.cta)).toEqual(['verify_email', 'pay'])
    expect(list.items[0].reasonAr).toBe(VERIFY_REASON)
    expect(list.items[1].reasonAr).toBeNull()
    // an item without the field at all is still read as «no reason»
    expect(suggestions([suggestion(10, 'pay')]).items[0].reasonAr).toBeNull()
  })

  it('shows the reason and «أرسل رابط التوثيق»; the click resends, remembers the way back and reports no engage', async () => {
    h.resend.mockResolvedValueOnce('تم إرسال رسالة التوثيق إلى بريدك.')
    h.fetchSuggestions.mockResolvedValue(suggestions([verifySuggestion(8)]))
    renderSuggestionsWithRoutes()

    const card = await screen.findByTestId('suggestion-verify-email')
    expect(within(card).getByTestId('suggestion-reason')).toHaveTextContent(VERIFY_REASON)
    const button = within(card).getByTestId('suggestion-resend-verification')
    expect(button).toHaveTextContent('أرسل رابط التوثيق')
    // the only action on the card: no register / details / pay link
    expect(screen.queryByTestId('suggestion-details')).not.toBeInTheDocument()
    expect(screen.queryByTestId('suggestion-register-join')).not.toBeInTheDocument()

    fireEvent.click(button)
    expect(await screen.findByTestId('suggestion-resend-message')).toHaveTextContent('تم إرسال رسالة التوثيق إلى بريدك.')
    expect(h.resend).toHaveBeenCalledTimes(1)
    expect(h.reportEngaged).not.toHaveBeenCalled()
    expect(h.register).not.toHaveBeenCalled()
    // after verifying, /verify-email brings the student back to this dashboard
    expect(JSON.parse(sessionStorage.getItem('emc_after_verify') ?? '{}')).toMatchObject({ path: '/dashboard' })
    expect(screen.getByTestId('where')).toHaveTextContent('/dashboard')
  })

  it('shows the server message when the resend is refused (throttled / already verified)', async () => {
    const throttled = new AxiosError('Too Many Requests', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 429,
      statusText: 'Too Many Requests',
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: { message: 'انتظر دقيقة قبل طلب رابط جديد.' },
    })
    h.resend.mockRejectedValueOnce(throttled)
    h.fetchSuggestions.mockResolvedValue(suggestions([verifySuggestion(8)]))
    renderSuggestionsWithRoutes()

    fireEvent.click(await screen.findByTestId('suggestion-resend-verification'))
    const message = await screen.findByTestId('suggestion-resend-message')
    expect(message).toHaveTextContent('انتظر دقيقة قبل طلب رابط جديد.')
    expect(message).toHaveClass('text-red-600')
    expect(h.reportEngaged).not.toHaveBeenCalled()
  })
})
