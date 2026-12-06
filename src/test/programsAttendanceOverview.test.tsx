import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useSearchParams } from 'react-router'
import { AxiosError, AxiosHeaders } from 'axios'
import apiClient from '@/api/axios'
import {
  EMPTY_OVERVIEW_FILTERS,
  normalizeProgramsAttendanceOverview,
  overviewFiltersToParams,
} from '@/api/programsAttendanceOverviewApi'
import {
  filtersFromSearchParams,
  formatRate,
  presetRange,
  programDetailsHref,
  writeFiltersToSearchParams,
} from '@/components/programs-manager/attendanceOverviewFilters'
import ProgramsAttendanceOverview from '@/components/programs-manager/ProgramsAttendanceOverview'

/**
 * Programs manager dashboard — «الحضور والتقييم» section (GET /admin/programs-attendance/overview).
 */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>

function payload(over: Record<string, unknown> = {}) {
  return {
    filters: { from: null, to: null, program_type: null, instructor_id: null },
    instructors: [{ id: 3, name: 'م. سارة' }, { id: 4, name: 'م. أحمد' }],
    totals: {
      programs: 2, registered: 15, present: 12, attendance_rate: 80.0, workshops_not_joined: 1, absences: 3,
      sheets_pending: 1, evaluations_sent: 4, evaluations_answered: 2, response_rate: 50.0,
    },
    programs: [
      {
        course_id: 7, title: 'ورشة القيادة', kind: 'workshop', instructor: { id: 3, name: 'م. سارة' },
        first_starts_at: '2026-12-10T17:00:00Z', last_ends_at: '2026-12-10T19:00:00Z', ended: true,
        registered: 5, present: 4, attendance_rate: 80.0, not_joined: 1, meetings: [], sheets_pending: 0,
        evaluations: { sent: 4, answered: 2, response_rate: 50.0 }, details_path: '/dashboard/admin/programs/7',
      },
      {
        course_id: 8, title: 'دورة التخطيط', kind: 'course', instructor: null,
        first_starts_at: '2026-12-01T17:00:00Z', last_ends_at: '2026-12-20T19:00:00Z', ended: false,
        registered: 10, present: 8, attendance_rate: 80.0, not_joined: null,
        meetings: [
          { occurrence_id: 22, sequence: 2, title: null, starts_at: null, ends_at: null, status: 'scheduled', sheet_status: 'draft', awaiting_save: true, present: 0, absent: 0, unmarked: 10 },
          { occurrence_id: 21, sequence: 1, title: null, starts_at: null, ends_at: null, status: 'scheduled', sheet_status: 'approved', awaiting_save: false, present: 7, absent: 3, unmarked: 0 },
        ],
        sheets_pending: 1, evaluations: { sent: 0, answered: 0, response_rate: null }, details_path: '/dashboard/admin/programs/8',
      },
    ],
    pagination: { page: 1, per_page: 20, total: 2, last_page: 1 },
    ...over,
  }
}

function axiosError(status: number): AxiosError {
  const headers = new AxiosHeaders()
  return new AxiosError('fail', String(status), { headers }, null, { status, statusText: '', headers, config: { headers }, data: {} })
}

function LocationProbe() {
  const loc = useLocation()
  return <output data-testid="location">{loc.search}</output>
}

/** Another part of the dashboard writing its own query param. */
function UnrelatedParamWriter() {
  const [, setParams] = useSearchParams()
  return <button type="button" onClick={() => setParams((p) => { const n = new URLSearchParams(p); n.set('other', '2'); return n })}>poke</button>
}

function renderSection(initial = '/dashboard/programs-manager') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <ProgramsAttendanceOverview />
      <LocationProbe />
      <UnrelatedParamWriter />
    </MemoryRouter>,
  )
}

function lastParams(): Record<string, unknown> {
  const call = get.mock.calls.at(-1) as [string, { params: Record<string, unknown> }]
  return call[1].params
}

beforeEach(() => {
  get.mockReset()
})

describe('normalizeProgramsAttendanceOverview', () => {
  it('survives a garbage payload with safe defaults', () => {
    const n = normalizeProgramsAttendanceOverview('nope')
    expect(n.programs).toEqual([])
    expect(n.instructors).toEqual([])
    expect(n.totals.registered).toBe(0)
    expect(n.totals.attendance_rate).toBeNull()
    expect(n.totals.response_rate).toBeNull()
    expect(n.pagination).toEqual({ page: 1, per_page: 20, total: 0, last_page: 1 })
  })

  it('drops rows without an id, repairs bad fields and never follows a foreign details path', () => {
    const n = normalizeProgramsAttendanceOverview({
      data: {
        instructors: [{ id: 'x' }, { id: 5 }],
        totals: { registered: '12', present: -4, attendance_rate: 'abc', response_rate: 140 },
        programs: [
          { title: 'no id' },
          {
            course_id: 9, kind: 'weird', not_joined: 2, registered: 'many', attendance_rate: null,
            evaluations: 'x', details_path: 'https://evil.example/x', meetings: [{ occurrence_id: 1 }],
          },
          { course_id: 10, kind: 'course', meetings: [{ occurrence_id: 0 }, { occurrence_id: 5, sequence: 2, absent: '3' }], not_joined: 4, details_path: '/dashboard/admin/programs/10?x=1' },
        ],
      },
    })
    expect(n.instructors).toEqual([{ id: 5, name: 'مدرب #5' }])
    expect(n.totals.registered).toBe(12)
    expect(n.totals.present).toBe(0)
    expect(n.totals.attendance_rate).toBeNull()
    expect(n.totals.response_rate).toBe(100)
    expect(n.programs.map((p) => p.course_id)).toEqual([9, 10])

    const [w, c] = n.programs
    expect(w.kind).toBe('workshop') // inferred from not_joined
    expect(w.meetings).toEqual([])
    expect(w.registered).toBe(0)
    expect(w.evaluations).toEqual({ sent: 0, answered: 0, response_rate: null })
    expect(w.details_path).toBe('/dashboard/admin/programs/9')
    expect(w.title).toBe('برنامج #9')

    expect(c.not_joined).toBeNull()
    expect(c.meetings).toHaveLength(1)
    expect(c.meetings[0]).toMatchObject({ occurrence_id: 5, sequence: 2, absent: 3, awaiting_save: false })
    expect(c.details_path).toBe('/dashboard/admin/programs/10')
  })

  it('reads the echoed focus defensively', () => {
    expect(normalizeProgramsAttendanceOverview({ filters: { focus: 'absences' } }).filters.focus).toBe('absences')
    expect(normalizeProgramsAttendanceOverview({ filters: { focus: 'bogus' } }).filters.focus).toBeNull()
    expect(normalizeProgramsAttendanceOverview({ filters: { focus: 3 } }).filters.focus).toBeNull()
    expect(normalizeProgramsAttendanceOverview({}).filters.focus).toBeNull()
  })

  it('orders meetings by sequence', () => {
    const n = normalizeProgramsAttendanceOverview(payload())
    expect(n.programs[1].meetings.map((m) => m.sequence)).toEqual([1, 2])
  })
})

describe('filters ↔ query', () => {
  it('maps filters to API params, leaving empty ones out', () => {
    expect(overviewFiltersToParams(EMPTY_OVERVIEW_FILTERS)).toEqual({})
    expect(overviewFiltersToParams({ from: '2026-12-01', to: '2026-12-31', programType: 'course', instructorId: 3, focus: 'pending', page: 2 }))
      .toEqual({ from: '2026-12-01', to: '2026-12-31', program_type: 'course', instructor_id: 3, focus: 'pending', page: 2 })
    expect(overviewFiltersToParams({ ...EMPTY_OVERVIEW_FILTERS, from: '1/12/2026' })).toEqual({})
  })

  it('reads the URL strictly and round-trips it', () => {
    const f = filtersFromSearchParams(new URLSearchParams('att_from=2026-12-31&att_to=2026-12-01&att_type=bogus&att_instructor=3.5&att_page=-1'))
    expect(f).toEqual({ from: '2026-12-01', to: '2026-12-31', programType: null, instructorId: null, focus: null, page: 1 })
    expect(filtersFromSearchParams(new URLSearchParams('att_focus=evil')).focus).toBeNull()
    expect(filtersFromSearchParams(new URLSearchParams('att_from=2026-02-31')).from).toBeNull()

    const sp = writeFiltersToSearchParams(new URLSearchParams('keep=1'), { from: '2026-12-01', to: null, programType: 'workshop', instructorId: 4, focus: 'pending', page: 3 })
    expect(sp.get('keep')).toBe('1')
    expect(filtersFromSearchParams(sp)).toEqual({ from: '2026-12-01', to: null, programType: 'workshop', instructorId: 4, focus: 'pending', page: 3 })
    expect(sp.get('att_focus')).toBe('pending')
  })

  it('computes presets on the Amsterdam calendar (ISO week)', () => {
    const now = new Date('2026-12-09T12:00:00Z') // a Wednesday
    expect(presetRange('week', now)).toEqual({ from: '2026-12-07', to: '2026-12-13' })
    expect(presetRange('month', now)).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(presetRange('last30', now)).toEqual({ from: '2026-11-10', to: '2026-12-09' })
  })

  it('formats rates with one decimal and null as —', () => {
    expect(formatRate(80)).toBe('80.0%')
    expect(formatRate(66.666)).toBe('66.7%')
    expect(formatRate(null)).toBe('—')
    expect(programDetailsHref('/dashboard/admin/programs/8', 'attendance', 21)).toBe('/dashboard/admin/programs/8?tab=attendance&occurrence=21')
  })
})

describe('ProgramsAttendanceOverview', () => {
  it('shows a skeleton, then numbers that link to the details page on the right tab', async () => {
    get.mockResolvedValue({ data: payload() })
    renderSection()
    expect(screen.getByTestId('overview-skeleton')).toBeInTheDocument()

    const row = await screen.findByTestId('program-row-7')
    expect(get).toHaveBeenCalledWith('/admin/programs-attendance/overview', expect.objectContaining({ skipErrorToast: true }))
    expect(within(row).getByRole('link', { name: /^المسجلون: 5/ })).toHaveAttribute('href', '/dashboard/admin/programs/7?tab=attendance')
    expect(within(row).getByRole('link', { name: /^لم ينضم: 1/ })).toHaveAttribute('href', '/dashboard/admin/programs/7?tab=attendance')
    expect(within(row).getByRole('link', { name: /^تقييمات أُرسلت: 4/ })).toHaveAttribute('href', '/dashboard/admin/programs/7?tab=evaluations')
    expect(within(row).getByRole('link', { name: /^نسبة الاستجابة: 50.0%/ })).toHaveAttribute('href', '/dashboard/admin/programs/7?tab=evaluations')

    const course = screen.getByTestId('program-row-8')
    expect(within(course).getByTestId('meeting-21')).toHaveAttribute('href', '/dashboard/admin/programs/8?tab=attendance&occurrence=21')
    expect(within(course).getByTestId('meeting-21')).toHaveAccessibleName(/حاضر 7، غائب 3، غير محدد 0$/)
    // awaiting_save is the only source of «بانتظار الحفظ» (meeting 2 has 10 unmarked but only the flag counts)
    expect(within(course).getByTestId('meeting-22')).toHaveAccessibleName(/بانتظار الحفظ$/)
    expect(within(row).queryByText('بانتظار الحفظ')).toBeNull()
  })

  it('renders a null response rate as «—»', async () => {
    get.mockResolvedValue({ data: payload() })
    renderSection()
    const course = await screen.findByTestId('program-row-8')
    expect(within(course).getByRole('link', { name: /^نسبة الاستجابة: — / })).toHaveTextContent('(—)')
  })

  it('hides itself quietly on 403', async () => {
    get.mockRejectedValue(axiosError(403))
    const { container } = render(<MemoryRouter><ProgramsAttendanceOverview /></MemoryRouter>)
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })

  it('shows an error with retry for other failures', async () => {
    get.mockRejectedValueOnce(axiosError(500)).mockResolvedValueOnce({ data: payload() })
    renderSection()
    fireEvent.click(await screen.findByRole('button', { name: 'إعادة المحاولة' }))
    expect(await screen.findByTestId('program-row-7')).toBeInTheDocument()
    expect(get).toHaveBeenCalledTimes(2)
  })

  it('shows the empty state', async () => {
    get.mockResolvedValue({ data: payload({ programs: [], totals: {} }) })
    renderSection()
    expect(await screen.findByText('لا توجد برامج في هذه الفترة')).toBeInTheDocument()
  })

  it('reads filters from the URL and writes new ones back (page reset)', async () => {
    get.mockResolvedValue({ data: payload({ pagination: { page: 2, per_page: 20, total: 25, last_page: 2 } }) })
    renderSection('/dashboard/programs-manager?att_type=workshop&att_instructor=3&att_page=2')
    await screen.findByTestId('program-row-7')
    expect(lastParams()).toEqual({ program_type: 'workshop', instructor_id: 3, page: 2 })

    fireEvent.click(screen.getByRole('button', { name: 'دورات' }))
    await waitFor(() => expect(lastParams()).toEqual({ program_type: 'course', instructor_id: 3 }))
    expect(screen.getByTestId('location')).toHaveTextContent('att_type=course')

    fireEvent.change(screen.getByLabelText('المدرب'), { target: { value: '' } })
    await waitFor(() => expect(lastParams()).toEqual({ program_type: 'course' }))

    fireEvent.click(screen.getByRole('button', { name: 'هذا الشهر' }))
    await waitFor(() => expect(lastParams()).toMatchObject({ from: expect.stringMatching(/^\d{4}-\d{2}-01$/) }))
    expect(screen.getByRole('button', { name: 'هذا الشهر' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('a totals tile sends focus to the server and goes back to page 1', async () => {
    // a current backend: echoes the focus it applied
    get.mockImplementation((_url: string, cfg: { params: { page?: number; focus?: string } }) => Promise.resolve({
      data: payload({
        filters: { from: null, to: null, program_type: 'course', instructor_id: null, focus: cfg.params.focus ?? null },
        pagination: { page: cfg.params.page ?? 1, per_page: 20, total: 25, last_page: 2 },
      }),
    }))
    renderSection('/dashboard/programs-manager?att_type=course&att_page=2')
    await screen.findByTestId('program-row-8')
    expect(lastParams()).toEqual({ program_type: 'course', page: 2 })

    fireEvent.click(screen.getByTestId('tile-pending'))
    await waitFor(() => expect(lastParams()).toEqual({ program_type: 'course', focus: 'pending' }))
    expect(screen.getByTestId('location')).toHaveTextContent('att_focus=pending')
    expect(screen.getByTestId('location')).not.toHaveTextContent('att_page')
    // the list is the server's: nothing is filtered out on the client
    expect(await screen.findByTestId('program-row-7')).toBeInTheDocument()
    expect(await screen.findByTestId('overview-focus-label')).toHaveTextContent(/^يعرض: برامج فيها كشوف بانتظار الحفظ$/)

    fireEvent.click(screen.getByRole('button', { name: 'عرض الكل' }))
    await waitFor(() => expect(lastParams()).toEqual({ program_type: 'course' }))
    expect(get).toHaveBeenCalledTimes(3)
  })

  it('uses a table on desktop and cards on mobile', async () => {
    get.mockResolvedValue({ data: payload() })
    renderSection()
    const table = await screen.findByTestId('overview-table')
    expect(table).toHaveClass('hidden', 'lg:block')
    const cards = screen.getByTestId('overview-cards')
    expect(cards).toHaveClass('lg:hidden')
    expect(within(cards).getByTestId('program-card-8')).toHaveTextContent('بانتظار الحفظ')
  })

  it('an older backend that ignores focus (echo null): narrows the loaded page only, with «ضمن هذه الصفحة»', async () => {
    get.mockResolvedValue({ data: payload() }) // filters.focus missing → null
    renderSection('/dashboard/programs-manager?att_focus=pending')
    await screen.findByTestId('program-row-8')
    expect(lastParams()).toEqual({ focus: 'pending' })
    expect(screen.queryByTestId('program-row-7')).toBeNull() // workshop without pending sheets, narrowed here
    expect(screen.getByTestId('overview-focus-label')).toHaveTextContent('يعرض: برامج فيها كشوف بانتظار الحفظ (ضمن هذه الصفحة)')
  })

  it('while a new focus loads, the previous list keeps no new label; it appears with the matching response', async () => {
    let release: (v: unknown) => void = () => {}
    get
      .mockResolvedValueOnce({ data: payload() })
      .mockImplementationOnce(() => new Promise((resolve) => { release = resolve }))
    renderSection()
    await screen.findByTestId('program-row-7')

    fireEvent.click(screen.getByTestId('tile-pending'))
    await waitFor(() => expect(lastParams()).toEqual({ focus: 'pending' }))
    // still the previous (unfocused) answer on screen: no label over it, nothing narrowed
    expect(screen.queryByTestId('overview-focus-label')).toBeNull()
    expect(screen.getByTestId('program-row-7')).toBeInTheDocument()
    expect(screen.getByTestId('tile-pending')).toHaveAttribute('aria-pressed', 'true')

    release({ data: payload({ filters: { from: null, to: null, program_type: null, instructor_id: null, focus: 'pending' }, programs: [payload().programs[1]] }) })
    expect(await screen.findByTestId('overview-focus-label')).toHaveTextContent(/^يعرض: برامج فيها كشوف بانتظار الحفظ$/)
    expect(screen.queryByTestId('program-row-7')).toBeNull()
    expect(screen.getByTestId('program-row-8')).toBeInTheDocument()
  })

  it('a server-focused empty list says «في هذه الفترة»', async () => {
    get.mockResolvedValue({ data: payload({ filters: { focus: 'absences' }, programs: [], pagination: { page: 1, per_page: 20, total: 0, last_page: 1 } }) })
    renderSection('/dashboard/programs-manager?att_focus=absences')
    expect(await screen.findByText('لا برامج تطابق هذا المؤشر في هذه الفترة')).toBeInTheDocument()
    expect(screen.getByTestId('overview-focus-label')).toHaveTextContent(/^يعرض: دورات فيها غياب$/)
  })

  it('slow API: «التالي» works from the requested page and waits; a second click cannot repeat page 2', async () => {
    const held: ((v: unknown) => void)[] = []
    const pageData = (page: number) => {
      const program = { ...payload().programs[1], course_id: 100 + page, title: `برنامج ${100 + page}`, details_path: `/dashboard/admin/programs/${100 + page}` }
      return { data: payload({ programs: [program], pagination: { page, per_page: 1, total: 3, last_page: 3 } }) }
    }
    get
      .mockResolvedValueOnce(pageData(1))
      .mockImplementation(() => new Promise((resolve) => { held.push(resolve) }))
    renderSection()
    await screen.findByTestId('program-row-101')
    const next = () => screen.getByRole('button', { name: 'التالي' })

    fireEvent.click(next())
    await waitFor(() => expect(lastParams()).toEqual({ page: 2 }))
    expect(screen.getByTestId('location')).toHaveTextContent('att_page=2')
    // pending: the pager shows the REQUESTED page, the list is dimmed and busy, both buttons wait
    expect(screen.getByText(/صفحة 2 من 3 · 3 برنامج · جارٍ التحميل…/)).toBeInTheDocument()
    expect(screen.getByTestId('overview-loading')).toHaveTextContent('جارٍ التحميل…')
    expect(screen.getByTestId('overview-loading').closest('[aria-busy]')).toHaveAttribute('aria-busy', 'true')
    expect(next()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'السابق' })).toBeDisabled()
    fireEvent.click(next())
    expect(get).toHaveBeenCalledTimes(2)

    held[0](pageData(2))
    await screen.findByTestId('program-row-102')
    expect(screen.queryByTestId('overview-loading')).toBeNull()
    expect(next()).toBeEnabled()

    fireEvent.click(next())
    await waitFor(() => expect(lastParams()).toEqual({ page: 3 }))
    expect(get).toHaveBeenCalledTimes(3)
    held[1](pageData(3))
    await screen.findByTestId('program-row-103')
    expect(screen.getByText(/صفحة 3 من 3/)).toBeInTheDocument()
    expect(next()).toBeDisabled()
  })

  it('an older response that arrives after a newer one never overwrites it', async () => {
    const held: ((v: unknown) => void)[] = []
    get
      .mockResolvedValueOnce({ data: payload() })
      .mockImplementation(() => new Promise((resolve) => { held.push(resolve) }))
    renderSection()
    await screen.findByTestId('program-row-7')

    fireEvent.click(screen.getByRole('button', { name: 'ورش' })) // request A (older)
    await waitFor(() => expect(lastParams()).toEqual({ program_type: 'workshop' }))
    fireEvent.click(screen.getByRole('button', { name: 'دورات' })) // request B (newer)
    await waitFor(() => expect(lastParams()).toEqual({ program_type: 'course' }))

    const only = (n: number) => ({ data: payload({ programs: [payload().programs[n]] }) })
    held[1](only(1)) // B answers first: the course
    await waitFor(() => expect(screen.queryByTestId('program-row-7')).toBeNull())
    expect(screen.getByTestId('program-row-8')).toBeInTheDocument()

    held[0](only(0)) // A answers late: the workshop must not come back
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByTestId('program-row-7')).toBeNull()
    expect(screen.getByTestId('program-row-8')).toBeInTheDocument()
    expect(screen.queryByTestId('overview-loading')).toBeNull()
  })

  it('an unrelated dashboard param sends no new request', async () => {
    get.mockResolvedValue({ data: payload() })
    renderSection('/dashboard/programs-manager?att_type=course&att_focus=absences')
    await screen.findByTestId('program-row-8')
    expect(get).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'poke' }))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('other=2'))
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('totals never change with the page or the focus (3-page mock); paging keeps the focus', async () => {
    const fixedTotals = payload().totals
    get.mockImplementation((_url: string, cfg: { params: { page?: number; focus?: string } }) => {
      const page = cfg.params.page ?? 1
      const focused = cfg.params.focus === 'pending'
      const id = (focused ? 200 : 100) + page
      const program = { ...payload().programs[1], course_id: id, title: `برنامج ${id}`, details_path: `/dashboard/admin/programs/${id}` }
      return Promise.resolve({
        data: payload({
          filters: { from: null, to: null, program_type: null, instructor_id: null, focus: focused ? 'pending' : null },
          totals: fixedTotals,
          programs: [program],
          pagination: { page, per_page: 1, total: focused ? 2 : 3, last_page: focused ? 2 : 3 },
        }),
      })
    })
    const tiles = () => ['tile-registered', 'tile-present', 'tile-rate', 'tile-not-joined', 'tile-absences', 'tile-pending', 'tile-eval-sent', 'tile-eval-answered', 'tile-eval-rate']
      .map((t) => screen.getByTestId(t).textContent)
    const next = () => fireEvent.click(screen.getByRole('button', { name: 'التالي' }))

    renderSection()
    await screen.findByTestId('program-row-101')
    const base = tiles()
    expect(base[0]).toContain('15')

    next()
    await screen.findByTestId('program-row-102')
    expect(tiles()).toEqual(base)
    next()
    await screen.findByTestId('program-row-103')
    expect(tiles()).toEqual(base)
    expect(screen.getByText(/صفحة 3 من 3/)).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('tile-pending'))
    await screen.findByTestId('program-row-201')
    expect(lastParams()).toEqual({ focus: 'pending' })
    expect(tiles()).toEqual(base)
    expect(screen.getByText(/صفحة 1 من 2/)).toBeInTheDocument()

    next()
    await screen.findByTestId('program-row-202')
    expect(lastParams()).toEqual({ focus: 'pending', page: 2 })
    expect(screen.getByTestId('location')).toHaveTextContent('att_focus=pending')
    expect(screen.getByTestId('location')).toHaveTextContent('att_page=2')
    expect(tiles()).toEqual(base)

    fireEvent.click(screen.getByRole('button', { name: 'عرض الكل' }))
    await screen.findByTestId('program-row-101')
    expect(tiles()).toEqual(base)
  })

  it('a page past the end moves once to the last valid page (no loop)', async () => {
    get
      .mockResolvedValueOnce({ data: payload({ programs: [], pagination: { page: 5, per_page: 20, total: 25, last_page: 2 } }) })
      .mockResolvedValue({ data: payload({ pagination: { page: 2, per_page: 20, total: 25, last_page: 2 } }) })
    renderSection('/dashboard/programs-manager?att_page=5&att_focus=pending')

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('att_page=2'))
    expect(screen.getByTestId('location')).toHaveTextContent('att_focus=pending')
    expect(await screen.findByText(/صفحة 2 من 2/)).toBeInTheDocument()
    expect(get).toHaveBeenCalledTimes(2)
    expect(lastParams()).toEqual({ focus: 'pending', page: 2 })
    expect(screen.queryByText('لا توجد برامج في هذه الفترة')).toBeNull()
  })

  it('a page past the end of an empty result goes back to page 1', async () => {
    get.mockResolvedValue({ data: payload({ programs: [], pagination: { page: 3, per_page: 20, total: 0, last_page: 1 } }) })
    renderSection('/dashboard/programs-manager?att_page=3')
    expect(await screen.findByText('لا توجد برامج في هذه الفترة')).toBeInTheDocument()
    expect(screen.getByTestId('location')).not.toHaveTextContent('att_page')
    expect(get).toHaveBeenCalledTimes(2)
  })
})
