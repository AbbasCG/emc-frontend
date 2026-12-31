import type { TFunction } from 'i18next'
import type { Course } from '../types'
import type { LearningPath } from '@/api/learningPathsApi'
import { resolveCourseIsEnded } from '@/utils/courseEnded'
import { sectionOfProgram } from '@/utils/programLinks'
import { learningPathEffectivePrice } from '@/utils/learningPathPrice'
import {
  formatProgramScheduleDate,
  formatProgramScheduleTime,
  programScheduleMoment,
  resolveProgramSchedule,
  sortProgramsBySchedule,
} from '@/utils/programSchedule'
import { intlLocaleFor } from '@/utils/courseLocalization'

/**
 * Shared, read-only helpers for the homepage proposal sections.
 * They only format fields that arrived from the API; a missing price, date or
 * duration stays missing instead of being replaced with an invented value.
 */
export function isPublishedProgram(program: Course): boolean {
  const status = String(program.status ?? '').trim().toLowerCase()
  if (program.is_published === false || program.is_published === 0) return false
  return status === '' || status === 'published' || status === 'active'
}

export function isFreeProgram(program: Course): boolean {
  if (program.type === 'free' || program.is_free === true || program.is_free === 1) return true
  if (program.price === null || program.price === undefined || program.price === '') return false
  const price = Number(program.price)
  return Number.isFinite(price) && price <= 0
}

export function getUpcomingWorkshops(programs: Course[], nowMs: number, limit?: number): Course[] {
  const workshops = programs.filter((program) => {
    if (!program.title || !isPublishedProgram(program)) return false
    if (sectionOfProgram(program) !== 'workshops') return false
    if (resolveCourseIsEnded(program, nowMs)) return false
    const schedule = resolveProgramSchedule(program, nowMs, { singleDay: true })
    return schedule.status === 'upcoming' || schedule.status === 'live'
  })
  const sorted = sortProgramsBySchedule(workshops, nowMs, 'upcoming', { singleDay: true })
  return typeof limit === 'number' ? sorted.slice(0, limit) : sorted
}

export function programDateTimeLabel(program: Course, lang: string, nowMs: number): string | null {
  const schedule = resolveProgramSchedule(program, nowMs, {
    singleDay: sectionOfProgram(program) === 'workshops',
  })
  const moment = programScheduleMoment(schedule)
  if (!moment) return null
  const date = formatProgramScheduleDate(moment.at, lang)
  return moment.showTime ? `${date} · ${formatProgramScheduleTime(moment.at, lang)}` : date
}

export function programPriceLabel(program: Course, t: TFunction, lang: string): string | null {
  if (isFreeProgram(program)) return t('home.pathFinder.meta.free')
  if (program.price === null || program.price === undefined || program.price === '') return null
  const price = Number(program.price)
  if (!Number.isFinite(price)) return String(program.price)
  const locale = intlLocaleFor(lang)
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: program.currency || 'EUR',
      maximumFractionDigits: Number.isInteger(price) ? 0 : 2,
    }).format(price)
  } catch {
    return `${price} ${program.currency || 'EUR'}`
  }
}

export function programDurationLabel(program: Course, t: TFunction): string | null {
  const hours = Number(program.training_hours || 0)
  if (Number.isFinite(hours) && hours > 0) return t('home.pathFinder.meta.hours', { hours })
  const duration = program.duration?.trim()
  if (duration && /[^\d\s.,-]/.test(duration)) return duration
  return null
}

export function learningPathDurationLabel(path: LearningPath, t: TFunction): string | null {
  if (path.duration == null || String(path.duration).trim() === '') return null
  const value = Number(path.duration)
  if (!Number.isFinite(value) || value <= 0) return String(path.duration).trim()
  const unit = String(path.duration_unit || 'weeks').toLowerCase()
  const unitKey =
    unit === 'months' || unit === 'month'
      ? 'home.proposal.durationUnits.months'
      : unit === 'days' || unit === 'day'
        ? 'home.proposal.durationUnits.days'
        : 'home.proposal.durationUnits.weeks'
  return t('home.proposal.durationValue', { count: value, unit: t(unitKey) })
}

/**
 * A learning path (GET /learning-paths) as a homepage program row. Paths are not part of GET /courses or /workshops, so the
 * programs section would otherwise never have one. Schedule, status, level and translations keep their names; only the fields
 * the card reads under another name are mapped, and nothing the path does not carry is filled in.
 */
export function learningPathAsProgram(path: LearningPath, t: TFunction): Course {
  const price = learningPathEffectivePrice(path)
  return {
    ...path,
    public_section: 'learning-paths',
    program_kind: 'path',
    type: price != null && price > 0 ? 'paid' : 'free',
    price: price ?? 0,
    description: path.full_description,
    image_url: path.featured_image,
    duration: learningPathDurationLabel(path, t),
  } as unknown as Course
}
