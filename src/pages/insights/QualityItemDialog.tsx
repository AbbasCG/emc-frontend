import axios from 'axios'
import type { ReactNode } from 'react'
import { fetchQualityInsightsItem, type InsightsType, type QualityItemDetail, type QuestionResult } from '@/api/insightsApi'
import LoadErrorState from '@/components/dashboard/LoadErrorState'
import { EmptyNote, SectionSkeleton } from '@/components/programs-manager/dashboard/dashboardUi'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import { describeLoadError } from '@/lib/describeLoadError'
import { BLOCK_MISSING, deliveryModeLabel, formatCount, formatHours, formatInstant, formatRatio } from './insightsFormat'
import { GuardedLink, ScrollTable, SourcesTable, td, th } from './InsightsParts'
import { useInsightsLoad } from './useInsightsLoad'

export const NO_EVALUATIONS = 'لا توجد تقييمات'
export const SUPPRESSED_QUESTION = 'عدد الردود أقل من الحد المسموح لعرضه'

function Section({ title, children, testId }: { title: string; children: ReactNode; testId: string }) {
  return (
    <section className="min-w-0 space-y-2" data-testid={testId} aria-label={title}>
      <h3 className="text-[13px] font-black text-navy">{title}</h3>
      {children}
    </section>
  )
}

function Stat({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 px-3 py-2">
      <dt className="text-[10px] font-black text-navy/50">{label}</dt>
      <dd className="text-[14px] font-black tabular-nums text-navy" data-testid={testId}>{value}</dd>
    </div>
  )
}

function questionValue(q: QuestionResult): string {
  if (q.type === 'rating') return q.avg === null || q.avg === undefined ? '—' : `${q.avg.toFixed(2)} من 5`
  if (q.type === 'boolean') return `نعم ${formatCount(q.yes ?? 0)} · لا ${formatCount(q.no ?? 0)}`
  if (q.type === 'choice') {
    const counts = Object.entries(q.counts ?? {})

    return counts.length === 0 ? '—' : counts.map(([option, n]) => `${option}: ${formatCount(n)}`).join(' · ')
  }

  return `${formatCount(q.answered ?? 0)} إجابة نصية`
}

/**
 * The per-program window of «مؤشرات الجودة» (items endpoint): the request's stage history and timing, registration sources, attendance,
 * evaluation results and the number of evaluators. No participant identity and no comment text reach it (the server's rule).
 */
export default function QualityItemDialog({
  item,
  tz,
  onClose,
}: {
  item: { type: InsightsType; id: number } | null
  tz: string
  onClose: () => void
}) {
  const load = useInsightsLoad<QualityItemDetail>(item ? `${item.type}:${item.id}` : null, () => fetchQualityInsightsItem((item as { type: InsightsType }).type, (item as { id: number }).id))
  const d = load.data && !load.loading && !load.error ? load.data : null
  const notFound = axios.isAxiosError(load.error) && load.error.response?.status === 404

  let body: ReactNode
  if (notFound) body = <EmptyNote message="هذا البرنامج غير موجود" hint="ربما حُذف أو تغيّر رابطه." />
  else if (load.error) body = <LoadErrorState error={describeLoadError(load.error)} onRetry={load.retry} />
  else if (!d) body = <SectionSkeleton label="جارٍ تحميل تفاصيل البرنامج" rows={4} />
  else body = <Detail d={d} tz={tz} />

  return (
    <CenteredDialog
      open={item !== null}
      onClose={onClose}
      eyebrow="تفاصيل البرنامج"
      title={d?.item.title ?? 'تفاصيل البرنامج'}
      subtitle={d ? `${d.item.type_label} · ${d.item.state_label} · ${deliveryModeLabel(d.item.delivery_mode)}` : undefined}
      size="lg"
      initialFocus="panel"
      scrollResetKey={item ? `${item.type}:${item.id}` : ''}
      testId="quality-item-dialog"
    >
      <div dir="rtl" className="min-w-0 space-y-5 text-right">{body}</div>
    </CenteredDialog>
  )
}

function Detail({ d, tz }: { d: QualityItemDetail; tz: string }) {
  const ev = d.evaluation
  const wr = d.workshop_request
  const att = d.attendance
  const missing = <EmptyNote message={BLOCK_MISSING} />

  return (
    <>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="البداية" value={formatInstant(d.item.starts_at, tz)} />
        <Stat label="النهاية" value={formatInstant(d.item.ends_at, tz)} />
        <Stat label="السعة" value={formatCount(d.occupancy?.capacity)} />
        <Stat label="نسبة الإشغال" value={formatRatio(d.occupancy?.occupancy_rate)} />
      </dl>
      <p className="text-[12px] font-semibold text-navy/60">
        <GuardedLink to={d.item.links?.program?.details_path} can={d.item.can_open_program} testId="item-program-link">
          فتح صفحة البرنامج
        </GuardedLink>
      </p>

      <Section title="مراحل الطلب وتوقيتها" testId="item-steps">
        {!wr ? (
          <p className="text-[12px] font-semibold text-navy/55">لا يوجد طلب ورشة مرتبط بهذا البرنامج.</p>
        ) : (
          <>
            <p className="text-[12px] font-semibold text-navy/65">
              <GuardedLink to={wr.links?.workshop_request?.path} can={wr.can_open_request} testId="item-request-link">
                {`طلب #${wr.id}`}
              </GuardedLink>
              {` · ${wr.stage_label} · قُدِّم ${formatInstant(wr.submitted_at, tz)}`}
            </p>
            {wr.steps.length === 0 ? (
              <p className="text-[12px] font-semibold text-navy/55">لا توجد مراحل مسجّلة بعد.</p>
            ) : (
              <ScrollTable label="مراحل الطلب" minWidth="min-w-[46rem]">
                <thead>
                  <tr>
                    <th scope="col" className={th}>المرحلة</th>
                    <th scope="col" className={th}>الحالة</th>
                    <th scope="col" className={th}>دخول المرحلة</th>
                    <th scope="col" className={th}>القرار</th>
                    <th scope="col" className={th}>المدة</th>
                    <th scope="col" className={th}>صاحب القرار</th>
                  </tr>
                </thead>
                <tbody>
                  {wr.steps.map((st, i) => (
                    <tr key={`${st.step}:${i}`}>
                      <th scope="row" className={`${td} font-black text-navy`}>{`${formatCount(st.step)}. ${st.step_label}`}</th>
                      <td className={td}>{st.status_label}</td>
                      <td className={`${td} whitespace-nowrap`}>{formatInstant(st.entered_at, tz)}</td>
                      <td className={`${td} whitespace-nowrap`}>{formatInstant(st.decided_at, tz)}</td>
                      <td className={`${td} whitespace-nowrap tabular-nums`}>{formatHours(st.duration_hours)}</td>
                      <td className={td}>{st.actor_name ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </ScrollTable>
            )}
          </>
        )}
      </Section>

      <Section title="مصادر التسجيل" testId="item-sources">
        {!d.registrations ? missing : <SourcesTable sources={d.registrations.sources} testId="item-sources-table" />}
      </Section>

      <Section title="الحضور" testId="item-attendance">
        {!att ? missing : (
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Stat label="التسجيلات" value={formatCount(att.registrations)} />
            <Stat label="الحضور" value={formatCount(att.attendees)} />
            <Stat label="نسبة الحضور" value={formatRatio(att.attendance_rate)} testId="item-attendance-rate" />
            <Stat label="لقاءات بدأت" value={formatCount(att.meetings_started)} />
            <Stat label="كشوف معتمدة" value={formatCount(att.sheets_approved)} />
            <Stat label="كشوف بانتظار الاعتماد" value={formatCount(att.sheets_pending)} />
          </dl>
        )}
      </Section>

      <Section title="نتائج التقييم" testId="item-evaluation">
        {!ev ? missing : (
        <>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="دعوات مرسلة" value={formatCount(ev.invitations_sent)} />
          <Stat label="عدد المقيّمين" value={formatCount(ev.evaluators)} testId="item-evaluators" />
          <Stat label="نسبة الاستجابة" value={formatRatio(ev.response_rate)} />
          <Stat label="متوسط التقييم" value={typeof ev.average_rating === 'number' ? `${ev.average_rating.toFixed(2)} من 5` : '—'} />
        </dl>
        {ev.responses === 0 ? (
          <EmptyNote message={NO_EVALUATIONS} />
        ) : ev.per_question.length > 0 ? (
          <ul className="space-y-1.5" data-testid="item-questions">
            {ev.per_question.map((q) => (
              <li key={q.key} className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-navy/6 px-3 py-2 text-[12px]" data-testid={`question-${q.key}`}>
                <span className="font-black text-navy">{q.label_ar}</span>
                {q.suppressed ? (
                  <span className="font-semibold text-navy/55">{SUPPRESSED_QUESTION}</span>
                ) : (
                  <span className="font-bold tabular-nums text-navy/75">
                    {questionValue(q)}
                    {q.answered !== undefined ? <span className="ms-2 text-navy/45">({formatCount(q.answered)} إجابة)</span> : null}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : null}
        {ev.legacy && (ev.legacy.count ?? 0) > 0 ? (
          <p className="text-[11px] font-semibold text-navy/55">
            تقييمات النظام السابق: {formatCount(ev.legacy.count)} بمتوسط {typeof ev.legacy.average_rating === 'number' ? ev.legacy.average_rating.toFixed(2) : '—'}
          </p>
        ) : null}
        </>
        )}
      </Section>
    </>
  )
}
