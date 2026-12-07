import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { AlertCircle, ChevronLeft, ChevronRight, SearchX } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { useLanguage } from '@/i18n/useLanguage'
import PublicCatalogHero from '@/components/public/PublicCatalogHero'
import PublicSeo from '@/components/public/PublicSeo'
import Skeleton from '@/components/ui/Skeleton'
import WorkshopListCard from './WorkshopListCard'
import WorkshopsFilterBar, { type FilterOption, type WorkshopTiming } from './WorkshopsFilterBar'
import { fetchPublicWorkshopsPage, type PublicWorkshop } from '@/api/workshopsApi.public'

const PER_PAGE = 200 // load all, filter client-side

const MODES = ['online', 'offline', 'hybrid'] as const
type WorkshopMode = (typeof MODES)[number]

function workshopMode(w: PublicWorkshop): WorkshopMode {
  const lt = String(w.location_type ?? '').toLowerCase()
  if (lt === 'hybrid') return 'hybrid'
  if (lt === 'online' || (w.is_online && lt !== 'offline')) return 'online'
  return 'offline'
}

/** Past = the same rule as the card's «منتهية» badge (WorkshopListCard): the server says it ended, or its end date has passed. */
function isPastWorkshop(w: PublicWorkshop, nowMs: number = Date.now()): boolean {
  return Boolean(
    w.is_ended === true ||
      String(w.computed_status ?? '').toLowerCase() === 'ended' ||
      (w.end_date && new Date(w.end_date).getTime() < nowMs),
  )
}

/** A sortable start key: 'YYYY-MM-DD HH:MM' with the hour padded ('9:00' → '09:00'); empty without a start date. */
function startKey(w: PublicWorkshop): string {
  if (!w.start_date) return ''
  const m = /^(\d{1,2}):(\d{2})/.exec(String(w.start_time ?? '').trim())
  return m ? `${w.start_date} ${m[1].padStart(2, '0')}:${m[2]}` : w.start_date
}

/** Upcoming before past; upcoming by nearest start, past by most recent start; no date last within its group. */
function compareWorkshops(a: PublicWorkshop, b: PublicWorkshop): number {
  const pa = isPastWorkshop(a)
  const pb = isPastWorkshop(b)
  if (pa !== pb) return pa ? 1 : -1
  const ka = startKey(a)
  const kb = startKey(b)
  if (!ka || !kb) return ka ? -1 : kb ? 1 : 0
  return pa ? kb.localeCompare(ka) : ka.localeCompare(kb)
}

export default function WorkshopsPage() {
  const { t } = useTranslation()
  const { dir } = useLanguage()
  const [allWorkshops, setAllWorkshops] = useState<PublicWorkshop[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)

  // Pagination (client-side)
  const [page, setPage] = useState(1)
  const CLIENT_PER_PAGE = 12

  // Filters: ONE primary choice (when) + only the dropdowns the data really offers (see WorkshopsFilterBar)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [timing, setTiming] = useState<WorkshopTiming>('all')
  const [instructorFilter, setInstructorFilter] = useState<string>('all')
  const [modeFilter, setModeFilter] = useState<string>('all')
  const [priceFilter, setPriceFilter] = useState<string>('all')

  // Debounce search
  useEffect(() => {
    const t = window.setTimeout(() => setSearch(searchInput.trim()), 280)
    return () => window.clearTimeout(t)
  }, [searchInput])

  // Loads once on mount; `loading`/`loadError` already start in the right state, so no
  // synchronous reset is needed here.
  useEffect(() => {
    let alive = true
    void (async () => {
      const res = await fetchPublicWorkshopsPage({ page: 1, per_page: PER_PAGE })
      if (!alive) return
      if (!res.ok) {
        setLoadError(true)
        setAllWorkshops([])
      } else {
        setAllWorkshops(res.workshops)
      }
      setLoading(false)
    })()
    return () => { alive = false }
  }, [])

  // Options come from the loaded workshops: an instructor with their count, a mode / price only when the workshops really differ.
  const instructorOptions = useMemo<FilterOption[]>(() => {
    const counts = new Map<string, number>()
    for (const w of allWorkshops) {
      if (w.instructor_name) counts.set(w.instructor_name, (counts.get(w.instructor_name) ?? 0) + 1)
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ar'))
      .map(([name, count]) => ({ value: name, label: `${name} (${count})` }))
  }, [allWorkshops])

  const modeOptions = useMemo<FilterOption[]>(() => {
    const present = new Set(allWorkshops.map(workshopMode))
    return MODES.filter((m) => present.has(m)).map((m) => ({ value: m, label: t(`workshopsPage.${m}`) }))
  }, [allWorkshops, t])

  const priceOptions = useMemo<FilterOption[]>(() => {
    const hasFree = allWorkshops.some((w) => w.is_free)
    const hasPaid = allWorkshops.some((w) => !w.is_free)
    return hasFree && hasPaid ? [{ value: 'free', label: t('workshopsPage.free') }, { value: 'paid', label: t('workshopsPage.paid') }] : []
  }, [allWorkshops, t])

  // Everything except the timing: the timing tabs count within it.
  const matching = useMemo(() => {
    let rows = allWorkshops
    if (search) {
      const q = search.toLowerCase()
      rows = rows.filter(
        (w) =>
          w.title?.toLowerCase().includes(q) ||
          w.description?.toLowerCase().includes(q) ||
          w.short_description?.toLowerCase().includes(q) ||
          w.instructor_name?.toLowerCase().includes(q),
      )
    }
    if (instructorFilter !== 'all') rows = rows.filter((w) => w.instructor_name === instructorFilter)
    if (modeFilter !== 'all') rows = rows.filter((w) => workshopMode(w) === modeFilter)
    if (priceFilter !== 'all') rows = rows.filter((w) => (priceFilter === 'free' ? w.is_free : !w.is_free))
    return rows
  }, [allWorkshops, search, instructorFilter, modeFilter, priceFilter])

  const timingCounts = useMemo<Record<WorkshopTiming, number>>(() => {
    const past = matching.filter((w) => isPastWorkshop(w)).length
    return { all: matching.length, upcoming: matching.length - past, past }
  }, [matching])

  // Upcoming first (nearest date first), then the past ones (most recent first).
  const filtered = useMemo(() => {
    const rows = timing === 'all' ? matching : matching.filter((w) => isPastWorkshop(w) === (timing === 'past'))
    return [...rows].sort(compareWorkshops)
  }, [matching, timing])

  // Reset page on filter change — done during render (react.dev "adjusting state when a
  // prop changes") so no stale page is painted before the reset lands.
  const filterKey = [search, timing, instructorFilter, modeFilter, priceFilter].join('|')
  const [seenFilterKey, setSeenFilterKey] = useState(filterKey)
  if (seenFilterKey !== filterKey) {
    setSeenFilterKey(filterKey)
    setPage(1)
  }

  const totalFiltered = filtered.length
  const lastPage = Math.max(1, Math.ceil(totalFiltered / CLIENT_PER_PAGE))
  const safePage = Math.min(Math.max(1, page), lastPage)
  const pageRows = filtered.slice((safePage - 1) * CLIENT_PER_PAGE, safePage * CLIENT_PER_PAGE)

  const hasFilters = Boolean(search) || timing !== 'all' || instructorFilter !== 'all' || modeFilter !== 'all' || priceFilter !== 'all'
  const resetFilters = () => {
    setSearchInput('')
    setSearch('')
    setTiming('all')
    setInstructorFilter('all')
    setModeFilter('all')
    setPriceFilter('all')
  }
  // Nothing upcoming under the current filters, but past workshops exist: offer them instead of a dead end.
  const otherFilters = Boolean(search) || instructorFilter !== 'all' || modeFilter !== 'all' || priceFilter !== 'all'
  const onlyPastLeft = timing === 'upcoming' && !otherFilters && totalFiltered === 0 && timingCounts.past > 0

  const emptyMessage = useMemo(() => {
    if (loadError) return null
    if (onlyPastLeft) return t('workshopsPage.emptyUpcomingDesc')
    if (hasFilters) return t('workshopsPage.emptyFilteredDesc')
    return t('workshopsPage.emptyDefaultDesc')
  }, [loadError, onlyPastLeft, hasFilters, t])

  return (
    <div className="min-h-screen bg-slate-50 text-start" dir={dir}>
      <PublicSeo
        title={t('workshopsPage.seoTitle')}
        description={t('workshopsPage.seoDesc')}
        path="/workshops"
      />

      <PublicCatalogHero
        eyebrow={t('workshopsPage.eyebrow')}
        title={t('workshopsPage.seoTitle')}
        subtitle={t('workshopsPage.subtitle')}
        breadcrumbs={[
          { label: t('workshopsPage.breadcrumbHome'), href: '/' },
          { label: t('workshopsPage.breadcrumbWorkshops') },
        ]}
        searchPlaceholder={t('workshopsPage.searchPlaceholder')}
        searchValue={searchInput}
        onSearchChange={setSearchInput}
      />

      <WorkshopsFilterBar
        timing={timing}
        onTimingChange={setTiming}
        timingCounts={timingCounts}
        instructor={instructorFilter}
        onInstructorChange={setInstructorFilter}
        instructorOptions={instructorOptions}
        mode={modeFilter}
        onModeChange={setModeFilter}
        modeOptions={modeOptions}
        price={priceFilter}
        onPriceChange={setPriceFilter}
        priceOptions={priceOptions}
        loading={loading}
        resultCount={totalFiltered}
        totalCount={allWorkshops.length}
        hasFilters={hasFilters}
        onReset={resetFilters}
      />

      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        {loadError ? (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-950">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <p>{t('workshopsPage.loadError')}</p>
          </div>
        ) : loading ? (
          <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label={t('workshopsPage.loadingAria')}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="overflow-hidden rounded-3xl border border-line bg-white">
                <Skeleton className="aspect-video w-full rounded-none" />
                <div className="p-5">
                  <Skeleton variant="text" className="h-5 w-4/5" />
                  <Skeleton variant="text" className="mt-2.5 h-3 w-1/2" />
                  <div className="mt-4 flex gap-2">
                    <Skeleton className="h-6 w-32 rounded-lg" />
                    <Skeleton className="h-6 w-16 rounded-lg" />
                  </div>
                  <Skeleton className="mt-4 h-1 w-full rounded-full" />
                  <div className="mt-4 flex items-center justify-between border-t border-slate-50 pt-4">
                    <Skeleton className="h-8 w-14 rounded-lg" />
                    <div className="flex gap-2">
                      <Skeleton className="h-9 w-20 rounded-xl" />
                      <Skeleton className="h-9 w-28 rounded-xl" />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : pageRows.length === 0 ? (
          <div className="mx-auto flex w-full max-w-xl flex-col items-center rounded-3xl border border-line bg-white px-6 py-16 text-center">
            <span className="mb-5 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-50 text-customBlue">
              <SearchX className="h-7 w-7" aria-hidden />
            </span>
            <h2 className="text-lg font-black text-deepBlue">
              {onlyPastLeft ? t('workshopsPage.emptyUpcomingTitle') : hasFilters ? t('workshopsPage.emptyFilteredTitle') : t('workshopsPage.emptyDefaultTitle')}
            </h2>
            <p className="mt-2 text-sm font-bold leading-7 text-slate-500">{emptyMessage}</p>
            <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row">
              <Link
                to="/courses"
                className="inline-flex items-center gap-2 rounded-xl bg-customBlue px-6 py-3 text-sm font-black text-white transition-colors duration-200 hover:bg-brand-600"
              >
                {t('workshopsPage.browseCourses')}
                <ArrowLeftIcon size={16} />
              </Link>
              {onlyPastLeft ? (
                <button
                  type="button"
                  onClick={() => setTiming('past')}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-6 py-3 text-sm font-bold text-slate-600 transition-colors duration-200 hover:border-customBlue hover:text-customBlue"
                >
                  {t('workshopsPage.showPast')}
                </button>
              ) : hasFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-6 py-3 text-sm font-bold text-slate-600 transition-colors duration-200 hover:border-customBlue hover:text-customBlue"
                >
                  {t('workshopsPage.clearFilters')}
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <>
            <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {pageRows.map((w, i) => (
                <WorkshopListCard key={w.id} workshop={w} index={i} />
              ))}
            </div>

            {lastPage > 1 && (
              <div className="mt-10 flex items-center justify-center gap-4">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-black text-deepBlue disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                  {t('workshopsPage.prev')}
                </button>
                <span className="text-sm font-bold text-slate-600">
                  {t('workshopsPage.pageOf', { page: safePage, total: lastPage })}
                </span>
                <button
                  type="button"
                  disabled={safePage >= lastPage}
                  onClick={() => setPage((p) => Math.min(lastPage, p + 1))}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-black text-deepBlue disabled:opacity-40"
                >
                  {t('workshopsPage.next')}
                  <ChevronLeft className="h-4 w-4" />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
