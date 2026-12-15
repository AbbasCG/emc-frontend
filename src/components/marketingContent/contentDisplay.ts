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

/** The program's audience clocks: Mecca and the Netherlands (EMC's two reference zones). */
export const NETHERLANDS_TIMEZONE = 'Europe/Amsterdam'

/** «9:00 م مكة | 7:00 م هولندا»; '' for a missing / unparsable instant. */
export function meccaNlTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const mecca = formatInZone(iso, MECCA_TIMEZONE)
  const nl = formatInZone(iso, NETHERLANDS_TIMEZONE)
  if (!mecca || !nl) return ''

  return `${mecca.startLabel} مكة | ${nl.startLabel} هولندا`
}

/** «الأحد 20 ديسمبر 2026 · 9:00 م مكة | 7:00 م هولندا» (the day as it is in Mecca). */
export function meccaNlAt(iso: string | null | undefined): string {
  if (!iso) return ''
  const mecca = formatInZone(iso, MECCA_TIMEZONE)

  return mecca ? `${mecca.dayName} ${mecca.dateLabel} · ${meccaNlTime(iso)}` : ''
}

/** «ساعتان», «90 دقيقة» … ; '' when unknown. */
export function durationLabel(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return ''
  if (minutes % 60 !== 0) return `${minutes} دقيقة`
  const h = minutes / 60
  if (h === 1) return 'ساعة'
  if (h === 2) return 'ساعتان'

  return h <= 10 ? `${h} ساعات` : `${h} ساعة`
}

/** «مجاني» or the price the program record carries. */
export function priceLabel(program: { is_free: boolean; price: string | null; currency?: string | null }): string {
  if (program.is_free) return 'مجاني'

  return program.price ? [program.price, program.currency].filter(Boolean).join(' ') : 'مدفوع'
}

/** Arabic forms of a counted noun: 1, 2, 3–10 and 11+ (also 0). */
export interface CountForms {
  one: string
  two: string
  few: string
  many: string
}

export const NOUNS = {
  piece: { one: 'قطعة', two: 'قطعتان', few: 'قطع', many: 'قطعة' },
  platform: { one: 'منصة', two: 'منصتان', few: 'منصات', many: 'منصة' },
  draft: { one: 'مسودة', two: 'مسودتان', few: 'مسودات', many: 'مسودة' },
  version: { one: 'نسخة', two: 'نسختان', few: 'نسخ', many: 'نسخة' },
  row: { one: 'صف', two: 'صفان', few: 'صفوف', many: 'صفًا' },
  campaign: { one: 'حملة', two: 'حملتان', few: 'حملات', many: 'حملة' },
} satisfies Record<string, CountForms>

/** «1 قطعة», «2 قطعتان», «5 قطع», «12 قطعة» (the number agrees with the noun). */
export function countLabel(n: number, forms: CountForms): string {
  const tail = n % 100
  const form = n === 1 ? forms.one : n === 2 ? forms.two : tail >= 3 && tail <= 10 ? forms.few : forms.many

  return `${n} ${form}`
}

/** «منشور 2 من 5 نسخ» — a campaign's published versions out of its active ones. */
export function publishedOfLabel(published: number, active: number): string {
  return `منشور ${published} من ${countLabel(active, NOUNS.version)}`
}

/** An instant already behind us (a proposed time or a due date that has passed); false for empty / unparsable. */
export function isPast(iso: string | null | undefined, now: number = Date.now()): boolean {
  if (!iso) return false
  const t = Date.parse(iso)

  return Number.isFinite(t) && t < now
}
