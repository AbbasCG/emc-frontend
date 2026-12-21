import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import AttendanceSheet from '@/components/programs/details/AttendanceSheet'
import { isMarkable, normalizeAdminOccurrence, normalizeAttendanceSheet, toAttendanceError, type AttendanceAdapter, type AttendanceSheetData } from '@/api/programAdminApi'
import { CLOCK_TICK_MS } from '@/components/programs/details/AttendanceSheet'
import { matchesSearch, normalizeSearchText } from '@/components/programs/details/detailsFormat'

/**
 * The ONE attendance sheet used by the admin details page and by the course instructor page. Here it is driven through a fake adapter, so the
 * flags (`canApprove`, `readOnly`, `isManager`) and the locked state are pinned independently of either door.
 */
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
  starts_at_nl: '2026-12-20T18:30:00+01:00',
  ends_at_nl: '2026-12-20T20:00:00+01:00',
  status: 'scheduled',
  revision: 0,
}

type Raw = Record<string, unknown>

const COURSE_ROWS: Raw[] = [
  { user_id: 1, name: 'أحمد', email: 'ahmad@example.com', registration_status: 'registered', join_attempt: { count: 2, first_at: '2026-12-20T17:03:00Z', last_at: '2026-12-20T17:10:00Z' }, attendance: null, state: 'unmarked' },
  {
    user_id: 2,
    name: 'فاطمة',
    email: 'fatima@example.com',
    registration_status: 'registered',
    join_attempt: null,
    attendance: { status: 'absent', source: 'sheet', confirmed_at: '2026-12-20T18:40:00Z', confirmed_by: { id: 5, name: 'المدرّب سامي' } },
    state: 'absent',
    source: 'sheet',
  },
]

function course(over: Raw = {}, rows: Raw[] = COURSE_ROWS): AttendanceSheetData {
  return normalizeAttendanceSheet({
    data: {
      occurrence: OCC_RAW,
      mode: 'manual',
      kind: 'course',
      can_edit: true,
      can_save: true,
      meeting_state: 'upcoming',
      sheet: { status: 'draft', confirmed: false, awaiting_save: false },
      rows,
      summary: { registered: rows.length, tried_join: 1, confirmed: 0, present: 0, absent: 1, unmarked: 1 },
      ...over,
    },
  })
}

function workshop(meetingState: 'upcoming' | 'live' | 'ended', over: Raw = {}): AttendanceSheetData {
  const ended = meetingState === 'ended'

  return normalizeAttendanceSheet({
    data: {
      occurrence: OCC_RAW,
      mode: 'auto',
      kind: 'workshop',
      can_edit: false,
      can_save: false,
      meeting_state: meetingState,
      sheet: { status: 'draft', confirmed: false, confirmed_at: null, confirmed_by: null, awaiting_save: false, legacy_locked: true },
      rows: [
        { user_id: 1, name: 'أحمد', email: 'ahmad@example.com', join_attempt: { count: 1, first_at: '2026-12-20T17:32:00Z', last_at: '2026-12-20T17:32:00Z' }, attendance: { status: 'present', source: 'emc', confirmed_at: '2026-12-20T17:32:00Z', confirmed_by: null }, state: 'present', joined_at: '2026-12-20T17:32:00Z', source: 'emc' },
        { user_id: 2, name: 'فاطمة', email: 'fatima@example.com', join_attempt: null, attendance: null, state: ended ? 'not_joined' : 'not_joined_yet', joined_at: null, source: null },
      ],
      summary: { registered: 2, tried_join: 1, confirmed: 1, present: 1, not_joined: 1 },
      ...over,
    },
  })
}

function adapterFor(data: AttendanceSheetData): AttendanceAdapter {
  return { load: vi.fn().mockResolvedValue(data), save: vi.fn().mockResolvedValue(data), approve: vi.fn().mockResolvedValue(data) }
}

const occurrence = normalizeAdminOccurrence(OCC_RAW)!

function renderSheet(adapter: AttendanceAdapter, props: Partial<React.ComponentProps<typeof AttendanceSheet>> = {}) {
  return render(
    <MemoryRouter>
      <AttendanceSheet adapter={adapter} occurrence={occurrence} canApprove {...props} />
    </MemoryRouter>,
  )
}

const card = (id: number) => screen.getByTestId(`att-card-${id}`)
const radioOf = (id: number, name: 'حاضر' | 'غائب') => within(card(id)).getByRole('radio', { name })
const failure = (status: number, data: Raw) => Object.assign(new Error('refused'), { response: { status, data } })

beforeEach(() => vi.clearAllMocks())

/**
 * The fixtures are dated 2026-12-20 (the meeting 17:30Z → 19:00Z) and the sheet reads the real clock (`meetingClock`): «now» is pinned
 * half an hour before the start, so «upcoming» / «live» mean what each test says on any day. Only `Date` is faked; timers stay real
 * (waitFor, the debounced search), and the tests that move the clock themselves fake their own timers on top.
 */
const FIXTURE_NOW = new Date('2026-12-20T17:00:00Z')
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(FIXTURE_NOW)
})
afterEach(() => {
  vi.useRealTimers()
})

describe('normalizeAttendanceSheet: round-4 fields', () => {
  it('reads mode, kind, permissions, meeting state, sheet confirmation, row state / join / source and the new summary', () => {
    const c = course({ meeting_state: 'live', sheet: { status: 'approved', confirmed: true, confirmed_at: '2026-12-20T19:05:00Z', confirmed_by: { id: 5, name: 'سامي' }, awaiting_save: false } })
    expect(c).toMatchObject({ mode: 'manual', kind: 'course', canEdit: true, canSave: true, meetingState: 'live' })
    expect(c.sheet).toMatchObject({ status: 'approved', confirmed: true, confirmedAt: '2026-12-20T19:05:00Z', confirmedBy: { id: 5, name: 'سامي' } })
    expect(c.summary).toMatchObject({ present: 0, absent: 1, unmarked: 1, notJoined: null })
    expect(c.rows[1]).toMatchObject({ state: 'absent', source: 'sheet' })

    const w = workshop('ended')
    expect(w).toMatchObject({ mode: 'auto', kind: 'workshop', canEdit: false, canSave: false, meetingState: 'ended' })
    expect(w.rows[0]).toMatchObject({ state: 'present', joinedAt: '2026-12-20T17:32:00Z', source: 'emc' })
    expect(w.rows[1]).toMatchObject({ state: 'not_joined', joinedAt: null, source: null })
    expect(w.summary).toMatchObject({ present: 1, notJoined: 1 })
  })

  it('never grants an edit on a workshop or an unknown mode, and drops unknown values to safe defaults', () => {
    expect(workshop('live', { can_edit: true, can_save: true })).toMatchObject({ canEdit: false, canSave: false })
    // an approved workshop sheet is never «confirmed» (that word belongs to a course)
    expect(workshop('ended', { sheet: { status: 'approved', approved_at: '2026-12-20T20:00:00Z', approved_by: { id: 1, name: 'م' } } }).sheet).toMatchObject({ confirmed: false, confirmedAt: null, confirmedBy: null })

    const odd = course({ mode: 'hybrid', kind: 'seminar', can_edit: true, can_save: 'yes', meeting_state: 'soon' }, [{ user_id: 3, name: 'سارة', state: 'maybe', source: 'zoom', joined_at: 5 }])
    expect(odd).toMatchObject({ mode: null, kind: null, canEdit: false, canSave: false, meetingState: null })
    expect(odd.rows[0]).toMatchObject({ state: null, source: null, joinedAt: null })
    expect(course({ can_edit: 'true', can_save: 1 })).toMatchObject({ canEdit: false, canSave: false })

    // an older server that sends only the kind
    expect(normalizeAttendanceSheet({ data: { kind: 'workshop', rows: [] } }).mode).toBe('auto')
    expect(normalizeAttendanceSheet({ data: { kind: 'course', rows: [] } }).mode).toBe('manual')
    expect(normalizeAttendanceSheet({ data: { rows: [] } })).toMatchObject({ mode: null, canEdit: false })
    // a course sheet approved by an older server counts as confirmed, with the approver as confirmer
    expect(course({ sheet: { status: 'approved', approved_at: '2026-12-20T20:00:00Z', approved_by: { id: 9, name: 'المدير' } } }).sheet).toMatchObject({ confirmed: true, confirmedBy: { name: 'المدير' } })
  })

  it('maps the round-4 refusals to Arabic messages and codes', () => {
    expect(toAttendanceError(failure(409, { code: 'WORKSHOP_ATTENDANCE_AUTOMATIC' }))).toMatchObject({ code: 'WORKSHOP_ATTENDANCE_AUTOMATIC', message: 'حضور الورشة يُسجَّل تلقائيًا عند الانضمام عبر EMC، ولا يُعدَّل يدويًا.' })
    expect(toAttendanceError(failure(422, { code: 'INCOMPLETE_SHEET', missing_user_ids: [3, 4] }))).toMatchObject({ code: 'INCOMPLETE_SHEET', missingUserIds: [3, 4], message: expect.stringContaining('قبل تحديد حالة كل مشارك') })
    expect(toAttendanceError(failure(422, { code: 'INCOMPLETE_SHEET', data: { missing_user_ids: [7] } })).missingUserIds).toEqual([7])
    expect(toAttendanceError(failure(422, { code: 'INVALID_STATUS' }))).toMatchObject({ code: 'INVALID_STATUS', message: expect.stringContaining('«حاضر» أو «غائب»') })
    expect(toAttendanceError(failure(423, { code: 'ATTENDANCE_SHEET_APPROVED' }))).toMatchObject({ code: 'LOCKED', message: expect.stringContaining('محفوظ ومؤكد') })
    expect(toAttendanceError(failure(423, { code: 'ATTENDANCE_LOCKED' }))).toMatchObject({ code: 'ATTENDANCE_LOCKED' })
  })
})

describe('AttendanceSheet: a workshop is automatic and read-only', () => {
  it('before the end: «حاضر» with «عبر EMC» and the first join time, «لم ينضم بعد», and no control of any kind (even for a manager)', async () => {
    renderSheet(adapterFor(workshop('live')), { isManager: true, canApprove: true })

    await screen.findByTestId('attendance-grid')
    expect(within(card(1)).getByTestId('state-badge')).toHaveTextContent('حاضر')
    expect(card(1)).toHaveTextContent('عبر EMC')
    expect(card(1)).toHaveTextContent('أول انضمام 18:32')
    expect(within(card(2)).getByTestId('state-badge')).toHaveTextContent('لم ينضم بعد')
    expect(screen.getByTestId('attendance-summary')).toHaveTextContent('حضر 1 من 2 · لم ينضم بعد 1')
    expect(screen.getByTestId('workshop-auto-note')).toBeInTheDocument()

    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.queryByTestId('save-sheet')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /اعتماد|تأكيد الكشف|تسجيل حضور مباشر|حفظ/ })).not.toBeInTheDocument()
    // the round-3 legacy approval note never shows on a workshop
    expect(screen.queryByTestId('legacy-locked-note')).not.toBeInTheDocument()
  })

  it('after the end: «لم ينضم», also derived when the server sends no state', async () => {
    const data = workshop('ended')
    renderSheet(adapterFor({ ...data, rows: data.rows.map((r) => ({ ...r, state: null })) }), { isManager: true })

    await screen.findByTestId('attendance-grid')
    expect(card(1)).toHaveAttribute('data-state', 'present')
    expect(within(card(2)).getByTestId('state-badge')).toHaveTextContent('لم ينضم')
    expect(within(card(2)).getByTestId('state-badge')).not.toHaveTextContent('بعد')
    expect(screen.getByTestId('attendance-summary')).toHaveTextContent('حضر 1 من 2 · لم ينضم 1')
    expect(screen.getByTestId('filter-not_joined')).toHaveTextContent('لم ينضم1')
  })
})

describe('AttendanceSheet: a course sheet', () => {
  it('before the start: «حاضر» / «غائب» per card, the join attempt as a reference, and «حفظ كمسودة» sends only the change', async () => {
    const adapter = adapterFor(course())
    const user = userEvent.setup()
    renderSheet(adapter, { isManager: false })

    await screen.findByTestId('attendance-grid')
    expect(within(card(1)).getByTestId('join-reference')).toHaveTextContent('ضغط انضم الآن 18:03 · 2 مرات')
    expect(card(1)).toHaveAttribute('data-state', 'unmarked')
    expect(within(card(2)).getByTestId('set-by')).toHaveTextContent('سجّله المدرّب سامي · 20/12/2026 19:40 · كشف المدرب')
    expect(radioOf(2, 'غائب')).toBeChecked()

    const save = screen.getByTestId('save-sheet')
    expect(save).toHaveTextContent('حفظ كمسودة')
    expect(save).toBeDisabled()
    await user.click(radioOf(1, 'حاضر'))
    expect(card(1)).toHaveAttribute('data-state', 'present')
    expect(save).toHaveTextContent('حفظ كمسودة (1)')
    await user.click(save)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(adapter.save).toHaveBeenCalledWith(11, [{ userId: 1, status: 'present', source: 'sheet' }]))
    expect(adapter.approve).not.toHaveBeenCalled()
  })

  it('at/after the start: «حفظ الكشف» refuses an incomplete sheet by highlighting who is left, then confirms after a question', async () => {
    const adapter = adapterFor(course({ meeting_state: 'live', sheet: { status: 'draft', confirmed: false, awaiting_save: true } }))
    const user = userEvent.setup()
    renderSheet(adapter, { isManager: false })

    const save = await screen.findByTestId('save-sheet')
    expect(save).toHaveTextContent('حفظ الكشف')
    expect(save).not.toHaveTextContent('مسودة')
    expect(screen.getByText('بانتظار حفظ الكشف')).toBeInTheDocument()
    // nothing changed yet, but the meeting started: the button is there to confirm
    expect(save).toBeEnabled()
    await user.click(save)

    expect(await screen.findByTestId('incomplete-alert')).toHaveTextContent('المتبقّي: 1')
    expect(card(1)).toHaveAttribute('data-missing', 'true')
    expect(card(1)).toHaveTextContent('مطلوب: اختر «حاضر» أو «غائب»')
    expect(card(2)).not.toHaveAttribute('data-missing')
    expect(adapter.save).not.toHaveBeenCalled()
    expect(adapter.approve).not.toHaveBeenCalled()

    await user.click(radioOf(1, 'غائب'))
    expect(screen.queryByTestId('incomplete-alert')).not.toBeInTheDocument()
    await user.click(screen.getByTestId('save-sheet'))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'حفظ الكشف' }))
    await waitFor(() => expect(adapter.save).toHaveBeenCalledWith(11, [{ userId: 1, status: 'absent', source: 'sheet' }]))
  })

  it('a server INCOMPLETE_SHEET highlights the participants it names', async () => {
    const data = course({ meeting_state: 'ended', sheet: { status: 'draft', legacy_locked: true } })
    const adapter = adapterFor(data)
    adapter.approve = vi.fn().mockRejectedValue(failure(422, { code: 'INCOMPLETE_SHEET', missing_user_ids: [1] }))
    const user = userEvent.setup()
    // a sheet saved by the legacy screen: read-only rows for the instructor, who may still confirm what is saved
    renderSheet(adapter, { isManager: false, canApprove: true })

    expect(await screen.findByTestId('legacy-locked-note')).toHaveTextContent('تعديل الحالات متاح لفريق البرامج فقط.')
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(within(card(2)).getByTestId('state-badge')).toHaveTextContent('غائب')
    await user.click(screen.getByRole('button', { name: 'تأكيد الكشف المحفوظ' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'تأكيد الكشف' }))

    expect(await screen.findByTestId('incomplete-alert')).toBeInTheDocument()
    expect(card(1)).toHaveAttribute('data-missing', 'true')
    const toast = (await import('@/lib/toast')).default
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('قبل تحديد حالة كل مشارك'))
  })

  it('confirmed: says who confirmed it and when; read-only for the instructor, still editable for programs management', async () => {
    const confirmed = { status: 'approved', confirmed: true, confirmed_at: '2026-12-20T19:05:00Z', confirmed_by: { id: 5, name: 'سامي' }, awaiting_save: false }
    const { unmount } = renderSheet(adapterFor(course({ meeting_state: 'ended', can_edit: false, can_save: false, sheet: confirmed })), { isManager: false })

    expect(await screen.findByTestId('confirmed-info')).toHaveTextContent('محفوظ ومؤكد · بواسطة سامي · 20/12/2026 20:05')
    expect(screen.getByTestId('locked-note')).toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.queryByTestId('save-sheet')).not.toBeInTheDocument()
    unmount()

    // the instructor is read-only even if a server said otherwise
    const { unmount: unmount2 } = renderSheet(adapterFor(course({ meeting_state: 'ended', sheet: confirmed })), { isManager: false })
    await screen.findByTestId('confirmed-info')
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    unmount2()

    renderSheet(adapterFor(course({ meeting_state: 'ended', sheet: confirmed })), { isManager: true })
    await screen.findByTestId('confirmed-info')
    expect(radioOf(1, 'حاضر')).toBeEnabled()
    expect(screen.getByTestId('save-sheet')).toHaveTextContent('حفظ الكشف')
    expect(screen.getByTestId('save-sheet')).toBeDisabled()
  })

  it('a read-only viewer, or a sheet of unknown mode, never gets a control', async () => {
    const { unmount } = renderSheet(adapterFor(course()), { readOnly: true })
    await screen.findByTestId('attendance-grid')
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.queryByTestId('save-sheet')).not.toBeInTheDocument()
    unmount()

    renderSheet(adapterFor(course({ mode: 'mystery', kind: null })), { isManager: true })
    await screen.findByTestId('attendance-grid')
    expect(screen.getByTestId('attendance-sheet')).toHaveAttribute('data-mode', 'unknown')
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.queryByTestId('save-sheet')).not.toBeInTheDocument()
  })

  it('a refused save reloads a sheet that was confirmed meanwhile (423) and says so', async () => {
    const adapter = adapterFor(course())
    adapter.save = vi.fn().mockRejectedValue(failure(423, { code: 'ATTENDANCE_SHEET_APPROVED' }))
    const user = userEvent.setup()
    renderSheet(adapter)

    await screen.findByTestId('attendance-grid')
    await user.click(radioOf(1, 'حاضر'))
    await user.click(screen.getByTestId('save-sheet'))
    const toast = (await import('@/lib/toast')).default
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('هذا الكشف محفوظ ومؤكد، ولا يُعدَّل بعد ذلك إلا من إدارة البرامج.'))
    await waitFor(() => expect(adapter.load).toHaveBeenCalledTimes(2))
  })
})

describe('review fixes: who must be marked, a clock that moves, a summary that adds up', () => {
  const OUTSIDE_ROWS: Raw[] = [
    ...COURSE_ROWS,
    // pressed «انضم الآن» without an active registration
    { user_id: 4, name: 'زائر مسجّل الدخول', email: 'visitor@example.com', is_registered: false, join_attempt: { count: 1, first_at: '2026-12-20T17:35:00Z', last_at: '2026-12-20T17:35:00Z' }, attendance: null, state: 'unmarked' },
    // a guest without an EMC account
    { user_id: null, name: 'ضيف', email: null, join_attempt: null, attendance: null },
  ]

  it('normalizes is_registered and keeps a guest without an account read-only under a negative id', () => {
    const d = course({}, OUTSIDE_ROWS)
    expect(d.rows).toHaveLength(4)
    expect(d.rows[0]).toMatchObject({ isRegistered: true, hasAccount: true })
    expect(d.rows[2]).toMatchObject({ userId: 4, isRegistered: false, hasAccount: true })
    expect(d.rows[3].hasAccount).toBe(false)
    expect(d.rows[3].userId).toBeLessThan(0)
    expect(d.rows.map(isMarkable)).toEqual([true, true, false, false])
    // only a literal false un-registers a row
    expect(course({}, [{ user_id: 9, name: 'س', is_registered: 0 }]).rows[0].isRegistered).toBe(true)
    // the derived «registered» group is the same set
    expect(normalizeAttendanceSheet({ data: { mode: 'manual', rows: OUTSIDE_ROWS } }).groups.registered).toEqual([1, 2])
  })

  it('a course: «غير مسجّل» / «ضيف بلا حساب» cards are read-only, never unsaved, never «لم تُحدَّد», and never block «حفظ الكشف»', async () => {
    const adapter = adapterFor(course({ meeting_state: 'live' }, OUTSIDE_ROWS))
    const user = userEvent.setup()
    renderSheet(adapter, { isManager: true })

    await screen.findByTestId('attendance-grid')
    const visitor = screen.getByTestId('att-card-4')
    expect(within(visitor).getByTestId('outside-badge')).toHaveTextContent('غير مسجّل')
    expect(within(visitor).queryByRole('radio')).not.toBeInTheDocument()
    expect(within(visitor).queryByTestId('state-badge')).not.toBeInTheDocument()
    const guest = screen.getAllByTestId('outside-badge').find((b) => b.textContent === 'ضيف بلا حساب')
    expect(guest).toBeDefined()
    // only the two registered participants with an account get «حاضر» / «غائب»
    expect(screen.getAllByRole('radio')).toHaveLength(4)

    expect(screen.getByTestId('filter-unmarked')).toHaveTextContent('لم تُحدَّد1')
    expect(screen.getByTestId('filter-unregistered')).toHaveTextContent('خارج الكشف2')
    expect(screen.getByTestId('attendance-summary')).toHaveTextContent('حاضر 0 · غائب 1 · لم تُحدَّد 1 · من 2 · 1 غير مسجّل · 1 ضيف بلا حساب')

    await user.click(radioOf(1, 'حاضر'))
    await user.click(screen.getByTestId('save-sheet'))
    expect(screen.queryByTestId('incomplete-alert')).not.toBeInTheDocument()
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'حفظ الكشف' }))
    await waitFor(() => expect(adapter.save).toHaveBeenCalledWith(11, [{ userId: 1, status: 'present', source: 'sheet' }]))
  })

  it('markable:false (registered, not of this meeting\'s class): read-only «ليس من صف هذا اللقاء», outside every count and the completeness check', async () => {
    const rows: Raw[] = [
      { ...COURSE_ROWS[0], markable: true },
      { ...COURSE_ROWS[1], markable: true },
      { user_id: 5, name: 'طالب صف آخر', email: 'other@example.com', is_registered: true, markable: false, join_attempt: null, attendance: null, state: 'unmarked' },
    ]
    const d = course({ meeting_state: 'live' }, rows)
    expect(d.rows.map(isMarkable)).toEqual([true, true, false])
    // without the field the old rule still applies; a guest is never markable even if the field says so
    expect(course({}, [{ user_id: 6, name: 'س' }]).rows.map(isMarkable)).toEqual([true])
    expect(course({}, [{ user_id: null, name: 'ض', markable: true }]).rows.map(isMarkable)).toEqual([false])

    const adapter = adapterFor(d)
    const user = userEvent.setup()
    // a stale choice for user 5 kept by a parent is not pending
    const stale = renderSheet(adapterFor(d), { isManager: true, draft: { 5: 'present' }, onDraftChange: vi.fn() })
    await screen.findByTestId('attendance-grid')
    expect(screen.queryByText('تغييرات غير محفوظة')).not.toBeInTheDocument()
    stale.unmount()

    renderSheet(adapter, { isManager: true })

    await screen.findByTestId('attendance-grid')
    const other = card(5)
    expect(within(other).getByTestId('outside-badge')).toHaveTextContent('ليس من صف هذا اللقاء')
    expect(within(other).queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.getByTestId('filter-unmarked')).toHaveTextContent('لم تُحدَّد1')
    expect(screen.getByTestId('attendance-summary')).toHaveTextContent('من 2 · 1 ليس من صف هذا اللقاء')

    await user.click(radioOf(1, 'غائب'))
    await user.click(screen.getByTestId('save-sheet'))
    expect(screen.queryByTestId('incomplete-alert')).not.toBeInTheDocument()
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'حفظ الكشف' }))
    await waitFor(() => expect(adapter.save).toHaveBeenCalledWith(11, [{ userId: 1, status: 'absent', source: 'sheet' }]))
  })

  it('a stale unsaved choice for a row outside the set is never sent', async () => {
    const adapter = adapterFor(course({}, OUTSIDE_ROWS))
    renderSheet(adapter, { isManager: true, draft: { 4: 'present' }, onDraftChange: vi.fn() })

    expect(await screen.findByTestId('save-sheet')).toBeDisabled()
    expect(screen.queryByText('تغييرات غير محفوظة')).not.toBeInTheDocument()
  })

  it('a workshop summary adds up on registered participants with an account and names the guests apart', async () => {
    const base = workshop('live')
    const guestRow = normalizeAttendanceSheet({ data: { mode: 'auto', rows: [{ user_id: null, name: 'ضيف', state: 'present', source: 'emc', attendance: { status: 'present', source: 'emc' } }] } }).rows[0]
    renderSheet(adapterFor({ ...base, summary: { ...base.summary, registered: 5 }, rows: [...base.rows, guestRow] }))

    expect(await screen.findByTestId('attendance-summary')).toHaveTextContent('حضر 1 من 2 · لم ينضم بعد 1 · 1 ضيف بلا حساب')
    expect(screen.getByTestId('filter-present')).toHaveTextContent('حاضر1')
  })

  it('a meeting loaded as «upcoming» turns «started» when its start passes: «حفظ الكشف», the completeness check and the question', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    try {
      // 20 seconds before the start (17:30Z)
      vi.setSystemTime(new Date('2026-12-20T17:29:40Z'))
      const adapter = adapterFor(course({ meeting_state: 'upcoming' }))
      const user = userEvent.setup()
      renderSheet(adapter, { isManager: false })

      const save = await screen.findByTestId('save-sheet')
      expect(save).toHaveTextContent('حفظ كمسودة')
      expect(save).toBeDisabled()

      // under a loaded run a late render can re-register the clock interval: keep ticking until the start has passed
      // (waitFor cannot be used: setInterval is faked here, so it would never poll)
      for (let tick = 0; tick < 5 && !screen.getByTestId('save-sheet').textContent?.includes('حفظ الكشف'); tick++) {
        await act(async () => {
          vi.advanceTimersByTime(CLOCK_TICK_MS)
          await Promise.resolve()
        })
      }
      expect(screen.getByTestId('save-sheet')).toHaveTextContent('حفظ الكشف')
      expect(screen.getByTestId('save-sheet')).not.toHaveTextContent('مسودة')
      expect(screen.getByText('بانتظار حفظ الكشف')).toBeInTheDocument()

      await user.click(screen.getByTestId('save-sheet'))
      expect(await screen.findByTestId('incomplete-alert')).toBeInTheDocument()
      expect(card(1)).toHaveAttribute('data-missing', 'true')
      expect(adapter.save).not.toHaveBeenCalled()

      await user.click(radioOf(1, 'حاضر'))
      await user.click(screen.getByTestId('save-sheet'))
      expect(await screen.findByRole('dialog')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('a sheet loaded as «upcoming» after its start already behaves as started', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    try {
      vi.setSystemTime(new Date('2026-12-20T17:45:00Z'))
      renderSheet(adapterFor(course({ meeting_state: 'upcoming' })))
      expect(await screen.findByTestId('save-sheet')).toHaveTextContent('حفظ الكشف')
    } finally {
      vi.useRealTimers()
    }
  })

  it('ATTENDANCE_FROM_EMC: its own message, and the sheet is read again', async () => {
    expect(toAttendanceError(failure(409, { code: 'ATTENDANCE_FROM_EMC' }))).toMatchObject({ code: 'ATTENDANCE_FROM_EMC', message: 'حضور هذا المشارك سُجّل تلقائيًا عبر EMC ولا يُعدَّل.' })

    const adapter = adapterFor(course())
    adapter.save = vi.fn().mockRejectedValue(failure(409, { code: 'ATTENDANCE_FROM_EMC' }))
    const user = userEvent.setup()
    renderSheet(adapter, { isManager: true })
    await screen.findByTestId('attendance-grid')
    await user.click(radioOf(1, 'غائب'))
    await user.click(screen.getByTestId('save-sheet'))
    const toast = (await import('@/lib/toast')).default
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('حضور هذا المشارك سُجّل تلقائيًا عبر EMC ولا يُعدَّل.'))
    await waitFor(() => expect(adapter.load).toHaveBeenCalledTimes(2))
  })
})

describe('AttendanceSheet: card grid, search and filter', () => {
  const rows: Raw[] = [
    ...COURSE_ROWS,
    { user_id: 3, name: 'سارة يوسف', email: 'sara@example.com', join_attempt: null, attendance: { status: 'present', source: 'direct', confirmed_at: '2026-12-20T18:00:00Z', confirmed_by: { id: 1, name: 'م' } }, state: 'present' },
  ]

  it('lays the cards out 1 / 2 / 3 / 4 / 5 per row as a list', async () => {
    renderSheet(adapterFor(course({}, rows)))

    const grid = await screen.findByRole('list', { name: 'المشاركون' })
    expect(grid).toHaveClass('grid-cols-1', 'sm:grid-cols-2', 'lg:grid-cols-3', 'xl:grid-cols-4', '2xl:grid-cols-5')
    expect(within(grid).getAllByRole('listitem')).toHaveLength(3)
    expect(card(3)).toHaveTextContent('تسجيل مباشر')
  })

  it('searches name and email (debounced, Arabic-friendly) and filters by status chips with counts', async () => {
    const user = userEvent.setup()
    renderSheet(adapterFor(course({}, rows)))
    await screen.findByTestId('attendance-grid')

    expect(screen.getByTestId('filter-all')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('filter-present')).toHaveTextContent('حاضر1')
    expect(screen.getByTestId('filter-absent')).toHaveTextContent('غائب1')
    expect(screen.getByTestId('filter-unmarked')).toHaveTextContent('لم تُحدَّد1')

    // «احمد» (no hamza) finds «أحمد»
    await user.type(screen.getByLabelText('ابحث بالاسم أو البريد'), 'احمد')
    await waitFor(() => expect(screen.queryByTestId('att-card-2')).not.toBeInTheDocument())
    expect(card(1)).toBeInTheDocument()
    expect(screen.queryByTestId('att-card-3')).not.toBeInTheDocument()

    await user.clear(screen.getByLabelText('ابحث بالاسم أو البريد'))
    await user.type(screen.getByLabelText('ابحث بالاسم أو البريد'), 'SARA@')
    await waitFor(() => expect(screen.queryByTestId('att-card-1')).not.toBeInTheDocument())
    expect(card(3)).toBeInTheDocument()

    await user.clear(screen.getByLabelText('ابحث بالاسم أو البريد'))
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(3))
    await user.click(screen.getByTestId('filter-absent'))
    expect(screen.getByTestId('filter-absent')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    expect(card(2)).toBeInTheDocument()

    await user.type(screen.getByLabelText('ابحث بالاسم أو البريد'), 'لا أحد')
    expect(await screen.findByTestId('no-match')).toBeInTheDocument()
  })

  it('normalizes Arabic search text', () => {
    expect(normalizeSearchText('  أَحْمَد  ')).toBe('احمد')
    expect(normalizeSearchText('فاطمة')).toBe(normalizeSearchText('فاطمه'))
    expect(normalizeSearchText('مـــصطفى')).toBe('مصطفي')
    expect(normalizeSearchText('١٢٣')).toBe('123')
    expect(matchesSearch('احمد علي', 'أحمد بن علي', null)).toBe(true)
    expect(matchesSearch('', 'x')).toBe(true)
    expect(matchesSearch('zz', 'أحمد', 'a@b.c')).toBe(false)
  })
})

describe('AttendanceSheet: refusals', () => {
  it('a workshop instructor sees the workshop message and a way back, never an empty roster', async () => {
    const adapter: AttendanceAdapter = {
      load: vi.fn().mockRejectedValue(Object.assign(new Error('forbidden'), { response: { status: 403, data: { code: 'WORKSHOP_ATTENDANCE_RESTRICTED', message: 'x' } } })),
      save: vi.fn(),
      approve: vi.fn(),
    }
    renderSheet(adapter, { backHref: '/dashboard/instructor/courses', backLabel: 'العودة إلى دوراتي' })

    const panel = await screen.findByTestId('attendance-denied')
    expect(panel).toHaveAttribute('data-code', 'WORKSHOP_ATTENDANCE_RESTRICTED')
    expect(panel).toHaveTextContent('تسجيل الحضور للورشة من مدير البرامج')
    expect(screen.getByRole('link', { name: 'العودة إلى دوراتي' })).toHaveAttribute('href', '/dashboard/instructor/courses')
  })

  it('another course instructor (plain 403) gets the course message', async () => {
    const adapter: AttendanceAdapter = {
      load: vi.fn().mockRejectedValue(Object.assign(new Error('forbidden'), { response: { status: 403, data: { message: 'Forbidden' } } })),
      save: vi.fn(),
      approve: vi.fn(),
    }
    renderSheet(adapter)

    const panel = await screen.findByTestId('attendance-denied')
    expect(panel).toHaveAttribute('data-code', 'FORBIDDEN')
    expect(panel).toHaveTextContent('المسند إليها')
  })

  it('a network failure shows an error with retry (not a denial)', async () => {
    const adapter = adapterFor(course())
    adapter.load = vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValue(course())
    const user = userEvent.setup()
    renderSheet(adapter)

    expect(await screen.findByText('تعذّر تحميل كشف الحضور')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /إعادة المحاولة/ }))
    expect(await screen.findByTestId('attendance-sheet')).toBeInTheDocument()
  })
})
