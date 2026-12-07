import { ChevronDown, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export type WorkshopTiming = 'all' | 'upcoming' | 'past'

export type FilterOption = { value: string; label: string }

type Props = {
  timing: WorkshopTiming
  onTimingChange: (v: WorkshopTiming) => void
  /** How many workshops each timing tab holds, under the other active filters (search, instructor, mode, price). */
  timingCounts: Record<WorkshopTiming, number>

  instructor: string
  onInstructorChange: (v: string) => void
  /** Shown only when the catalog has more than one instructor. */
  instructorOptions: FilterOption[]

  mode: string
  onModeChange: (v: string) => void
  /** Shown only when the workshops really differ in mode (e.g. an on-site one exists next to the online ones). */
  modeOptions: FilterOption[]

  price: string
  onPriceChange: (v: string) => void
  /** Shown only when both free and paid workshops exist. */
  priceOptions: FilterOption[]

  loading: boolean
  resultCount: number
  totalCount: number
  hasFilters: boolean
  onReset: () => void
}

const TIMINGS: WorkshopTiming[] = ['all', 'upcoming', 'past']

/**
 * The /workshops toolbar: ONE primary choice (when: all / upcoming / past, the only thing that separates the published workshops) and,
 * only when the data offers a real choice, quiet text dropdowns (instructor, mode, price). Same visual language as the /courses bar.
 */
export default function WorkshopsFilterBar(props: Props) {
  const { t } = useTranslation()
  const { timing, timingCounts, loading } = props

  return (
    <div className="sticky top-[4.5rem] z-30 border-b border-line bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3 sm:px-6">
        <div role="group" aria-label={t('workshopsPage.timingAria')} className="flex shrink-0 rounded-xl bg-slate-100 p-1">
          {TIMINGS.map((key) => {
            const active = timing === key
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                data-testid={`workshops-timing-${key}`}
                onClick={() => props.onTimingChange(key)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-black transition focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40 ${
                  active ? 'bg-white text-deepBlue shadow-sm' : 'text-slate-500 hover:text-deepBlue'
                }`}
              >
                {t(`workshopsPage.timing.${key}`)}
                {!loading ? (
                  <span className={`rounded-md px-1.5 text-[10px] tabular-nums ${active ? 'bg-sky-50 text-customBlue' : 'bg-slate-200/70 text-slate-500'}`}>
                    {timingCounts[key]}
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>

        {!loading && props.instructorOptions.length > 1 ? (
          <TextSelect label={t('workshopsPage.filterInstructor')} value={props.instructor} onChange={props.onInstructorChange} options={props.instructorOptions} testId="workshops-instructor" />
        ) : null}
        {!loading && props.modeOptions.length > 1 ? (
          <TextSelect label={t('workshopsPage.filterMode')} value={props.mode} onChange={props.onModeChange} options={props.modeOptions} testId="workshops-mode" />
        ) : null}
        {!loading && props.priceOptions.length > 1 ? (
          <TextSelect label={t('workshopsPage.filterPrice')} value={props.price} onChange={props.onPriceChange} options={props.priceOptions} testId="workshops-price" />
        ) : null}

        <div className="ms-auto flex items-center gap-3">
          {props.hasFilters ? (
            <button
              type="button"
              onClick={props.onReset}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 underline-offset-4 transition hover:text-red-600 hover:underline"
            >
              <X className="h-3 w-3" aria-hidden />
              {t('workshopsPage.clearFilters')}
            </button>
          ) : null}
          <span className="text-[12px] font-bold text-slate-500" aria-live="polite">
            {loading ? t('workshopsPage.loading') : t('workshopsPage.countOf', { count: props.resultCount, total: props.totalCount })}
          </span>
        </div>
      </div>
    </div>
  )
}

/** A quiet text dropdown: the first option ('all') shows the group name; a chosen value turns blue. */
function TextSelect({ label, value, options, onChange, testId }: { label: string; value: string; options: FilterOption[]; onChange: (v: string) => void; testId: string }) {
  const active = value !== 'all'
  return (
    <div className="relative shrink-0">
      <select
        aria-label={label}
        data-testid={testId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`h-8 max-w-[14rem] cursor-pointer appearance-none truncate border-0 border-b bg-transparent pe-6 ps-0.5 text-xs font-bold outline-none transition-colors duration-200 ${
          active ? 'border-customBlue text-customBlue' : 'border-line text-slate-600 hover:border-brand-200 hover:text-deepBlue focus:border-brand-400'
        }`}
      >
        <option value="all">{label}</option>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden className={`pointer-events-none absolute end-1 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${active ? 'text-customBlue' : 'text-slate-400'}`} />
    </div>
  )
}
