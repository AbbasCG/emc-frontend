import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import InstructorAssignedCoursesPage from '@/pages/lms/instructor/InstructorAssignedCoursesPage'
import InstructorAttendancePage from '@/pages/lms/instructor/InstructorAttendancePage'
import InstructorProgramAttendancePage from '@/pages/lms/instructor/InstructorProgramAttendancePage'
import apiClient from '@/api/axios'
import * as instructorApi from '@/api/instructorApi'
import { isOneSessionWorkshop } from '@/utils/instructorProgramKind'
import type { TeachingCourseLms } from '@/types/lms'

/**
 * Instructor side of the program journey: a one-session workshop has no attendance action, a course opens its own meeting sheets, and a
 * server refusal (WORKSHOP_ATTENDANCE_RESTRICTED) is turned into a clear message with a way back, never a crash or an empty roster.
 */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))
vi.mock('@/api/instructorApi', async (importActual) => {
  const actual = await importActual<typeof import('@/api/instructorApi')>()

  return { ...actual, fetchInstructorCourses: vi.fn(), fetchInstructorSessions: vi.fn(), putInstructorAttendance: vi.fn() }
})
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { name: 'م. سارة' } }) }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn(), info: vi.fn() } }))

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>
const fetchCourses = instructorApi.fetchInstructorCourses as unknown as ReturnType<typeof vi.fn>
const fetchSessions = instructorApi.fetchInstructorSessions as unknown as ReturnType<typeof vi.fn>

const failed = (status: number, data: unknown = {}) => Object.assign(new Error('failed'), { response: { status, data } })

function course(id: number, extra: Partial<TeachingCourseLms>): TeachingCourseLms {
  return { id, title: `برنامج ${id}`, status: 'published', start_date: '2026-12-20', end_date: '2026-12-20', enrolled_students_count: 3, ...extra }
}

beforeEach(() => {
  get.mockReset()
  fetchCourses.mockReset()
  fetchSessions.mockReset()
})

describe('isOneSessionWorkshop', () => {
  it('mirrors the server rule: one-session types and formats, not a bare «workshop»', () => {
    expect(isOneSessionWorkshop({ program_type: 'one_session' })).toBe(true)
    expect(isOneSessionWorkshop({ program_type: 'workshop_one_session' })).toBe(true)
    expect(isOneSessionWorkshop({ program_type: 'workshop', session_format: 'workshop_single_session' })).toBe(true)
    expect(isOneSessionWorkshop({ session_format: 'لقاء واحد' })).toBe(true)
    expect(isOneSessionWorkshop({ program_type: 'course' })).toBe(false)
    expect(isOneSessionWorkshop({})).toBe(false)
    // a workshop that says it has several meetings is not a one-session workshop
    expect(isOneSessionWorkshop({ program_type: 'workshop', session_format: 'weekly', sessions_count: 4 })).toBe(false)
    expect(isOneSessionWorkshop({ program_type: 'workshop', sessions_count: 4 })).toBe(false)
  })
})

describe('InstructorAssignedCoursesPage', () => {
  it('hides «الحضور» on a one-session workshop and links a course to its own attendance page', async () => {
    fetchCourses.mockResolvedValue([course(1, { program_type: 'one_session' }), course(2, { program_type: 'course' }), course(3, { program_type: 'workshop', session_format: 'workshop_single_session' })])
    const { container } = render(
      <MemoryRouter>
        <InstructorAssignedCoursesPage />
      </MemoryRouter>,
    )

    await screen.findByText('برنامج 2')
    // the course: the new per-meeting sheet
    expect(container.querySelector('a[href="/dashboard/instructor/programs/2/attendance"]')).not.toBeNull()
    // the workshops: no attendance action of any kind (the new page nor the legacy one)
    for (const id of [1, 3]) {
      expect(container.querySelector(`a[href="/dashboard/instructor/programs/${id}/attendance"]`)).toBeNull()
      expect(container.querySelector(`a[href="/dashboard/instructor/attendance?course_id=${id}"]`)).toBeNull()
    }
    // the other actions of a workshop are untouched
    expect(container.querySelector('a[href="/dashboard/instructor/courses/1/students"]')).not.toBeNull()
  })
})

describe('InstructorAssignedCoursesPage — the server verdict', () => {
  it('attendance_allowed:false / program_kind:workshop hides «الحضور» even for a multi-session workshop; a course keeps it', async () => {
    fetchCourses.mockResolvedValue([
      course(1, { program_kind: 'workshop', attendance_allowed: false, sessions_count: 4 }),
      course(2, { program_kind: 'course', attendance_allowed: true }),
      course(3, { program_kind: 'workshop' }),
    ])
    const { container } = render(<MemoryRouter><InstructorAssignedCoursesPage /></MemoryRouter>)

    await screen.findByText('برنامج 2')
    expect(container.querySelector('a[href="/dashboard/instructor/programs/2/attendance"]')).not.toBeNull()
    for (const id of [1, 3]) expect(container.querySelector(`a[href="/dashboard/instructor/programs/${id}/attendance"]`)).toBeNull()
    // the quick-action shortcut stays: this instructor teaches a course
    expect(container.querySelector('a[href="/dashboard/instructor/attendance"]')).not.toBeNull()
  })

  it('an instructor who teaches only workshops gets no attendance shortcut and no attendance action at all', async () => {
    fetchCourses.mockResolvedValue([course(1, { program_kind: 'workshop', attendance_allowed: false }), course(3, { program_type: 'one_session' })])
    const { container } = render(<MemoryRouter><InstructorAssignedCoursesPage /></MemoryRouter>)

    await screen.findByText('برنامج 1')
    expect(container.querySelector('a[href^="/dashboard/instructor/attendance"]')).toBeNull()
    expect(container.querySelector('a[href*="/attendance"]')).toBeNull()
    expect(container.querySelector('a[href="/dashboard/instructor/sessions"]')).not.toBeNull()
  })
})

describe('legacy InstructorAttendancePage', () => {
  it('shows the workshop message and a back link when the roster is refused with WORKSHOP_ATTENDANCE_RESTRICTED', async () => {
    fetchSessions.mockResolvedValue([{ id: 5, course_id: 3, course_name: 'ورشة', title: 'اللقاء', starts_at: '2026-12-20T17:30:00Z' }])
    get.mockRejectedValue(failed(403, { code: 'WORKSHOP_ATTENDANCE_RESTRICTED', message: 'forbidden' }))
    render(
      <MemoryRouter initialEntries={['/dashboard/instructor/attendance?session_id=5']}>
        <InstructorAttendancePage />
      </MemoryRouter>,
    )

    const panel = await screen.findByTestId('workshop-attendance-restricted')
    expect(panel).toHaveTextContent('تسجيل الحضور للورشة من مدير البرامج')
    expect(screen.getByRole('link', { name: 'العودة إلى دوراتي' })).toHaveAttribute('href', '/dashboard/instructor/courses')
    // no roster, no crash
    expect(screen.queryByText('لا يوجد طلاب مسجّلون في هذه الدورة')).not.toBeInTheDocument()
  })

  it('still shows an ordinary empty roster for any other failure', async () => {
    fetchSessions.mockResolvedValue([{ id: 5, course_id: 3, course_name: 'دورة', title: 'اللقاء', starts_at: '2026-12-20T17:30:00Z' }])
    get.mockRejectedValue(failed(500))
    render(
      <MemoryRouter initialEntries={['/dashboard/instructor/attendance?session_id=5']}>
        <InstructorAttendancePage />
      </MemoryRouter>,
    )

    await waitFor(() => expect(get).toHaveBeenCalled())
    expect(await screen.findByText('لا يوجد طلاب مسجّلون في هذه الدورة')).toBeInTheDocument()
    expect(screen.queryByTestId('workshop-attendance-restricted')).not.toBeInTheDocument()
  })
})

describe('legacy InstructorAttendancePage — a stale deep link to a workshop', () => {
  const renderAt = (url: string) => render(<MemoryRouter initialEntries={[url]}><InstructorAttendancePage /></MemoryRouter>)
  const rosterCalls = () => get.mock.calls.filter(([u]) => String(u).startsWith('/instructor/attendance/'))

  it('?session_id= of a workshop session (server verdict on the row): the restricted panel, no roster request', async () => {
    fetchCourses.mockResolvedValue([])
    fetchSessions.mockResolvedValue([{ id: 5, course_id: 3, course_name: 'ورشة', title: 'اللقاء', starts_at: '2026-12-20T17:30:00Z', attendance_allowed: false, program_kind: 'workshop' }])
    renderAt('/dashboard/instructor/attendance?session_id=5')

    expect(await screen.findByTestId('workshop-attendance-restricted')).toHaveTextContent('تسجيل الحضور للورشة من مدير البرامج')
    expect(screen.getByRole('link', { name: 'العودة إلى دوراتي' })).toHaveAttribute('href', '/dashboard/instructor/courses')
    expect(rosterCalls()).toHaveLength(0)
  })

  it('?course_id= of a workshop that only the courses list identifies (old payload): the restricted panel', async () => {
    fetchCourses.mockResolvedValue([course(3, { program_type: 'one_session' })])
    fetchSessions.mockResolvedValue([])
    renderAt('/dashboard/instructor/attendance?course_id=3')

    expect(await screen.findByTestId('workshop-attendance-restricted')).toBeInTheDocument()
    expect(rosterCalls()).toHaveLength(0)
  })

  it('a sessions list refused with WORKSHOP_ATTENDANCE_RESTRICTED is the same panel, not a blank page', async () => {
    fetchCourses.mockResolvedValue([])
    fetchSessions.mockRejectedValue(failed(403, { code: 'WORKSHOP_ATTENDANCE_RESTRICTED' }))
    renderAt('/dashboard/instructor/attendance?course_id=3')

    expect(await screen.findByTestId('workshop-attendance-restricted')).toBeInTheDocument()
  })

  it('the pickers never offer a workshop session, and a course session still opens its roster', async () => {
    fetchCourses.mockResolvedValue([course(8, { program_type: 'course' })])
    fetchSessions.mockResolvedValue([
      { id: 5, course_id: 3, course_name: 'ورشة التسويق', title: 'لقاء', starts_at: '2026-12-20T17:30:00Z', attendance_allowed: false },
      { id: 6, course_id: 8, course_name: 'دورة التصميم', title: 'لقاء', starts_at: '2026-12-21T17:30:00Z', attendance_allowed: true },
    ])
    get.mockResolvedValue({ data: { data: { rows: [], is_locked: false } } })
    renderAt('/dashboard/instructor/attendance?session_id=6')

    await waitFor(() => expect(screen.getByRole('option', { name: /دورة التصميم/ })).toBeInTheDocument())
    expect(screen.queryByRole('option', { name: /ورشة التسويق/ })).not.toBeInTheDocument()
    expect(screen.queryByTestId('workshop-attendance-restricted')).not.toBeInTheDocument()
    await waitFor(() => expect(rosterCalls()).toHaveLength(1))
  })
})

describe('fetchInstructorAttendanceSession', () => {
  it('rethrows only the workshop refusal; every other failure keeps returning the empty unlocked result', async () => {
    const actual = await vi.importActual<typeof import('@/api/instructorApi')>('@/api/instructorApi')
    get.mockRejectedValueOnce(failed(403, { code: 'WORKSHOP_ATTENDANCE_RESTRICTED' }))
    await expect(actual.fetchInstructorAttendanceSession(5)).rejects.toMatchObject({ response: { status: 403 } })

    get.mockRejectedValueOnce(failed(403, { code: 'SOMETHING_ELSE' }))
    await expect(actual.fetchInstructorAttendanceSession(5)).resolves.toMatchObject({ rows: [], is_locked: false })
  })
})

describe('InstructorProgramAttendancePage', () => {
  const OCC = { id: 11, code: 'AB12CD', sequence: 1, title: null, starts_at_utc: '2099-12-20T17:30:00Z', ends_at_utc: '2099-12-20T19:00:00Z', schedule_timezone: 'Europe/Amsterdam', status: 'scheduled', revision: 0, counts: { registered: 2, tried_join: 1, confirmed: 0 }, sheet_status: 'draft' }

  function renderPage() {
    return render(
      <MemoryRouter initialEntries={['/dashboard/instructor/programs/7/attendance']}>
        <Routes>
          <Route path="/dashboard/instructor/programs/:courseId/attendance" element={<InstructorProgramAttendancePage />} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it('is bound to the instructor endpoints and cannot edit after approval', async () => {
    get.mockImplementation((url: string) => {
      if (url === '/instructor/programs/7/occurrences') return Promise.resolve({ data: { data: { course: { id: 7, title: 'دورة التصميم' }, occurrences: [OCC], unique_attended: 0 } } })
      if (url === '/instructor/programs/7/occurrences/11/attendance') {
        return Promise.resolve({
          data: {
            data: {
              occurrence: OCC,
              mode: 'manual',
              kind: 'course',
              can_edit: false,
              can_save: false,
              meeting_state: 'ended',
              sheet: { status: 'approved', confirmed: true, approved_at: '2099-12-20T20:00:00Z', approved_by: { id: 9, name: 'المدير' } },
              groups: { registered: [1], tried_join: [], confirmed: [] },
              rows: [{ user_id: 1, name: 'أحمد', registration_status: 'registered', join_attempt: null, attendance: null }],
              summary: { registered: 1, tried_join: 0, confirmed: 0 },
            },
          },
        })
      }

      return Promise.reject(new Error(`unexpected GET ${url}`))
    })
    renderPage()

    expect(await screen.findByRole('heading', { level: 1, name: 'دورة التصميم' })).toBeInTheDocument()
    expect(await screen.findByTestId('attendance-sheet')).toBeInTheDocument()
    expect(get).toHaveBeenCalledWith('/instructor/programs/7/occurrences/11/attendance', expect.anything())
    // confirmed: read-only for the instructor (no «حاضر» / «غائب», no save)
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.queryByTestId('save-sheet')).not.toBeInTheDocument()
    expect(screen.getByTestId('confirmed-info')).toHaveTextContent('محفوظ ومؤكد · بواسطة المدير')
    expect(screen.getByTestId('locked-note')).toBeInTheDocument()
    expect(get).not.toHaveBeenCalledWith(expect.stringContaining('/admin/'), expect.anything())
  })

  it('turns a 403 WORKSHOP_ATTENDANCE_RESTRICTED on the meetings list into a clear message with a back link', async () => {
    get.mockRejectedValue(failed(403, { code: 'WORKSHOP_ATTENDANCE_RESTRICTED' }))
    renderPage()

    const panel = await screen.findByTestId('attendance-denied')
    expect(panel).toHaveTextContent('تسجيل الحضور للورشة من مدير البرامج')
    expect(screen.getByRole('link', { name: 'العودة إلى دوراتي' })).toHaveAttribute('href', '/dashboard/instructor/courses')
  })

  it('reads attendance_restricted: true on the meetings list (even on a 200) as the same notice, with no sheet and no controls', async () => {
    get.mockResolvedValue({ data: { data: { course: { id: 7, title: 'ورشة' }, attendance_restricted: true, occurrences: [OCC], unique_attended: 0 } } })
    renderPage()

    const panel = await screen.findByTestId('attendance-denied')
    expect(panel).toHaveTextContent('تسجيل الحضور للورشة من مدير البرامج')
    expect(screen.queryByTestId('attendance-sheet')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /كشف الجلسات التقليدي/ })).not.toBeInTheDocument()
  })

  it('reads the 403 body flag attendance_restricted even without a code', async () => {
    get.mockRejectedValue(failed(403, { attendance_restricted: true }))
    renderPage()

    expect(await screen.findByTestId('attendance-denied')).toHaveAttribute('data-code', 'WORKSHOP_ATTENDANCE_RESTRICTED')
  })

  it('turns a plain 403 (another instructor\'s course) into the course message', async () => {
    get.mockRejectedValue(failed(403, { message: 'Forbidden' }))
    renderPage()

    expect(await screen.findByTestId('attendance-denied')).toHaveAttribute('data-code', 'FORBIDDEN')
  })

  it('offers the traditional session sheet when the course has no meetings yet', async () => {
    get.mockResolvedValue({ data: { data: { course: { id: 7, title: 'دورة قديمة' }, occurrences: [] } } })
    renderPage()

    expect(await screen.findByText('لا يوجد لقاء محدّد بعد، فلا كشف حضور.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /كشف الجلسات التقليدي/ })).toHaveAttribute('href', '/dashboard/instructor/attendance?course_id=7')
  })
})
