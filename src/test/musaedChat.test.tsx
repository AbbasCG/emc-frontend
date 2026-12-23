import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import DashboardLayout from '@/layouts/DashboardLayout'
import { LanguageProvider } from '@/i18n/LanguageProvider'
import { MusaedAssistant } from '@/features/musaed/MusaedAssistant'
import { MusaedAdapterProvider } from '@/features/musaed/MusaedAdapterContext'
import { createMockAdapter } from '@/features/musaed/mockAdapter'
import { MUSAED_SECTIONS } from '@/features/musaed/musaedConfig'
import { useMusaedChat } from '@/features/musaed/useMusaedChat'
import { MusaedConnectionError, type MusaedAdapter, type MusaedAskRequest, type MusaedReply } from '@/features/musaed/types'
import { lockBodyScroll } from '@/components/ui/modalGuard'

/**
 * «مساعد» phase 1 — integration in DashboardLayout (one assistant per screen), keyboard/focus, reduced motion, and every
 * conversation state against the local mock adapter (no network).
 */

const auth = vi.hoisted(() => ({
  user: { id: 7, name: 'موظف', email: 'staff@emc.test', role: 'marketing_manager', permissions: ['assistant.use'] } as Record<string, unknown> | null,
  isImpersonating: false,
}))
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: auth.user, isAuthenticated: auth.user != null, isLoading: false, isImpersonating: auth.isImpersonating, logout: vi.fn() }),
}))
vi.mock('@/contexts/PageAccessContext', () => ({
  usePageAccess: () => ({ status: 'ready', pages: [], refresh: async () => {}, canAccessPath: () => true, canAccessKey: () => true, isReady: true, allowedKeys: new Set(), pageForPath: () => null }),
}))
vi.mock('@/contexts/FinancialRequestContext', () => ({
  useFinancialRequestContext: () => ({ canCreate: false }),
  FinancialRequestProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
vi.mock('@/api/sidebarOrderApi', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSidebarOrder: vi.fn().mockResolvedValue({ eligible: false, order: [], customized: false, updatedAt: null }),
}))
vi.mock('@/api/notificationsApi', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchNotifications: vi.fn().mockResolvedValue([]),
}))
const motionPref = vi.hoisted(() => ({ reduced: false }))
vi.mock('framer-motion', async (importOriginal) => ({
  ...(await importOriginal<typeof import('framer-motion')>()),
  useReducedMotion: () => motionPref.reduced,
}))

const LAUNCHER = 'فتح مساعد'
const OLD_AI_LINK = 'المساعد الذكي'
const REFUSAL = 'لا أستطيع الوصول إلى هذه المعلومة ضمن صلاحياتك.'

/** The floating /ai button (the sidebar may also list a «المساعد الذكي» menu link; that one is navigation, not a FAB). */
const aiFab = () => screen.queryAllByRole('link', { name: OLD_AI_LINK }).filter((a) => a.className.split(/\s+/).includes('fixed'))

/** A matchMedia whose lg answer can change while mounted: `set()` flips it and notifies the `change` listeners. */
function liveViewport(desktop: boolean) {
  let isDesktop = desktop
  const listeners = new Set<() => void>()
  window.matchMedia = ((query: string) => {
    const lg = query.includes('min-width: 1024px')
    return {
      get matches() { return lg ? isDesktop : false },
      media: query, onchange: null, addListener: () => {}, removeListener: () => {},
      addEventListener: (_: string, fn: () => void) => { if (lg) listeners.add(fn) },
      removeEventListener: (_: string, fn: () => void) => { listeners.delete(fn) },
      dispatchEvent: () => false,
    }
  }) as unknown as typeof window.matchMedia
  return {
    set(next: boolean) {
      isDesktop = next
      act(() => listeners.forEach((fn) => fn()))
    },
  }
}

function setViewport(desktop: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('min-width: 1024px') ? desktop : false,
    media: query, onchange: null, addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

beforeEach(() => {
  Element.prototype.scrollIntoView ??= () => {}
  auth.user = { id: 7, name: 'موظف', email: 'staff@emc.test', role: 'marketing_manager', permissions: ['assistant.use'] }
  auth.isImpersonating = false
  motionPref.reduced = false
  setViewport(true)
  vi.stubEnv('VITE_MUSAED_DEV_PREVIEW', '')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

function renderLayout(path = '/dashboard/marketing') {
  return render(
    <LanguageProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<DashboardLayout />}>
            <Route path="*" element={<p>الصفحة</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </LanguageProvider>,
  )
}

function renderMusaed({ path = '/dashboard/marketing', adapter = createMockAdapter({ delayMs: 0 }), typingDelayMs = 0 }: { path?: string; adapter?: MusaedAdapter; typingDelayMs?: number } = {}) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <MusaedAdapterProvider adapter={adapter} typingDelayMs={typingDelayMs}>
        <MusaedAssistant />
      </MusaedAdapterProvider>
    </MemoryRouter>,
  )
}

async function openPanel() {
  fireEvent.click(screen.getByRole('button', { name: LAUNCHER }))
  return screen.findByRole('dialog', { name: 'مساعد' })
}

const field = () => screen.getByRole('textbox', { name: 'اكتب سؤالك إلى مساعد' })

async function ask(text: string) {
  fireEvent.change(field(), { target: { value: text } })
  fireEvent.keyDown(field(), { key: 'Enter' })
}

/** An adapter whose replies the test settles by hand. */
function deferredAdapter() {
  const calls: { req: MusaedAskRequest; resolve: (r: MusaedReply) => void; reject: (e: unknown) => void }[] = []
  const adapter: MusaedAdapter = {
    ask: (req) => new Promise<MusaedReply>((resolve, reject) => calls.push({ req, resolve, reject })),
  }
  return { adapter, calls }
}

describe('DashboardLayout — one assistant per screen', () => {
  it('shows «مساعد» to a staff user with assistant.use, instead of the /ai button (lazy-loaded)', async () => {
    renderLayout()
    expect(await screen.findByRole('button', { name: LAUNCHER })).toBeInTheDocument()
    expect(aiFab()).toHaveLength(0)
  })

  it('hides it from a student even with assistant.use and the dev flag; the /ai button stays', () => {
    vi.stubEnv('VITE_MUSAED_DEV_PREVIEW', 'true')
    auth.user = { id: 3, name: 'طالب', email: 's@emc.test', role: 'student', permissions: ['assistant.use'] }
    renderLayout('/dashboard/student')
    expect(screen.queryByRole('button', { name: LAUNCHER })).toBeNull()
    expect(aiFab()).toHaveLength(1)
    expect(aiFab()[0]).toHaveAttribute('href', '/ai')
  })

  it('hides it while impersonating', () => {
    auth.isImpersonating = true
    renderLayout()
    expect(screen.queryByRole('button', { name: LAUNCHER })).toBeNull()
    expect(aiFab()).toHaveLength(1)
  })

  it('hides it when the server flags the session as an impersonation (/auth/me is_impersonating)', () => {
    auth.user = { ...auth.user, is_impersonating: true }
    renderLayout()
    expect(screen.queryByRole('button', { name: LAUNCHER })).toBeNull()
    expect(aiFab()).toHaveLength(1)
  })

  it.each([
    ['student', '/dashboard/student'],
    ['admin', '/dashboard/admin'],
    ['super_admin', '/dashboard/super-admin'],
  ] as const)('%s WITHOUT assistant.use (dev flag off): no «مساعد», the old /ai floating button stays', (role, path) => {
    auth.user = { id: 8, name: 'حساب', email: `${role}@emc.test`, role, permissions: [] }
    renderLayout(path)
    // The launcher is lazy, so these two negative queries would pass vacuously on their own (nothing has resolved yet).
    // The real assertion is aiFab() having length 1: the layout renders EITHER «مساعد» OR the /ai link, never both.
    expect(screen.queryByRole('button', { name: LAUNCHER })).toBeNull()
    expect(screen.queryByTestId('musaed-launcher')).toBeNull()
    expect(aiFab()).toHaveLength(1)
    expect(aiFab()[0]).toHaveAttribute('aria-label', OLD_AI_LINK)
    expect(aiFab()[0]).toHaveAttribute('href', '/ai')
  })

  it('is absent on the /ai page itself (no second assistant button there)', () => {
    renderLayout('/ai')
    expect(screen.queryByRole('button', { name: LAUNCHER })).toBeNull()
    expect(aiFab()).toHaveLength(0)
  })
})

describe('keyboard and focus', () => {
  it('desktop: opening focuses the field, Escape closes and focus returns to the launcher', async () => {
    renderMusaed()
    const launcher = screen.getByRole('button', { name: LAUNCHER })
    expect(launcher).toHaveAttribute('aria-expanded', 'false')
    expect(launcher).not.toHaveAttribute('aria-controls')
    const dialog = await openPanel()
    expect(dialog).not.toHaveAttribute('aria-modal')
    expect(dialog).toHaveAttribute('data-layout', 'desktop')
    expect(launcher).toHaveAttribute('aria-expanded', 'true')
    expect(launcher).toHaveAttribute('aria-controls', dialog.id)
    expect(screen.queryByTestId('musaed-backdrop')).toBeNull()
    await waitFor(() => expect(field()).toHaveFocus())

    fireEvent.keyDown(field(), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(launcher).toHaveFocus()
    expect(launcher).toHaveAttribute('aria-expanded', 'false')
    expect(launcher).not.toHaveAttribute('aria-controls')
  })

  it('mobile: modal with a backdrop, Tab is trapped inside, Escape closes and focus returns', async () => {
    setViewport(false)
    renderMusaed()
    const launcher = screen.getByRole('button', { name: LAUNCHER })
    const dialog = await openPanel()
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByTestId('musaed-backdrop')).toBeInTheDocument()
    await waitFor(() => expect(field()).toHaveFocus())

    const close = within(dialog).getByRole('button', { name: 'إغلاق مساعد' })
    // the first focusable is the close button, the last the field (send is disabled while empty)
    close.focus()
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })
    expect(field()).toHaveFocus()
    fireEvent.keyDown(field(), { key: 'Tab' })
    expect(close).toHaveFocus()

    fireEvent.keyDown(close, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(launcher).toHaveFocus()
  })

  it('Enter sends, Shift+Enter does not', async () => {
    const { adapter, calls } = deferredAdapter()
    renderMusaed({ adapter })
    await openPanel()
    fireEvent.change(field(), { target: { value: 'سطر أول' } })
    fireEvent.keyDown(field(), { key: 'Enter', shiftKey: true })
    expect(calls).toHaveLength(0)
    fireEvent.keyDown(field(), { key: 'Enter' })
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].req).toEqual({ message: 'سطر أول', section: 'marketing', history: [] })
  })

  it('desktop: Escape still closes after a click on plain message text', async () => {
    const user = userEvent.setup()
    renderMusaed()
    const launcher = screen.getByRole('button', { name: LAUNCHER })
    const dialog = await openPanel()
    await user.click(within(dialog).getByText('مرحبًا، أنا مساعد'))
    expect(dialog).toHaveFocus() // the panel itself (tabIndex -1) keeps focus, not <body>
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(launcher).toHaveFocus()
  })

  it('desktop: Escape closes when focus fell to <body>, but not while another modal dialog is open', async () => {
    renderMusaed()
    const launcher = screen.getByRole('button', { name: LAUNCHER })
    await openPanel()

    const other = document.createElement('div')
    other.setAttribute('role', 'dialog')
    other.setAttribute('aria-modal', 'true')
    document.body.appendChild(other)
    act(() => (document.activeElement as HTMLElement).blur())
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.getByRole('dialog', { name: 'مساعد' })).toBeInTheDocument()
    other.remove()

    expect(document.body).toHaveFocus()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'مساعد' })).toBeNull())
    expect(launcher).toHaveFocus()
  })

  it('desktop: Escape pressed elsewhere on the page (focus outside the panel) leaves it open', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard/marketing']}>
        <button type="button">زر في الصفحة</button>
        <MusaedAdapterProvider adapter={createMockAdapter({ delayMs: 0 })} typingDelayMs={0}>
          <MusaedAssistant />
        </MusaedAdapterProvider>
      </MemoryRouter>,
    )
    await openPanel()
    const pageButton = screen.getByRole('button', { name: 'زر في الصفحة' })
    pageButton.focus()
    fireEvent.keyDown(pageButton, { key: 'Escape' })
    expect(screen.getByRole('dialog', { name: 'مساعد' })).toBeInTheDocument()
  })

  it('mobile: Escape closes and Tab comes back into the panel even when focus fell to <body>', async () => {
    setViewport(false)
    const user = userEvent.setup()
    renderMusaed()
    const launcher = screen.getByRole('button', { name: LAUNCHER })
    const dialog = await openPanel()
    await user.click(within(dialog).getByText('مرحبًا، أنا مساعد'))
    expect(dialog).toHaveFocus()
    act(() => (document.activeElement as HTMLElement).blur())
    expect(document.body).toHaveFocus()
    fireEvent.keyDown(document.body, { key: 'Tab' })
    expect(within(dialog).getByRole('button', { name: 'إغلاق مساعد' })).toHaveFocus()
    act(() => (document.activeElement as HTMLElement).blur())
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(launcher).toHaveFocus()
  })

  it('mobile: the shared body scroll lock is restored on close and on unmount', async () => {
    setViewport(false)
    const before = 'auto'
    document.body.style.overflow = before
    // no lock is held when the test starts (the counter is shared module state): a fresh lock takes, and its release restores
    const probe = lockBodyScroll()
    expect(document.body.style.overflow).toBe('hidden')
    probe()
    probe() // a second call of the same release is a no-op
    expect(document.body.style.overflow).toBe(before)

    const first = renderMusaed()
    await openPanel()
    expect(document.body.style.overflow).toBe('hidden')
    fireEvent.keyDown(field(), { key: 'Escape' })
    // released in the commit that closes, before the exit animation ends
    expect(document.body.style.overflow).toBe(before)
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(document.body.style.overflow).toBe(before)
    })
    first.unmount()
    expect(document.body.style.overflow).toBe(before)

    const second = renderMusaed()
    await openPanel()
    expect(document.body.style.overflow).toBe('hidden')
    second.unmount()
    expect(document.body.style.overflow).toBe(before)
    document.body.style.overflow = ''
  })

  it('crossing the lg breakpoint while open: locked on a phone, released on desktop, locked again, restored on close', async () => {
    const viewport = liveViewport(false)
    const before = 'auto'
    document.body.style.overflow = before
    renderMusaed()
    const dialog = await openPanel()
    expect(dialog).toHaveAttribute('data-layout', 'mobile')
    expect(document.body.style.overflow).toBe('hidden')

    viewport.set(true)
    expect(screen.getByRole('dialog')).toHaveAttribute('data-layout', 'desktop')
    expect(document.body.style.overflow).toBe(before)

    viewport.set(false)
    expect(screen.getByRole('dialog')).toHaveAttribute('data-layout', 'mobile')
    expect(document.body.style.overflow).toBe('hidden')

    fireEvent.keyDown(field(), { key: 'Escape' })
    expect(document.body.style.overflow).toBe(before)
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(document.body.style.overflow).toBe(before)
    })
    document.body.style.overflow = ''
  })
})

describe('reduced motion', () => {
  it('full motion: the panel opens with a 3D transform', async () => {
    renderMusaed()
    expect(screen.getByRole('button', { name: LAUNCHER })).toHaveAttribute('data-motion', 'full')
    const dialog = await openPanel()
    expect(dialog).toHaveAttribute('data-motion', 'full')
    expect(dialog.style.transform).toMatch(/perspective|rotateY/)
  })

  it('reduced: no tilt, no 3D transform, opacity only; the typing indicator is static text', async () => {
    motionPref.reduced = true
    const { adapter } = deferredAdapter()
    renderMusaed({ adapter })
    const launcher = screen.getByRole('button', { name: LAUNCHER })
    expect(launcher).toHaveAttribute('data-motion', 'reduced')
    fireEvent.pointerMove(launcher, { clientX: 2, clientY: 2, pointerType: 'mouse' })
    expect(launcher.style.transform).not.toMatch(/rotate|perspective/)
    const dialog = await openPanel()
    expect(dialog).toHaveAttribute('data-motion', 'reduced')
    expect(dialog.style.transform).not.toMatch(/rotate|perspective|translate|scale/)

    await ask('ما الحملات المجدولة؟')
    expect(await screen.findByText('مساعد يبحث…')).toBeInTheDocument()
    expect(screen.queryByTestId('musaed-typing-dots')).toBeNull()
  })
})

describe('conversation states', () => {
  it('welcome: name, description and the «بيانات تجريبية» notice', async () => {
    renderMusaed()
    await openPanel()
    const welcome = screen.getByTestId('musaed-welcome')
    expect(within(welcome).getByText('مرحبًا، أنا مساعد')).toBeInTheDocument()
    expect(within(welcome).getByText('بيانات تجريبية')).toBeInTheDocument()
    expect(within(welcome).getByText(/نسخة تجريبية/)).toBeInTheDocument()
  })

  it.each([
    ['/dashboard/marketing/planner', 'marketing'],
    ['/dashboard/operations/board', 'tasks'],
    ['/dashboard/finance/payments', 'finance'],
    ['/dashboard/hr/volunteer-requests', 'hr'],
    ['/dashboard/programs-manager', 'programs'],
    ['/dashboard/profile', 'general'],
  ] as const)('suggestions follow the section of %s', async (path, section) => {
    renderMusaed({ path })
    await openPanel()
    const block = screen.getByTestId('musaed-suggestions')
    expect(block).toHaveAttribute('data-section', section)
    const buttons = within(block).getAllByRole('button')
    expect(buttons.map((b) => b.textContent)).toEqual([...MUSAED_SECTIONS[section].questions])
    expect(buttons.length).toBeGreaterThanOrEqual(3)
    expect(buttons.length).toBeLessThanOrEqual(4)
  })

  it('a suggestion is sent as the question', async () => {
    const { adapter, calls } = deferredAdapter()
    renderMusaed({ path: '/dashboard/finance', adapter })
    await openPanel()
    fireEvent.click(screen.getByRole('button', { name: MUSAED_SECTIONS.finance.questions[0] }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].req.message).toBe(MUSAED_SECTIONS.finance.questions[0])
    expect(calls[0].req.section).toBe('finance')
  })

  it('sending: the user bubble shows, the field is locked, no typing indicator yet', async () => {
    const { adapter } = deferredAdapter()
    renderMusaed({ adapter, typingDelayMs: 60_000 })
    await openPanel()
    await ask('ما المنشورات المجدولة؟')
    const log = screen.getByRole('log')
    expect(within(log).getByText('ما المنشورات المجدولة؟')).toBeInTheDocument()
    expect(within(log).getByText('جارٍ الإرسال…')).toBeInTheDocument()
    expect(field()).toHaveAttribute('readonly')
    expect(field()).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('button', { name: 'إرسال' })).toBeDisabled()
    expect(screen.queryByTestId('musaed-typing')).toBeNull()
    expect(log).toHaveAttribute('aria-live', 'polite')
  })

  it('waiting: the typing indicator «مساعد يبحث…» shows', async () => {
    const { adapter } = deferredAdapter()
    renderMusaed({ adapter, typingDelayMs: 0 })
    await openPanel()
    await ask('ما المنشورات المجدولة؟')
    expect(await screen.findByTestId('musaed-typing')).toHaveTextContent('مساعد يبحث…')
    expect(screen.getByTestId('musaed-typing-dots')).toBeInTheDocument()
  })

  it('answer: text, 1–3 example sources (never links) and the synthetic badge; the field unlocks', async () => {
    renderMusaed()
    await openPanel()
    await ask('لخّص نتائج آخر حملة نشرناها.')
    const reply = await screen.findByTestId('musaed-entry-assistant')
    expect(within(reply).getByText('بيانات تجريبية')).toBeInTheDocument()
    expect(within(reply).getByText(/التسويق/, { selector: 'p' })).toBeInTheDocument()
    const sources = within(within(reply).getByTestId('musaed-sources')).getAllByRole('listitem')
    expect(sources.length).toBeGreaterThanOrEqual(1)
    expect(sources.length).toBeLessThanOrEqual(3)
    for (const s of sources) expect(s).toHaveTextContent('مثال')
    expect(within(reply).queryAllByRole('link')).toHaveLength(0)
    await waitFor(() => expect(field()).not.toHaveAttribute('readonly'))
  })

  it('no answer: the reply plus a hint to rephrase or ask support', async () => {
    renderMusaed()
    await openPanel()
    await ask('هذا البرنامج غير موجود')
    const reply = await screen.findByTestId('musaed-entry-assistant')
    expect(reply).toHaveTextContent('لم أجد إجابة')
    expect(reply).toHaveTextContent('جرّب صياغة السؤال')
    expect(within(reply).getByText('بيانات تجريبية')).toBeInTheDocument()
  })

  it('refused: exactly the uniform text plus an in-scope suggestion', async () => {
    renderMusaed()
    await openPanel()
    await ask('كم راتب زميلي أحمد؟')
    const reply = await screen.findByTestId('musaed-entry-assistant')
    expect(within(reply).getByTestId('musaed-refusal')).toHaveTextContent(new RegExp(`^${REFUSAL}$`))
    expect(within(reply).getByRole('button', { name: `«${MUSAED_SECTIONS.marketing.questions[0]}»` })).toBeInTheDocument()
    expect(reply).not.toHaveTextContent('أحمد')
  })

  it('refused: text a server attaches is never rendered', async () => {
    const adapter: MusaedAdapter = {
      ask: async () => ({ kind: 'refused', text: 'سجل الطالب 4411 موجود لكنه محجوب', synthetic: false, requestId: 'r1' }) as unknown as MusaedReply,
    }
    renderMusaed({ adapter })
    await openPanel()
    await ask('درجة الطالب سامي؟')
    const reply = await screen.findByTestId('musaed-entry-assistant')
    expect(within(reply).getByTestId('musaed-refusal')).toHaveTextContent(new RegExp(`^${REFUSAL}$`))
    expect(reply).not.toHaveTextContent('4411')
    expect(within(reply).queryByText('بيانات تجريبية')).toBeNull()
  })

  it('connection failure: «إعادة المحاولة» re-sends the same question and succeeds', async () => {
    const mock = createMockAdapter({ delayMs: 0 })
    const spy = vi.spyOn(mock, 'ask')
    renderMusaed({ adapter: mock })
    await openPanel()
    await ask('هل حدث انقطاع في النشر؟')
    const failure = await screen.findByTestId('musaed-entry-error')
    expect(failure).toHaveTextContent('تعذّر الوصول إلى مساعد')
    fireEvent.click(within(failure).getByRole('button', { name: 'إعادة المحاولة' }))
    // the button unmounts: focus goes back to the field, not to <body>
    expect(field()).toHaveFocus()
    const reply = await screen.findByTestId('musaed-entry-assistant')
    expect(within(reply).getByTestId('musaed-sources')).toBeInTheDocument()
    expect(screen.queryByTestId('musaed-entry-error')).toBeNull()
    expect(spy).toHaveBeenCalledTimes(2)
    expect(spy.mock.calls[1][0]).toEqual(spy.mock.calls[0][0])
    // the question was shown once, not duplicated by the retry
    expect(within(screen.getByRole('log')).getAllByText('هل حدث انقطاع في النشر؟')).toHaveLength(1)
  })

  it('closing while waiting cancels the request; the question stays as a retryable «أُلغي الطلب»', async () => {
    const { adapter, calls } = deferredAdapter()
    renderMusaed({ adapter })
    await openPanel()
    await ask('ما الحملات المجدولة؟')
    await waitFor(() => expect(calls).toHaveLength(1))
    fireEvent.keyDown(field(), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // the late answer of the cancelled request changes nothing
    await act(async () => calls[0].resolve({ kind: 'answer', text: 'متأخرة', sources: [], synthetic: true, requestId: 'late' }))

    await openPanel()
    const cancelled = screen.getByTestId('musaed-entry-error')
    expect(cancelled).toHaveTextContent('أُلغي الطلب')
    expect(screen.queryByText('متأخرة')).toBeNull()
    expect(field()).not.toHaveAttribute('readonly')
    fireEvent.click(within(cancelled).getByRole('button', { name: 'إعادة المحاولة' }))
    expect(field()).toHaveFocus()
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[1].req).toEqual(calls[0].req)
  })

  it('only the last failure is retryable; failed questions never enter the history', async () => {
    const mock = createMockAdapter({ delayMs: 0 })
    const spy = vi.spyOn(mock, 'ask')
    renderMusaed({ adapter: mock })
    await openPanel()
    await ask('هل حدث انقطاع في النشر؟')
    const failure = await screen.findByTestId('musaed-entry-error')
    expect(within(failure).getByRole('button', { name: 'إعادة المحاولة' })).toBeInTheDocument()

    await ask('ما الحملات المجدولة؟')
    await screen.findByTestId('musaed-entry-assistant')
    // the older failure stays as a record, without a retry button
    expect(within(screen.getByTestId('musaed-entry-error')).queryByRole('button', { name: 'إعادة المحاولة' })).toBeNull()
    expect(spy.mock.calls[1][0].history).toEqual([])

    await ask('وما المنشورات المتأخرة؟')
    await waitFor(() => expect(screen.getAllByTestId('musaed-entry-assistant')).toHaveLength(2))
    expect(spy.mock.calls[2][0].history.map((t) => t.text)).not.toContain('هل حدث انقطاع في النشر؟')
    expect(spy.mock.calls[2][0].history[0]).toEqual({ role: 'user', text: 'ما الحملات المجدولة؟' })
  })

  it('an AbortError we did not cause is a connection failure, and the field unlocks', async () => {
    const adapter: MusaedAdapter = { ask: async () => { throw new DOMException('foreign', 'AbortError') } }
    renderMusaed({ adapter })
    await openPanel()
    await ask('سؤال عن الحملات')
    expect(await screen.findByTestId('musaed-entry-error')).toHaveTextContent('تعذّر الوصول إلى مساعد')
    expect(field()).not.toHaveAttribute('readonly')
  })

  it('a synchronous throw inside ask() does not leave the chat stuck', async () => {
    let attempts = 0
    const adapter: MusaedAdapter = {
      ask: () => {
        attempts += 1
        if (attempts === 1) throw new MusaedConnectionError()
        return Promise.resolve({ kind: 'no_answer', text: 'لا شيء', synthetic: true, requestId: 'x' })
      },
    }
    renderMusaed({ adapter })
    await openPanel()
    await ask('سؤال عن الحملات')
    const failure = await screen.findByTestId('musaed-entry-error')
    fireEvent.click(within(failure).getByRole('button', { name: 'إعادة المحاولة' }))
    expect(await screen.findByTestId('musaed-entry-assistant')).toHaveTextContent('لا شيء')
    expect(attempts).toBe(2)
  })

  it('races: Enter twice sends once; «محادثة جديدة» with a pending request ignores its late answer', async () => {
    const { adapter, calls } = deferredAdapter()
    renderMusaed({ adapter })
    await openPanel()
    fireEvent.change(field(), { target: { value: 'سؤال أول عن الحملات' } })
    fireEvent.keyDown(field(), { key: 'Enter' })
    fireEvent.keyDown(field(), { key: 'Enter' })
    await waitFor(() => expect(calls).toHaveLength(1))
    await act(async () => {})
    expect(calls).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'محادثة جديدة' }))
    await act(async () => calls[0].resolve({ kind: 'answer', text: 'إجابة متأخرة', sources: [], synthetic: true, requestId: 'late' }))
    expect(screen.queryByText('إجابة متأخرة')).toBeNull()
    expect(screen.queryAllByTestId(/^musaed-entry-/)).toHaveLength(0)
    expect(screen.getByTestId('musaed-welcome')).toBeInTheDocument()
    expect(field()).not.toHaveAttribute('readonly')
  })

  it('races: retry while a request is pending is ignored (hook level)', async () => {
    const { adapter, calls } = deferredAdapter()
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <MusaedAdapterProvider adapter={adapter} typingDelayMs={0}>{children}</MusaedAdapterProvider>
    )
    const { result } = renderHook(() => useMusaedChat('tasks'), { wrapper })
    act(() => void result.current.send('سؤال أول'))
    await waitFor(() => expect(calls).toHaveLength(1))
    await act(async () => calls[0].reject(new MusaedConnectionError()))
    const errorId = result.current.entries[result.current.entries.length - 1].id
    act(() => result.current.retry(errorId))
    await waitFor(() => expect(calls).toHaveLength(2))
    // second retry of the same (now gone) entry while the first retry is still pending: nothing happens
    act(() => result.current.retry(errorId))
    act(() => void result.current.send('سؤال آخر'))
    await act(async () => {})
    expect(calls).toHaveLength(2)
    expect(result.current.busy).toBe(true)
  })

  it('history: the last ≤ 6 messages, text only; the conversation stays in memory (nothing stored)', async () => {
    const mock = createMockAdapter({ delayMs: 0 })
    const spy = vi.spyOn(mock, 'ask')
    const before = { ...window.localStorage }
    renderMusaed({ adapter: mock })
    await openPanel()
    for (let i = 1; i <= 5; i += 1) {
      await ask(`سؤال رقم ${i} عن الحملات`)
      await waitFor(() => expect(screen.getAllByTestId('musaed-entry-assistant')).toHaveLength(i))
    }
    expect(spy.mock.calls[0][0].history).toEqual([])
    const last = spy.mock.calls[4][0]
    expect(last.history).toHaveLength(6)
    expect(last.history[0]).toEqual({ role: 'user', text: 'سؤال رقم 2 عن الحملات' })
    expect(Object.keys(last.history[1]).sort()).toEqual(['role', 'text'])
    expect({ ...window.localStorage }).toEqual(before)

    fireEvent.click(screen.getByRole('button', { name: 'محادثة جديدة' }))
    expect(screen.queryAllByTestId('musaed-entry-assistant')).toHaveLength(0)
    expect(screen.getByTestId('musaed-welcome')).toBeInTheDocument()
  })
})

describe('mock adapter', () => {
  it('never touches the network and marks every reply synthetic', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, 'open')
    const adapter = createMockAdapter({ delayMs: 0 })
    const signal = new AbortController().signal
    const base = { section: 'tasks', history: [] }
    const replies = await Promise.all([
      adapter.ask({ ...base, message: 'ما المهام المتأخرة؟' }, { signal }),
      adapter.ask({ ...base, message: 'راتب زميلي' }, { signal }),
      adapter.ask({ ...base, message: 'asdfgh' }, { signal }),
    ])
    expect(replies.map((r) => r.kind)).toEqual(['answer', 'refused', 'no_answer'])
    expect(replies.every((r) => r.synthetic)).toBe(true)
    const answer = replies[0]
    if (answer.kind !== 'answer') throw new Error('expected an answer')
    expect(answer.sources.every((s) => s.href === null)).toBe(true)
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(xhrOpen).not.toHaveBeenCalled()
  })

  it('waits 700–1200 ms by default and stops on abort', async () => {
    vi.useFakeTimers()
    const adapter = createMockAdapter()
    const controller = new AbortController()
    const pending = adapter.ask({ message: 'ما المهام المتأخرة؟', section: 'tasks', history: [] }, { signal: controller.signal })
    let settled = false
    void pending.then(() => { settled = true }, () => { settled = true })
    await act(async () => { await vi.advanceTimersByTimeAsync(699) })
    expect(settled).toBe(false)
    await act(async () => { await vi.advanceTimersByTimeAsync(501) })
    expect(settled).toBe(true)

    const aborted = createMockAdapter().ask({ message: 'سؤال', section: 'tasks', history: [] }, { signal: controller.signal })
    controller.abort()
    await expect(aborted).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('user-event smoke', () => {
  it('types and sends with the keyboard', async () => {
    const user = userEvent.setup()
    renderMusaed()
    await user.click(screen.getByRole('button', { name: LAUNCHER }))
    await waitFor(() => expect(field()).toHaveFocus())
    await user.type(field(), 'ما المواد التسويقية الجاهزة؟{Enter}')
    expect(await screen.findByTestId('musaed-entry-assistant')).toBeInTheDocument()
  })
})
