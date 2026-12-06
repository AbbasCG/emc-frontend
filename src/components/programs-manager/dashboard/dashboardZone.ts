import { NL_REFERENCE_LABEL, participantTimezone, resolveViewerZone, viewOccurrence, type ViewerZone } from '@/utils/programTime'
import { timezoneLabelAr } from '@/utils/userTimezone'

/**
 * The zone every time on the programs manager dashboard is shown in, and sent as `tz` on every dashboard request:
 * the signed-in user's saved zone when valid → else this browser's zone → else Europe/Amsterdam, flagged as a fallback.
 * (participantTimezone = saved zone or browser zone; resolveViewerZone = that zone or the flagged Amsterdam fallback.)
 */
export function resolveDashboardZone(userTimezone: string | null | undefined): ViewerZone {
  return resolveViewerZone(participantTimezone(userTimezone))
}

/** «توقيت الرياض» — the zone's own name (for Amsterdam «توقيت هولندا», even when it is the fallback). */
export function zoneName(zone: ViewerZone): string {
  return timezoneLabelAr(zone.timezone)
}

/** The sentence next to the date filters (contract §1). */
export function zoneSentence(zone: ViewerZone): string {
  return `الفترة تُحسب بالأيام المحلية في ${zoneName(zone)}، وتعتمد على مواعيد إقامة اللقاءات`
}

export type WhenText = {
  /** «الخميس 11 ديسمبر 2026، 01:30–02:30» in the viewer's zone. */
  primary: string
  /** «بتوقيت هولندا: الأربعاء 10 ديسمبر 2026، 23:30» — only when the Amsterdam calendar day differs. */
  reference: string | null
}

/** A meeting (or one instant when `endIso` is null) in the viewer's zone, with the Amsterdam reference line when the day differs. */
export function describeWhen(startIso: string | null | undefined, endIso: string | null | undefined, zone: ViewerZone): WhenText | null {
  if (!startIso) return null
  const view = viewOccurrence(startIso, endIso ?? startIso, zone.timezone)
  if (!view) return null
  const time = (start: string, end: string | null) => (endIso && end && end !== start ? `${start}–${end}` : start)
  const primary = `${view.local.dayName} ${view.local.dateLabel}، ${time(view.local.startLabel, view.local.endLabel)}${endIso && view.local.endsNextDay ? ' (ينتهي في اليوم التالي)' : ''}`
  const ref = view.dateDiffers && view.reference
    ? `${NL_REFERENCE_LABEL}: ${view.reference.dayName} ${view.reference.dateLabel}، ${time(view.reference.startLabel, view.reference.endLabel)}`
    : null

  return { primary, reference: ref }
}
