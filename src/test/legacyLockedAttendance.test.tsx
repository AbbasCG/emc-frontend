import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import AttendanceSheet, { type AttendanceDraft } from '@/components/programs/details/AttendanceSheet'
import AttendancePanel, { type AttendanceDrafts } from '@/components/programs/details/AttendancePanel'
import { parseOccurrenceParam } from '@/components/programs/details/detailsFormat'
import InstructorAttendancePage from '@/pages/lms/instructor/InstructorAttendancePage'
import apiClient from '@/api/axios'
import * as instructorApi from '@/api/instructorApi'
import { normalizeAdminOccurrence, normalizeAttendanceSheet, type AttendanceAdapter, type AttendanceSheetData } from '@/api/programAdminApi'

/**
 * A meeting the OLD instructor screen saved and locked before it joined the program journey: the new sheet is still a draft that needs
 * «اعتماد الكشف», its rows are no longer the instructor's to change (423 ATTENDANCE_LOCKED), and the old screen points to where it is approved.
 */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))
vi.mock('@/api/instructorApi', async (importActual) => {
  const actual = await importActual<typeof import('@/api/instructorApi')>()

  return { ...actual, fetchInstructorCourses: vi.fn(), fetchInstructorSessions: vi.fn(), putInstructorAttendance: vi.fn() }
})
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn(), info: vi.fn() } }))

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})

const OCC_RAW = {
  id: 11,
  code: 'AB12CD',
  sequence: 1,
  title: null,
  starts_at_utc: '2026-12-20T17:30:00Z',
  ends_at_utc: '2026-12-20T19:00:00Z',
  schedule_timezone: 'Europe/Amsterdam',
  status: 'scheduled',
  revision: 0,
}
const occurrence = normalizeAdminOccurrence(OCC_RAW)!

function sheet(rawSheet: Record<string, unknown>): AttendanceSheetData {
  return normalizeAttendanceSheet({
    data: {
      occurrence: OCC_RAW,
      mode: 'manual',
      kind: 'course',
      can_edit: true,
      can_save: true,
      meeting_state: 'ended',
      sheet: rawSheet,
      groups: { registered: [1], tried_join: [], confirmed: [] },
      rows: [{ user_id: 1, name: 'أحمد', registration_status: 'registered', join_attempt: null, attendance: { status: 'absent', source: 'sheet' } }],
      summary: { registered: 1, tried_join: 0, confirmed: 0 },
    },
  })
}

function adapterFor(data: AttendanceSheetData): AttendanceAdapter {
  return { load: vi.fn().mockResolvedValue(data), save: vi.fn().mockResolvedValue(data), approve: vi.fn().mockResolvedValue(data) }
}

function renderSheet(adapter: AttendanceAdapter, props: Partial<React.ComponentProps<typeof AttendanceSheet>> = {}) {
  return render(
    <MemoryRouter>
      <AttendanceSheet adapter={adapter} occurrence={occurrence} canApprove {...props} />
    </MemoryRouter>,
  )
}

describe('normalizeAttendanceSheet: legacy_locked', () => {
  it('maps legacy_locked only when it is literally true', () => {
    expect(sheet({ status: 'draft', legacy_locked: true }).sheet.legacyLocked).toBe(true)
    expect(sheet({ status: 'draft', legacy_locked: false }).sheet.legacyLocked).toBe(false)
    expect(sheet({ status: 'draft', legacy_locked: 'true' }).sheet.legacyLocked).toBe(false)
    expect(sheet({ status: 'draft' }).sheet.legacyLocked).toBe(false)
    expect(normalizeAttendanceSheet({}).sheet.legacyLocked).toBe(false)
  })
})

const radio = (name: 'حاضر' | 'غائب') => within(screen.getByTestId('att-card-1')).getByRole('radio', { name })

describe('AttendanceSheet: a course sheet locked by the legacy screen', () => {
  it('a non-manager who may approve: the note, read-only cards with the saved status, no save, and an ENABLED «تأكيد الكشف المحفوظ»', async () => {
    const adapter = adapterFor(sheet({ status: 'draft', legacy_locked: true }))
    const user = userEvent.setup()
    renderSheet(adapter, { isManager: false, canApprove: true })

    const note = await screen.findByTestId('legacy-locked-note')
    expect(note).toHaveAttribute('role', 'status')
    expect(note).toHaveTextContent('حُفظ هذا الكشف من شاشة الحضور القديمة وقُفل. راجع الحالات ثم أكّده.')
    expect(note).toHaveTextContent('تعديل الحالات متاح لفريق البرامج فقط.')
    expect(screen.queryByTestId('locked-note')).not.toBeInTheDocument()

    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(within(screen.getByTestId('att-card-1')).getByTestId('state-badge')).toHaveTextContent('غائب')
    expect(screen.queryByRole('button', { name: 'تسجيل حضور مباشر' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('save-sheet')).not.toBeInTheDocument()

    const confirm = screen.getByRole('button', { name: 'تأكيد الكشف المحفوظ' })
    expect(confirm).toBeEnabled()
    await user.click(confirm)
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'تأكيد الكشف' }))
    expect(adapter.approve).toHaveBeenCalledWith(11)
    expect(adapter.save).not.toHaveBeenCalled()
  })

  it('a stale unsaved choice kept by the parent does not hold the confirmation back', async () => {
    renderSheet(adapterFor(sheet({ status: 'draft', legacy_locked: true })), { isManager: false, draft: { 1: 'present' }, onDraftChange: vi.fn() })

    expect(await screen.findByRole('button', { name: 'تأكيد الكشف المحفوظ' })).toBeEnabled()
    expect(screen.queryByText('تغييرات غير محفوظة')).not.toBeInTheDocument()
  })

  it('a non-manager without canApprove sees the note and read-only cards, with no actions at all', async () => {
    renderSheet(adapterFor(sheet({ status: 'draft', legacy_locked: true })), { isManager: false, canApprove: false })

    const note = await screen.findByTestId('legacy-locked-note')
    expect(note).toHaveTextContent('بانتظار تأكيده من المخوّلين.')
    expect(note).not.toHaveTextContent('راجع الحالات ثم أكّده.')
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.queryByTestId('save-sheet')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'تأكيد الكشف المحفوظ' })).not.toBeInTheDocument()
  })

  it('a manager keeps editing, and is not told that editing is for the programs team', async () => {
    renderSheet(adapterFor(sheet({ status: 'draft', legacy_locked: true })), { isManager: true })

    const note = await screen.findByTestId('legacy-locked-note')
    expect(note).toHaveTextContent('راجع الحالات ثم أكّده.')
    expect(note).not.toHaveTextContent('تعديل الحالات متاح لفريق البرامج فقط.')
    expect(radio('حاضر')).toBeEnabled()
    expect(screen.getByTestId('save-sheet')).toHaveTextContent('حفظ الكشف')
  })

  it('no note once the sheet is confirmed, and none for an ordinary draft', async () => {
    const { unmount } = renderSheet(adapterFor(sheet({ status: 'approved', legacy_locked: true })), { isManager: false })
    expect(await screen.findByTestId('locked-note')).toBeInTheDocument()
    expect(screen.queryByTestId('legacy-locked-note')).not.toBeInTheDocument()
    unmount()

    renderSheet(adapterFor(sheet({ status: 'draft' })), { isManager: false })
    await screen.findByTestId('attendance-sheet')
    expect(screen.queryByTestId('legacy-locked-note')).not.toBeInTheDocument()
    expect(radio('حاضر')).toBeEnabled()
  })
})

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>
const fetchCourses = instructorApi.fetchInstructorCourses as unknown as ReturnType<typeof vi.fn>
const fetchSessions = instructorApi.fetchInstructorSessions as unknown as ReturnType<typeof vi.fn>

describe('legacy InstructorAttendancePage: the lock banner points to the program sheet', () => {
  beforeEach(() => {
    get.mockReset()
    fetchCourses.mockReset().mockResolvedValue([])
    fetchSessions.mockReset().mockResolvedValue([{ id: 5, course_id: 7, course_name: 'دورة التصميم', title: 'اللقاء', starts_at: '2026-12-20T17:30:00Z', attendance_allowed: true }])
  })

  function serve(programSheet: unknown) {
    get.mockResolvedValue({
      data: {
        data: {
          is_locked: true,
          locked_at: '2026-12-20T19:00:00Z',
          locked_by: 'م. سارة',
          records: [{ student_id: 1, student_name: 'أحمد', status: 'present' }],
          program_sheet: programSheet,
        },
      },
    })
  }

  const renderPage = () =>
    render(
      <MemoryRouter initialEntries={['/dashboard/instructor/attendance?session_id=5']}>
        <InstructorAttendancePage />
      </MemoryRouter>,
    )

  it('can_approve on a course draft: «مراجعة الكشف واعتماده» to the instructor program attendance page', async () => {
    serve({ occurrence_id: 11, course_id: 7, kind: 'course', status: 'draft', legacy_locked: true, can_approve: true })
    renderPage()

    const banner = await screen.findByTestId('legacy-lock-banner')
    expect(banner).toHaveTextContent('تم حفظ الحضور ولا يمكن تعديله')
    expect(within(banner).getByRole('link', { name: 'مراجعة الكشف واعتماده' })).toHaveAttribute('href', '/dashboard/instructor/programs/7/attendance?occurrence=11')
    expect(screen.queryByText('يعتمد هذا الكشف فريق البرامج.')).not.toBeInTheDocument()
  })

  it('can_approve on a workshop draft (programs management): the program details «الحضور» tab', async () => {
    serve({ occurrence_id: 11, course_id: 7, kind: 'workshop', status: 'draft', legacy_locked: true, can_approve: true })
    renderPage()

    const banner = await screen.findByTestId('legacy-lock-banner')
    expect(within(banner).getByRole('link', { name: 'مراجعة الكشف واعتماده' })).toHaveAttribute('href', '/dashboard/admin/programs/7?tab=attendance&occurrence=11')
  })

  it('without can_approve: says the programs team approves it, with no link', async () => {
    serve({ occurrence_id: 11, course_id: 7, kind: 'workshop', status: 'draft', legacy_locked: true, can_approve: false })
    renderPage()

    const banner = await screen.findByTestId('legacy-lock-banner')
    expect(banner).toHaveTextContent('يعتمد هذا الكشف فريق البرامج.')
    expect(screen.queryByRole('link', { name: 'مراجعة الكشف واعتماده' })).not.toBeInTheDocument()
  })

  it('an approved program sheet, or none at all, adds nothing to the banner', async () => {
    serve({ occurrence_id: 11, course_id: 7, kind: 'course', status: 'approved', legacy_locked: false, can_approve: true })
    const { unmount } = renderPage()
    expect(await screen.findByTestId('legacy-lock-banner')).toHaveTextContent('تم حفظ الحضور ولا يمكن تعديله')
    expect(screen.queryByRole('link', { name: 'مراجعة الكشف واعتماده' })).not.toBeInTheDocument()
    expect(screen.queryByText('يعتمد هذا الكشف فريق البرامج.')).not.toBeInTheDocument()
    unmount()

    serve(null)
    renderPage()
    expect(await screen.findByTestId('legacy-lock-banner')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'مراجعة الكشف واعتماده' })).not.toBeInTheDocument()
    expect(screen.queryByText('يعتمد هذا الكشف فريق البرامج.')).not.toBeInTheDocument()
  })
})

describe('normalizeAttendanceProgramSheet', () => {
  it('keeps a well-formed program_sheet and drops a malformed one', () => {
    expect(instructorApi.normalizeAttendanceProgramSheet({ occurrence_id: '11', course_id: 7, kind: 'workshop', status: 'draft', legacy_locked: true, can_approve: true })).toEqual({
      occurrence_id: 11,
      course_id: 7,
      kind: 'workshop',
      status: 'draft',
      legacy_locked: true,
      can_approve: true,
    })
    expect(instructorApi.normalizeAttendanceProgramSheet({ course_id: 7 })).toBeNull()
    expect(instructorApi.normalizeAttendanceProgramSheet(null)).toBeNull()
  })
})

describe('review fixes: what is shown is what is confirmed', () => {
  it('read-only cards show the SAVED status, never the parent draft, and the stale draft is dropped', async () => {
    const onDraftChange = vi.fn()
    renderSheet(adapterFor(sheet({ status: 'draft', legacy_locked: true })), { isManager: false, draft: { 1: 'present' }, onDraftChange })

    const card = await screen.findByTestId('att-card-1')
    expect(card).toHaveAttribute('data-state', 'absent')
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    // the stale draft is dropped by a passive effect (useEffect) that runs AFTER the commit that shows the card: under load React can
    // flush it after findByTestId has already resolved, so wait for it instead of reading it in the same tick
    await waitFor(() => expect(onDraftChange).toHaveBeenCalledWith({}))
  })

  it('an editable card (a manager) still shows the unsaved choice', async () => {
    renderSheet(adapterFor(sheet({ status: 'draft', legacy_locked: true })), { isManager: true, draft: { 1: 'present' }, onDraftChange: vi.fn() })

    await screen.findByTestId('att-card-1')
    expect(radio('حاضر')).toBeChecked()
  })

  it('confirming what is saved (nothing changed, meeting over) empties that meeting draft', async () => {
    const user = userEvent.setup()
    const onDraftChange = vi.fn()
    const data = sheet({ status: 'draft' })
    const adapter: AttendanceAdapter = { load: vi.fn().mockResolvedValue(data), save: vi.fn(), approve: vi.fn().mockResolvedValue(data) }
    // a leftover entry equal to the saved status: not pending, so «حفظ الكشف» confirms what is saved
    renderSheet(adapter, { isManager: true, draft: { 1: 'absent' }, onDraftChange })

    await user.click(await screen.findByTestId('save-sheet'))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'حفظ الكشف' }))
    await waitFor(() => expect(adapter.approve).toHaveBeenCalledWith(11))
    expect(adapter.save).not.toHaveBeenCalled()
    await waitFor(() => expect(onDraftChange).toHaveBeenCalledWith({}))
  })

  it('in the panel, a legacy read-only meeting loses its «تغييرات غير محفوظة» mark', async () => {
    const occ12 = normalizeAdminOccurrence({ ...OCC_RAW, id: 12, code: 'AB12CE', sequence: 2 })!
    function Host() {
      const [drafts, setDrafts] = useState<AttendanceDrafts>({ 11: { 1: 'present' } as AttendanceDraft })

      return (
        <MemoryRouter>
          <AttendancePanel adapter={adapterFor(sheet({ status: 'draft', legacy_locked: true }))} occurrences={[occurrence, occ12]} canApprove isManager={false} drafts={drafts} onDraftsChange={setDrafts} initialOccurrenceId={11} />
        </MemoryRouter>
      )
    }
    render(<Host />)

    expect(await screen.findByTestId('att-card-1')).toHaveAttribute('data-state', 'absent')
    await waitFor(() => expect(screen.queryByTestId('pending-11')).not.toBeInTheDocument())
  })
})

describe('AttendancePanel: the meeting asked for by the link', () => {
  const far = (id: number, sequence: number) =>
    normalizeAdminOccurrence({ ...OCC_RAW, id, code: `AB12C${id}`, sequence, starts_at_utc: `2099-01-0${sequence}T17:30:00Z`, ends_at_utc: `2099-01-0${sequence}T19:00:00Z` })!
  const list = [far(11, 1), far(12, 2)]

  function renderPanel(initialOccurrenceId: number | null) {
    const adapter: AttendanceAdapter = { load: vi.fn().mockResolvedValue(sheet({ status: 'draft' })), save: vi.fn(), approve: vi.fn() }
    render(
      <MemoryRouter>
        <AttendancePanel adapter={adapter} occurrences={list} canApprove initialOccurrenceId={initialOccurrenceId} />
      </MemoryRouter>,
    )

    return adapter
  }

  it('opens the requested meeting when it is one of the list', async () => {
    const adapter = renderPanel(12)
    await screen.findByTestId('attendance-sheet')
    expect(adapter.load).toHaveBeenCalledWith(12)
    expect(adapter.load).not.toHaveBeenCalledWith(11)
    expect(within(screen.getByRole('list', { name: 'لقاءات الدورة' })).getByRole('button', { pressed: true })).toHaveTextContent('اللقاء 2')
  })

  it('ignores an id that is not in the list and falls back to the next meeting', async () => {
    const adapter = renderPanel(99)
    await screen.findByTestId('attendance-sheet')
    expect(adapter.load).toHaveBeenCalledWith(11)
    expect(within(screen.getByRole('list', { name: 'لقاءات الدورة' })).getByRole('button', { pressed: true })).toHaveTextContent('اللقاء 1')
  })

  it('parseOccurrenceParam accepts only a positive whole number', () => {
    expect(parseOccurrenceParam('12')).toBe(12)
    expect(parseOccurrenceParam(null)).toBeNull()
    expect(parseOccurrenceParam('')).toBeNull()
    expect(parseOccurrenceParam('0')).toBeNull()
    expect(parseOccurrenceParam('-3')).toBeNull()
    expect(parseOccurrenceParam('1.5')).toBeNull()
    expect(parseOccurrenceParam('12abc')).toBeNull()
    expect(parseOccurrenceParam('99999999999999999999')).toBeNull()
  })
})

describe('program_sheet: strict normalizing and approver routing', () => {
  const base = { occurrence_id: 11, course_id: 7, kind: 'course', status: 'draft', legacy_locked: true, can_approve: true }

  it('an unknown kind or status is dropped, not guessed', () => {
    expect(instructorApi.normalizeAttendanceProgramSheet({ ...base, kind: 'seminar' })).toBeNull()
    expect(instructorApi.normalizeAttendanceProgramSheet({ ...base, kind: undefined })).toBeNull()
    expect(instructorApi.normalizeAttendanceProgramSheet({ ...base, status: 'pending' })).toBeNull()
    expect(instructorApi.normalizeAttendanceProgramSheet({ ...base, status: undefined })).toBeNull()
  })

  it('approver: kept when known, null when unknown, left out when the server does not send it', () => {
    expect(instructorApi.normalizeAttendanceProgramSheet({ ...base, approver: 'manager' })?.approver).toBe('manager')
    expect(instructorApi.normalizeAttendanceProgramSheet({ ...base, approver: 'instructor' })?.approver).toBe('instructor')
    expect(instructorApi.normalizeAttendanceProgramSheet({ ...base, approver: 'admin' })?.approver).toBeNull()
    expect(instructorApi.normalizeAttendanceProgramSheet({ ...base, approver: null })?.approver).toBeNull()
    expect(instructorApi.normalizeAttendanceProgramSheet(base)).not.toHaveProperty('approver')
  })

  it('routes by approver, always on the meeting, and falls back to kind for an older server', () => {
    const href = (raw: Record<string, unknown>) => instructorApi.attendanceProgramSheetHref(instructorApi.normalizeAttendanceProgramSheet({ ...base, ...raw })!)

    // a course whose approver is programs management (e.g. an admin opening the legacy screen) goes to the admin details tab
    expect(href({ approver: 'manager' })).toBe('/dashboard/admin/programs/7?tab=attendance&occurrence=11')
    expect(href({ kind: 'workshop', approver: 'manager' })).toBe('/dashboard/admin/programs/7?tab=attendance&occurrence=11')
    expect(href({ approver: 'instructor' })).toBe('/dashboard/instructor/programs/7/attendance?occurrence=11')
    expect(href({})).toBe('/dashboard/instructor/programs/7/attendance?occurrence=11')
    expect(href({ kind: 'workshop' })).toBe('/dashboard/admin/programs/7?tab=attendance&occurrence=11')
    // nobody to route to: no link
    expect(href({ approver: null })).toBeNull()
    expect(href({ approver: 'instructor', can_approve: false })).toBeNull()
    expect(href({ approver: 'instructor', status: 'approved' })).toBeNull()
  })
})

describe('legacy InstructorAttendancePage: the hint follows the selected meeting', () => {
  beforeEach(() => {
    get.mockReset()
    fetchCourses.mockReset().mockResolvedValue([])
    fetchSessions.mockReset().mockResolvedValue([
      { id: 5, course_id: 7, course_name: 'دورة التصميم', title: 'اللقاء', starts_at: '2099-01-01T17:30:00Z', attendance_allowed: true },
      { id: 6, course_id: 8, course_name: 'دورة البرمجة', title: 'اللقاء', starts_at: '2099-01-02T17:30:00Z', attendance_allowed: true },
    ])
    get.mockImplementation((url: string) =>
      Promise.resolve({
        data: {
          data: {
            is_locked: true,
            locked_at: '2026-12-20T19:00:00Z',
            locked_by: 'م. سارة',
            records: [{ student_id: 1, student_name: 'أحمد', status: 'present' }],
            program_sheet: url.endsWith('/5') ? { occurrence_id: 11, course_id: 7, kind: 'course', status: 'draft', legacy_locked: true, can_approve: true, approver: 'instructor' } : null,
          },
        },
      }),
    )
  })

  it('switching from a meeting with a hint to one without removes the hint', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/dashboard/instructor/attendance?session_id=5']}>
        <InstructorAttendancePage />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('link', { name: 'مراجعة الكشف واعتماده' })).toHaveAttribute('href', '/dashboard/instructor/programs/7/attendance?occurrence=11')

    // the course picker is the first select of the toolbar: picking the other course auto-selects its only meeting (6)
    await user.selectOptions(screen.getAllByRole('combobox')[0], '8')
    await waitFor(() => expect(get).toHaveBeenCalledWith('/instructor/attendance/6', expect.anything()))
    expect(await screen.findByTestId('legacy-lock-banner')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('link', { name: 'مراجعة الكشف واعتماده' })).not.toBeInTheDocument())
    expect(screen.queryByTestId('program-sheet-approver-note')).not.toBeInTheDocument()
  })
})
