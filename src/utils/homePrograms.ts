import type { TFunction } from 'i18next'
import type { Course } from '../types'
import { resolveCourseIsEnded } from '@/utils/courseEnded'
import { sectionOfProgram } from '@/utils/programLinks'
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

