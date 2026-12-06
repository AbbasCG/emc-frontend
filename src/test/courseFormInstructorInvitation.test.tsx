import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { CourseProgramFormModal } from '@/pages/super-admin/crud/programs/CourseProgramFormModal'
import * as courses from '@/api/adminCoursesApi'
import * as instructors from '@/api/adminInstructorsApi'
import * as invitations from '@/api/instructorInvitationApi'
import type { Course } from '@/types'

/**
 * The course create / edit form with the instructor picker: choosing an EXISTING instructor must keep working exactly as before, and
 * «دعوة مدرب جديد» must save the typed data as a DRAFT first, bind the invitation to the new course id and turn the form into the edit
 * form of that course (invitation panel included) — without re-seeding what was typed.
 */
const auth = vi.hoisted(() => ({ user: { id: 1, name: 'مسؤول البرامج', role: 'programs_manager', permissions: [] as string[] } }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: auth.user }) }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn() } }))
vi.mock('@/api/adminInstructorsApi', () => ({ fetchAdminInstructors: vi.fn() }))
vi.mock('@/api/adminCoursesApi', async (orig) => ({ ...(await orig<typeof import('@/api/adminCoursesApi')>()), upsertCourse: vi.fn() }))
vi.mock('@/api/instructorInvitationApi', async (orig) => ({
  ...(await orig<typeof import('@/api/instructorInvitationApi')>()),
  lookupInstructorEmail: vi.fn(),
  fetchCourseInstructorInvitation: vi.fn(),
  createInstructorInvitation: vi.fn(),
  resendInstructorInvitation: vi.fn(),
  cancelInstructorInvitation: vi.fn(),
}))

const upsert = courses.upsertCourse as unknown as ReturnType<typeof vi.fn>
const fetchInstructors = instructors.fetchAdminInstructors as unknown as ReturnType<typeof vi.fn>
const lookup = invitations.lookupInstructorEmail as unknown as ReturnType<typeof vi.fn>
const fetchPanel = invitations.fetchCourseInstructorInvitation as unknown as ReturnType<typeof vi.fn>
const createInvite = invitations.createInstructorInvitation as unknown as ReturnType<typeof vi.fn>
const cancelInvite = invitations.cancelInstructorInvitation as unknown as ReturnType<typeof vi.fn>

const PANEL: invitations.InvitationPanel = {
  id: 7,
  courseId: 91,
  email: 'demo.instructor@emc.test',
  state: 'pending',
  stateLabel: 'بانتظار إكمال البيانات',
  createdAt: '2026-12-03T10:00:00Z',
  createdBy: 'مسؤول البرامج',
  expiresAt: '2026-12-06T10:00:00Z',
  completedAt: null,
  cancelledAt: null,
  mail: { state: 'queued', queuedAt: '2026-12-03T10:00:01Z', sentAt: null, failedAt: null, error: null },
  can: { resend: true, cancel: true },
  review: null,
}

const EXISTING = [
  { id: 5, name: 'خالد المدرب', email: 'khaled@emc.test', avatar_url: null },
  { id: 6, name: 'منى المدربة', email: 'mona@emc.test', avatar_url: null },
]

beforeAll(() => {
  Element.prototype.scrollTo ??= function () {} as unknown as typeof Element.prototype.scrollTo
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
})

beforeEach(() => {
  vi.clearAllMocks()
  for (const f of [upsert, fetchInstructors, lookup, fetchPanel, createInvite, cancelInvite]) f.mockReset()
  fetchInstructors.mockResolvedValue(EXISTING)
  fetchPanel.mockResolvedValue(null)
  auth.user = { id: 1, name: 'مسؤول البرامج', role: 'programs_manager', permissions: ['instructor_invitations.manage'] }
  localStorage.clear()
})

function mount(props: Partial<React.ComponentProps<typeof CourseProgramFormModal>> = {}) {
  const onSaved = vi.fn()
  const onDraftCreated = vi.fn()
  const view = render(
    <MemoryRouter>
      <CourseProgramFormModal
        open
        initial={null}
        tracks={[]}
        departments={[]}
        existingCourses={[]}
        onClose={vi.fn()}
        onSaved={onSaved}
        onDraftCreated={onDraftCreated}
        {...props}
      />
    </MemoryRouter>,
  )

  return { onSaved, onDraftCreated, ...view }
}

/** Title in step 1, then on to step 2 where the instructor picker lives. */
async function toInstructorStep(title = 'التسويق الرقمي') {
  await userEvent.type(await screen.findByLabelText('العنوان'), title)
  await userEvent.click(screen.getByRole('button', { name: 'التالي' }))
  await screen.findByPlaceholderText('ابحث بالاسم أو البريد…')
}

describe('create form — existing instructor (no regression)', () => {
  it('lists the instructors, lets one be chosen and removed, and shows no invitation panel', async () => {
    mount()
    await toInstructorStep()

    expect(await screen.findByText('خالد المدرب')).toBeInTheDocument()
    expect(screen.getByText('منى المدربة')).toBeInTheDocument()
    expect(screen.queryByTestId('instructor-invite-open')).not.toBeInTheDocument()

    await userEvent.click(screen.getByText('خالد المدرب'))
    expect(screen.getByText('khaled@emc.test')).toBeInTheDocument()
    expect(screen.queryByText('منى المدربة')).not.toBeInTheDocument()
    expect(screen.queryByTestId('instructor-invite-open')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'إزالة' }))
    expect(await screen.findByText('منى المدربة')).toBeInTheDocument()
    expect(upsert).not.toHaveBeenCalled()
    expect(createInvite).not.toHaveBeenCalled()
  })

  it('searching still filters the existing instructors by name or email', async () => {
    mount()
    await toInstructorStep()
    await userEvent.type(screen.getByPlaceholderText('ابحث بالاسم أو البريد…'), 'mona@')

    expect(await screen.findByText('منى المدربة')).toBeInTheDocument()
    expect(screen.queryByText('خالد المدرب')).not.toBeInTheDocument()
    expect(screen.queryByTestId('instructor-invite-open')).not.toBeInTheDocument()
  })

  it('editing a course saves the chosen instructor through the same PUT as before', async () => {
    const course = {
      id: 91, title: 'دورة قائمة', slug: 'existing-course', status: 'draft', type: 'free', is_free: true,
      start_date: '2026-12-10', end_date: '2026-12-12', instructor_id: null, price: 0, location_type: 'online', is_online: true,
    } as unknown as Course
    upsert.mockResolvedValue({ ...course, instructor_id: 5 })
    const { onSaved } = mount({ initial: course, presentation: 'drawer' })

    await userEvent.click(await screen.findByRole('button', { name: 'التالي' }))
    await userEvent.click(await screen.findByText('خالد المدرب'))
    await userEvent.click(screen.getByRole('button', { name: 'حفظ التغييرات' }))

    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1))
    const [payload, id] = upsert.mock.calls[0]
    expect(id).toBe(91)
    expect(payload.instructor_id).toBe(5)
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(createInvite).not.toHaveBeenCalled()
  })
})

describe('create form — «دعوة مدرب جديد»', () => {
  it('saves a DRAFT first, invites for the new course id, and turns into the edit form with the invitation panel', async () => {
    lookup.mockResolvedValueOnce({ state: 'available', instructor: null, invitation: null })
    const order: string[] = []
    upsert.mockImplementationOnce(async (payload: Record<string, unknown>) => {
      order.push(`draft:${String(payload.status)}`)

      return { id: 91, title: 'التسويق الرقمي', slug: 'digital-marketing', status: 'draft' } as unknown as Course
    })
    createInvite.mockImplementation(async (id: number, email: string) => {
      order.push(`invite:${id}:${email}`)

      return { panel: PANEL, created: true }
    })
    const { onDraftCreated, onSaved } = mount()
    await toInstructorStep()

    // a typed email that matches nobody: «دعوة مدرب جديد» appears in the same field
    await userEvent.type(screen.getByPlaceholderText('ابحث بالاسم أو البريد…'), 'demo.instructor@emc.test')
    expect(await screen.findByTestId('instructor-picker-empty')).toHaveTextContent('لا يوجد مدرب مطابق')
    await userEvent.click(screen.getByTestId('instructor-invite-open'))
    expect(screen.getByTestId('instructor-invite-email')).toHaveValue('demo.instructor@emc.test')
    await userEvent.click(screen.getByTestId('instructor-invite-check'))

    const confirm = await screen.findByTestId('instructor-invite-confirm')
    expect(confirm).toHaveTextContent('التسويق الرقمي')
    expect(confirm).toHaveTextContent('demo.instructor@emc.test')
    await userEvent.click(within(confirm).getByRole('button', { name: 'حفظ المسودة وإرسال الدعوة' }))

    expect(await screen.findByTestId('instructor-invitation-panel')).toHaveAttribute('data-state', 'pending')
    expect(order).toEqual(['draft:draft', 'invite:91:demo.instructor@emc.test'])
    expect(upsert.mock.calls[0][1]).toBeUndefined() // POST (create), not a PUT
    expect(onDraftCreated).toHaveBeenCalledTimes(1)
    expect(onSaved).not.toHaveBeenCalled()
    // the delivery state is its own line
    expect(screen.getByTestId('instructor-invitation-mail')).toHaveAttribute('data-mail-state', 'queued')
    // the form is now the edit form of that course, and what was typed is still there
    expect(screen.getByText('تعديل برنامج / دورة')).toBeInTheDocument()
    expect(screen.queryByTestId('instructor-invite-form')).not.toBeInTheDocument() // the mini form closed
    expect(localStorage.getItem('emc-wizard-course-draft-v2-new')).toBeNull()
  })

  it('a pending local auto-save that fires after the draft is saved on the server does not write the local copy back', async () => {
    lookup.mockResolvedValueOnce({ state: 'available', instructor: null, invitation: null })
    upsert.mockImplementationOnce(async () => ({ id: 91, title: 'التسويق الرقمي', slug: 'digital-marketing', status: 'draft' }) as unknown as Course)
    createInvite.mockImplementation(async () => ({ panel: PANEL, created: true }))
    // capture the form's 500 ms auto-save callbacks, then fire the latest one exactly when the local copy is cleared,
    // i.e. before React has committed the saved draft (what a slow CI machine does by chance)
    const realSetTimeout = window.setTimeout
    const autoSaves: Array<() => void> = []
    const timeoutSpy = vi.spyOn(window, 'setTimeout').mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) => {
      if (ms === 500) autoSaves.push(fn)
      return realSetTimeout(fn as never, ms, ...(rest as []))
    }) as typeof window.setTimeout)
    const realRemove = Storage.prototype.removeItem
    const removeSpy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (this: Storage, key: string) {
      realRemove.call(this, key)
      if (key === 'emc-wizard-course-draft-v2-new') autoSaves.at(-1)?.()
    })
    try {
      mount()
      await toInstructorStep()
      await userEvent.type(screen.getByPlaceholderText('ابحث بالاسم أو البريد…'), 'demo.instructor@emc.test')
      await userEvent.click(await screen.findByTestId('instructor-invite-open'))
      await userEvent.click(screen.getByTestId('instructor-invite-check'))
      const confirm = await screen.findByTestId('instructor-invite-confirm')
      await userEvent.click(within(confirm).getByRole('button', { name: 'حفظ المسودة وإرسال الدعوة' }))

      expect(await screen.findByTestId('instructor-invitation-panel')).toBeInTheDocument()
      expect(autoSaves.length).toBeGreaterThan(0)
      expect(localStorage.getItem('emc-wizard-course-draft-v2-new')).toBeNull()
    } finally {
      removeSpy.mockRestore()
      timeoutSpy.mockRestore()
    }
  })

  it('draft first, cancel, invite again: the second press uses the SAME relaxed step-1 rule (steps 3 and 4 still empty) and PUTs the saved draft', async () => {
    lookup.mockResolvedValue({ state: 'available', instructor: null, invitation: null })
    upsert.mockResolvedValue({ id: 91, title: 'التسويق الرقمي', slug: 'digital-marketing', status: 'draft' } as unknown as Course)
    createInvite.mockResolvedValueOnce({ panel: { ...PANEL, email: 'wrong.address@emc.test' }, created: true, mailState: 'queued' })
    createInvite.mockResolvedValueOnce({ panel: PANEL, created: true, mailState: 'queued' })
    cancelInvite.mockResolvedValue({ ...PANEL, email: 'wrong.address@emc.test', state: 'cancelled', stateLabel: 'أُلغيت', can: { resend: false, cancel: false } })
    mount()
    await toInstructorStep()

    // 1) the first press creates the draft with only the title typed
    await userEvent.type(screen.getByPlaceholderText('ابحث بالاسم أو البريد…'), 'wrong.address@emc.test')
    await userEvent.click(await screen.findByTestId('instructor-invite-open'))
    await userEvent.click(screen.getByTestId('instructor-invite-check'))
    await userEvent.click(await screen.findByTestId('instructor-invite-send'))
    await screen.findByTestId('instructor-invitation-panel')
    expect(upsert).toHaveBeenCalledTimes(1)
    expect(upsert.mock.calls[0][1]).toBeUndefined()

    // 2) a wrong address: cancel it
    await userEvent.click(screen.getByTestId('instructor-invitation-cancel'))
    // the confirmation dialog's own button is the last one with that name
    await userEvent.click((await screen.findAllByRole('button', { name: 'إلغاء الدعوة' })).at(-1) as HTMLElement)
    await waitFor(() => expect(screen.getByTestId('instructor-invitation-panel')).toHaveAttribute('data-state', 'cancelled'))

    // 3) invite again with the right address: the draft is PUT (id 91), nothing from steps 3 / 4 is demanded
    await userEvent.click(await screen.findByTestId('instructor-invite-open'))
    await userEvent.clear(screen.getByTestId('instructor-invite-email'))
    await userEvent.type(screen.getByTestId('instructor-invite-email'), 'demo.instructor@emc.test')
    await userEvent.click(screen.getByTestId('instructor-invite-check'))
    await userEvent.click(await screen.findByTestId('instructor-invite-send'))

    await waitFor(() => expect(createInvite).toHaveBeenCalledTimes(2))
    expect(upsert).toHaveBeenCalledTimes(2)
    expect(upsert.mock.calls[1][1]).toBe(91)
    expect(upsert.mock.calls[1][0].status).toBe('draft')
    expect(createInvite).toHaveBeenLastCalledWith(91, 'demo.instructor@emc.test')
    expect(lookup).toHaveBeenLastCalledWith('demo.instructor@emc.test', 91)
    await waitFor(() => expect(screen.getByTestId('instructor-invitation-panel')).toHaveAttribute('data-state', 'pending'))
  })

  it('«حفظ مسودة» on a draft this form saved is the PUT of that draft, never a silent no-op', async () => {
    lookup.mockResolvedValue({ state: 'available', instructor: null, invitation: null })
    upsert.mockResolvedValue({ id: 91, title: 'التسويق الرقمي', slug: 'digital-marketing', status: 'draft' } as unknown as Course)
    createInvite.mockResolvedValue({ panel: PANEL, created: true, mailState: 'queued' })
    mount({ presentation: 'drawer' })
    await toInstructorStep()

    await userEvent.type(screen.getByPlaceholderText('ابحث بالاسم أو البريد…'), 'demo.instructor@emc.test')
    await userEvent.click(await screen.findByTestId('instructor-invite-open'))
    await userEvent.click(screen.getByTestId('instructor-invite-check'))
    await userEvent.click(await screen.findByTestId('instructor-invite-send'))
    await screen.findByTestId('instructor-invitation-panel')
    expect(upsert).toHaveBeenCalledTimes(1)

    await userEvent.click(screen.getByRole('button', { name: 'حفظ مسودة' }))

    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(2))
    expect(upsert.mock.calls[1][1]).toBe(91)
    expect(upsert.mock.calls[1][0].status).toBe('draft')
    expect(createInvite).toHaveBeenCalledTimes(1) // saving the draft never sends another invitation
  })

  it('a refused draft (validation) invites nobody and keeps the form as it was', async () => {
    upsert.mockRejectedValueOnce(Object.assign(new Error('422'), {
      isAxiosError: true,
      response: { status: 422, data: { message: 'x', errors: { title: ['الحقل مطلوب.'] } } },
    }))
    lookup.mockResolvedValueOnce({ state: 'available', instructor: null, invitation: null })
    const { onDraftCreated } = mount()
    await toInstructorStep()

    await userEvent.type(screen.getByPlaceholderText('ابحث بالاسم أو البريد…'), 'demo.instructor@emc.test')
    await userEvent.click(await screen.findByTestId('instructor-invite-open'))
    await userEvent.click(screen.getByTestId('instructor-invite-check'))
    await userEvent.click(await screen.findByTestId('instructor-invite-send'))

    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1))
    expect(createInvite).not.toHaveBeenCalled()
    expect(onDraftCreated).not.toHaveBeenCalled()
    expect(screen.queryByTestId('instructor-invitation-panel')).not.toBeInTheDocument()
    expect(screen.getByText('إنشاء برنامج / دورة')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('instructor-invite-email')).toHaveValue('demo.instructor@emc.test'))
  })

  it('an email that belongs to an existing instructor selects them through the normal path — no draft, no invitation', async () => {
    lookup.mockResolvedValueOnce({ state: 'instructor', instructor: { id: 5, name: 'خالد المدرب', email: 'khaled@emc.test' }, invitation: null })
    fetchInstructors.mockResolvedValue([]) // the picker list is empty, so only the invitation entry is offered
    mount()
    await toInstructorStep()

    await userEvent.type(screen.getByPlaceholderText('ابحث بالاسم أو البريد…'), 'khaled@emc.test')
    await userEvent.click(await screen.findByTestId('instructor-invite-open'))
    await userEvent.click(screen.getByTestId('instructor-invite-check'))
    await userEvent.click(await screen.findByTestId('instructor-invite-pick-existing'))

    expect((await screen.findAllByText('خالد المدرب')).length).toBeGreaterThan(0)
    expect(screen.getByText('khaled@emc.test')).toBeInTheDocument()
    expect(upsert).not.toHaveBeenCalled()
    expect(createInvite).not.toHaveBeenCalled()
    expect(screen.queryByTestId('instructor-invite-open')).not.toBeInTheDocument()
  })

  it('a viewer without the permission never sees «دعوة مدرب جديد» (the picker keeps its own empty message)', async () => {
    auth.user = { id: 2, name: 'موظف', role: 'programs_manager', permissions: [] }
    mount()
    await toInstructorStep()

    await userEvent.type(screen.getByPlaceholderText('ابحث بالاسم أو البريد…'), 'nobody@emc.test')
    expect(await screen.findByTestId('instructor-picker-empty')).not.toHaveTextContent('دعوة مدرب جديد')
    expect(screen.queryByTestId('instructor-invite-open')).not.toBeInTheDocument()
    expect(screen.queryByTestId('instructor-invitation-section')).not.toBeInTheDocument()
  })

  it('super_admin passes without an explicit permission (the server\'s root bypass)', async () => {
    auth.user = { id: 3, name: 'الإدارة العليا', role: 'super_admin', permissions: [] }
    mount()
    await toInstructorStep()
    await userEvent.type(screen.getByPlaceholderText('ابحث بالاسم أو البريد…'), 'nobody@emc.test')

    expect(await screen.findByTestId('instructor-invite-open')).toBeInTheDocument()
  })

  describe('edit mode saves first', () => {
    const base = {
      id: 91, title: 'دورة قائمة', slug: 'existing-course', type: 'free', is_free: true, instructor_id: null,
      start_date: '2026-12-10', end_date: '2026-12-12', location_type: 'online', is_online: true, price: 0,
    }

    async function openInviteForm(course: Course) {
      fetchInstructors.mockResolvedValue([])
      lookup.mockResolvedValue({ state: 'available', instructor: null, invitation: null })
      const view = mount({ initial: course })
      await userEvent.click(await screen.findByRole('button', { name: 'التالي' }))
      await userEvent.click(await screen.findByTestId('instructor-invite-open'))
      await userEvent.type(screen.getByTestId('instructor-invite-email'), 'demo.instructor@emc.test')
      await userEvent.click(screen.getByTestId('instructor-invite-check'))

      return view
    }

    it('validates, runs the normal update (PUT) with the form values, THEN creates the invitation — once on a double press', async () => {
      const course = { ...base, status: 'draft' } as unknown as Course
      const order: string[] = []
      upsert.mockImplementation(async (payload: Record<string, unknown>, id: number) => { order.push(`save:${id}:${String(payload.status)}`); return course })
      createInvite.mockImplementation(async (id: number) => { order.push(`invite:${id}`); return { panel: PANEL, created: true } })
      const { onSaved, onDraftCreated } = await openInviteForm(course)

      expect((await screen.findByTestId('instructor-invite-send')).textContent).toBe('حفظ المسودة وإرسال الدعوة')
      await userEvent.dblClick(screen.getByTestId('instructor-invite-send'))

      expect(await screen.findByTestId('instructor-invitation-panel')).toBeInTheDocument()
      expect(order).toEqual(['save:91:draft', 'invite:91'])
      expect(upsert).toHaveBeenCalledTimes(1)
      expect(createInvite).toHaveBeenCalledTimes(1)
      expect(createInvite).toHaveBeenCalledWith(91, 'demo.instructor@emc.test')
      expect(onDraftCreated).not.toHaveBeenCalled()
      expect(onSaved).not.toHaveBeenCalled() // the form stays open (a drawer would otherwise close)
    })

    it.each(['published', 'archived'])('a %s course gets no invite entry, only the explanation, and nothing is saved', async (status) => {
      const course = { ...base, status } as unknown as Course
      fetchInstructors.mockResolvedValue([])
      mount({ initial: course })
      await userEvent.click(await screen.findByRole('button', { name: 'التالي' }))

      expect(await screen.findByTestId('instructor-invite-not-draft')).toHaveTextContent('المسودة فقط')
      expect(screen.queryByTestId('instructor-invite-open')).not.toBeInTheDocument()
      expect(upsert).not.toHaveBeenCalled()
      expect(createInvite).not.toHaveBeenCalled()
    })

    it('a failed save shows the field errors and creates NO invitation', async () => {
      const course = { ...base, status: 'draft' } as unknown as Course
      upsert.mockRejectedValue(Object.assign(new Error('422'), {
        isAxiosError: true,
        response: { status: 422, data: { message: 'x', errors: { capacity: ['السعة غير صالحة.'] } } },
      }))
      await openInviteForm(course)
      await userEvent.click(await screen.findByTestId('instructor-invite-send'))

      await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1))
      expect(createInvite).not.toHaveBeenCalled()
      expect(screen.queryByTestId('instructor-invitation-panel')).not.toBeInTheDocument()
      expect(await screen.findByText('السعة غير صالحة.')).toBeInTheDocument()
      await waitFor(() => expect(screen.getByTestId('instructor-invite-send')).toBeEnabled())
    })

    it('a draft needs only step 1: with steps 3 and 4 incomplete it is still saved (PUT) and invited', async () => {
      const course = { ...base, status: 'draft', end_date: null, start_date: null } as unknown as Course
      upsert.mockResolvedValue(course)
      createInvite.mockResolvedValue({ panel: PANEL, created: true, mailState: 'queued' })
      await openInviteForm(course)
      await userEvent.click(await screen.findByTestId('instructor-invite-send'))

      await screen.findByTestId('instructor-invitation-panel')
      expect(upsert).toHaveBeenCalledTimes(1)
      expect(upsert.mock.calls[0][1]).toBe(91)
      expect(createInvite).toHaveBeenCalledTimes(1)
    })

    it('«إحالة للمراجعة» saves the course first, then refers the email; the panel shows «بحاجة لمراجعة»', async () => {
      const course = { ...base, status: 'draft' } as unknown as Course
      const order: string[] = []
      fetchInstructors.mockResolvedValue([])
      lookup.mockResolvedValue({ state: 'needs_review', instructor: null, invitation: null })
      upsert.mockImplementation(async () => { order.push('save'); return course })
      createInvite.mockImplementation(async (id: number) => {
        order.push(`refer:${id}`)
        throw new invitations.InstructorInvitationError('x', {
          code: 'account_needs_review', status: 409,
          panel: { ...PANEL, state: 'needs_review', stateLabel: 'بحاجة لمراجعة', can: { resend: false, cancel: true }, review: { reasonAr: 'البريد يخص حسابًا قائمًا ويحتاج مراجعة' } },
        })
      })
      mount({ initial: course })
      await userEvent.click(await screen.findByRole('button', { name: 'التالي' }))
      await userEvent.click(await screen.findByTestId('instructor-invite-open'))
      await userEvent.type(screen.getByTestId('instructor-invite-email'), 'someone@emc.test')
      await userEvent.click(screen.getByTestId('instructor-invite-check'))
      await userEvent.click(await screen.findByTestId('instructor-invite-refer'))

      expect(await screen.findByTestId('instructor-invitation-panel')).toHaveAttribute('data-state', 'needs_review')
      expect(order).toEqual(['save', 'refer:91'])
      expect(screen.getByTestId('instructor-invitation-review-reason')).toBeInTheDocument()
    })
  })
})
