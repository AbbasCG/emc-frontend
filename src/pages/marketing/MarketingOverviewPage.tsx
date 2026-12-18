import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { CalendarRange, ChevronLeft, ChevronRight, FileUp, Plus, RotateCcw } from 'lucide-react'
import DashboardPageShell from '@/components/ui/DashboardPageShell'
import EmcButton from '@/components/ui/EmcButton'
import MarketingTabs from '@/components/marketingContent/MarketingTabs'
import PlatformLogo from '@/components/marketingContent/PlatformLogo'
import OverviewIndicators from '@/components/marketingContent/overview/OverviewIndicators'
import { AttentionKindLinks, AttentionList, CampaignProgressList, Panel, WeekSchedule, WorkloadList } from '@/components/marketingContent/overview/OverviewSections'
import { allCampaignsHref, attentionCountLabel, calendarHref, indicatorHref, scheduleLines, shiftDay, todayIn, todayLongLabel, weekRangeLabel } from '@/components/marketingContent/overview/overviewModel'
import { viewerTimezone } from '@/components/marketingContent/contentDisplay'
import { fetchOverview, type Overview } from '@/api/marketingOverviewApi'
import { campaignResultsHref } from '@/components/marketingContent/results/resultsModel'
import { periodResultsHref } from '@/components/marketingContent/results/periodResultsModel'
import { cn } from '@/lib/utils'
import { fetchCampaigns, PLATFORMS, PLATFORM_LABELS, toContentError, type Platform } from '@/api/marketingContentApi'

/**
 * «نظرة عامة» of «الإعلام والتسويق» (/dashboard/marketing/planner/overview), the marketing manager's dashboard and landing page
 * (ROLE_HOME): the indicator row first (review, overdue, unassigned content, on-time rate, registrations from the platform links),
 * then what needs the manager and campaign progress side by side (first 5, «عرض المزيد» / «عرض أقل»), then this week's publishing
 * schedule (first 5 lines by publishing time, the total in its header) beside the workload. Real data only
 * (GET /marketing/content/overview); every indicator opens its detail (the planner filtered to exactly the counted pieces, or
 * «نتائج الحملات» for the two measures). The week, the campaign and the platform live in the URL (shareable, restored by Back).
 */

const selectClass =
  'min-h-[40px] w-full rounded-xl border border-ink-200 bg-white px-3 text-[13px] font-bold text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200'

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; data: Overview }

function Skeleton() {
  return (
    <div role="status" aria-label="جارٍ تحميل النظرة العامة" className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-[124px] animate-pulse rounded-2xl bg-ink-50 ring-1 ring-ink-100" />)}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="h-64 animate-pulse rounded-2xl bg-ink-50 ring-1 ring-ink-100" />
        <div className="h-64 animate-pulse rounded-2xl bg-ink-50 ring-1 ring-ink-100" />
      </div>
    </div>
  )
}

const CAMPAIGNS_PER_PAGE = 50
const MAX_CAMPAIGN_PAGES = 10

const positiveInt = (raw: string | null): number | null => (raw && /^\d{1,10}$/.test(raw) && Number(raw) > 0 ? Number(raw) : null)

export default function MarketingOverviewPage() {
  const uid = useId()
  const [params, setParams] = useSearchParams()
  const tz = useMemo(() => viewerTimezone(), [])
  const weekOf = /^\d{4}-\d{2}-\d{2}$/.test(params.get('week') ?? '') ? params.get('week') : null
  const campaign = positiveInt(params.get('campaign'))
  const rawPlatform = params.get('platform')
  const platform = rawPlatform && (PLATFORMS as readonly string[]).includes(rawPlatform) ? (rawPlatform as Platform) : null
  const base = useMemo(() => ({ campaign, platform }), [campaign, platform])

  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [campaigns, setCampaigns] = useState<{ id: number; title: string }[]>([])

  useEffect(() => {
    const ctrl = new AbortController()
    fetchOverview({ tz, weekOf, campaign, platform }, ctrl.signal)
      .then((data) => {
        if (!ctrl.signal.aborted) setLoad({ state: 'ready', data })
      })
      .catch((e: unknown) => {
        if (!ctrl.signal.aborted) setLoad({ state: 'error', message: toContentError(e).message })
      })

    return () => ctrl.abort()
  }, [tz, weekOf, campaign, platform, attempt])

  // The campaign picker lists the active campaigns (not only the ones of the current answer, which a campaign filter narrows).
  // The server pages at most 50 per request, so every page is read (bounded).
  useEffect(() => {
    const ctrl = new AbortController()
    void (async () => {
      const all: { id: number; title: string }[] = []
      try {
        for (let page = 1; page <= MAX_CAMPAIGN_PAGES; page++) {
          const res = await fetchCampaigns({ status: 'active', per_page: CAMPAIGNS_PER_PAGE, page }, ctrl.signal)
          all.push(...res.data.map((c) => ({ id: c.id, title: c.title })))
          if (res.meta.current_page >= res.meta.last_page) break
        }
      } catch {
        /* what was read so far, or the answer's own campaigns, stand in */
      }
      if (!ctrl.signal.aborted && all.length > 0) setCampaigns(all)
    })()

    return () => ctrl.abort()
  }, [])

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setLoad({ state: 'loading' })
    setParams(next, { replace: true, preventScrollReset: true })
  }
  const retry = useCallback(() => {
    setLoad({ state: 'loading' })
    setAttempt((n) => n + 1)
  }, [])

  const data = load.state === 'ready' ? load.data : null
  const can = data?.can
  // The team blocks (unassigned, workload) need the server's `overviewTeam`; a null block stays hidden either way.
  const team = can?.overviewTeam === true
  const options = campaigns.length > 0 ? campaigns : (data?.campaigns.map((c) => ({ id: c.id, title: c.title })) ?? [])
  const weekFrom = data?.week.from ?? ''
  const today = data ? todayIn(data.timezone) : ''
  const thisWeek = data ? data.week.from <= today && today <= data.week.to : true
  const goWeek = (delta: number) => {
    const next = weekFrom ? shiftDay(weekFrom, delta * 7) : null
    if (next) setParam('week', next)
  }
  const filtersOn = campaign !== null || platform !== null
  // «نتائج الحملة» from a campaign row opens with all time in the viewer's zone.
  const resultsScope = { tz }

  return (
    <DashboardPageShell
      title="نظرة عامة"
      // Only today's date: the panels below carry their own titles (no line that repeats them).
      description={todayLongLabel(data?.timezone ?? tz)}
      density="compact"
      tabs={<MarketingTabs can={load.state === 'error' ? undefined : (data?.can ?? null)} />}
      actions={
        <div className="flex flex-wrap gap-2">
          {can?.import && (
            <Link to="/dashboard/marketing/planner/import" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-[13px] font-black text-navy ring-1 ring-ink-200 hover:bg-ink-50 emc-focus-ring">
              <FileUp size={15} aria-hidden="true" />
              استيراد Excel
            </Link>
          )}
          {can?.createPiece && (
            <Link to="/dashboard/marketing/planner/new" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-navy px-3 text-[13px] font-black text-white hover:bg-brand-700 emc-focus-ring">
              <Plus size={15} aria-hidden="true" />
              إضافة محتوى
            </Link>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        <form role="search" aria-label="نطاق النظرة العامة" onSubmit={(e) => e.preventDefault()} className="grid gap-2.5 rounded-2xl bg-white p-3 ring-1 ring-ink-100 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="grid gap-1 text-[12px] font-black text-ink-500">
            <span id={`${uid}-w`}>الأسبوع</span>
            <div role="group" aria-labelledby={`${uid}-w`} className="flex min-h-[44px] items-center gap-1 rounded-xl bg-ink-50 px-1 ring-1 ring-ink-100">
              <button type="button" onClick={() => goWeek(-1)} disabled={!weekFrom} aria-label="الأسبوع السابق" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-navy hover:bg-white disabled:opacity-40 emc-focus-ring">
                <ChevronRight size={16} aria-hidden="true" />
              </button>
              <span className="min-w-0 flex-1 truncate text-center text-[13px] font-black text-navy" aria-live="polite">
                {data ? weekRangeLabel(data.week.from, data.week.to) : '…'}
                {data && thisWeek && <span className="ms-1 text-[11px] font-bold text-ink-500">(هذا الأسبوع)</span>}
              </span>
              <button type="button" onClick={() => goWeek(1)} disabled={!weekFrom} aria-label="الأسبوع التالي" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-navy hover:bg-white disabled:opacity-40 emc-focus-ring">
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              {weekOf && !thisWeek && (
                <button type="button" onClick={() => setParam('week', null)} className="inline-flex min-h-[36px] shrink-0 items-center rounded-lg px-2 text-[12px] font-black text-brand-700 hover:bg-white emc-focus-ring">اليوم</button>
              )}
            </div>
          </div>
          <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-c`}>
            الحملة
            <select id={`${uid}-c`} className={selectClass} value={campaign ?? ''} onChange={(e) => setParam('campaign', e.target.value || null)}>
              <option value="">كل الحملات</option>
              {options.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              {campaign && !options.some((c) => c.id === campaign) && <option value={campaign}>الحملة المختارة</option>}
            </select>
          </label>
          <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-p`}>
            المنصة
            {/* A native list cannot hold images: the chosen platform's logo sits inside the field, beside its name. */}
            <span className="relative block">
              {platform && <PlatformLogo platform={platform} decorative className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2" />}
              <select id={`${uid}-p`} className={cn(selectClass, platform && 'ps-10')} value={platform ?? ''} onChange={(e) => setParam('platform', e.target.value || null)}>
                <option value="">كل المنصات</option>
                {PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_LABELS[p]}</option>)}
              </select>
            </span>
          </label>
        </form>

        {load.state === 'loading' && <Skeleton />}
        {load.state === 'error' && (
          <div role="alert" className="rounded-2xl bg-white p-8 text-center ring-1 ring-ink-100">
            <p className="text-sm font-black text-danger">{load.message}</p>
            <EmcButton className="mt-4" variant="secondary" onClick={retry}>
              <RotateCcw size={15} aria-hidden="true" />
              إعادة المحاولة
            </EmcButton>
          </div>
        )}
        {data && (
          <>
            {filtersOn && (
              // Right under the scope, before the numbers it narrows (not at the bottom of the page).
              <p role="note" data-testid="overview-scope-note" className="-mt-3 text-[13px] font-bold text-ink-600">
                {/* With a platform, the server counts only that platform's versions (review, publishing, unassigned owners, workload). */}
                الأرقام مقصورة على {[campaign ? 'الحملة المختارة' : null, platform ? `نسخ ${PLATFORM_LABELS[platform]}` : null].filter(Boolean).join(' و')}.
              </p>
            )}
            <OverviewIndicators
              indicators={team ? data.indicators : { ...data.indicators, unassigned: null }}
              base={base}
              resultsHref={data.can.resultsPage ? periodResultsHref({ campaign: base.campaign, platform: base.platform, tz: data.timezone }) : null}
            />
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <Panel
                id={`${uid}-att`}
                title="يحتاج تدخلك"
                count={data.attentionSummary ? data.attentionSummary.total : attentionCountLabel(data.attention.length, data.attentionLimit)}
                action={
                  data.attentionSummary?.kinds.length === 1 && indicatorHref(data.attentionSummary.kinds[0].filter, base) ?
                    <Link to={indicatorHref(data.attentionSummary.kinds[0].filter, base) as string} className="inline-flex min-h-[36px] items-center rounded-xl px-2.5 text-[13px] font-black text-brand-700 hover:bg-brand-50 emc-focus-ring">
                      عرض الكل
                    </Link>
                  : undefined
                }
              >
                <AttentionList items={data.attention} base={base} />
                {data.attentionSummary && data.attentionSummary.kinds.length > 1 && <AttentionKindLinks summary={data.attentionSummary} base={base} />}
              </Panel>
              <Panel
                id={`${uid}-camp`}
                title="تقدّم الحملات"
                count={data.campaigns.length}
                action={
                  data.campaigns.length > 0 && (
                    <Link to={allCampaignsHref(base)} className="inline-flex min-h-[36px] items-center rounded-xl px-2.5 text-[13px] font-black text-brand-700 hover:bg-brand-50 emc-focus-ring">
                      كل الحملات ({data.campaigns.length})
                    </Link>
                  )
                }
              >
                <CampaignProgressList rows={data.campaigns} base={base} resultsHref={can?.viewResults ? (id) => campaignResultsHref(id, '', { ...resultsScope, platform }) : undefined} />
              </Panel>
            </div>
            <div className={cn('grid items-start gap-4', team && data.workload !== null && 'lg:grid-cols-2')}>
              <Panel
                id={`${uid}-week`}
                title={thisWeek ? 'جدول النشر هذا الأسبوع' : 'جدول النشر في الأسبوع المختار'}
                count={scheduleLines(data.schedule).length}
                action={
                  <Link
                    to={calendarHref(data.week.from, base)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 text-[13px] font-black text-brand-700 hover:bg-brand-50 emc-focus-ring"
                  >
                    <CalendarRange size={15} aria-hidden="true" />
                    فتح التقويم
                  </Link>
                }
              >
                <p className="mb-2 text-[12px] font-bold text-ink-500">الأوقات بتوقيت مكة | هولندا.</p>
                <WeekSchedule days={data.schedule} base={base} />
              </Panel>
              {team && data.workload !== null && (
                <Panel id={`${uid}-load`} title="توزيع الشغل" count={data.workload.length}>
                  <WorkloadList rows={data.workload} base={base} />
                </Panel>
              )}
            </div>
          </>
        )}
      </div>
    </DashboardPageShell>
  )
}
