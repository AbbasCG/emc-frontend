import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { AxiosError, AxiosHeaders } from 'axios'
import type { EffectivePageAccessRow } from '@/api/accessControlApi'
import DashboardLayout from '@/layouts/DashboardLayout'
import { useSidebarOrder } from '@/hooks/useSidebarOrder'
import { SIDEBAR_ORDER_MESSAGES, sidebarOrderErrorMessage } from '@/api/sidebarOrderApi'
import { LanguageProvider } from '@/i18n/LanguageProvider'
import baseline from '@/test/fixtures/accessEffectiveBaseline.json'

/**
 * «ترتيب القائمة»: shown only when the server says the account is eligible; moves stay inside a section; save sends the
 * ids in displayed order; cancel discards; restore asks the server for the default.
 */

type Fixture = { key: string; primary_route: string; route_patterns: string[]; label_ar: string; category: string }

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 7, name: 'مدير', email: 'a@emc.test', role: 'admin', permissions: [] }, isAuthenticated: true, isLoading: false, isImpersonating: false, logout: vi.fn() }),
}))
const access = vi.hoisted(() => ({ pages: [] as unknown[] }))
vi.mock('@/contexts/PageAccessContext', () => ({
  usePageAccess: () => ({ status: 'ready', pages: access.pages, refresh: async () => {}, canAccessPath: () => true, canAccessKey: () => true, isReady: true, allowedKeys: new Set(), pageForPath: () => null }),
}))
vi.mock('@/contexts/FinancialRequestContext', () => ({
  useFinancialRequestContext: () => ({ canCreate: false }),
  FinancialRequestProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

const api = vi.hoisted(() => ({
  getSidebarOrder: vi.fn(),
  saveSidebarOrder: vi.fn(),
  resetSidebarOrder: vi.fn(),
}))
vi.mock('@/api/sidebarOrderApi', async (importOriginal) => ({ ...(await importOriginal<object>()), ...api }))

beforeAll(() => {
  Element.prototype.scrollIntoView ??= () => {}
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
})

function row(key: string): EffectivePageAccessRow {
  const f = (baseline.catalog as Fixture[]).find((c) => c.key === key)
  if (!f) throw new Error(`unknown fixture key ${key}`)
  return {
    key, allowed: true, primarySource: 'role', primarySourceLabelAr: '', sources: ['role'], overrideState: null, protected: false, reason: '',
    labelAr: f.label_ar, category: f.category as never, categoryLabelAr: 'العمليات', riskLevel: 'SAFE_DELEGATABLE' as never,
    primaryRoute: f.primary_route, routePatterns: f.route_patterns,
  }
}

/** An axios error with a response (status + body), or without one (a network failure) when `status` is null. */
function httpError(status: number | null, data: unknown = {}) {
  if (status === null) return new AxiosError('Network Error', 'ERR_NETWORK')
  const response = { status, statusText: '', headers: {}, config: { headers: new AxiosHeaders() }, data }
  return new AxiosError(String(status), 'ERR_BAD_REQUEST', undefined, undefined, response)
}

const state = (eligible: boolean, order: string[] = []) => ({ eligible, order, customized: order.length > 0, updatedAt: null })

const DEFAULT = ['مهامي ومسؤولياتي', 'لوحة التشغيل', 'إدارة المهام']

function renderSidebar() {
  access.pages = [row('operations.my_tasks'), row('operations.board'), row('operations.tasks')]
  return render(
    <LanguageProvider>
      <MemoryRouter initialEntries={['/dashboard/admin/tasks/my']}>
        <Routes>
          <Route element={<DashboardLayout />}>
            <Route path="*" element={<p>الصفحة</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </LanguageProvider>,
  )
}

/** Labels of the sidebar links, in order (the nav only). */
function navLabels(): string[] {
  const nav = screen.getByRole('navigation', { name: 'قائمة لوحة التحكم' })
  return within(nav).getAllByRole('link').map((a) => a.textContent?.trim() ?? '')
}

/** Labels of the «المهام والعمليات» section in order mode (every section is expanded there). */
function editorLabels(): string[] {
  const region = screen.getByRole('region', { name: 'ترتيب القائمة' })
  const section = within(region).getByRole('region', { name: 'المهام والعمليات' })
  return within(section).getAllByRole('listitem').map((li) => li.textContent?.trim() ?? '')
}

beforeEach(() => {
  api.getSidebarOrder.mockReset()
  api.saveSidebarOrder.mockReset()
  api.resetSidebarOrder.mockReset()
})

describe('«ترتيب القائمة»', () => {
  it('is hidden when the server says the account is not eligible', async () => {
    api.getSidebarOrder.mockResolvedValue(state(false))
    renderSidebar()
    await waitFor(() => expect(api.getSidebarOrder).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(navLabels()).toEqual(DEFAULT))
    expect(screen.queryByRole('button', { name: 'ترتيب القائمة' })).toBeNull()
  })

  it('applies the saved order inside the section', async () => {
    api.getSidebarOrder.mockResolvedValue(state(true, ['operations.tasks', 'operations.my_tasks', 'operations.board']))
    renderSidebar()
    await waitFor(() => expect(navLabels()).toEqual(['إدارة المهام', 'مهامي ومسؤولياتي', 'لوحة التشغيل']))
  })

  it('moves with the buttons and saves the ids in displayed order', async () => {
    api.getSidebarOrder.mockResolvedValue(state(true))
    api.saveSidebarOrder.mockImplementation(async (order: string[]) => state(true, order))
    renderSidebar()

    fireEvent.click(await screen.findByRole('button', { name: 'ترتيب القائمة' }))
    expect(screen.queryByRole('navigation', { name: 'قائمة لوحة التحكم' })).toBeNull()
    expect(editorLabels()).toEqual(DEFAULT)
    // edge arrows stay focusable (aria-disabled) and ignore the click
    expect(screen.getByRole('button', { name: 'نقل «مهامي ومسؤولياتي» لأعلى' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('button', { name: 'نقل «إدارة المهام» لأسفل' })).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'نقل «مهامي ومسؤولياتي» لأعلى' }))
    expect(editorLabels()).toEqual(DEFAULT)
    expect(screen.getByRole('button', { name: 'اسحب لنقل «لوحة التشغيل»' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'نقل «لوحة التشغيل» لأعلى' }))
    expect(editorLabels()).toEqual(['لوحة التشغيل', 'مهامي ومسؤولياتي', 'إدارة المهام'])
    expect(screen.getByText(/نُقل «لوحة التشغيل» إلى الموضع 1 من 3/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'حفظ الترتيب' }))
    // the flat list of every section's ids, group by group (the structural links of «النظام والإعدادات» follow)
    await waitFor(() =>
      expect(api.saveSidebarOrder).toHaveBeenCalledWith(['operations.board', 'operations.my_tasks', 'operations.tasks', 'nav.settings', 'nav.documents', 'nav.ai']),
    )
    await waitFor(() => expect(navLabels()).toEqual(['لوحة التشغيل', 'مهامي ومسؤولياتي', 'إدارة المهام']))
    expect(screen.queryByRole('region', { name: 'ترتيب القائمة' })).toBeNull()
  })

  it('keyboard focus stays on the moved row: same arrow, then the opposite one at the edge', async () => {
    api.getSidebarOrder.mockResolvedValue(state(true))
    renderSidebar()

    fireEvent.click(await screen.findByRole('button', { name: 'ترتيب القائمة' }))
    fireEvent.click(screen.getByRole('button', { name: 'نقل «مهامي ومسؤولياتي» لأسفل' }))
    expect(editorLabels()).toEqual(['لوحة التشغيل', 'مهامي ومسؤولياتي', 'إدارة المهام'])
    expect(screen.getByRole('button', { name: 'نقل «مهامي ومسؤولياتي» لأسفل' })).toHaveFocus()

    fireEvent.click(screen.getByRole('button', { name: 'نقل «مهامي ومسؤولياتي» لأسفل' }))
    expect(editorLabels()).toEqual(['لوحة التشغيل', 'إدارة المهام', 'مهامي ومسؤولياتي'])
    // the last row: «لأسفل» is at the edge, focus moves to «لأعلى» of the same row
    expect(screen.getByRole('button', { name: 'نقل «مهامي ومسؤولياتي» لأعلى' })).toHaveFocus()
  })

  it('cancel discards the moves', async () => {
    api.getSidebarOrder.mockResolvedValue(state(true))
    renderSidebar()

    fireEvent.click(await screen.findByRole('button', { name: 'ترتيب القائمة' }))
    fireEvent.click(screen.getByRole('button', { name: 'نقل «مهامي ومسؤولياتي» لأسفل' }))
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }))

    expect(navLabels()).toEqual(DEFAULT)
    expect(api.saveSidebarOrder).not.toHaveBeenCalled()
    // keyboard focus goes back to the button that opened order mode
    expect(screen.getByRole('button', { name: 'ترتيب القائمة' })).toHaveFocus()
  })

  it('a successful save closes order mode and returns focus to «ترتيب القائمة»', async () => {
    api.getSidebarOrder.mockResolvedValue(state(true))
    api.saveSidebarOrder.mockImplementation(async (order: string[]) => state(true, order))
    renderSidebar()

    fireEvent.click(await screen.findByRole('button', { name: 'ترتيب القائمة' }))
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الترتيب' }))

    await waitFor(() => expect(screen.queryByRole('region', { name: 'ترتيب القائمة' })).toBeNull())
    expect(screen.getByRole('button', { name: 'ترتيب القائمة' })).toHaveFocus()
  })

  it('a restore refused with 419 says to refresh or sign in again, not a connection failure', async () => {
    api.getSidebarOrder.mockResolvedValue(state(true, ['operations.tasks', 'operations.board', 'operations.my_tasks']))
    api.resetSidebarOrder.mockRejectedValue(httpError(419, { message: 'CSRF token mismatch.' }))
    renderSidebar()

    fireEvent.click(await screen.findByRole('button', { name: 'ترتيب القائمة' }))
    fireEvent.click(screen.getByRole('button', { name: 'استعادة الترتيب الافتراضي' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(SIDEBAR_ORDER_MESSAGES.sessionChanged)
    expect(screen.getByRole('alert')).not.toHaveTextContent('تعذّر الاتصال بالخادم')
    expect(screen.getByRole('region', { name: 'ترتيب القائمة' })).toBeInTheDocument()
  })

  it('restore asks the server for the default and shows it', async () => {
    api.getSidebarOrder.mockResolvedValue(state(true, ['operations.tasks', 'operations.board', 'operations.my_tasks']))
    api.resetSidebarOrder.mockResolvedValue(state(true))
    renderSidebar()

    fireEvent.click(await screen.findByRole('button', { name: 'ترتيب القائمة' }))
    expect(editorLabels()).toEqual(['إدارة المهام', 'لوحة التشغيل', 'مهامي ومسؤولياتي'])
    fireEvent.click(screen.getByRole('button', { name: 'استعادة الترتيب الافتراضي' }))

    await waitFor(() => expect(api.resetSidebarOrder).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(editorLabels()).toEqual(DEFAULT))
  })

  it('a refused save shows the server message inline and stays in order mode', async () => {
    api.getSidebarOrder.mockResolvedValue(state(true))
    const response = { status: 422, statusText: '', headers: {}, config: { headers: new AxiosHeaders() }, data: { errors: { order: ['ترتيب غير صالح.'] } } }
    api.saveSidebarOrder.mockRejectedValue(new AxiosError('422', 'ERR_BAD_REQUEST', undefined, undefined, response))
    renderSidebar()

    fireEvent.click(await screen.findByRole('button', { name: 'ترتيب القائمة' }))
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الترتيب' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('ترتيب غير صالح.')
    expect(screen.getByRole('region', { name: 'ترتيب القائمة' })).toBeInTheDocument()
  })
})

describe('useSidebarOrder', () => {
  it('a save sends only ids the server accepts for this account (nav.* and allowed page keys)', async () => {
    api.getSidebarOrder.mockResolvedValue(state(true))
    api.saveSidebarOrder.mockImplementation(async (order: string[]) => state(true, order))
    const { result } = renderHook(() => useSidebarOrder(7, [row('operations.board'), { ...row('operations.tasks'), allowed: false }]))
    await waitFor(() => expect(result.current.eligible).toBe(true))

    await act(async () => {
      await result.current.save(['operations.tasks', 'operations.board', 'nav.ai', 'personal.notifications'])
    })
    expect(api.saveSidebarOrder).toHaveBeenCalledWith(['operations.board', 'nav.ai'])
  })

  it('a save finishing after a user switch does not overwrite the new account', async () => {
    api.getSidebarOrder.mockResolvedValueOnce(state(true, ['operations.board'])).mockResolvedValueOnce(state(true, ['operations.tasks']))
    let finishSave: (value: ReturnType<typeof state>) => void = () => {}
    api.saveSidebarOrder.mockReturnValue(new Promise((resolve) => { finishSave = resolve }))
    const pages = [row('operations.board'), row('operations.tasks')]
    const { result, rerender } = renderHook(({ id }) => useSidebarOrder(id, pages), { initialProps: { id: 7 } })
    await waitFor(() => expect(result.current.order).toEqual(['operations.board']))

    let saving: Promise<unknown> = Promise.resolve()
    act(() => {
      saving = result.current.save(['operations.board'])
    })
    rerender({ id: 8 })
    await waitFor(() => expect(result.current.order).toEqual(['operations.tasks']))

    await act(async () => {
      finishSave(state(true, ['operations.board']))
      await saving
    })
    expect(result.current.order).toEqual(['operations.tasks'])
  })
})

describe('sidebarOrderErrorMessage', () => {
  it.each([
    ['419 session / CSRF token changed', httpError(419, { message: 'CSRF token mismatch.' }), 'انتهت الجلسة أو تغيّرت. حدّث الصفحة، وإن تكرر ذلك فسجّل الدخول من جديد ثم أعد المحاولة.'],
    ['401 signed out', httpError(401, { message: 'Unauthenticated.' }), 'انتهت جلستك. سجّل الدخول من جديد ثم أعد المحاولة.'],
    ['403 not eligible', httpError(403, { code: 'sidebar_order_not_eligible' }), 'لا يمكن حفظ الترتيب لهذا الحساب.'],
    ['403 impersonating', httpError(403, { code: 'impersonation_forbidden' }), 'لا يمكن تغيير ترتيب القائمة أثناء الدخول بحساب مستخدم آخر.'],
    ['429 throttled', httpError(429), 'محاولات كثيرة. انتظر دقيقة ثم أعد المحاولة.'],
    ['422 first field message', httpError(422, { errors: { order: ['ترتيب غير صالح.'], 'order.0': ['آخر'] } }), 'ترتيب غير صالح.'],
    ['422 without field messages', httpError(422, { message: 'invalid' }), 'تعذّر حفظ الترتيب: القائمة المرسلة غير صالحة.'],
    ['500 server error', httpError(500), 'حدث خطأ في الخادم. حاول مرة أخرى بعد قليل.'],
    ['no response (network)', httpError(null), 'تعذّر الاتصال بالخادم. حاول مرة أخرى.'],
  ])('%s', (_label, error, message) => {
    expect(sidebarOrderErrorMessage(error)).toBe(message)
  })

  it('only a request with no response is a connection failure', () => {
    for (const status of [401, 403, 419, 422, 429, 500]) {
      expect(sidebarOrderErrorMessage(httpError(status))).not.toBe(SIDEBAR_ORDER_MESSAGES.network)
    }
    expect(sidebarOrderErrorMessage(new Error('boom'))).not.toBe(SIDEBAR_ORDER_MESSAGES.network)
  })
})
