import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import TeacherDashboard from '@/pages/TeacherDashboard'
import apiClient from '@/api/axios'
import * as instructorApi from '@/api/instructorApi'
import { getSidebarByRole } from '@/layouts/dashboardSidebar'
import { normalizeAuthUser } from '@/utils/userIdentity'
import { indexCoursesById, isAttendanceRestricted, isSessionAttendanceRestricted } from '@/utils/instructorProgramKind'
import type { TeachingCourseLms } from '@/types/lms'

/**
 * Policy: a WORKSHOP's attendance sheet belongs to programs management; a COURSE's sheet belongs to its instructor. The instructor
 * dashboard, the sidebar and the session payload never offer an attendance link for a workshop, and keep it for a course.
 */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))
vi.mock('@/api/instructorApi', async (importActual) => {
  const actual = await importActual<typeof import('@/api/instructorApi')>()

  return { ...actual, fetchInstructorDashboardStats: vi.fn() }
})
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { name: 'م. سارة' } }) }))

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>
const fetchStats = instructorApi.fetchInstructorDashboardStats as unknown as ReturnType<typeof vi.fn>

const NOW = new Date().toISOString()
const LATER = new Date(Date.now() + 3600_000).toISOString()

function course(id: number, extra: Partial<TeachingCourseLms> = {}): TeachingCourseLms {
  return { id, title: `برنامج ${id}`, status: 'published', ...extra }
}

function stats(over: Record<string, unknown>) {
  return {
    dashboard: null, courses: [], classes: [], sessions: [], submissions: [], studentsCount: 0, submissionsPending: 0,
    attendancePending: 0, oralPending: 0, placementPending: 0, ...over,
  }
}

function renderDashboard() {
  return render(<MemoryRouter><TeacherDashboard /></MemoryRouter>)
}

beforeEach(() => {
  get.mockReset()
  fetchStats.mockReset()
})

describe('isAttendanceRestricted', () => {
  it('trusts the server fields first: attendance_allowed, then program_kind', () => {
    expect(isAttendanceRestricted({ attendance_allowed: false })).toBe(true)
    expect(isAttendanceRestricted({ attendance_allowed: true, program_kind: 'workshop' })).toBe(false)
    expect(isAttendanceRestricted({ program_kind: 'workshop' })).toBe(true)
    expect(isAttendanceRestricted({ program_kind: 'course', program_type: 'one_session' })).toBe(false)
  })

  it('falls back to the one-session rule (own fields, or the course a session belongs to) when the payload predates the fields', () => {
    expect(isAttendanceRestricted({ program_type: 'one_session' })).toBe(true)
    expect(isAttendanceRestricted({ program_type: 'course' })).toBe(false)
    expect(isAttendanceRestricted({}, course(1, { program_type: 'one_session' }))).toBe(true)

    const byId = indexCoursesById([course(1, { program_type: 'one_session' }), course(2, { program_type: 'course' })])
    expect(isSessionAttendanceRestricted({ course_id: 1 }, byId)).toBe(true)
    expect(isSessionAttendanceRestricted({ course_id: 2 }, byId)).toBe(false)
    expect(isSessionAttendanceRestricted({ course_id: 99 }, byId)).toBe(false)
    // the session's own verdict beats the course's
    expect(isSessionAttendanceRestricted({ course_id: 2, attendance_allowed: false }, byId)).toBe(true)
  })
})

describe('TeacherDashboard — today sessions', () => {
  it('offers «حضور» for a course session and never for a workshop session (new payload fields)', async () => {
    fetchStats.mockResolvedValue(stats({
      courses: [course(1), course(2)],
      sessions: [
        { id: 11, course_id: 1, course_name: 'دورة التصميم', starts_at: NOW, ends_at: LATER, status: 'scheduled', program_kind: 'course', attendance_allowed: true },
        { id: 12, course_id: 2, course_name: 'ورشة التسويق', starts_at: NOW, ends_at: LATER, status: 'scheduled', program_kind: 'workshop', attendance_allowed: false },
      ],
    }))
    const { container } = renderDashboard()

    await screen.findByText('دورة التصميم')
    expect(container.querySelector('a[href="/dashboard/instructor/attendance?session_id=11"]')).not.toBeNull()
    expect(screen.getByText('ورشة التسويق')).toBeInTheDocument()
    expect(container.querySelector('a[href="/dashboard/instructor/attendance?session_id=12"]')).toBeNull()
  })

  it('an older payload without the fields is judged by the course the session belongs to', async () => {
    fetchStats.mockResolvedValue(stats({
      courses: [course(1, { program_type: 'course' }), course(2, { program_type: 'one_session' })],
      sessions: [
        { id: 21, course_id: 1, course_name: 'دورة قديمة', starts_at: NOW, ends_at: LATER, status: 'scheduled' },
        { id: 22, course_id: 2, course_name: 'ورشة قديمة', starts_at: NOW, ends_at: LATER, status: 'scheduled' },
      ],
    }))
    const { container } = renderDashboard()

    await screen.findByText('دورة قديمة')
    expect(container.querySelector('a[href="/dashboard/instructor/attendance?session_id=21"]')).not.toBeNull()
    expect(container.querySelector('a[href="/dashboard/instructor/attendance?session_id=22"]')).toBeNull()
  })

  it('the «جلسات بلا حضور» alert never links to the attendance page for an instructor who only teaches workshops', async () => {
    fetchStats.mockResolvedValue(stats({
      courses: [course(2, { attendance_allowed: false, program_kind: 'workshop' })],
      attendancePending: 3,
      sessions: [],
    }))
    const { container } = renderDashboard()

    await screen.findByText('جلسات بلا حضور')
    expect(container.querySelector('a[href="/dashboard/instructor/attendance"]')).toBeNull()
  })

  it('keeps the alert and its link for an instructor who teaches a course', async () => {
    fetchStats.mockResolvedValue(stats({ courses: [course(1, { program_kind: 'course' }), course(2, { program_kind: 'workshop' })], attendancePending: 2 }))
    const { container } = renderDashboard()

    await screen.findByText('جلسات بلا حضور')
    expect(container.querySelector('a[href="/dashboard/instructor/attendance"]')).not.toBeNull()
  })
})

describe('instructor sidebar', () => {
  const hrefs = (ctx?: Parameters<typeof getSidebarByRole>[1]) => getSidebarByRole('instructor', ctx).flatMap((g) => g.items.map((i) => i.href))

  it('keeps «الحضور» for an instructor who teaches courses (and while it is not known)', () => {
    expect(hrefs()).toContain('/dashboard/instructor/attendance')
    expect(hrefs({ hasAttendanceCourses: true })).toContain('/dashboard/instructor/attendance')
  })

  it('has no «الحضور» for an instructor who teaches only workshops', () => {
    const list = hrefs({ hasAttendanceCourses: false })
    expect(list).not.toContain('/dashboard/instructor/attendance')
    expect(list).toContain('/dashboard/instructor/sessions')
  })
})

describe('the sidebar flag travels from the server to the user', () => {
  it('keeps has_attendance_courses from the envelope or the user record, and leaves it unknown when absent', () => {
    const base = { id: 7, name: 'م. سارة', email: 'a@b.test', role: 'instructor' }
    expect(normalizeAuthUser({ user: base, has_attendance_courses: false }).has_attendance_courses).toBe(false)
    expect(normalizeAuthUser({ ...base, has_attendance_courses: true }).has_attendance_courses).toBe(true)
    expect(normalizeAuthUser({ user: base }).has_attendance_courses).toBeUndefined()
  })
})

describe('fetchInstructorSessions keeps the attendance verdict of each row', () => {
  it('merges program_kind / attendance_allowed back by session id (the shared row normaliser drops them)', async () => {
    const actual = await vi.importActual<typeof import('@/api/instructorApi')>('@/api/instructorApi')
    get.mockResolvedValueOnce({
      data: {
        data: [
          { id: 1, course_id: 10, course_name: 'دورة', title: 'لقاء', starts_at: NOW, program_kind: 'course', attendance_allowed: true },
          { id: 2, course_id: 20, course_name: 'ورشة', title: 'لقاء', starts_at: NOW, program_kind: 'workshop', attendance_allowed: false },
          { id: 3, course_id: 30, course_name: 'قديم', title: 'لقاء', starts_at: NOW },
        ],
      },
    })
    const rows = await actual.fetchInstructorSessions()

    expect(rows.find((r) => r.id === 1)).toMatchObject({ program_kind: 'course', attendance_allowed: true })
    expect(rows.find((r) => r.id === 2)).toMatchObject({ program_kind: 'workshop', attendance_allowed: false })
    expect(rows.find((r) => r.id === 3)?.attendance_allowed).toBeUndefined()
  })
})
