import type { PublicProgramSchedule, PublicScheduleMoment } from '@/types'
import { participantTimezone, resolveViewerZone } from '@/utils/programTime'
import { ARABIC_GREGORIAN_LOCALE, SCHEDULE_TIMEZONE, formatInZone, timezoneLabelAr } from '@/utils/userTimezone'

/**
 * The «when» line of a public program page (under the title, before the enroll button), from the CONFIRMED schedule the API sends
 * (`public_schedule`). Times are shown in the visitor's zone (saved on the account, else this browser's), else Amsterdam, and the zone is
 * always named. The calendar day is the visitor's own; when Amsterdam is on another day, a reference line says so.
 */

export type ScheduleWhen = {
  /** «الثلاثاء» */
  day: string
  /** «15 ديسمبر 2026» */
  date: string
  /** «16:00–18:00», or «16:00» without an end */
  time: string
  /** The meeting ends on the next calendar day in that zone. */
  endsNextDay: boolean
}

export type ScheduleLine =
  /** Nothing to say (an older API without `public_schedule`, a self-paced path). */
  | { state: 'hidden' }
  /** «الموعد لم يُحدد بعد» */
  | { state: 'unset' }
  /** One meeting (a workshop, or a course with a single meeting). */
  | { state: 'meeting'; when: ScheduleWhen; zoneLabel: string; reference: ScheduleWhen | null }
  /** Several meetings: first and last day, and the next meeting while one is still ahead. */
  | { state: 'range'; fromDate: string; toDate: string; next: ScheduleWhen | null; zoneLabel: string; nextReference: ScheduleWhen | null }
  /** A path with its own dates (date-only, no time zone). */
  | { state: 'dates'; fromDate: string; toDate: string | null }

/** The Intl locale for the interface language: Gregorian calendar and Latin digits in Arabic, as everywhere else on EMC. */
export function scheduleLocale(language: string | null | undefined): string {
  const lang = (language ?? 'ar').toLowerCase()
  if (lang.startsWith('en')) return 'en-GB'
  if (lang.startsWith('nl')) return 'nl-NL'

  return ARABIC_GREGORIAN_LOCALE
}

/** The zone a visitor sees the schedule in (account → browser → Amsterdam). */
export function viewerScheduleZone(accountTimezone: string | null | undefined): string {
  return resolveViewerZone(participantTimezone(accountTimezone)).timezone
}

/** «توقيت هولندا» in Arabic; the IANA id (Europe/Amsterdam) in English and Dutch. */
export function scheduleZoneLabel(timezone: string, language: string | null | undefined): string {
  return scheduleLocale(language) === ARABIC_GREGORIAN_LOCALE ? timezoneLabelAr(timezone) : timezone
}

function whenIn(moment: PublicScheduleMoment, timezone: string, locale: string): (ScheduleWhen & { dateKey: string }) | null {
  if (!moment.starts_at_utc) return null
  const zoned = formatInZone(moment.starts_at_utc, timezone, moment.ends_at_utc)
  if (!zoned) return null
  const start = new Date(moment.starts_at_utc)
  const day = new Intl.DateTimeFormat(locale, { timeZone: timezone, weekday: 'long' }).format(start)
  const date = new Intl.DateTimeFormat(locale, { timeZone: timezone, day: 'numeric', month: 'long', year: 'numeric' }).format(start)
  const time = zoned.endLabel && zoned.endLabel !== zoned.startLabel ? `${zoned.startLabel}–${zoned.endLabel}` : zoned.startLabel

  return { day, date, time, endsNextDay: zoned.endsNextDay, dateKey: zoned.dateKey }
}

function strip(w: (ScheduleWhen & { dateKey: string }) | null): ScheduleWhen | null {
  if (!w) return null
  const { dateKey: _dateKey, ...rest } = w
  void _dateKey

  return rest
}

/** The Amsterdam view of a meeting, only when Amsterdam is on another calendar day than the visitor. */
function referenceFor(moment: PublicScheduleMoment, viewer: ScheduleWhen & { dateKey: string }, timezone: string, locale: string): ScheduleWhen | null {
  if (timezone === SCHEDULE_TIMEZONE) return null
  const nl = whenIn(moment, SCHEDULE_TIMEZONE, locale)

  return nl && nl.dateKey !== viewer.dateKey ? strip(nl) : null
}

/**
 * The line of a course or a workshop. `schedule` undefined = the API did not send one (an older backend): the line is hidden rather than
 * claiming «not set». A course with one meeting reads like a workshop.
 */
export function programScheduleLine(
  schedule: PublicProgramSchedule | null | undefined,
  opts: { timezone: string; language: string | null | undefined },
): ScheduleLine {
  if (schedule === undefined || schedule === null) return { state: 'hidden' }
  if (!schedule.confirmed || !schedule.first) return { state: 'unset' }

  const locale = scheduleLocale(opts.language)
  const zoneLabel = scheduleZoneLabel(opts.timezone, opts.language)
  const first = whenIn(schedule.first, opts.timezone, locale)
  if (!first) return { state: 'unset' }

  if (schedule.meetings_count <= 1 || !schedule.last) {
    return { state: 'meeting', when: strip(first) as ScheduleWhen, zoneLabel, reference: referenceFor(schedule.first, first, opts.timezone, locale) }
  }

  const last = whenIn(schedule.last, opts.timezone, locale)
  const next = schedule.next ? whenIn(schedule.next, opts.timezone, locale) : null

  return {
    state: 'range',
    fromDate: first.date,
    toDate: last?.date ?? first.date,
    next: strip(next),
    zoneLabel,
    nextReference: next && schedule.next ? referenceFor(schedule.next, next, opts.timezone, locale) : null,
  }
}

/** A calendar date (YYYY-MM-DD, no time) in the interface language; null when unreadable. */
export function formatCalendarDate(ymd: string | null | undefined, language: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/u.exec((ymd ?? '').trim())
  if (!m) return null
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12))
  if (Number.isNaN(d.getTime())) return null

  return new Intl.DateTimeFormat(scheduleLocale(language), { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(d)
}

/** A learning path: its own dates when it has them; hidden when it is self-paced (no start date). */
export function pathScheduleLine(startDate: string | null | undefined, endDate: string | null | undefined, language: string | null | undefined): ScheduleLine {
  const from = formatCalendarDate(startDate, language)
  if (!from) return { state: 'hidden' }

  return { state: 'dates', fromDate: from, toDate: formatCalendarDate(endDate, language) }
}

/** The first confirmed meeting has already begun (a course under way, a workshop that took place). */
export function programHasStarted(schedule: PublicProgramSchedule | null | undefined, now: Date = new Date()): boolean {
  const start = schedule?.confirmed ? schedule.first?.starts_at_utc : null
  if (!start) return false
  const at = new Date(start).getTime()

  return Number.isFinite(at) && at <= now.getTime()
}

/**
 * The start the journey's first step names: the first confirmed meeting's day in the visitor's zone; with an older API (no
 * `public_schedule`) the stored start date. null = not set yet.
 */
export function programStartLabel(
  schedule: PublicProgramSchedule | null | undefined,
  startDate: string | null | undefined,
  opts: { timezone: string; language: string | null | undefined },
): string | null {
  if (schedule === undefined || schedule === null) return formatCalendarDate(startDate, opts.language)
  if (!schedule.confirmed || !schedule.first) return null

  return whenIn(schedule.first, opts.timezone, scheduleLocale(opts.language))?.date ?? null
}

export type ScheduleRow = { key: 'when' | 'reference' | 'period' | 'next'; label: string; value: string }

type Translate = (key: string, options?: Record<string, unknown>) => string

/** «الأربعاء 16 ديسمبر 2026 · 00:00–02:00 · Asia/Tokyo» — the same words as the line under the title. */
export function whenText(when: ScheduleWhen, t: Translate, zoneLabel?: string): string {
  // the time range and a Latin zone id are isolated left-to-right (LRI … PDI), as the line under the title does with dir="ltr" / <bdi>:
  // in an Arabic row «18:00–20:00» would otherwise show as «20:00–18:00»
  const ltr = (s: string) => `\u2066${s}\u2069`
  return [
    `${when.day} ${when.date}`,
    when.endsNextDay ? `${ltr(when.time)} ${t('courseDetailsPage.scheduleLine.endsNextDay')}` : ltr(when.time),
    zoneLabel ? `\u2068${zoneLabel}\u2069` : '',
  ].filter(Boolean).join(' · ')
}

/**
 * The rows «الجدول والتفاصيل» shows for the schedule, built from the SAME ScheduleLine as the line under the title, so a visitor reads
 * one date, one time and one zone on the page. Empty when the line is hidden (an older API), so the card keeps its own fields.
 */
export function scheduleRows(line: ScheduleLine, t: Translate): ScheduleRow[] {
  const L = (k: string) => t(`courseDetailsPage.scheduleLine.${k}`)
  switch (line.state) {
    case 'hidden':
      return []
    case 'unset':
      return [{ key: 'when', label: L('label'), value: L('unset') }]
    case 'meeting':
      return [
        { key: 'when', label: L('label'), value: whenText(line.when, t, line.zoneLabel) },
        ...(line.reference ? [{ key: 'reference' as const, label: L('reference'), value: whenText(line.reference, t) }] : []),
      ]
    case 'range':
      return [
        { key: 'period', label: L('label'), value: `${t('courseDetailsPage.scheduleLine.fromTo', { from: line.fromDate, to: line.toDate })} · \u2068${line.zoneLabel}\u2069` },
        ...(line.next ? [{ key: 'next' as const, label: L('next'), value: whenText(line.next, t) }] : []),
        ...(line.nextReference ? [{ key: 'reference' as const, label: L('reference'), value: whenText(line.nextReference, t) }] : []),
      ]
    case 'dates':
      return [{
        key: 'period',
        label: L('label'),
        value: line.toDate ? t('courseDetailsPage.scheduleLine.fromTo', { from: line.fromDate, to: line.toDate }) : t('courseDetailsPage.scheduleLine.starts', { date: line.fromDate }),
      }]
  }
}
