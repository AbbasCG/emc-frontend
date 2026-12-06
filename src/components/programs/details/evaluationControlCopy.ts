import { Ban, CheckCircle2, Clock, PauseCircle, TimerOff } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { EvaluationControl, EvaluationEffectiveState, EvaluationValidityMode } from '@/api/programEvaluationControlApi'
import type { ProgramKind } from '@/api/programJourneyApi'
import { amsterdamWallClockToUtc } from '@/utils/amsterdamTime'
import { formatInZone, timezoneLabelAr } from '@/utils/userTimezone'
import { nlStamp } from './detailsFormat'

/** Copy and pure helpers of the evaluation control card («التقييمات»), kept apart so the card file exports components only. */

export const NL_SUFFIX = 'بتوقيت هولندا'

/** The badge of each state: a word AND an icon (never colour alone). */
export const EFFECTIVE_STATE_AR: Record<EvaluationEffectiveState, { label: string; Icon: LucideIcon; cls: string }> = {
  scheduled_waiting: { label: 'بانتظار الموعد', Icon: Clock, cls: 'bg-sky-50 text-sky-800 ring-sky-200' },
  open: { label: 'مفتوح', Icon: CheckCircle2, cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  paused: { label: 'موقوف مؤقتًا', Icon: PauseCircle, cls: 'bg-amber-50 text-amber-800 ring-amber-200' },
  expired: { label: 'منتهي', Icon: TimerOff, cls: 'bg-slate-100 text-slate-700 ring-slate-300' },
  cancelled: { label: 'ملغى', Icon: Ban, cls: 'bg-rose-50 text-rose-800 ring-rose-200' },
}

const STORED_STATUS_AR: Record<string, string> = { scheduled: 'بانتظار الموعد', open: 'مفتوح', paused: 'موقوف مؤقتًا', cancelled: 'ملغى' }

/** A status as the history records it (stored OR effective: `expired`, `scheduled_waiting`) → the same Arabic word as the badge. */
export function statusLabel(value: string): string {
  return (EFFECTIVE_STATE_AR as Record<string, { label: string } | undefined>)[value]?.label ?? STORED_STATUS_AR[value] ?? value
}

/** Every reason ProgramEvaluationService::eligibility() can give while the first invitations wait; anything else gets the neutral line. */
export const WAITING_REASON_AR: Record<string, string> = {
  not_ended: 'لم ينتهِ البرنامج بعد',
  sheets_pending: 'بانتظار تأكيد كشوف الحضور',
  no_meetings: 'لا توجد لقاءات مجدولة لهذا البرنامج بعد',
  not_published: 'البرنامج غير منشور، فلن تُرسل الدعوات قبل نشره',
  cancelled: 'البرنامج ملغى، فلن تُرسل دعوات التقييم',
  deleted: 'البرنامج محذوف، فلن تُرسل دعوات التقييم',
}

export const WAITING_REASON_FALLBACK_AR = 'لم تتحقق شروط إرسال الدعوات بعد'

export function waitingReasonText(reason: string | null): string | null {
  return reason ? (WAITING_REASON_AR[reason] ?? WAITING_REASON_FALLBACK_AR) : null
}

export const VALIDITY_AR: Record<EvaluationValidityMode, string> = { '7d': '7 أيام', '30d': '30 يومًا', custom: 'تاريخ ووقت مخصصان', none: 'بدون انتهاء' }

/** «16/07/2026 14:30 بتوقيت هولندا», or the fallback when there is no instant. */
export function nlWithSuffix(iso: string | null, fallback = '—'): string {
  return iso ? `${nlStamp(iso)} ${NL_SUFFIX}` : fallback
}

/**
 * An instant for the viewer: without `timezone` exactly `nlWithSuffix` (the program details page); with one (the programs manager
 * dashboard) «الجمعة 11 ديسمبر 2026 01:30 (توقيت الرياض)» — day name, date and time in that zone, the zone named.
 */
export function zonedWithSuffix(iso: string | null, timezone?: string | null, fallback = '—'): string {
  if (!timezone) return nlWithSuffix(iso, fallback)
  if (!iso) return fallback
  const m = formatInZone(iso, timezone)

  return m ? `${m.dayName} ${m.dateLabel} ${m.startLabel} (${timezoneLabelAr(timezone)})` : nlWithSuffix(iso, fallback)
}

export const PRESET_DAYS: Partial<Record<EvaluationValidityMode, number>> = { '7d': 7, '30d': 30 }

export function sendingRule(kind: ProgramKind | null | undefined): string {
  if (kind === 'workshop') return 'موعد الإرسال: بعد 30 دقيقة من نهاية الورشة، لمن انضم إليها عبر EMC.'
  if (kind === 'course') return 'موعد الإرسال: بعد 30 دقيقة من آخر لقاء، وبعد تأكيد كل كشوف الحضور، لمن حضر لقاءً واحدًا على الأقل.'

  return 'موعد الإرسال: بعد 30 دقيقة من نهاية البرنامج، لمن سُجّل حضوره.'
}

export function endsAtText(c: EvaluationControl, timezone?: string | null): string {
  if (c.expiresAt) return zonedWithSuffix(c.expiresAt, timezone)
  if (c.validityMode === 'none') return 'بدون موعد انتهاء'
  const days = PRESET_DAYS[c.validityMode]

  return days ? `بعد ${VALIDITY_AR[c.validityMode]} من أول فتح فعلي` : '—'
}

/** «16/07/2026 14:30» straight from an Amsterdam wall time `YYYY-MM-DDTHH:mm` (no conversion: it already is Dutch time). */
export function wallStamp(local: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})$/.exec(local)

  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}` : '—'
}

export type Preview = { text: string; past: boolean }

export function validityPreview(mode: EvaluationValidityMode, firstOpenedAt: string | null, customLocal: string, now: number = Date.now()): Preview | null {
  if (mode === 'none') return { text: 'بدون موعد انتهاء', past: false }
  if (mode === 'custom') {
    const at = amsterdamWallClockToUtc(customLocal)

    return at ? { text: `${wallStamp(customLocal)} ${NL_SUFFIX}`, past: at.getTime() <= now } : null
  }
  const days = PRESET_DAYS[mode] ?? 0
  const first = firstOpenedAt ? Date.parse(firstOpenedAt) : NaN
  if (!Number.isFinite(first)) return { text: 'يبدأ العدّ عند أول فتح فعلي للتقييم', past: false }
  const end = first + days * 86400000

  return { text: nlWithSuffix(new Date(end).toISOString()), past: end <= now }
}

