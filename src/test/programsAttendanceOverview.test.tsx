import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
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

function renderSection(initial = '/dashboard/programs-manager') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <ProgramsAttendanceOverview />
      <LocationProbe />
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

  it('orders meetings by sequence', () => {
    const n = normalizeProgramsAttendanceOverview(payload())
    expect(n.programs[1].meetings.map((m) => m.sequence)).toEqual([1, 2])
  })
})

describe('filters ↔ query', () => {
  it('maps filters to API params, leaving empty ones out', () => {
    expect(overviewFiltersToParams(EMPTY_OVERVIEW_FILTERS)).toEqual({})
    expect(overviewFiltersToParams({ from: '2026-12-01', to: '2026-12-31', programType: 'course', instructorId: 3, page: 2 }))
      .toEqual({ from: '2026-12-01', to: '2026-12-31', program_type: 'course', instructor_id: 3, page: 2 })
    expect(overviewFiltersToParams({ ...EMPTY_OVERVIEW_FILTERS, from: '1/12/2026' })).toEqual({})
  })

  it('reads the URL strictly and round-trips it', () => {
    const f = filtersFromSearchParams(new URLSearchParams('att_from=2026-12-31&att_to=2026-12-01&att_type=bogus&att_instructor=3.5&att_page=-1'))
    expect(f).toEqual({ from: '2026-12-01', to: '2026-12-31', programType: null, instructorId: null, page: 1 })
    expect(filtersFromSearchParams(new URLSearchParams('att_from=2026-02-31')).from).toBeNull()

    const sp = writeFiltersToSearchParams(new URLSearchParams('keep=1'), { from: '2026-12-01', to: null, programType: 'workshop', instructorId: 4, page: 3 }, 'pending')
    expect(sp.get('keep')).toBe('1')
    expect(filtersFromSearchParams(sp)).toEqual({ from: '2026-12-01', to: null, programType: 'workshop', instructorId: 4, page: 3 })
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

  it('a totals tile narrows the list (sheets pending → only programs with pending sheets)', async () => {
    get.mockResolvedValue({ data: payload() })
    renderSection()
    await screen.findByTestId('program-row-7')
    fireEvent.click(screen.getByTestId('tile-pending'))
    await waitFor(() => expect(screen.queryByTestId('program-row-7')).toBeNull())
    expect(screen.getByTestId('program-row-8')).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('att_focus=pending')
    fireEvent.click(screen.getByRole('button', { name: 'عرض الكل' }))
    expect(await screen.findByTestId('program-row-7')).toBeInTheDocument()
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

  it('changing att_focus (a totals tile) sends no new request', async () => {
    get.mockResolvedValue({ data: payload() })
    renderSection('/dashboard/programs-manager?att_type=course&other=1')
    await screen.findByTestId('program-row-8')
    expect(get).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByTestId('tile-pending'))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('att_focus=pending'))
    fireEvent.click(screen.getByTestId('tile-absences'))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('att_focus=absences'))
    fireEvent.click(screen.getByRole('button', { name: 'عرض الكل' }))
    await waitFor(() => expect(screen.getByTestId('location')).not.toHaveTextContent('att_focus'))
    expect(get).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('location')).toHaveTextContent('other=1')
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
    expect(lastParams()).toEqual({ page: 2 })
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
