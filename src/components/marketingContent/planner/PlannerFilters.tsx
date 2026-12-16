import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { BarChart3, CalendarDays, ChevronDown, Columns3, List, ListPlus, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { fetchCampaigns, PLATFORMS, PLATFORM_LABELS, STAGES, STAGE_LABELS, type Campaign, type Member, type Platform, type Stage } from '@/api/marketingContentApi'
import { cn } from '@/lib/utils'
import { PlatformName, ProgressLabel } from '../ContentBits'
import { countLabel, formatAt, formatProgramDay, MECCA_TIMEZONE, NOUNS, publishedOfLabel } from '../contentDisplay'
import FilterSelect, { type FilterOption } from './FilterSelect'
import OverviewFilterChips from './OverviewFilterChips'
import { activeFilterCount, PLANNER_VIEWS, type PlannerState, type PlannerView } from './plannerQuery'

const selectClass =
  'min-h-[40px] w-full rounded-xl border border-ink-200 bg-white px-3 text-[13px] font-bold text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200'

const triValue = (v: boolean | null) => (v === null ? '' : v ? '1' : '0')
const triParse = (raw: string): boolean | null => (raw === '1' ? true : raw === '0' ? false : null)

const viewIcon = { size: 16, strokeWidth: 1.8, 'aria-hidden': true, className: 'shrink-0' } as const
const VIEW_ICONS: Record<PlannerView, ReactNode> = { kanban: <Columns3 {...viewIcon} />, list: <List {...viewIcon} />, calendar: <CalendarDays {...viewIcon} /> }

/** The view switch: three real buttons in a group (aria-pressed), each an icon beside its label. */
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
            'inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 text-[13px] font-black transition emc-focus-ring',
            view === v.id ? 'bg-white text-navy shadow-emc-xs ring-1 ring-ink-200' : 'text-ink-500 hover:text-navy',
          )}
        >
          {VIEW_ICONS[v.id]}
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
    <section aria-label="الحملات" className="relative -mx-1 overflow-x-auto px-1 pb-1">
      <ul className="flex w-max gap-2">
        {campaigns.map((c) => {
          const on = c.id === selected
          const when = c.program?.starts_at ? formatAt(c.program.starts_at, MECCA_TIMEZONE) : ''

          return (
            <li key={c.id} className={cn('flex w-60 flex-col gap-1.5 rounded-2xl px-3 py-2 ring-1 transition', on ? 'bg-brand-50 ring-2 ring-brand-600' : 'bg-white ring-ink-100 hover:ring-brand-200')}>
              <button type="button" aria-pressed={on} onClick={() => onSelect(on ? null : c.id)} className="flex flex-1 flex-col gap-0.5 rounded-xl text-right emc-focus-ring">
                <span className="line-clamp-1 text-[13px] font-black text-navy">{c.title}</span>
                {when && <span className="text-[11px] font-bold text-ink-500">{when} مكة</span>}
                <span className="flex items-center justify-between gap-2 text-[11px] font-bold text-ink-400">
                  <span>{countLabel(c.pieces_count ?? 0, NOUNS.piece)}{c.on_hold ? ' · معلّقة' : ''}</span>
                  {c.item?.title && !c.program ? <span className="truncate">{c.item.title}</span> : null}
                </span>
                {c.progress && <ProgressLabel {...c.progress} label={publishedOfLabel(c.progress.published, c.progress.active)} />}
              </button>
              {((onResults && c.can.viewResults) || c.can.workshopPlan) && (
                // The campaign's actions on one row under it (not stacked), so the cards stay short and the board starts higher.
                <div className="flex flex-wrap gap-1.5">
                  {onResults && c.can.viewResults && (
                    <button
                      type="button"
                      onClick={() => onResults(c.id)}
                      aria-label={`نتائج الحملة: ${c.title}`}
                      className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg bg-white px-2.5 text-[12px] font-black text-brand-700 ring-1 ring-ink-200 hover:bg-brand-50 emc-focus-ring"
                    >
                      <BarChart3 size={14} strokeWidth={1.8} aria-hidden="true" />
                      نتائج الحملة
                    </button>
                  )}
                  {c.can.workshopPlan && (
                    <button
                      type="button"
                      onClick={() => onWorkshopPlan(c.id)}
                      aria-label={`إنشاء خطة الورشة: ${c.title}`}
                      className={cn(
                        'inline-flex min-h-[30px] items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-black emc-focus-ring',
                        (c.pieces_count ?? 0) === 0 ? 'bg-navy text-white hover:bg-night' : 'bg-white text-navy ring-1 ring-ink-200 hover:bg-ink-50',
                      )}
                    >
                      <ListPlus size={14} strokeWidth={1.8} aria-hidden="true" />
                      إنشاء خطة الورشة
                    </button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Campaign options with the program's date as a second line, so two campaigns with the same title can be told apart. */
function campaignOption(c: Campaign): FilterOption {
  const when = formatProgramDay(c.program?.starts_at ?? c.program?.start_date)
  const programTitle = c.item?.title || c.program?.title || ''
  const program = programTitle && programTitle.trim() !== c.title.trim() ? programTitle : ''

  return { value: String(c.id), label: c.title, sub: [program, when].filter(Boolean).join(' · ') || undefined }
}

/**
 * «الحملة» with a typed search: the planner's campaigns at once, and the server's title search (GET /campaigns?search=) for the
 * ones not loaded yet (debounced).
 */
export function CampaignFilter({ value, campaigns, onChange }: { value: number | null; campaigns: Campaign[]; onChange: (id: number | null) => void }) {
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<{ query: string; list: Campaign[] }>({ query: '', list: [] })
  const q = query.trim()

  useEffect(() => {
    if (q.length < 2) return
    const ctrl = new AbortController()
    const t = window.setTimeout(() => {
      fetchCampaigns({ search: q, per_page: 50 }, ctrl.signal).then(
        (res) => setFound({ query: q, list: res.data }),
        () => !ctrl.signal.aborted && setFound({ query: q, list: [] }),
      )
    }, 300)

    return () => {
      window.clearTimeout(t)
      ctrl.abort()
    }
  }, [q])

  const options = useMemo(() => {
    const seen = new Set<number>()
    const list = [...campaigns, ...(found.query === q ? found.list : [])].filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)))

    return list.map(campaignOption)
  }, [campaigns, found, q])
  // A campaign chosen from a search answer stays named after the search is cleared.
  const [chosen, setChosen] = useState<FilterOption | null>(null)
  const withChosen = chosen && value !== null && String(value) === chosen.value && !options.some((o) => o.value === chosen.value) ? [chosen, ...options] : options

  return (
    <FilterSelect
      label="الحملة"
      allLabel="كل الحملات"
      value={value ? String(value) : null}
      options={withChosen}
      searchable
      searchPlaceholder="اكتب اسم الحملة…"
      onSearch={setQuery}
      loading={q.length >= 2 && found.query !== q}
      onChange={(v) => {
        setChosen(withChosen.find((o) => o.value === v) ?? null)
        onChange(v ? Number(v) : null)
      }}
    />
  )
}

/** «معلّقة» / «متأخرة» / «إظهار الملغاة»: the secondary filters, behind «مزيد من الفلاتر». */
function secondaryCount(state: PlannerState): number {
  return [state.onHold, state.late].filter((v) => v !== null).length + (state.showCancelled ? 1 : 0)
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
  const secondary = secondaryCount(state)
  // Open by itself when a secondary filter is on (a shared link with «المتأخرة فقط» shows why the list is short).
  const [moreOpen, setMoreOpen] = useState(secondary > 0)
  const platformOptions = useMemo<FilterOption[]>(() => PLATFORMS.map((p) => ({ value: p, label: PLATFORM_LABELS[p], render: <PlatformName platform={p} /> })), [])
  const memberOptions = useMemo<FilterOption[]>(() => {
    const list = members.map((m) => ({ value: String(m.id), label: m.name }))
    if (state.owner && !members.some((m) => m.id === state.owner)) list.push({ value: String(state.owner), label: 'المسؤول المختار' })

    return list
  }, [members, state.owner])

  return (
    <form role="search" aria-label="تصفية القطع" onSubmit={(e) => e.preventDefault()} className="rounded-2xl bg-white p-3 ring-1 ring-ink-100">
      <div className="grid grid-cols-2 items-end gap-2.5 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
        <CampaignFilter value={state.campaign} campaigns={campaigns} onChange={(campaign) => onChange({ campaign })} />
        <FilterSelect label="المنصة" allLabel="كل المنصات" value={state.platform} options={platformOptions} onChange={(v) => onChange({ platform: (v || null) as Platform | null })} />
        <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-s`}>
          المرحلة
          <select id={`${uid}-s`} className={selectClass} value={state.stage ?? ''} onChange={(e) => onChange({ stage: (e.target.value || null) as Stage | null })}>
            <option value="">كل المراحل</option>
            {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}
          </select>
        </label>
        <FilterSelect
          label="مسؤول المحتوى"
          allLabel="الكل"
          value={state.owner ? String(state.owner) : null}
          options={memberOptions}
          searchable
          searchPlaceholder="اكتب اسم المسؤول…"
          onChange={(v) => onChange({ owner: v ? Number(v) : null })}
        />
        <button
          type="button"
          aria-expanded={moreOpen}
          aria-controls={`${uid}-more`}
          onClick={() => setMoreOpen((o) => !o)}
          className="col-span-2 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-3 text-[13px] font-black text-navy ring-1 ring-ink-200 hover:bg-ink-50 emc-focus-ring lg:col-span-1"
        >
          <SlidersHorizontal size={15} aria-hidden="true" />
          مزيد من الفلاتر{secondary > 0 ? ` (${secondary})` : ''}
          <ChevronDown size={15} aria-hidden="true" className={cn('transition', moreOpen && 'rotate-180')} />
        </button>
      </div>
      <div id={`${uid}-more`} hidden={!moreOpen} className="mt-2.5 rounded-xl bg-ink-50 p-2.5 ring-1 ring-ink-100">
        <div className="grid grid-cols-2 items-end gap-2.5 sm:grid-cols-3">
          <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-h`}>
            معلّقة
            <select id={`${uid}-h`} className={selectClass} value={triValue(state.onHold)} onChange={(e) => onChange({ onHold: triParse(e.target.value) })}>
              <option value="">الكل</option>
              <option value="1">المعلّقة فقط</option>
              <option value="0">غير المعلّقة</option>
            </select>
          </label>
          <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-l`}>
            متأخرة
            <select id={`${uid}-l`} className={selectClass} value={triValue(state.late)} onChange={(e) => onChange({ late: triParse(e.target.value) })}>
              <option value="">الكل</option>
              <option value="1">المتأخرة فقط</option>
              <option value="0">غير المتأخرة</option>
            </select>
          </label>
          <label className="col-span-2 inline-flex min-h-[40px] items-center gap-2 text-[13px] font-bold text-ink-500 sm:col-span-1">
            <input type="checkbox" checked={state.showCancelled} onChange={(e) => onChange({ showCancelled: e.target.checked })} className="h-4 w-4 rounded border-ink-300 accent-navy" />
            إظهار الملغاة
          </label>
        </div>
      </div>
      <OverviewFilterChips state={state} members={members} onChange={onChange} />
      {count > 0 && (
        <div className="mt-2.5 flex justify-end">
          <button type="button" onClick={onReset} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-[13px] font-black text-navy hover:bg-ink-50 emc-focus-ring">
            <RotateCcw size={14} aria-hidden="true" />
            إعادة ضبط التصفية ({count})
          </button>
        </div>
      )}
    </form>
  )
}
