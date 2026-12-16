import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { axeCheck } from './axe'
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * «نتائج الحملة» (contract §3) and the overview's registrations block (§4): per platform with «الرابط العام», «غير معروف» and the totals,
 * a day range, the shared-source note with links to the same program in Programs and Quality, the quiet `available:false` reason, the
 * window reachable from the planner's campaign bar and from the overview (closing returns there), and every overview number opening the
 * results with the same scope. Fixtures are invented (no real data).
 */

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))
vi.mock('@/lib/toast', () => ({ successToast: vi.fn(), errorToast: vi.fn(), default: { success: vi.fn(), error: vi.fn() } }))
/** The viewer's page access (only the cross-check links read it here). */
const access = vi.hoisted(() => ({ allowed: (_path: string) => true as boolean | null }))
vi.mock('@/contexts/PageAccessContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/contexts/PageAccessContext')>()),
  useOptionalPageAccess: () => ({ canAccessPath: (p: string) => access.allowed(p) }),
}))

const resultsApi = await import('@/api/marketingResultsApi')
const overviewApi = await import('@/api/marketingOverviewApi')
const model = await import('@/components/marketingContent/results/resultsModel')
const helpers = await import('@/components/marketingContent/planner/plannerHelpers')
const { resetMembersCache } = await import('@/components/marketingContent/useMarketingMembers')
const { default: MarketingPlannerPage } = await import('@/pages/marketing/MarketingPlannerPage')
const { default: MarketingOverviewPage } = await import('@/pages/marketing/MarketingOverviewPage')

type Raw = Record<string, unknown>

const ok = (data: unknown, meta: Raw = {}) => Promise.resolve({ data: { success: true, data, meta } })
const page = (data: unknown[], can: Raw = {}) => ok(data, { current_page: 1, last_page: 1, total: data.length, per_page: 50, can })
const reject = (status: number, data: Raw) => {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig

  return Promise.reject(new AxiosError('fail', 'ERR', config, {}, { status, statusText: '', headers: {}, config, data }))
}

const ROWS: Raw[] = [
  { source: 'whatsapp', label: 'واتساب', kind: 'platform', registrations: 4, attendees: 3, attendance_rate: 0.75, link: { code: 'wa12code', url: 'https://emc.test/workshops/t?via=wa12code', active: true, deactivated_at: null } },
  { source: 'instagram', label: 'إنستغرام', kind: 'platform', registrations: 2, attendees: 1, attendance_rate: 0.5, link: { code: 'ig12code', url: 'https://emc.test/workshops/t?via=ig12code', active: false, deactivated_at: '2026-12-10T15:00:00Z' } },
  { source: 'telegram', label: 'تيليجرام', kind: 'platform', registrations: 0, attendees: 0, attendance_rate: null, link: null },
  { source: 'linkedin', label: 'لينكدإن', kind: 'platform', registrations: 0, attendees: 0, attendance_rate: null, link: null },
  { source: 'tiktok', label: 'تيك توك', kind: 'platform', registrations: 0, attendees: 0, attendance_rate: null, link: null },
  { source: 'facebook', label: 'فيسبوك', kind: 'platform', registrations: 1, attendees: 0, attendance_rate: 0.0, link: { code: 'fb12code', url: 'https://emc.test/workshops/t?via=fb12code', active: true, deactivated_at: null } },
  { source: 'public', label: 'الرابط العام', kind: 'public', registrations: 2, attendees: 1, attendance_rate: 0.5, link: null },
  { source: 'unknown', label: 'غير معروف', kind: 'unknown', registrations: 1, attendees: 1, attendance_rate: 1.0, link: null },
]

const BLOCK: Raw = {
  available: true,
  campaign: { id: 3, title: 'حملة تجريبية' },
  program: { item_type: 'course', item_id: 12, type: 'workshop', title: 'ورشة تجريبية', public_url: `${window.location.origin}/workshops/t` },
  timezone: 'Asia/Riyadh',
  period: null,
  in_period: true,
  in_dashboards_scope: true,
  rows: ROWS,
  totals: { registrations: 10, attendees: 6, attendance_rate: 0.6 },
  definitions: { registrations: 'التسجيلات الفعّالة، شخص واحد لكل تسجيل.', public: 'تسجيل بلا رابط منصة فعّال.', unknown: 'تسجيلات قبل الميزة.' },
  cross_check: {
    filter: { item: 'course:12', tz: 'Asia/Riyadh' },
    programs_summary: { path: '/insights/programs/summary', query: { item: 'course:12', tz: 'Asia/Riyadh' }, compare: 'data.registrations + data.sources' },
    quality_item: { path: '/insights/quality/items/workshop/12', query: { tz: 'Asia/Riyadh' }, compare: 'data.registrations', applies: true },
    registration_sources: { path: '/registration-sources/workshop/12', compare: 'data.sources + data.totals', applies: true },
  },
  generated_at: '2026-12-16T08:00:00Z',
}

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
})

beforeEach(() => {
  vi.clearAllMocks()
  resetMembersCache()
  access.allowed = () => true
})

describe('the results API and model', () => {
  it('shows the program page only for an http(s) address on this site (anything else is no link)', () => {
    const origin = window.location.origin
    const programWith = (public_url: unknown) => resultsApi.normalizeCampaignResults({ ...BLOCK, program: { ...(BLOCK.program as Raw), public_url } })
    const urlOf = (v: unknown) => {
      const r = programWith(v)

      return r.available ? r.program?.publicUrl : 'unavailable'
    }
    expect(urlOf(`${origin}/workshops/t`)).toBe(`${origin}/workshops/t`)
    expect(urlOf('/workshops/t?x=1')).toBe(`${origin}/workshops/t?x=1`)
    expect(urlOf('https://elsewhere.example/workshops/t')).toBeNull()
    expect(urlOf('//elsewhere.example/workshops/t')).toBeNull()
    expect(urlOf('javascript:alert(1)')).toBeNull()
    expect(urlOf('data:text/html,hi')).toBeNull()
    expect(urlOf('http://[bad')).toBeNull()
    expect(urlOf(42)).toBeNull()
    expect(resultsApi.sameOriginPageUrl(null)).toBeNull()
  })

  it('reads the block: rows in order with kinds and links, totals, period flags, definitions and the cross-check', () => {
    const r = resultsApi.normalizeCampaignResults(BLOCK)
    expect(r.available).toBe(true)
    if (!r.available) return
    expect(r.rows.map((x) => x.source)).toEqual(['whatsapp', 'instagram', 'telegram', 'linkedin', 'tiktok', 'facebook', 'public', 'unknown'])
    expect(r.rows[1]).toMatchObject({ kind: 'platform', link: { active: false, deactivatedAt: '2026-12-10T15:00:00Z' } })
    expect(r.rows[6]).toMatchObject({ kind: 'public', link: null })
    expect(r.totals).toEqual({ registrations: 10, attendees: 6, attendanceRate: 0.6 })
    expect(r.program).toMatchObject({ itemType: 'course', itemId: 12, type: 'workshop' })
    expect(resultsApi.programCrossCheckHref(r)).toBe('/dashboard/programs/insights?item=course%3A12&tz=Asia%2FRiyadh')
    expect(resultsApi.qualityCrossCheckHref(r)).toBe('/dashboard/quality/insights?item=workshop:12')
  })

  it('the Programs cross-check opens «مؤشرات البرامج» limited to this program with the same days and zone (a learning path too)', () => {
    const withPeriod = resultsApi.normalizeCampaignResults({
      ...BLOCK,
      period: { from: '2026-12-01', to: '2026-12-15', tz: 'Asia/Riyadh', start_utc: '2026-11-30T21:00:00Z', end_utc: '2026-12-15T20:59:59Z' },
    })
    if (!withPeriod.available) throw new Error('expected available')
    const href = resultsApi.programCrossCheckHref(withPeriod) ?? ''
    const [path, query] = href.split('?')
    expect(path).toBe('/dashboard/programs/insights')
    expect(Object.fromEntries(new URLSearchParams(query))).toEqual({ item: 'course:12', from: '2026-12-01', to: '2026-12-15', tz: 'Asia/Riyadh' })

    const path4 = resultsApi.normalizeCampaignResults({ ...BLOCK, program: { item_type: 'learning_path', item_id: 4, type: 'path', title: 'مسار تجريبي' }, timezone: 'Europe/Amsterdam' })
    if (!path4.available) throw new Error('expected available')
    expect(resultsApi.programCrossCheckHref(path4)).toBe('/dashboard/programs/insights?item=learning_path%3A4&tz=Europe%2FAmsterdam')
  })

  it('reads defensively: wrapped answers, junk rows, missing pieces, a quality view that does not apply, a path program', () => {
    const r = resultsApi.normalizeCampaignResults({
      success: true,
      data: { available: true, rows: [{ source: 'public' }, {}, 'x', { source: 'mystery', registrations: '3', attendance_rate: 'n/a' }], program: { item_type: 'learning_path', item_id: 4 }, cross_check: { quality_item: { path: '/insights/quality/items/path/4', applies: false } }, in_period: false, in_dashboards_scope: false, period: { from: '2026-12-01', to: 'bad', tz: 'Europe/Amsterdam' } },
    })
    if (!r.available) throw new Error('expected available')
    expect(r.rows).toEqual([
      expect.objectContaining({ source: 'public', label: 'الرابط العام', kind: 'public', registrations: 0, attendanceRate: null }),
      expect.objectContaining({ source: 'mystery', label: 'mystery', kind: 'platform', registrations: 3, attendanceRate: null }),
    ])
    expect(r).toMatchObject({ inPeriod: false, inDashboardsScope: false, period: { from: '2026-12-01', to: null, tz: 'Europe/Amsterdam' }, totals: { registrations: 0 } })
    expect(resultsApi.programCrossCheckHref(r)).toBeNull()
    expect(resultsApi.qualityCrossCheckHref(r)).toBeNull()
  })

  it('available:false keeps the server reason, or says it in Arabic', () => {
    expect(resultsApi.normalizeCampaignResults({ available: false, reason: 'no_program', message: 'لا برنامج.', campaign: { id: 3, title: 'ح' } })).toEqual({ available: false, reason: 'no_program', message: 'لا برنامج.', campaign: { id: 3, title: 'ح' } })
    expect(resultsApi.normalizeCampaignResults({ available: false, reason: 'program_missing' })).toMatchObject({ message: expect.stringContaining('لم يعد موجودًا') })
    expect(resultsApi.normalizeCampaignResults(null)).toMatchObject({ available: false, message: resultsApi.NO_PROGRAM_MESSAGE })
  })

  it('sends only well-formed days and drops a `to` before `from`', async () => {
    expect(resultsApi.resultsParams({ from: '2026-12-01', to: '2026-12-31', tz: 'Asia/Riyadh' })).toEqual({ from: '2026-12-01', to: '2026-12-31', tz: 'Asia/Riyadh' })
    expect(resultsApi.resultsParams({ from: '2026-12-31', to: '2026-12-01' })).toEqual({ from: '2026-12-31' })
    expect(resultsApi.resultsParams({ from: '12/01/2026', to: null, tz: ' ' })).toEqual({})
    http.get.mockReturnValueOnce(Promise.resolve({ data: BLOCK }))
    await resultsApi.fetchCampaignResults(3, { from: '2026-12-01', tz: 'Asia/Riyadh' })
    expect(http.get).toHaveBeenCalledWith('/marketing/content/campaigns/3/results', expect.objectContaining({ params: { from: '2026-12-01', tz: 'Asia/Riyadh' }, skipErrorToast: true }))
    http.get.mockReturnValueOnce(reject(403, { code: 'MODULE_FORBIDDEN', message: 'لا تملك صلاحية.' }))
    await expect(resultsApi.fetchCampaignResults(3, {})).rejects.toMatchObject({ message: 'لا تملك صلاحية.' })
  })

  it('the window address and its range', () => {
    expect(model.campaignResultsHref(3)).toBe('/dashboard/marketing/planner/campaigns/3/results')
    expect(model.campaignResultsHref(3, '?view=list&campaign=3', { from: '2026-12-13', to: '2026-12-19', tz: 'Asia/Riyadh', other: 'x' })).toBe(
      '/dashboard/marketing/planner/campaigns/3/results?view=list&campaign=3&from=2026-12-13&to=2026-12-19&tz=Asia%2FRiyadh',
    )
    expect(helpers.plannerWindowOf('/dashboard/marketing/planner/campaigns/3/results')).toEqual({ kind: 'results', id: 3 })
    expect(helpers.parseWindowKey(helpers.windowKey({ kind: 'results', id: 3 }))).toEqual({ kind: 'results', id: 3 })
    expect(model.readResultsRange(new URLSearchParams('from=2026-12-01&to=nope&tz=Not/AZone'), 'Europe/Amsterdam')).toEqual({ from: '2026-12-01', to: null, tz: 'Europe/Amsterdam' })
    expect(model.rangeError('2026-12-10', '2026-12-01')).toContain('قبل يوم البداية')
    expect(model.rangeError('2026-12-01', null)).toBeNull()
  })
})

// ─── The window over the planner ─────────────────────────────────────────────────────────────────────────────────────────────────────

const campaign = (over: Raw = {}): Raw => ({ id: 3, title: 'حملة تجريبية', status: 'active', pieces_count: 2, program: null, can: { createPieces: true, workshopPlan: false, viewResults: true }, ...over })

function servePlanner(results: () => Promise<unknown> = () => Promise.resolve({ data: BLOCK }), camp: Raw = campaign()) {
  http.get.mockImplementation((url: string) => {
    if (url === '/marketing/content/pieces') return page([], { viewResults: true })
    if (url === '/marketing/content/campaigns') return page([camp])
    if (url === '/marketing/content/members') return ok([])
    if (url === '/marketing/content/campaigns/3/results') return results()
    if (url === '/marketing/content/overview') return ok(OVERVIEW, { can: { overview: true, viewResults: true } })

    return ok([])
  })
}

function Probe() {
  const loc = useLocation()
  const navigate = useNavigate()

  return (
    <>
      <output data-testid="loc">{loc.pathname + loc.search}</output>
      <button type="button" data-testid="browser-back" onClick={() => navigate(-1)} />
    </>
  )
}

function renderAt(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/dashboard/marketing/planner" element={<MarketingPlannerPage />} />
        <Route path="/dashboard/marketing/planner/overview" element={<MarketingOverviewPage />} />
        <Route path="/dashboard/marketing/planner/campaigns/:campaignId/results" element={<MarketingPlannerPage />} />
        <Route path="*" element={<p>صفحة أخرى</p>} />
      </Routes>
      <Probe />
    </MemoryRouter>,
  )
}

const loc = () => screen.getByTestId('loc').textContent

describe('the «نتائج الحملة» window', () => {
  it('opens from the planner campaign bar and shows every bucket, the link state, the totals, definitions and the cross-check', async () => {
    servePlanner()
    renderAt('/dashboard/marketing/planner')

    fireEvent.click(await screen.findByRole('button', { name: 'نتائج الحملة: حملة تجريبية' }))
    await waitFor(() => expect(loc()).toBe('/dashboard/marketing/planner/campaigns/3/results'))

    const dialog = await screen.findByTestId('campaign-results-dialog')
    await within(dialog).findByTestId('results-row-whatsapp')
    const cells = (s: string) => within(within(dialog).getByTestId(`results-row-${s}`)).getAllByRole('cell').map((c) => c.textContent)
    expect(cells('whatsapp')).toEqual(['مفعّل', '4', '3', '75%'])
    expect(cells('instagram')).toEqual(['موقوف', '2', '1', '50%'])
    expect(cells('telegram')).toEqual(['بلا رابط', '0', '0', '—'])
    expect(cells('facebook')).toEqual(['مفعّل', '1', '0', '0%'])
    expect(cells('public')).toEqual(['—', '2', '1', '50%'])
    expect(cells('unknown')).toEqual(['—', '1', '1', '100%'])
    expect(cells('totals')).toEqual(['', '10', '6', '60%'])
    expect(within(dialog).getByText(/^الرابط العام/, { selector: 'dt' })).toBeInTheDocument()

    const note = within(dialog).getByTestId('results-cross-check')
    expect(note).toHaveTextContent('«البرامج» و«الجودة»')
    expect(within(note).getByRole('link', { name: 'فتح البرنامج في «مؤشرات البرامج»' })).toHaveAttribute('href', '/dashboard/programs/insights?item=course%3A12&tz=Asia%2FRiyadh')
    expect(within(note).getByRole('link', { name: 'فتح البرنامج في «مؤشرات الجودة»' })).toHaveAttribute('href', '/dashboard/quality/insights?item=workshop:12')
    expect(within(dialog).getByText(/حُدّثت .*مكة \| .*هولندا/)).toBeInTheDocument()
    expect(http.get).toHaveBeenCalledWith('/marketing/content/campaigns/3/results', expect.objectContaining({ params: { tz: expect.any(String) } }))

    // closing returns to the planner
    fireEvent.click(within(dialog).getByRole('button', { name: 'إغلاق' }))
    await waitFor(() => expect(loc()).toBe('/dashboard/marketing/planner'))
  })

  it('the «نتائج الحملة» window has no WCAG A/AA violations', async () => {
    servePlanner()
    renderAt('/dashboard/marketing/planner/campaigns/3/results?platform=instagram')
    const dialog = await screen.findByTestId('campaign-results-dialog')
    await within(dialog).findByTestId('results-row-whatsapp')
    expect(await axeCheck(dialog)).toHaveNoViolations()
  })

  it('a cross-check link the viewer cannot open is not shown; with none, the note names the shared source and the matching filter', async () => {
    access.allowed = (p) => p.startsWith('/dashboard/quality')
    servePlanner()
    renderAt('/dashboard/marketing/planner/campaigns/3/results')
    const note = await screen.findByTestId('results-cross-check')
    expect(within(note).queryByRole('link', { name: /مؤشرات البرامج/ })).not.toBeInTheDocument()
    expect(within(note).getByRole('link', { name: /«مؤشرات الجودة»/ })).toHaveAttribute('href', '/dashboard/quality/insights?item=workshop:12')
    expect(within(note).queryByTestId('results-cross-check-filter')).not.toBeInTheDocument()
  })

  it('no cross-check link without page access, outside the dashboards’ scope, or when the Programs comparison does not apply', async () => {
    access.allowed = () => false
    servePlanner()
    const { unmount } = renderAt('/dashboard/marketing/planner/campaigns/3/results')
    const note = await screen.findByTestId('results-cross-check')
    expect(within(note).queryAllByRole('link')).toHaveLength(0)
    expect(within(note).getByTestId('results-cross-check-filter')).toHaveTextContent('للمطابقة في «البرامج» و«الجودة»: البرنامج «ورشة تجريبية»، كل الفترة، بتوقيت مكة.')
    unmount()

    const r = resultsApi.normalizeCampaignResults({ ...BLOCK, cross_check: { ...(BLOCK.cross_check as Raw), programs_summary: { path: '/insights/programs/summary', applies: false } } })
    if (!r.available) throw new Error('expected available')
    expect(resultsApi.programCrossCheckHref(r)).toBeNull()
    expect(resultsApi.qualityCrossCheckHref(r)).toBe('/dashboard/quality/insights?item=workshop:12')
    const out = resultsApi.normalizeCampaignResults({ ...BLOCK, in_dashboards_scope: false })
    if (!out.available) throw new Error('expected available')
    expect(resultsApi.programCrossCheckHref(out)).toBeNull()
    expect(resultsApi.qualityCrossCheckHref(out)).toBeNull()
  })

  it('opened for one platform (an overview narrowing): that row is marked and a note says the table shows every source', async () => {
    servePlanner()
    renderAt('/dashboard/marketing/planner/campaigns/3/results?platform=instagram&tz=Asia%2FRiyadh')
    const dialog = await screen.findByTestId('campaign-results-dialog')
    expect(await within(dialog).findByTestId('results-platform-note')).toHaveTextContent('إنستغرام')
    expect(within(dialog).getByTestId('results-row-instagram')).toHaveAttribute('aria-current', 'true')
    expect(within(dialog).getByTestId('results-row-whatsapp')).not.toHaveAttribute('aria-current')
    // the platform is display only: never sent to the server
    expect(http.get).toHaveBeenCalledWith('/marketing/content/campaigns/3/results', expect.objectContaining({ params: { tz: 'Asia/Riyadh' } }))
  })

  it('closing a window opened directly leaves the planner address without the results range', async () => {
    servePlanner()
    renderAt('/dashboard/marketing/planner/campaigns/3/results?view=list&from=2026-12-01&to=2026-12-31&tz=Asia%2FRiyadh')
    const dialog = await screen.findByTestId('campaign-results-dialog')
    await within(dialog).findByTestId('results-row-totals')
    fireEvent.click(within(dialog).getByRole('button', { name: 'إغلاق' }))
    await waitFor(() => expect(loc()).toBe('/dashboard/marketing/planner?view=list'))
  })

  it('no results button for a campaign the viewer may not see results of', async () => {
    servePlanner(undefined, campaign({ can: { createPieces: true, workshopPlan: false, viewResults: false } }))
    renderAt('/dashboard/marketing/planner')
    await screen.findByRole('button', { name: /^حملة تجريبية/ })
    expect(screen.queryByRole('button', { name: /نتائج الحملة/ })).not.toBeInTheDocument()
  })

  it('a day range from the address is sent; changing it re-reads; a reversed range is refused in Arabic without a request', async () => {
    servePlanner(() => Promise.resolve({ data: { ...BLOCK, period: { from: '2026-12-01', to: '2026-12-31', tz: 'Asia/Riyadh' }, in_period: false } }))
    renderAt('/dashboard/marketing/planner/campaigns/3/results?from=2026-12-01&to=2026-12-31&tz=Asia/Riyadh')

    const dialog = await screen.findByTestId('campaign-results-dialog')
    expect(await within(dialog).findByText(/لا لقاء لهذا البرنامج يبدأ في هذه الفترة/)).toBeInTheDocument()
    expect(within(dialog).getByText(/الأيام بتوقيت مكة/)).toBeInTheDocument()
    expect(http.get).toHaveBeenCalledWith('/marketing/content/campaigns/3/results', expect.objectContaining({ params: { from: '2026-12-01', to: '2026-12-31', tz: 'Asia/Riyadh' } }))

    const calls = () => http.get.mock.calls.filter(([u]) => u === '/marketing/content/campaigns/3/results').length
    const before = calls()
    fireEvent.change(within(dialog).getByLabelText('إلى يوم'), { target: { value: '2026-11-20' } })
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('يوم النهاية قبل يوم البداية')
    expect(calls()).toBe(before)

    fireEvent.click(within(dialog).getByRole('button', { name: 'كل الفترات' }))
    await waitFor(() => expect(loc()).toBe('/dashboard/marketing/planner/campaigns/3/results?tz=Asia%2FRiyadh'))
    await waitFor(() => expect(calls()).toBe(before + 1))
  })

  it('a campaign with no program shows the quiet reason, no table and no zeros', async () => {
    servePlanner(() => Promise.resolve({ data: { available: false, reason: 'no_program', message: 'هذه الحملة غير مرتبطة ببرنامج.', campaign: { id: 3, title: 'حملة تجريبية' } } }))
    renderAt('/dashboard/marketing/planner/campaigns/3/results')

    const quiet = await screen.findByTestId('results-unavailable')
    expect(quiet).toHaveTextContent('هذه الحملة غير مرتبطة ببرنامج.')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('a failed read says so and retries', async () => {
    let n = 0
    servePlanner(() => (n++ === 0 ? reject(500, {}) : Promise.resolve({ data: BLOCK })))
    renderAt('/dashboard/marketing/planner/campaigns/3/results')

    const dialog = await screen.findByTestId('campaign-results-dialog')
    fireEvent.click(await within(dialog).findByRole('button', { name: 'إعادة المحاولة' }))
    expect(await within(dialog).findByTestId('results-row-totals')).toBeInTheDocument()
  })
})

// ─── The overview ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const REG: Raw = {
  available: true,
  period: 'all',
  range: null,
  platform: null,
  campaigns_counted: 2,
  programs_counted: 2,
  totals: { registrations: 14, attendees: 9, attendance_rate: 0.6429 },
  by_source: [
    { source: 'whatsapp', label: 'واتساب', registrations: 6, attendees: 4, attendance_rate: 0.6667 },
    { source: 'instagram', label: 'إنستغرام', registrations: 0, attendees: 0, attendance_rate: null },
    { source: 'public', label: 'الرابط العام', registrations: 3, attendees: 2, attendance_rate: 0.6667 },
    { source: 'unknown', label: 'غير معروف', registrations: 5, attendees: 3, attendance_rate: 0.6 },
  ],
  campaigns: [
    { campaign_id: 3, title: 'حملة تجريبية', program: { item_type: 'course', item_id: 12, title: 'ورشة تجريبية' }, totals: { registrations: 10, attendees: 6, attendance_rate: 0.6 }, by_source: [], results: { path: '/marketing/content/campaigns/3/results', query: { from: null, to: null, tz: 'Asia/Riyadh' } } },
    { campaign_id: 4, title: 'حملة ثانية', program: { item_type: 'course', item_id: 13, title: 'دورة تجريبية' }, totals: { registrations: 4, attendees: 3, attendance_rate: 0.75 }, by_source: [], results: { path: '/marketing/content/campaigns/4/results', query: { tz: 'Asia/Riyadh' } } },
  ],
}

const OVERVIEW: Raw = {
  generated_at: '2026-12-16T08:00:00Z',
  timezone: 'Asia/Riyadh',
  week: { from: '2026-12-13', to: '2026-12-19' },
  indicators: { awaiting_review: { count: 0 }, overdue: { count: 0 }, unassigned: null, on_time: { rate: null, published: 0, on_time: 0, window_days: 30 }, registrations: REG },
  attention: [],
  campaigns: [{ id: 3, title: 'حملة تجريبية', on_hold: false, pieces_total: 2, pieces_approved: 1, pieces_by_stage: {}, versions: { published: 0, active: 2 }, late: 0, filter: { campaign: 3 } }],
  schedule: [],
  workload: null,
}

function serveOverview(reg: Raw = REG) {
  http.get.mockImplementation((url: string, config?: { params?: Raw }) => {
    if (url === '/marketing/content/overview') {
      const week = config?.params?.registrations_period === 'week'
      const r = week ? { ...reg, period: 'week', range: { from: '2026-12-13', to: '2026-12-19', tz: 'Asia/Riyadh' } } : reg

      return ok({ ...OVERVIEW, indicators: { ...(OVERVIEW.indicators as Raw), registrations: r } }, { can: { overview: true, viewResults: true } })
    }
    if (url === '/marketing/content/campaigns/3/results') return Promise.resolve({ data: BLOCK })
    if (url === '/marketing/content/pieces') return page([], { viewResults: true })
    if (url === '/marketing/content/campaigns') return page([campaign()])

    return ok([])
  })
}

describe('the overview registrations block', () => {
  it('normalizes the block (and a nothing-to-count answer) defensively', () => {
    const r = overviewApi.normalizeRegistrations(REG)
    expect(r).toMatchObject({ available: true, period: 'all', campaignsCounted: 2, programsCounted: 2, totals: { registrations: 14, attendees: 9, attendanceRate: 0.6429 } })
    expect(r.bySource.map((s) => s.source)).toEqual(['whatsapp', 'instagram', 'public', 'unknown'])
    expect(r.campaigns[0]).toMatchObject({ campaignId: 3, program: { itemId: 12 }, resultsQuery: { tz: 'Asia/Riyadh' } })
    expect(overviewApi.normalizeRegistrations({ available: false, reason: 'no_program_campaigns', note: 'لا حملات.' })).toMatchObject({ available: false, reason: 'no_program_campaigns', note: 'لا حملات.', campaigns: [] })
    expect(overviewApi.normalizeRegistrations({ available: true, campaigns: [{ campaign_id: 0 }, { campaign_id: 2, program: { item_id: 0 } }], range: { from: '2026-12-13' } })).toMatchObject({ range: null, campaigns: [{ campaignId: 2, program: null }] })
    expect(overviewApi.overviewParams({ tz: 'Asia/Riyadh', registrationsPeriod: 'week' })).toEqual({ tz: 'Asia/Riyadh', registrations_period: 'week' })
    expect(overviewApi.overviewParams({ tz: 'Asia/Riyadh', registrationsPeriod: 'all' })).toEqual({ tz: 'Asia/Riyadh' })
  })

  it('shows real numbers by platform; each campaign number opens its results with the same scope, and closing comes back', async () => {
    serveOverview()
    renderAt('/dashboard/marketing/planner/overview')

    const block = await screen.findByTestId('overview-registrations')
    expect(block).toHaveTextContent('14')
    expect(within(block).getByTestId('overview-source-whatsapp')).toHaveTextContent('واتساب: 6')
    expect(within(block).getByTestId('overview-source-public')).toHaveTextContent('الرابط العام: 3')
    expect(within(block).queryByTestId('overview-source-instagram')).not.toBeInTheDocument()
    // two campaigns: the overall number is not one campaign's
    expect(within(block).queryByRole('link', { name: /كل الحملات/ })).not.toBeInTheDocument()

    fireEvent.click(within(block).getByRole('link', { name: /حملة تجريبية: 10 مسجل، 6 حاضر/ }))
    expect(loc()).toBe('/dashboard/marketing/planner/campaigns/3/results?tz=Asia%2FRiyadh')
    const dialog = await screen.findByTestId('campaign-results-dialog')
    expect(await within(dialog).findByTestId('results-row-totals')).toHaveTextContent('10')

    fireEvent.click(within(dialog).getByRole('button', { name: 'إغلاق' }))
    await waitFor(() => expect(loc()).toBe('/dashboard/marketing/planner/overview'))
  })

  it('the week period is asked of the server and carried into the campaign links', async () => {
    serveOverview()
    renderAt('/dashboard/marketing/planner/overview')

    fireEvent.click(await screen.findByRole('button', { name: 'الأسبوع المختار' }))
    await waitFor(() => expect(loc()).toBe('/dashboard/marketing/planner/overview?reg=week'))
    await waitFor(() => expect(http.get).toHaveBeenCalledWith('/marketing/content/overview', expect.objectContaining({ params: expect.objectContaining({ registrations_period: 'week' }) })))
    expect(await screen.findByRole('button', { name: 'الأسبوع المختار' })).toHaveAttribute('aria-pressed', 'true')

    // the campaign progress row opens the results with the week's range
    fireEvent.click(screen.getByRole('link', { name: 'نتائج الحملة: حملة تجريبية' }))
    expect(loc()).toBe('/dashboard/marketing/planner/campaigns/3/results?from=2026-12-13&to=2026-12-19&tz=Asia%2FRiyadh')
  })

  it('a single counted campaign makes the overall numbers a link too', async () => {
    serveOverview({ ...REG, campaigns_counted: 1, programs_counted: 1, campaigns: [(REG.campaigns as Raw[])[0]] })
    renderAt('/dashboard/marketing/planner/overview')
    expect(await screen.findByRole('link', { name: /كل الحملات: 14 مسجل/ })).toHaveAttribute('href', '/dashboard/marketing/planner/campaigns/3/results?tz=Asia%2FRiyadh')
  })

  it('a platform narrowing travels into the results (highlighted there); each campaign row is one link; counts agree in Arabic', async () => {
    serveOverview({ ...REG, platform: 'instagram', by_source: [{ source: 'instagram', label: 'إنستغرام', registrations: 0, attendees: 0, attendance_rate: null }] })
    renderAt('/dashboard/marketing/planner/overview?platform=instagram')

    const block = await screen.findByTestId('overview-registrations')
    expect(block).toHaveTextContent('برنامجان في حملتين')
    expect(within(block).getByTestId('overview-source-instagram')).toHaveTextContent('إنستغرام: 0')
    const row = within(block).getByTestId('overview-registrations-campaign-3')
    expect(within(row).getAllByRole('link')).toHaveLength(1)
    expect(within(row).getByRole('link')).toHaveAttribute('href', '/dashboard/marketing/planner/campaigns/3/results?tz=Asia%2FRiyadh&platform=instagram')
    expect(screen.getByRole('link', { name: 'نتائج الحملة: حملة تجريبية' }).getAttribute('href')).toContain('platform=instagram')
  })

  it('unavailable: the server’s quiet sentence, never numbers', async () => {
    serveOverview({ available: false, reason: 'no_program_campaigns', note: 'لا حملة مرتبطة ببرنامج في هذا النطاق.' })
    renderAt('/dashboard/marketing/planner/overview')
    const note = await screen.findByRole('note', { name: 'التسجيلات من روابط المنصات' })
    expect(note).toHaveTextContent('لا حملة مرتبطة ببرنامج في هذا النطاق.')
    expect(note.textContent).not.toMatch(/\d/)
  })
})
