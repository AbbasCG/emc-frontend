import { useId } from 'react'
import { RotateCcw } from 'lucide-react'
import { PLATFORMS, PLATFORM_LABELS, STAGES, STAGE_LABELS, type Campaign, type Member, type Platform, type Stage } from '@/api/marketingContentApi'
import { cn } from '@/lib/utils'
import { ProgressLabel } from '../ContentBits'
import { countLabel, formatAt, MECCA_TIMEZONE, NOUNS, publishedOfLabel } from '../contentDisplay'
import OverviewFilterChips from './OverviewFilterChips'
import { activeFilterCount, PLANNER_VIEWS, type PlannerState, type PlannerView } from './plannerQuery'

const selectClass =
  'min-h-[40px] w-full rounded-xl border border-ink-200 bg-white px-3 text-[13px] font-bold text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200'

const triValue = (v: boolean | null) => (v === null ? '' : v ? '1' : '0')
const triParse = (raw: string): boolean | null => (raw === '1' ? true : raw === '0' ? false : null)

/** The view switch: three real buttons in a group (aria-pressed). */
export function ViewSwitch({ view, onChange }: { view: PlannerView; onChange: (v: PlannerView) => void }) {
  return (
    <div role="group" aria-label="طريقة العرض" className="inline-flex gap-1 rounded-2xl bg-ink-50 p-1 ring-1 ring-ink-100">
      {PLANNER_VIEWS.map((v) => (
        <button
          key={v.id}
          type="button"
          aria-pressed={view === v.id}
          onClick={() => onChange(v.id)}
          className={cn(
            'min-h-[36px] rounded-xl px-3.5 text-[13px] font-black transition emc-focus-ring',
            view === v.id ? 'bg-white text-navy shadow-emc-xs ring-1 ring-ink-200' : 'text-ink-500 hover:text-navy',
          )}
        >
          {v.label}
        </button>
      ))}
    </div>
  )
}

/**
 * The campaigns of the module as a strip: a click filters the planner by that campaign (a second click clears it). A campaign
 * tied to a program shows its date in Mecca; «إنشاء خطة الورشة» appears only where the server's `can.workshopPlan` is true.
 */
export function CampaignStrip({
  campaigns,
  selected,
  onSelect,
  onWorkshopPlan,
  onResults,
  loading,
}: {
  campaigns: Campaign[]
  selected: number | null
  onSelect: (id: number | null) => void
  onWorkshopPlan: (id: number) => void
  /** «نتائج الحملة»: shown for a campaign whose `can.viewResults` is true. */
  onResults?: (id: number) => void
  loading: boolean
}) {
  if (!loading && campaigns.length === 0) return null

  return (
    <section aria-label="الحملات" className="-mx-1 overflow-x-auto px-1 pb-1">
      <ul className="flex w-max gap-2">
        {campaigns.map((c) => {
          const on = c.id === selected
          const when = c.program?.starts_at ? formatAt(c.program.starts_at, MECCA_TIMEZONE) : ''

          return (
            <li key={c.id} className={cn('flex w-60 flex-col gap-2 rounded-2xl p-3 ring-1 transition', on ? 'bg-brand-50 ring-2 ring-brand-600' : 'bg-white ring-ink-100 hover:ring-brand-200')}>
              <button type="button" aria-pressed={on} onClick={() => onSelect(on ? null : c.id)} className="flex flex-1 flex-col gap-1.5 rounded-xl text-right emc-focus-ring">
                <span className="line-clamp-1 text-[13px] font-black text-navy">{c.title}</span>
                {when && <span className="text-[11px] font-bold text-ink-500">{when} مكة</span>}
                <span className="flex items-center justify-between gap-2 text-[11px] font-bold text-ink-400">
                  <span>{countLabel(c.pieces_count ?? 0, NOUNS.piece)}{c.on_hold ? ' · معلّقة' : ''}</span>
                  {c.item?.title && !c.program ? <span className="truncate">{c.item.title}</span> : null}
                </span>
                {c.progress && <ProgressLabel {...c.progress} label={publishedOfLabel(c.progress.published, c.progress.active)} />}
              </button>
              {onResults && c.can.viewResults && (
                <button
                  type="button"
                  onClick={() => onResults(c.id)}
                  aria-label={`نتائج الحملة: ${c.title}`}
                  className="min-h-[34px] rounded-xl bg-white px-3 text-[12px] font-black text-brand-700 ring-1 ring-ink-200 hover:bg-brand-50 emc-focus-ring"
                >
                  نتائج الحملة
                </button>
              )}
              {c.can.workshopPlan && (
                <button
                  type="button"
                  onClick={() => onWorkshopPlan(c.id)}
                  aria-label={`إنشاء خطة الورشة: ${c.title}`}
                  className={cn(
                    'min-h-[34px] rounded-xl px-3 text-[12px] font-black emc-focus-ring',
                    (c.pieces_count ?? 0) === 0 ? 'bg-navy text-white hover:bg-night' : 'bg-white text-navy ring-1 ring-ink-200 hover:bg-ink-50',
                  )}
                >
                  إنشاء خطة الورشة
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export default function PlannerFilters({
  state,
  campaigns,
  members,
  onChange,
  onReset,
}: {
  state: PlannerState
  campaigns: Campaign[]
  members: Member[]
  onChange: (patch: Partial<PlannerState>) => void
  onReset: () => void
}) {
  const uid = useId()
  const count = activeFilterCount(state)

  return (
    <form role="search" aria-label="تصفية القطع" onSubmit={(e) => e.preventDefault()} className="rounded-2xl bg-white p-3 ring-1 ring-ink-100">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
        <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-c`}>
          الحملة
          <select id={`${uid}-c`} className={selectClass} value={state.campaign ?? ''} onChange={(e) => onChange({ campaign: e.target.value ? Number(e.target.value) : null })}>
            <option value="">كل الحملات</option>
            {campaigns.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            {state.campaign && !campaigns.some((c) => c.id === state.campaign) && <option value={state.campaign}>الحملة المختارة</option>}
          </select>
        </label>
        <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-p`}>
          المنصة
          <select id={`${uid}-p`} className={selectClass} value={state.platform ?? ''} onChange={(e) => onChange({ platform: (e.target.value || null) as Platform | null })}>
            <option value="">كل المنصات</option>
            {PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_LABELS[p]}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-s`}>
          المرحلة
          <select id={`${uid}-s`} className={selectClass} value={state.stage ?? ''} onChange={(e) => onChange({ stage: (e.target.value || null) as Stage | null })}>
            <option value="">كل المراحل</option>
            {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-o`}>
          مسؤول المحتوى
          <select id={`${uid}-o`} className={selectClass} value={state.owner ?? ''} onChange={(e) => onChange({ owner: e.target.value ? Number(e.target.value) : null })}>
            <option value="">الكل</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            {state.owner && !members.some((m) => m.id === state.owner) && <option value={state.owner}>المسؤول المختار</option>}
          </select>
        </label>
        <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-h`}>
          التعليق
          <select id={`${uid}-h`} className={selectClass} value={triValue(state.onHold)} onChange={(e) => onChange({ onHold: triParse(e.target.value) })}>
            <option value="">الكل</option>
            <option value="1">المعلّقة فقط</option>
            <option value="0">غير المعلّقة</option>
          </select>
        </label>
        <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-l`}>
          التأخر
          <select id={`${uid}-l`} className={selectClass} value={triValue(state.late)} onChange={(e) => onChange({ late: triParse(e.target.value) })}>
            <option value="">الكل</option>
            <option value="1">المتأخرة فقط</option>
            <option value="0">غير المتأخرة</option>
          </select>
        </label>
      </div>
      <OverviewFilterChips state={state} members={members} onChange={onChange} />
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex items-center gap-2 text-[13px] font-bold text-ink-500">
          <input type="checkbox" checked={state.showCancelled} onChange={(e) => onChange({ showCancelled: e.target.checked })} className="h-4 w-4 rounded border-ink-300 accent-navy" />
          إظهار القطع الملغاة
        </label>
        {count > 0 && (
          <button type="button" onClick={onReset} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-[13px] font-black text-navy hover:bg-ink-50 emc-focus-ring">
            <RotateCcw size={14} aria-hidden="true" />
            إعادة ضبط التصفية ({count})
          </button>
        )}
      </div>
    </form>
  )
}
