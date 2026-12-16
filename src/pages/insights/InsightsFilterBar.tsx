import { CalendarRange, Globe2, X } from 'lucide-react'
import type { InsightsFilters } from '@/api/insightsApi'
import { focusRing } from '@/components/programs-manager/dashboard/dashboardUi'
import { zoneName } from '@/components/programs-manager/dashboard/dashboardZone'
import type { ViewerZone } from '@/utils/programTime'
import { MODE_OPTIONS, STATUS_OPTIONS, TYPE_OPTIONS } from './insightsFormat'

/**
 * The one filter bar of an insights page: period (local days in the viewer's zone), program type, delivery mode and, on the quality
 * page, the request status. Everything lives in the page URL, so a drill-down, a linked page and «رجوع» keep it.
 */
export default function InsightsFilterBar({
  filters,
  zone,
  withStatus = false,
  onChange,
  basisNote,
  scope,
}: {
  filters: InsightsFilters
  zone: ViewerZone
  withStatus?: boolean
  onChange: (next: Partial<InsightsFilters>) => void
  /** What the period is measured on (the server's `period_basis`, in words). */
  basisNote?: string
  /** One program the page is limited to (the programs page's `?item=`): a chip that names it, removable on its own. */
  scope?: { label: string; note?: string; onRemove: () => void }
}) {
  const hasFilters =
    filters.from !== null || filters.to !== null || filters.type !== null || filters.deliveryMode !== null || (withStatus && filters.requestStatus !== null)
  const chip = (active: boolean) =>
    `h-9 rounded-lg px-3 text-[11px] font-black transition ${focusRing} ${active ? 'bg-navy text-white' : 'border border-navy/10 bg-white text-navy/70 hover:bg-slate-50'}`
  const field = `h-9 w-full rounded-lg border border-navy/12 bg-white px-2 text-[12px] font-bold text-navy ${focusRing}`

  return (
    <div className="min-w-0 space-y-3 rounded-2xl border border-navy/6 bg-white p-3 sm:p-4" role="group" aria-label="فلاتر المؤشرات" data-testid="insights-filters">
      <div className="flex flex-wrap items-end gap-2">
        <CalendarRange size={14} className="mb-2.5 hidden text-navy/40 sm:block" aria-hidden />
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          <label className="flex min-w-0 flex-col gap-1 text-[10px] font-black text-navy/55">
            من
            <input
              type="date"
              value={filters.from ?? ''}
              max={filters.to ?? undefined}
              onChange={(e) => onChange({ from: e.target.value || null })}
              className={field}
              data-testid="filter-from"
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-[10px] font-black text-navy/55">
            إلى
            <input
              type="date"
              value={filters.to ?? ''}
              min={filters.from ?? undefined}
              onChange={(e) => onChange({ to: e.target.value || null })}
              className={field}
              data-testid="filter-to"
            />
          </label>
        </div>
      </div>
      <p className="flex items-start gap-1.5 text-[11px] font-bold text-navy/60" data-testid="zone-note">
        <Globe2 size={13} className="mt-0.5 shrink-0 text-customBlue" aria-hidden />
        <span>
          الأيام بتوقيتك المحلي ({zoneName(zone)}){zone.isFallback ? '، ولم يُعرف توقيتك فاعتُمد توقيت هولندا' : ''}.
          {basisNote ? ` ${basisNote}` : ''}
        </span>
      </p>
      {scope ? (
        <div className="flex flex-wrap items-center gap-2" data-testid="filter-item">
          <span className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-lg bg-navy py-1 ps-3 pe-1 text-[11px] font-black text-white">
            <span className="min-w-0 truncate">{scope.label}</span>
            <button
              type="button"
              onClick={scope.onRemove}
              aria-label={`إزالة التحديد: ${scope.label}`}
              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-white/15 ${focusRing}`}
              data-testid="filter-item-remove"
            >
              <X size={13} aria-hidden />
            </button>
          </span>
          {scope.note ? <span className="text-[11px] font-bold text-navy/60">{scope.note}</span> : null}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="نوع البرنامج" data-testid="filter-type">
        <span className="me-1 text-[10px] font-black text-navy/55">النوع</span>
        {TYPE_OPTIONS.map((t) => (
          <button key={t.label} type="button" aria-pressed={filters.type === t.key} onClick={() => onChange({ type: t.key })} className={chip(filters.type === t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="طريقة التنفيذ" data-testid="filter-mode">
        <span className="me-1 text-[10px] font-black text-navy/55">طريقة التنفيذ</span>
        {MODE_OPTIONS.map((m) => (
          <button key={m.label} type="button" aria-pressed={filters.deliveryMode === m.key} onClick={() => onChange({ deliveryMode: m.key })} className={chip(filters.deliveryMode === m.key)}>
            {m.label}
          </button>
        ))}
      </div>
      {withStatus ? (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="حالة الطلب" data-testid="filter-status">
          <span className="me-1 text-[10px] font-black text-navy/55">حالة الطلب</span>
          {STATUS_OPTIONS.map((s) => (
            <button key={s.label} type="button" aria-pressed={filters.requestStatus === s.key} onClick={() => onChange({ requestStatus: s.key })} className={chip(filters.requestStatus === s.key)}>
              {s.label}
            </button>
          ))}
        </div>
      ) : null}
      {hasFilters ? (
        <button
          type="button"
          onClick={() => onChange({ from: null, to: null, type: null, deliveryMode: null, requestStatus: null })}
          className={`inline-flex h-9 items-center gap-1 rounded-lg px-3 text-[11px] font-black text-customBlue hover:underline ${focusRing}`}
          data-testid="filters-clear"
        >
          <X size={12} aria-hidden /> مسح الفلاتر
        </button>
      ) : null}
    </div>
  )
}
