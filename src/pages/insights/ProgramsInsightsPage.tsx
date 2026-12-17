import { useMemo } from 'react'
import {
  fetchProgramsInsightsRecords,
  fetchProgramsInsightsSummary,
  type InsightsFilters,
  type ItemRow,
  type ProgramsMetric,
  type ProgramsSummary,
  type RecordsPage,
  type RegistrationRow,
  type RequestRow,
} from '@/api/insightsApi'
import { EmptyNote } from '@/components/programs-manager/dashboard/dashboardUi'
import { resolveDashboardZone } from '@/components/programs-manager/dashboard/dashboardZone'
import { useAuth } from '@/contexts/AuthContext'
import InsightsFilterBar from './InsightsFilterBar'
import { BLOCK_MISSING, filtersKey, formatCount, formatRatio } from './insightsFormat'
import { Definitions, MetricTile, Panel, RecordsDialog, SourcesTable, SummaryGate } from './InsightsParts'
import { ItemRowsTable, RegistrationRowsTable, RequestRowsTable } from './InsightsRowTables'
import { useInsightsLoad } from './useInsightsLoad'
import { useInsightsUrl, type DrillState } from './useInsightsUrl'

const METRICS: readonly ProgramsMetric[] = ['programs', 'occupancy', 'workshop_requests', 'registrations']

export const PROGRAMS_INSIGHTS_FORBIDDEN = 'لا تملك صلاحية عرض «مؤشرات البرامج والمسارات». اطلب من مسؤول الوصول أو قائد إدارة البرامج والمسارات منحك الصلاحية.'

const STATE_LABELS: Record<string, string> = { upcoming: 'القادمة', in_progress: 'قيد التنفيذ', executed: 'المنفَّذة', unscheduled: 'غير المجدولة' }

const grid = 'grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5'

/**
 * The title of the row only when it is THIS item (the last good answer is kept while the next one loads, so after a change of `?item=`
 * the row may still be the previous program's): `course:ID` matches a workshop or course row, `learning_path:ID` a path row.
 */
function titleOf(item: string, row: ItemRow | undefined): string | null {
  if (!row) return null
  const [type, id] = item.split(':')
  const typeMatches = type === 'learning_path' ? row.type === 'path' : row.type === 'workshop' || row.type === 'course'

  return typeMatches && String(row.id) === id ? row.title : null
}

/** «برنامج محدد: ورشة …», or by its number when the title is not known (out of scope, still loading, refused). */
function itemLabel(item: string, title: string | null | undefined): string {
  const name = title?.trim()
  if (name) return `برنامج محدد: ${name}`
  const [type, id] = item.split(':')

  return `برنامج محدد: ${type === 'learning_path' ? 'المسار' : 'البرنامج'} رقم ${id}`
}

/** The drill-down window's title, from its keys and the summary's own labels. */
function drillTitle(drill: DrillState, summary: ProgramsSummary | null): string {
  const p = drill.params
  switch (drill.metric) {
    case 'programs':
      return p.state ? `البرامج ${STATE_LABELS[p.state] ?? ''}`.trim() : 'كل البرامج ضمن النطاق'
    case 'occupancy':
      return 'البرامج التي لها سعة معتمدة'
    case 'workshop_requests': {
      if (!p.stage) return 'كل طلبات الورش'
      const wr = summary?.workshop_requests
      const stage = [...(wr?.stages ?? []), wr?.rejected, wr?.final_approved].find((s) => s?.stage === p.stage)

      return `طلبات الورش: ${stage?.label ?? p.stage}`
    }
    case 'registrations': {
      const source = p.source ? summary?.sources?.find((s) => s.source === p.source)?.label ?? p.source : null
      const what = p.attended === '1' ? 'الحضور' : 'التسجيلات'

      return source ? `${what} من ${source}` : what
    }
    default:
      return 'السجلات'
  }
}

/**
 * `/dashboard/programs/insights` — «مؤشرات البرامج والمسارات». One filter bar in the URL; every number opens the rows behind it (the
 * records endpoint, paginated) with links only where the server says the viewer may open them. Access is the server's
 * (organizational_departments.programs_insights); a 403 shows the no-access state.
 */
export default function ProgramsInsightsPage() {
  const { user } = useAuth()
  const url = useInsightsUrl()
  // a link that brought its own zone (the «نتائج الحملة» cross-check) is read in that zone, so the same days give the same numbers
  const zone = useMemo(() => resolveDashboardZone(url.urlZone ?? user?.timezone ?? null), [url.urlZone, user?.timezone])
  const tz = zone.timezone
  const item = url.programItem
  const filters = useMemo<InsightsFilters>(() => (item ? { ...url.filters, item } : url.filters), [url.filters, item])
  const key = filtersKey(filters)

  const summary = useInsightsLoad(`${key}|${tz}`, () => fetchProgramsInsightsSummary(filters, tz))
  // the chip's name: that program's own row (no period, so it is found whenever it is in the dashboards' scope); the id otherwise
  const itemRow = useInsightsLoad<RecordsPage<ItemRow>>(item ? JSON.stringify(['item-title', item, tz]) : null, () =>
    fetchProgramsInsightsRecords<ItemRow>({ from: null, to: null, type: null, deliveryMode: null, requestStatus: null, item }, tz, 'programs', { per_page: '1' }, 1),
  )
  const scope = item ? { label: itemLabel(item, titleOf(item, itemRow.data?.data[0])), note: 'كل الأرقام لهذا البرنامج وحده، عدا طلبات الورش.', onRemove: url.closeItem } : undefined

  const drill = url.drill && (METRICS as readonly string[]).includes(url.drill.metric) ? url.drill : null
  const records = useInsightsLoad<RecordsPage<unknown>>(
    drill ? JSON.stringify([key, tz, drill.metric, drill.params, drill.page]) : null,
    () => fetchProgramsInsightsRecords(filters, tz, (drill as DrillState).metric as ProgramsMetric, (drill as DrillState).params, (drill as DrillState).page),
  )

  return (
    <div dir="rtl" className="min-w-0 space-y-4 text-right sm:space-y-5" data-testid="programs-insights-page">
      <header className="min-w-0">
        <p className="text-[10px] font-black tracking-[0.12em] text-customBlue">EMC · البرامج والمسارات</p>
        <h1 className="mt-1 text-xl font-black text-navy sm:text-2xl">مؤشرات البرامج والمسارات</h1>
        <p className="mt-1 text-[12px] font-semibold text-navy/55">اضغط أي رقم لعرض السجلات التي خلفه.</p>
      </header>

      <InsightsFilterBar
        filters={filters}
        zone={zone}
        onChange={url.setFilters}
        basisNote="تدخل البرامج الفترة بمواعيد إقامة لقاءاتها، وطلبات الورش بتاريخ تقديمها."
        scope={scope}
      />

      <SummaryGate load={summary} forbiddenMessage={PROGRAMS_INSIGHTS_FORBIDDEN}>
        {(s) => <SummaryBody s={s} open={url.openDrill} />}
      </SummaryGate>

      <RecordsDialog
        open={drill !== null}
        title={drill ? drillTitle(drill, summary.data) : ''}
        subtitle="بالفلاتر الحالية نفسها"
        load={records}
        onPage={url.setDrillPage}
        onClose={url.closeDrill}
        forbiddenMessage={PROGRAMS_INSIGHTS_FORBIDDEN}
      >
        {(rows) =>
          drill?.metric === 'workshop_requests' ? (
            <RequestRowsTable rows={rows as RequestRow[]} tz={tz} />
          ) : drill?.metric === 'registrations' ? (
            <RegistrationRowsTable rows={rows as RegistrationRow[]} />
          ) : (
            <ItemRowsTable rows={rows as ItemRow[]} tz={tz} />
          )
        }
      </RecordsDialog>
    </div>
  )
}

function SummaryBody({ s, open }: { s: ProgramsSummary; open: (metric: string, params?: Record<string, string>) => void }) {
  const p = s.programs
  const wr = s.workshop_requests
  const reg = s.registrations
  const occ = s.occupancy
  const byType = p?.by_type ?? {}
  const missing = <EmptyNote message={BLOCK_MISSING} />

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-5">
      <Panel
        id="pi-programs"
        eyebrow="البرامج"
        title="البرامج القادمة والمنفَّذة"
        testId="pi-programs"
        note={p ? `ورش ${formatCount(byType.workshop?.total ?? 0)} · دورات ${formatCount(byType.course?.total ?? 0)} · مسارات ${formatCount(byType.path?.total ?? 0)}` : undefined}
      >
        {!p ? missing : (
          <div className={grid}>
            <MetricTile label="كل البرامج" value={formatCount(p.total)} onOpen={() => open('programs')} testId="tile-programs-total" />
            <MetricTile label="القادمة" value={formatCount(p.upcoming)} onOpen={() => open('programs', { state: 'upcoming' })} testId="tile-programs-upcoming" />
            <MetricTile label="قيد التنفيذ" value={formatCount(p.in_progress)} onOpen={() => open('programs', { state: 'in_progress' })} testId="tile-programs-in_progress" />
            <MetricTile label="المنفَّذة" value={formatCount(p.executed)} onOpen={() => open('programs', { state: 'executed' })} testId="tile-programs-executed" />
            <MetricTile label="غير المجدولة" value={formatCount(p.unscheduled)} onOpen={() => open('programs', { state: 'unscheduled' })} testId="tile-programs-unscheduled" />
          </div>
        )}
      </Panel>

      <Panel id="pi-requests" eyebrow="طلبات الورش" title="طلبات الورش حسب المرحلة" testId="pi-requests" note="الطلبات المقدَّمة داخل الفترة بمرحلتها الحالية.">
        {!wr ? missing : !wr.applicable ? (
          <EmptyNote message="طلبات الورش لا تنطبق على فلتر الدورات أو المسارات" hint="اختر «الكل» أو «ورش» من نوع البرنامج لعرضها." />
        ) : (
          <div className="space-y-3">
            <div className={grid}>
              {wr.stages.map((st) => (
                <MetricTile
                  key={st.stage}
                  label={`${formatCount(st.step ?? 0)}. ${st.label}`}
                  value={formatCount(st.count)}
                  onOpen={() => open('workshop_requests', { stage: st.stage })}
                  testId={`tile-stage-${st.stage}`}
                />
              ))}
            </div>
            <div className={grid}>
              {wr.final_approved ? (
                <MetricTile label={wr.final_approved.label || 'معتمد نهائيًا'} value={formatCount(wr.final_approved.count)} onOpen={() => open('workshop_requests', { stage: 'final_approved' })} testId="tile-stage-final_approved" />
              ) : null}
              {wr.rejected ? (
                <MetricTile label={wr.rejected.label || 'مرفوض'} value={formatCount(wr.rejected.count)} onOpen={() => open('workshop_requests', { stage: 'rejected' })} testId="tile-stage-rejected" tone="attention" />
              ) : null}
              <MetricTile label="كل الطلبات" value={formatCount(wr.total)} onOpen={() => open('workshop_requests')} testId="tile-requests-total" />
            </div>
          </div>
        )}
      </Panel>

      <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
        <Panel id="pi-registrations" eyebrow="المشاركون" title="التسجيلات والحضور" testId="pi-registrations">
          {!reg ? missing : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <MetricTile label="التسجيلات" value={formatCount(reg.registrations)} onOpen={() => open('registrations')} testId="tile-registrations" />
              <MetricTile label="الحضور" value={formatCount(reg.attendees)} onOpen={() => open('registrations', { attended: '1' })} testId="tile-attendees" />
              <MetricTile label="نسبة الحضور" value={formatRatio(reg.attendance_rate)} testId="tile-attendance-rate" />
            </div>
          )}
        </Panel>

        <Panel id="pi-occupancy" eyebrow="المقاعد" title="إشغال المقاعد" testId="pi-occupancy" note="للبرامج التي لها سعة معتمدة فقط.">
          {!occ ? missing : occ.items_with_capacity === 0 ? (
            <EmptyNote message="لا توجد برامج بسعة معتمدة ضمن الفلاتر" />
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <MetricTile label="برامج لها سعة" value={formatCount(occ.items_with_capacity)} onOpen={() => open('occupancy')} testId="tile-occupancy-items" />
              <MetricTile label="نسبة الإشغال" value={formatRatio(occ.occupancy_rate)} testId="tile-occupancy-rate" />
              <MetricTile label="السعة" value={formatCount(occ.capacity)} />
              <MetricTile label="المسجّلون فيها" value={formatCount(occ.registrations)} />
            </div>
          )}
        </Panel>
      </div>

      <Panel id="pi-sources" eyebrow="التسويق" title="مصدر رابط التسجيل" testId="pi-sources" note="التسجيلات والحضور ونسبة الحضور لكل مصدر.">
        <SourcesTable
          sources={s.sources}
          onOpen={(source, attendedOnly) => open('registrations', attendedOnly ? { source, attended: '1' } : { source })}
        />
      </Panel>

      <Definitions definitions={s.definitions} />
    </div>
  )
}
