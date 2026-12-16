import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { ChevronLeft, ChevronRight, Info } from 'lucide-react'
import type { Pagination, SourceRow } from '@/api/insightsApi'
import LoadErrorState from '@/components/dashboard/LoadErrorState'
import PlatformLogo from '@/components/marketingContent/PlatformLogo'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import { EmptyNote, SectionSkeleton, StaleNotice, focusRing } from '@/components/programs-manager/dashboard/dashboardUi'
import { describeLoadError } from '@/lib/describeLoadError'
import { formatCount, formatRatio } from './insightsFormat'
import type { InsightsLoad } from './useInsightsLoad'

export { Panel } from '@/components/programs-manager/dashboard/dashboardUi'

/** A number tile. With `onOpen` it is a button that opens the rows behind the number (its drill-down). */
export function MetricTile({
  label,
  value,
  hint,
  onOpen,
  testId,
  tone = 'plain',
}: {
  label: string
  value: string
  hint?: ReactNode
  onOpen?: () => void
  testId?: string
  tone?: 'plain' | 'attention'
}) {
  const body = (
    <>
      <span className="block text-[11px] font-black text-navy/55">{label}</span>
      <span className="mt-1 block text-xl font-black tabular-nums text-navy" data-testid={testId ? `${testId}-value` : undefined}>{value}</span>
      {hint ? <span className="mt-0.5 block text-[11px] font-semibold text-navy/50">{hint}</span> : null}
    </>
  )
  const base = `min-w-0 rounded-xl border px-3 py-3 text-right ${tone === 'attention' ? 'border-amber-200 bg-amber-50/60' : 'border-navy/8 bg-slate-50/70'}`

  if (!onOpen) return <div className={base} data-testid={testId}>{body}</div>

  return (
    <button
      type="button"
      onClick={onOpen}
      className={`${base} transition hover:border-customBlue/40 hover:bg-white ${focusRing}`}
      data-testid={testId}
      aria-label={`${label}: ${value} — عرض السجلات`}
    >
      {body}
    </button>
  )
}

/** A count that opens its drill-down (inside a table cell). */
export function CountButton({ value, label, onOpen, testId }: { value: number; label: string; onOpen: () => void; testId?: string }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`rounded-md px-1.5 py-0.5 font-black tabular-nums text-customBlue underline-offset-2 hover:underline ${focusRing}`}
      aria-label={`${label}: ${formatCount(value)} — عرض السجلات`}
      data-testid={testId}
    >
      {formatCount(value)}
    </button>
  )
}

/**
 * A link to a program or a request: a real link only when the server says this viewer may open it (`can`) and there is a page to open;
 * otherwise the same words as plain text. The dashboard URL (filters, open drill-down) goes along as `backTo`.
 */
export function GuardedLink({ to, can, children, testId }: { to: string | null | undefined; can: boolean; children: ReactNode; testId?: string }) {
  const location = useLocation()
  if (!can || !to) return <span className="font-bold text-navy" data-testid={testId ? `${testId}-text` : undefined}>{children}</span>

  return (
    <Link
      to={to}
      state={{ backTo: `${location.pathname}${location.search}` }}
      className={`font-black text-customBlue underline-offset-2 hover:underline ${focusRing}`}
      data-testid={testId}
    >
      {children}
    </Link>
  )
}

/** A table that scrolls inside its own box on a narrow screen (the page itself never scrolls sideways). */
export function ScrollTable({ label, children, minWidth = 'min-w-[40rem]' }: { label: string; children: ReactNode; minWidth?: string }) {
  return (
    <div className="relative max-w-full overflow-x-auto rounded-xl border border-navy/8" role="region" aria-label={label} tabIndex={0}>
      <table className={`w-full ${minWidth} border-collapse text-right text-[12px]`}>{children}</table>
    </div>
  )
}

export const th = 'whitespace-nowrap bg-slate-50 px-3 py-2 text-[11px] font-black text-navy/60'
export const td = 'border-t border-navy/6 px-3 py-2 align-top font-semibold text-navy/80'

/** The 7 registration-link sources (TikTok, «الرابط العام» and «غير معروف» included), with the drill-downs when given. */
export function SourcesTable({
  sources,
  onOpen,
  testId = 'sources-table',
  rate = formatRatio,
}: {
  sources: SourceRow[]
  onOpen?: (source: string, attendedOnly: boolean, label: string) => void
  testId?: string
  /** The percent format (the quality page uses the marketing module's, so the same numbers read the same on both pages). */
  rate?: (ratio: number | null) => string
}) {
  return (
    <div data-testid={testId}>
      <ScrollTable label="مصدر رابط التسجيل" minWidth="min-w-[26rem]">
        <thead>
          <tr>
            <th scope="col" className={th}>المصدر</th>
            <th scope="col" className={th}>التسجيلات</th>
            <th scope="col" className={th}>الحضور</th>
            <th scope="col" className={th}>نسبة الحضور</th>
          </tr>
        </thead>
        <tbody>
          {sources.map((s) => (
            <tr key={s.source} data-testid={`source-${s.source}`}>
              <th scope="row" className={`${td} font-black text-navy`}>
                <span className="inline-flex items-center gap-1.5">
                  <PlatformLogo platform={s.source} decorative />
                  {s.label}
                </span>
              </th>
              <td className={`${td} tabular-nums`}>
                {onOpen && s.registrations > 0 ? (
                  <CountButton value={s.registrations} label={`تسجيلات ${s.label}`} onOpen={() => onOpen(s.source, false, s.label)} testId={`source-${s.source}-registrations`} />
                ) : formatCount(s.registrations)}
              </td>
              <td className={`${td} tabular-nums`}>
                {onOpen && s.attendees > 0 ? (
                  <CountButton value={s.attendees} label={`حضور ${s.label}`} onOpen={() => onOpen(s.source, true, s.label)} testId={`source-${s.source}-attendees`} />
                ) : formatCount(s.attendees)}
              </td>
              <td className={`${td} tabular-nums`} data-testid={`source-${s.source}-rate`}>{rate(s.attendance_rate)}</td>
            </tr>
          ))}
        </tbody>
      </ScrollTable>
    </div>
  )
}

/** The server's own definitions of the numbers, folded away. */
export function Definitions({ definitions }: { definitions: Record<string, string> | undefined }) {
  const entries = Object.values(definitions ?? {}).filter((t) => typeof t === 'string' && t.trim() !== '')
  if (entries.length === 0) return null

  return (
    <details className="rounded-2xl border border-navy/6 bg-white p-3 text-[12px] sm:p-4" data-testid="definitions">
      <summary className={`flex cursor-pointer items-center gap-1.5 font-black text-navy/70 ${focusRing}`}>
        <Info size={14} className="text-customBlue" aria-hidden /> كيف تُحسب هذه المؤشرات؟
      </summary>
      <ul className="mt-3 list-disc space-y-1.5 pe-1 ps-5 font-semibold leading-6 text-navy/65">
        {entries.map((t) => <li key={t}>{t}</li>)}
      </ul>
    </details>
  )
}

/**
 * The page-level state of a summary: skeleton first, the no-access state for a 403 (no retry), a retryable error otherwise, and a
 * «تعذّر التحديث» line above older data when only a refresh failed.
 */
export function SummaryGate<T>({ load, forbiddenMessage, children }: { load: InsightsLoad<T>; forbiddenMessage: string; children: (data: T) => ReactNode }) {
  if (load.error && load.data === null) {
    return <LoadErrorState error={describeLoadError(load.error, { forbiddenMessage })} onRetry={load.retry} />
  }
  if (load.data === null) return <SectionSkeleton label="جارٍ تحميل المؤشرات" rows={4} />

  return (
    <div aria-busy={load.loading} className={load.loading ? 'opacity-70 transition-opacity' : undefined}>
      {load.error ? <StaleNotice onRetry={load.retry} /> : null}
      {children(load.data)}
    </div>
  )
}

export function Pager({ pagination, onPage, noun = 'سجل' }: { pagination: Pagination; onPage: (page: number) => void; noun?: string }) {
  const { page, last_page: last, total } = pagination
  const btn = `inline-flex min-h-[2.25rem] items-center gap-1 rounded-lg border border-navy/10 bg-white px-3 text-[11px] font-black text-navy/75 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`

  return (
    <nav className="flex flex-wrap items-center justify-between gap-2" aria-label="صفحات السجلات" data-testid="records-pager">
      <p className="text-[11px] font-bold text-navy/55" data-testid="records-page-info">
        صفحة {formatCount(page)} من {formatCount(last)} · {formatCount(total)} {noun}
      </p>
      <div className="flex gap-1.5">
        <button type="button" className={btn} disabled={page <= 1} onClick={() => onPage(page - 1)} data-testid="records-prev">
          <ChevronRight size={14} aria-hidden /> السابق
        </button>
        <button type="button" className={btn} disabled={page >= last} onClick={() => onPage(page + 1)} data-testid="records-next">
          التالي <ChevronLeft size={14} aria-hidden />
        </button>
      </div>
    </nav>
  )
}

/** The drill-down window: the rows behind one number, paginated, in a centered window. */
export function RecordsDialog<T>({
  open,
  title,
  subtitle,
  load,
  onPage,
  onClose,
  forbiddenMessage,
  children,
}: {
  open: boolean
  title: string
  subtitle?: ReactNode
  load: InsightsLoad<{ data: T[]; pagination: Pagination }>
  onPage: (page: number) => void
  onClose: () => void
  forbiddenMessage: string
  children: (rows: T[]) => ReactNode
}) {
  let body: ReactNode
  if (load.error) {
    body = <LoadErrorState error={describeLoadError(load.error, { forbiddenMessage })} onRetry={load.retry} />
  } else if (load.loading || load.data === null) {
    body = <SectionSkeleton label="جارٍ تحميل السجلات" rows={4} />
  } else if (load.data.data.length === 0) {
    body = <EmptyNote message="لا توجد سجلات لهذا المؤشر" hint="جرّب تغيير الفترة أو الفلاتر." />
  } else {
    body = (
      <div className="space-y-3">
        {children(load.data.data)}
        <Pager pagination={load.data.pagination} onPage={onPage} />
      </div>
    )
  }

  return (
    <CenteredDialog open={open} onClose={onClose} title={title} eyebrow="سجلات المؤشر" subtitle={subtitle} size="xl" initialFocus="panel" testId="records-dialog">
      <div dir="rtl" className="min-w-0 text-right">{body}</div>
    </CenteredDialog>
  )
}
