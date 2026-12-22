import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import InstructorsManagementPage from '@/pages/super-admin/crud/InstructorsManagementPage'
import * as api from '@/api/instructorInvitationApi'
import { InstructorInvitationError, type InvitationLookup, type InvitationPanel } from '@/api/instructorInvitationApi'
import * as directory from '@/api/adminInstructorsApi'
import type { AdminInstructorDirectoryRow } from '@/api/adminInstructorsApi'
import toast from '@/lib/toast'

/**
 * «دعوة مدرب جديد» on the instructors page: an invitation with no course. The entry shows only to admin (with the permission) and
 * super_admin — never to the program / department / tech roles or on the HR page; the lookup states,
 * sending, the refusals (instructor_exists / needs_review / throttled), and the «الدعوات المرسلة» list with resend / cancel, which reloads
 * the instructors when an invitation it saw open completes.
 */
vi.mock('@/api/instructorInvitationApi', async (orig) => ({
  ...(await orig<typeof import('@/api/instructorInvitationApi')>()),
  lookupInstructorEmail: vi.fn(),
  createStandaloneInstructorInvitation: vi.fn(),
  listStandaloneInstructorInvitations: vi.fn(),
  resendInstructorInvitation: vi.fn(),
  cancelInstructorInvitation: vi.fn(),
}))
vi.mock('@/api/adminInstructorsApi', async (orig) => ({
  ...(await orig<typeof import('@/api/adminInstructorsApi')>()),
  fetchInstructorsDirectoryOrThrow: vi.fn(),
}))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn() } }))

const viewer: { current: { role: string; permissions: string[] } | null } = { current: null }
vi.mock('@/contexts/AuthContext', () => ({ useOptionalAuth: () => (viewer.current ? { user: viewer.current } : null) }))

const lookup = vi.mocked(api.lookupInstructorEmail)
const create = vi.mocked(api.createStandaloneInstructorInvitation)
const list = vi.mocked(api.listStandaloneInstructorInvitations)
const resend = vi.mocked(api.resendInstructorInvitation)
const cancel = vi.mocked(api.cancelInstructorInvitation)
const fetchRows = vi.mocked(directory.fetchInstructorsDirectoryOrThrow)

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
})

function row(over: Partial<AdminInstructorDirectoryRow> = {}): AdminInstructorDirectoryRow {
  return {
    id: 5,
    user_id: 50,
    instructor_id: 5,
    has_instructor_profile: true,
    name: 'خالد المدرب',
    email: 'khaled@emc.test',
    role: 'instructor',
    is_active: true,
    expertise: [],
    assigned_courses_count: 0,
    assigned_workshops_count: 0,
    courses_count: 0,
    workshops_count: 0,
    workshop_sessions_count: 0,
    is_english_instructor: false,
    english_override: null,
    english_source: 'courses',
    ...over,
  }
}

function panel(over: Partial<InvitationPanel> = {}): InvitationPanel {
  return {
    id: 9,
    courseId: null,
    email: 'new@emc.test',
    state: 'pending',
    stateLabel: 'بانتظار إكمال البيانات',
    createdAt: '2026-12-20T10:00:00Z',
    createdBy: 'مسؤول البرامج',
    expiresAt: '2026-12-23T10:00:00Z',
    completedAt: null,
    cancelledAt: null,
    mail: { state: 'queued', queuedAt: '2026-12-20T10:00:00Z', sentAt: null, failedAt: null, error: null },
    can: { resend: true, cancel: true },
    review: null,
    ...over,
  }
}

const lk = (state: InvitationLookup['state'], over: Partial<InvitationLookup> = {}): InvitationLookup => ({ state, instructor: null, invitation: null, ...over })
const page = (items: InvitationPanel[], counts: Partial<Record<InvitationPanel['state'], number>> = {}) => ({ items, currentPage: 1, lastPage: 1, total: items.length, counts })

function mount(props: { isHrPage?: boolean } = {}) {
  return render(
    <MemoryRouter>
      <InstructorsManagementPage {...props} />
    </MemoryRouter>,
  )
}

async function expectNoEntry(props: { isHrPage?: boolean } = {}) {
  const view = mount(props)
  expect(await screen.findByText('خالد المدرب')).toBeInTheDocument()
  expect(screen.queryByTestId('instructors-invite-open')).not.toBeInTheDocument()
  expect(screen.queryByRole('tab', { name: 'الدعوات المرسلة' })).not.toBeInTheDocument()
  expect(screen.queryByTestId('new-instructor-invitation-dialog')).not.toBeInTheDocument()
  expect(list).not.toHaveBeenCalled()
  expect(lookup).not.toHaveBeenCalled()
  view.unmount()
}

async function openDialogAndCheck(email: string) {
  await userEvent.click(await screen.findByTestId('instructors-invite-open'))
  const dialog = await screen.findByTestId('new-instructor-invitation-dialog')
  await userEvent.type(within(dialog).getByTestId('new-instructor-invite-email'), email)
  await userEvent.click(within(dialog).getByTestId('new-instructor-invite-check'))

  return dialog
}

beforeEach(() => {
  vi.clearAllMocks()
  for (const f of [lookup, create, list, resend, cancel, fetchRows]) f.mockReset()
  viewer.current = { role: 'admin', permissions: ['instructor_invitations.manage'] }
  fetchRows.mockResolvedValue({ rows: [row()] } as Awaited<ReturnType<typeof directory.fetchInstructorsDirectoryOrThrow>>)
  list.mockResolvedValue(page([]))
})

describe('instructors page: entry point', () => {
  it('shows «دعوة مدرب جديد» and «الدعوات المرسلة» to admin with the permission and to super_admin only', async () => {
    // admin without the permission: nothing
    viewer.current = { role: 'admin', permissions: [] }
    await expectNoEntry()

    // owner decision: the program / department / tech roles never get the course-less entry, even holding the permission
    for (const role of ['programs_manager', 'department_manager', 'tech_admin', 'hr_manager']) {
      viewer.current = { role, permissions: ['instructor_invitations.manage'] }
      await expectNoEntry()
    }

    viewer.current = { role: 'admin', permissions: ['instructor_invitations.manage'] }
    const a = mount()
    expect(await screen.findByTestId('instructors-invite-open')).toHaveTextContent('دعوة مدرب جديد')
    expect(screen.getByRole('tab', { name: 'الدعوات المرسلة' })).toHaveAttribute('aria-selected', 'false')
    a.unmount()

    viewer.current = { role: 'super_admin', permissions: [] }
    mount()
    expect(await screen.findByTestId('instructors-invite-open')).toHaveTextContent('دعوة مدرب جديد')
    expect(screen.getByRole('tab', { name: 'الدعوات المرسلة' })).toHaveAttribute('aria-selected', 'false')
  })

  it('the HR instructors page never shows the entry or loads the sent invitations, even for super_admin', async () => {
    viewer.current = { role: 'super_admin', permissions: ['instructor_invitations.manage'] }
    await expectNoEntry({ isHrPage: true })
  })

  it('opens a centered dialog that asks for the email only, with the email field focused', async () => {
    mount()
    await userEvent.click(await screen.findByTestId('instructors-invite-open'))
    const dialog = await screen.findByRole('dialog', { name: 'دعوة مدرب جديد' })
    expect(within(dialog).getByLabelText('بريد المدرب الإلكتروني')).toHaveFocus()
    expect(dialog.closest('[dir="rtl"]')).not.toBeNull()

    await userEvent.type(within(dialog).getByTestId('new-instructor-invite-email'), 'not-an-email')
    await userEvent.click(within(dialog).getByTestId('new-instructor-invite-check'))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('أدخل بريدًا إلكترونيًا صحيحًا.')
    expect(lookup).not.toHaveBeenCalled()
  })
})

describe('instructors page: invite dialog', () => {
  it('an available email is sent with no course; the card shows the state, the mail state, resend and cancel; the list reloads', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    create.mockResolvedValueOnce({ panel: panel(), created: true, renewed: false, mailQueued: true, mailState: 'queued' })
    mount()
    const dialog = await openDialogAndCheck('new@emc.test')

    // the course-less lookup always sends the flag, so an open course-less invitation comes back with its panel
    expect(lookup).toHaveBeenCalledWith('new@emc.test', null, { withoutCourse: true })
    await userEvent.click(await within(dialog).findByTestId('new-instructor-invite-send'))

    expect(create).toHaveBeenCalledWith('new@emc.test')
    const card = await within(dialog).findByTestId('instructor-invitation-panel')
    expect(card).toHaveAttribute('data-state', 'pending')
    expect(within(card).getByTestId('instructor-invitation-mail')).toHaveAttribute('data-mail-state', 'queued')
    expect(within(card).getByTestId('instructor-invitation-resend')).toBeInTheDocument()
    expect(within(card).getByTestId('instructor-invitation-cancel')).toBeInTheDocument()
    expect(card).not.toHaveTextContent('الدورة')
    expect(toast.success).toHaveBeenCalledWith('أُرسلت الدعوة إلى المدرب.')

    // the sent list reloads in the background (switching to it shows the new invitation)
    list.mockResolvedValue(page([panel()]))
    await userEvent.click(within(dialog).getByRole('button', { name: 'تم' }))
    await userEvent.click(screen.getByRole('tab', { name: 'الدعوات المرسلة' }))
    expect(await screen.findByTestId('sent-invitation-row')).toHaveAttribute('data-id', '9')
  })

  it('cancels the invitation just sent after a confirmation, on the course-less route', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    create.mockResolvedValueOnce({ panel: panel(), created: true, renewed: false, mailQueued: true, mailState: 'queued' })
    cancel.mockResolvedValueOnce(panel({ state: 'cancelled', stateLabel: 'أُلغيت', can: { resend: false, cancel: false } }))
    mount()
    const dialog = await openDialogAndCheck('new@emc.test')
    await userEvent.click(await within(dialog).findByTestId('new-instructor-invite-send'))
    await userEvent.click(await within(dialog).findByTestId('instructor-invitation-cancel'))
    expect(cancel).not.toHaveBeenCalled()
    await userEvent.click(within(screen.getByRole('dialog', { name: 'إلغاء الدعوة؟' })).getByRole('button', { name: 'إلغاء الدعوة' }))

    await waitFor(() => expect(cancel).toHaveBeenCalledWith(null, 9))
    expect(await within(dialog).findByTestId('instructor-invitation-panel')).toHaveAttribute('data-state', 'cancelled')
  })

  it('the card takes focus away from the vanished form: «دعوة مدرب آخر» is focused after sending', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    create.mockResolvedValueOnce({ panel: panel(), created: true, renewed: false, mailQueued: true, mailState: 'queued' })
    mount()
    const dialog = await openDialogAndCheck('new@emc.test')
    await userEvent.click(await within(dialog).findByTestId('new-instructor-invite-send'))

    await waitFor(() => expect(within(dialog).getByTestId('new-instructor-invite-another')).toHaveFocus())
  })

  it('a refusal that carries the invitation row shows it with the server reason on the card, and the instructor it names', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    create.mockResolvedValueOnce({ panel: panel(), created: true, renewed: false, mailQueued: true, mailState: 'queued' })
    resend.mockRejectedValueOnce(new InstructorInvitationError('أصبح هذا البريد لمدرب؛ أُغلقت الدعوة.', {
      code: 'unavailable',
      status: 409,
      panel: panel({ state: 'cancelled', stateLabel: 'أُلغيت', can: { resend: false, cancel: false } }),
      instructor: { id: 5, name: 'خالد المدرب', email: 'khaled@emc.test' },
    }))
    mount()
    const dialog = await openDialogAndCheck('new@emc.test')
    await userEvent.click(await within(dialog).findByTestId('new-instructor-invite-send'))
    await userEvent.click(await within(dialog).findByTestId('instructor-invitation-resend'))

    const card = await within(dialog).findByTestId('instructor-invitation-panel')
    await waitFor(() => expect(card).toHaveAttribute('data-state', 'cancelled'))
    expect(within(card).getByRole('alert')).toHaveTextContent('أصبح هذا البريد لمدرب')
    await userEvent.click(within(card).getByTestId('new-instructor-invite-show-offered'))
    expect(await screen.findByRole('dialog', { name: 'خالد المدرب' })).toBeInTheDocument()
  })

  it('a create refusal with a panel (not review / expired) is told on the card, not on a hidden form', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    create.mockRejectedValueOnce(new InstructorInvitationError('تعذّر تجديد الدعوة الآن.', { code: 'unavailable', status: 409, panel: panel({ state: 'cancelled', stateLabel: 'أُلغيت', can: { resend: false, cancel: false } }) }))
    mount()
    const dialog = await openDialogAndCheck('new@emc.test')
    await userEvent.click(await within(dialog).findByTestId('new-instructor-invite-send'))

    const card = await within(dialog).findByTestId('instructor-invitation-panel')
    expect(within(card).getByRole('alert')).toHaveTextContent('تعذّر تجديد الدعوة الآن.')
  })

  it('an email that is already an instructor offers to open that instructor instead of inviting', async () => {
    lookup.mockResolvedValueOnce(lk('instructor', { instructor: { id: 5, name: 'خالد المدرب', email: 'khaled@emc.test' } }))
    mount()
    const dialog = await openDialogAndCheck('khaled@emc.test')

    expect(await within(dialog).findByTestId('new-instructor-invite-existing')).toHaveTextContent('هذا البريد لمدرب موجود')
    expect(within(dialog).queryByTestId('new-instructor-invite-send')).not.toBeInTheDocument()
    await userEvent.click(within(dialog).getByTestId('new-instructor-invite-show-existing'))

    // the instructor's own card opens
    await waitFor(() => expect(screen.queryByTestId('new-instructor-invitation-dialog')).not.toBeInTheDocument())
    expect(await screen.findByRole('dialog', { name: 'خالد المدرب' })).toBeInTheDocument()
    expect(create).not.toHaveBeenCalled()
  })

  it('a refusal with instructor_exists shows the server message and offers to open that instructor', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    create.mockRejectedValueOnce(new InstructorInvitationError('هذا البريد لمدرب موجود.', { code: 'instructor_exists', status: 422, instructor: { id: 5, name: 'خالد المدرب', email: 'khaled@emc.test' } }))
    mount()
    const dialog = await openDialogAndCheck('khaled@emc.test')
    await userEvent.click(await within(dialog).findByTestId('new-instructor-invite-send'))

    expect(await within(dialog).findByTestId('new-instructor-invite-error')).toHaveTextContent('هذا البريد لمدرب موجود.')
    await userEvent.click(within(dialog).getByTestId('new-instructor-invite-show-offered'))
    expect(await screen.findByRole('dialog', { name: 'خالد المدرب' })).toBeInTheDocument()
  })

  it('an account that needs review is referred (no message, no account change) and told so', async () => {
    lookup.mockResolvedValueOnce(lk('needs_review'))
    create.mockResolvedValueOnce({
      panel: panel({ state: 'needs_review', stateLabel: 'بحاجة لمراجعة', mail: { state: 'none', queuedAt: null, sentAt: null, failedAt: null, error: null }, review: { reasonAr: 'حساب قائم' } }),
      created: true,
      renewed: false,
      mailQueued: false,
      mailState: null,
    })
    mount()
    const dialog = await openDialogAndCheck('student@emc.test')

    expect(await within(dialog).findByTestId('new-instructor-invite-review')).toHaveTextContent('يحتاج إلى مراجعة مسؤول مخوَّل')
    await userEvent.click(within(dialog).getByTestId('new-instructor-invite-refer'))

    expect(create).toHaveBeenCalledWith('student@emc.test')
    expect(await within(dialog).findByTestId('instructor-invitation-panel')).toHaveAttribute('data-state', 'needs_review')
    expect(within(dialog).getByTestId('instructor-invitation-review-reason')).toHaveTextContent('حساب قائم')
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('أُحيل البريد للمراجعة'))
  })

  it('an open invitation for the email is shown instead of sending a second one', async () => {
    lookup.mockResolvedValueOnce(lk('open_invitation', { invitation: panel({ id: 3 }) }))
    mount()
    const dialog = await openDialogAndCheck('new@emc.test')

    expect(await within(dialog).findByTestId('new-instructor-invite-open-existing')).toHaveTextContent('لم تُرسل دعوة ثانية')
    expect(within(dialog).getByTestId('instructor-invitation-panel')).toBeInTheDocument()
    expect(create).not.toHaveBeenCalled()
  })

  it('a throttled send keeps the email and tells when to retry, in Arabic', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    create.mockRejectedValueOnce(new InstructorInvitationError('محاولات كثيرة خلال وقت قصير.', { code: 'throttled', status: 429, retryAfter: 40 }))
    mount()
    const dialog = await openDialogAndCheck('new@emc.test')
    await userEvent.click(await within(dialog).findByTestId('new-instructor-invite-send'))

    expect(await within(dialog).findByTestId('new-instructor-invite-error')).toHaveTextContent('محاولات كثيرة خلال وقت قصير. حاول مرة أخرى بعد 40 ثانية.')
    expect(within(dialog).getByTestId('new-instructor-invite-email')).toHaveValue('new@emc.test')
    expect(within(dialog).queryByTestId('instructor-invitation-panel')).not.toBeInTheDocument()
  })
})

describe('instructors page: «الدعوات المرسلة»', () => {
  async function openList() {
    mount()
    await userEvent.click(await screen.findByRole('tab', { name: 'الدعوات المرسلة' }))

    return screen.findByTestId('sent-invitations')
  }

  it('lists the invitations with their state and mail state, and filters by state', async () => {
    list.mockResolvedValue(page([panel(), panel({ id: 10, email: 'other@emc.test', state: 'expired', stateLabel: 'انتهت', mail: { state: 'failed', queuedAt: null, sentAt: null, failedAt: null, error: 'رفض الخادم.' } })], { pending: 1, expired: 1 }))
    const section = await openList()

    const rows = await within(section).findAllByTestId('sent-invitation-row')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByTestId('sent-invitation-state')).toHaveTextContent('بانتظار إكمال البيانات')
    expect(within(rows[0]).getByTestId('sent-invitation-mail')).toHaveTextContent('في طابور الإرسال')
    expect(rows[0]).toHaveTextContent('مسؤول البرامج')
    expect(within(rows[1]).getByTestId('sent-invitation-mail')).toHaveTextContent('رفض الخادم.')

    // the per-state counts the server sends appear in the filter
    expect(within(section).getByRole('option', { name: 'انتهت (1)' })).toBeInTheDocument()
    await userEvent.selectOptions(within(section).getByRole('combobox', { name: 'حالة الدعوة' }), 'expired')
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ state: 'expired', page: 1 }))
  })

  it('resend and cancel ask first, call the course-less routes and reload the list', async () => {
    list.mockResolvedValue(page([panel()]))
    resend.mockResolvedValueOnce({ panel: panel({ mail: { state: 'queued', queuedAt: null, sentAt: null, failedAt: null, error: null } }), mailQueued: true, mailState: 'queued' })
    cancel.mockResolvedValueOnce(panel({ state: 'cancelled', stateLabel: 'أُلغيت', can: { resend: false, cancel: false } }))
    const section = await openList()
    await within(section).findByTestId('sent-invitation-row')
    const before = list.mock.calls.length

    await userEvent.click(within(section).getByTestId('sent-invitation-resend'))
    expect(resend).not.toHaveBeenCalled()
    await userEvent.click(within(screen.getByRole('dialog', { name: 'إعادة إرسال الدعوة؟' })).getByRole('button', { name: 'إعادة الإرسال' }))
    await waitFor(() => expect(resend).toHaveBeenCalledWith(null, 9))
    await waitFor(() => expect(list.mock.calls.length).toBeGreaterThan(before))
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('أُعيد إرسال الدعوة'))

    const afterResend = list.mock.calls.length
    await userEvent.click(await within(section).findByTestId('sent-invitation-cancel'))
    await userEvent.click(within(screen.getByRole('dialog', { name: 'إلغاء الدعوة؟' })).getByRole('button', { name: 'إلغاء الدعوة' }))
    await waitFor(() => expect(cancel).toHaveBeenCalledWith(null, 9))
    await waitFor(() => expect(list.mock.calls.length).toBeGreaterThan(afterResend))
  })

  it('shows a server refusal of an action in Arabic on its row', async () => {
    list.mockResolvedValue(page([panel()]))
    resend.mockRejectedValueOnce(new InstructorInvitationError('الإرسال موقوف من إعدادات البريد، فلا يمكن إعادة إرسال الدعوة الآن.', { code: 'mail_paused', status: 409 }))
    const section = await openList()
    await userEvent.click(await within(section).findByTestId('sent-invitation-resend'))
    await userEvent.click(within(screen.getByRole('dialog', { name: 'إعادة إرسال الدعوة؟' })).getByRole('button', { name: 'إعادة الإرسال' }))

    expect(await within(section).findByRole('alert')).toHaveTextContent('الإرسال موقوف من إعدادات البريد')
  })

  it('when an invitation it saw open comes back completed, the instructors list reloads', async () => {
    list.mockResolvedValueOnce(page([panel()]))
    const section = await openList()
    await within(section).findByTestId('sent-invitation-row')
    const loads = fetchRows.mock.calls.length

    list.mockResolvedValueOnce(page([panel({ state: 'completed', stateLabel: 'اكتملت', completedAt: '2026-12-21T09:00:00Z', can: { resend: false, cancel: false } })]))
    await userEvent.click(within(section).getByTestId('sent-invitations-refresh'))

    expect(await within(section).findByTestId('sent-invitation-row')).toHaveAttribute('data-state', 'completed')
    await waitFor(() => expect(fetchRows.mock.calls.length).toBeGreaterThan(loads))
  })

  it('a filtered list still notices a completion through the completed count, and reloads the instructors', async () => {
    list.mockResolvedValue(page([panel()], { pending: 1, completed: 3 }))
    const section = await openList()
    await within(section).findByTestId('sent-invitation-row')
    await userEvent.selectOptions(within(section).getByRole('combobox', { name: 'حالة الدعوة' }), 'pending')
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ state: 'pending', page: 1 }))
    const loads = fetchRows.mock.calls.length

    // the invitation completed: it leaves the «pending» list, and the completed count grows
    list.mockResolvedValue(page([], { pending: 0, completed: 4 }))
    await userEvent.click(within(section).getByTestId('sent-invitations-refresh'))

    await waitFor(() => expect(fetchRows.mock.calls.length).toBeGreaterThan(loads))
  })

  it('what was seen open survives a tab switch: back on the list, a completion reloads the instructors', async () => {
    list.mockResolvedValue(page([panel()]))
    const section = await openList()
    await within(section).findByTestId('sent-invitation-row')

    await userEvent.click(screen.getByRole('tab', { name: 'المدربون' }))
    expect(await screen.findByText('خالد المدرب')).toBeInTheDocument()
    const loads = fetchRows.mock.calls.length

    list.mockResolvedValue(page([panel({ state: 'completed', stateLabel: 'اكتملت', completedAt: '2026-12-21T09:00:00Z', can: { resend: false, cancel: false } })]))
    await userEvent.click(screen.getByRole('tab', { name: 'الدعوات المرسلة' }))

    expect(await screen.findByTestId('sent-invitation-row')).toHaveAttribute('data-state', 'completed')
    await waitFor(() => expect(fetchRows.mock.calls.length).toBeGreaterThan(loads))
  })

  it('when the last row of the last page goes away, the list steps back a page', async () => {
    list.mockResolvedValueOnce({ items: [panel({ id: 30 })], currentPage: 1, lastPage: 2, total: 21, counts: {} })
    const section = await openList()
    await within(section).findByTestId('sent-invitation-row')
    list.mockResolvedValueOnce({ items: [], currentPage: 2, lastPage: 1, total: 20, counts: {} })
    list.mockResolvedValue({ items: [panel({ id: 31 })], currentPage: 1, lastPage: 1, total: 20, counts: {} })
    await userEvent.click(within(section).getByTestId('sent-invitations-next'))

    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ state: 'all', page: 1 }))
    expect(await within(section).findByTestId('sent-invitation-row')).toHaveAttribute('data-id', '31')
  })

  it('only the shown tab points at a panel (aria-controls)', async () => {
    mount()
    const instructorsTab = await screen.findByRole('tab', { name: 'المدربون' })
    expect(instructorsTab).toHaveAttribute('aria-controls', 'instructors-panel-instructors')
    expect(document.getElementById('instructors-panel-instructors')).not.toBeNull()
    expect(screen.getByRole('tab', { name: 'الدعوات المرسلة' })).not.toHaveAttribute('aria-controls')
  })

  it('an empty list says so and points to «دعوة مدرب جديد»', async () => {
    const section = await openList()
    expect(await within(section).findByTestId('sent-invitations-empty')).toHaveTextContent('لم تُرسل دعوات بعد')
  })
})
