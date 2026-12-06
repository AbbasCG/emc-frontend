import type { Course } from '@/types'
import type { LmsSession, TeachingCourseLms } from '@/types/lms'
import { inferProgramKind } from '@/pages/super-admin/crud/programs/programConsoleUtils'

/**
 * A ONE-SESSION workshop (a single meeting). The attendance of such a workshop belongs to the programs team, never its instructor, so the
 * instructor's pages do not offer it (the server refuses it anyway with `WORKSHOP_ATTENDANCE_RESTRICTED`).
 *
 * Mirrors the server's `CourseDisplay::isOneSession(program_type, session_format)`: only the one-session program types / formats count; a bare
 * `program_type === 'workshop'` is NOT enough to decide on its own (a workshop can have several meetings). `inferProgramKind` is used for the
 * remaining case where the course says it is a workshop and says nothing that contradicts a single meeting.
 */
export function isOneSessionWorkshop(c: Pick<TeachingCourseLms, 'program_type' | 'program_kind' | 'session_format' | 'sessions_count'>): boolean {
  const pt = String(c.program_type ?? c.program_kind ?? '').trim().toLowerCase()
  const sf = String(c.session_format ?? '').trim().toLowerCase()
  if (pt === 'one_session' || pt === 'workshop_one_session') return true
  if (sf === 'workshop_single_session' || sf === 'workshop_one_session' || sf.includes('one_session') || sf.includes('لقاء واحد')) return true

  const kind = inferProgramKind(c as unknown as Course)
  const meetings = typeof c.sessions_count === 'number' ? c.sessions_count : null

  return kind === 'workshop' && sf === '' && (meetings === null || meetings <= 1)
}

type AttendanceFlagged = { attendance_allowed?: boolean | null; program_kind?: string | null }

/** What the server said explicitly (`attendance_allowed`, then `program_kind`), or null when the payload predates those fields. */
function explicitAttendanceVerdict(item: AttendanceFlagged | null | undefined): boolean | null {
  if (!item) return null
  if (item.attendance_allowed === false) return true
  if (item.attendance_allowed === true) return false
  const kind = String(item.program_kind ?? '').trim().toLowerCase()
  if (kind === 'workshop') return true
  if (kind === 'course') return false

  return null
}

/**
 * Whether the instructor must NOT be offered an attendance link for this program (a workshop's sheet belongs to programs management; a
 * course's sheet belongs to its instructor). The server's `attendance_allowed` / `program_kind` win; an older payload falls back to the
 * one-session rule on the course (`course` is the course a session belongs to, when the caller has the courses list).
 */
export function isAttendanceRestricted(item: AttendanceFlagged & Partial<TeachingCourseLms>, course?: (AttendanceFlagged & Partial<TeachingCourseLms>) | null): boolean {
  const own = explicitAttendanceVerdict(item)
  if (own !== null) return own
  if (course) {
    const fromCourse = explicitAttendanceVerdict(course)
    if (fromCourse !== null) return fromCourse

    return isOneSessionWorkshop(course)
  }

  return isOneSessionWorkshop(item)
}

/** Session -> its course (by `course_id`), so an old session payload can still be judged by the course it belongs to. */
export function isSessionAttendanceRestricted(session: Pick<LmsSession, 'course_id'> & AttendanceFlagged, coursesById: ReadonlyMap<number, TeachingCourseLms>): boolean {
  const course = session.course_id != null ? coursesById.get(Number(session.course_id)) ?? null : null
  const own = explicitAttendanceVerdict(session)
  if (own !== null) return own

  return course ? isAttendanceRestricted(course) : false
}

export function indexCoursesById(courses: readonly TeachingCourseLms[] | null | undefined): Map<number, TeachingCourseLms> {
  const map = new Map<number, TeachingCourseLms>()
  for (const c of courses ?? []) if (c && c.id != null) map.set(Number(c.id), c)

  return map
}
