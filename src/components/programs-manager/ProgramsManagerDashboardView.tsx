import { Fragment, useCallback, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { Plus } from 'lucide-react'
import ProgramsAttendanceOverview from '@/components/programs-manager/ProgramsAttendanceOverview'
import type { OverviewFilters, OverviewFocus, ProgramsAttendanceOverview as OverviewData } from '@/api/programsAttendanceOverviewApi'
import { fetchDashboardSummary } from '@/api/programsDashboardApi'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { filtersFromSearchParams, serverFiltersKey, writeFiltersToSearchParams } from './attendanceOverviewFilters'
import DashboardFilterBar from './dashboard/DashboardFilterBar'
import PerformanceSection, { PERFORMANCE_PROGRAM_KEY, type PerformanceOption } from './dashboard/PerformanceSection'
import { AttentionSection, LastFinishedSection, NowNextSection, QuickCardsSection } from './dashboard/SummarySections'
import { useKeyedLoad } from './dashboard/dashboardLoad'
import { focusRing } from './dashboard/dashboardUi'
import { resolveDashboardZone } from './dashboard/dashboardZone'

type SectionKey = 'quick' | 'now' | 'attention' | 'last' | 'performance' | 'programs'

/** Desktop reads top-down; on a phone (< md) what needs action comes first. The DOM follows the order on screen (focus order = visual order). */
const DESKTOP_ORDER: readonly SectionKey[] = ['quick', 'now', 'attention', 'last', 'performance', 'programs']
const MOBILE_ORDER: readonly SectionKey[] = ['now', 'attention', 'quick', 'last', 'performance', 'programs']

const PROGRAMS_SECTION_ID = 'pmd-programs'

export type ProgramsManagerDashboardViewProps = {
  /** The signed-in user's saved IANA zone (`user.timezone`); invalid or missing → browser zone → Amsterdam (flagged). */
  userTimezone?: string | null
  /** «إنشاء برنامج» is shown only to someone who may open the programs console (where the create flow lives). */
  canCreateProgram?: boolean
}

/**
 * `/dashboard/programs-manager` — «لوحة إدارة البرامج». One filter bar in the URL (the programs table's own keys), the viewer's zone on
 * every request, and six sections that each load, fail and retry on their own.
 */
export default function ProgramsManagerDashboardView({ userTimezone = null, canCreateProgram = false }: ProgramsManagerDashboardViewProps) {
  const zone = useMemo(() => resolveDashboardZone(userTimezone), [userTimezone])
  const tz = zone.timezone
  const [searchParams, setSearchParams] = useSearchParams()
  const filterKey = serverFiltersKey(searchParams)
  const filters = useMemo(() => filtersFromSearchParams(new URLSearchParams(filterKey)), [filterKey])
  const location = useLocation()
  // every details link carries the dashboard URL (filters included) for «العودة إلى لوحة إدارة البرامج»
  const linkState = useMemo(() => ({ backTo: `${location.pathname}${location.search}` }), [location.pathname, location.search])
  const isDesktop = useMediaQuery('(min-width: 768px)', true)

  // the summary follows period / type / instructor / zone — never the table's focus or page
  const summaryKey = [filters.from ?? '', filters.to ?? '', filters.programType ?? '', filters.instructorId ?? '', tz].join('|')
  const summary = useKeyedLoad(summaryKey, () => fetchDashboardSummary(filters, tz))

  const [overview, setOverview] = useState<OverviewData | null>(null)

  const updateFilters = useCallback(
    (next: Partial<OverviewFilters>) => {
      // a new question starts the table on page 1; its focus stays
      setSearchParams((prev) => writeFiltersToSearchParams(prev, { ...filtersFromSearchParams(prev), page: 1, ...next }), { replace: true })
    },
    [setSearchParams],
  )

  const openPrograms = useCallback(
    (focus: OverviewFocus | null) => {
      setSearchParams((prev) => writeFiltersToSearchParams(prev, { ...filtersFromSearchParams(prev), focus, page: 1 }), { replace: true })
      document.getElementById(PROGRAMS_SECTION_ID)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    },
    [setSearchParams],
  )

  // «الأداء» on a table row: show that program in «الأداء والتسويق» (kept in the URL) and bring the section into view
  const showPerformance = useCallback(
    (courseId: number) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        next.set(PERFORMANCE_PROGRAM_KEY, String(courseId))
        return next
      }, { replace: true })
      document.getElementById('pmd-performance')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    },
    [setSearchParams],
  )

  const lastFinished = summary.data?.lastFinished ?? null
  const performanceOptions = useMemo<PerformanceOption[]>(() => {
    const list: PerformanceOption[] = []
    if (lastFinished) list.push({ id: lastFinished.courseId, title: lastFinished.title, kind: lastFinished.kind, lastFinished: true })
    for (const p of overview?.programs ?? []) {
      if (!list.some((o) => o.id === p.course_id)) list.push({ id: p.course_id, title: p.title, kind: p.kind })
    }
    return list
  }, [lastFinished, overview])

  const sections: Record<SectionKey, ReactNode> = {
    quick: <QuickCardsSection load={summary} onOpenPrograms={openPrograms} />,
    now: <NowNextSection load={summary} zone={zone} linkState={linkState} />,
    attention: <AttentionSection load={summary} zone={zone} linkState={linkState} />,
    last: <LastFinishedSection load={summary} zone={zone} linkState={linkState} />,
    performance: (
      <PerformanceSection
        options={performanceOptions}
        defaultId={lastFinished?.courseId ?? null}
        zone={zone}
        impactFilters={{ from: filters.from, to: filters.to, tz, instructorId: filters.instructorId }}
      />
    ),
    programs: (
      <section id={PROGRAMS_SECTION_ID} aria-label="البرامج" className="min-w-0 scroll-mt-4" data-testid="pmd-programs">
        <ProgramsAttendanceOverview embedded tz={tz} onData={setOverview} linkState={linkState} onShowPerformance={showPerformance} />
      </section>
    ),
  }
  const order = isDesktop ? DESKTOP_ORDER : MOBILE_ORDER

  return (
    <div dir="rtl" className="min-w-0 space-y-4 text-right sm:space-y-5" data-testid="programs-manager-dashboard">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-black tracking-[0.12em] text-customBlue">EMC · البرامج</p>
          <h1 className="mt-1 text-xl font-black text-navy sm:text-2xl">لوحة إدارة البرامج</h1>
        </div>
        {canCreateProgram ? (
          <Link
            to="/dashboard/admin/programs?create=1"
            className={`inline-flex min-h-[2.5rem] items-center gap-1.5 rounded-xl bg-navy px-4 py-2 text-[12px] font-black text-white hover:bg-navy/90 ${focusRing}`}
            data-testid="create-program"
          >
            <Plus size={14} aria-hidden /> إنشاء برنامج
          </Link>
        ) : null}
      </header>

      <DashboardFilterBar filters={filters} instructors={overview?.instructors ?? []} zone={zone} onChange={updateFilters} />

      <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-5" data-testid="dashboard-sections">
        {order.map((key) => (
          // keyed: crossing the breakpoint MOVES a section (its state and data stay), it never remounts it
          <Fragment key={key}>{sections[key]}</Fragment>
        ))}
      </div>
    </div>
  )
}
