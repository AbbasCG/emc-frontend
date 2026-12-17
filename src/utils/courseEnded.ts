import type { Course } from '@/types'
import { isProgramScheduleEnded } from '@/utils/programSchedule'

/** Standard Arabic label for ended courses (public + admin). */
export const ENDED_COURSE_LABEL_AR = 'منتهية'

export const ENDED_COURSE_DETAIL_MESSAGE =
  'انتهت هذه الدورة. يمكنك الاطلاع على تفاصيلها ضمن برامجنا السابقة.'

type EndedLike = {
  is_ended?: boolean | number | null
  computed_status?: string | null
  status?: string | null
  start_date?: string | null
  start_time?: string | null
  end_date?: string | null
  end_time?: string | null
  schedule_status?: string | null
  is_published?: boolean | number | null
  registration_open?: boolean | number | string | null
}

function isPublishedLike(c: EndedLike): boolean {
  if (c.is_published === true || c.is_published === 1) return true
  const s = String(c.status ?? '').toLowerCase()
  return s === 'published' || s === 'active'
}

/** A status the row names that is not a published one (draft, archived, cancelled …); no status at all is not «unpublished». */
function isUnpublished(c: EndedLike): boolean {
  if (c.is_published === true || c.is_published === 1) return false
  const s = String(c.status ?? '').trim().toLowerCase()
  return s !== '' && s !== 'published' && s !== 'active'
}

/**
 * Ended = the program's schedule is over (resolveProgramSchedule: the server's schedule fields re-read on this clock). An older
 * payload without them: its own is_ended / computed_status, else — published rows only — the date + time as Amsterdam wall time.
 */
export function resolveCourseIsEnded(input: EndedLike | Course | Record<string, unknown>, nowMs: number = Date.now()): boolean {
  const c = input as EndedLike
  // draft / archived / cancelled keep their own label: never «ended» (the server's is_ended has the same gate)
  if (typeof c.schedule_status === 'string' && c.schedule_status !== '') return !isUnpublished(c) && isProgramScheduleEnded(c, nowMs)
  if (c.is_ended === true || c.is_ended === 1) return true
  if (c.is_ended === false || c.is_ended === 0) return false
  if (String(c.computed_status ?? '').toLowerCase() === 'ended') return true
  return isPublishedLike(c) && isProgramScheduleEnded(c, nowMs)
}

export function resolveCourseComputedStatus(c: EndedLike, nowMs: number = Date.now()): 'draft' | 'published' | 'archived' | 'ended' {
  if (resolveCourseIsEnded(c, nowMs)) return 'ended'
  const s = String(c.status ?? 'draft').toLowerCase()
  if (s === 'archived') return 'archived'
  if (s === 'published' || s === 'active') return 'published'
  return 'draft'
}

export function endedCourseBlocksEnrollment(c: EndedLike, nowMs: number = Date.now()): boolean {
  if (!resolveCourseIsEnded(c, nowMs)) return false
  const open = c.registration_open
  if (open === true || open === 1) return false
  if (typeof open === 'string') {
    const s = open.trim().toLowerCase()
    if (s === '1' || s === 'true') return false
  }
  return true
}
