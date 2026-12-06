import { useCallback, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { ChevronDown, RefreshCw } from 'lucide-react'
import { useNow } from '@/hooks/useNow'
import { fetchProgramPerformance, type ProgramPerformance } from '@/api/programsDashboardApi'
import { SUGGESTION_SOURCE_LABELS } from '@/api/programsSuggestionsOverviewApi'
import type { ProgramKind } from '@/api/programsAttendanceOverviewApi'
import EvaluationsSection from '@/components/programs/details/EvaluationsSection'
import ProgramsSuggestionImpact, { type SuggestionImpactExternalFilters } from '../ProgramsSuggestionImpact'
import type { ViewerZone } from '@/utils/programTime'
import { formatCount, formatRate } from '../attendanceOverviewFilters'
import { useKeyedLoad } from './dashboardLoad'
import { EmptyNote, KindPill, Panel, SectionError, SectionSkeleton, StaleNotice, StatePill, When, focusRing } from './dashboardUi'

/** URL key of the program shown in «الأداء والتسويق» (so a back navigation shows the same program). */
export const PERFORMANCE_PROGRAM_KEY = 'perf_program'

export type PerformanceOption = { id: number; title: string; kind: ProgramKind; lastFinished?: boolean }

function positiveInt(v: string | null): number | null {
  if (!v || !/^\d+$/.test(v)) return null
  const n = Number(v)
  return Number.isSafeInteger(n) && n > 0 ? n : null
}

function pct(n: number, total: number): string {
  return total > 0 ? `${Math.min(100, (n / total) * 100)}%` : '0%'
}

/** A closed-by-default explanation: one summary line, the long text only on demand (keeps the section short on a phone). */
function Disclosure({ summary, children, testId }: { summary: string; children: ReactNode; testId?: string }) {
  return (
    <details className="group rounded-xl border border-navy/8 bg-slate-50/70 px-3 py-2" data-testid={testId}>
      <summary className={`flex cursor-pointer list-none items-center justify-between gap-2 rounded-md text-[11px] font-black text-navy/75 [&::-webkit-details-marker]:hidden ${focusRing}`}>
        <span className="min-w-0">{summary}</span>
        <ChevronDown size={13} className="shrink-0 transition group-open:rotate-180" aria-hidden />
      </summary>
      <div className="mt-1.5 text-[11px] font-medium leading-5 text-navy/70">{children}</div>
    </details>
  )
}

/** An unconfirmed meeting: still to come («لم يُعقد بعد», neutral) or started/ended without an approved sheet. */
function UnconfirmedPill({ startsAt, now }: { startsAt: string | null; now: number }) {
  const start = startsAt ? Date.parse(startsAt) : Number.NaN
  if (Number.isFinite(start) && start > now) return <StatePill tone="slate" testId="meeting-upcoming">لم يُعقد بعد</StatePill>
  return <StatePill tone="amber" testId="meeting-pending">بانتظار حفظ الكشف</StatePill>
}

function CoursePerformance({ c, zone, now }: { c: NonNullable<ProgramPerformance['course']>; zone: ViewerZone; now: number }) {
  const max = Math.max(1, c.registered, ...c.meetings.map((m) => (m.present ?? 0) + (m.absent ?? 0) + (m.unmarked ?? 0)))

  return (
    <div className="space-y-4" data-testid="perf-course">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="المسجّلون المؤكَّدون" value={formatCount(c.registered)} />
        <Stat label="أشخاص فريدون في الدورة" value={formatCount(c.uniqueAttendees)} testId="perf-unique" />
        <Stat label="حضروا كل اللقاءات المؤكَّدة" value={formatCount(c.attendedAllConfirmed)} />
        <Stat label="لقاءات مؤكَّدة" value={`${formatCount(c.confirmedMeetings)} من ${formatCount(c.totalMeetings)}`} />
      </dl>
      <Disclosure summary="ما الفرق بين «الحاضرون في كل لقاء» و«أشخاص فريدون في الدورة»؟" testId="perf-explain">
        «الحاضرون في كل لقاء» يعدّ الحضور في ذلك اللقاء وحده، فالشخص الذي حضر ثلاثة لقاءات يُعدّ ثلاث مرات. أما «أشخاص فريدون في الدورة» فيعدّ كل شخص
        مرة واحدة إذا حضر لقاءً مؤكَّدًا واحدًا على الأقل.
      </Disclosure>
      {c.partial ? <StatePill tone="amber" testId="perf-partial">بيانات جزئية: كشوف بانتظار الحفظ لا تدخل في الأرقام</StatePill> : null}

      <div>
        <h3 className="mb-2 text-[12px] font-black text-navy">الحاضرون في كل لقاء</h3>
        {c.meetings.length === 0 ? (
          <p className="text-[12px] font-semibold text-navy/50">لا لقاءات.</p>
        ) : (
          <ul className="space-y-2" aria-label="الحضور لكل لقاء">
            {c.meetings.map((m) => (
              <li key={m.occurrenceId} className="space-y-1" data-testid={`perf-meeting-${m.occurrenceId}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-[12px] font-black text-navy">{m.title ?? `اللقاء ${m.sequence}`}</span>
                  {m.confirmed ? (
                    <span className="text-[11px] font-bold text-navy/70">
                      حاضر {formatCount(m.present ?? 0)} · غائب {formatCount(m.absent ?? 0)} · غير محدد {formatCount(m.unmarked ?? 0)}
                    </span>
                  ) : (
                    <UnconfirmedPill startsAt={m.startsAt} now={now} />
                  )}
                </div>
                <When start={m.startsAt} zone={zone} />
                {m.confirmed ? (
                  <span className="flex h-2.5 overflow-hidden rounded-full bg-navy/8" aria-hidden>
                    <span className="bg-emerald-500" style={{ width: pct(m.present ?? 0, max) }} />
                    <span className="bg-rose-500" style={{ width: pct(m.absent ?? 0, max) }} />
                    <span className="bg-slate-300" style={{ width: pct(m.unmarked ?? 0, max) }} />
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h3 className="mb-2 text-[12px] font-black text-navy">الاستمرار بين اللقاءات المؤكَّدة</h3>
        {c.retention.length === 0 ? (
          <p className="text-[12px] font-semibold text-navy/50">يظهر الاستمرار بعد اعتماد كشفين متتاليين على الأقل.</p>
        ) : (
          <ul className="space-y-1.5" aria-label="الاستمرار بين اللقاءات">
            {c.retention.map((r) => (
              <li key={r.occurrenceId} className="rounded-lg border border-navy/8 px-3 py-2 text-[12px] font-bold text-navy/80" data-testid={`retention-${r.occurrenceId}`}>
                اللقاء {formatCount(r.sequence)}:{' '}
                {r.base > 0
                  ? `عاد ${formatCount(r.retained)} من ${formatCount(r.base)} حضروا اللقاء المؤكَّد السابق (${formatRate(r.rate)})`
                  : 'لم يحضر أحد اللقاء المؤكَّد السابق، فلا نسبة'}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function Stat({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 px-2 py-2 text-center" data-testid={testId}>
      <dt className="text-[10px] font-bold leading-snug text-navy/55">{label}</dt>
      <dd className="text-[15px] font-black tabular-nums text-navy">{value}</dd>
    </div>
  )
}

function WorkshopPerformance({ w }: { w: NonNullable<ProgramPerformance['workshop']> }) {
  const s = w.suggestions
  const steps: { label: string; value: number; key: string }[] = [
    { key: 'seen', label: 'شاهد', value: s.seen },
    { key: 'engaged', label: 'نقر', value: s.engaged },
    { key: 'registered', label: 'أكمل التسجيل', value: s.registeredViaSuggestion },
    { key: 'joined', label: 'انضم', value: s.joinedAfter },
  ]
  const top = Math.max(1, ...steps.map((x) => x.value))
  const sourcesTotal = SUGGESTION_SOURCE_LABELS.reduce((sum, x) => sum + w.sources[x.key], 0)

  return (
    <div className="space-y-4" data-testid="perf-workshop">
      <dl className="grid grid-cols-3 gap-2">
        <Stat label="المسجّلون المؤكَّدون" value={formatCount(w.registered)} />
        <Stat label="حاضر تلقائيًا" value={formatCount(w.presentAuto)} />
        <Stat label="لم ينضم" value={formatCount(w.notJoined)} />
      </dl>
      <div>
        <h3 className="mb-2 text-[12px] font-black text-navy">مسار الاقتراح: شاهد ← نقر ← أكمل التسجيل ← انضم</h3>
        <ol className="space-y-1.5" aria-label="مسار الاقتراح">
          {steps.map((x) => (
            <li key={x.key} className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-2 text-[12px] font-bold text-navy/80" data-testid={`funnel-${x.key}`}>
              <span>{x.label}</span>
              <span className="h-2.5 overflow-hidden rounded-full bg-navy/8" aria-hidden>
                <span className="block h-full rounded-full bg-customBlue" style={{ width: pct(x.value, top) }} />
              </span>
              <span className="font-black tabular-nums text-navy">{formatCount(x.value)}</span>
            </li>
          ))}
        </ol>
        <p className="mt-2 text-[12px] font-bold text-amber-800" data-testid="funnel-pending">
          بانتظار الدفع أو الموافقة (خارج المسار): {formatCount(s.pendingViaSuggestion)}
        </p>
      </div>
      <div>
        <h3 className="mb-2 text-[12px] font-black text-navy">مصادر التسجيلات النشطة</h3>
        <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-5" aria-label="مصادر التسجيل">
          {SUGGESTION_SOURCE_LABELS.map((x) => (
            <li key={x.key} className="rounded-lg bg-slate-50 px-2 py-1.5 text-center" data-testid={`source-${x.key}`}>
              <span className="block text-[10px] font-bold text-navy/55">{x.label}</span>
              <span className="block text-[14px] font-black tabular-nums text-navy">{formatCount(w.sources[x.key])}</span>
              <span className="block text-[10px] font-semibold text-navy/45">{sourcesTotal > 0 ? formatRate((w.sources[x.key] / sourcesTotal) * 100) : '—'}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

export default function PerformanceSection({
  options,
  defaultId,
  zone,
  impactFilters,
}: {
  options: PerformanceOption[]
  /** The last finished program (summary), else the first option. */
  defaultId: number | null
  zone: ViewerZone
  impactFilters: SuggestionImpactExternalFilters
}) {
  const [searchParams, setSearchParams] = useSearchParams()
  const chosen = positiveInt(searchParams.get(PERFORMANCE_PROGRAM_KEY))
  const selectedId = chosen ?? defaultId ?? options[0]?.id ?? null
  const tz = zone.timezone
  // «لم يُعقد بعد» vs «بانتظار حفظ الكشف» for an unconfirmed meeting (refreshed each minute)
  const now = useNow(60_000)
  const load = useKeyedLoad(selectedId === null ? null : `${selectedId}|${tz}`, () => fetchProgramPerformance(selectedId ?? 0, tz))
  // never show another program's numbers while the chosen one loads
  const data = load.data !== null && load.data.program.courseId === selectedId ? load.data : null
  const allOptions = selectedId !== null && !options.some((o) => o.id === selectedId)
    ? [{ id: selectedId, title: data?.program.title ?? `برنامج #${selectedId}`, kind: data?.program.kind ?? 'course' }, ...options]
    : options
  const kind: ProgramKind | null = data?.program.kind ?? allOptions.find((o) => o.id === selectedId)?.kind ?? null

  const choose = useCallback(
    (id: number | null) => setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      if (id === null) next.delete(PERFORMANCE_PROGRAM_KEY)
      else next.set(PERFORMANCE_PROGRAM_KEY, String(id))
      return next
    }, { replace: true }),
    [setSearchParams],
  )

  return (
    <Panel
      id="pmd-performance"
      testId="pmd-performance"
      eyebrow="الأداء والتسويق"
      title="كيف أدّى برنامج بعينه؟"
      action={
        selectedId !== null ? (
          <button
            type="button"
            onClick={load.retry}
            disabled={load.loading}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-navy/10 px-3 py-1.5 text-[11px] font-black text-navy/75 hover:bg-slate-50 disabled:opacity-60 ${focusRing}`}
          >
            <RefreshCw size={12} className={load.loading ? 'animate-spin' : ''} aria-hidden /> تحديث
          </button>
        ) : null
      }
    >
      <div className="space-y-4">
        <label className="flex w-full min-w-0 flex-col gap-1 text-[11px] font-black text-navy/60 sm:max-w-md">
          البرنامج
          <select
            value={selectedId ?? ''}
            onChange={(e) => choose(e.target.value ? Number(e.target.value) : null)}
            className={`h-9 w-full min-w-0 rounded-lg border border-navy/12 bg-white px-2 text-[12px] font-bold text-navy ${focusRing}`}
            data-testid="perf-select"
          >
            {selectedId === null ? <option value="">اختر برنامجًا</option> : null}
            {allOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.lastFinished ? `آخر برنامج انتهى: ${o.title}` : o.title}
              </option>
            ))}
          </select>
        </label>

        {selectedId === null ? (
          <EmptyNote message="لا برنامج لعرض أدائه" hint="ستظهر هنا البرامج المطابقة للفلاتر حين توجد." />
        ) : data === null ? (
          load.failed ? <SectionError message="تعذّر تحميل أداء البرنامج." onRetry={load.retry} /> : <SectionSkeleton label="جارٍ تحميل أداء البرنامج" />
        ) : (
          <div className={`space-y-4 ${load.loading ? 'opacity-60' : ''}`} aria-busy={load.loading}>
            {load.failed ? <StaleNotice onRetry={load.retry} /> : null}
            <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-black text-navy">
              <KindPill kind={data.program.kind} /> {data.program.title}
            </p>
            {data.course ? <CoursePerformance c={data.course} zone={zone} now={now} /> : null}
            {data.workshop ? <WorkshopPerformance w={data.workshop} /> : null}
            {!data.course && !data.workshop ? <EmptyNote message="لا أرقام أداء لهذا البرنامج بعد" /> : null}
            {data.definitions.length > 0 ? (
              <Disclosure summary="كيف تُحسب هذه الأرقام" testId="perf-definitions">
                <ul className="space-y-1">
                  {data.definitions.map((d) => <li key={d.key}>{d.text}</li>)}
                </ul>
              </Disclosure>
            ) : null}
          </div>
        )}

        {/* evaluations: the program details' own section (responses, response rate with its denominator, per-question distribution) */}
        {selectedId !== null ? (
          <div className="border-t border-navy/6 pt-4">
            <h3 className="mb-2 text-[12px] font-black text-navy">التقييمات</h3>
            <EvaluationsSection key={selectedId} courseId={selectedId} kind={kind} timezone={tz} collapseHistory />
          </div>
        ) : null}

        <div className="border-t border-navy/6 pt-4">
          <ProgramsSuggestionImpact external={impactFilters} compact />
        </div>
      </div>
    </Panel>
  )
}
