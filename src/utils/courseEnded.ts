import type { Course } from '@/types'
import { isProgramScheduleEnded } from '@/utils/programSchedule'
import { courseStatusLabel, type TranslateFn } from '@/utils/courseLocalization'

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
 * payload without them: its «ended» word (is_ended true / computed_status ended) is kept; otherwise — published rows only — the
 * date + time as Amsterdam wall time decide. Its is_ended false is a snapshot of when it was sent: it never keeps a row open.
 */
export function resolveCourseIsEnded(input: EndedLike | Course | Record<string, unknown>, nowMs: number = Date.now()): boolean {
  const c = input as EndedLike
  // draft / archived / cancelled keep their own label: never «ended» (the server's is_ended has the same gate)
  if (typeof c.schedule_status === 'string' && c.schedule_status !== '') return !isUnpublished(c) && isProgramScheduleEnded(c, nowMs)
  if (c.is_ended === true || c.is_ended === 1) return true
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

/**
 * An ended program cannot be registered for, whatever its registration_open says (programRegistrationClosedReason: the one rule of
 * cards and detail pages). Kept as a named helper for the enrollment card.
 */
export function endedCourseBlocksEnrollment(c: EndedLike, nowMs: number = Date.now()): boolean {
  return resolveCourseIsEnded(c, nowMs)
}

/**
 * The status label in the interface language: an ended program reads «منتهية / Ended /
 * Afgelopen» from i18n; otherwise the row's status CODE (schedule_status, then
 * computed_status, then status) is translated, and backend free text is shown as sent.
 * Null when the row names no status at all.
 */
export function resolveCourseStatusLabel(
  c: EndedLike & { schedule_status?: string | null },
  t: TranslateFn,
  nowMs: number = Date.now(),
): string | null {
  if (resolveCourseIsEnded(c, nowMs)) return courseStatusLabel('ended', t)
  return courseStatusLabel(c.schedule_status, t) ?? courseStatusLabel(c.computed_status, t) ?? courseStatusLabel(c.status, t)
}
