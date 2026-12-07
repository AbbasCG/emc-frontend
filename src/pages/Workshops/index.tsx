
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { AlertCircle, ArrowLeft, ChevronLeft, ChevronRight, SearchX, X } from 'lucide-react'
import PublicCatalogHero from '@/components/public/PublicCatalogHero'
import PublicSeo from '@/components/public/PublicSeo'
import Skeleton from '@/components/ui/Skeleton'
import WorkshopListCard from './WorkshopListCard'
import {
  fetchPublicWorkshopsPage,
  type PublicWorkshop,
  type WorkshopsQuery,
} from '@/api/workshopsApi.public'

const PER_PAGE = 200 // load all, filter client-side

export default function WorkshopsPage() {
  const { t, i18n } = useTranslation()
  const isRTL = i18n.dir() === 'rtl'

  const [allWorkshops, setAllWorkshops] = useState<PublicWorkshop[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)

  // Pagination (client-side)
  const [page, setPage] = useState(1)
  const CLIENT_PER_PAGE = 12

  // Filters
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [locationFilter, setLocationFilter] = useState<WorkshopsQuery['location_type']>('all')
  const [priceFilter, setPriceFilter] = useState<'all' | 'free' | 'paid'>('all')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [instructorFilter, setInstructorFilter] = useState<string>('all')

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

  // Instructor options from loaded data
  const instructorOptions = useMemo(() => {
    const seen = new Map<string, string>()
    for (const w of allWorkshops) {
      if (w.instructor_name) seen.set(w.instructor_name, w.instructor_name)
    }
    const opts: { value: string; label: string }[] = [
      { value: 'all', label: t('workshopsPage.filters.allInstructors') },
    ]
    for (const [v, label] of seen) opts.push({ value: v, label })
    return opts
  }, [allWorkshops, t])

  // Client-side filtering
  const filtered = useMemo(() => {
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
    if (locationFilter && locationFilter !== 'all') {
      rows = rows.filter((w) => {
        const lt = String(w.location_type ?? '').toLowerCase()
        if (locationFilter === 'online') return w.is_online || lt === 'online'
        if (locationFilter === 'offline') return lt === 'offline' || (!w.is_online && lt !== 'online' && lt !== 'hybrid')
        if (locationFilter === 'hybrid') return lt === 'hybrid'
        return true
      })
    }
    if (priceFilter !== 'all') {
      rows = rows.filter((w) =>
        priceFilter === 'free' ? w.is_free : !w.is_free,
      )
    }
    if (statusFilter !== 'all') {
      rows = rows.filter((w) => w.status === statusFilter)
    }
    if (instructorFilter !== 'all') {
      rows = rows.filter((w) => w.instructor_name === instructorFilter)
    }
    return rows
  }, [allWorkshops, search, locationFilter, priceFilter, statusFilter, instructorFilter])

  // Reset page on filter change — done during render (react.dev "adjusting state when a
  // prop changes") so no stale page is painted before the reset lands.
  const [seenFilters, setSeenFilters] = useState({
    search, locationFilter, priceFilter, statusFilter, instructorFilter,
  })
  if (
    seenFilters.search !== search ||
    seenFilters.locationFilter !== locationFilter ||
    seenFilters.priceFilter !== priceFilter ||
    seenFilters.statusFilter !== statusFilter ||
    seenFilters.instructorFilter !== instructorFilter
  ) {
    setSeenFilters({ search, locationFilter, priceFilter, statusFilter, instructorFilter })
    setPage(1)
  }

  const totalFiltered = filtered.length
  const lastPage = Math.max(1, Math.ceil(totalFiltered / CLIENT_PER_PAGE))
  const safePage = Math.min(Math.max(1, page), lastPage)
  const pageRows = filtered.slice((safePage - 1) * CLIENT_PER_PAGE, safePage * CLIENT_PER_PAGE)

  const hasFilters =
    search || locationFilter !== 'all' || priceFilter !== 'all' || statusFilter !== 'all' || instructorFilter !== 'all'

  const emptyMessage = useMemo(() => {
    if (loadError) return null
    if (hasFilters) return t('workshopsPage.empty.noMatchingMessage')
    return t('workshopsPage.empty.noPublishedMessage')
  }, [loadError, hasFilters, t])

  return (
    <div
      className={`min-h-screen bg-slate-50 ${isRTL ? 'text-right' : 'text-left'}`}
      dir={isRTL ? 'rtl' : 'ltr'}
    >
      <PublicSeo
        title={t('workshopsPage.seo.title')}
        description={t('workshopsPage.seo.description')}
        path="/workshops"
      />

      <PublicCatalogHero
        eyebrow={t('workshopsPage.hero.eyebrow')}
        title={t('workshopsPage.hero.title')}
        subtitle={t('workshopsPage.hero.subtitle')}
        breadcrumbs={[
          { label: t('workshopsPage.breadcrumbs.home'), href: '/' },
          { label: t('workshopsPage.breadcrumbs.workshops') },
        ]}
        searchPlaceholder={t('workshopsPage.search.placeholder')}
        searchValue={searchInput}
        onSearchChange={setSearchInput}
      />

      {/* Filter bar */}
      <div className="sticky top-[4.5rem] z-30 border-b border-line bg-white/90 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6">
          {/* Row 1: chips */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-slate-400">
              {t('workshopsPage.filters.mode')}
            </span>

            <Chip
              active={locationFilter === 'all'}
              onClick={() => setLocationFilter('all')}
              label={t('workshopsPage.filters.all')}
            />
            <Chip
              active={locationFilter === 'online'}
              onClick={() => setLocationFilter('online')}
              label={t('workshopsPage.filters.online')}
            />
            <Chip
              active={locationFilter === 'offline'}
              onClick={() => setLocationFilter('offline')}
              label={t('workshopsPage.filters.offline')}
            />
            <Chip
              active={locationFilter === 'hybrid'}
              onClick={() => setLocationFilter('hybrid')}
              label={t('workshopsPage.filters.hybrid')}
            />

            <span className="me-1 ms-3 text-[11px] font-bold text-slate-400">
              {t('workshopsPage.filters.price')}
            </span>

            <Chip
              active={priceFilter === 'all'}
              onClick={() => setPriceFilter('all')}
              label={t('workshopsPage.filters.all')}
            />
            <Chip
              active={priceFilter === 'free'}
              onClick={() => setPriceFilter('free')}
              label={t('workshopsPage.filters.free')}
            />
            <Chip
              active={priceFilter === 'paid'}
              onClick={() => setPriceFilter('paid')}
              label={t('workshopsPage.filters.paid')}
            />

            <span className="me-1 ms-3 text-[11px] font-bold text-slate-400">
              {t('workshopsPage.filters.status')}
            </span>

            <Chip
              active={statusFilter === 'all'}
              onClick={() => setStatusFilter('all')}
              label={t('workshopsPage.filters.all')}
            />
            <Chip
              active={statusFilter === 'published'}
              onClick={() => setStatusFilter('published')}
              label={t('workshopsPage.filters.published')}
            />
            <Chip
              active={statusFilter === 'scheduled'}
              onClick={() => setStatusFilter('scheduled')}
              label={t('workshopsPage.filters.scheduled')}
            />
            <Chip
              active={statusFilter === 'active'}
              onClick={() => setStatusFilter('active')}
              label={t('workshopsPage.filters.active')}
            />

            <span className="ms-auto text-[12px] font-bold text-slate-500">
              {loading
                ? t('workshopsPage.loading')
                : t('workshopsPage.results.count', { count: totalFiltered })}
            </span>
          </div>

          {/* Row 2: Instructor select (only when options exist) */}
          {!loading && instructorOptions.length > 1 && (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <span className="text-[11px] font-bold text-slate-400">
                {t('workshopsPage.filters.instructor')}
              </span>

              <select
                value={instructorFilter}
                onChange={(e) => setInstructorFilter(e.target.value)}
                className="rounded-xl border border-line bg-white px-3 py-1.5 text-[12px] font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-customBlue/30"
              >
                {instructorOptions.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>

              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('')
                    setSearch('')
                    setLocationFilter('all')
                    setPriceFilter('all')
                    setStatusFilter('all')
                    setInstructorFilter('all')
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-bold text-red-600 hover:bg-red-100"
                >
                  <X className="h-3 w-3" />
                  {t('workshopsPage.actions.clearFilters')}
                </button>
              )}
            </div>
          )}

          {!loading && instructorOptions.length <= 1 && hasFilters && (
            <div className="mt-2">
              <button
                type="button"
                onClick={() => {
                  setSearchInput('')
                  setSearch('')
                  setLocationFilter('all')
                  setPriceFilter('all')
                  setStatusFilter('all')
                  setInstructorFilter('all')
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-bold text-red-600 hover:bg-red-100"
              >
                <X className="h-3 w-3" />
                {t('workshopsPage.actions.clearFilters')}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        {loadError ? (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-950">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <p>{t('workshopsPage.error.message')}</p>
          </div>
        ) : loading ? (
          <div
            className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3"
            aria-busy="true"
            aria-label={t('workshopsPage.loading')}
          >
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
              {hasFilters
                ? t('workshopsPage.empty.noMatchingTitle')
                : t('workshopsPage.empty.noWorkshopsTitle')}
            </h2>

            <p className="mt-2 text-sm font-bold leading-7 text-slate-500">
              {emptyMessage}
            </p>

            <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row">
              <Link
                to="/courses"
                className="inline-flex items-center gap-2 rounded-xl bg-customBlue px-6 py-3 text-sm font-black text-white transition-colors duration-200 hover:bg-brand-600"
              >
                {t('workshopsPage.actions.browseCourses')}
                <ArrowLeft className={`h-4 w-4 ${isRTL ? '' : 'rotate-180'}`} />
              </Link>

              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('')
                    setSearch('')
                    setLocationFilter('all')
                    setPriceFilter('all')
                    setStatusFilter('all')
                    setInstructorFilter('all')
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-6 py-3 text-sm font-bold text-slate-600 transition-colors duration-200 hover:border-customBlue hover:text-customBlue"
                >
                  {t('workshopsPage.actions.clearFilters')}
                </button>
              )}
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
                  <ChevronRight className={`h-4 w-4 ${isRTL ? '' : 'rotate-180'}`} />
                  {t('workshopsPage.pagination.previous')}
                </button>

                <span className="text-sm font-bold text-slate-600">
                  {t('workshopsPage.pagination.pageOf', {
                    current: safePage,
                    total: lastPage,
                  })}
                </span>

                <button
                  type="button"
                  disabled={safePage >= lastPage}
                  onClick={() => setPage((p) => Math.min(lastPage, p + 1))}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-black text-deepBlue disabled:opacity-40"
                >
                  {t('workshopsPage.pagination.next')}
                  <ChevronLeft className={`h-4 w-4 ${isRTL ? '' : 'rotate-180'}`} />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function Chip({
  active,
  onClick,
  label,
}: {
  active: boolean
  onClick: () => void
  label: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl px-3 py-1.5 text-[11px] font-black transition ${
        active
          ? 'bg-deepBlue text-white'
          : 'border border-line bg-white text-slate-600 hover:border-customBlue/40'
      }`}
    >
      {label}
    </button>
  )
}
