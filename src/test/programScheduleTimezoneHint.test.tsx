import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { CourseProgramFormModal } from '@/pages/super-admin/crud/programs/CourseProgramFormModal'
import * as courses from '@/api/adminCoursesApi'
import * as instructors from '@/api/adminInstructorsApi'
import * as invitations from '@/api/instructorInvitationApi'
import type { Course } from '@/types'

/** Step 2 of the program form states that the schedule is typed in Netherlands time (Europe/Amsterdam), for workshops and courses alike. */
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

describe('schedule step: Netherlands-time hint', () => {
  it.each([['workshop', workshop()], ['course', multiDay()]])('a %s says its times are in Netherlands time', async (_kind, course) => {
    mount(course)
    await toStepTwo()

    const hint = screen.getByTestId('program-schedule-timezone-hint')
    expect(hint).toHaveTextContent('الأوقات بتوقيت هولندا (Europe/Amsterdam)')
    // it sits above the date and time fields it explains
    const start = screen.getByTestId('program-start-date')
    expect(hint.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByTestId('program-schedule-error')).not.toBeInTheDocument()
  })
})
