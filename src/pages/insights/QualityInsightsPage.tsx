import { useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import {
  downloadQualityInsightsCsv,
  EXPORT_FAILED,
  InsightsExportError,
  fetchQualityInsightsRecords,
  fetchQualityInsightsSummary,
  type ExportDataset,
  type ItemRow,
  type QualityMetric,
  type QualitySummary,
  type RecordsPage,
  type RequestRow,
  type StepRow,
  unknownSourceShare,
} from '@/api/insightsApi'
import { EmptyNote, focusRing } from '@/components/programs-manager/dashboard/dashboardUi'
import { resolveDashboardZone } from '@/components/programs-manager/dashboard/dashboardZone'
import { useAuth } from '@/contexts/AuthContext'
import { errorToast } from '@/lib/toast'
import InsightsFilterBar from './InsightsFilterBar'
import { BLOCK_MISSING, formatCount, formatHours, formatInstant, formatRatio, periodBasisLabel } from './insightsFormat'
import { formatRate } from '@/components/marketing/materialFormat'
import { CountButton, Definitions, GuardedLink, MetricTile, Panel, RecordsDialog, ScrollTable, SourcesTable, SummaryGate, td, th } from './InsightsParts'
import { ItemRowsTable, REASON_UNAVAILABLE, RequestRowsTable, StepRowsTable } from './InsightsRowTables'
import QualityItemDialog from './QualityItemDialog'
import { useInsightsLoad } from './useInsightsLoad'
import { useInsightsUrl, type DrillState } from './useInsightsUrl'

const METRICS: readonly QualityMetric[] = ['requests', 'pending', 'reviews', 'decisions', 'rejections', 'step_durations', 'cycle', 'executed_programs']

export const QUALITY_INSIGHTS_FORBIDDEN = 'لا تملك صلاحية عرض «مؤشرات الجودة». اطلب من مسؤول الوصول أو قائد إدارة الجودة والحوكمة منحك الصلاحية.'

const DECISION_LABELS: Record<string, string> = { approved: 'موافقة', rejected: 'رفض', acknowledged: 'تم الاطلاع', skipped: 'تجاوز تلقائي' }
const MISSING_LABELS: Record<string, string> = {
  attendance: 'برامج منفَّذة بلا حضور مثبت',
  sheets: 'برامج منفَّذة بكشوف حضور غير معتمدة',
  evaluation: 'برامج منفَّذة لم تُرسل فيها دعوات تقييم',
  responses: 'برامج منفَّذة بلا ردود تقييم',
}

const grid = 'grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4'

function stepLabel(summary: QualitySummary | null, step: string | undefined): string {
  if (!step) return ''
  const n = Number(step)

  return summary?.decisions?.by_step.find((r) => r.step === n)?.label ?? `المرحلة ${step}`
}

function drillTitle(drill: DrillState, s: QualitySummary | null): string {
  const p = drill.params
  switch (drill.metric) {
    case 'requests': {
      if (!p.stage) return 'كل الطلبات المقدَّمة'
      const st = s?.workshop_requests?.stages.find((x) => x.stage === p.stage)

      return `الطلبات: ${st?.label ?? p.stage}`
    }
    case 'pending':
      return p.step === '6' ? 'بانتظار المراجعة النهائية' : p.step === '1' ? 'بانتظار المراجعة الأولى' : 'بانتظار المراجعة'
    case 'reviews':
      return p.step ? `قرارات المراجعة: ${stepLabel(s, p.step)}` : 'قرارات المراجعة'
    case 'decisions':
      return `القرارات: ${stepLabel(s, p.step) || 'كل المراحل'}${p.decision ? ` — ${DECISION_LABELS[p.decision] ?? p.decision}` : ''}`
    case 'rejections':
      return p.step ? `قرارات الرفض: ${stepLabel(s, p.step)}` : 'قرارات الرفض'
    case 'step_durations':
      return `زمن مرحلة: ${stepLabel(s, p.step) || 'كل المراحل'}`
    case 'cycle':
      return 'الاعتمادات النهائية وزمن الدورة كاملة'
    case 'executed_programs':
      return p.missing ? (MISSING_LABELS[p.missing] ?? 'البرامج المنفَّذة') : 'البرامج المنفَّذة'
    default:
      return 'السجلات'
  }
}

/**
 * `/dashboard/quality/insights` — «مؤشرات الجودة». Pending reviews, review and stage times (on the decision date), approvals and
 * rejections with their latest reasons, full-cycle time, attendance and evaluation completeness; every number opens its rows, an executed
 * program opens its detail window, and «تصدير CSV» downloads the programs or the requests with the same filters. Access is the
 * server's (quality.insights); a 403 shows the no-access state.
 */
export default function QualityInsightsPage() {
  const { user } = useAuth()
  const zone = useMemo(() => resolveDashboardZone(user?.timezone ?? null), [user?.timezone])
  const tz = zone.timezone
  const url = useInsightsUrl()
  const { filters } = url
  const [dataset, setDataset] = useState<ExportDataset>('programs')
  const [exporting, setExporting] = useState(false)

  const summary = useInsightsLoad(`${url.filtersKey}|${tz}`, () => fetchQualityInsightsSummary(filters, tz))

  const drill = url.drill && (METRICS as readonly string[]).includes(url.drill.metric) ? url.drill : null
  const records = useInsightsLoad<RecordsPage<unknown>>(
    drill ? JSON.stringify([url.filtersKey, tz, drill.metric, drill.params, drill.page]) : null,
    () => fetchQualityInsightsRecords(filters, tz, (drill as DrillState).metric as QualityMetric, (drill as DrillState).params, (drill as DrillState).page),
  )

  const runExport = async () => {
    if (exporting) return
    setExporting(true)
    try {
      await downloadQualityInsightsCsv(filters, tz, dataset)
    } catch (e) {
      errorToast(e instanceof InsightsExportError ? e.message : EXPORT_FAILED)
    } finally {
      setExporting(false)
    }
  }

  const basis = summary.data?.period_basis

  return (
    <div dir="rtl" className="min-w-0 space-y-4 text-right sm:space-y-5" data-testid="quality-insights-page">
      <header className="flex min-w-0 flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-black tracking-[0.12em] text-customBlue">EMC · الجودة والحوكمة</p>
          <h1 className="mt-1 text-xl font-black text-navy sm:text-2xl">مؤشرات الجودة</h1>
          <p className="mt-1 text-[12px] font-semibold text-navy/55">اضغط أي رقم لعرض السجلات التي خلفه.</p>
        </div>
        <div className="flex w-full flex-wrap items-end gap-2 sm:w-auto" role="group" aria-label="التصدير">
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-[10px] font-black text-navy/55 sm:flex-none">
            بيانات التصدير
            <select
              value={dataset}
              onChange={(e) => setDataset(e.target.value === 'requests' ? 'requests' : 'programs')}
              className={`h-9 rounded-lg border border-navy/12 bg-white px-2 text-[12px] font-bold text-navy ${focusRing}`}
              data-testid="export-dataset"
            >
              <option value="programs">البرامج</option>
              <option value="requests">الطلبات</option>
            </select>
          </label>
          <button
            type="button"
            onClick={runExport}
            disabled={exporting}
            aria-busy={exporting}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy px-4 text-[12px] font-black text-white hover:bg-navy/90 disabled:opacity-60 ${focusRing}`}
            data-testid="export-csv"
          >
            <Download size={14} aria-hidden /> {exporting ? 'جارٍ التصدير…' : 'تصدير CSV'}
          </button>
        </div>
      </header>

      <InsightsFilterBar
        filters={filters}
        zone={zone}
        withStatus
        onChange={url.setFilters}
        basisNote={
          basis
            ? `الطلبات المعلّقة والمراحل حسب ${periodBasisLabel(basis.requests)}، وأزمنة المراجعة والقرارات حسب ${periodBasisLabel(basis.decisions)}، واكتمال البرامج حسب ${periodBasisLabel(basis.programs)}.`
            : undefined
        }
      />

      <SummaryGate load={summary} forbiddenMessage={QUALITY_INSIGHTS_FORBIDDEN}>
        {(s) => <SummaryBody s={s} tz={tz} open={url.openDrill} />}
      </SummaryGate>

      <RecordsDialog
        open={drill !== null}
        title={drill ? drillTitle(drill, summary.data) : ''}
        subtitle="بالفلاتر الحالية نفسها"
        load={records}
        onPage={url.setDrillPage}
        onClose={url.closeDrill}
        forbiddenMessage={QUALITY_INSIGHTS_FORBIDDEN}
      >
        {(rows) => {
          switch (drill?.metric) {
            case 'requests':
            case 'pending':
              return <RequestRowsTable rows={rows as RequestRow[]} tz={tz} withReason />
            case 'executed_programs':
              return <ItemRowsTable rows={rows as ItemRow[]} tz={tz} completeness onDetails={(r) => url.openItem(r.type, r.id)} />
            case 'rejections':
              return <StepRowsTable rows={rows as StepRow[]} tz={tz} withReason />
            case 'cycle':
              return <StepRowsTable rows={rows as StepRow[]} tz={tz} withCycle />
            default:
              return <StepRowsTable rows={rows as StepRow[]} tz={tz} />
          }
        }}
      </RecordsDialog>

      <QualityItemDialog item={url.item} tz={tz} onClose={url.closeItem} />
    </div>
  )
}

function SummaryBody({ s, tz, open }: { s: QualitySummary; tz: string; open: (metric: string, params?: Record<string, string>) => void }) {
  const att = s.completeness?.attendance ?? null
  const ev = s.completeness?.evaluation ?? null
  const unknown = unknownSourceShare(s)
  const durations = s.step_durations.filter((d) => (d.measured ?? 0) > 0)
  const decisionsBasis = periodBasisLabel(s.period_basis?.decisions)
  const pending = s.pending
  const decisions = s.decisions
  const rejections = s.rejections
  const missing = <EmptyNote message={BLOCK_MISSING} />

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-5">
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
        <Panel id="qi-pending" eyebrow="بانتظار المراجعة" title="طلبات تنتظر قرار الجودة" testId="qi-pending" note={`الطلبات المقدَّمة داخل الفترة (حسب ${periodBasisLabel(s.period_basis?.requests)}).`}>
          {!pending ? missing : (
            <div className="grid grid-cols-2 gap-2">
              <MetricTile
                label={`المراجعة الأولى${pending.first_review?.label ? ` (${pending.first_review.label})` : ''}`}
                value={formatCount(pending.first_review?.count)}
                onOpen={pending.first_review ? () => open('pending', { step: '1' }) : undefined}
                testId="tile-pending-first"
                tone={(pending.first_review?.count ?? 0) > 0 ? 'attention' : 'plain'}
              />
              <MetricTile
                label={`المراجعة النهائية${pending.final_review?.label ? ` (${pending.final_review.label})` : ''}`}
                value={formatCount(pending.final_review?.count)}
                onOpen={pending.final_review ? () => open('pending', { step: '6' }) : undefined}
                testId="tile-pending-final"
                tone={(pending.final_review?.count ?? 0) > 0 ? 'attention' : 'plain'}
              />
            </div>
          )}
        </Panel>

        <Panel id="qi-review-time" eyebrow="زمن المراجعة" title="متوسط ووسيط زمن المراجعة" testId="qi-review-time" note={`من دخول الطلب المرحلة حتى قرارها، للقرارات داخل الفترة حسب ${decisionsBasis}.`}>
          {s.review_time.length === 0 ? missing : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {s.review_time.map((r) => (
              <div key={r.step} className="min-w-0 rounded-xl border border-navy/8 bg-slate-50/70 p-3" data-testid={`review-time-${r.step}`}>
                <p className="text-[11px] font-black text-navy/60">{r.label}</p>
                <dl className="mt-2 grid grid-cols-2 gap-2 text-[12px]">
                  <div><dt className="text-[10px] font-black text-navy/45">المتوسط</dt><dd className="font-black tabular-nums text-navy" data-testid={`review-avg-${r.step}`}>{formatHours(r.avg_hours)}</dd></div>
                  <div><dt className="text-[10px] font-black text-navy/45">الوسيط</dt><dd className="font-black tabular-nums text-navy" data-testid={`review-median-${r.step}`}>{formatHours(r.median_hours)}</dd></div>
                </dl>
                <p className="mt-2 text-[11px] font-semibold text-navy/55">
                  القرارات:{' '}
                  {(r.decided ?? 0) > 0 ? <CountButton value={r.decided ?? 0} label={`قرارات ${r.label}`} onOpen={() => open('reviews', { step: String(r.step) })} testId={`review-decided-${r.step}`} /> : formatCount(r.decided ?? 0)}
                  {' '}· المقيسة: {formatCount(r.measured)}
                </p>
              </div>
            ))}
          </div>
          )}
        </Panel>
      </div>

      <Panel id="qi-decisions" eyebrow="القرارات" title="الموافقات والرفض" testId="qi-decisions" note={`قرارات المراحل داخل الفترة حسب ${decisionsBasis}.`}>
        {!decisions && !rejections ? missing : (
        <div className="space-y-3">
          <div className={grid}>
            <MetricTile label="موافقات الجودة" value={formatCount(decisions?.quality?.approved)} hint="المراجعة الأولى والنهائية" testId="tile-quality-approved" />
            <MetricTile label="رفض الجودة" value={formatCount(decisions?.quality?.rejected)} hint="المراجعة الأولى والنهائية" testId="tile-quality-rejected" />
            <MetricTile label="كل قرارات الرفض" value={formatCount(rejections?.total)} onOpen={rejections ? () => open('rejections') : undefined} testId="tile-rejections-total" />
          </div>
          {decisions && decisions.by_step.length > 0 ? (
          <ScrollTable label="القرارات حسب المرحلة" minWidth="min-w-[34rem]">
            <thead>
              <tr>
                <th scope="col" className={th}>المرحلة</th>
                {(['approved', 'rejected', 'acknowledged', 'skipped'] as const).map((k) => <th key={k} scope="col" className={th}>{DECISION_LABELS[k]}</th>)}
              </tr>
            </thead>
            <tbody>
              {decisions.by_step.map((row) => (
                <tr key={row.step}>
                  <th scope="row" className={`${td} font-black text-navy`}>{`${formatCount(row.step)}. ${row.label}`}</th>
                  {(['approved', 'rejected', 'acknowledged', 'skipped'] as const).map((k) => (
                    <td key={k} className={`${td} tabular-nums`}>
                      {(row[k] ?? 0) > 0 ? (
                        <CountButton value={row[k]} label={`${DECISION_LABELS[k]} — ${row.label}`} onOpen={() => open('decisions', { step: String(row.step), decision: k })} testId={`decision-${row.step}-${k}`} />
                      ) : formatCount(row[k])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </ScrollTable>
          ) : null}
        </div>
        )}
      </Panel>

      <Panel id="qi-rejections" eyebrow="الرفض" title="أحدث أسباب الرفض" testId="qi-rejections">
        {!rejections ? missing : rejections.latest.length === 0 ? (
          <EmptyNote message="لا توجد قرارات رفض في الفترة" />
        ) : (
          <ul className="space-y-2" data-testid="latest-rejections">
            {rejections.latest.map((r, i) => (
              <li key={`${r.workshop_request_id}:${r.step}:${i}`} className="min-w-0 rounded-xl border border-navy/8 px-3 py-2.5 text-[12px]" data-testid={`rejection-${r.workshop_request_id}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <GuardedLink to={r.links?.workshop_request?.path} can={r.can_open_request} testId={`rejection-link-${r.workshop_request_id}`}>
                    {`#${r.workshop_request_id}${r.program_name ? ` ${r.program_name}` : ''}`}
                  </GuardedLink>
                  <span className="font-semibold text-navy/55">{`${r.step_label} · ${formatInstant(r.decided_at, tz)}`}</span>
                </div>
                <p className="mt-1 break-words font-semibold leading-6 text-navy/75" data-testid={`rejection-reason-${r.workshop_request_id}`}>
                  {r.reason || REASON_UNAVAILABLE}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
        <Panel id="qi-durations" eyebrow="الأزمنة" title="الزمن بين المراحل" testId="qi-durations" note="من دخول كل مرحلة حتى قرارها؛ تظهر المراحل التي لها بيانات فقط.">
          {durations.length === 0 ? (
            <EmptyNote message="لا توجد قرارات مقيسة في الفترة" />
          ) : (
            <ScrollTable label="الزمن بين المراحل" minWidth="min-w-[28rem]">
              <thead>
                <tr>
                  <th scope="col" className={th}>المرحلة</th>
                  <th scope="col" className={th}>القرارات</th>
                  <th scope="col" className={th}>المتوسط</th>
                  <th scope="col" className={th}>الوسيط</th>
                </tr>
              </thead>
              <tbody>
                {durations.map((d) => (
                  <tr key={d.step} data-testid={`duration-${d.step}`}>
                    <th scope="row" className={`${td} font-black text-navy`}>{`${formatCount(d.step)}. ${d.label}`}</th>
                    <td className={`${td} tabular-nums`}><CountButton value={d.measured} label={`زمن ${d.label}`} onOpen={() => open('step_durations', { step: String(d.step) })} /></td>
                    <td className={`${td} whitespace-nowrap tabular-nums`}>{formatHours(d.avg_hours)}</td>
                    <td className={`${td} whitespace-nowrap tabular-nums`}>{formatHours(d.median_hours)}</td>
                  </tr>
                ))}
              </tbody>
            </ScrollTable>
          )}
        </Panel>

        <Panel id="qi-cycle" eyebrow="الدورة كاملة" title="من التقديم حتى الاعتماد النهائي" testId="qi-cycle" note={`للاعتمادات النهائية داخل الفترة حسب ${decisionsBasis}.`}>
          {!s.cycle ? missing : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <MetricTile label="اعتمادات نهائية" value={formatCount(s.cycle.final_approvals)} onOpen={() => open('cycle')} testId="tile-cycle-count" />
              <MetricTile label="المتوسط" value={formatHours(s.cycle.avg_hours)} testId="tile-cycle-avg" />
              <MetricTile label="الوسيط" value={formatHours(s.cycle.median_hours)} testId="tile-cycle-median" />
            </div>
          )}
        </Panel>
      </div>

      <Panel id="qi-stages" eyebrow="الطلبات" title="الطلبات حسب المرحلة" testId="qi-stages" note={`الطلبات المقدَّمة داخل الفترة (حسب ${periodBasisLabel(s.period_basis?.requests)}).`}>
        {!s.workshop_requests ? missing : !s.workshop_requests.applicable ? (
          <EmptyNote message="طلبات الورش لا تنطبق على فلتر الدورات أو المسارات" />
        ) : (
          <div className={grid}>
            {s.workshop_requests.stages.map((st) => (
              <MetricTile key={st.stage} label={st.label} value={formatCount(st.count)} onOpen={() => open('requests', { stage: st.stage })} testId={`tile-request-${st.stage}`} tone={st.stage === 'rejected' ? 'attention' : 'plain'} />
            ))}
            <MetricTile label="كل الطلبات" value={formatCount(s.workshop_requests.total)} onOpen={() => open('requests')} testId="tile-requests-all" />
          </div>
        )}
      </Panel>

      <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
        <Panel id="qi-attendance" eyebrow="اكتمال الحضور" title="اكتمال الحضور في البرامج المنفَّذة" testId="qi-attendance" note={`البرامج المنفَّذة ضمن الفترة (حسب ${periodBasisLabel(s.period_basis?.programs)}).`}>
          {!att ? missing : (
          <div className="grid grid-cols-2 gap-2">
            <MetricTile label="برامج منفَّذة" value={formatCount(att.programs_executed)} onOpen={() => open('executed_programs')} testId="tile-executed" />
            <MetricTile label="بلا حضور مثبت" value={formatCount(att.without_attendance)} onOpen={() => open('executed_programs', { missing: 'attendance' })} testId="tile-missing-attendance" tone={(att.without_attendance ?? 0) > 0 ? 'attention' : 'plain'} />
            <MetricTile label="نسبة البرامج ذات الحضور" value={formatRatio(att.rate)} testId="tile-attendance-coverage" />
            <MetricTile label="نسبة الحضور" value={formatRatio(att.attendance_rate)} hint={`${formatCount(att.attendees)} من ${formatCount(att.registrations)}`} testId="tile-attendance-rate" />
            <MetricTile label="كشوف معتمدة" value={formatRatio(att.sheet_rate)} hint={`${formatCount(att.sheets_approved)} من ${formatCount(att.meetings_started)} لقاء`} testId="tile-sheet-rate" />
            <MetricTile label="بكشوف غير معتمدة" value={formatCount(att.programs_with_pending_sheets)} onOpen={() => open('executed_programs', { missing: 'sheets' })} testId="tile-missing-sheets" />
          </div>
          )}
        </Panel>

        <Panel id="qi-evaluation" eyebrow="اكتمال التقييم" title="اكتمال التقييم في البرامج المنفَّذة" testId="qi-evaluation" note="عدد المقيّمين = عدد الردود المستلمة.">
          {!ev ? missing : (
          <div className="grid grid-cols-2 gap-2">
            <MetricTile label="بدعوات تقييم" value={formatCount(ev.with_evaluation)} hint={`التغطية ${formatRatio(ev.coverage_rate)}`} testId="tile-with-evaluation" />
            <MetricTile label="بلا دعوات تقييم" value={formatCount(ev.without_evaluation)} onOpen={() => open('executed_programs', { missing: 'evaluation' })} testId="tile-missing-evaluation" tone={(ev.without_evaluation ?? 0) > 0 ? 'attention' : 'plain'} />
            <MetricTile label="بلا ردود" value={formatCount(ev.without_responses)} onOpen={() => open('executed_programs', { missing: 'responses' })} testId="tile-missing-responses" />
            <MetricTile label="عدد المقيّمين" value={formatCount(ev.evaluators)} hint={`من ${formatCount(ev.invitations_sent)} دعوة`} testId="tile-evaluators" />
            <MetricTile label="نسبة الاستجابة" value={formatRatio(ev.response_rate)} testId="tile-response-rate" />
          </div>
          )}
        </Panel>
      </div>

      {(s.registrations || s.sources.length > 0) && (
        <Panel id="qi-sources" eyebrow="التسويق" title="التسجيلات والحضور حسب المصدر" testId="qi-sources" note={`البرامج ضمن الفترة (حسب ${periodBasisLabel(s.period_basis?.programs)})؛ المصادر نفسها التي يعرضها قسم الإعلام والتسويق.`}>
          <p className="mb-3 text-[12px] font-bold text-ink-500" data-testid="qi-sources-scope">
            يُحسب هنا كل برنامج في الفترة، لا البرامج المرتبطة بحملات فقط؛ لذلك قد يختلف الإجمالي عن «نتائج الحملات».
          </p>
          {s.registrations && (
            <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
              <MetricTile label="التسجيلات" value={formatCount(s.registrations.registrations)} testId="tile-source-registrations" />
              <MetricTile label="الحضور" value={formatCount(s.registrations.attendees)} testId="tile-source-attendees" />
              <MetricTile label="نسبة الحضور" value={formatRate(s.registrations.attendance_rate)} testId="tile-source-rate" />
              {unknown && (
                <MetricTile
                  label="تسجيلات بلا مصدر"
                  value={formatCount(unknown.count)}
                  hint={`${formatRate(unknown.share)} من كل التسجيلات`}
                  testId="tile-source-unknown"
                  tone={unknown.count > 0 ? 'attention' : 'plain'}
                />
              )}
            </div>
          )}
          {s.sources.length > 0 ? <SourcesTable sources={s.sources} testId="qi-sources-table" rate={formatRate} /> : missing}
        </Panel>
      )}

      <Definitions definitions={s.definitions} />
    </div>
  )
}
