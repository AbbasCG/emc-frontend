import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router'

/**
 * «لوحة إدارة البرامج» (round PMD-1): URL filters + viewer zone on every request, quick-card actions, attention links, the last finished
 * report, per-section error isolation and the mobile section order. The API is mocked (contract §2–3 shapes).
 */

const get = vi.hoisted(() => vi.fn())
vi.mock('@/api/axios', () => ({ default: { get, post: vi.fn(), put: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))

const browserZone = vi.hoisted(() => ({ value: null as string | null }))
vi.mock('@/utils/userTimezone', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/userTimezone')>()
  return { ...actual, detectBrowserTimezone: () => browserZone.value }
})

const copyText = vi.hoisted(() => vi.fn(async () => true))
vi.mock('@/components/operations/formAdmin/shareUrl', () => ({ copyText }))

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/toast', () => ({ default: toast, toast }))

// the details page's evaluations section is reused as-is; here only the program it is given matters
vi.mock('@/components/programs/details/EvaluationsSection', () => ({
  default: ({ courseId, kind, timezone, collapseHistory }: { courseId: number; kind?: string | null; timezone?: string | null; collapseHistory?: boolean }) => (
    <div data-testid="evaluations-section">{`${courseId}:${kind ?? ''}:${timezone ?? ''}:${collapseHistory ? 'history-collapsed' : 'history-open'}`}</div>
  ),
}))

import ProgramsManagerDashboardView from '@/components/programs-manager/ProgramsManagerDashboardView'
import ProgramsAttendanceOverview from '@/components/programs-manager/ProgramsAttendanceOverview'
import { attentionHref, normalizeAttentionItem, normalizeDashboardSummary, normalizeNowNextItem } from '@/api/programsDashboardApi'
import { describeWhen, resolveDashboardZone, zoneSentence } from '@/components/programs-manager/dashboard/dashboardZone'

// ── fixtures ────────────────────────────────────────────────────────────────

function nowNextItem(over: Record<string, unknown> = {}) {
  return {
    course_id: 11, slug: 'w-11', title: 'ورشة القيادة', kind: 'workshop', instructor: { id: 3, name: 'م. سارة' },
    occurrence: {
      id: 101, code: 'A1', sequence: 1, title: null, starts_at: '2026-12-10T22:30:00Z', ends_at: '2026-12-10T23:30:00Z',
      join_opens_at: '2026-12-10T22:15:00Z', join_closes_at: '2026-12-10T23:30:00Z', status: 'scheduled',
    },
    registered: 14,
    readiness: {
      ready: false,
      checks: [
        { key: 'join_link', ok: false, label_ar: 'رابط الانضمام' },
        { key: 'instructor', ok: true, label_ar: 'المدرب قبل الدعوة' },
      ],
    },
    share_url: 'https://emc.example/workshops/w-11',
    details_path: '/dashboard/admin/programs/11',
    ...over,
  }
}

function summaryBody(over: Record<string, unknown> = {}) {
  return {
    data: {
      filters: { from: null, to: null, tz: 'Asia/Riyadh', program_type: null, instructor_id: null },
      range: { start_utc: null, end_utc: null },
      now: '2026-12-10T22:40:00Z',
      kpis: {
        upcoming_programs: { count: 3, definition_ar: 'برامج لها لقاء لم يبدأ بعد' },
        confirmed_registrations: { count: 40, definition_ar: 'التسجيلات المؤكَّدة' },
        attendance: { present: 12, registered: 40, rate: 30.0, definition_ar: 'نسبة الحضور = الحاضرون ÷ المسجّلون المؤكَّدون' },
        evaluation_response: { answered: 0, sent: 0, rate: null, definition_ar: 'الردود ÷ الدعوات المرسلة' },
      },
      now_next: { live: nowNextItem(), next: nowNextItem({ course_id: 12, title: 'دورة التخطيط', kind: 'course', share_url: 'javascript:alert(1)', details_path: '/dashboard/admin/programs/12', readiness: { ready: true, checks: [{ key: 'published', ok: true, label_ar: 'منشور' }] } }) },
      attention: {
        items: [
          {
            type: 'sheet_pending', severity: 'high', course_id: 5, title: 'دورة الإدارة', kind: 'course', occurrence_id: 55,
            occurrence_starts_at: '2026-12-01T17:00:00Z', due_at: '2026-12-01T19:00:00Z', count: null, label_ar: 'كشف حضور بانتظار الحفظ',
            target: { path: '/dashboard/admin/programs/5', tab: 'attendance', occurrence_id: 55 },
          },
          {
            type: 'missing_join_link', severity: 'medium', course_id: 6, title: 'ورشة التواصل', kind: 'workshop', occurrence_id: 66,
            occurrence_starts_at: '2026-12-12T17:00:00Z', due_at: '2026-12-12T17:00:00Z', count: null, label_ar: 'لقاء قريب بلا رابط انضمام',
            target: { path: '/dashboard/admin/programs/6', tab: null, occurrence_id: 66 },
          },
        ],
        total: 5,
      },
      last_finished: {
        course_id: 21, slug: 'c-21', title: 'دورة الكتابة', kind: 'course', instructor: { id: 3, name: 'م. سارة' },
        first_starts_at: '2026-11-01T17:00:00Z', last_ends_at: '2026-11-20T19:00:00Z', registered: 20,
        workshop: null,
        course: {
          meetings: [
            { occurrence_id: 201, sequence: 1, title: null, starts_at: '2026-11-01T17:00:00Z', ends_at: '2026-11-01T19:00:00Z', confirmed: true, present: 15, absent: 5 },
            { occurrence_id: 202, sequence: 2, title: null, starts_at: '2026-11-10T17:00:00Z', ends_at: '2026-11-10T19:00:00Z', confirmed: false, present: 9, absent: 1 },
          ],
          unique_attendees: 15, sheets_pending: 1, partial: true,
        },
        evaluation: { sent: 15, answered: 6, rate: 40.0, state: 'open', state_label_ar: 'مفتوح', ends_at: '2026-11-27T19:00:00Z' },
        details_path: '/dashboard/admin/programs/21',
      },
      ...over,
    },
  }
}

function overviewBody(firstStartsAt = '2026-12-02T17:00:00Z', lastEndsAt = '2026-12-02T19:00:00Z') {
  return {
    data: {
      filters: { from: null, to: null, program_type: null, instructor_id: null, focus: null },
      instructors: [{ id: 3, name: 'م. سارة' }, { id: 7, name: 'م. أحمد' }],
      totals: { programs: 1, registered: 10, present: 8, attendance_rate: 80, workshops_not_joined: 0, absences: 0, sheets_pending: 0, evaluations_sent: 0, evaluations_answered: 0, response_rate: null },
      programs: [
        {
          course_id: 31, title: 'ورشة البرامج', kind: 'workshop', instructor: { id: 3, name: 'م. سارة' }, first_starts_at: firstStartsAt,
          last_ends_at: lastEndsAt, ended: true, registered: 10, present: 8, attendance_rate: 80, not_joined: 2, meetings: [], sheets_pending: 0,
          evaluations: { sent: 0, answered: 0, response_rate: null }, details_path: '/dashboard/admin/programs/31',
        },
      ],
      pagination: { page: 1, per_page: 20, total: 1, last_page: 1 },
    },
  }
}

/** A running course: both past meetings approved, the third one still to come (server: not partial). */
function runningCourseBody() {
  return {
    data: {
      program: { course_id: 40, slug: 'c-40', title: 'دورة جارية', kind: 'course' },
      course: {
        registered: 12,
        meetings: [
          { occurrence_id: 401, sequence: 1, title: null, starts_at: '2026-12-01T17:00:00Z', confirmed: true, present: 10, absent: 2, unmarked: 0 },
          { occurrence_id: 402, sequence: 2, title: null, starts_at: '2026-12-05T17:00:00Z', confirmed: true, present: 9, absent: 3, unmarked: 0 },
          { occurrence_id: 403, sequence: 3, title: null, starts_at: '2026-12-20T17:00:00Z', confirmed: false, present: null, absent: null, unmarked: null },
        ],
        retention: [{ occurrence_id: 402, sequence: 2, base: 10, retained: 9, rate: 90.0 }],
        unique_attendees: 11, attended_all_confirmed: 8, confirmed_meetings: 2, total_meetings: 3, partial: false,
      },
      workshop: null,
      definitions: {},
    },
  }
}

function performanceBody(id: number) {
  if (id === 40) return runningCourseBody()
  return {
    data: {
      program: { course_id: id, slug: `p-${id}`, title: id === 21 ? 'دورة الكتابة' : 'ورشة البرامج', kind: id === 21 ? 'course' : 'workshop' },
      course: id === 21
        ? {
            registered: 20,
            meetings: [
              { occurrence_id: 201, sequence: 1, title: null, starts_at: '2026-11-01T17:00:00Z', confirmed: true, present: 15, absent: 5, unmarked: 0 },
              { occurrence_id: 202, sequence: 2, title: null, starts_at: '2026-11-10T17:00:00Z', confirmed: false, present: null, absent: null, unmarked: null },
            ],
            retention: [], unique_attendees: 15, attended_all_confirmed: 15, confirmed_meetings: 1, total_meetings: 2, partial: true,
          }
        : null,
      workshop: id === 21
        ? null
        : {
            registered: 10, present_auto: 8, not_joined: 2,
            suggestions: { seen: 40, engaged: 12, registered_via_suggestion: 6, pending_via_suggestion: 2, joined_after: 5 },
            sources: { dashboard_suggestion: 6, whatsapp: 2, share_link: 1, other: 0, unknown: 1 },
          },
      definitions: { seen: 'شاهد = رأى الاقتراح مرة على الأقل' },
    },
  }
}

const impactBody = { data: { items: [], totals: {}, pagination: { current_page: 1, per_page: 10, total: 0, last_page: 1 } } }

type Params = Record<string, unknown>
let summaryHandler: (params: Params) => Promise<unknown>
let overviewHandler: () => Promise<unknown>

function route(url: string, config?: { params?: Params }): Promise<unknown> {
  const params = config?.params ?? {}
  if (url === '/admin/programs-dashboard/summary') return summaryHandler(params)
  if (url === '/admin/programs-attendance/overview') return overviewHandler()
  if (url === '/admin/programs-suggestions/overview') return Promise.resolve({ data: impactBody })
  const m = /^\/admin\/programs-dashboard\/programs\/(\d+)\/performance$/.exec(url)
  if (m) return Promise.resolve({ data: performanceBody(Number(m[1])) })
  return Promise.reject(new Error(`unexpected ${url}`))
}

function callsTo(url: string): Params[] {
  return get.mock.calls.filter((c) => c[0] === url).map((c) => ((c[1] as { params?: Params } | undefined)?.params ?? {}))
}

function LocationProbe() {
  const loc = useLocation()
  return <output data-testid="location">{loc.search}</output>
}

function DetailsStub() {
  const loc = useLocation()
  const navigate = useNavigate()
  const backTo = (loc.state as { backTo?: string } | null)?.backTo ?? ''
  return (
    <div>
      <p data-testid="details-path">{`${loc.pathname}${loc.search}`}</p>
      <p data-testid="details-back">{backTo}</p>
      <button type="button" onClick={() => navigate(-1)}>رجوع</button>
    </div>
  )
}

function renderDashboard(initial = '/dashboard/programs-manager', userTimezone: string | null = 'Asia/Riyadh') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <Routes>
        <Route path="/dashboard/programs-manager" element={<><ProgramsManagerDashboardView userTimezone={userTimezone} canCreateProgram /><LocationProbe /></>} />
        <Route path="/dashboard/admin/programs/:id" element={<DetailsStub />} />
      </Routes>
    </MemoryRouter>,
  )
}

function setMatchMedia(matches: boolean | null) {
  if (matches === null) {
    Reflect.deleteProperty(window, 'matchMedia')
    return
  }
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({ matches, media: query, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }),
  })
}

beforeEach(() => {
  get.mockReset()
  get.mockImplementation(route)
  summaryHandler = () => Promise.resolve({ data: summaryBody() })
  overviewHandler = () => Promise.resolve({ data: overviewBody() })
  // a fixed «now» (only Date is faked; timers stay real for waitFor): 10 Dec 2026 22:40 UTC
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-10T22:40:00Z'))
  browserZone.value = null
  copyText.mockClear()
  toast.success.mockClear()
  toast.error.mockClear()
  setMatchMedia(null)
})

afterEach(() => {
  setMatchMedia(null)
  vi.useRealTimers()
})

// ── zone ────────────────────────────────────────────────────────────────────

describe('viewer zone', () => {
  it('resolves user zone → browser zone → Amsterdam (flagged as a fallback)', () => {
    browserZone.value = 'Europe/London'
    expect(resolveDashboardZone('Asia/Riyadh')).toMatchObject({ timezone: 'Asia/Riyadh', isFallback: false })
    expect(resolveDashboardZone('asia/riyadh')).toMatchObject({ timezone: 'Europe/London', isFallback: false })
    expect(resolveDashboardZone(null)).toMatchObject({ timezone: 'Europe/London', isFallback: false })
    browserZone.value = null
    const fallback = resolveDashboardZone(undefined)
    expect(fallback).toMatchObject({ timezone: 'Europe/Amsterdam', isFallback: true })
    expect(zoneSentence(fallback)).toBe('الفترة تُحسب بالأيام المحلية في توقيت هولندا، وتعتمد على مواعيد إقامة اللقاءات')
    expect(zoneSentence(resolveDashboardZone('Asia/Riyadh'))).toContain('في توقيت الرياض')
  })

  it('shows a meeting on the viewer day, with the Amsterdam reference line when that day differs', () => {
    const riyadh = describeWhen('2026-12-10T22:30:00Z', '2026-12-10T23:30:00Z', resolveDashboardZone('Asia/Riyadh'))
    expect(riyadh?.primary).toBe('الجمعة 11 ديسمبر 2026، 01:30–02:30')
    expect(riyadh?.reference).toBe('بتوقيت هولندا: الخميس 10 ديسمبر 2026، 23:30–00:30')
    const amsterdam = describeWhen('2026-12-10T22:30:00Z', null, resolveDashboardZone('Europe/Amsterdam'))
    expect(amsterdam).toEqual({ primary: 'الخميس 10 ديسمبر 2026، 23:30', reference: null })
  })

  it('names the active zone next to the filters, and says so when it fell back to Amsterdam', async () => {
    renderDashboard('/dashboard/programs-manager', null)
    expect(screen.getByTestId('zone-note')).toHaveTextContent('الفترة تُحسب بالأيام المحلية في توقيت هولندا')
    expect(screen.getByTestId('zone-note')).toHaveTextContent('لم يُعرف توقيتك')
    await waitFor(() => expect(callsTo('/admin/programs-dashboard/summary')[0]).toMatchObject({ tz: 'Europe/Amsterdam' }))
  })
})

// ── URL filters + tz on every request ─────────────────────────────────────

describe('URL filters', () => {
  it('sends the URL filters and the viewer zone on every dashboard request', async () => {
    renderDashboard('/dashboard/programs-manager?att_from=2026-12-01&att_to=2026-12-31&att_type=course&att_instructor=7&att_focus=pending&att_page=2')
    await screen.findByTestId('last-finished')
    await waitFor(() => expect(callsTo('/admin/programs-dashboard/programs/21/performance')).toHaveLength(1))

    // the summary follows the period/type/instructor only (never the table's focus or page)
    expect(callsTo('/admin/programs-dashboard/summary')[0]).toEqual({ tz: 'Asia/Riyadh', from: '2026-12-01', to: '2026-12-31', program_type: 'course', instructor_id: 7 })
    expect(callsTo('/admin/programs-attendance/overview')[0]).toEqual({ tz: 'Asia/Riyadh', from: '2026-12-01', to: '2026-12-31', program_type: 'course', instructor_id: 7, focus: 'pending', page: 2 })
    await waitFor(() => expect(callsTo('/admin/programs-suggestions/overview')[0]).toEqual({ per_page: 10, from: '2026-12-01', to: '2026-12-31', tz: 'Asia/Riyadh', instructor_id: 7 }))
    expect(callsTo('/admin/programs-dashboard/programs/21/performance')[0]).toEqual({ tz: 'Asia/Riyadh' })
    // the embedded table shows no second period/type/instructor bar
    expect(screen.getAllByRole('group', { name: 'نوع البرنامج' })).toHaveLength(1)
    expect(screen.queryByRole('group', { name: 'فلاتر الحضور والتقييم' })).toBeNull()
  })

  it('writes a filter change into the shared URL keys and restores it after a details page and back', async () => {
    renderDashboard('/dashboard/programs-manager?att_from=2026-12-01&att_to=2026-12-31&att_page=3')
    await screen.findByTestId('last-finished')

    fireEvent.click(screen.getByRole('button', { name: 'ورش' }))
    await waitFor(() => expect(screen.getByTestId('location').textContent).toContain('att_type=workshop'))
    expect(screen.getByTestId('location').textContent).not.toContain('att_page') // a new question starts on page 1
    await waitFor(() => expect(callsTo('/admin/programs-dashboard/summary').at(-1)).toMatchObject({ program_type: 'workshop', from: '2026-12-01' }))
    // the instructor list comes from the overview payload
    expect(within(screen.getByTestId('filter-instructor')).getByRole('option', { name: 'م. أحمد' })).toBeInTheDocument()

    fireEvent.click(within(screen.getByTestId('pmd-last')).getByRole('link', { name: /عرض التقرير الكامل/ }))
    expect(await screen.findByTestId('details-path')).toHaveTextContent('/dashboard/admin/programs/21')
    expect(screen.getByTestId('details-back').textContent).toContain('att_type=workshop')

    fireEvent.click(screen.getByRole('button', { name: 'رجوع' }))
    expect(await screen.findByTestId('filter-from')).toHaveValue('2026-12-01')
    expect(screen.getByRole('button', { name: 'ورش' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('location').textContent).toContain('att_to=2026-12-31')
  })
})

// ── sections ────────────────────────────────────────────────────────────────

describe('sections', () => {
  it('quick cards show value + denominator (or «لا توجد بيانات بعد») and open the table with the matching focus', async () => {
    renderDashboard()
    expect(await screen.findByTestId('kpi-attendance-line')).toHaveTextContent('12 من 40 مسجّلًا')
    expect(screen.getByTestId('kpi-attendance')).toHaveTextContent('30.0%')
    expect(screen.getByTestId('kpi-evaluations-line')).toHaveTextContent('لا توجد بيانات بعد')
    expect(screen.getByTestId('kpi-evaluations')).toHaveTextContent('—')

    fireEvent.click(screen.getByTestId('kpi-upcoming'))
    await waitFor(() => expect(screen.getByTestId('location').textContent).toContain('att_focus=upcoming'))
    await waitFor(() => expect(callsTo('/admin/programs-attendance/overview').at(-1)).toMatchObject({ focus: 'upcoming', tz: 'Asia/Riyadh' }))
    const summaryCalls = callsTo('/admin/programs-dashboard/summary').length

    fireEvent.click(screen.getByTestId('kpi-evaluations'))
    await waitFor(() => expect(screen.getByTestId('location').textContent).toContain('att_focus=evaluations'))

    fireEvent.click(screen.getByTestId('kpi-registrations'))
    await waitFor(() => expect(screen.getByTestId('location').textContent).not.toContain('att_focus'))
    fireEvent.click(screen.getByTestId('kpi-evaluations'))
    fireEvent.click(screen.getByTestId('kpi-attendance'))
    await waitFor(() => expect(screen.getByTestId('location').textContent).not.toContain('att_focus'))
    // a focus never refetches the summary
    expect(callsTo('/admin/programs-dashboard/summary')).toHaveLength(summaryCalls)
  })

  it('«الآن والقادم»: live first with «يجري الآن», readiness in words, viewer-zone time, copy of the joining link only', async () => {
    renderDashboard()
    const live = await screen.findByTestId('now-live')
    const next = screen.getByTestId('now-next')
    expect(live.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(live).getByTestId('live-badge')).toHaveTextContent('يجري الآن')
    expect(within(live).getByTestId('readiness-state')).toHaveTextContent('يحتاج إكمالًا')
    expect(within(live).getByTestId('check-join_link')).toHaveTextContent('رابط الانضمام')
    expect(within(live).getByTestId('check-join_link')).toHaveTextContent('ناقص')
    expect(within(live).getByTestId('check-instructor')).toHaveTextContent('مكتمل')
    expect(within(live).getByTestId('meeting-when')).toHaveTextContent('الجمعة 11 ديسمبر 2026، 01:30–02:30')
    expect(within(within(live).getByTestId('meeting-when')).getByTestId('nl-reference')).toHaveTextContent('بتوقيت هولندا: الخميس 10 ديسمبر 2026')

    // the joining page /programs/{slug} on the server's host, not the public /workshops page the server names
    fireEvent.click(within(live).getByRole('button', { name: /نسخ رابط الانضمام/ }))
    await waitFor(() => expect(copyText).toHaveBeenCalledWith('https://emc.example/programs/w-11'))
    expect(toast.success).toHaveBeenCalledWith('تم نسخ رابط الانضمام')
    expect(within(live).getByTestId('open-program-page')).toHaveAttribute('href', 'https://emc.example/programs/w-11')
    expect(within(live).getByTestId('open-program-page')).toHaveTextContent('فتح صفحة الانضمام للورشة')
    // a non-http share URL is never offered
    expect(within(next).queryByRole('button', { name: /نسخ رابط الانضمام/ })).toBeNull()
    expect(within(next).getByTestId('readiness-state')).toHaveTextContent('جاهز')
  })

  it('«يحتاج متابعة»: one action per row labelled by type, linking to the details tab/meeting; severity in words; the rest counted', async () => {
    renderDashboard()
    const sheet = await screen.findByTestId('attention-sheet_pending-5')
    expect(sheet).toHaveAttribute('href', '/dashboard/admin/programs/5?tab=attendance&occurrence=55')
    expect(sheet).toHaveTextContent('اعتماد كشف الحضور')
    expect(screen.getByTestId('attention-row-sheet_pending-5')).toHaveTextContent('عاجل')
    const link = screen.getByTestId('attention-missing_join_link-6')
    expect(link).toHaveAttribute('href', '/dashboard/admin/programs/6?occurrence=66')
    expect(link).toHaveTextContent('إضافة رابط الانضمام')
    expect(screen.getByTestId('attention-row-missing_join_link-6')).toHaveTextContent('متوسط')
    expect(screen.getByTestId('attention-more')).toHaveTextContent('+3 أخرى')
    expect(screen.queryByTestId('attention-toggle')).toBeNull() // 2 items: no toggle
    expect(screen.getByTestId('pmd-attention')).toHaveTextContent('لا تتأثر بفترة التاريخ')
  })

  it('«يحتاج متابعة» shows 6 rows, then «عرض الكل (N)» / «عرض أقل» in place; every type has its own action label', async () => {
    const types = ['missing_join_link', 'instructor_invitation_pending', 'sheet_pending', 'evaluation_send_failed'] as const
    const items = Array.from({ length: 8 }, (_, i) => ({
      type: types[i % 4], severity: i < 3 ? 'high' : 'medium', course_id: 100 + i, title: `برنامج ${i}`, kind: 'course', occurrence_id: null,
      occurrence_starts_at: null, due_at: '2026-12-12T17:00:00Z', count: null, label_ar: `بند ${i}`,
      target: { path: `/dashboard/admin/programs/${100 + i}`, tab: null, occurrence_id: null },
    }))
    summaryHandler = () => Promise.resolve({ data: summaryBody({ attention: { items, total: 20 } }) })
    renderDashboard()
    const list = await screen.findByRole('list', { name: 'عناصر تحتاج متابعة' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(6)
    const toggle = screen.getByTestId('attention-toggle')
    expect(toggle).toHaveTextContent('عرض الكل (8)')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByTestId('attention-more')).toHaveTextContent('+12 أخرى')
    expect(screen.getByTestId('attention-missing_join_link-100')).toHaveTextContent('إضافة رابط الانضمام')
    expect(screen.getByTestId('attention-instructor_invitation_pending-101')).toHaveTextContent('متابعة دعوة المدرّب')
    expect(screen.getByTestId('attention-sheet_pending-102')).toHaveTextContent('اعتماد كشف الحضور')
    expect(screen.getByTestId('attention-evaluation_send_failed-103')).toHaveTextContent('مراجعة الإرسال')

    fireEvent.click(toggle)
    expect(within(list).getAllByRole('listitem')).toHaveLength(8)
    expect(toggle).toHaveTextContent('عرض أقل')
    fireEvent.click(toggle)
    expect(within(list).getAllByRole('listitem')).toHaveLength(6)
  })

  it('attention items are read defensively (foreign path rebuilt, evaluations tab kept)', () => {
    const item = normalizeAttentionItem({
      type: 'evaluation_send_failed', severity: 'high', course_id: 9, title: 'x', kind: 'workshop', due_at: '2026-12-01T10:00:00Z', count: 4,
      label_ar: 'تعذّر إرسال 4 دعوات تقييم', target: { path: 'https://evil.example/x', tab: 'evaluations', occurrence_id: null },
    })
    expect(item && attentionHref(item)).toBe('/dashboard/admin/programs/9?tab=evaluations')
    expect(normalizeAttentionItem({ course_id: 0, label_ar: 'x' })).toBeNull()
    expect(normalizeNowNextItem(nowNextItem({ share_url: 'javascript:alert(1)' }))?.shareUrl).toBeNull()
    // an unpublished program (no server link) gets no joining link either; an Arabic slug is copied percent-encoded
    expect(normalizeNowNextItem(nowNextItem({ share_url: null }))?.shareUrl).toBeNull()
    expect(normalizeNowNextItem(nowNextItem({ slug: 'ورشة', share_url: 'https://emc.example/courses/x' }))?.shareUrl)
      .toBe(`https://emc.example/programs/${encodeURIComponent('ورشة')}`)
    // without a usable slug there is no joining link (never the public section page)
    expect(normalizeNowNextItem(nowNextItem({ slug: null }))?.shareUrl).toBeNull()
    expect(normalizeNowNextItem(nowNextItem({ slug: '..' }))?.shareUrl).toBeNull()
    // reserved characters stay inside the slug; the server link's scheme and host are kept, its query and hash dropped
    expect(normalizeNowNextItem(nowNextItem({ slug: 'a/b?c#d', share_url: 'http://emc.example/workshops/x?utm=1#top' }))?.shareUrl)
      .toBe('http://emc.example/programs/a%2Fb%3Fc%23d')
    const garbage = normalizeDashboardSummary({ data: { kpis: { attendance: { present: 5, registered: 0, rate: 12 } }, attention: { items: 'x', total: -3 } } })
    expect(garbage.kpis.attendance).toMatchObject({ part: 5, whole: 0, rate: null })
    expect(garbage.attention).toEqual({ items: [], total: 0 })
    expect(garbage.lastFinished).toBeNull()
  })

  it('«آخر برنامج انتهى»: a pending sheet makes the course partial; its meeting shows «بانتظار حفظ الكشف», never numbers', async () => {
    renderDashboard()
    const report = await screen.findByTestId('last-finished')
    expect(within(report).getByTestId('partial-badge')).toHaveTextContent('بيانات جزئية')
    expect(within(report).getByTestId('lf-meeting-201')).toHaveTextContent('حاضر 15 · غائب 5')
    const pending = within(report).getByTestId('lf-meeting-202')
    expect(pending).toHaveTextContent('بانتظار حفظ الكشف')
    expect(pending).not.toHaveTextContent('حاضر')
    expect(within(report).getByTestId('lf-evaluation')).toHaveTextContent('أجاب 6 من 15 دعوة أُرسلت (40.0%)')
    expect(within(report).getByTestId('lf-evaluation')).toHaveTextContent('مفتوح')

    // the performance section defaults to the last finished program and labels per-meeting vs unique attendees
    const perf = await screen.findByTestId('perf-course')
    expect(within(perf).getByTestId('perf-unique')).toHaveTextContent('15')
    expect(within(perf).getByTestId('perf-explain')).toHaveTextContent('أشخاص فريدون في الدورة')
    expect(within(perf).getByTestId('perf-meeting-202')).toHaveTextContent('بانتظار حفظ الكشف')
    expect(screen.getByTestId('evaluations-section')).toHaveTextContent('21:course')
  })

  it('a workshop performance shows the funnel with pending payment apart, and the sources', async () => {
    renderDashboard('/dashboard/programs-manager?perf_program=31')
    const w = await screen.findByTestId('perf-workshop')
    expect(within(w).getByTestId('funnel-seen')).toHaveTextContent('40')
    expect(within(w).getByTestId('funnel-joined')).toHaveTextContent('5')
    expect(within(w).getByTestId('funnel-pending')).toHaveTextContent('بانتظار الدفع')
    expect(within(w).getByTestId('source-whatsapp')).toHaveTextContent('2')
    expect(screen.getByTestId('perf-definitions')).toHaveTextContent('شاهد = رأى الاقتراح')
  })

  it('a failing summary shows an error with retry in each of its sections; the table and the performance still load', async () => {
    let fail = true
    summaryHandler = () => (fail ? Promise.reject(new Error('500')) : Promise.resolve({ data: summaryBody() }))
    renderDashboard()
    for (const id of ['pmd-quick', 'pmd-now', 'pmd-attention', 'pmd-last']) {
      expect(await within(screen.getByTestId(id)).findByRole('alert')).toBeInTheDocument()
    }
    // other sections are untouched: the programs table renders its rows, the performance falls back to the table's program
    expect(await screen.findByTestId('program-row-31')).toBeInTheDocument()
    expect(await screen.findByTestId('perf-workshop')).toBeInTheDocument()

    fail = false
    fireEvent.click(within(screen.getByTestId('pmd-now')).getByRole('button', { name: /إعادة المحاولة/ }))
    expect(await screen.findByTestId('now-live')).toBeInTheDocument()
    expect(screen.getByTestId('last-finished')).toBeInTheDocument()
    expect(within(screen.getByTestId('pmd-quick')).queryByRole('alert')).toBeNull()
  })
})

// ── layout ──────────────────────────────────────────────────────────────────

describe('layout', () => {
  function sectionOrder(): string[] {
    return [...screen.getByTestId('dashboard-sections').querySelectorAll('[data-testid^="pmd-"]')]
      .map((el) => el.getAttribute('data-testid') ?? '')
      .filter((id) => ['pmd-quick', 'pmd-now', 'pmd-attention', 'pmd-last', 'pmd-performance', 'pmd-programs'].includes(id))
  }

  it('desktop order: quick cards, now/next, attention, last finished, performance, programs', async () => {
    setMatchMedia(true)
    renderDashboard()
    await screen.findByTestId('last-finished')
    expect(sectionOrder()).toEqual(['pmd-quick', 'pmd-now', 'pmd-attention', 'pmd-last', 'pmd-performance', 'pmd-programs'])
  })

  it('mobile (< md) order: now/next, attention, quick cards, last finished, performance, programs (DOM = focus order)', async () => {
    setMatchMedia(false)
    renderDashboard()
    await screen.findByTestId('last-finished')
    expect(sectionOrder()).toEqual(['pmd-now', 'pmd-attention', 'pmd-quick', 'pmd-last', 'pmd-performance', 'pmd-programs'])
  })

  it('uses Latin digits only and shows «إنشاء برنامج» linked to the existing create flow', async () => {
    const { container } = renderDashboard()
    await screen.findByTestId('last-finished')
    expect(container.textContent).not.toMatch(/[٠-٩]/)
    expect(screen.getByTestId('create-program')).toHaveAttribute('href', '/dashboard/admin/programs?create=1')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('لوحة إدارة البرامج')
  })
})

describe('PMD-1 fix round', () => {
  it('a running course with every past sheet approved is not «partial»; its future meeting reads «لم يُعقد بعد»', async () => {
    renderDashboard('/dashboard/programs-manager?perf_program=40')
    const perf = await screen.findByTestId('perf-course')
    expect(screen.queryByTestId('perf-partial')).toBeNull()
    expect(perf).not.toHaveTextContent('بيانات جزئية')
    const future = within(perf).getByTestId('perf-meeting-403')
    expect(future).toHaveTextContent('لم يُعقد بعد')
    expect(future).not.toHaveTextContent('بانتظار حفظ الكشف')
    expect(within(perf).getByTestId('perf-meeting-402')).toHaveTextContent('حاضر 9')
  })

  it('a started meeting without an approved sheet still reads «بانتظار حفظ الكشف»', async () => {
    renderDashboard()
    const perf = await screen.findByTestId('perf-course')
    expect(within(within(perf).getByTestId('perf-meeting-202')).getByTestId('meeting-pending')).toHaveTextContent('بانتظار حفظ الكشف')
  })

  it.each([
    // same local day in Riyadh: «start–end»
    ['Asia/Riyadh', '2026-12-10T22:30:00Z', '2026-12-10T23:30:00Z', 'الجمعة 11 ديسمبر 2026 · 01:30–02:30'],
    // crosses local midnight in Amsterdam: the end names its day and time, never a date-only end
    ['Europe/Amsterdam', '2026-12-10T22:30:00Z', '2026-12-10T23:30:00Z', 'الخميس 10 ديسمبر 2026 · 23:30 – الجمعة 00:30'],
    ['Europe/Amsterdam', '2026-12-10T21:00:00Z', '2026-12-10T22:00:00Z', 'الخميس 10 ديسمبر 2026 · 22:00–23:00'],
  ])('the programs table row shows a one-sitting program with its start and end time in %s (%s)', async (zone, startIso, endIso, text) => {
    overviewHandler = () => Promise.resolve({ data: overviewBody(startIso, endIso) })
    render(
      <MemoryRouter>
        <ProgramsAttendanceOverview embedded tz={zone} />
      </MemoryRouter>,
    )
    const card = await screen.findByTestId('program-card-31')
    const row = screen.getByTestId('program-row-31')
    for (const el of [card, row]) {
      expect(el).toHaveTextContent(text)
      // no «– <day> <date>» end: that form is for genuine multi-day programs
      expect(el).not.toHaveTextContent(/–\s*\S+\s+\d+\s+ديسمبر/)
    }
  })

  it('a single meeting without an end timestamp shows its start only, with no date-only end', async () => {
    const body = overviewBody('2026-12-10T22:30:00Z', '2026-12-10T23:30:00Z')
    const program = body.data.programs[0] as Record<string, unknown>
    program.last_ends_at = null
    program.meetings = [{ occurrence_id: 1, sequence: 1, title: null, starts_at: '2026-12-10T22:30:00Z', ends_at: null, status: 'scheduled', sheet_status: null, awaiting_save: false, present: 0, absent: 0, unmarked: 0 }]
    overviewHandler = () => Promise.resolve({ data: body })
    render(
      <MemoryRouter>
        <ProgramsAttendanceOverview embedded tz="Europe/Amsterdam" />
      </MemoryRouter>,
    )
    const card = await screen.findByTestId('program-card-31')
    expect(card).toHaveTextContent('الخميس 10 ديسمبر 2026 · 23:30')
    expect(card).not.toHaveTextContent('23:30 –')
    expect(card).not.toHaveTextContent('23:30–')
  })

  it('a multi-day program keeps its date range after the start time', async () => {
    overviewHandler = () => Promise.resolve({ data: overviewBody('2026-12-10T22:30:00Z', '2026-12-20T19:00:00Z') })
    render(
      <MemoryRouter>
        <ProgramsAttendanceOverview embedded tz="Asia/Riyadh" />
      </MemoryRouter>,
    )
    expect(await screen.findByTestId('program-card-31')).toHaveTextContent('الجمعة 11 ديسمبر 2026 · 01:30 – الأحد 20 ديسمبر 2026')
  })

  it('«الأداء» on a table row opens that program in «الأداء والتسويق»', async () => {
    renderDashboard()
    await screen.findByTestId('perf-course') // default: the last finished course (21)
    fireEvent.click(within(screen.getByTestId('program-row-31')).getByTestId('perf-open-31'))
    await waitFor(() => expect(screen.getByTestId('location').textContent).toContain('perf_program=31'))
    expect(await screen.findByTestId('perf-workshop')).toBeInTheDocument()
    expect(callsTo('/admin/programs-dashboard/programs/31/performance')).toHaveLength(1)
  })

  it('on the dashboard the definitions are closed disclosures and the evaluation history is collapsed', async () => {
    renderDashboard('/dashboard/programs-manager?perf_program=31')
    const defs = await screen.findByTestId('perf-definitions')
    expect(defs.tagName).toBe('DETAILS')
    expect(defs).not.toHaveAttribute('open')
    expect(screen.getByTestId('evaluations-section')).toHaveTextContent('31:workshop:Asia/Riyadh:history-collapsed')
    await waitFor(() => expect(screen.getByTestId('suggestion-impact')).toBeInTheDocument())
  })
})
