import type { Course } from '@/types'
import { sortProgramsBySchedule } from '@/utils/programSchedule'

/**
 * Home page order of the featured programs: the shared schedule order (programSchedule — the same as /courses, /workshops and the
 * server): live first, then upcoming by the nearest start, then ended by the most recent end, then those without a date. Sort the
 * FULL list, then slice.
 */
export function sortFeaturedPrograms(courses: Course[], nowMs: number = Date.now()): Course[] {
  return sortProgramsBySchedule(courses, nowMs, 'all')
}
