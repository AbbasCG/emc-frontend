import type { Course } from '@/types'
import type { TeachingCourseLms } from '@/types/lms'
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
