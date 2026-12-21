import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { axeCheck } from './axe'
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * «نظرة عامة» of «الإعلام والتسويق»: real numbers from GET /marketing/content/overview, every indicator opens the planner with the
 * server's filter for it, the registrations block stays quiet while `available: false`, and loading / empty / error states.
 */

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))
const toast = vi.hoisted(() => ({ successToast: vi.fn(), errorToast: vi.fn() }))
vi.mock('@/lib/toast', () => toast)

const overviewApi = await import('@/api/marketingOverviewApi')
const contentApi = await import('@/api/marketingContentApi')
const q = await import('@/components/marketingContent/planner/plannerQuery')
const model = await import('@/components/marketingContent/overview/overviewModel')
const tabs = await import('@/components/marketingContent/marketingTabsConfig')
const { default: MarketingOverviewPage } = await import('@/pages/marketing/MarketingOverviewPage')

type Raw = Record<string, unknown>

const ok = (data: unknown, meta: Raw = {}) => Promise.resolve({ data: { success: true, data, meta } })
const reject = (status: number, data: Raw) => {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig

  return Promise.reject(new AxiosError('fail', 'ERR', config, {}, { status, statusText: '', headers: {}, config, data }))
}

const days = (items: Raw[] = []) =>
  ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'].map((weekday, i) => ({
    date: `2026-12-${String(13 + i).padStart(2, '0')}`,
    weekday,
    is_today: i === 3,
    items: i === 4 ? items : [],
    filter: { piece_ids: i === 4 ? items.map((x) => x.piece_id) : [] },
  }))

const FULL: Raw = {
  generated_at: '2026-12-16T08:00:00Z',
  timezone: 'Asia/Riyadh',
  week: { from: '2026-12-13', to: '2026-12-19' },
  indicators: {
    awaiting_review: { count: 4, versions: 6, publishing_today: 1, filter: { reviewer_queue: 1 } },
    overdue: { count: 2, by_reason: { content_due: 1, design_due: 1, publish_due: 0, proposed_due: 0 }, filter: { overdue: 1 } },
    unassigned: {
      count: 3,
      content_owner: { count: 1, filter: { unassigned: 'content_owner' } },
      designer: { count: 1, filter: { unassigned: 'designer' } },
      platform_owner: { count: 1, filter: { unassigned: 'platform_owner' }, platforms: ['tiktok'] },
      filter: { unassigned: 'any' },
    },
    on_time: { rate: 0.92, published: 25, on_time: 23, window_days: 30 },
    registrations: { available: false, reason: 'links_phase_pending', note: 'x' },
  },
  attention: [
    { kind: 'design_late', label: 'تصميم متأخر', piece_id: 12, campaign_id: 3, title: 'كاروسيل تعليمي', campaign_title: 'الأسطول', at: '2026-12-15T09:00:00Z', detail: 'كان التسليم 15 ديسمبر', filter: { piece_ids: [12] } },
    { kind: 'campaign_on_hold', label: 'ينقصها الموعد والرابط', piece_id: null, campaign_id: 9, title: 'الرعاية الصحية', campaign_title: 'الرعاية الصحية', at: null, detail: '5 مسودات معلّقة', filter: { campaign: 9, on_hold: 1 } },
  ],
  campaigns: [{ id: 3, title: 'الأسطول', on_hold: false, pieces_total: 5, pieces_approved: 3, pieces_by_stage: { review: 1, design: 1 }, versions: { published: 2, active: 9 }, late: 1, filter: { campaign: 3 } }],
  schedule: days([{ kind: 'scheduled', piece_id: 12, version_id: 40, platform: 'instagram', at: '2026-12-17T17:00:00Z', title: 'كاروسيل تعليمي', campaign_title: 'الأسطول', stage: 'approved', late: false }]),
  workload: [{ user: { id: 5, name: 'أفراح' }, roles: ['designer'], platforms: [], open: 3, by_stage: { design: 3 }, late: 1, filter: { assignee_id: 5 } }],
}

function serve(overview: Raw | (() => Promise<unknown>) = FULL, can: Raw = { overview: true, overviewTeam: true, createPiece: true, import: true }) {
  http.get.mockImplementation((url: string, config?: { params?: Raw }) => {
    if (url === '/marketing/content/overview') return typeof overview === 'function' ? overview() : ok(overview, { can })
    if (url === '/marketing/content/campaigns') {
      const page = Number(config?.params?.page ?? 1)

      return ok([{ id: page === 1 ? 3 : 4, title: page === 1 ? 'الأسطول' : 'التغذية العلاجية', status: 'active' }], { current_page: page, last_page: 2, total: 2, per_page: 50 })
    }

    return ok([])
  })
}

function Probe() {
  const loc = useLocation()

  return <output data-testid="loc">{loc.pathname + loc.search}</output>
}

function renderOverview(entry = '/dashboard/marketing/planner/overview') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/dashboard/marketing/planner/overview" element={<MarketingOverviewPage />} />
        <Route path="*" element={<p>المخطط</p>} />
      </Routes>
      <Probe />
    </MemoryRouter>,
  )
}

const loc = () => screen.getByTestId('loc').textContent

beforeEach(() => {
  vi.clearAllMocks()
})

describe('overview model and planner filters', () => {
  it('an indicator filter becomes a clean planner URL (list view), invalid keys dropped, overview narrowing kept', () => {
    expect(model.indicatorHref({ reviewer_queue: 1 })).toBe('/dashboard/marketing/planner?view=list&reviewer_queue=1')
    expect(model.indicatorHref({ unassigned: 'designer', bogus: 1 }, { campaign: 3, platform: 'tiktok' })).toBe('/dashboard/marketing/planner?view=list&campaign=3&platform=tiktok&unassigned=designer')
    expect(model.indicatorHref({ piece_ids: [12, 13, 12] })).toBe('/dashboard/marketing/planner?view=list&piece_ids=12%2C13')
    expect(model.indicatorHref({ campaign: 9, on_hold: true })).toBe('/dashboard/marketing/planner?view=list&campaign=9&on_hold=1')
    expect(model.indicatorHref({ unassigned: 'nobody' })).toBe('/dashboard/marketing/planner?view=list')
    expect(model.indicatorHref(null)).toBeNull()
  })

  it('the planner parses, serializes and sends the overview filters', () => {
    const s = q.parsePlannerParams(new URLSearchParams('reviewer_queue=1&overdue=0&unassigned=any&assignee_id=5&piece_ids[]=4&piece_ids[]=x'))
    expect(s).toMatchObject({ reviewerQueue: 'all', overdue: false, unassigned: 'any', assignee: 5, pieceIds: [4] })
    expect(q.plannerSearch(s)).toBe('?reviewer_queue=1&overdue=0&unassigned=any&assignee_id=5&piece_ids=4')
    expect(q.activeFilterCount(s)).toBe(5)
    expect(contentApi.pieceQuery(q.toPieceFilters(s))).toMatchObject({ reviewer_queue: 1, overdue: 0, unassigned: 'any', assignee_id: 5, piece_ids: '4' })
    expect(contentApi.pieceQuery(q.toPieceFilters(q.DEFAULT_PLANNER_STATE))).not.toHaveProperty('reviewer_queue')
  })

  it('week helpers and labels', () => {
    expect(model.shiftDay('2026-12-13', 7)).toBe('2026-12-20')
    expect(model.shiftDay('2026-12-27', 7)).toBe('2027-01-03')
    expect(model.shiftDay('bad', 7)).toBeNull()
    expect(model.weekRangeLabel('2026-11-29', '2026-12-05')).toContain('نوفمبر')
    expect(model.progressPercent(3, 5)).toBe(60)
    expect(model.progressPercent(1, 0)).toBe(0)
    expect(model.rateLabel(null)).toBe('—')
    expect(model.partsLabel([['أ', 0], ['ب', 2]])).toBe('ب: 2')
    expect(model.attentionTone('review')).toBe('info')
    expect(model.calendarHref('2026-11-29', { campaign: 3 })).toBe('/dashboard/marketing/planner?view=calendar&campaign=3&month=2026-11')
    expect(model.attentionCountLabel(12, null)).toBe('12')
    expect(model.attentionCountLabel(30, null)).toBe('30+')
    expect(model.attentionCountLabel(20, 20)).toBe('20+')
  })

  it('the overview tab is current on its page and the planner tab is not', () => {
    const [overviewTab, plannerTab] = tabs.MARKETING_TABS
    expect(tabs.isMarketingTabActive(overviewTab, '/dashboard/marketing/planner/overview')).toBe(true)
    expect(tabs.isMarketingTabActive(plannerTab, '/dashboard/marketing/planner/overview')).toBe(false)
    expect(tabs.isMarketingTabActive(plannerTab, '/dashboard/marketing/planner/pieces/7')).toBe(true)
  })

  it('normalizes the answer defensively (null blocks stay null, junk rows dropped)', () => {
    const o = overviewApi.normalizeOverview({ data: { indicators: { unassigned: null, registrations: { available: 'yes' } }, attention: [{ kind: 'nope' }], campaigns: [{}], workload: null, schedule: [] } })
    expect(o.indicators.unassigned).toBeNull()
    expect(o.indicators.registrations.available).toBe(false)
    expect(o.attention).toEqual([])
    expect(o.campaigns).toEqual([])
    expect(o.workload).toBeNull()
    expect(o.attentionLimit).toBeNull()
    expect(overviewApi.normalizeWorkload({ user: { id: 2, name: '  ' }, roles: ['writer', 'x'] })).toMatchObject({ user: { id: 2, name: 'عضو' }, roles: ['writer'] })
    expect(overviewApi.normalizeOverview({ data: { attention_limit: 30 } }).attentionLimit).toBe(30)
    expect(contentApi.normalizeModuleCan({ overview: true, overviewTeam: 1 })).toMatchObject({ overview: true, overviewTeam: true })
    expect(overviewApi.overviewParams({ tz: 'Asia/Riyadh', weekOf: '2026-12-13', campaign: 3, platform: 'tiktok' })).toEqual({ tz: 'Asia/Riyadh', week_of: '2026-12-13', campaign: 3, platform: 'tiktok' })
  })
})

describe('overview page', () => {
  it('shows real numbers; each indicator opens the planner filtered to exactly those pieces', async () => {
    serve()
    renderOverview()
    const review = await screen.findByRole('link', { name: /بانتظار المراجعة: 4/ })
    expect(http.get).toHaveBeenCalledWith('/marketing/content/overview', expect.objectContaining({ params: expect.objectContaining({ tz: expect.any(String) }) }))
    fireEvent.click(review)
    expect(loc()).toBe('/dashboard/marketing/planner?view=list&reviewer_queue=1')
  })

  it.each([
    [/متأخرة: 2/, '/dashboard/marketing/planner?view=list&overdue=1'],
    [/^محتوى غير مُسند: 3\./, '/dashboard/marketing/planner?view=list&unassigned=any'],
    [/^بلا مصمم: 1$/, '/dashboard/marketing/planner?view=list&unassigned=designer'],
    [/أفراح: القطع المفتوحة 3/, '/dashboard/marketing/planner?view=list&assignee_id=5'],
    [/الخميس .*فتح قطع اليوم/, '/dashboard/marketing/planner?view=list&piece_ids=12'],
    [/ينقصها الموعد والرابط/, '/dashboard/marketing/planner?view=list&campaign=9&on_hold=1'],
    [/تصميم متأخر/, '/dashboard/marketing/planner/pieces/12'],
  ])('%s → its filter', async (name, href) => {
    serve()
    renderOverview()
    fireEvent.click(await screen.findByRole('link', { name }))
    expect(loc()).toBe(href)
  })

  it('the «نظرة عامة» page has no WCAG A/AA violations', async () => {
    serve()
    const { container } = renderOverview()
    await screen.findByRole('link', { name: /بانتظار المراجعة: 4/ })
    expect(await axeCheck(container)).toHaveNoViolations()
  })

  it('a campaign narrowing travels with the indicator, and the campaign row opens its pieces', async () => {
    serve()
    renderOverview('/dashboard/marketing/planner/overview?campaign=3')
    await screen.findByRole('link', { name: /بانتظار المراجعة: 4/ })
    expect(http.get).toHaveBeenCalledWith('/marketing/content/overview', expect.objectContaining({ params: expect.objectContaining({ campaign: 3 }) }))
    fireEvent.click(screen.getByRole('link', { name: /بانتظار المراجعة: 4/ }))
    expect(loc()).toBe('/dashboard/marketing/planner?view=list&campaign=3&reviewer_queue=1')
  })

  it('registrations: a quiet sentence while available:false, never numbers', async () => {
    serve()
    renderOverview()
    const note = await screen.findByRole('note', { name: 'التسجيلات من روابط المنصات' })
    expect(note).toHaveTextContent('تُربط بعد اكتمال مرحلة الروابط والتقارير')
    expect(note.textContent).not.toMatch(/\d/)
  })

  it('empty week and lists say so; blocks the viewer may not see are left out', async () => {
    const empty = {
      ...FULL,
      indicators: { ...(FULL.indicators as Raw), unassigned: null, awaiting_review: { count: 0, versions: 0, publishing_today: 0, filter: { reviewer_queue: 1 } } },
      attention: [],
      campaigns: [],
      schedule: days(),
      workload: null,
    }
    serve(empty, { overview: true })
    renderOverview()
    expect(await screen.findByText('لا شيء يحتاج تدخلك الآن.')).toBeInTheDocument()
    expect(screen.getByText('لا حملات نشطة فيها قطع بعد.')).toBeInTheDocument()
    expect(screen.getByText('لا نشر مجدول أو مقترح في هذا الأسبوع.')).toBeInTheDocument()
    expect(screen.queryByText('توزيع الشغل')).toBeNull()
    expect(screen.queryByRole('link', { name: /غير مُسندة/ })).toBeNull()
    expect(screen.queryByRole('link', { name: 'إضافة محتوى' })).toBeNull()
    expect(screen.getByText('لا شيء بانتظار المراجعة')).toBeInTheDocument()
  })

  it('loading, then the server message on a refusal with a retry', async () => {
    let fail = true
    serve(() => (fail ? reject(403, { success: false, code: 'MODULE_FORBIDDEN', message: 'لا تملك صلاحية النظرة العامة.' }) : ok(FULL, { can: {} })))
    renderOverview()
    expect(screen.getByRole('status', { name: 'جارٍ تحميل النظرة العامة' })).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent('لا تملك صلاحية النظرة العامة.')
    fail = false
    fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }))
    expect(await screen.findByRole('link', { name: /بانتظار المراجعة: 4/ })).toBeInTheDocument()
  })

  it('week navigation keeps the week in the URL', async () => {
    serve()
    renderOverview()
    await screen.findByRole('link', { name: /بانتظار المراجعة: 4/ })
    fireEvent.click(screen.getByRole('button', { name: 'الأسبوع التالي' }))
    await waitFor(() => expect(loc()).toBe('/dashboard/marketing/planner/overview?week=2026-12-20'))
    await waitFor(() => expect(http.get).toHaveBeenCalledWith('/marketing/content/overview', expect.objectContaining({ params: expect.objectContaining({ week_of: '2026-12-20' }) })))
    const form = screen.getByRole('search', { name: 'نطاق النظرة العامة' })
    expect(within(form).getByRole('button', { name: 'الأسبوع السابق' })).toBeInTheDocument()
  })
})

describe('overview review fixes', () => {
  it('the campaign picker reads every page at 50 per page', async () => {
    serve()
    renderOverview()
    await screen.findByRole('link', { name: /بانتظار المراجعة: 4/ })
    await waitFor(() => expect(screen.getByRole('option', { name: 'التغذية العلاجية' })).toBeInTheDocument())
    const campaignCalls = http.get.mock.calls.filter(([url]) => url === '/marketing/content/campaigns')
    expect(campaignCalls.map(([, c]) => (c as { params: Raw }).params)).toEqual([
      { status: 'active', per_page: 50 },
      { status: 'active', per_page: 50, page: 2 },
    ])
  })

  it('a late count opens only the late pieces of that campaign / person; the row still opens all of them', async () => {
    serve()
    renderOverview()
    fireEvent.click(await screen.findByRole('link', { name: 'المتأخرة في الأسطول: 1. فتح القطع المتأخرة' }))
    expect(loc()).toBe('/dashboard/marketing/planner?view=list&campaign=3&overdue=1')
  })

  it.each([
    [/^الأسطول$/, '/dashboard/marketing/planner?view=list&campaign=3'],
    ['المتأخرة عند أفراح: 1. فتح القطع المتأخرة', '/dashboard/marketing/planner?view=list&overdue=1&assignee_id=5'],
    [/أفراح: القطع المفتوحة 3/, '/dashboard/marketing/planner?view=list&assignee_id=5'],
    [/فتح التقويم/, '/dashboard/marketing/planner?view=calendar&month=2026-12'],
  ])('%s', async (name, href) => {
    serve()
    renderOverview()
    fireEvent.click(await screen.findByRole('link', { name }))
    expect(loc()).toBe(href)
  })

  it('no link inside a link', async () => {
    serve()
    const { container } = renderOverview()
    await screen.findByRole('link', { name: /بانتظار المراجعة: 4/ })
    expect(container.querySelectorAll('a a')).toHaveLength(0)
  })

  it('a tile reads its detail line too', async () => {
    serve()
    renderOverview()
    expect(await screen.findByRole('link', { name: 'متأخرة: 2 — المحتوى: 1 · التصميم: 1. فتح القطع في المخطط' })).toBeInTheDocument()
  })

  it('team blocks need overviewTeam', async () => {
    serve(FULL, { overview: true, overviewTeam: false })
    renderOverview()
    await screen.findByRole('link', { name: /بانتظار المراجعة: 4/ })
    expect(screen.queryByText('توزيع الشغل')).toBeNull()
    expect(screen.queryByRole('link', { name: /غير مُسندة/ })).toBeNull()
  })

  it('«يحتاج تدخلك» says 30+ when the list reached the cap', async () => {
    const item = (FULL.attention as Raw[])[0]
    serve({ ...FULL, attention: Array.from({ length: 30 }, (_, i) => ({ ...item, piece_id: 100 + i })) })
    renderOverview()
    const heading = await screen.findByRole('heading', { name: /يحتاج تدخلك/ })
    expect(heading).toHaveTextContent('30+')
  })
})

describe('contract v3', () => {
  it('«بانتظار مراجعتك» is its own number with its own link (reviewer_queue=mine); the planner keeps and shows it', async () => {
    const indicators = FULL.indicators as Raw
    serve({ ...FULL, indicators: { ...indicators, awaiting_review: { ...(indicators.awaiting_review as Raw), mine: { count: 2, filter: { reviewer_queue: 'mine' } } } } })
    renderOverview()
    fireEvent.click(await screen.findByRole('link', { name: 'بانتظار مراجعتك: 2. فتح القطع في المخطط' }))
    expect(loc()).toBe('/dashboard/marketing/planner?view=list&reviewer_queue=mine')
    const s = q.parsePlannerParams(new URLSearchParams('reviewer_queue=mine'))
    expect(s.reviewerQueue).toBe('mine')
    expect(q.plannerSearch(s)).toBe('?reviewer_queue=mine')
    expect(contentApi.pieceQuery(q.toPieceFilters(s)).reviewer_queue).toBe('mine')
    expect(q.parsePlannerParams(new URLSearchParams('reviewer_queue=yes')).reviewerQueue).toBeNull()
  })

  it('no «بانتظار مراجعتك» without a review right (mine: null)', async () => {
    serve()
    renderOverview()
    await screen.findByRole('link', { name: /بانتظار المراجعة: 4/ })
    expect(screen.queryByText('بانتظار مراجعتك')).toBeNull()
    expect(overviewApi.normalizeIndicators({ awaiting_review: { mine: null } }).awaitingReview.mine).toBeNull()
  })

  it('a late piece listed once per reason: each line shows its reason, keys stay unique', async () => {
    const base = { piece_id: 12, campaign_id: 3, title: 'كاروسيل تعليمي', campaign_title: 'الأسطول', detail: null, filter: { piece_ids: [12] } }
    serve({
      ...FULL,
      attention: [
        { ...base, kind: 'content_late', label: '', at: '2026-12-14T09:00:00Z' },
        { ...base, kind: 'design_late', label: '', at: '2026-12-15T09:00:00Z' },
        { ...base, kind: 'design_late', label: 'تصميم متأخر', at: '2026-12-15T09:00:00Z' },
      ],
    })
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    renderOverview()
    expect(await screen.findByText('النص متأخر')).toBeInTheDocument()
    expect(screen.getByText('التصميم متأخر')).toBeInTheDocument()
    expect(screen.getByText('تصميم متأخر')).toBeInTheDocument()
    expect(spy.mock.calls.some((c) => String(c[0]).includes('same key'))).toBe(false)
    spy.mockRestore()
  })
})

describe('indicator row fits its tiles', () => {
  it('5 tiles with the team block (registrations full width on mobile), 4 without it', async () => {
    serve()
    const { unmount } = renderOverview()
    const row = await screen.findByRole('region', { name: 'المؤشرات' })
    expect(row.className).toContain('lg:grid-cols-5')
    expect(within(row).getByRole('note').className).toContain('col-span-2')
    unmount()
    serve(FULL, { overview: true, overviewTeam: false })
    renderOverview()
    const memberRow = await screen.findByRole('region', { name: 'المؤشرات' })
    expect(memberRow.className).toContain('lg:grid-cols-4')
    expect(memberRow.className).not.toContain('lg:grid-cols-5')
    expect(within(memberRow).getByRole('note').className).not.toContain('col-span-2')
  })
})

describe('design round: header, capped lists, schedule rows', () => {
  const attention = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ kind: 'design_late', label: `بند ${i + 1}`, piece_id: 100 + i, campaign_id: 3, title: `قطعة ${i + 1}`, campaign_title: 'الأسطول', at: null, detail: null, filter: { piece_ids: [100 + i] } }))
  const campaignRows = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: 50 + i, title: `حملة ${i + 1}`, on_hold: false, pieces_total: 5, pieces_approved: 1, pieces_by_stage: {}, versions: { published: 0, active: 5 }, late: 0, filter: { campaign: 50 + i } }))

  it('one title with today\'s date line; no eyebrow repeating the section; the top bar carries the section name', async () => {
    serve()
    renderOverview()
    await screen.findByRole('link', { name: /بانتظار المراجعة: 4/ })
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('نظرة عامة')
    // The line under the title is today's date only: the panels carry their own titles, nothing repeats them.
    expect(screen.getByText(model.todayLongLabel('Asia/Riyadh'))).toBeInTheDocument()
    expect(screen.queryByText(/ما يحتاج تدخلك، وما سيُنشر/)).toBeNull()
    expect(screen.queryByText('الإعلام والتسويق')).toBeNull()
    expect(model.todayLongLabel('Asia/Riyadh', new Date('2026-12-02T09:00:00Z'))).toBe('الأربعاء 2 ديسمبر 2026')
  })

  it('«يحتاج تدخلك» shows 5 first; «عرض المزيد» reveals 5 more in place until none is left', async () => {
    serve({ ...FULL, attention: attention(12) })
    renderOverview()
    const list = await screen.findByTestId('overview-attention')
    expect(within(list).getAllByRole('listitem')).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: 'عرض المزيد من ما يحتاج تدخلك: 7 متبقية' }))
    expect(within(list).getAllByRole('listitem')).toHaveLength(10)
    // Not the last click: focus stays on the button (it is still there).
    expect(screen.getByRole('button', { name: 'عرض المزيد من ما يحتاج تدخلك: 2 متبقية' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'عرض المزيد من ما يحتاج تدخلك: 2 متبقية' }))
    expect(within(list).getAllByRole('listitem')).toHaveLength(12)
    expect(screen.queryByRole('button', { name: /عرض المزيد من ما يحتاج تدخلك/ })).toBeNull()
    // The button is gone: focus moves to the first newly shown row (the 11th) instead of being lost.
    expect(within(within(list).getAllByRole('listitem')[10]).getByRole('link')).toHaveFocus()
    expect(loc()).toBe('/dashboard/marketing/planner/overview')
  })

  it('«عرض الكل» per attention kind from attention_summary: real totals, the server filter (narrowing kept), held campaigns worded by campaigns', async () => {
    serve({
      ...FULL,
      attention: attention(5),
      attention_summary: {
        total: 23,
        shown: 5,
        kinds: [
          { kind: 'review', label: 'بانتظار المراجعة', count: 9, filter: { reviewer_queue: 1, platform: 'tiktok' } },
          { kind: 'design_late', label: 'تصميم متأخر', count: 6, filter: { late_reason: 'design_due', platform: 'tiktok' } },
          { kind: 'no_content_owner', label: 'بلا مسؤول', count: 0, filter: { unassigned: 'any' } },
          { kind: 'campaign_on_hold', label: 'حملات معلّقة', count: 8, campaigns: 2, filter: { on_hold: 1, platform: 'tiktok' } },
        ],
      },
    })
    renderOverview('/dashboard/marketing/planner/overview?platform=tiktok')
    const nav = await screen.findByRole('navigation', { name: 'عرض الكل حسب النوع' })
    const links = within(nav).getAllByRole('link')
    expect(links).toHaveLength(3)
    expect(within(nav).getByRole('link', { name: 'عرض الكل: تصميم متأخر (6) في المخطط' })).toHaveAttribute('href', '/dashboard/marketing/planner?view=list&platform=tiktok&late_reason=design_due')
    expect(within(nav).getByRole('link', { name: 'عرض الكل: بانتظار المراجعة (9) في المخطط' }).getAttribute('href')).toContain('reviewer_queue=1')
    const held = within(nav).getByRole('link', { name: 'عرض الكل: حملات معلّقة: حملتان (8 قطع) في المخطط' })
    expect(held.getAttribute('href')).toContain('on_hold=1')
    // The panel count is the real total, not the capped list.
    expect(screen.getByRole('region', { name: /يحتاج تدخلك/ })).toHaveTextContent('23')

    const s = overviewApi.normalizeAttentionSummary({ total: 2, shown: 2, kinds: [{ kind: 'bogus', count: 3 }, { kind: 'publish_late', count: 2, filter: { late_reason: 'publish_due' } }] })
    expect(s?.kinds).toEqual([{ kind: 'publish_late', label: '', count: 2, campaigns: null, filter: { late_reason: 'publish_due' } }])
    expect(overviewApi.normalizeAttentionSummary(null)).toBeNull()
  })

  it('one kind only: a single «عرض الكل» link in the panel header', async () => {
    serve({ ...FULL, attention: attention(5), attention_summary: { total: 7, shown: 5, kinds: [{ kind: 'design_late', label: 'تصميم متأخر', count: 7, filter: { late_reason: 'design_due' } }] } })
    renderOverview()
    const all = await screen.findByRole('link', { name: 'عرض الكل' })
    expect(all).toHaveAttribute('href', '/dashboard/marketing/planner?view=list&late_reason=design_due')
    expect(screen.queryByRole('navigation', { name: 'عرض الكل حسب النوع' })).toBeNull()
  })

  it('no «عرض المزيد» when 5 or fewer', async () => {
    serve({ ...FULL, attention: attention(5), campaigns: campaignRows(5) })
    renderOverview()
    await screen.findByTestId('overview-attention')
    expect(screen.queryByRole('button', { name: /عرض المزيد/ })).toBeNull()
  })

  it('«تقدّم الحملات» shows 5 first, «عرض المزيد» reveals the rest; «كل الحملات» opens the planner inside the narrowing', async () => {
    serve({ ...FULL, campaigns: campaignRows(7) })
    renderOverview('/dashboard/marketing/planner/overview?platform=tiktok')
    const list = await screen.findByTestId('overview-campaigns')
    expect(within(list).getAllByRole('listitem')).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: 'عرض المزيد من تقدّم الحملات: 2 متبقية' }))
    expect(within(list).getAllByRole('listitem')).toHaveLength(7)
    // the focus moves in an effect after the rows render: wait for it instead of reading it in the same tick (with room for a loaded
    // CI run: the coverage pass can take longer than the 1 s default)
    await waitFor(() => expect(within(list).getAllByRole('listitem')[5].contains(document.activeElement)).toBe(true), { timeout: 5000 })
    expect(screen.getByRole('link', { name: 'كل الحملات (7)' })).toHaveAttribute('href', '/dashboard/marketing/planner?platform=tiktok')
    expect(model.allCampaignsHref()).toBe('/dashboard/marketing/planner')
  })

  it('the week: only days with something, one row per piece with all its platforms, earliest time first', async () => {
    const item = (over: Raw) => ({ kind: 'scheduled', piece_id: 12, version_id: 40, platform: 'instagram', at: '2026-12-17T17:00:00Z', title: 'كاروسيل تعليمي', campaign_title: 'الأسطول', stage: 'approved', late: false, ...over })
    serve({
      ...FULL,
      schedule: days([
        item({}),
        item({ version_id: 41, platform: 'facebook', at: '2026-12-17T16:00:00Z' }),
        item({ piece_id: 13, version_id: 42, platform: 'whatsapp', at: '2026-12-17T08:00:00Z', title: 'تذكير', late: true }),
      ]),
    })
    renderOverview()
    const week = await screen.findByTestId('overview-week')
    const dayRows = week.querySelectorAll(':scope > li')
    expect(dayRows).toHaveLength(1)
    expect(dayRows[0]).toHaveTextContent('الخميس')
    const pieces = within(dayRows[0] as HTMLElement).getAllByRole('link', { name: /كاروسيل تعليمي|تذكير/ })
    expect(pieces).toHaveLength(2)
    expect(pieces[0]).toHaveTextContent('تذكير')
    expect(pieces[0]).toHaveTextContent('متأخر')
    expect(within(pieces[1]).getByRole('img', { name: 'إنستغرام' })).toBeInTheDocument()
    expect(within(pieces[1]).getByRole('img', { name: 'فيسبوك' })).toBeInTheDocument()
    expect(pieces[1]).toHaveTextContent('معتمدة')
    expect(screen.queryByText('لا نشر')).toBeNull()
  })

  it('the week: the first 5 lines show; «عرض المزيد» reveals the rest of the same answer, «عرض أقل» folds back to 5', async () => {
    // 7 pieces over two days, one line each (hours apart so their order is fixed)
    const line = (n: number) => ({ kind: 'scheduled', piece_id: 100 + n, version_id: 200 + n, platform: 'instagram', at: `2026-12-${n < 4 ? 17 : 18}T0${n}:00:00Z`, title: `قطعة ${n}`, campaign_title: 'الأسطول', stage: 'approved', late: false })
    serve({ ...FULL, schedule: days([1, 2, 3, 4, 5, 6, 7].map(line)) })
    renderOverview()
    const week = await screen.findByTestId('overview-week')
    const lines = () => within(week).getAllByRole('link', { name: /قطعة \d/ })
    expect(lines()).toHaveLength(5)
    expect(screen.queryByRole('button', { name: /^عرض أقل من جدول النشر/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'عرض المزيد من جدول النشر: 2 متبقية' }))
    expect(lines()).toHaveLength(7)
    // nothing was fetched again: the same answer, the same week
    expect(http.get.mock.calls.filter(([u]) => u === '/marketing/content/overview')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /^عرض المزيد من جدول النشر/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'عرض أقل من جدول النشر' }))
    expect(lines()).toHaveLength(5)
    await waitFor(() => expect(screen.getByRole('button', { name: 'عرض المزيد من جدول النشر: 2 متبقية' })).toHaveFocus())
  })

  it('«توزيع الشغل» shows 6 first; «عرض المزيد» shows everyone, «عرض أقل» folds back', async () => {
    const people = Array.from({ length: 9 }, (_, i) => ({ user: { id: 70 + i, name: `عضو ${i + 1}` }, roles: ['designer'], platforms: [], open: 2, by_stage: {}, late: 0, filter: { assignee_id: 70 + i } }))
    serve({ ...FULL, workload: people })
    renderOverview()
    const list = await screen.findByTestId('overview-workload')
    expect(within(list).getAllByRole('listitem')).toHaveLength(6)
    fireEvent.click(screen.getByRole('button', { name: 'عرض المزيد من توزيع الشغل: 3 متبقية' }))
    expect(within(list).getAllByRole('listitem')).toHaveLength(9)
    await waitFor(() => expect(within(list).getAllByRole('listitem')[6].contains(document.activeElement)).toBe(true))
    fireEvent.click(screen.getByRole('button', { name: 'عرض أقل من توزيع الشغل' }))
    expect(within(list).getAllByRole('listitem')).toHaveLength(6)
  })

  it('the narrowing note sits right under the scope, before the indicators', async () => {
    serve()
    renderOverview('/dashboard/marketing/planner/overview?platform=tiktok')
    const note = await screen.findByTestId('overview-scope-note')
    expect(note).toHaveTextContent('الأرقام مقصورة على نسخ تيك توك.')
    const row = screen.getByRole('region', { name: 'المؤشرات' })
    expect(note.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('the week: exactly 5 lines show whole, with no «عرض المزيد» and no «عرض أقل»', async () => {
    const line = (n: number) => ({ kind: 'scheduled', piece_id: 100 + n, version_id: 200 + n, platform: 'tiktok', at: `2026-12-17T0${n}:00:00Z`, title: `قطعة ${n}`, campaign_title: 'الأسطول', stage: 'approved', late: false })
    serve({ ...FULL, schedule: days([1, 2, 3, 4, 5].map(line)) })
    renderOverview()
    const week = await screen.findByTestId('overview-week')
    expect(within(week).getAllByRole('link', { name: /قطعة \d/ })).toHaveLength(5)
    expect(screen.queryByRole('button', { name: /جدول النشر/ })).toBeNull()
  })

  it('scheduleRows folds a piece\'s versions and keeps «منشور» only when all are published', () => {
    const base = { pieceId: 1, versionId: 1, platform: 'tiktok' as const, at: '2026-12-17T10:00:00Z', title: 'أ', campaignTitle: null, stage: null, late: false }
    const rows = model.scheduleRows([
      { ...base, kind: 'published' },
      { ...base, versionId: 2, platform: 'instagram', kind: 'scheduled', at: '2026-12-17T09:00:00Z' },
      { ...base, pieceId: 2, versionId: 3, kind: 'proposed', at: null },
    ])
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ pieceId: 1, kind: 'scheduled', at: '2026-12-17T09:00:00Z', platforms: ['instagram', 'tiktok'] })
    expect(rows[1]).toMatchObject({ pieceId: 2, at: null })
  })

  it('scheduleRows compares instants, not strings (different offsets)', () => {
    const base = { versionId: 1, platform: 'tiktok' as const, title: 'أ', campaignTitle: null, stage: null, late: false, kind: 'scheduled' as const }
    // 09:00+03:00 = 06:00Z comes before 07:00Z, although its string sorts after.
    const rows = model.scheduleRows([
      { ...base, pieceId: 1, at: '2026-12-17T07:00:00Z' },
      { ...base, pieceId: 2, at: '2026-12-17T09:00:00+03:00' },
      { ...base, pieceId: 1, versionId: 2, at: '2026-12-17T09:30:00+03:00' },
    ])
    expect(rows.map((r) => r.pieceId)).toEqual([2, 1])
    expect(rows[1].at).toBe('2026-12-17T09:30:00+03:00')
  })
})
