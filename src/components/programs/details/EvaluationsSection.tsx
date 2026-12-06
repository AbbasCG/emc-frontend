import { useCallback } from 'react'
import { fetchAdminProgramEvaluations, type EvaluationComment, type EvaluationQuestionResult, type EvaluationResults } from '@/api/programAdminApi'
import { useFetch } from '@/hooks/useFetch'
import { StatTile, SectionState } from './detailsUi'
import { formatCount, formatPercent, nlDate } from './detailsFormat'
import EvaluationControlCard from './EvaluationControlCard'
import type { ProgramKind } from '@/api/programJourneyApi'
import { formatInZone } from '@/utils/userTimezone'

function Bar({ label, count, total, tone = 'bg-customBlue' }: { label: string; count: number; total: number; tone?: string }) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0

  return (
    <div className="flex items-center gap-2.5 text-[12px] font-bold text-deepBlue/80" role="img" aria-label={`${label}: ${count}`}>
      <span className="w-20 shrink-0 truncate sm:w-28">{label}</span>
      <span className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100">
        <span className={`block h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
      </span>
      <span className="w-14 shrink-0 text-left font-mono text-[11px] tabular-nums" dir="ltr">
        {formatCount(count)} · {pct}%
      </span>
    </div>
  )
}

/** The note that stands in for the comments while there are too few responses for them to be shown. */
function hiddenCommentsNote(data: EvaluationResults): string {
  const min = data.commentsMinResponses
  const count = data.commentsTotal > 0 ? ` (عدد التعليقات: ${formatCount(data.commentsTotal)})` : ''

  return `تظهر التعليقات بعد وصول ${min !== null ? formatCount(min) : 'عدد كافٍ من'} ردود على الأقل، حفاظًا على خصوصية المشاركين${count}.`
}

/** A comment's day: the Amsterdam date as before, or — with `timezone` (dashboard) — day name + date in that zone. */
function commentDate(iso: string, timezone: string | null): string {
  if (!timezone) return nlDate(iso)
  const m = formatInZone(iso, timezone)

  return m ? `${m.dayName} ${m.dateLabel}` : nlDate(iso)
}

function QuestionCard({ q, comments, hiddenNote, timezone }: { q: EvaluationQuestionResult; comments: EvaluationComment[]; hiddenNote?: string | null; timezone: string | null }) {
  const ratingTotal = q.distribution.reduce((s, d) => s + d.count, 0)
  const choiceTotal = q.choices.reduce((s, c) => s + c.count, 0)

  return (
    <article className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4" data-testid={`question-${q.key}`}>
      <h3 className="text-[13px] font-black leading-snug text-deepBlue">{q.label}</h3>

      {q.type === 'rating' ? (
        <>
          <p className="text-[12px] font-bold text-deepBlue/60">
            المتوسط{' '}
            <span className="font-mono text-xl font-black tabular-nums text-customBlue" data-testid={`avg-${q.key}`}>
              {q.average === null ? '—' : q.average.toFixed(1)}
            </span>{' '}
            من 5 · <span className="font-mono tabular-nums">{formatCount(ratingTotal)}</span> تقييم
          </p>
          <div className="space-y-1.5">
            {[...q.distribution].reverse().map((d) => (
              <Bar key={d.value} label={`${d.value} ${d.value === 1 ? 'نجمة' : 'نجوم'}`} count={d.count} total={ratingTotal} tone="bg-customOrange" />
            ))}
          </div>
        </>
      ) : null}

      {q.type === 'choice' ? (
        q.choices.length === 0 ? (
          <p className="text-[12px] font-semibold text-deepBlue/45">لا إجابات بعد.</p>
        ) : (
          <div className="space-y-1.5">
            {q.choices.map((c) => (
              <Bar key={c.label} label={c.label} count={c.count} total={choiceTotal} />
            ))}
          </div>
        )
      ) : null}

      {q.type === 'boolean' ? (
        <div className="space-y-1.5">
          <Bar label="نعم" count={q.yes} total={q.yes + q.no} tone="bg-emerald-500" />
          <Bar label="لا" count={q.no} total={q.yes + q.no} tone="bg-rose-400" />
        </div>
      ) : null}

      {q.type === 'text' ? (
        hiddenNote ? (
          <p className="text-[12px] font-semibold text-deepBlue/55" data-testid={`comments-hidden-${q.key}`}>{hiddenNote}</p>
        ) : comments.length === 0 ? (
          <p className="text-[12px] font-semibold text-deepBlue/45">لا تعليقات بعد.</p>
        ) : (
          <ul className="space-y-2" aria-label={q.label}>
            {comments.map((c, i) => (
              <li key={`${c.key}-${i}`} className="rounded-xl bg-slate-50 px-3 py-2 text-[12px] font-semibold leading-relaxed text-deepBlue/85">
                <p className="whitespace-pre-line break-words">{c.text}</p>
                {c.submittedAt ? <p className="mt-1 text-[10px] font-semibold text-deepBlue/40" data-testid="comment-date">{commentDate(c.submittedAt, timezone)}</p> : null}
              </li>
            ))}
          </ul>
        )
      ) : null}
    </article>
  )
}

/** Comments whose question is not in the results (a retired question) still show, under their own heading. */
function orphanComments(data: EvaluationResults): EvaluationComment[] {
  const textKeys = new Set(data.perQuestion.filter((q) => q.type === 'text').map((q) => q.key))

  return data.comments.filter((c) => !textKeys.has(c.key))
}

/**
 * «التقييمات»: the control of this program's evaluation (state, validity, history, actions), then how many were invited and answered and
 * the results per question. Comments carry no names. Pausing, expiry and cancelling never hide the results.
 */
export default function EvaluationsSection({
  courseId,
  kind,
  timezone = null,
  collapseHistory = false,
}: {
  courseId: number
  kind?: ProgramKind | null
  /** Show the times in this zone (programs manager dashboard); absent = Amsterdam, as on the details page. */
  timezone?: string | null
  /** Keep the control card's «سجل التغييرات» closed until opened (dashboard). */
  collapseHistory?: boolean
}) {
  const { data, loading, error, refetch } = useFetch(() => fetchAdminProgramEvaluations(courseId), [courseId])
  const retry = useCallback(() => void refetch(), [refetch])
  const empty = !data || (data.responses === 0 && data.perQuestion.every((q) => q.type === 'text' || q.average === null))

  return (
    <div className="space-y-4" data-testid="evaluations-section">
      <EvaluationControlCard courseId={courseId} kind={kind} timezone={timezone} collapseHistory={collapseHistory} />
      <SectionState
        loading={loading}
        error={error != null}
        empty={!data || (data.invited === 0 && data.responses === 0)}
        emptyTitle="لم تُرسل دعوات التقييم بعد"
        emptyHint="تُرسل الدعوات تلقائيًا بعد نصف ساعة من النهاية: في الورشة لمن انضم عبر EMC، وفي الدورة لمن سُجّل حاضرًا في لقاء واحد على الأقل بعد حفظ كشوف الحضور وتأكيدها."
        errorTitle="تعذّر تحميل التقييمات"
        onRetry={retry}
      >
        {data ? (
          <>
            <div className="grid grid-cols-3 gap-2.5">
              <StatTile label="المدعوّون" value={formatCount(data.invited)} />
              <StatTile label="الردود" value={formatCount(data.responses)} tone="green" />
              <StatTile label="نسبة الاستجابة" value={formatPercent(data.responseRate)} tone="blue" />
            </div>
            {data.templateVersion !== null ? <p className="text-[11px] font-semibold text-deepBlue/45">نسخة الأسئلة: {data.templateVersion}</p> : null}

            {empty ? (
              <p className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-[13px] font-bold text-deepBlue/55" data-testid="no-responses">
                لا توجد ردود بعد. تظهر النتائج هنا فور وصول أول رد.
              </p>
            ) : (
              <div className="grid gap-3 lg:grid-cols-2">
                {data.perQuestion.map((q) => (
                  <QuestionCard key={q.key} q={q} comments={q.type === 'text' ? data.comments.filter((c) => c.key === q.key) : []} hiddenNote={q.type === 'text' && data.commentsHidden ? hiddenCommentsNote(data) : null} timezone={timezone} />
                ))}
                {orphanComments(data).length > 0 ? (
                  <article className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-4 lg:col-span-2">
                    <h3 className="text-[13px] font-black text-deepBlue">تعليقات أخرى</h3>
                    <ul className="space-y-2">
                      {orphanComments(data).map((c, i) => (
                        <li key={i} className="rounded-xl bg-slate-50 px-3 py-2 text-[12px] font-semibold text-deepBlue/85">
                          {c.text}
                        </li>
                      ))}
                    </ul>
                  </article>
                ) : null}
              </div>
            )}
          </>
        ) : null}
      </SectionState>
    </div>
  )
}
