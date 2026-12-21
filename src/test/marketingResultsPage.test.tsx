import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { axeCheck } from './axe'

/**
 * Design round — «نتائج الحملات» (period results page), its CSV, the quick view, and the two flag-gated tabs («نتائج الحملات»
 * for can.resultsPage, «صلاحيات المنصات» for can.managePlatformOwners). Fake data only.
 */

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))
const toast = vi.hoisted(() => ({ successToast: vi.fn(), errorToast: vi.fn() }))
vi.mock('@/lib/toast', () => toast)
const access = vi.hoisted(() => ({ allowed: (_p: string): boolean | null => null }))
vi.mock('@/contexts/PageAccessContext', () => ({ useOptionalPageAccess: () => ({ canAccessPath: (p: string) => access.allowed(p) }) }))
const download = vi.hoisted(() => ({ saveBlob: vi.fn(), REVOKE_AFTER_MS: 1 }))
vi.mock('@/components/marketingContent/planner/downloadFile', () => download)

const api = await import('@/api/marketingPeriodResultsApi')
const contentApi = await import('@/api/marketingContentApi')
const model = await import('@/components/marketingContent/results/periodResultsModel')
const display = await import('@/components/marketingContent/contentDisplay')
const { resetModuleCanCache } = await import('@/components/marketingContent/useMarketingModuleCan')
const { resetMembersCache } = await import('@/components/marketingContent/useMarketingMembers')
const { default: MarketingTabs } = await import('@/components/marketingContent/MarketingTabs')
const { default: MarketingResultsPage } = await import('@/pages/marketing/MarketingResultsPage')
const { default: MarketingPlatformOwnersPage } = await import('@/pages/marketing/MarketingPlatformOwnersPage')

type Raw = Record<string, unknown>

const ok = (data: unknown, meta: Raw = {}) => Promise.resolve({ data: { success: true, data, meta } })
const reject = (status: number, data: Raw) => {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig

  return Promise.reject(new AxiosError('fail', 'ERR', config, {}, { status, statusText: '', headers: {}, config, data }))
}

const tally = (registrations: number, attendees: number) => ({ registrations, attendees, attendance_rate: registrations ? attendees / registrations : null })
const SOURCES = [
  { source: 'whatsapp', label: 'واتساب', kind: 'platform', ...tally(52, 30) },
  { source: 'instagram', label: 'إنستغرام', kind: 'platform', ...tally(40, 20) },
  { source: 'telegram', label: 'تيليجرام', kind: 'platform', ...tally(0, 0) },
  { source: 'linkedin', label: 'لينكدإن', kind: 'platform', ...tally(29, 18) },
  { source: 'tiktok', label: 'تيك توك', kind: 'platform', ...tally(10, 4) },
  { source: 'facebook', label: 'فيسبوك', kind: 'platform', ...tally(5, 2) },
  { source: 'public', label: 'الرابط العام', kind: 'public', ...tally(21, 9) },
  { source: 'unknown', label: 'غير معروف', kind: 'unknown', ...tally(10, 3) },
]
const RESULTS = {
  available: true,
  reason: null,
  filters: { from: '2026-12-01', to: '2026-12-31', tz: 'Asia/Riyadh', campaign_id: null, platform: null, item: null },
  period: { from: '2026-12-01', to: '2026-12-31', tz: 'Asia/Riyadh', start_utc: '2026-11-30T21:00:00Z', end_utc: '2026-12-31T21:00:00Z' },
  kpis: {
    ...tally(167, 86),
    from_platform_links: tally(136, 74),
    public: tally(21, 9),
    unknown: tally(10, 3),
    best_platform: { source: 'linkedin', label: 'لينكدإن', ...tally(29, 18) },
    on_time: { rate: 0.83, published: 12, on_time: 10, grace_minutes: 60, range: { start_utc: null, end_utc: null } },
  },
  by_source: SOURCES,
  campaigns: [
    {
      id: 3,
      title: 'حملة تجريبية',
      status: 'active',
      program: { item_type: 'course', item_id: 12, type: 'workshop', title: 'ورشة تجريبية', state: 'executed', starts_at: '2026-12-10T15:00:00Z' },
      pieces: { total: 5, published: 3 },
      versions: { active: 9, published: 6 },
      ...tally(120, 60),
      best_platform: { source: 'whatsapp', label: 'واتساب', ...tally(52, 30) },
      by_source: SOURCES,
      results: { path: '/marketing/content/campaigns/3/results', query: { from: '2026-12-01', to: '2026-12-31', tz: 'Asia/Riyadh' } },
    },
    {
      id: 4,
      title: 'حملة ثانية',
      status: 'archived',
      program: { item_type: 'learning_path', item_id: 7, type: 'path', title: 'مسار تجريبي', state: 'upcoming', starts_at: '2027-03-20' },
      pieces: { total: 2, published: 0 },
      versions: { active: 2, published: 0 },
      ...tally(47, 26),
      best_platform: null,
      by_source: [],
      results: { path: '/marketing/content/campaigns/4/results', query: { tz: 'Asia/Riyadh' } },
    },
  ],
  not_counted: [{ id: 5, title: 'حملة خارج الفترة', reason: 'out_of_period' }],
  campaigns_counted: 2,
  programs_counted: 2,
  series: null,
  definitions: { attendance_rate: 'الحاضرون ÷ المسجلين' },
  cross_check: { programs_summary: { path: '/insights/programs/summary', query: { from: '2026-12-01', to: '2026-12-31', tz: 'Asia/Riyadh' }, note: 'x', items: ['course:12'] } },
  generated_at: '2026-12-16T10:00:00Z',
}

const CAN = { resultsPage: true, managePlatformOwners: true }

function serve(results: () => Promise<unknown> = () => ok(RESULTS, { can: CAN })) {
  http.get.mockImplementation((url: string) => {
    if (url === '/marketing/content/results') return results()
    if (url === '/marketing/content/results/export.csv') return Promise.resolve({ data: new Blob(['x']), headers: { 'content-disposition': 'attachment; filename=campaign-results-20261216_143005.csv' } })
    if (url === '/marketing/content/campaigns') return ok([{ id: 3, title: 'حملة تجريبية', status: 'active' }], { current_page: 1, last_page: 1, total: 1, per_page: 50, can: CAN })
    if (url === '/marketing/content/campaigns/3/results') return ok({ available: false, reason: 'no_program', message: 'نافذة الحملة السريعة' })
    if (url === '/marketing/content/platform-owners') return ok([{ platform: 'instagram', platform_label: 'إنستغرام', configured: true, is_enabled: true, owner: { id: 11, name: 'روان' } }], { can_manage: false })
    if (url === '/marketing/content/members') return ok([{ id: 11, name: 'روان' }])

    return ok([])
  })
}

function Loc() {
  const loc = useLocation()

  return <output data-testid="loc">{loc.pathname + loc.search}</output>
}

function renderAt(entry: string, element = <MarketingResultsPage />) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/dashboard/marketing/planner/results" element={element} />
        <Route path="/dashboard/marketing/planner/platform-owners" element={element} />
        <Route path="/dashboard/marketing/materials" element={element} />
      </Routes>
      <Loc />
    </MemoryRouter>,
  )
}

const resultsCalls = () => http.get.mock.calls.filter((c) => c[0] === '/marketing/content/results')
const loc = () => screen.getByTestId('loc').textContent ?? ''

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
  Element.prototype.scrollIntoView ??= function () {}
})

beforeEach(() => {
  vi.clearAllMocks()
  resetModuleCanCache()
  resetMembersCache()
  access.allowed = () => null
  serve()
})

describe('period results API', () => {
  it('reads the contract; tz always sent; unavailable keeps on_time; a date-only program start is that day', () => {
    const r = api.normalizePeriodResults({ data: RESULTS, meta: { can: CAN } })
    if (!r.available) throw new Error('expected available')
    expect(r.kpis).toMatchObject({ registrations: 167, attendees: 86, fromPlatformLinks: { registrations: 136 }, bestPlatform: { source: 'linkedin' }, onTime: { rate: 0.83, published: 12, onTime: 10, graceMinutes: 60 } })
    expect(r.bySource).toHaveLength(8)
    expect(r.campaigns[1].program).toMatchObject({ type: 'path', startsAt: '2027-03-20' })
    expect(r.crossCheck?.query).toEqual({ from: '2026-12-01', to: '2026-12-31', tz: 'Asia/Riyadh' })
    expect(r.can.resultsPage).toBe(true)
    expect(model.programsCrossCheckHref(r)).toBe('/dashboard/programs/insights?from=2026-12-01&to=2026-12-31&tz=Asia%2FRiyadh')

    const u = api.normalizePeriodResults({ data: { available: false, reason: 'no_program', message: '', filters: { tz: 'Asia/Riyadh' }, kpis: { on_time: { rate: 0.5, published: 2, on_time: 1 } } } })
    expect(u).toMatchObject({ available: false, reason: 'no_program', message: api.PERIOD_UNAVAILABLE_MESSAGES.no_program, onTime: { rate: 0.5, published: 2 } })

    expect(api.periodParams({ tz: 'Europe/Amsterdam' })).toEqual({ tz: 'Europe/Amsterdam' })
    expect(api.periodParams({ tz: 'Asia/Riyadh', from: '2026-12-10', to: '2026-12-01', campaignId: 3, platform: 'tiktok' })).toEqual({ tz: 'Asia/Riyadh', from: '2026-12-10', campaign_id: '3', platform: 'tiktok' })
    expect(display.formatProgramDay('2027-03-20')).toBe(display.formatDay('2027-03-20T12:00:00Z', 'UTC'))
    expect(display.formatProgramDay(null)).toBe('')
  })

  it('a 429 without a code is the module\'s Arabic sentence, never the platform\'s English', () => {
    const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig
    const e = new AxiosError('fail', 'ERR', config, {}, { status: 429, statusText: '', headers: {}, config, data: { success: false, message: 'Too Many Attempts.' } })
    expect(contentApi.toContentError(e).message).toBe('طلبات كثيرة في وقت قصير؛ انتظر قليلًا ثم أعد المحاولة.')
  })
})

describe('«نتائج الحملات» page', () => {
  it('an all-zero attendance names no «الأعلى»; no registrations at all says so', async () => {
    const zeroBest = { source: 'instagram', label: 'إنستغرام', ...tally(12, 0), attendance_rate: 0 }
    serve(() => ok({ ...RESULTS, kpis: { ...RESULTS.kpis, ...tally(12, 0), best_platform: zeroBest }, campaigns: [{ ...RESULTS.campaigns[0], best_platform: zeroBest }] }, { can: CAN }))
    const first = renderAt('/dashboard/marketing/planner/results?from=2026-12-01&to=2026-12-31&tz=Asia%2FRiyadh')
    const rate = await screen.findByTestId('kpi-attendance-rate')
    expect(rate).not.toHaveTextContent('الأعلى')
    expect(within(screen.getByTestId('results-campaign-3')).queryByText('إنستغرام')).toBeNull()
    first.unmount()

    serve(() => ok({ ...RESULTS, kpis: { ...RESULTS.kpis, ...tally(0, 0), best_platform: null } }, { can: CAN }))
    renderAt('/dashboard/marketing/planner/results?from=2026-12-01&to=2026-12-31&tz=Asia%2FRiyadh')
    expect(await screen.findByTestId('kpi-attendance-rate')).toHaveTextContent('لا توجد تسجيلات في الفترة المحددة')
  })

  it('a best platform with an unknown rate names no «الأعلى» either', async () => {
    const unknownBest = { source: 'instagram', label: 'إنستغرام', ...tally(12, 0), attendance_rate: null }
    serve(() => ok({ ...RESULTS, kpis: { ...RESULTS.kpis, best_platform: unknownBest } }, { can: CAN }))
    renderAt('/dashboard/marketing/planner/results?from=2026-12-01&to=2026-12-31&tz=Asia%2FRiyadh')
    expect(await screen.findByTestId('kpi-attendance-rate')).not.toHaveTextContent('الأعلى')
  })

  it('KPIs, by-platform rows (badge names), the campaign comparison and the cross-check link; tz sent', async () => {
    access.allowed = (p) => (p === '/dashboard/programs/insights' ? true : null)
    const { container } = renderAt('/dashboard/marketing/planner/results?from=2026-12-01&to=2026-12-31&tz=Asia%2FRiyadh')
    expect(await screen.findByRole('heading', { level: 1, name: 'نتائج الحملات' })).toBeInTheDocument()
    const kpis = await screen.findByTestId('results-kpis')
    expect(within(kpis).getByTestId('kpi-registrations')).toHaveTextContent('167')
    expect(within(kpis).getByTestId('kpi-registrations')).toHaveTextContent('136 من روابط المنصات · 21 الرابط العام · 10 غير معروف')
    expect(within(kpis).getByTestId('kpi-attendees')).toHaveTextContent('86')
    expect(within(kpis).getByTestId('kpi-attendance-rate')).toHaveTextContent('%')
    expect(within(kpis).getByTestId('kpi-on-time')).toHaveTextContent('10 من 12 منشورًا في موعده')
    expect(resultsCalls()[0][1]).toMatchObject({ params: { tz: 'Asia/Riyadh', from: '2026-12-01', to: '2026-12-31' } })

    const sources = screen.getByTestId('results-sources')
    expect(within(sources).getAllByRole('row')).toHaveLength(9)
    expect(within(screen.getByTestId('results-source-whatsapp')).getByText('واتساب')).toBeInTheDocument()

    const table = screen.getByTestId('results-campaigns')
    expect(within(table).getByRole('rowheader', { name: 'حملة تجريبية' })).toBeInTheDocument()
    expect(screen.getByTestId('results-campaign-3')).toHaveTextContent('3 / 5')
    expect(screen.getByTestId('results-campaign-4')).toHaveTextContent('مسار')
    expect(screen.getByText('حملات لم تُحسب (1)')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'مقارنة الإجمالي في «مؤشرات البرامج والمسارات»' })).toHaveAttribute('href', '/dashboard/programs/insights?from=2026-12-01&to=2026-12-31&tz=Asia%2FRiyadh')
    expect(await axeCheck(container)).toHaveNoViolations()
  })

  it('filters live in the URL and are sent; the CSV follows the same filters', async () => {
    renderAt('/dashboard/marketing/planner/results?tz=Asia%2FRiyadh')
    await screen.findByTestId('results-kpis')
    fireEvent.change(screen.getByLabelText('من يوم'), { target: { value: '2026-12-01' } })
    await waitFor(() => expect(loc()).toContain('from=2026-12-01'))
    fireEvent.click(screen.getByRole('button', { name: /^المنصة/ }))
    fireEvent.click(within(screen.getByRole('listbox', { name: 'المنصة' })).getByRole('option', { name: 'واتساب' }))
    await waitFor(() => expect(resultsCalls().at(-1)?.[1]).toMatchObject({ params: { tz: 'Asia/Riyadh', from: '2026-12-01', platform: 'whatsapp' } }))

    fireEvent.click(screen.getByRole('button', { name: 'تصدير CSV' }))
    await waitFor(() => expect(download.saveBlob).toHaveBeenCalledWith(expect.any(Blob), 'campaign-results-20261216_143005.csv'))
    expect(http.get).toHaveBeenCalledWith('/marketing/content/results/export.csv', expect.objectContaining({ params: { tz: 'Asia/Riyadh', from: '2026-12-01', platform: 'whatsapp' }, responseType: 'blob' }))
  })

  it('«عرض سريع» opens the campaign window over the page with the same period', async () => {
    renderAt('/dashboard/marketing/planner/results?from=2026-12-01&tz=Asia%2FRiyadh')
    fireEvent.click(await screen.findByRole('button', { name: 'عرض سريع: نتائج الحملة حملة تجريبية' }))
    const dialog = await screen.findByTestId('campaign-results-dialog')
    expect(await within(dialog).findByText('نافذة الحملة السريعة')).toBeInTheDocument()
    expect(http.get).toHaveBeenCalledWith('/marketing/content/campaigns/3/results', expect.objectContaining({ params: { from: '2026-12-01', tz: 'Asia/Riyadh' } }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'إغلاق' }))
    await waitFor(() => expect(screen.queryByTestId('campaign-results-dialog')).toBeNull())
  })

  it('unavailable: the reason and on-time only, never zeros; refusals and the throttle in Arabic', async () => {
    serve(() => ok({ available: false, reason: 'no_program_campaigns', message: 'لا حملة مرتبطة ببرنامج.', filters: { tz: 'Asia/Riyadh' }, kpis: { on_time: { rate: null, published: 0, on_time: 0 } } }, { can: CAN }))
    const first = renderAt('/dashboard/marketing/planner/results')
    expect(await screen.findByTestId('results-unavailable')).toHaveTextContent('لا حملة مرتبطة ببرنامج.')
    expect(screen.queryByTestId('kpi-registrations')).toBeNull()
    expect(screen.getByTestId('kpi-on-time')).toHaveTextContent('لا منشورات في الفترة')
    first.unmount()

    serve(() => reject(403, { success: false, code: 'RESULTS_FORBIDDEN', message: 'هذه الصفحة لمدير الإعلام والتسويق.' }))
    const second = renderAt('/dashboard/marketing/planner/results')
    expect(await screen.findByRole('alert')).toHaveTextContent('هذه الصفحة لمدير الإعلام والتسويق.')
    second.unmount()

    serve(() => reject(429, { success: false, message: 'Too Many Attempts.' }))
    renderAt('/dashboard/marketing/planner/results')
    expect(await screen.findByRole('alert')).toHaveTextContent('طلبات كثيرة في وقت قصير')
  })
})

describe('flag-gated tabs', () => {
  const names = () => within(screen.getByRole('navigation', { name: 'أقسام الإعلام والتسويق' })).getAllByRole('link').map((a) => a.textContent)

  it('order; «نتائج الحملات» needs resultsPage, «صلاحيات المنصات» needs managePlatformOwners; null = still reading', () => {
    const can = (over: Raw) => contentApi.normalizeModuleCan(over)
    const { rerender } = render(<MemoryRouter><MarketingTabs can={can({ resultsPage: true, managePlatformOwners: true })} /></MemoryRouter>)
    expect(names().slice(0, 5)).toEqual(['نظرة عامة', 'مخطط المحتوى', 'مواد النشر والروابط', 'نتائج الحملات', 'صلاحيات المنصات'])
    rerender(<MemoryRouter><MarketingTabs can={can({ resultsPage: true })} /></MemoryRouter>)
    expect(names()).toContain('نتائج الحملات')
    expect(names()).not.toContain('صلاحيات المنصات')
    rerender(<MemoryRouter><MarketingTabs can={can({})} /></MemoryRouter>)
    expect(names()).not.toContain('نتائج الحملات')
    rerender(<MemoryRouter><MarketingTabs can={null} /></MemoryRouter>)
    expect(names()).not.toContain('نتائج الحملات')
    expect(http.get).not.toHaveBeenCalled()
  })

  it('a page without its own can reads it once; the results tab is current on its page and the planner tab is not', async () => {
    renderAt('/dashboard/marketing/planner/platform-owners', <MarketingPlatformOwnersPage />)
    const tab = await screen.findByRole('link', { name: 'صلاحيات المنصات' })
    expect(tab).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'مخطط المحتوى' })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'نتائج الحملات' })).toHaveAttribute('href', '/dashboard/marketing/planner/results')
    expect(http.get).toHaveBeenCalledWith('/marketing/content/campaigns', expect.objectContaining({ params: { per_page: 1 } }))
    // The «مسؤولو المنصات» content, read-only for a viewer without can_manage.
    const panel = await screen.findByTestId('platform-owners-panel')
    expect(await within(panel).findByText('للاطلاع فقط: يعيّن مدير الإعلام والتسويق مسؤولي المنصات.')).toBeInTheDocument()
    expect(within(panel).getByRole('heading', { name: 'إنستغرام' })).toBeInTheDocument()
  })

  it('cold load: the base tabs show at once and the flagged ones keep their place (invisible) until the flags are known', () => {
    http.get.mockImplementation(() => new Promise(() => undefined))
    render(<MemoryRouter><MarketingTabs can={null} /></MemoryRouter>)
    expect(names()).toEqual(['نظرة عامة', 'مخطط المحتوى', 'مواد النشر والروابط'])
    const holders = screen.getAllByTestId('marketing-tab-placeholder')
    expect(holders.map((h) => h.textContent)).toEqual(['نتائج الحملات', 'صلاحيات المنصات'])
    for (const h of holders) {
      expect(h).toHaveClass('invisible')
      expect(h).toHaveAttribute('aria-hidden', 'true')
    }
  })

  it('flags known without them: no placeholder', () => {
    render(<MemoryRouter><MarketingTabs can={contentApi.normalizeModuleCan({})} /></MemoryRouter>)
    expect(screen.queryByTestId('marketing-tab-placeholder')).toBeNull()
  })

  it('a tab the page access refuses stays hidden even with the flag', () => {
    access.allowed = (p) => (p === '/dashboard/marketing/planner/results' ? false : null)
    render(<MemoryRouter><MarketingTabs can={contentApi.normalizeModuleCan({ resultsPage: true })} /></MemoryRouter>)
    expect(names()).not.toContain('نتائج الحملات')
  })
})

describe('review fixes — results page and the tabs', () => {
  it('a refused visit shows the message only: no filters, no CSV, no «إعادة المحاولة»', async () => {
    serve(() => reject(403, { success: false, code: 'RESULTS_FORBIDDEN', message: 'هذه الصفحة لمدير الإعلام والتسويق.' }))
    renderAt('/dashboard/marketing/planner/results')
    expect(await screen.findByTestId('results-forbidden')).toHaveTextContent('هذه الصفحة لمدير الإعلام والتسويق.')
    expect(screen.queryByRole('search', { name: 'تصفية النتائج' })).toBeNull()
    expect(screen.queryByRole('button', { name: /تصدير CSV/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /إعادة المحاولة/ })).toBeNull()
  })

  it('CSV stays disabled until can.resultsPage is known', async () => {
    let answer: (v: unknown) => void = () => undefined
    http.get.mockImplementation((url: string) => {
      if (url === '/marketing/content/results') return new Promise((resolve) => { answer = resolve })
      // The module flags are not known yet either.
      if (url === '/marketing/content/campaigns') return new Promise(() => undefined)

      return ok([])
    })
    renderAt('/dashboard/marketing/planner/results')
    const csv = await screen.findByRole('button', { name: /تصدير CSV/ })
    expect(csv).toBeDisabled()
    answer({ data: { success: true, data: RESULTS, meta: { can: CAN } } })
    await waitFor(() => expect(screen.getByRole('button', { name: /تصدير CSV/ })).toBeEnabled())
  })

  it('a filter change keeps the flagged tabs (the last known can) while it reloads', async () => {
    renderAt('/dashboard/marketing/planner/results')
    await screen.findByTestId('results-kpis')
    expect(screen.getByRole('link', { name: 'نتائج الحملات' })).toBeInTheDocument()
    http.get.mockImplementation((url: string) => (url === '/marketing/content/results' ? new Promise(() => undefined) : ok([])))
    fireEvent.click(screen.getByRole('button', { name: 'آخر 30 يومًا' }))
    expect(await screen.findByRole('status', { name: 'جارٍ تحميل نتائج الحملات' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'نتائج الحملات' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'صلاحيات المنصات' })).toBeInTheDocument()
  })

  it('a failed flags read is not kept: the next page reads again', async () => {
    http.get.mockImplementation(() => reject(500, { success: false }))
    const first = renderAt('/dashboard/marketing/planner/platform-owners', <MarketingPlatformOwnersPage />)
    await waitFor(() => expect(http.get).toHaveBeenCalledWith('/marketing/content/campaigns', expect.anything()))
    expect(screen.queryByRole('link', { name: 'نتائج الحملات' })).toBeNull()
    first.unmount()

    serve()
    renderAt('/dashboard/marketing/planner/platform-owners', <MarketingPlatformOwnersPage />)
    expect(await screen.findByRole('link', { name: 'نتائج الحملات' })).toBeInTheDocument()
    expect(http.get.mock.calls.filter((c) => c[0] === '/marketing/content/campaigns')).toHaveLength(2)
  })

  it('the comparison is full width and scrolls inside its card; the counts agree in Arabic', async () => {
    renderAt('/dashboard/marketing/planner/results')
    const table = await screen.findByTestId('results-campaigns')
    const section = table.closest('section')!
    expect(section).toHaveClass('min-w-0')
    // `relative`: the table's sr-only caption / header text is positioned inside the scroller, never against the page (which widened
    // a 390px page to 683px).
    expect(table.parentElement).toHaveClass('relative', 'overflow-x-auto')
    expect(screen.getByTestId('results-sources').parentElement).toHaveClass('relative', 'overflow-x-auto')
    expect(screen.getByTestId('results-not-counted')).toHaveClass('min-w-0')
    expect(section).toHaveTextContent('حملتان · برنامجان')
    // One column (no half-width cell): the platforms card comes after the comparison.
    expect(section.parentElement).toHaveClass('grid-cols-1')
  })

  it('a long comparison shows 10 campaigns first; «عرض المزيد» reveals the rest in place, «عرض أقل» folds back', async () => {
    const base = RESULTS.campaigns[0]
    const many = Array.from({ length: 13 }, (_, i) => ({ ...base, id: 100 + i, title: `حملة ${i + 1}` }))
    serve(() => ok({ ...RESULTS, campaigns: many, campaigns_counted: 13 }, { can: CAN }))
    renderAt('/dashboard/marketing/planner/results')
    // under a loaded CI run (the coverage pass) the page and the focus move can take longer than the 1 s default
    const table = await screen.findByTestId('results-campaigns', {}, { timeout: 5000 })
    const rows = () => table.querySelectorAll('tbody > tr')
    expect(rows()).toHaveLength(10)
    fireEvent.click(screen.getByRole('button', { name: 'عرض المزيد من مقارنة الحملات: 3 متبقية' }))
    expect(rows()).toHaveLength(13)
    // the first newly shown row's «عرض سريع» takes the focus the removed button had
    await waitFor(() => expect(screen.getByRole('button', { name: 'عرض سريع: نتائج الحملة حملة 11' })).toHaveFocus(), { timeout: 5000 })
    expect(resultsCalls()).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'عرض أقل من مقارنة الحملات' }))
    expect(rows()).toHaveLength(10)
  })

  it('two campaigns: no «عرض المزيد»', async () => {
    renderAt('/dashboard/marketing/planner/results')
    await screen.findByTestId('results-campaigns')
    expect(screen.queryByRole('button', { name: /عرض المزيد/ })).toBeNull()
  })

  it('period presets count the days of the chosen zone, not the browser\'s', () => {
    // 22:00 UTC on 30 Nov is already 1 Dec in Riyadh.
    const at = new Date('2026-11-30T22:00:00Z')
    expect(model.periodPreset('month', 'Asia/Riyadh', at)).toEqual({ from: '2026-12-01', to: '2026-12-01' })
    expect(model.periodPreset('30', 'Asia/Riyadh', at)).toEqual({ from: '2026-11-02', to: '2026-12-01' })
    expect(model.periodPreset('month', 'UTC', at)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(model.periodPreset('90', 'UTC', at)).toEqual({ from: '2026-09-02', to: '2026-11-30' })
  })
})
