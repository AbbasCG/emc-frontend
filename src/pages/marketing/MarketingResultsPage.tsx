import { useEffect, useId, useMemo, useState, type ReactNode, type RefObject } from 'react'
import { Link, useSearchParams } from 'react-router'
import { BarChart3, CalendarClock, Download, Info, RotateCcw, UserCheck, Users } from 'lucide-react'
import DashboardPageShell from '@/components/ui/DashboardPageShell'
import EmcButton from '@/components/ui/EmcButton'
import MarketingTabs from '@/components/marketingContent/MarketingTabs'
import { PlatformName } from '@/components/marketingContent/ContentBits'
import FilterSelect, { type FilterOption } from '@/components/marketingContent/planner/FilterSelect'
import { CampaignFilter } from '@/components/marketingContent/planner/PlannerFilters'
import { saveBlob } from '@/components/marketingContent/planner/downloadFile'
import CampaignResultsDialog from '@/components/marketingContent/results/CampaignResultsDialog'
import ShowMore from '@/components/marketingContent/overview/ShowMoreButtons'
import { useShowMore } from '@/components/marketingContent/overview/useShowMore'
import { rangeError, ZONE_LABELS } from '@/components/marketingContent/results/resultsModel'
import { periodPreset, periodQuery, programsCrossCheckHref, PROGRAM_TYPE_LABELS, readPeriodState, type PeriodState } from '@/components/marketingContent/results/periodResultsModel'
import { countLabel, formatProgramDay, NOUNS, viewerTimezone } from '@/components/marketingContent/contentDisplay'
import { useMarketingModuleCan } from '@/components/marketingContent/useMarketingModuleCan'
import { formatRate } from '@/components/marketing/materialFormat'
import { fetchCampaigns, PLATFORMS, PLATFORM_LABELS, toContentError, type Campaign, type ModuleCan, type Platform } from '@/api/marketingContentApi'
import { exportPeriodResults, fetchPeriodResults, NOT_COUNTED_LABELS, type BestPlatform, type OnTime, type PeriodResults, type PeriodResultsAvailable } from '@/api/marketingPeriodResultsApi'
import { useOptionalPageAccess } from '@/contexts/PageAccessContext'
import { errorToast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import { formatEnglishCount } from '@/utils/formatEnglishNumber'

/**
 * «نتائج الحملات» (/dashboard/marketing/planner/results): the period results of every program-linked campaign — registrations,
 * attendance, attendance rate and on-time publishing, by platform link and campaign by campaign — with a CSV that follows the same
 * filters (GET /marketing/content/results and …/export.csv). The tab shows for `can.resultsPage`; the API refuses anyone else.
 * The period, the campaign and the platform live in the address; «عرض سريع» opens the campaign window («نتائج الحملة») over the page
 * with the same period. Real numbers only: what the server does not send is not shown.
 */

type Load = { status: 'loading' } | { status: 'error'; message: string; forbidden: boolean } | { status: 'ready'; data: PeriodResults }

const inputClass =
  'min-h-[40px] w-full rounded-xl border border-ink-200 bg-white px-3 font-latin text-[13px] font-bold text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200'
const num = (n: number) => formatEnglishCount(n)
/** The comparison shows its first 10 campaigns, then «عرض المزيد» reveals 10 more at a time. */
const CAMPAIGNS_FIRST = 10

/** «الأعلى» names a platform only when some attendance exists: an all-zero (or unknown) rate has no winner. */
const realBest = (best: BestPlatform | null): BestPlatform | null => (best && (best.attendanceRate ?? 0) > 0 ? best : null)

function BestCell({ best }: { best: BestPlatform | null }) {
  return best ? <PlatformName platform={best.source} label={best.label} /> : <span className="text-ink-300">—</span>
}

function Kpi({ label, value, sub, icon, testId }: { label: string; value: ReactNode; sub?: ReactNode; icon: ReactNode; testId: string }) {
  return (
    <div data-testid={testId} className="rounded-2xl bg-white p-4 ring-1 ring-ink-100">
      <p className="flex items-center gap-1.5 text-[12px] font-black text-ink-500">
        <span aria-hidden="true" className="text-brand-600">{icon}</span>
        {label}
      </p>
      <p className="mt-1.5 font-latin text-2xl font-black tabular-nums text-navy" dir="ltr">{value}</p>
      {sub && <p className="mt-1 text-[12px] font-bold leading-relaxed text-ink-600">{sub}</p>}
    </div>
  )
}

function onTimeSub(o: OnTime): string {
  if (o.published === 0) return 'لا منشورات في الفترة'

  return `${num(o.onTime)} من ${num(o.published)} منشورًا في موعده${o.graceMinutes ? ` (سماح ${num(o.graceMinutes)} دقيقة)` : ''}`
}

function SourcesTable({ data, platform }: { data: PeriodResultsAvailable; platform: Platform | null }) {
  const max = Math.max(1, ...data.bySource.map((r) => r.registrations))

  return (
    <section aria-labelledby="results-sources-title" className="min-w-0 rounded-2xl bg-white p-4 ring-1 ring-ink-100">
      <h2 id="results-sources-title" className="text-base font-black text-navy">حسب المنصة</h2>
      <div className="relative mt-3 overflow-x-auto">
        <table className="w-full min-w-[28rem] text-right text-[13px]" data-testid="results-sources">
          <caption className="sr-only">التسجيلات والحضور حسب منصة رابط التسجيل</caption>
          <thead className="text-ink-600">
            <tr>
              <th scope="col" className="px-2 py-2 font-black">المصدر</th>
              <th scope="col" className="px-2 py-2 font-black">المسجلون</th>
              <th scope="col" className="px-2 py-2 font-black">الحاضرون</th>
              <th scope="col" className="px-2 py-2 font-black">نسبة الحضور</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100 text-navy">
            {data.bySource.map((row) => (
              <tr key={row.source} data-testid={`results-source-${row.source}`} className={cn(row.kind !== 'platform' && 'bg-ink-50/50', row.source === platform && 'bg-brand-50')}>
                <th scope="row" className="px-2 py-2.5 font-black">
                  <PlatformName platform={row.source} label={row.label} />
                  <span aria-hidden="true" className="mt-1.5 block h-1.5 rounded-full bg-ink-100">
                    <span className="block h-1.5 rounded-full bg-brand-600" style={{ width: `${Math.round((row.registrations / max) * 100)}%` }} />
                  </span>
                </th>
                <td className="px-2 py-2.5 font-latin tabular-nums" dir="ltr">{num(row.registrations)}</td>
                <td className="px-2 py-2.5 font-latin tabular-nums" dir="ltr">{num(row.attendees)}</td>
                <td className="px-2 py-2.5 font-latin tabular-nums" dir="ltr">{formatRate(row.attendanceRate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function CampaignsTable({ data, onQuick }: { data: PeriodResultsAvailable; onQuick: (id: number) => void }) {
  const { shown, left, more, less, canLess, listRef, moreRef } = useShowMore(data.campaigns, { first: CAMPAIGNS_FIRST, step: CAMPAIGNS_FIRST })

  return (
    <section aria-labelledby="results-campaigns-title" className="min-w-0 rounded-2xl bg-white p-4 ring-1 ring-ink-100">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="results-campaigns-title" className="text-base font-black text-navy">مقارنة الحملات</h2>
        <p className="text-[13px] font-bold text-ink-600">
          {countLabel(data.campaignsCounted, NOUNS.campaign)} · {countLabel(data.programsCounted, NOUNS.program)} (كل برنامج مرة واحدة في الإجمالي)
        </p>
      </div>
      {data.campaigns.length === 0 ?
        <p className="mt-3 rounded-xl bg-ink-50 px-3 py-6 text-center text-[14px] font-bold text-ink-600">لا حملة يُحسب برنامجها في هذه الفترة.</p>
      : <>
          <div className="relative mt-3 overflow-x-auto">
            <table className="w-full min-w-[46rem] text-right text-[13px]" data-testid="results-campaigns">
              <caption className="sr-only">مقارنة الحملات في الفترة</caption>
              <thead className="text-ink-600">
                <tr>
                  <th scope="col" className="px-2 py-2 font-black">الحملة</th>
                  <th scope="col" className="px-2 py-2 font-black">البرنامج</th>
                  <th scope="col" className="px-2 py-2 font-black">القطع المنشورة</th>
                  <th scope="col" className="px-2 py-2 font-black">المسجلون</th>
                  <th scope="col" className="px-2 py-2 font-black">الحاضرون</th>
                  <th scope="col" className="px-2 py-2 font-black">نسبة الحضور</th>
                  <th scope="col" className="px-2 py-2 font-black">أفضل منصة</th>
                  <th scope="col" className="px-2 py-2"><span className="sr-only">عرض سريع</span></th>
                </tr>
              </thead>
              <tbody ref={listRef as RefObject<HTMLTableSectionElement>} className="divide-y divide-ink-100 text-navy">
                {shown.map((c, i) => (
                  <tr key={c.id} data-testid={`results-campaign-${c.id}`} data-more-row={i} className="align-top">
                    <th scope="row" className="px-2 py-2.5 font-black">{c.title || 'حملة بلا عنوان'}</th>
                    <td className="px-2 py-2.5">
                      {c.program ?
                        <>
                          <span className="font-bold">{c.program.title || '—'}</span>
                          <span className="mt-0.5 block text-[12px] font-bold text-ink-600">
                            {[PROGRAM_TYPE_LABELS[c.program.type] ?? '', formatProgramDay(c.program.startsAt)].filter(Boolean).join(' · ')}
                          </span>
                        </>
                      : '—'}
                    </td>
                    <td className="px-2 py-2.5 font-latin tabular-nums" dir="ltr">{num(c.pieces.published)} / {num(c.pieces.total)}</td>
                    <td className="px-2 py-2.5 font-latin tabular-nums" dir="ltr">{num(c.registrations)}</td>
                    <td className="px-2 py-2.5 font-latin tabular-nums" dir="ltr">{num(c.attendees)}</td>
                    <td className="px-2 py-2.5 font-latin tabular-nums" dir="ltr">{formatRate(c.attendanceRate)}</td>
                    <td className="px-2 py-2.5"><BestCell best={realBest(c.bestPlatform)} /></td>
                    <td className="px-2 py-2.5">
                      <button
                        type="button"
                        onClick={() => onQuick(c.id)}
                        aria-label={`عرض سريع: نتائج الحملة ${c.title}`}
                        className="inline-flex min-h-[36px] items-center whitespace-nowrap rounded-xl px-3 text-[13px] font-black text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50 emc-focus-ring"
                      >
                        عرض سريع
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ShowMore left={left} onMore={more} onLess={less} canLess={canLess} moreRef={moreRef} label="مقارنة الحملات" />
        </>
      }
      {data.notCounted.length > 0 && (
        <details className="mt-3 min-w-0 rounded-xl bg-ink-50 px-3 py-2 text-[13px] font-bold text-ink-600" data-testid="results-not-counted">
          <summary className="cursor-pointer py-1.5 leading-6 font-black text-navy">حملات لم تُحسب ({num(data.notCounted.length)})</summary>
          <ul className="mt-2 space-y-1">
            {data.notCounted.map((n) => (
              <li key={n.id} className="break-words">
                <span className="text-navy">{n.title || 'حملة بلا عنوان'}</span>: {NOT_COUNTED_LABELS[n.reason] ?? n.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

function Body({ data, platform, onQuick }: { data: PeriodResultsAvailable; platform: Platform | null; onQuick: (id: number) => void }) {
  const access = useOptionalPageAccess()
  const crossHref = programsCrossCheckHref(data)
  const showCross = crossHref && access?.canAccessPath(crossHref.split('?')[0]) === true
  const k = data.kpis
  const best = realBest(k.bestPlatform)

  return (
    <div className="min-w-0 space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="results-kpis">
        <Kpi
          testId="kpi-registrations"
          label="المسجلون"
          icon={<Users size={15} />}
          value={num(k.registrations)}
          sub={k.public && k.unknown ? `${num(k.fromPlatformLinks.registrations)} من روابط المنصات · ${num(k.public.registrations)} الرابط العام · ${num(k.unknown.registrations)} غير معروف` : platform ? `من رابط ${PLATFORM_LABELS[platform]} فقط` : undefined}
        />
        <Kpi testId="kpi-attendees" label="الحاضرون" icon={<UserCheck size={15} />} value={num(k.attendees)} />
        <Kpi
          testId="kpi-attendance-rate"
          label="نسبة الحضور"
          icon={<BarChart3 size={15} />}
          value={formatRate(k.attendanceRate)}
          sub={
            k.registrations === 0 ?
              data.filters.platform || data.filters.campaignId || data.filters.item ?
                'لا توجد تسجيلات تطابق التصفية في الفترة المحددة'
              : 'لا توجد تسجيلات في الفترة المحددة'
            : best ?
              <>
                الأعلى: <PlatformName platform={best.source} label={best.label} className="align-middle" /> {formatRate(best.attendanceRate)}
              </>
            : undefined
          }
        />
        <Kpi testId="kpi-on-time" label="النشر في موعده" icon={<CalendarClock size={15} />} value={formatRate(k.onTime.rate)} sub={onTimeSub(k.onTime)} />
      </div>

      {/* One column: the comparison has 8 columns and needs the full width; each table scrolls inside its own card on a phone. */}
      <div className="grid min-w-0 grid-cols-1 gap-4">
        <CampaignsTable data={data} onQuick={onQuick} />
        <SourcesTable data={data} platform={platform} />
      </div>

      <div role="note" className="flex gap-2 rounded-xl bg-brand-50 px-3 py-3 text-[13px] font-bold leading-relaxed text-ink-700 ring-1 ring-brand-100">
        <Info size={15} className="mt-1 shrink-0 text-brand-600" aria-hidden="true" />
        <div className="max-w-[70ch] space-y-1.5">
          <p>يُحسب البرنامج في الفترة إذا بدأ أحد لقاءاته فيها، ثم تُعرض أرقامه كاملة؛ الأرقام من المصدر نفسه الذي تقرأ منه «البرامج» و«الجودة».</p>
          {data.definitions.attendance_rate && <p>نسبة الحضور: {data.definitions.attendance_rate}</p>}
          {showCross && (
            <Link to={crossHref} className="inline-flex min-h-[36px] items-center rounded-md text-brand-700 underline-offset-2 hover:underline emc-focus-ring">
              مقارنة الإجمالي في «مؤشرات البرامج والمسارات»
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}

export default function MarketingResultsPage() {
  const uid = useId()
  const [params, setParams] = useSearchParams()
  const fallbackTz = useMemo(() => viewerTimezone(), [])
  const state = readPeriodState(params, fallbackTz)
  const invalid = rangeError(state.from, state.to)
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [quick, setQuick] = useState<number | null>(null)
  const [exporting, setExporting] = useState(false)
  const key = `${state.from ?? ''}|${state.to ?? ''}|${state.tz}|${state.campaign ?? ''}|${state.platform ?? ''}|${attempt}`
  const [seen, setSeen] = useState(key)
  if (seen !== key) {
    setSeen(key)
    setLoad({ status: 'loading' })
  }

  useEffect(() => {
    if (invalid) return
    const ctrl = new AbortController()
    fetchPeriodResults(periodQuery(state), ctrl.signal).then(
      (data) => !ctrl.signal.aborted && setLoad({ status: 'ready', data }),
      (e: unknown) => {
        if (ctrl.signal.aborted) return
        const err = toContentError(e)
        setLoad({ status: 'error', message: err.message, forbidden: err.status === 403 || err.code === 'RESULTS_FORBIDDEN' })
      },
    )

    return () => ctrl.abort()
    // `key` carries every input of the read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, invalid])

  useEffect(() => {
    const ctrl = new AbortController()
    fetchCampaigns({ per_page: 50 }, ctrl.signal).then(
      (res) => setCampaigns(res.data),
      () => undefined,
    )

    return () => ctrl.abort()
  }, [])

  const update = (patch: Partial<PeriodState>) => {
    const next = new URLSearchParams(params)
    const merged = { ...state, ...patch }
    for (const [k, v] of [['from', merged.from], ['to', merged.to], ['campaign', merged.campaign ? String(merged.campaign) : null], ['platform', merged.platform]] as const) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    next.set('tz', merged.tz)
    setParams(next, { replace: true, preventScrollReset: true })
  }

  const doExport = async () => {
    setExporting(true)
    try {
      const { blob, filename } = await exportPeriodResults(periodQuery(state))
      saveBlob(blob, filename)
    } catch (e) {
      errorToast(toContentError(e).message)
    } finally {
      setExporting(false)
    }
  }

  const data = load.status === 'ready' ? load.data : null
  const forbidden = load.status === 'error' && load.forbidden
  // The page's own `can` once read; while a filter change reloads, the last known flags (no tab flicker, no CSV flip).
  const given: ModuleCan | null | undefined = data ? data.can : load.status === 'error' ? undefined : null
  const can = useMarketingModuleCan(given)
  const mayExport = !forbidden && can?.resultsPage === true
  const platformOptions = useMemo<FilterOption[]>(() => PLATFORMS.map((p) => ({ value: p, label: PLATFORM_LABELS[p], render: <PlatformName platform={p} /> })), [])

  return (
    <DashboardPageShell
      title="نتائج الحملات"
      description="التسجيلات والحضور والنشر في موعده للحملات المرتبطة ببرامج."
      density="compact"
      tabs={<MarketingTabs can={can} />}
      actions={
        forbidden ? undefined : (
          <EmcButton size="sm" variant="secondary" leadingIcon={<Download size={15} aria-hidden="true" />} loading={exporting} disabled={Boolean(invalid) || !mayExport} onClick={() => void doExport()}>
            تصدير CSV
          </EmcButton>
        )
      }
    >
      {forbidden ? (
        <p role="alert" data-testid="results-forbidden" className="rounded-2xl bg-white px-4 py-8 text-center text-sm font-black text-ink-600 ring-1 ring-ink-100">
          {load.status === 'error' ? load.message : ''}
        </p>
      ) : (
      <div className="min-w-0 space-y-6">
        <form role="search" aria-label="تصفية النتائج" onSubmit={(e) => e.preventDefault()} className="rounded-2xl bg-white p-3 ring-1 ring-ink-100">
          <div className="grid grid-cols-2 items-end gap-2.5 lg:grid-cols-4">
            <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-from`}>
              من يوم
              <input id={`${uid}-from`} type="date" dir="ltr" className={inputClass} value={state.from ?? ''} max={state.to ?? undefined} onChange={(e) => update({ from: e.target.value || null })} />
            </label>
            <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-to`}>
              إلى يوم
              <input id={`${uid}-to`} type="date" dir="ltr" className={inputClass} value={state.to ?? ''} min={state.from ?? undefined} onChange={(e) => update({ to: e.target.value || null })} />
            </label>
            <CampaignFilter value={state.campaign} campaigns={campaigns} onChange={(campaign) => update({ campaign })} />
            <FilterSelect label="المنصة" allLabel="كل المنصات" value={state.platform} options={platformOptions} onChange={(v) => update({ platform: (v || null) as Platform | null })} />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5" role="group" aria-label="فترات جاهزة">
            {([['month', 'هذا الشهر'], ['30', 'آخر 30 يومًا'], ['90', 'آخر 90 يومًا']] as const).map(([k, label]) => (
              <button key={k} type="button" onClick={() => update(periodPreset(k, state.tz))} className="min-h-[36px] rounded-full bg-ink-50 px-3 text-[12px] font-black text-navy ring-1 ring-ink-100 hover:bg-brand-50 emc-focus-ring">
                {label}
              </button>
            ))}
            <button type="button" onClick={() => update({ from: null, to: null })} disabled={!state.from && !state.to} className="min-h-[36px] rounded-full bg-ink-50 px-3 text-[12px] font-black text-navy ring-1 ring-ink-100 hover:bg-brand-50 disabled:opacity-50 emc-focus-ring">
              كل الفترات
            </button>
            <span className="text-[12px] font-bold text-ink-600">الأيام بتوقيت {ZONE_LABELS[state.tz] ?? state.tz}.</span>
          </div>
          {invalid && <p role="alert" className="mt-2 text-[12px] font-black text-danger">{invalid}</p>}
        </form>

        {!invalid && load.status === 'loading' && (
          <div role="status" aria-label="جارٍ تحميل نتائج الحملات" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-ink-50 ring-1 ring-ink-100" />)}
          </div>
        )}
        {!invalid && load.status === 'error' && (
          <div role="alert" className="rounded-2xl bg-white p-6 text-center ring-1 ring-ink-100">
            <p className="text-sm font-black text-danger">{load.message}</p>
            <EmcButton className="mt-3" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
              <RotateCcw size={15} aria-hidden="true" />
              إعادة المحاولة
            </EmcButton>
          </div>
        )}
        {!invalid && data && !data.available && (
          <div className="space-y-3">
            <p role="note" data-testid="results-unavailable" className="rounded-2xl bg-ink-50 px-4 py-6 text-center text-[14px] font-bold leading-relaxed text-ink-600 ring-1 ring-ink-100">
              {data.message}
            </p>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi testId="kpi-on-time" label="النشر في موعده" icon={<CalendarClock size={15} />} value={formatRate(data.onTime.rate)} sub={onTimeSub(data.onTime)} />
            </div>
          </div>
        )}
        {!invalid && data && data.available && <Body data={data} platform={state.platform} onQuick={setQuick} />}
      </div>
      )}
      {quick !== null && <CampaignResultsDialog campaignId={quick} onClose={() => setQuick(null)} />}
    </DashboardPageShell>
  )
}
