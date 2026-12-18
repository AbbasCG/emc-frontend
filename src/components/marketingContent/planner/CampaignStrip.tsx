import { useId, useState } from 'react'
import { BarChart3, Check, ChevronDown, ListPlus } from 'lucide-react'
import type { Campaign } from '@/api/marketingContentApi'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { cn } from '@/lib/utils'
import { countLabel, formatProgramDay, NOUNS } from '../contentDisplay'
import { distinctProgramTitle, publishedLine, shownCampaigns } from './campaignStripModel'

/**
 * Grid columns by count: one campaign takes half the width (not a lost sliver, not a stretched banner), two are two equal halves,
 * three and more fill the width in balanced columns (2 from 640px, 3 from 1280px). Always one column under 640px.
 */
function gridClass(count: number): string {
  if (count <= 2) return 'grid-cols-1 sm:grid-cols-2'

  return 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3'
}

function Progress({ published, active }: { published: number; active: number }) {
  const pct = active > 0 ? Math.min(100, Math.round((published / active) * 100)) : 0

  return (
    // Spans only: this sits inside the card's button, where block elements are not valid HTML.
    <span className="grid gap-1.5">
      <span className="block text-[13px] font-bold text-ink-600">{publishedLine(published, active)}</span>
      <span className="block h-1.5 overflow-hidden rounded-full bg-ink-100" aria-hidden="true">
        <span className="block h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
      </span>
    </span>
  )
}

function CampaignCard({
  c,
  on,
  onSelect,
  onWorkshopPlan,
  onResults,
}: {
  c: Campaign
  on: boolean
  onSelect: (id: number | null) => void
  onWorkshopPlan: (id: number) => void
  onResults?: (id: number) => void
}) {
  const program = distinctProgramTitle(c)
  const day = formatProgramDay(c.program?.starts_at ?? c.program?.start_date)
  const results = Boolean(onResults && c.can.viewResults)

  return (
    <li
      data-testid={`campaign-card-${c.id}`}
      className={cn(
        'flex min-w-0 flex-col rounded-2xl p-3 transition',
        on ? 'bg-brand-50 ring-2 ring-brand-600' : 'bg-white ring-1 ring-ink-100 hover:ring-brand-200',
      )}
    >
      <button
        type="button"
        aria-pressed={on}
        onClick={() => onSelect(on ? null : c.id)}
        className="flex min-w-0 flex-1 flex-col gap-2 rounded-xl p-1 text-right emc-focus-ring"
      >
        <span className="flex items-start gap-1.5">
          {on && <Check size={16} strokeWidth={2.4} aria-hidden="true" className="mt-1 shrink-0 text-brand-700" />}
          <span className="min-w-0 break-words text-[15px] font-black leading-snug text-navy">{c.title}</span>
        </span>
        {program && <span className="break-words text-[13px] font-bold leading-relaxed text-ink-600">{program}</span>}
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-bold text-ink-600">
          <span className="whitespace-nowrap">{countLabel(c.pieces_count ?? 0, NOUNS.piece)}</span>
          {day && <span className="whitespace-nowrap text-[12px] text-ink-500">· {day}</span>}
          {c.on_hold && <span className="whitespace-nowrap rounded-full bg-accent-50 px-2 py-0.5 text-[12px] font-black text-accent-900 ring-1 ring-accent-200">معلّقة</span>}
        </span>
        {c.progress && <Progress published={c.progress.published} active={c.progress.active} />}
      </button>
      {(results || c.can.workshopPlan) && (
        // Pushed to the card's bottom (mt-auto) so «نتائج الحملة» sits at the same height in every card of a row.
        <div className="mt-auto flex flex-wrap gap-2 pt-3">
          {results && (
            <button
              type="button"
              onClick={() => onResults?.(c.id)}
              aria-label={`نتائج الحملة: ${c.title}`}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-white px-3 text-[13px] font-black text-brand-700 ring-1 ring-ink-200 hover:bg-brand-50 emc-focus-ring"
            >
              <BarChart3 size={15} strokeWidth={1.8} aria-hidden="true" />
              نتائج الحملة
            </button>
          )}
          {c.can.workshopPlan && (
            <button
              type="button"
              onClick={() => onWorkshopPlan(c.id)}
              aria-label={`إنشاء خطة الورشة: ${c.title}`}
              className={cn(
                'inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-[13px] font-black emc-focus-ring',
                (c.pieces_count ?? 0) === 0 ? 'bg-navy text-white hover:bg-night' : 'bg-white text-navy ring-1 ring-ink-200 hover:bg-ink-50',
              )}
            >
              <ListPlus size={15} strokeWidth={1.8} aria-hidden="true" />
              إنشاء خطة الورشة
            </button>
          )}
        </div>
      )}
    </li>
  )
}

/**
 * «الحملات»: the module's active campaigns as a grid of cards above the filters. A click on a card filters the planner by that
 * campaign (a second click clears it); «نتائج الحملة» opens the results window; «إنشاء خطة الورشة» appears only where the
 * server's `can.workshopPlan` is true. Two rows show first, then «عرض المزيد (+N)»; the selected campaign is always visible.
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
  const uid = useId()
  const [expanded, setExpanded] = useState(false)
  // Two rows of the grid that applies (see gridClass): 6 from 1280px, 4 from 640px, 2 on a phone (the filters stay close);
  // without matchMedia (tests) the wide answer.
  const wide = useMediaQuery('(min-width: 1280px)')
  const twoColumns = useMediaQuery('(min-width: 640px)')
  const limit = wide && campaigns.length > 2 ? 6 : twoColumns ? 4 : 2

  if (!loading && campaigns.length === 0) return null

  const shown = expanded ? campaigns : shownCampaigns(campaigns, selected, limit)
  const hidden = campaigns.length - shown.length
  const loadingOnly = loading && campaigns.length === 0

  return (
    <section aria-labelledby={`${uid}-h`} className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id={`${uid}-h`} className="text-[15px] font-black text-navy">
          الحملات{loadingOnly ? '' : ` (${campaigns.length})`}
        </h2>
        {!loadingOnly && <p className="text-[13px] font-bold text-ink-500">اختر حملة لعرض قطعها فقط.</p>}
      </div>

      {loadingOnly ? (
        <div role="status" aria-label="جارٍ تحميل الحملات" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className={cn('h-36 animate-pulse rounded-2xl bg-ink-50 ring-1 ring-ink-100', i === 2 && 'hidden xl:block')} />
          ))}
        </div>
      ) : (
        <ul id={`${uid}-list`} className={cn('grid gap-3', gridClass(campaigns.length))}>
          {shown.map((c) => (
            <CampaignCard key={c.id} c={c} on={c.id === selected} onSelect={onSelect} onWorkshopPlan={onWorkshopPlan} onResults={onResults} />
          ))}
        </ul>
      )}

      {!loadingOnly && campaigns.length > limit && (
        <div className="flex justify-center">
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={`${uid}-list`}
            onClick={() => setExpanded((e) => !e)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-[13px] font-black text-navy ring-1 ring-ink-200 hover:bg-ink-50 emc-focus-ring"
          >
            {expanded ? 'عرض أقل' : `عرض المزيد (+${hidden})`}
            <ChevronDown size={15} aria-hidden="true" className={cn('transition', expanded && 'rotate-180')} />
          </button>
        </div>
      )}
    </section>
  )
}

export default CampaignStrip
