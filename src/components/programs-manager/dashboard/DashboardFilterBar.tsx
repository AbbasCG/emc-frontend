import { CalendarRange, Globe2, X } from 'lucide-react'
import type { OverviewFilters, OverviewInstructor, ProgramKind } from '@/api/programsAttendanceOverviewApi'
import type { ViewerZone } from '@/utils/programTime'
import { useNow } from '@/hooks/useNow'
import { activePreset, presetRange, type PeriodPreset } from '../attendanceOverviewFilters'
import { focusRing } from './dashboardUi'
import { zoneSentence } from './dashboardZone'

const PRESETS: { key: PeriodPreset; label: string }[] = [
  { key: 'week', label: 'هذا الأسبوع' },
  { key: 'month', label: 'هذا الشهر' },
  { key: 'last30', label: 'آخر 30 يومًا' },
]

const TYPES: { key: ProgramKind | null; label: string }[] = [
  { key: null, label: 'الكل' },
  { key: 'workshop', label: 'ورش' },
  { key: 'course', label: 'دورات' },
]

/**
 * The dashboard's one filter bar: period (local days in the viewer zone), program type, instructor. It writes the SAME URL keys the
 * programs table reads (`att_from`, `att_to`, `att_type`, `att_instructor`), so cards, reports and the table share one source of truth.
 */
export default function DashboardFilterBar({
  filters,
  instructors,
  zone,
  onChange,
}: {
  filters: OverviewFilters
  instructors: OverviewInstructor[]
  zone: ViewerZone
  onChange: (next: Partial<OverviewFilters>) => void
}) {
  const now = useNow()
  const today = new Date(now)
  const preset = activePreset(filters, today, zone.timezone)
  const hasFilters = filters.from !== null || filters.to !== null || filters.programType !== null || filters.instructorId !== null
  // a selected instructor not in the list (shared link, list still loading) stays selectable
  const options = filters.instructorId !== null && !instructors.some((i) => i.id === filters.instructorId)
    ? [...instructors, { id: filters.instructorId, name: `مدرب #${filters.instructorId}` }]
    : instructors

  const chip = (active: boolean) =>
    `h-9 rounded-lg px-3 text-[11px] font-black transition ${focusRing} ${
      active ? 'bg-navy text-white' : 'border border-navy/10 bg-white text-navy/70 hover:bg-slate-50'
    }`
  const field = `h-9 w-full rounded-lg border border-navy/12 bg-white px-2 text-[12px] font-bold text-navy ${focusRing}`

  return (
    <div className="space-y-3 rounded-2xl border border-navy/6 bg-white p-3 sm:p-4" role="group" aria-label="فلاتر اللوحة" data-testid="dashboard-filters">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="فترة سريعة">
          <CalendarRange size={14} className="text-navy/40" aria-hidden />
          {PRESETS.map((p) => (
            <button key={p.key} type="button" aria-pressed={preset === p.key} onClick={() => onChange(presetRange(p.key, today, zone.timezone))} className={chip(preset === p.key)}>
              {p.label}
            </button>
          ))}
        </div>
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
          {zoneSentence(zone)}
          {zone.isFallback ? ' (لم يُعرف توقيتك، فاعتُمد توقيت هولندا).' : '.'}
        </span>
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="نوع البرنامج">
          {TYPES.map((t) => (
            <button key={t.label} type="button" aria-pressed={filters.programType === t.key} onClick={() => onChange({ programType: t.key })} className={chip(filters.programType === t.key)}>
              {t.label}
            </button>
          ))}
        </div>
        <label className="flex w-full min-w-0 flex-col gap-1 text-[10px] font-black text-navy/55 sm:w-auto sm:min-w-[12rem]">
          المدرب
          <select
            value={filters.instructorId ?? ''}
            onChange={(e) => onChange({ instructorId: e.target.value ? Number(e.target.value) : null })}
            className={field}
            data-testid="filter-instructor"
          >
            <option value="">كل المدربين</option>
            {options.map((i) => (
              <option key={i.id} value={i.id}>{i.name}</option>
            ))}
          </select>
        </label>
        {hasFilters ? (
          <button
            type="button"
            onClick={() => onChange({ from: null, to: null, programType: null, instructorId: null })}
            className={`inline-flex h-9 items-center gap-1 rounded-lg px-3 text-[11px] font-black text-customBlue hover:underline ${focusRing}`}
          >
            <X size={12} aria-hidden /> مسح الفلاتر
          </button>
        ) : null}
      </div>
    </div>
  )
}
