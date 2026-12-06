import type { ReactNode } from 'react'
import { AlertCircle, RefreshCw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { registrationLabel } from './detailsFormat'
import { getRegistrationStatusBadge } from '@/utils/statusLabels'
import { EmptyPanel, ErrorPanel, LoadingPanel } from '@/pages/super-admin/crud/shared/States'

const TONES = {
  blue: 'text-customBlue',
  orange: 'text-amber-700',
  green: 'text-emerald-700',
  ink: 'text-deepBlue',
} as const

/** One headline number. On a phone these sit two to a row; the label wraps instead of truncating. */
export function StatTile({ label, value, hint, tone = 'ink' }: { label: string; value: ReactNode; hint?: string; tone?: keyof typeof TONES }) {
  return (
    <div className="min-w-0 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-3 text-right shadow-sm" data-testid="stat-tile">
      <p className="text-[11px] font-black leading-snug text-deepBlue/60">{label}</p>
      <p className={cn('mt-1 font-mono text-2xl font-black tabular-nums', TONES[tone])}>{value}</p>
      {hint ? <p className="mt-0.5 text-[10px] font-semibold leading-snug text-deepBlue/40">{hint}</p> : null}
    </div>
  )
}

/** A small coloured pill. */
export function Pill({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'blue' | 'green' | 'amber' | 'rose' | 'violet' }) {
  const cls = {
    slate: 'bg-slate-100 text-slate-700 ring-slate-200',
    blue: 'bg-sky-50 text-sky-800 ring-sky-200',
    green: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
    amber: 'bg-amber-50 text-amber-800 ring-amber-200',
    rose: 'bg-rose-50 text-rose-800 ring-rose-200',
    violet: 'bg-violet-50 text-violet-800 ring-violet-200',
  }[tone]

  return <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black ring-1', cls)}>{children}</span>
}

export function RegistrationBadge({ status, label }: { status: string | null; label?: string | null }) {
  const c = getRegistrationStatusBadge(status)

  return <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-black ring-1', c.bg, c.text, c.ring)}>{registrationLabel(status, label)}</span>
}

/** Loading / error (with retry) / empty / content: the same four states in every section of the details page. */
export function SectionState({
  loading,
  error,
  empty,
  emptyTitle,
  emptyHint,
  errorTitle,
  onRetry,
  children,
}: {
  loading: boolean
  error: boolean
  empty: boolean
  emptyTitle: string
  emptyHint?: string
  errorTitle: string
  onRetry: () => void
  children: ReactNode
}) {
  if (loading) return <LoadingPanel />
  if (error) {
    return (
      <div className="space-y-3">
        <ErrorPanel title={errorTitle} hint="تحقق من الاتصال ثم أعد المحاولة." />
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 rounded-xl bg-customBlue px-4 py-2 text-[12px] font-black text-white transition hover:brightness-105"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          إعادة المحاولة
        </button>
      </div>
    )
  }
  if (empty) return <EmptyPanel title={emptyTitle} subtitle={emptyHint} />

  return <>{children}</>
}

/** «تعذّر التحديث»: shown above content that is still on screen (the last good data), with a retry. Never replaces the content. */
export function RefreshFailedNotice({ onRetry, what = 'البيانات' }: { onRetry: () => void; what?: string }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] font-bold text-amber-900" data-testid="refresh-failed">
      <span className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
        تعذّر تحديث {what}. المعروض آخر نسخة محمّلة، ولم يضِع شيء مما أدخلته.
      </span>
      <button type="button" onClick={onRetry} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1 text-[12px] font-black text-deepBlue ring-1 ring-amber-200 transition hover:bg-amber-100">
        <RefreshCw className="h-3.5 w-3.5" aria-hidden />
        إعادة المحاولة
      </button>
    </div>
  )
}
