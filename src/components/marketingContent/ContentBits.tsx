import { AlertTriangle, Check, Clock3, PauseCircle } from 'lucide-react'
import {
  PLATFORM_CODES,
  PLATFORM_LABELS,
  PLATFORMS,
  REVISION_STATUS_LABELS,
  STAGE_LABELS,
  VERSION_STATUS_LABELS,
  type Labelled,
  type Platform,
  type RevisionStatus,
  type Stage,
  type VersionStatus,
} from '@/api/marketingContentApi'
import { cn } from '@/lib/utils'
import { isPast, PLATFORM_ORDER, PLATFORM_TONE, REVISION_TONE, STAGE_DOT, STAGE_TONE, VERSION_DOT, VERSION_TONE } from './contentDisplay'

/** Small presentational pieces shared by the planner and the content card. */

export function StageChip({ stage, label, className }: { stage: Stage; label?: string; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-black ring-1', STAGE_TONE[stage], className)}>
      <span aria-hidden="true" className={cn('h-1.5 w-1.5 rounded-full', STAGE_DOT[stage])} />
      {label || STAGE_LABELS[stage]}
    </span>
  )
}

export function VersionStatusChip({ status, className }: { status: VersionStatus; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-black ring-1', VERSION_TONE[status], className)}>
      <span aria-hidden="true" className={cn('h-1.5 w-1.5 rounded-full', VERSION_DOT[status])} />
      {VERSION_STATUS_LABELS[status]}
    </span>
  )
}

export function RevisionStatusChip({ status }: { status: RevisionStatus }) {
  return (
    <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-black ring-1', REVISION_TONE[status])}>
      {REVISION_STATUS_LABELS[status]}
    </span>
  )
}

/**
 * The design's platform mark: a small coloured text badge (IG, FB, in, WA, TT, TG), not a logo. Its accessible name is the platform's
 * Arabic name (role="img"), so a screen reader says «إنستغرام», never «IG». An unknown key (a source the module does not list) renders
 * nothing.
 */
export function PlatformMark({ platform, muted = false, decorative = false, className }: { platform: Platform | string; muted?: boolean; decorative?: boolean; className?: string }) {
  if (!isPlatform(platform)) return null
  const name = `${PLATFORM_LABELS[platform]}${muted ? ' (غير مفعّلة)' : ''}`

  return (
    <span
      // `decorative`: the platform's name is written right beside the badge, so the badge is not read twice.
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : name}
      aria-hidden={decorative || undefined}
      title={name}
      dir="ltr"
      data-platform={platform}
      className={cn(
        'inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-[7px] px-1 font-latin text-[10px] font-black leading-none',
        PLATFORM_TONE[platform],
        muted && 'opacity-50 line-through',
        className,
      )}
    >
      {PLATFORM_CODES[platform]}
    </span>
  )
}

/**
 * A badge and the platform's name together (filters, tables): the name is the text, the badge only echoes it. A source that is not a
 * platform («الرابط العام», «غير معروف») shows its `label` alone.
 */
export function PlatformName({ platform, label, className }: { platform: Platform | string; label?: string; className?: string }) {
  if (!isPlatform(platform)) return label ? <span className={className}>{label}</span> : null

  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      <span aria-hidden="true" className={cn('inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-[7px] px-1 font-latin text-[10px] font-black leading-none', PLATFORM_TONE[platform])} dir="ltr">
        {PLATFORM_CODES[platform]}
      </span>
      {label || PLATFORM_LABELS[platform]}
    </span>
  )
}

const isPlatform = (p: string): p is Platform => (PLATFORMS as readonly string[]).includes(p)

/** «معلّقة» / «متأخر» with their reasons (as a tooltip in compact mode, as a list otherwise). */
export function PieceFlags({
  onHold,
  holdReasons,
  late,
  lateReasons,
  compact = false,
}: {
  onHold: boolean
  holdReasons: Labelled[]
  late: boolean
  lateReasons: Labelled[]
  compact?: boolean
}) {
  if (!onHold && !late) return null
  const reasons = (list: Labelled[]) => list.map((r) => r.label).join('، ')

  return (
    <div className="flex flex-wrap items-start gap-1.5">
      {onHold && (
        <span
          className="inline-flex items-center gap-1 rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-black text-accent-900 ring-1 ring-accent-200"
          title={compact ? reasons(holdReasons) : undefined}
        >
          <PauseCircle size={12} aria-hidden="true" />
          معلّقة
          {compact && holdReasons.length > 0 && <span className="sr-only">: {reasons(holdReasons)}</span>}
        </span>
      )}
      {late && (
        <span
          className="inline-flex items-center gap-1 rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-black text-danger ring-1 ring-danger/25"
          title={compact ? reasons(lateReasons) : undefined}
        >
          <AlertTriangle size={12} aria-hidden="true" />
          متأخر
          {compact && lateReasons.length > 0 && <span className="sr-only">: {reasons(lateReasons)}</span>}
        </span>
      )}
      {!compact && (onHold || late) && (
        <ul className="w-full space-y-0.5 text-[12px] font-bold text-ink-500">
          {onHold && holdReasons.map((r) => <li key={`h-${r.code}`}>معلّقة: {r.label}</li>)}
          {late && lateReasons.map((r) => <li key={`l-${r.code}`}>متأخر: {r.label}</li>)}
        </ul>
      )}
    </div>
  )
}

/** «منشور X من N» with a thin bar (the label is the information; the bar only echoes it). */
export function ProgressLabel({ published, active, label }: { published: number; active: number; label: string }) {
  const pct = active > 0 ? Math.round((published / active) * 100) : 0

  return (
    <div className="min-w-[6rem]">
      <p className="text-[11px] font-black text-ink-500">{label}</p>
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-ink-100" aria-hidden="true">
        <div className="h-full rounded-full bg-navy" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

export function PersonName({ person, empty = 'غير مُسنَد' }: { person: { name: string } | null; empty?: string }) {
  return person ? <span className="font-bold text-ink-600">{person.name}</span> : <span className="font-bold text-ink-300">{empty}</span>
}

/** Platform toggles (real buttons with aria-pressed), in the module's platform order. */
export function PlatformPicker({
  value,
  onChange,
  label = 'المنصات',
  disabled = false,
}: {
  value: Platform[]
  onChange: (next: Platform[]) => void
  label?: string
  disabled?: boolean
}) {
  const toggle = (p: Platform) => onChange(value.includes(p) ? value.filter((x) => x !== p) : PLATFORM_ORDER.filter((x) => x === p || value.includes(x)))

  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {PLATFORM_ORDER.map((p) => {
        const on = value.includes(p)

        return (
          <button
            key={p}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => toggle(p)}
            className={cn(
              'inline-flex min-h-[38px] items-center gap-2 rounded-xl px-3 text-[13px] font-bold transition emc-focus-ring disabled:cursor-not-allowed disabled:opacity-60',
              on ? 'border border-brand-600 bg-brand-50 text-navy' : 'border border-dashed border-ink-300 bg-white text-ink-500 hover:text-navy',
            )}
          >
            <PlatformName platform={p} />
            {on && <Check size={14} aria-hidden="true" className="text-brand-600" />}
          </button>
        )
      })}
    </div>
  )
}

/** «الموعد مضى»: a proposed / due time already behind us. A warning only, never a block. */
export function PastChip({ at, label = 'الموعد مضى' }: { at: string | null | undefined; label?: string }) {
  if (!isPast(at)) return null

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-black text-accent-900 ring-1 ring-accent-200" data-testid="past-chip">
      <Clock3 size={12} aria-hidden="true" />
      {label}
    </span>
  )
}
