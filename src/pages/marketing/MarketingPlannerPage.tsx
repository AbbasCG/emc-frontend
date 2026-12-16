import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router'
import { CalendarRange, Download, FileUp, FolderPlus, ListPlus, Plus, RotateCcw, UsersRound } from 'lucide-react'
import DashboardPageShell from '@/components/ui/DashboardPageShell'
import EmcButton from '@/components/ui/EmcButton'
import MarketingTabs from '@/components/marketingContent/MarketingTabs'
import PlatformOwnersDialog from '@/components/marketingContent/PlatformOwnersDialog'
import PieceDialog from '@/components/marketingContent/card/PieceDialog'
import { NewCampaignDialog } from '@/components/marketingContent/planner/CreateDialogs'
import { saveBlob } from '@/components/marketingContent/planner/downloadFile'
import PlannerCalendar from '@/components/marketingContent/planner/PlannerCalendar'
import {
  addContentHref,
  importHref,
  parseWindowKey,
  pieceHref,
  PLANNER_PATH,
  plannerWindowOf,
  unscheduledPieces,
  windowKey,
  workshopPlanHref,
} from '@/components/marketingContent/planner/plannerHelpers'
import PlannerFilters, { CampaignStrip, ViewSwitch } from '@/components/marketingContent/planner/PlannerFilters'
import PlannerKanban from '@/components/marketingContent/planner/PlannerKanban'
import PlannerList from '@/components/marketingContent/planner/PlannerList'
import {
  activeFilterCount,
  DEFAULT_PLANNER_STATE,
  monthKey,
  monthWindow,
  parsePlannerParams,
  plannerSearch,
  shiftMonth,
  toPieceFilters,
  type PlannerState,
} from '@/components/marketingContent/planner/plannerQuery'
import { usePieceMove } from '@/components/marketingContent/planner/usePieceMove'
import { campaignResultsHref } from '@/components/marketingContent/results/resultsModel'
import { useMarketingMembers } from '@/components/marketingContent/useMarketingMembers'
import {
  exportPlan,
  fetchCampaigns,
  fetchPieces,
  NO_MODULE_CAN,
  toContentError,
  type Campaign,
  type ModuleCan,
  type PageMeta,
  type Piece,
  type PieceFilters,
} from '@/api/marketingContentApi'
import { errorToast } from '@/lib/toast'
import { countLabel, NOUNS } from '@/components/marketingContent/contentDisplay'

// The windows over the planner load with their first use (the planner chunk stays small).
const AddContentDialog = lazy(() => import('@/components/marketingContent/addContent/AddContentDialog'))
const WorkshopPlanDialog = lazy(() => import('@/components/marketingContent/workshopPlan/WorkshopPlanDialog'))
const ImportDialog = lazy(() => import('@/components/marketingContent/import/ImportDialog'))
const CampaignResultsDialog = lazy(() => import('@/components/marketingContent/results/CampaignResultsDialog'))

/**
 * «مخطط المحتوى» (/dashboard/marketing/planner). Campaign strip, filters in the URL, three views (stage board, list, month), and
 * routed windows over it that keep the same filters in their query string: the card of a piece (…/pieces/:id), «إضافة محتوى»
 * (…/new), «استيراد Excel» (…/import) and «إنشاء خطة الورشة» (…/campaigns/:id/workshop-plan). All live under the planner path,
 * so the planner's page access covers them. Page access is the `organizational_departments.marketing_content` capability;
 * every action inside is the server's `can`.
 */

const PER_PAGE = 50
/** The month view reads at most this many pages (500 pieces planned in one month), then says there is more. */
const MAX_MONTH_PAGES = 10

type ListState = { status: 'loading' | 'ready' | 'error'; pieces: Piece[]; meta: PageMeta | null; error: string | null; loadingMore: boolean; moreError: string | null }

/** A cancelled piece stays hidden unless the filters ask for it, even from a server that would still send it. */
const visible = (pieces: Piece[], includeCancelled: boolean | undefined) => (includeCancelled ? pieces : pieces.filter((p) => p.stage !== 'cancelled'))

export default function MarketingPlannerPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const state = useMemo(() => parsePlannerParams(params), [params])
  const search = plannerSearch(state)
  const month = state.month ?? monthKey(new Date())

  const [list, setList] = useState<ListState>({ status: 'loading', pieces: [], meta: null, error: null, loadingMore: false, moreError: null })
  const [can, setCan] = useState<ModuleCan>(NO_MODULE_CAN)
  // `can` arrives with the first list read; until then a routed window must not conclude «no rights».
  const [canKnown, setCanKnown] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [campaignsLoading, setCampaignsLoading] = useState(true)
  const [campaignsAttempt, setCampaignsAttempt] = useState(0)
  const [planned, setPlanned] = useState<{ month: string; pieces: Piece[]; loading: boolean; truncated: boolean; error: string | null }>({ month: '', pieces: [], loading: false, truncated: false, error: null })
  const [dialog, setDialog] = useState<'campaign' | 'owners' | null>(null)
  const [exporting, setExporting] = useState(false)
  const { members } = useMarketingMembers()

  const setPieces = useCallback((update: Piece[] | ((list: Piece[]) => Piece[])) => {
    setList((s) => ({ ...s, pieces: typeof update === 'function' ? update(s.pieces) : update }))
  }, [])
  const refresh = useCallback(() => setAttempt((n) => n + 1), [])
  const { move, movingId } = usePieceMove(setPieces, refresh)

  // The filtered list (page 1); «عرض المزيد» appends the next pages.
  const filterKey = JSON.stringify(toPieceFilters(state, 1, PER_PAGE))
  const [seenKey, setSeenKey] = useState(filterKey)
  if (seenKey !== filterKey) {
    setSeenKey(filterKey)
    setList((s) => ({ ...s, status: 'loading', error: null, moreError: null }))
  }
  // The filters a «عرض المزيد» answer must still match (read only in async callbacks, never during render).
  const filterKeyRef = useRef(filterKey)
  useEffect(() => {
    filterKeyRef.current = filterKey
  }, [filterKey])
  useEffect(() => {
    const ctrl = new AbortController()
    const filters: PieceFilters = JSON.parse(filterKey)
    fetchPieces(filters, ctrl.signal).then(
      (res) => {
        setList({ status: 'ready', pieces: visible(res.data, filters.include_cancelled), meta: res.meta, error: null, loadingMore: false, moreError: null })
        setCan(res.meta.can)
        setCanKnown(true)
      },
      (e) => {
        if (ctrl.signal.aborted) return
        setList((s) => ({ ...s, status: 'error', error: toContentError(e).message }))
      },
    )

    return () => ctrl.abort()
  }, [filterKey, attempt])

  useEffect(() => {
    const ctrl = new AbortController()
    fetchCampaigns({ status: 'active', per_page: 50 }, ctrl.signal).then(
      (res) => {
        setCampaigns(res.data)
        setCampaignsLoading(false)
      },
      () => !ctrl.signal.aborted && setCampaignsLoading(false),
    )

    return () => ctrl.abort()
  }, [campaignsAttempt])

  // The month view reads the pieces planned inside the month (planned_from / planned_to), with the same filters.
  const plannedKey = state.view === 'calendar' ? JSON.stringify({ ...toPieceFilters(state, 1, PER_PAGE), ...plannedWindow(month) }) : ''
  const [seenPlanned, setSeenPlanned] = useState(plannedKey)
  if (seenPlanned !== plannedKey) {
    setSeenPlanned(plannedKey)
    if (plannedKey) setPlanned((p) => ({ ...p, loading: true, error: null }))
  }
  useEffect(() => {
    if (!plannedKey) return
    const ctrl = new AbortController()
    const filters: PieceFilters = JSON.parse(plannedKey)
    // Every page of the month (up to MAX_MONTH_PAGES), so no planned piece is silently missing from the grid.
    const readMonth = async () => {
      const all: Piece[] = []
      const first = await fetchPieces({ ...filters, page: 1 }, ctrl.signal)
      all.push(...first.data)
      const last = first.meta.last_page
      for (let pageNo = 2; pageNo <= Math.min(last, MAX_MONTH_PAGES); pageNo++) {
        const res = await fetchPieces({ ...filters, page: pageNo }, ctrl.signal)
        all.push(...res.data)
      }
      const seen = new Set<number>()
      const unique = all.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)))

      return { pieces: visible(unique, filters.include_cancelled), truncated: last > MAX_MONTH_PAGES }
    }
    readMonth().then(
      (r) => setPlanned({ month, pieces: r.pieces, loading: false, truncated: r.truncated, error: null }),
      (e) => !ctrl.signal.aborted && setPlanned((p) => ({ ...p, loading: false, error: toContentError(e).message })),
    )

    return () => ctrl.abort()
    // `month` is part of plannedKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plannedKey, attempt])

  const loadMore = async () => {
    if (!list.meta || list.meta.current_page >= list.meta.last_page) return
    const key = filterKey
    const filters = toPieceFilters(state, list.meta.current_page + 1, PER_PAGE)
    setList((s) => ({ ...s, loadingMore: true, moreError: null }))
    try {
      const res = await fetchPieces(filters)
      // The filters changed while this page was loading: its rows belong to another list.
      if (filterKeyRef.current !== key) return
      setList((s) => {
        const seen = new Set(s.pieces.map((p) => p.id))
        const more = visible(res.data, filters.include_cancelled).filter((p) => !seen.has(p.id))

        return { ...s, pieces: [...s.pieces, ...more], meta: res.meta, loadingMore: false }
      })
    } catch (e) {
      if (filterKeyRef.current !== key) return
      setList((s) => ({ ...s, loadingMore: false, moreError: toContentError(e).message }))
    }
  }

  const update = (patch: Partial<PlannerState>) => {
    navigate({ pathname: location.pathname, search: plannerSearch({ ...state, ...patch }) }, { replace: true, preventScrollReset: true })
  }

  // A close the window itself confirmed (or that needed no confirmation): its own navigation is never held.
  const [closing, setClosing] = useState(false)
  const openWindow = (href: string) => navigate(href, { state: { fromPlanner: true } })
  /** From one window to another (a created card, an existing piece): replaces the entry, so Back still returns to the planner. */
  const switchWindow = (href: string) => {
    setClosing(true)
    navigate(href, { replace: true, state: location.state })
  }
  const closeWindow = () => {
    setClosing(true)
    if ((location.state as { fromPlanner?: boolean } | null)?.fromPlanner) navigate(-1)
    else navigate(`${PLANNER_PATH}${search}`, { replace: true })
  }
  const refreshAll = () => {
    refresh()
    setCampaignsAttempt((n) => n + 1)
  }

  const download = async () => {
    setExporting(true)
    try {
      // The month view exports its month (first → last day, inclusive); the other views export the whole filtered campaign / plan.
      const [y, m] = month.split('-').map(Number)
      const inMonth = state.view === 'calendar'
      const { blob, filename } = await exportPlan({
        campaign_id: state.campaign,
        from: inMonth ? `${month}-01` : null,
        to: inMonth ? `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}` : null,
      })
      saveBlob(blob, filename)
    } catch (e) {
      errorToast(toContentError(e).message)
    } finally {
      setExporting(false)
    }
  }

  const onPieceChanged = useCallback((fresh: Piece) => {
    setPieces((ps) => (ps.some((p) => p.id === fresh.id) ? ps.map((p) => (p.id === fresh.id ? fresh : p)) : ps))
    setPlanned((pl) => ({ ...pl, pieces: pl.pieces.map((p) => (p.id === fresh.id ? fresh : p)) }))
    // A write in the card (publish, schedule, move) can change a campaign's «منشور X من N»: re-read the strip.
    setCampaignsAttempt((n) => n + 1)
  }, [setPieces])

  // Browser Back on a window while it holds unsaved input: the router here cannot block a navigation, so the window is kept
  // mounted, its entry is stepped forward to again, and the window asks its own «تجاهل التغييرات؟» question.
  const navigationType = useNavigationType()
  const currentKey = windowKey(plannerWindowOf(location.pathname))
  const [windowGuard, setWindowGuard] = useState({ busy: false, dirty: false })
  const [held, setHeld] = useState<string | null>(null)
  const [closeSignal, setCloseSignal] = useState(0)
  const [lastKey, setLastKey] = useState(currentKey)
  if (lastKey !== currentKey) {
    setLastKey(currentKey)
    if (closing) {
      setClosing(false)
      setHeld(null)
      setWindowGuard({ busy: false, dirty: false })
    } else if (currentKey === null && lastKey !== null && navigationType === 'POP' && (windowGuard.dirty || windowGuard.busy)) {
      setHeld(lastKey)
    } else if (currentKey !== null && currentKey === held) {
      setHeld(null)
      setCloseSignal((n) => n + 1)
    } else {
      setHeld(null)
      setWindowGuard({ busy: false, dirty: false })
    }
  }
  useEffect(() => {
    if (held !== null) navigate(1)
  }, [held, navigate])
  const shown = parseWindowKey(currentKey ?? held)
  const selectedCampaign = state.campaign ? campaigns.find((c) => c.id === state.campaign) : undefined

  const filtersOn = activeFilterCount(state) > 0
  const total = list.meta?.total ?? list.pieces.length

  return (
    <DashboardPageShell
      title="مخطط المحتوى"
      description="القطع ونسخها لكل منصة، من الفكرة حتى النشر."
      eyebrow={
        <span className="inline-flex items-center gap-1.5">
          <CalendarRange className="size-3.5" aria-hidden />
          الإعلام والتسويق
        </span>
      }
      density="compact"
      tabs={<MarketingTabs />}
      actions={
        <div className="flex flex-wrap gap-2">
          {can.managePlatformOwners && (
            <EmcButton size="sm" variant="secondary" leadingIcon={<UsersRound size={15} aria-hidden="true" />} onClick={() => setDialog('owners')}>
              مسؤولو المنصات
            </EmcButton>
          )}
          {can.createCampaign && (
            <EmcButton size="sm" variant="secondary" leadingIcon={<FolderPlus size={15} aria-hidden="true" />} onClick={() => setDialog('campaign')}>
              حملة جديدة
            </EmcButton>
          )}
          {can.export && (
            <EmcButton size="sm" variant="secondary" leadingIcon={<Download size={15} aria-hidden="true" />} loading={exporting} onClick={() => void download()}>
              تصدير Excel
            </EmcButton>
          )}
          {can.import && (
            <EmcButton size="sm" variant="secondary" leadingIcon={<FileUp size={15} aria-hidden="true" />} onClick={() => openWindow(importHref(search))}>
              استيراد Excel
            </EmcButton>
          )}
          {selectedCampaign?.can.workshopPlan && (
            <EmcButton size="sm" variant="secondary" leadingIcon={<ListPlus size={15} aria-hidden="true" />} onClick={() => openWindow(workshopPlanHref(selectedCampaign.id, search))}>
              إنشاء خطة الورشة
            </EmcButton>
          )}
          {can.createPiece && (
            <EmcButton size="sm" variant="dark" leadingIcon={<Plus size={15} aria-hidden="true" />} onClick={() => openWindow(addContentHref(search))}>
              إضافة محتوى
            </EmcButton>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        <CampaignStrip
          campaigns={campaigns}
          selected={state.campaign}
          onSelect={(c) => update({ campaign: c })}
          onWorkshopPlan={(id) => openWindow(workshopPlanHref(id, search))}
          onResults={(id) => openWindow(campaignResultsHref(id, search))}
          loading={campaignsLoading}
        />
        <PlannerFilters state={state} campaigns={campaigns} members={members} onChange={update} onReset={() => update({ ...DEFAULT_PLANNER_STATE, view: state.view, month: state.month })} />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <ViewSwitch view={state.view} onChange={(view) => update({ view })} />
          <p className="text-[13px] font-bold text-ink-400" aria-live="polite">
            {list.status === 'ready' ? countLabel(total, NOUNS.piece) : list.status === 'loading' ? 'جارٍ التحميل…' : ''}
          </p>
        </div>

        {list.status === 'error' && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-accent-50 px-4 py-3 ring-1 ring-accent-200">
            <p className="text-sm font-bold text-accent-900">{list.error}</p>
            <EmcButton size="sm" variant="secondary" leadingIcon={<RotateCcw size={14} aria-hidden="true" />} onClick={refresh}>إعادة المحاولة</EmcButton>
          </div>
        )}

        {list.status === 'loading' && list.pieces.length === 0 && (
          <div role="status" className="grid gap-3 md:grid-cols-3" aria-label="جارٍ تحميل القطع">
            {[0, 1, 2].map((i) => <div key={i} className="h-36 animate-pulse rounded-2xl bg-ink-50" />)}
          </div>
        )}

        {list.status === 'ready' && list.pieces.length === 0 && state.view !== 'calendar' && (
          <div className="rounded-2xl border border-dashed border-ink-200 px-4 py-10 text-center">
            <p className="text-base font-black text-navy">{filtersOn ? 'لا قطع تطابق هذه التصفية.' : 'لا قطع محتوى بعد.'}</p>
            <p className="mt-1 text-[13px] font-bold text-ink-400">
              {filtersOn ? 'غيّر التصفية أو أعد ضبطها لترى كل القطع.' : can.createPiece ? 'ابدأ بأول قطعة: اختر حملتها ومنصاتها، ثم أكمل محتواها من بطاقتها.' : 'ستظهر هنا القطع عند إضافتها.'}
            </p>
            <div className="mt-4 flex justify-center gap-2">
              {filtersOn && <EmcButton variant="secondary" onClick={() => update({ ...DEFAULT_PLANNER_STATE, view: state.view })}>إعادة ضبط التصفية</EmcButton>}
              {!filtersOn && can.createPiece && <EmcButton variant="dark" onClick={() => openWindow(addContentHref(search))}>إضافة أول قطعة</EmcButton>}
              {!filtersOn && !can.createPiece && can.createCampaign && <EmcButton variant="dark" onClick={() => setDialog('campaign')}>إنشاء أول حملة</EmcButton>}
            </div>
          </div>
        )}

        {list.pieces.length > 0 && state.view === 'kanban' && (
          <PlannerKanban pieces={list.pieces} search={search} showCancelled={state.showCancelled || state.stage === 'cancelled'} onMove={(p, to) => void move(p, to)} movingId={movingId} />
        )}
        {list.pieces.length > 0 && state.view === 'list' && <PlannerList pieces={list.pieces} search={search} onMove={(p, to) => void move(p, to)} movingId={movingId} />}
        {state.view === 'calendar' && list.status !== 'error' && (
          <PlannerCalendar
            month={month}
            planned={planned.month === month ? planned.pieces : []}
            unscheduled={unscheduledPieces(list.pieces)}
            search={search}
            loading={planned.loading}
            onMonth={(d) => update({ month: d === 'today' ? null : shiftMonth(month, d) })}
          />
        )}
        {state.view === 'calendar' && planned.error && (
          <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-[13px] font-bold text-danger">تعذّر تحميل منشورات الشهر: {planned.error}</p>
        )}
        {state.view === 'calendar' && planned.month === month && planned.truncated && (
          <p role="note" className="rounded-xl bg-accent-50 px-3 py-2 text-[13px] font-bold text-accent-900">يوجد المزيد في هذا الشهر؛ ضيّق التصفية (حملة أو منصة) لترى كل القطع.</p>
        )}

        {list.meta && list.meta.current_page < list.meta.last_page && (
          <div className="flex flex-col items-center gap-2">
            {list.moreError && <p role="alert" className="text-[13px] font-bold text-danger">تعذّر تحميل المزيد: {list.moreError}</p>}
            <EmcButton variant="secondary" loading={list.loadingMore} onClick={() => void loadMore()}>
              {list.moreError ? 'إعادة محاولة عرض المزيد' : `عرض المزيد (${Math.max(0, list.meta.total - list.pieces.length)} متبقية)`}
            </EmcButton>
          </div>
        )}
      </div>

      {dialog === 'campaign' && (
        <NewCampaignDialog
          open
          onClose={() => setDialog(null)}
          onCreated={(c) => {
            setDialog(null)
            setCampaigns((cs) => [c, ...cs])
            setCampaignsAttempt((n) => n + 1)
          }}
        />
      )}
      {dialog === 'owners' && <PlatformOwnersDialog open onClose={() => setDialog(null)} />}
      {shown?.kind === 'piece' && (
        <PieceDialog key={shown.id} id={shown.id} onClose={closeWindow} onChange={onPieceChanged} onGuardChange={setWindowGuard} closeSignal={closeSignal} canReview={canKnown ? can.review : undefined} />
      )}
      <Suspense fallback={null}>
        {shown?.kind === 'new' && (
          <AddContentDialog
            campaigns={campaigns}
            defaultCampaign={state.campaign}
            members={members}
            can={can}
            onClose={closeWindow}
            onCreated={refreshAll}
            onOpenPiece={(id) => switchWindow(pieceHref(id, search))}
            onGuardChange={setWindowGuard}
            closeSignal={closeSignal}
          />
        )}
        {shown?.kind === 'plan' && (
          <WorkshopPlanDialog
            key={shown.id}
            campaignId={shown.id}
            onClose={closeWindow}
            onCreated={refreshAll}
            onOpenPiece={(id) => switchWindow(pieceHref(id, search))}
            onGuardChange={setWindowGuard}
            closeSignal={closeSignal}
          />
        )}
        {shown?.kind === 'results' && <CampaignResultsDialog key={shown.id} campaignId={shown.id} onClose={closeWindow} />}
        {shown?.kind === 'import' && <ImportDialog canImport={canKnown ? can.import : null} onClose={closeWindow} onImported={refreshAll} onGuardChange={setWindowGuard} closeSignal={closeSignal} />}
      </Suspense>
    </DashboardPageShell>
  )
}

function plannedWindow(month: string): { planned_from: string; planned_to: string } {
  const w = monthWindow(month)

  return { planned_from: w.from, planned_to: w.to }
}
