import { SCHEDULE_TIMEZONE, detectBrowserTimezone, formatInZone, isValidTimezone, timezoneLabelAr, type ZonedMoment } from '@/utils/userTimezone'

/**
 * Viewer-local display of a program meeting (an "occurrence"). The schedule is stored in UTC and authored in Europe/Amsterdam; the
 * visitor sees it FIRST in their own zone and, as a reference, in Amsterdam time («بتوقيت هولندا»). Built on `formatInZone`
 * (Intl only, Gregorian calendar, Latin digits, 24h clock; never a bare `ar-SA`).
 */

export const NL_REFERENCE_LABEL = 'بتوقيت هولندا'

export type ViewerZone = {
  /** The IANA zone actually used for display. */
  timezone: string
  /** True when the visitor has no (valid) zone, so Amsterdam time is shown on its own, and said so. */
  isFallback: boolean
  /** «توقيت الرياض», or «بتوقيت هولندا» when it is the fallback. */
  label: string
}

/** The zone to show times in: the visitor's own when valid, otherwise Amsterdam (flagged as a fallback). */
export function resolveViewerZone(timezone: string | null | undefined): ViewerZone {
  if (isValidTimezone(timezone)) return { timezone, isFallback: false, label: timezoneLabelAr(timezone) }

  return { timezone: SCHEDULE_TIMEZONE, isFallback: true, label: NL_REFERENCE_LABEL }
}

export type OccurrenceView = {
  zone: ViewerZone
  /** The meeting in the visitor's zone. */
  local: ZonedMoment
  /** The meeting in Amsterdam: shown as a reference line only when it differs from `local` (null otherwise). */
  reference: ZonedMoment | null
  /** The visitor's calendar day is not Amsterdam's: the page must say which day the Amsterdam schedule is on. */
  dateDiffers: boolean
}

/** null when the occurrence has an unparsable instant: the page then shows no time rather than a wrong one. */
export function viewOccurrence(startsAtUtc: string, endsAtUtc: string, timezone: string | null | undefined): OccurrenceView | null {
  const zone = resolveViewerZone(timezone)
  const local = formatInZone(startsAtUtc, zone.timezone, endsAtUtc)
  if (!local) return null
  const sameZone = zone.timezone === SCHEDULE_TIMEZONE
  const nl = sameZone ? local : formatInZone(startsAtUtc, SCHEDULE_TIMEZONE, endsAtUtc)

  return {
    zone,
    local,
    reference: sameZone ? null : nl,
    dateDiffers: nl ? nl.dateKey !== local.dateKey : false,
  }
}

/** «الخميس 12 ديسمبر 2026 الساعة 18:30 (توقيت الرياض)» — a single instant, e.g. when joining opens. */
export function formatInstantForViewer(isoUtc: string | null | undefined, timezone: string | null | undefined): string {
  if (!isoUtc) return ''
  const zone = resolveViewerZone(timezone)
  const m = formatInZone(isoUtc, zone.timezone)
  if (!m) return ''

  return `${m.dayName} ${m.dateLabel} الساعة ${m.startLabel} (${zone.label})`
}

/**
 * The zone a signed-in participant sees their meetings in: the zone saved on their account (`timezone_hint` from the server) when it is
 * valid, else this browser's own zone. null = neither is usable, and the formatters below fall back to Amsterdam time, saying so.
 */
export function participantTimezone(hint: string | null | undefined): string | null {
  if (isValidTimezone(hint)) return hint

  return detectBrowserTimezone()
}

/** «الخميس 12 ديسمبر 2026 الساعة 18:30 (توقيت الرياض)» in the participant's zone, the zone always named. */
export function formatParticipantInstant(isoUtc: string | null | undefined, hint: string | null | undefined): string {
  return formatInstantForViewer(isoUtc, participantTimezone(hint))
}

/** «الخميس 12 ديسمبر 2026، 18:30–19:30 (توقيت الرياض)» in the participant's zone; '' for an unreadable instant. */
export function formatParticipantRange(startIso: string | null | undefined, endIso: string | null | undefined, hint: string | null | undefined): string {
  if (!startIso) return ''
  const zone = resolveViewerZone(participantTimezone(hint))
  const m = formatInZone(startIso, zone.timezone, endIso ?? null)
  if (!m) return ''
  const time = m.endLabel ? `${m.startLabel}–${m.endLabel}` : m.startLabel

  return `${m.dayName} ${m.dateLabel}، ${time} (${zone.label})`
}
