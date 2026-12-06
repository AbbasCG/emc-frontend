import type { ReactNode } from 'react'
import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react'
import type { ViewerZone } from '@/utils/programTime'
import { describeWhen } from './dashboardZone'

export const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue'

/** One dashboard section: a labelled card with its own heading (the heading names the section for screen readers). */
export function Panel({
  id,
  eyebrow,
  title,
  note,
  action,
  children,
  testId,
}: {
  id: string
  eyebrow: string
  title: string
  note?: ReactNode
  action?: ReactNode
  children: ReactNode
  testId: string
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      data-testid={testId}
      className="min-w-0 scroll-mt-4 rounded-2xl border border-navy/6 bg-white p-4 shadow-[0_1px_3px_rgba(12,42,75,0.06),0_8px_24px_-8px_rgba(12,42,75,0.08)] sm:p-5"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-black tracking-[0.12em] text-customBlue">{eyebrow}</p>
          <h2 id={`${id}-title`} className="mt-1 text-base font-black text-navy">{title}</h2>
          {note ? <p className="mt-1 text-[11px] font-semibold text-navy/55">{note}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

export function SectionSkeleton({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div role="status" aria-label={label} className="animate-pulse space-y-2" data-testid="section-skeleton">
      {Array.from({ length: rows }).map((_, i) => <div key={i} className="h-14 rounded-xl bg-navy/8" />)}
    </div>
  )
}

export function SectionError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-rose-200 bg-rose-50/70 px-4 py-6 text-center" data-testid="section-error">
      <AlertTriangle size={20} className="text-rose-500" aria-hidden />
      <p className="text-[13px] font-bold text-rose-900">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className={`inline-flex min-h-[2.25rem] items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-[11px] font-black text-white hover:bg-rose-700 ${focusRing}`}
      >
        <RefreshCw size={12} aria-hidden /> إعادة المحاولة
      </button>
    </div>
  )
}

/** A refresh failed but older data is still on screen: say so, keep the data, offer a retry. */
export function StaleNotice({ onRetry }: { onRetry: () => void }) {
  return (
    <p role="alert" className="mb-3 flex flex-wrap items-center gap-2 text-[11px] font-bold text-rose-700">
      تعذّر التحديث؛ المعروض آخر بيانات محمّلة.
      <button type="button" onClick={onRetry} className={`rounded-md px-2 py-1 font-black text-customBlue hover:underline ${focusRing}`}>
        إعادة المحاولة
      </button>
    </p>
  )
}

export function EmptyNote({ message, hint }: { message: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-dashed border-navy/12 bg-slate-50/80 px-4 py-6 text-center" data-testid="section-empty">
      <Inbox size={20} className="mx-auto text-navy/30" aria-hidden />
      <p className="mt-2 text-[13px] font-black text-navy/75">{message}</p>
      {hint ? <p className="mx-auto mt-1 max-w-sm text-[12px] font-medium text-navy/50">{hint}</p> : null}
    </div>
  )
}

const PILL_TONES = {
  slate: 'bg-slate-100 text-slate-700 ring-slate-200',
  blue: 'bg-sky-50 text-sky-800 ring-sky-200',
  green: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-900 ring-amber-200',
  rose: 'bg-rose-50 text-rose-800 ring-rose-200',
} as const

/** A coloured pill; the words always carry the state (colour only repeats it). */
export function StatePill({ tone, children, testId }: { tone: keyof typeof PILL_TONES; children: ReactNode; testId?: string }) {
  return (
    <span data-testid={testId} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black ring-1 ${PILL_TONES[tone]}`}>
      {children}
    </span>
  )
}

export function KindPill({ kind }: { kind: 'workshop' | 'course' }) {
  return kind === 'workshop' ? <StatePill tone="amber">ورشة</StatePill> : <StatePill tone="blue">دورة</StatePill>
}

/** A time in the viewer's zone (day name + date), and the «بتوقيت هولندا» line when the Amsterdam day differs. */
export function When({
  start,
  end,
  zone,
  prefix,
  testId,
  compact = false,
}: {
  start: string | null
  end?: string | null
  zone: ViewerZone
  prefix?: string
  testId?: string
  /** Inline, small text (one list row); the Amsterdam reference follows on the same line when there is room. */
  compact?: boolean
}) {
  const w = describeWhen(start, end ?? null, zone)
  if (!w) return <span className={compact ? 'text-[11px] font-semibold text-navy/45' : 'text-[12px] font-semibold text-navy/45'}>{prefix ? `${prefix} ` : ''}—</span>

  if (compact) {
    return (
      <span className="inline-flex min-w-0 flex-wrap gap-x-2" data-testid={testId}>
        <span className="font-bold text-navy/75">{prefix ? `${prefix} ` : ''}{w.primary}</span>
        {w.reference ? <span className="text-navy/50" data-testid="nl-reference">({w.reference})</span> : null}
      </span>
    )
  }

  return (
    <span className="block" data-testid={testId}>
      <span className="block text-[12px] font-bold text-navy/80">{prefix ? `${prefix} ` : ''}{w.primary}</span>
      {w.reference ? <span className="block text-[11px] font-semibold text-navy/50" data-testid="nl-reference">{w.reference}</span> : null}
    </span>
  )
}
