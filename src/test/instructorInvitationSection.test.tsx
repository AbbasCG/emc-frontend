import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import InstructorInvitationSection from '@/components/programs/InstructorInvitationSection'
import {
  InstructorInvitationError,
  type InvitationLookup,
  type InvitationPanel,
} from '@/api/instructorInvitationApi'
import * as api from '@/api/instructorInvitationApi'

/**
 * «دعوة مدرب جديد» inside the course form's instructor field, and the invitation panel on the course: the lookup states, the
 * confirmation, the draft-first order, double-press protection, the separate mail state, and resend / cancel driven by `can`.
 */
vi.mock('@/api/instructorInvitationApi', async (orig) => ({
  ...(await orig<typeof import('@/api/instructorInvitationApi')>()),
  lookupInstructorEmail: vi.fn(),
  fetchCourseInstructorInvitation: vi.fn(),
  createInstructorInvitation: vi.fn(),
  resendInstructorInvitation: vi.fn(),
  cancelInstructorInvitation: vi.fn(),
}))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn() } }))

const lookup = api.lookupInstructorEmail as unknown as ReturnType<typeof vi.fn>
const fetchPanel = api.fetchCourseInstructorInvitation as unknown as ReturnType<typeof vi.fn>
const create = api.createInstructorInvitation as unknown as ReturnType<typeof vi.fn>
const resend = api.resendInstructorInvitation as unknown as ReturnType<typeof vi.fn>
const cancel = api.cancelInstructorInvitation as unknown as ReturnType<typeof vi.fn>

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
})

function panel(over: Partial<InvitationPanel> = {}): InvitationPanel {
  return {
    id: 7,
    courseId: 12,
    email: 'demo.instructor@emc.test',
    state: 'pending',
    stateLabel: 'بانتظار إكمال البيانات',
    createdAt: '2026-12-03T10:00:00Z',
    createdBy: 'مسؤول البرامج',
    expiresAt: '2026-12-06T10:00:00Z',
    completedAt: null,
    cancelledAt: null,
    mail: { state: 'sent', queuedAt: null, sentAt: '2026-12-03T10:01:00Z', failedAt: null, error: null },
    can: { resend: true, cancel: true },
    review: null,
    ...over,
  }
}

function lk(state: InvitationLookup['state'], over: Partial<InvitationLookup> = {}): InvitationLookup {
  return { state, instructor: null, invitation: null, ...over }
}

type Over = Partial<Omit<React.ComponentProps<typeof InstructorInvitationSection>, 'ensureCourse' | 'onSelectExisting'>>
function mount(over: Over = {}) {
  const ensureCourse = vi.fn<() => Promise<number | null>>().mockResolvedValue(12)
  const onSelectExisting = vi.fn()
  render(
    <InstructorInvitationSection
      courseId={null}
      courseTitle="التسويق الرقمي"
      canInvite
      showEntry
      searchText=""
      hasChosenInstructor={false}
      ensureCourse={ensureCourse}
      onSelectExisting={onSelectExisting}
      {...over}
    />,
  )

  return { ensureCourse, onSelectExisting }
}

async function enterEmail(value: string) {
  await userEvent.click(await screen.findByTestId('instructor-invite-open'))
  const input = screen.getByTestId('instructor-invite-email')
  await userEvent.clear(input)
  await userEvent.type(input, value)
  await userEvent.click(screen.getByTestId('instructor-invite-check'))
}

beforeEach(() => {
  vi.clearAllMocks()
  for (const f of [lookup, fetchPanel, create, resend, cancel]) f.mockReset()
  fetchPanel.mockResolvedValue(null)
})

describe('instructor invitation entry', () => {
  it('shows «دعوة مدرب جديد» when nobody matched, and prefills the email from the search text when it is one', async () => {
    mount({ searchText: 'sara@emc.test' })
    await userEvent.click(await screen.findByTestId('instructor-invite-open'))

    expect(screen.getByTestId('instructor-invite-email')).toHaveValue('sara@emc.test')
  })

  it('does not prefill a search text that is not an email', async () => {
    mount({ searchText: 'سارة' })
    await userEvent.click(await screen.findByTestId('instructor-invite-open'))

    expect(screen.getByTestId('instructor-invite-email')).toHaveValue('')
  })

  it('hides the entry for a viewer without the permission, and while an instructor is chosen or the picker still has matches', () => {
    const a = render(<InstructorInvitationSection courseId={null} courseTitle="x" canInvite={false} showEntry searchText="" hasChosenInstructor={false} ensureCourse={vi.fn()} onSelectExisting={vi.fn()} />)
    expect(screen.queryByTestId('instructor-invite-open')).not.toBeInTheDocument()
    expect(fetchPanel).not.toHaveBeenCalled()
    a.unmount()

    const b = render(<InstructorInvitationSection courseId={null} courseTitle="x" canInvite showEntry={false} searchText="" hasChosenInstructor={false} ensureCourse={vi.fn()} onSelectExisting={vi.fn()} />)
    expect(screen.queryByTestId('instructor-invite-open')).not.toBeInTheDocument()
    b.unmount()

    render(<InstructorInvitationSection courseId={null} courseTitle="x" canInvite showEntry searchText="" hasChosenInstructor ensureCourse={vi.fn()} onSelectExisting={vi.fn()} />)
    expect(screen.queryByTestId('instructor-invite-open')).not.toBeInTheDocument()
  })

  it('rejects an invalid email without calling the server', async () => {
    mount()
    await enterEmail('not-an-email')

    expect(await screen.findByTestId('instructor-invite-error')).toHaveTextContent('أدخل بريدًا إلكترونيًا صحيحًا.')
    expect(lookup).not.toHaveBeenCalled()
  })
})

describe('lookup states', () => {
  it('available: confirms with the course name and the email, then saves the draft FIRST and creates the invitation for the new course id', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    const order: string[] = []
    const props = mount()
    props.ensureCourse.mockImplementation(async () => { order.push('draft'); return 12 })
    create.mockImplementation(async (id: number, email: string) => { order.push(`invite:${id}:${email}`); return { panel: panel(), created: true } })

    await enterEmail('demo.instructor@emc.test')
    const confirm = await screen.findByTestId('instructor-invite-confirm')
    expect(confirm).toHaveTextContent('التسويق الرقمي')
    expect(confirm).toHaveTextContent('demo.instructor@emc.test')
    expect(screen.getByTestId('instructor-invite-send')).toHaveTextContent('حفظ المسودة وإرسال الدعوة')

    await userEvent.click(screen.getByTestId('instructor-invite-send'))

    expect(await screen.findByTestId('instructor-invitation-panel')).toHaveAttribute('data-state', 'pending')
    expect(order).toEqual(['draft', 'invite:12:demo.instructor@emc.test'])
    expect(screen.getByTestId('instructor-invitation-state')).toHaveTextContent('بانتظار إكمال البيانات')
  })

  it('a double press sends ONE draft save and ONE invitation', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    let release!: (v: number | null) => void
    const props = mount()
    props.ensureCourse.mockImplementation(() => new Promise((res) => { release = res }))
    create.mockResolvedValue({ panel: panel(), created: true })

    await enterEmail('demo.instructor@emc.test')
    const send = await screen.findByTestId('instructor-invite-send')
    await userEvent.dblClick(send)
    release(12)

    await screen.findByTestId('instructor-invitation-panel')
    expect(props.ensureCourse).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('the send button always says «حفظ المسودة وإرسال الدعوة» (a new course and an existing draft)', async () => {
    lookup.mockResolvedValue(lk('available'))
    const a = render(<InstructorInvitationSection courseId={12} courseTitle="x" courseIsDraft canInvite showEntry searchText="" hasChosenInstructor={false} ensureCourse={vi.fn()} onSelectExisting={vi.fn()} />)
    await enterEmail('demo.instructor@emc.test')
    expect((await screen.findByTestId('instructor-invite-send')).textContent).toBe('حفظ المسودة وإرسال الدعوة')
    a.unmount()
    mount()
    await enterEmail('demo.instructor@emc.test')
    expect((await screen.findByTestId('instructor-invite-send')).textContent).toBe('حفظ المسودة وإرسال الدعوة')
  })

  it('a course that is not a draft gets no invite entry, only a short explanation', () => {
    render(<InstructorInvitationSection courseId={12} courseTitle="x" courseIsDraft={false} canInvite showEntry searchText="" hasChosenInstructor={false} ensureCourse={vi.fn()} onSelectExisting={vi.fn()} />)

    expect(screen.queryByTestId('instructor-invite-open')).not.toBeInTheDocument()
    expect(screen.getByTestId('instructor-invite-not-draft')).toHaveTextContent('الدعوة متاحة للدورات في حالة المسودة فقط')
  })

  it('an existing invitation still shows on a non-draft course (status and actions come from `can`)', async () => {
    fetchPanel.mockResolvedValueOnce(panel({ state: 'completed', stateLabel: 'اكتملت', can: { resend: false, cancel: false } }))
    render(<InstructorInvitationSection courseId={12} courseTitle="x" courseIsDraft={false} canInvite showEntry={false} searchText="" hasChosenInstructor={false} ensureCourse={vi.fn()} onSelectExisting={vi.fn()} />)

    expect(await screen.findByTestId('instructor-invitation-panel')).toHaveAttribute('data-state', 'completed')
    expect(screen.queryByTestId('instructor-invite-not-draft')).not.toBeInTheDocument()
  })

  it('on an existing course the course is saved FIRST (ensureCourse), then the invitation is created, once', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    create.mockResolvedValueOnce({ panel: panel(), created: true })
    const props = mount({ courseId: 12 })

    await enterEmail('demo.instructor@emc.test')
    await userEvent.dblClick(await screen.findByTestId('instructor-invite-send'))

    await screen.findByTestId('instructor-invitation-panel')
    expect(create).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledWith(12, 'demo.instructor@emc.test')
    expect(props.ensureCourse).toHaveBeenCalledTimes(1)
  })

  it('when the draft cannot be saved nothing is invited and the typed email is kept', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    const props = mount()
    props.ensureCourse.mockResolvedValue(null)

    await enterEmail('demo.instructor@emc.test')
    await userEvent.click(await screen.findByTestId('instructor-invite-send'))

    await waitFor(() => expect(props.ensureCourse).toHaveBeenCalled())
    expect(create).not.toHaveBeenCalled()
    expect(screen.getByTestId('instructor-invite-email')).toHaveValue('demo.instructor@emc.test')
    expect(screen.getByTestId('instructor-invite-send')).toBeEnabled()
  })

  it('instructor: offers the existing instructor through the normal selection path, with no invitation', async () => {
    lookup.mockResolvedValueOnce(lk('instructor', { instructor: { id: 5, name: 'خالد المدرب', email: 'khaled@emc.test' } }))
    const props = mount()

    await enterEmail('khaled@emc.test')
    expect(await screen.findByTestId('instructor-invite-existing')).toHaveTextContent('خالد المدرب')
    await userEvent.click(screen.getByTestId('instructor-invite-pick-existing'))

    expect(props.onSelectExisting).toHaveBeenCalledWith({ id: 5, name: 'خالد المدرب', email: 'khaled@emc.test' })
    expect(create).not.toHaveBeenCalled()
    expect(props.ensureCourse).not.toHaveBeenCalled()
  })

  const REVIEW_PANEL = (over: Partial<InvitationPanel> = {}) => panel({
    state: 'needs_review', stateLabel: 'بحاجة لمراجعة', expiresAt: null,
    mail: { state: 'none', queuedAt: null, sentAt: null, failedAt: null, error: null },
    can: { resend: false, cancel: true },
    review: { reasonAr: 'البريد يخص حسابًا قائمًا ويحتاج مراجعة' },
    ...over,
  })

  it('needs_review: ONE neutral message (no role, nothing about the account), says nothing is changed, offers «إحالة للمراجعة» and never the normal send', async () => {
    lookup.mockResolvedValueOnce(lk('needs_review'))
    mount()

    await enterEmail('someone@emc.test')
    const box = await screen.findByTestId('instructor-invite-review')
    expect(box).toHaveAttribute('data-lookup-state', 'needs_review')
    expect(box).toHaveTextContent('يخص حسابًا قائمًا ويحتاج إلى مراجعة مسؤول مخوَّل')
    expect(box).toHaveTextContent('لا يتغيّر دور الحساب ولا صلاحياته')
    expect(box.textContent).not.toMatch(/طالب|معطَّل|محذوف|بدور آخر/)
    expect(screen.getByTestId('instructor-invite-refer')).toHaveTextContent('إحالة للمراجعة')
    expect(screen.queryByTestId('instructor-invite-send')).not.toBeInTheDocument()
    expect(create).not.toHaveBeenCalled()
  })

  it('«إحالة للمراجعة»: saves the course first, calls the create route and shows the returned panel as «بحاجة لمراجعة» with the reason and only cancel', async () => {
    lookup.mockResolvedValueOnce(lk('needs_review'))
    const order: string[] = []
    const props = mount()
    props.ensureCourse.mockImplementation(async () => { order.push('save'); return 12 })
    create.mockImplementation(async (id: number, email: string) => {
      order.push(`create:${id}:${email}`)
      throw new InstructorInvitationError('هذا البريد يخص حسابًا قائمًا.', { code: 'account_needs_review', status: 409, panel: REVIEW_PANEL() })
    })

    await enterEmail('someone@emc.test')
    await userEvent.dblClick(await screen.findByTestId('instructor-invite-refer'))

    const p = await screen.findByTestId('instructor-invitation-panel')
    expect(p).toHaveAttribute('data-state', 'needs_review')
    expect(screen.getByTestId('instructor-invitation-state')).toHaveTextContent('بحاجة لمراجعة')
    expect(screen.getByTestId('instructor-invitation-review-reason')).toHaveTextContent('البريد يخص حسابًا قائمًا ويحتاج مراجعة')
    expect(p).toHaveTextContent('لم تُرسل رسالة، ولم يتغيّر دور الحساب ولا صلاحياته')
    expect(screen.getByTestId('instructor-invitation-mail')).toHaveAttribute('data-mail-state', 'none')
    expect(screen.queryByTestId('instructor-invitation-resend')).not.toBeInTheDocument()
    expect(screen.getByTestId('instructor-invitation-cancel')).toBeInTheDocument()
    expect(order).toEqual(['save', 'create:12:someone@emc.test'])
    // an invitation waiting for review blocks a second one until it is cancelled
    expect(screen.queryByTestId('instructor-invite-open')).not.toBeInTheDocument()
    const toast = (await import('@/lib/toast')).default as unknown as { success: ReturnType<typeof vi.fn> }
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('«إحالة للمراجعة» also reads a plain 2xx answer whose panel is needs_review', async () => {
    lookup.mockResolvedValueOnce(lk('needs_review'))
    create.mockResolvedValueOnce({ panel: REVIEW_PANEL(), created: true })
    mount({ courseId: 12 })

    await enterEmail('someone@emc.test')
    await userEvent.click(await screen.findByTestId('instructor-invite-refer'))

    expect(await screen.findByTestId('instructor-invitation-panel')).toHaveAttribute('data-state', 'needs_review')
    const toast = (await import('@/lib/toast')).default as unknown as { success: ReturnType<typeof vi.fn>; warning: ReturnType<typeof vi.fn> }
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.warning).toHaveBeenCalled()
  })

  it('«إحالة للمراجعة» with a course that cannot be saved refers nothing', async () => {
    lookup.mockResolvedValueOnce(lk('needs_review'))
    const props = mount()
    props.ensureCourse.mockResolvedValue(null)

    await enterEmail('someone@emc.test')
    await userEvent.click(await screen.findByTestId('instructor-invite-refer'))

    await waitFor(() => expect(props.ensureCourse).toHaveBeenCalled())
    expect(create).not.toHaveBeenCalled()
    expect(screen.queryByTestId('instructor-invitation-panel')).not.toBeInTheDocument()
    expect(screen.getByTestId('instructor-invite-refer')).toBeEnabled()
  })

  it('an instructor account without a profile row cannot be chosen: the message says so and nothing is offered', async () => {
    lookup.mockResolvedValueOnce(lk('instructor', { instructor: { id: null, name: 'خالد', email: 'khaled@emc.test' } }))
    const props = mount()

    await enterEmail('khaled@emc.test')
    expect(await screen.findByTestId('instructor-invite-no-profile')).toHaveTextContent('ملفه التدريبي غير مكتمل')
    expect(screen.queryByTestId('instructor-invite-pick-existing')).not.toBeInTheDocument()
    expect(props.onSelectExisting).not.toHaveBeenCalled()
  })

  it('open_invitation on THIS course: shows the existing one and sends nothing', async () => {
    lookup.mockResolvedValueOnce(lk('open_invitation', { invitation: panel() }))
    mount({ courseId: 12 })

    await enterEmail('demo.instructor@emc.test')
    expect(await screen.findByTestId('instructor-invite-open-existing')).toHaveTextContent('بانتظار إكمال البيانات')
    expect(screen.queryByTestId('instructor-invite-send')).not.toBeInTheDocument()
    expect(create).not.toHaveBeenCalled()
  })

  it.each([
    ['a saved course', 12],
    ['a course not saved yet', null],
  ])('a course-less open invitation (instructors page) on %s is «elsewhere»: the note and where to find it, never «إعادة إرسال الدعوة»', async (_label, courseId) => {
    lookup.mockResolvedValueOnce(lk('open_invitation', { invitation: panel({ courseId: null }) }))
    mount({ courseId })

    await enterEmail('demo.instructor@emc.test')
    const note = await screen.findByTestId('instructor-invite-open-other-course')
    expect(note).toHaveTextContent('من صفحة المدربين')
    expect(screen.getByTestId('instructor-invite-without-course-hint')).toHaveTextContent('«الدعوات المرسلة»')
    expect(screen.queryByTestId('instructor-invite-open-existing')).not.toBeInTheDocument()
    expect(note).not.toHaveTextContent('إعادة إرسال الدعوة')
    expect(screen.queryByTestId('instructor-invite-send')).not.toBeInTheDocument()
    expect(create).not.toHaveBeenCalled()
  })

  it('an open invitation of ANOTHER course that came with a panel is «elsewhere» too', async () => {
    lookup.mockResolvedValueOnce(lk('open_invitation', { invitation: panel({ courseId: 99 }) }))
    mount({ courseId: 12 })

    await enterEmail('demo.instructor@emc.test')
    expect(await screen.findByTestId('instructor-invite-open-other-course')).toHaveTextContent('على دورة أخرى')
    expect(screen.queryByTestId('instructor-invite-open-existing')).not.toBeInTheDocument()
  })
})

describe('create refusals', () => {
  async function sendWith(err: unknown) {
    lookup.mockResolvedValueOnce(lk('available'))
    create.mockRejectedValueOnce(err)
    const props = mount({ courseId: 12 })
    await enterEmail('demo.instructor@emc.test')
    await userEvent.click(await screen.findByTestId('instructor-invite-send'))

    return props
  }

  it('instructor_exists offers the existing instructor', async () => {
    const props = await sendWith(new InstructorInvitationError('هذا البريد لمدرب موجود.', { code: 'instructor_exists', status: 422, instructor: { id: 5, name: 'خالد', email: 'k@emc.test' } }))

    expect(await screen.findByTestId('instructor-invite-error')).toHaveTextContent('هذا البريد لمدرب موجود.')
    await userEvent.click(screen.getByRole('button', { name: /اختيار خالد/ }))
    expect(props.onSelectExisting).toHaveBeenCalledWith({ id: 5, name: 'خالد', email: 'k@emc.test' })
  })

  it('account_needs_review shows the invitation as «بحاجة لمراجعة» with no resend action', async () => {
    await sendWith(new InstructorInvitationError('الحساب بحاجة لمراجعة.', {
      code: 'account_needs_review',
      status: 409,
      panel: panel({ state: 'needs_review', stateLabel: 'بحاجة لمراجعة', mail: { state: 'none', queuedAt: null, sentAt: null, failedAt: null, error: null }, can: { resend: false, cancel: true } }),
    }))

    const p = await screen.findByTestId('instructor-invitation-panel')
    expect(p).toHaveAttribute('data-state', 'needs_review')
    expect(screen.getByTestId('instructor-invitation-state')).toHaveTextContent('بحاجة لمراجعة')
    expect(screen.queryByTestId('instructor-invitation-resend')).not.toBeInTheDocument()
  })

  it('course_has_instructor is told in Arabic and nothing changes', async () => {
    await sendWith(new InstructorInvitationError('للدورة مدرب بالفعل.', { code: 'course_has_instructor', status: 409 }))

    expect(await screen.findByTestId('instructor-invite-error')).toHaveTextContent('للدورة مدرب بالفعل.')
    expect(screen.queryByTestId('instructor-invitation-panel')).not.toBeInTheDocument()
  })

  it('an identical open invitation (200) shows it without claiming a new message was sent', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    create.mockResolvedValueOnce({ panel: panel(), created: false })
    mount({ courseId: 12 })
    await enterEmail('demo.instructor@emc.test')
    await userEvent.click(await screen.findByTestId('instructor-invite-send'))

    await screen.findByTestId('instructor-invitation-panel')
    const toast = (await import('@/lib/toast')).default as unknown as { success: ReturnType<typeof vi.fn>; message: ReturnType<typeof vi.fn> }
    expect(toast.message).toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('saved with the mail held back (mail.state skipped, mail_queued false): says so, never «sent»', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    create.mockResolvedValueOnce({ panel: panel({ mail: { state: 'skipped', queuedAt: null, sentAt: null, failedAt: null, error: null } }), created: true, mailQueued: false })
    mount({ courseId: 12 })

    await enterEmail('demo.instructor@emc.test')
    await userEvent.click(await screen.findByTestId('instructor-invite-send'))

    await screen.findByTestId('instructor-invitation-panel')
    const toast = (await import('@/lib/toast')).default as unknown as { success: ReturnType<typeof vi.fn>; warning: ReturnType<typeof vi.fn> }
    expect(toast.warning).toHaveBeenCalledWith('حُفظت الدعوة لكن الإرسال موقوف من إعدادات البريد')
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('throttled (429): shows the Arabic message with the retry hint, keeps the email and the form', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    create.mockRejectedValueOnce(new InstructorInvitationError('محاولات كثيرة.', { code: 'throttled', status: 429, retryAfter: 30 }))
    mount({ courseId: 12 })

    await enterEmail('demo.instructor@emc.test')
    await userEvent.click(await screen.findByTestId('instructor-invite-send'))

    expect(await screen.findByTestId('instructor-invite-error')).toHaveTextContent('محاولات كثيرة. حاول مرة أخرى بعد 30 ثانية.')
    expect(screen.getByTestId('instructor-invite-email')).toHaveValue('demo.instructor@emc.test')
    expect(screen.queryByTestId('instructor-invitation-panel')).not.toBeInTheDocument()
  })

  it('throttled lookup without a retry value still hints to wait', async () => {
    lookup.mockRejectedValueOnce(new InstructorInvitationError('محاولات كثيرة.', { code: 'throttled', status: 429 }))
    mount({ courseId: 12 })

    await enterEmail('demo.instructor@emc.test')

    expect(await screen.findByTestId('instructor-invite-error')).toHaveTextContent('حاول مرة أخرى بعد قليل.')
  })

  it('email_has_open_invitation: the generic message only, no panel appears', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    create.mockRejectedValueOnce(new InstructorInvitationError('توجد دعوة مفتوحة لهذا البريد.', { code: 'email_has_open_invitation', status: 409 }))
    mount({ courseId: 12 })

    await enterEmail('demo.instructor@emc.test')
    await userEvent.click(await screen.findByTestId('instructor-invite-send'))

    expect(await screen.findByTestId('instructor-invite-error')).toHaveTextContent('توجد دعوة مفتوحة لهذا البريد.')
    expect(screen.queryByTestId('instructor-invitation-panel')).not.toBeInTheDocument()
  })

  it('email_has_open_invitation for a course-less invitation (instructors page): the server message plus where to find it', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    create.mockRejectedValueOnce(new InstructorInvitationError('توجد دعوة مفتوحة لهذا البريد من صفحة المدربين (دون دورة). أكملها أو ألغها أولًا.', { code: 'email_has_open_invitation', status: 409, withoutCourse: true }))
    mount({ courseId: 12 })

    await enterEmail('demo.instructor@emc.test')
    await userEvent.click(await screen.findByTestId('instructor-invite-send'))

    const err = await screen.findByTestId('instructor-invite-error')
    expect(err).toHaveTextContent('من صفحة المدربين (دون دورة)')
    expect(err).toHaveTextContent('«الدعوات المرسلة»')
    expect(screen.queryByTestId('instructor-invitation-panel')).not.toBeInTheDocument()
  })

  it('course_not_draft from the server: its message is shown', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    create.mockRejectedValueOnce(new InstructorInvitationError('الدعوة متاحة للدورات في حالة المسودة فقط.', { code: 'course_not_draft', status: 409 }))
    mount({ courseId: 12 })

    await enterEmail('demo.instructor@emc.test')
    await userEvent.click(await screen.findByTestId('instructor-invite-send'))

    expect(await screen.findByTestId('instructor-invite-error')).toHaveTextContent('المسودة فقط')
  })
})

describe('invitation panel on the course', () => {
  it('loads the latest invitation for the course and shows state and mail state SEPARATELY', async () => {
    fetchPanel.mockResolvedValueOnce(panel({ mail: { state: 'failed', queuedAt: null, sentAt: null, failedAt: '2026-12-03T10:02:00Z', error: 'رفض خادم البريد الرسالة.' } }))
    mount({ courseId: 12, showEntry: false })

    const state = await screen.findByTestId('instructor-invitation-state')
    expect(state).toHaveTextContent('بانتظار إكمال البيانات')
    const mail = screen.getByTestId('instructor-invitation-mail')
    expect(mail).toHaveAttribute('data-mail-state', 'failed')
    expect(mail).toHaveTextContent('فشل إرسال الرسالة')
    expect(mail).toHaveTextContent('رفض خادم البريد الرسالة.')
    expect(fetchPanel).toHaveBeenCalledWith(12)
  })

  it.each([
    ['pending', 'بانتظار إكمال البيانات'],
    ['completed', 'اكتملت'],
    ['expired', 'انتهت'],
    ['cancelled', 'أُلغيت'],
    ['needs_review', 'بحاجة لمراجعة'],
  ] as const)('shows the %s state in Arabic', async (state, label) => {
    fetchPanel.mockResolvedValueOnce(panel({ state, stateLabel: label }))
    mount({ courseId: 12, showEntry: false })

    expect(await screen.findByTestId('instructor-invitation-state')).toHaveTextContent(label)
  })

  it.each([
    ['queued', 'في طابور الإرسال'],
    ['sent', 'أُرسلت الرسالة'],
    ['none', 'لم تُرسل رسالة'],
    ['skipped', 'الإرسال موقوف من إعدادات البريد'],
  ] as const)('shows the %s mail state', async (state, text) => {
    fetchPanel.mockResolvedValueOnce(panel({ mail: { state, queuedAt: null, sentAt: null, failedAt: null, error: null } }))
    mount({ courseId: 12, showEntry: false })

    expect(await screen.findByTestId('instructor-invitation-mail')).toHaveTextContent(text)
  })

  it('a needs_review invitation shows why an authorised admin has to look at it', async () => {
    fetchPanel.mockResolvedValueOnce(panel({
      state: 'needs_review', stateLabel: 'بحاجة لمراجعة', can: { resend: false, cancel: true },
      review: { reasonAr: 'البريد يخص حسابًا قائمًا ويحتاج مراجعة' },
    }))
    mount({ courseId: 12, showEntry: false })

    expect(await screen.findByTestId('instructor-invitation-review-reason')).toHaveTextContent('البريد يخص حسابًا قائمًا ويحتاج مراجعة')
    expect(screen.queryByTestId('instructor-invitation-resend')).not.toBeInTheDocument()
  })

  it('shows resend / cancel only when the server says `can`', async () => {
    fetchPanel.mockResolvedValueOnce(panel({ can: { resend: false, cancel: false } }))
    mount({ courseId: 12, showEntry: false })

    await screen.findByTestId('instructor-invitation-panel')
    expect(screen.queryByTestId('instructor-invitation-resend')).not.toBeInTheDocument()
    expect(screen.queryByTestId('instructor-invitation-cancel')).not.toBeInTheDocument()
  })

  it('resend refused with mail_paused shows the server message and keeps the panel', async () => {
    fetchPanel.mockResolvedValueOnce(panel())
    resend.mockRejectedValueOnce(new InstructorInvitationError('الإرسال موقوف من إعدادات البريد.', { code: 'mail_paused', status: 409 }))
    mount({ courseId: 12, showEntry: false })

    await userEvent.click(await screen.findByTestId('instructor-invitation-resend'))

    expect(await screen.findByRole('alert')).toHaveTextContent('الإرسال موقوف من إعدادات البريد.')
    expect(screen.getByTestId('instructor-invitation-panel')).toBeInTheDocument()
  })

  it('resend rotates the link once (double press = one request) and shows the new state', async () => {
    fetchPanel.mockResolvedValueOnce(panel({ mail: { state: 'failed', queuedAt: null, sentAt: null, failedAt: null, error: 'فشل.' } }))
    let release!: (v: { panel: InvitationPanel; mailQueued: boolean | null; mailState: 'queued' | 'skipped' | 'failed' | null }) => void
    resend.mockImplementation(() => new Promise((res) => { release = res }))
    mount({ courseId: 12, showEntry: false })

    await userEvent.dblClick(await screen.findByTestId('instructor-invitation-resend'))
    release({ panel: panel({ mail: { state: 'queued', queuedAt: '2026-12-03T10:05:00Z', sentAt: null, failedAt: null, error: null } }), mailQueued: true, mailState: 'queued' })

    await waitFor(() => expect(screen.getByTestId('instructor-invitation-mail')).toHaveAttribute('data-mail-state', 'queued'))
    expect(resend).toHaveBeenCalledTimes(1)
    expect(resend).toHaveBeenCalledWith(12, 7)
  })

  it('cancel asks first, then cancels', async () => {
    fetchPanel.mockResolvedValueOnce(panel())
    cancel.mockResolvedValueOnce(panel({ state: 'cancelled', stateLabel: 'أُلغيت', can: { resend: false, cancel: false } }))
    mount({ courseId: 12, showEntry: false })

    await userEvent.click(await screen.findByTestId('instructor-invitation-cancel'))
    expect(cancel).not.toHaveBeenCalled()
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'إلغاء الدعوة' }))

    await waitFor(() => expect(screen.getByTestId('instructor-invitation-state')).toHaveTextContent('أُلغيت'))
    expect(cancel).toHaveBeenCalledWith(12, 7)
    expect(screen.queryByTestId('instructor-invitation-cancel')).not.toBeInTheDocument()
  })

  it('a pending invitation hides «دعوة مدرب جديد» (no second invitation), a cancelled one brings it back', async () => {
    fetchPanel.mockResolvedValueOnce(panel())
    const a = render(<InstructorInvitationSection courseId={12} courseTitle="x" canInvite showEntry searchText="" hasChosenInstructor={false} ensureCourse={vi.fn()} onSelectExisting={vi.fn()} />)
    await screen.findByTestId('instructor-invitation-panel')
    expect(screen.queryByTestId('instructor-invite-open')).not.toBeInTheDocument()
    a.unmount()

    fetchPanel.mockResolvedValueOnce(panel({ state: 'cancelled', stateLabel: 'أُلغيت', can: { resend: false, cancel: false } }))
    render(<InstructorInvitationSection courseId={12} courseTitle="x" canInvite showEntry searchText="" hasChosenInstructor={false} ensureCourse={vi.fn()} onSelectExisting={vi.fn()} />)
    await screen.findByTestId('instructor-invitation-panel')
    expect(screen.getByTestId('instructor-invite-open')).toBeInTheDocument()
  })

  it('choosing another instructor warns that the open invitation is cancelled when the course is saved', async () => {
    fetchPanel.mockResolvedValueOnce(panel())
    mount({ courseId: 12, showEntry: false, hasChosenInstructor: true })

    expect(await screen.findByText(/تُلغى هذه الدعوة تلقائيًا عند حفظ الدورة/)).toBeInTheDocument()
  })

  it('a slow GET that started before the invitation was created never overwrites it', async () => {
    let late!: (v: InvitationPanel | null) => void
    fetchPanel.mockImplementationOnce(() => new Promise((res) => { late = res }))
    create.mockResolvedValueOnce({ panel: panel(), created: true })
    lookup.mockResolvedValueOnce(lk('available'))
    // the course id appears (the draft was just saved) -> the effect starts a GET that will answer "no invitation"
    const props = {
      courseTitle: 'x', canInvite: true, showEntry: true, searchText: '', hasChosenInstructor: false, onSelectExisting: vi.fn(),
      ensureCourse: vi.fn().mockResolvedValue(12),
    }
    const view = render(<InstructorInvitationSection courseId={null} {...props} />)
    await enterEmail('demo.instructor@emc.test')
    view.rerender(<InstructorInvitationSection courseId={12} {...props} />)
    await userEvent.click(await screen.findByTestId('instructor-invite-send'))
    await screen.findByTestId('instructor-invitation-panel')

    late(null)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByTestId('instructor-invitation-panel')).toBeInTheDocument()
  })

  it('a failed load says so instead of hiding the panel', async () => {
    fetchPanel.mockRejectedValueOnce(new InstructorInvitationError('خطأ', { status: 500 }))
    mount({ courseId: 12, showEntry: false })

    expect(await screen.findByText('تعذّر تحميل حالة الدعوة. حاول التحديث.')).toBeInTheDocument()
  })
})

describe('expired invitations, other-course invitations and the mail outcome', () => {
  type Toast = { success: ReturnType<typeof vi.fn>; warning: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn>; message: ReturnType<typeof vi.fn> }
  const getToast = async () => (await import('@/lib/toast')).default as unknown as Toast

  it('an expired invitation hides the invite entry and offers only the resend (driven by `can`)', async () => {
    fetchPanel.mockResolvedValueOnce(panel({ state: 'expired', stateLabel: 'انتهت', can: { resend: true, cancel: true } }))
    mount({ courseId: 12, showEntry: true })

    expect(await screen.findByTestId('instructor-invitation-panel')).toHaveAttribute('data-state', 'expired')
    expect(screen.queryByTestId('instructor-invite-open')).not.toBeInTheDocument()
    expect(screen.getByTestId('instructor-invitation-resend')).toBeInTheDocument()
  })

  it('lookup is asked about THIS course when it exists, and about nothing when it does not yet', async () => {
    lookup.mockResolvedValue(lk('available'))
    const a = mount({ courseId: 12 })
    await enterEmail('demo.instructor@emc.test')
    await screen.findByTestId('instructor-invite-send')
    expect(lookup).toHaveBeenLastCalledWith('demo.instructor@emc.test', 12)
    expect(a.ensureCourse).not.toHaveBeenCalled()
  })

  it('lookup before the course exists passes no course id', async () => {
    lookup.mockResolvedValue(lk('available'))
    mount()
    await enterEmail('demo.instructor@emc.test')
    await screen.findByTestId('instructor-invite-send')
    expect(lookup).toHaveBeenLastCalledWith('demo.instructor@emc.test', null)
  })

  it('open_invitation WITHOUT a panel (it lives on another course): one generic message, nothing else, no send', async () => {
    lookup.mockResolvedValueOnce(lk('open_invitation'))
    mount({ courseId: 12 })

    await enterEmail('demo.instructor@emc.test')
    expect(await screen.findByTestId('instructor-invite-open-other-course')).toHaveTextContent('لهذا البريد دعوة مفتوحة على دورة أخرى')
    expect(screen.queryByTestId('instructor-invite-open-existing')).not.toBeInTheDocument()
    expect(screen.queryByTestId('instructor-invite-send')).not.toBeInTheDocument()
    expect(create).not.toHaveBeenCalled()
  })

  it.each([
    ['a saved course', 12],
    ['a course not saved yet', null],
  ])('the course form never sends without_course; a bare open_invitation (maybe course-less) on %s still points to «الدعوات المرسلة»', async (_label, courseId) => {
    lookup.mockResolvedValueOnce(lk('open_invitation'))
    mount({ courseId })

    await enterEmail('demo.instructor@emc.test')
    expect(await screen.findByTestId('instructor-invite-without-course-hint')).toHaveTextContent('«الدعوات المرسلة»')
    expect(screen.getByTestId('instructor-invite-open-other-course')).toHaveTextContent('من صفحة المدربين')
    expect(screen.queryByTestId('instructor-invite-open-existing')).not.toBeInTheDocument()
    expect(lookup).toHaveBeenLastCalledWith('demo.instructor@emc.test', courseId)
    expect(lookup.mock.calls.at(-1)).toHaveLength(2)
  })

  it('the lookup answer sits in an aria-live="polite" region', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    mount()
    await enterEmail('demo.instructor@emc.test')

    const region = await screen.findByTestId('instructor-invite-result')
    expect(region).toHaveAttribute('aria-live', 'polite')
    expect(region).toContainElement(screen.getByTestId('instructor-invite-confirm'))
  })

  it.each([
    ['skipped', true, 'warning', 'حُفظت الدعوة لكن الإرسال موقوف من إعدادات البريد'],
    ['failed', true, 'error', 'فشل إرسال رسالتها'],
    ['queued', true, 'success', 'أُرسلت الدعوة إلى المدرب'],
    ['queued', false, 'success', 'جُدِّد الرابط وأُعيد الإرسال'],
  ] as const)('create answered with mail_state %s (created=%s) says the right thing', async (mailState, created, kind, text) => {
    lookup.mockResolvedValueOnce(lk('available'))
    create.mockResolvedValueOnce({ panel: panel(), created, mailQueued: mailState === 'queued', mailState })
    mount({ courseId: 12 })

    await enterEmail('demo.instructor@emc.test')
    await userEvent.click(await screen.findByTestId('instructor-invite-send'))
    await screen.findByTestId('instructor-invitation-panel')

    const toast = await getToast()
    expect(toast[kind]).toHaveBeenCalledWith(expect.stringContaining(text))
    for (const other of (['success', 'warning', 'error'] as const).filter((k) => k !== kind)) expect(toast[other]).not.toHaveBeenCalled()
  })

  it('an EXPIRED invitation renewed by the create route (renewed:true): says the link was renewed and sent again; paused / failed keep their own wording', async () => {
    for (const [mailState, kind, text] of [['queued', 'success', 'جُدِّد الرابط وأُعيد الإرسال'], ['skipped', 'warning', 'الإرسال موقوف من إعدادات البريد'], ['failed', 'error', 'فشل إرسال رسالتها']] as const) {
      vi.clearAllMocks()
      lookup.mockResolvedValueOnce(lk('available'))
      create.mockResolvedValueOnce({ panel: panel(), created: false, renewed: true, mailQueued: mailState === 'queued', mailState })
      const { unmount } = render(<InstructorInvitationSection courseId={12} courseTitle="x" canInvite showEntry searchText="" hasChosenInstructor={false} ensureCourse={vi.fn().mockResolvedValue(12)} onSelectExisting={vi.fn()} />)
      await enterEmail('demo.instructor@emc.test')
      await userEvent.click(await screen.findByTestId('instructor-invite-send'))
      await screen.findByTestId('instructor-invitation-panel')
      const toast = await getToast()
      expect(toast[kind]).toHaveBeenCalledWith(expect.stringContaining(text))
      unmount()
    }
  })

  it.each([
    ['throttled', 429, 'حاول مرة أخرى بعد 40 ثانية.', 40],
    ['mail_paused', 409, 'الإرسال موقوف من إعدادات البريد', null],
  ] as const)('invitation_expired because of %s: the matching Arabic message, and the expired panel stays', async (reason, status, text, retryAfter) => {
    lookup.mockResolvedValueOnce(lk('available'))
    create.mockRejectedValueOnce(new InstructorInvitationError(reason === 'throttled' ? 'تعذّر التجديد: محاولات كثيرة.' : 'تعذّر التجديد: الإرسال موقوف من إعدادات البريد.', {
      code: 'invitation_expired', status, reason, retryAfter, panel: panel({ state: 'expired', stateLabel: 'انتهت', can: { resend: true, cancel: false } }),
    }))
    mount({ courseId: 12 })

    await enterEmail('demo.instructor@emc.test')
    await userEvent.click(await screen.findByTestId('instructor-invite-send'))

    expect(await screen.findByRole('alert')).toHaveTextContent(text)
    expect(screen.getByTestId('instructor-invitation-panel')).toHaveAttribute('data-state', 'expired')
    expect(screen.getByTestId('instructor-invitation-resend')).toBeInTheDocument()
  })

  it('create answered created:false with no mail_state: «no new message», never «sent»', async () => {
    lookup.mockResolvedValueOnce(lk('available'))
    create.mockResolvedValueOnce({ panel: panel(), created: false, mailQueued: null, mailState: null })
    mount({ courseId: 12 })

    await enterEmail('demo.instructor@emc.test')
    await userEvent.click(await screen.findByTestId('instructor-invite-send'))
    await screen.findByTestId('instructor-invitation-panel')

    const toast = await getToast()
    expect(toast.message).toHaveBeenCalledWith(expect.stringContaining('لم تُرسل رسالة جديدة'))
    expect(toast.success).not.toHaveBeenCalled()
  })

  it.each([
    ['skipped', 'warning', 'الإرسال موقوف من إعدادات البريد'],
    ['failed', 'error', 'فشل إرسال رسالتها'],
    ['queued', 'success', 'أُعيد إرسال الدعوة برابط جديد'],
  ] as const)('resend answered with mail_state %s says the right thing', async (mailState, kind, text) => {
    fetchPanel.mockResolvedValueOnce(panel())
    resend.mockResolvedValueOnce({ panel: panel(), mailQueued: mailState === 'queued', mailState })
    mount({ courseId: 12, showEntry: false })

    await userEvent.click(await screen.findByTestId('instructor-invitation-resend'))

    const toast = await getToast()
    await waitFor(() => expect(toast[kind]).toHaveBeenCalledWith(expect.stringContaining(text)))
    for (const other of (['success', 'warning', 'error'] as const).filter((k) => k !== kind)) expect(toast[other]).not.toHaveBeenCalled()
  })
})
