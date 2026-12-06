import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { CourseProgramFormModal } from '@/pages/super-admin/crud/programs/CourseProgramFormModal'
import * as courses from '@/api/adminCoursesApi'
import * as instructors from '@/api/adminInstructorsApi'
import * as invitations from '@/api/instructorInvitationApi'
import toast from '@/lib/toast'
import type { Course } from '@/types'

/**
 * Step 2 of the program form for ONE-SESSION programs (workshops): the end date follows the start date, the end time is
 * start time + length (never past midnight), a saved workshop keeps its stored end time, and the request carries
 * end_date / start_time / end_time. Multi-day courses keep the old behaviour.
 */
const auth = vi.hoisted(() => ({ user: { id: 1, name: 'مسؤول البرامج', role: 'programs_manager', permissions: ['instructor_invitations.manage'] as string[] } }))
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
const warn = toast.warning as unknown as ReturnType<typeof vi.fn>

const SAME_DAY = 'وقت انتهاء الورشة يجب أن يكون في نفس يوم البداية'
const AFTER_START = 'وقت انتهاء الورشة يجب أن يكون بعد وقت البداية'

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

function workshop(extra: Record<string, unknown> = {}): Course {
  return {
    id: 91, title: 'ورشة التسويق', slug: 'marketing-workshop', status: 'draft', type: 'free', is_free: true, instructor_id: null,
    program_type: 'one_session', session_format: 'workshop_single_session', price: 0, location_type: 'online', is_online: true,
    start_date: null, end_date: null, start_time: null, end_time: null,
    ...extra,
  } as unknown as Course
}

function multiDay(extra: Record<string, unknown> = {}): Course {
  return {
    id: 92, title: 'دورة متعددة', slug: 'multi-day', status: 'draft', type: 'free', is_free: true, instructor_id: null,
    program_type: 'course', price: 0, location_type: 'online', is_online: true,
    start_date: '2026-12-10', end_date: '2026-12-14', start_time: null, end_time: null,
    ...extra,
  } as unknown as Course
}

beforeAll(() => {
  Element.prototype.scrollTo ??= function () {} as unknown as typeof Element.prototype.scrollTo
  Element.prototype.scrollIntoView ??= function () {} as unknown as typeof Element.prototype.scrollIntoView
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
})

beforeEach(() => {
  vi.clearAllMocks()
  for (const f of [upsert, fetchInstructors, lookup, fetchPanel, createInvite]) f.mockReset()
  fetchInstructors.mockResolvedValue([])
  fetchPanel.mockResolvedValue(null)
  auth.user = { id: 1, name: 'مسؤول البرامج', role: 'programs_manager', permissions: ['instructor_invitations.manage'] }
  localStorage.clear()
})

function mount(initial: Course, props: Partial<React.ComponentProps<typeof CourseProgramFormModal>> = {}) {
  return render(
    <MemoryRouter>
      <CourseProgramFormModal
        open
        initial={initial}
        tracks={[]}
        departments={[]}
        existingCourses={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        {...props}
      />
    </MemoryRouter>,
  )
}

async function toStepTwo() {
  await userEvent.click(await screen.findByRole('button', { name: 'التالي' }))
  await screen.findByTestId('program-start-date')
}

/** The ModernTimePicker: open it, type HH:mm in its keyboard row, apply. */
async function setTime(testId: string, value: string) {
  await userEvent.click(screen.getByTestId(testId))
  const input = await screen.findByPlaceholderText('HH:MM')
  await userEvent.clear(input)
  await userEvent.type(input, value)
  await userEvent.click(screen.getByRole('button', { name: 'تطبيق' }))
}

async function setLength(hours: string, minutes?: string) {
  await userEvent.selectOptions(screen.getByTestId('workshop-duration-hours'), hours)
  if (minutes != null) await userEvent.selectOptions(screen.getByTestId('workshop-duration-minutes'), minutes)
}

const text = (testId: string) => screen.getByTestId(testId).textContent

describe('workshop (one-session) step 2', () => {
  it('picking the start date fills the end date, locks it, and never asks for it', async () => {
    mount(workshop())
    await toStepTwo()
    expect(text('program-end-date')).toBe('اختر التاريخ')

    await userEvent.click(screen.getByTestId('program-start-date'))
    await userEvent.click(screen.getByRole('button', { name: '15' }))

    expect(text('program-start-date')).toMatch(/^\d{4}-\d{2}-15$/)
    expect(text('program-end-date')).toBe(text('program-start-date'))
    expect(screen.getByTestId('program-end-date')).toBeDisabled()
    expect(screen.getByText('ورشة اليوم الواحد: تنتهي في اليوم نفسه')).toBeInTheDocument()
    expect(screen.queryByText('تاريخ الانتهاء مطلوب')).not.toBeInTheDocument()

    // moving the start date moves the end date with it
    await userEvent.click(screen.getByTestId('program-start-date'))
    await userEvent.click(screen.getByRole('button', { name: '20' }))
    expect(text('program-end-date')).toBe(text('program-start-date'))
    expect(text('program-start-date')).toMatch(/-20$/)
  })

  it('start time + length gives the end time; changing the start time or the length recomputes it', async () => {
    mount(workshop({ start_date: '2026-12-10' }))
    await toStepTwo()

    await setTime('program-start-time', '10:00')
    await setLength('2', '30')
    expect(text('program-end-time')).toBe('12:30')

    await setTime('program-start-time', '14:00')
    expect(text('program-end-time')).toBe('16:30')

    await setLength('1', '0')
    expect(text('program-end-time')).toBe('15:00')
  })

  it('a length that would pass midnight shows the exact message, writes no end time and blocks «التالي»', async () => {
    mount(workshop({ start_date: '2026-12-10' }))
    await toStepTwo()

    await setTime('program-start-time', '22:00')
    await setLength('2', '0')

    expect(screen.getByText(SAME_DAY)).toBeInTheDocument()
    expect(text('program-end-time')).toBe('اختر الوقت')

    await userEvent.click(screen.getByRole('button', { name: 'التالي' }))
    expect(warn).toHaveBeenCalledWith(SAME_DAY)
    expect(screen.getByTestId('program-start-date')).toBeInTheDocument() // still on step 2

    // a shorter length clears the message and fills the end
    await setLength('1', '30')
    expect(screen.queryByText(SAME_DAY)).not.toBeInTheDocument()
    expect(text('program-end-time')).toBe('23:30')
  })

  it('a hand-typed end time that is not after the start shows its own message; a valid one derives the length', async () => {
    mount(workshop({ start_date: '2026-12-10' }))
    await toStepTwo()

    await setTime('program-start-time', '10:00')
    await setTime('program-end-time', '09:00')
    expect(screen.getByText(AFTER_START)).toBeInTheDocument()

    await setTime('program-end-time', '11:45')
    expect(screen.queryByText(AFTER_START)).not.toBeInTheDocument()
    expect(screen.getByTestId('workshop-duration-hours')).toHaveValue('1')
    expect(screen.getByTestId('workshop-duration-minutes')).toHaveValue('45')
  })

  it('a saved workshop opens with its end time intact and the length derived; later edits recompute from it', async () => {
    mount(workshop({ start_date: '2026-12-10', end_date: '2026-12-10', start_time: '09:00:00', end_time: '11:30:00' }))
    await toStepTwo()

    expect(text('program-start-time')).toBe('09:00')
    expect(text('program-end-time')).toBe('11:30')
    expect(screen.getByTestId('workshop-duration-hours')).toHaveValue('2')
    expect(screen.getByTestId('workshop-duration-minutes')).toHaveValue('30')

    await setTime('program-start-time', '10:00')
    expect(text('program-end-time')).toBe('12:30')
  })

  it.each([
    ['with a stored length', { durationMinutes: 150 }],
    ['without one (derived from the stored times)', {}],
  ])('a restored local draft keeps its stored end time (%s); the auto-calc does not run on restore', async (_name, extra) => {
    localStorage.setItem(
      'emc-wizard-course-draft-v2-new',
      JSON.stringify({ title: 'ورشة محفوظة', kind: 'workshop', startDate: '2026-12-10', startTime: '09:00', endTime: '11:30', ...extra }),
    )
    render(
      <MemoryRouter>
        <CourseProgramFormModal open initial={null} tracks={[]} departments={[]} existingCourses={[]} onClose={vi.fn()} onSaved={vi.fn()} />
      </MemoryRouter>,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'استعادة' }))
    await toStepTwo()

    expect(text('program-start-time')).toBe('09:00')
    expect(text('program-end-time')).toBe('11:30')
    expect(text('program-end-date')).toBe('2026-12-10')
    expect(screen.getByTestId('workshop-duration-hours')).toHaveValue('2')
    expect(screen.getByTestId('workshop-duration-minutes')).toHaveValue('30')
  })

  it('an end time WITHOUT a start time shows the «after the start» message inline and blocks «التالي»', async () => {
    mount(workshop({ start_date: '2026-12-10' }))
    await toStepTwo()

    await setTime('program-end-time', '12:00')
    expect(screen.getByText(AFTER_START)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'التالي' }))
    expect(warn).toHaveBeenCalledWith(AFTER_START)
    expect(screen.getByTestId('program-start-date')).toBeInTheDocument() // still on step 2

    await setTime('program-start-time', '10:00')
    expect(screen.queryByText(AFTER_START)).not.toBeInTheDocument()
  })

  it('the «draft + invitation» save after a midnight overflow does NOT call upsertCourse and shows the message', async () => {
    lookup.mockResolvedValue({ state: 'available', instructor: null, invitation: null })
    upsert.mockResolvedValue(workshop())
    mount(workshop({ start_date: '2026-12-10', start_time: '10:00:00', end_time: '12:00:00' }))
    await toStepTwo()

    await setTime('program-start-time', '22:00')
    await setLength('2', '0')
    expect(screen.getByText(SAME_DAY)).toBeInTheDocument()
    expect(text('program-end-time')).toBe('اختر الوقت')

    await userEvent.click(await screen.findByTestId('instructor-invite-open'))
    await userEvent.type(screen.getByTestId('instructor-invite-email'), 'demo.instructor@emc.test')
    await userEvent.click(screen.getByTestId('instructor-invite-check'))
    await userEvent.click(await screen.findByTestId('instructor-invite-send'))

    await waitFor(() => expect(warn).toHaveBeenCalledWith(SAME_DAY))
    expect(upsert).not.toHaveBeenCalled()
    expect(createInvite).not.toHaveBeenCalled()
    expect(screen.getByText(SAME_DAY)).toBeInTheDocument()
  })

  it('clearing a saved end time sends end_time: null so the server clears it', async () => {
    upsert.mockResolvedValue(workshop())
    mount(workshop({ start_date: '2026-12-10', start_time: '10:00:00', end_time: '12:00:00' }), { presentation: 'drawer' })
    await toStepTwo()

    await userEvent.click(screen.getByTestId('program-end-time'))
    await userEvent.click(screen.getByRole('button', { name: 'مسح' }))
    expect(text('program-end-time')).toBe('اختر الوقت')
    await userEvent.click(screen.getByRole('button', { name: 'حفظ التغييرات' }))

    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1))
    expect(upsert.mock.calls[0][0]).toHaveProperty('end_time', null)
    expect(upsert.mock.calls[0][0]).toMatchObject({ start_time: '10:00', end_date: '2026-12-10' })
  })

  it('the request carries end_date (= start date), start_time and end_time for a workshop, even from a legacy multi-day end date', async () => {
    upsert.mockResolvedValue(workshop())
    mount(workshop({ start_date: '2026-12-10', end_date: '2026-12-12', start_time: '10:00:00', end_time: '12:00:00' }), { presentation: 'drawer' })
    await toStepTwo()
    expect(text('program-end-date')).toBe('2026-12-10')

    await setTime('program-start-time', '09:00')
    expect(text('program-end-time')).toBe('11:00')
    await userEvent.click(screen.getByRole('button', { name: 'حفظ التغييرات' }))

    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1))
    const [payload, id] = upsert.mock.calls[0]
    expect(id).toBe(91)
    expect(payload).toMatchObject({ program_type: 'one_session', start_date: '2026-12-10', end_date: '2026-12-10', start_time: '09:00', end_time: '11:00' })
  })

  it('the «draft + invitation» save sends end_date / start_time / end_time too (no end date was ever typed)', async () => {
    lookup.mockResolvedValue({ state: 'available', instructor: null, invitation: null })
    upsert.mockResolvedValue(workshop({ start_date: '2026-12-10' }))
    createInvite.mockResolvedValue({ panel: PANEL, created: true, mailState: 'queued' })
    mount(workshop({ start_date: '2026-12-10' }))
    await toStepTwo()

    await setTime('program-start-time', '18:00')
    await setLength('1', '30')
    await userEvent.click(await screen.findByTestId('instructor-invite-open'))
    await userEvent.type(screen.getByTestId('instructor-invite-email'), 'demo.instructor@emc.test')
    await userEvent.click(screen.getByTestId('instructor-invite-check'))
    await userEvent.click(await screen.findByTestId('instructor-invite-send'))

    await screen.findByTestId('instructor-invitation-panel')
    expect(upsert).toHaveBeenCalledTimes(1)
    expect(upsert.mock.calls[0][0]).toMatchObject({ status: 'draft', start_date: '2026-12-10', end_date: '2026-12-10', start_time: '18:00', end_time: '19:30' })
    expect(upsert.mock.calls[0][0]).not.toHaveProperty('duration_minutes')
    expect(upsert.mock.calls[0][0].duration).toBe('1 يوم')
  })
})

describe('multi-day course step 2 (unchanged)', () => {
  it('keeps its own end date, no length control, and the old «required» rule', async () => {
    mount(multiDay())
    await toStepTwo()

    expect(screen.queryByTestId('workshop-duration')).not.toBeInTheDocument()
    expect(screen.queryByText('ورشة اليوم الواحد: تنتهي في اليوم نفسه')).not.toBeInTheDocument()
    expect(screen.getByTestId('program-end-date')).toBeEnabled()
    expect(text('program-start-date')).toBe('2026-12-10')
    expect(text('program-end-date')).toBe('2026-12-14')

    // moving the start date does NOT drag the end date
    await userEvent.click(screen.getByTestId('program-start-date'))
    await userEvent.click(screen.getByRole('button', { name: '12' }))
    expect(text('program-end-date')).toBe('2026-12-14')

    // end time is free: no same-day rule, nothing derived
    await setTime('program-start-time', '22:00')
    await setTime('program-end-time', '09:00')
    expect(screen.queryByText(AFTER_START)).not.toBeInTheDocument()
    expect(text('program-end-time')).toBe('09:00')
  })

  it('still asks for the end date when it is empty', async () => {
    mount(multiDay({ end_date: null }))
    await toStepTwo()

    await userEvent.click(screen.getByRole('button', { name: 'التالي' }))
    expect(warn).toHaveBeenCalledWith('تاريخ الانتهاء مطلوب')
    expect(screen.getAllByText(/تاريخ الانتهاء مطلوب/).length).toBeGreaterThan(0)
  })
})
