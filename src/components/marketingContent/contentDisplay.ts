import type { Platform, Stage, VersionStatus, RevisionStatus } from '@/api/marketingContentApi'
import { formatInZone, isValidTimezone } from '@/utils/userTimezone'

/**
 * Display vocabulary of the content flow: soft stage colours (token classes only), version status tones, and the two clocks a
 * planned time is read in (the viewer's own zone and Mecca time). Status is never colour alone: every chip carries its label.
 */

export const STAGE_TONE: Record<Stage, string> = {
  idea: 'bg-ink-50 text-ink-600 ring-ink-200',
  writing: 'bg-brand-50 text-brand-600 ring-brand-200',
  design: 'bg-ice/40 text-night ring-ice',
  review: 'bg-accent-50 text-accent-900 ring-accent-200',
  approved: 'bg-success/10 text-success ring-success/30',
  scheduled: 'bg-brand-100 text-brand-700 ring-brand-300',
  published: 'bg-ink-100 text-navy ring-ink-200',
  cancelled: 'bg-danger/10 text-danger ring-danger/25',
}

/** The dot beside a stage column title / stepper step. */
export const STAGE_DOT: Record<Stage, string> = {
  idea: 'bg-ink-300',
  writing: 'bg-brand-600',
  design: 'bg-night',
  review: 'bg-accent-600',
  approved: 'bg-success',
  scheduled: 'bg-brand-400',
  published: 'bg-navy',
  cancelled: 'bg-danger',
}

export const VERSION_TONE: Record<VersionStatus, string> = {
  draft: 'bg-ink-50 text-ink-600 ring-ink-200',
  pending: 'bg-accent-50 text-accent-900 ring-accent-200',
  changes: 'bg-danger/10 text-danger ring-danger/25',
  approved: 'bg-success/10 text-success ring-success/30',
  published: 'bg-ink-100 text-navy ring-ink-200',
}

export const VERSION_DOT: Record<VersionStatus, string> = {
  draft: 'bg-ink-300',
  pending: 'bg-accent-600',
  changes: 'bg-danger',
  approved: 'bg-success',
  published: 'bg-navy',
}

export const REVISION_TONE: Record<RevisionStatus, string> = {
  draft: VERSION_TONE.draft,
  pending: VERSION_TONE.pending,
  changes: VERSION_TONE.changes,
  approved: VERSION_TONE.approved,
  discarded: 'bg-ink-50 text-ink-400 ring-ink-100',
}

/** The platform badge: a neutral chip with the short mark; the accessible name is the Arabic platform name. */
export const PLATFORM_MARK = 'bg-white text-ink-600 ring-ink-200'

/** Mecca time: the team's reference clock for publishing. */
export const MECCA_TIMEZONE = 'Asia/Riyadh'

export function viewerTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone

    return isValidTimezone(tz) ? tz : MECCA_TIMEZONE
  } catch {
    return MECCA_TIMEZONE
  }
}

/** «الأحد 20 ديسمبر 2026 · 18:30». '' for a missing / unparsable instant (never a wrong time). */
export function formatAt(iso: string | null | undefined, timezone: string = viewerTimezone()): string {
  if (!iso) return ''
  const m = formatInZone(iso, timezone)

  return m ? `${m.dayName} ${m.dateLabel} · ${m.startLabel}` : ''
}

/** Short form for cards: «20 ديسمبر 2026». */
export function formatDay(iso: string | null | undefined, timezone: string = viewerTimezone()): string {
  if (!iso) return ''
  const m = formatInZone(iso, timezone)

  return m ? m.dateLabel : ''
}

/** The instant in the viewer's zone and, when it differs, in Mecca time. */
export function dualClock(iso: string | null | undefined, timezone: string = viewerTimezone()): { local: string; mecca: string | null } {
  const local = formatAt(iso, timezone)
  if (!local) return { local: '', mecca: null }
  const mecca = timezone === MECCA_TIMEZONE ? null : formatAt(iso, MECCA_TIMEZONE)

  return { local, mecca: mecca && mecca !== local ? mecca : null }
}

/** The day key (YYYY-MM-DD) of an instant in a zone, for the calendar grid. */
export function dayKeyIn(iso: string, timezone: string = viewerTimezone()): string | null {
  const m = formatInZone(iso, timezone)

  return m ? m.dateKey : null
}

export const PLATFORM_ORDER: readonly Platform[] = ['instagram', 'facebook', 'linkedin', 'whatsapp', 'tiktok', 'telegram']
