import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import InstructorAttendancePage from '@/pages/lms/instructor/InstructorAttendancePage'
import apiClient from '@/api/axios'
import * as instructorApi from '@/api/instructorApi'
import toast from '@/lib/toast'

/**
 * The OLD instructor attendance screen on a program-journey COURSE meeting: only «حاضر» / «غائب» (the server's `allowed_statuses`, or the
 * same by default when the hint marks a journey meeting); a legacy «متأخر» / «معذور» is shown read-only and must be changed before saving.
 */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))
vi.mock('@/api/instructorApi', async (importActual) => {
  const actual = await importActual<typeof import('@/api/instructorApi')>()

  return { ...actual, fetchInstructorCourses: vi.fn(), fetchInstructorSessions: vi.fn(), putInstructorAttendance: vi.fn() }
})
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn(), info: vi.fn() } }))

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>
const fetchCourses = instructorApi.fetchInstructorCourses as unknown as ReturnType<typeof vi.fn>
const fetchSessions = instructorApi.fetchInstructorSessions as unknown as ReturnType<typeof vi.fn>
const put = instructorApi.putInstructorAttendance as unknown as ReturnType<typeof vi.fn>

const SHEET = { occurrence_id: 11, course_id: 7, kind: 'course', status: 'draft', legacy_locked: false, can_approve: true, approver: 'instructor' }

function serve(programSheet: unknown, records: Array<Record<string, unknown>>) {
  get.mockResolvedValue({ data: { data: { is_locked: false, locked_at: null, locked_by: null, records, program_sheet: programSheet } } })
}

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/dashboard/instructor/attendance?session_id=5']}>
      <InstructorAttendancePage />
    </MemoryRouter>,
  )

/** Status button labels shown for one student (the desktop table and the mobile cards both render; the first set is enough). */
function statusButtons(): string[] {
  return screen
    .getAllByRole('button')
    .map((b) => b.textContent ?? '')
    .filter((t) => ['حاضر', 'غائب', 'متأخر', 'معذور'].includes(t))
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchCourses.mockResolvedValue([])
  fetchSessions.mockResolvedValue([{ id: 5, course_id: 7, course_name: 'دورة التصميم', title: 'اللقاء', starts_at: '2026-12-20T17:30:00Z', attendance_allowed: true }])
})

describe('allowedAttendanceStatuses / normalizer', () => {
  it('reads allowed_statuses strictly and falls back to present / absent on any journey meeting', () => {
    const n = instructorApi.normalizeAttendanceProgramSheet
    expect(n({ ...SHEET, allowed_statuses: ['present', 'absent'] })?.allowed_statuses).toEqual(['present', 'absent'])
    expect(n({ ...SHEET, allowed_statuses: ['absent', 'bogus', 'present'] })?.allowed_statuses).toEqual(['present', 'absent'])
    expect(n({ ...SHEET, allowed_statuses: 'present' })?.allowed_statuses).toBeNull()
    expect(n(SHEET)).not.toHaveProperty('allowed_statuses')

    const allowed = instructorApi.allowedAttendanceStatuses
    expect(allowed(null)).toBeNull()
    expect(allowed(n(SHEET))).toEqual(['present', 'absent'])
    expect(allowed(n({ ...SHEET, allowed_statuses: null }))).toEqual(['present', 'absent'])
    expect(allowed(n({ ...SHEET, allowed_statuses: ['present', 'absent', 'late'] }))).toEqual(['present', 'absent', 'late'])
  })
})

describe('legacy InstructorAttendancePage on a journey course meeting', () => {
  it('offers only «حاضر» / «غائب», with no late / excused legend or filter option', async () => {
    serve({ ...SHEET, allowed_statuses: ['present', 'absent'] }, [
      { student_id: 1, student_name: 'أحمد', status: 'present' },
      { student_id: 2, student_name: 'ليلى', status: null },
    ])
    renderPage()

    await screen.findAllByText('أحمد')
    expect(new Set(statusButtons())).toEqual(new Set(['حاضر', 'غائب']))
    expect(screen.queryByRole('option', { name: 'متأخر' })).not.toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'معذور' })).not.toBeInTheDocument()
    expect(screen.getByText('حاضر: 1')).toBeInTheDocument()
    expect(screen.queryByTestId('hidden-status-chip')).not.toBeInTheDocument()
  })

  it('hides late / excused even when the hint sends no list, and keeps all four on a non-journey meeting', async () => {
    serve(SHEET, [{ student_id: 1, student_name: 'أحمد', status: null }])
    const { unmount } = renderPage()
    await screen.findAllByText('أحمد')
    expect(new Set(statusButtons())).toEqual(new Set(['حاضر', 'غائب']))
    unmount()

    serve(null, [{ student_id: 1, student_name: 'أحمد', status: null }])
    renderPage()
    await screen.findAllByText('أحمد')
    expect(new Set(statusButtons())).toEqual(new Set(['حاضر', 'غائب', 'متأخر', 'معذور']))
  })

  it('a legacy «متأخر» is shown read-only and blocks the save until it is changed to present / absent', async () => {
    serve({ ...SHEET, allowed_statuses: ['present', 'absent'] }, [
      { student_id: 1, student_name: 'أحمد', status: 'late' },
      { student_id: 2, student_name: 'ليلى', status: 'present' },
    ])
    put.mockResolvedValue({ locked: false })
    const user = userEvent.setup()
    renderPage()

    await screen.findAllByText('أحمد')
    expect(screen.getAllByTestId('hidden-status-note')[0]).toHaveTextContent('الحالة المحفوظة «متأخر» لم تعد متاحة')
    expect(screen.getByTestId('hidden-status-chip')).toHaveTextContent('تحتاج تعديل الحالة: 1')
    expect(screen.queryByText(/متأخر:/)).not.toBeInTheDocument()

    const saveBar = screen.getAllByRole('button', { name: /حفظ الحضور|حفظ التغييرات/ })[0]
    await user.click(saveBar)
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('غيّرها إلى «حاضر» أو «غائب» قبل الحفظ'))
    expect(put).not.toHaveBeenCalled()

    // change it: the first «غائب» button belongs to أحمد (rows are rendered in order)
    const absentButtons = screen.getAllByRole('button', { name: 'غائب' })
    await user.click(absentButtons[0])
    expect(screen.queryByTestId('hidden-status-chip')).not.toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: /حفظ التغييرات|حفظ الحضور/ })[0])
    await waitFor(() => expect(put).toHaveBeenCalledWith(5, [
      { student_id: 1, status: 'absent', notes: null },
      { student_id: 2, status: 'present', notes: null },
    ]))
  })

  it('maps INVALID_STATUS and INCOMPLETE_SHEET to clear Arabic messages', async () => {
    serve({ ...SHEET, allowed_statuses: ['present', 'absent'] }, [{ student_id: 1, student_name: 'أحمد', status: 'present' }])
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByText('أحمد')

    put.mockRejectedValueOnce(Object.assign(new Error('x'), { response: { status: 422, data: { code: 'INVALID_STATUS' } } }))
    await user.click(screen.getAllByRole('button', { name: /حفظ الحضور|حفظ التغييرات/ })[0])
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('«حاضر» أو «غائب» فقط')))

    put.mockRejectedValueOnce(Object.assign(new Error('x'), { response: { status: 422, data: { code: 'INCOMPLETE_SHEET', missing_user_ids: [2] } } }))
    await user.click(screen.getAllByRole('button', { name: /حفظ الحضور|حفظ التغييرات/ })[0])
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('قبل تحديد حالة كل مشارك')))
    expect(within(document.body).queryByText('تعذّر الحفظ تحقق من صلاحياتك أو نقطة النهاية على الخادم.')).not.toBeInTheDocument()
  })
})
