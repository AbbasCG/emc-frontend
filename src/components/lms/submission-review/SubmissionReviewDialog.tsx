import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { AlertCircle, CalendarClock, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, FileText, Loader2, RotateCcw, Star } from 'lucide-react'
import ConfirmDialog from '@/components/feedback/ConfirmDialog'
import { CenteredModal } from '@/components/ui/CenteredModal'
import type { ReviewPayload } from '@/api/instructorApi'
import type { SubmissionDetail } from '@/types/lms'
import { formatDateTime } from '@/utils/dateTime'
import { isLateSubmission, parseScoreInput, scoreView } from '@/utils/submissionReview'
import LmsStatusBadge from '../LmsStatusBadge'
import SubmissionAttachments, { AttachmentsHeading } from './SubmissionAttachments'

type Props = {
  submission: SubmissionDetail | null
  /** The full record is still on its way: the grading form waits for it (it carries the saved notes). */
  detailLoading: boolean
  detailFailed: boolean
  onRetryDetail: () => void
  /** Neighbours in the CURRENT results, for the arrows and «حفظ والانتقال للتالي». */
  position: { index: number; total: number } | null
  prevId: number | null
  nextId: number | null
  onOpenOther: (id: number) => void
  /** Saves the grade; rejects when it did not save (the window then stays on this submission). */
  onSave: (payload: ReviewPayload) => Promise<void>
  onClose: () => void
  returnFocusTo?: () => HTMLElement | null
}

type FormState = { score: string; feedback: string; status: ReviewPayload['status'] }

function formFrom(s: SubmissionDetail): FormState {
  return {
    score: s.score != null ? String(s.score) : '',
    feedback: s.feedback ?? '',
    status: s.status === 'needs_revision' ? 'needs_revision' : 'reviewed',
  }
}

const CARD = 'rounded-2xl border border-detail-line bg-white shadow-[0_1px_2px_rgba(12,42,75,0.04)]'

function Card({ title, icon: Icon, children, testId }: { title: ReactNode; icon: typeof FileText; children: ReactNode; testId?: string }) {
  return (
    <section data-testid={testId} className={`${CARD} p-4 sm:p-5`}>
      <h3 className="mb-3 flex items-center gap-2 text-[14px] font-black text-deepBlue">
        <Icon className="h-[18px] w-[18px] text-customBlue" aria-hidden />
        {title}
      </h3>
      {children}
    </section>
  )
}

function lateByText(due: string, sent: string): string {
  const mins = Math.max(1, Math.round((Date.parse(sent) - Date.parse(due)) / 60000))
  if (mins < 60) return `${mins} دقيقة`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} ساعة`
  const days = Math.round(hours / 24)

  return days === 1 ? 'يوم' : `${days} أيام`
}

/**
 * The review window: a wide, centered dialog (no side drawer). The student's answer and files come first; on a wide screen the
 * grade and notes sit beside them, on a phone everything stacks. One natural scroll for the whole content (a slim scrollbar is drawn and the body is a keyboard stop, so it can be scrolled with the mouse or the arrow / Page keys;
 * no scrolling box inside another), with the save and close actions pinned below it so they stay reachable at any zoom.
 *
 * The grading rules are unchanged: a score above the assignment's maximum is refused, a blank score is recorded as 0 when the
 * work is marked reviewed, and a request for a new submission without a score keeps the grade as it was.
 */
export default function SubmissionReviewDialog({
  submission,
  detailLoading,
  detailFailed,
  onRetryDetail,
  position,
  prevId,
  nextId,
  onOpenOther,
  onSave,
  onClose,
  returnFocusTo,
}: Props) {
  const [form, setForm] = useState<FormState>({ score: '', feedback: '', status: 'reviewed' })
  const [baseline, setBaseline] = useState<FormState | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [pendingNav, setPendingNav] = useState<number | null>(null)
  const savingRef = useRef(false)
  const scoreRef = useRef<HTMLInputElement>(null)

  // Hydrate the form whenever the reviewed submission, or its saved values, change (react.dev "adjusting state when a prop changes").
  const [seen, setSeen] = useState<string | null>(null)
  const key = submission ? `${submission.id}|${detailLoading ? 'loading' : 'ready'}|${submission.score ?? ''}|${submission.feedback ?? ''}|${submission.status}` : null
  if (key !== seen) {
    setSeen(key)
    if (submission) {
      const f = formFrom(submission)
      setForm(f)
      setBaseline(f)
      setError('')
    } else {
      setBaseline(null)
    }
  }

  const dirty = baseline != null && !detailLoading && (form.score !== baseline.score || form.feedback !== baseline.feedback || form.status !== baseline.status)

  // A closed tab or a reload would lose the unsaved grade: the browser asks first.
  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)

    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  // Keyboard users start each submission at the grade box: when its record is ready (a new submission, or the one after
  // «حفظ والانتقال»), and again after a save if the focus was dropped because the controls were disabled meanwhile.
  const readyId = submission && !detailLoading && !detailFailed ? submission.id : null
  useEffect(() => {
    if (readyId == null) return
    const t = window.setTimeout(() => {
      // Never pull the focus away from a field the reviewer already chose (the notes box, a status radio) in the first moments.
      const active = document.activeElement
      if (active instanceof HTMLElement && active !== scoreRef.current && active.matches('input, textarea, select')) return
      scoreRef.current?.focus({ preventScroll: true })
    }, 30)

    return () => window.clearTimeout(t)
  }, [readyId])
  useEffect(() => {
    if (saving || readyId == null) return
    if (document.activeElement === document.body) scoreRef.current?.focus({ preventScroll: true })
  }, [saving, readyId])

  if (!submission) return null

  const max = submission.max_score ?? submission.assignment?.max_score ?? null
  const dueDate = submission.assignment?.due_date ?? submission.due_date ?? null
  const late = isLateSubmission(dueDate, submission.submitted_at)
  const current = scoreView(submission.score, max)
  const canEdit = !detailLoading && !detailFailed
  const attachments = submission.attachments ?? (submission.file_url ? [{ id: 'legacy' as const, name: 'الملف المرفق', size: null, mime: null, download_url: submission.file_url }] : [])

  async function save(thenNext: boolean) {
    if (savingRef.current || !submission) return
    setError('')
    const parsed = parseScoreInput(form.score)
    if (Number.isNaN(parsed)) {
      setError('أدخل درجة صالحة (أرقامًا فقط).')

      return
    }
    if (parsed != null && max != null && parsed > max) {
      setError(`الدرجة لا يمكن أن تتجاوز ${max}.`)

      return
    }
    // Neighbour decided NOW: once this one is saved its status changes and it may drop out of a filtered list.
    const target = thenNext ? nextId : null
    savingRef.current = true
    setSaving(true)
    try {
      await onSave({
        // A blank score is a zero for reviewed work (as before); for a request to resubmit it means "no grade yet" and is not sent.
        ...(parsed != null ? { score: parsed } : form.status === 'reviewed' ? { score: 0 } : {}),
        feedback: form.feedback.trim() || undefined,
        status: form.status,
      })
    } catch {
      setError('تعذّر حفظ التقييم. لم يُحفظ شيء، حاول مرة أخرى.')

      return
    } finally {
      savingRef.current = false
      setSaving(false)
    }
    if (target != null) onOpenOther(target)
  }

  function navigate(id: number | null) {
    if (id == null || saving) return
    if (dirty) setPendingNav(id)
    else onOpenOther(id)
  }

  function onFieldKey(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      void save(false)
    }
  }

  const inputCls =
    'w-full rounded-xl border border-detail-line bg-white px-3.5 py-2.5 text-[14px] font-semibold text-deepBlue outline-none transition placeholder:font-medium placeholder:text-slate-400 focus:border-customBlue focus:ring-2 focus:ring-customBlue/20 disabled:bg-slate-50 disabled:text-slate-400'

  return (
    <>
      <CenteredModal
        open
        onClose={onClose}
        size="xl"
        testId="submission-review-dialog"
        busy={saving}
        dirty={dirty}
        returnFocusTo={returnFocusTo}
        bodyClassName="emc-scroll"
        bodyFocusable
        scrollResetKey={submission.id}
        title={submission.student_name}
        subtitle={
          <span dir="auto">
            {submission.assignment_title || 'واجب'}
            {submission.course_name ? ` · ${submission.course_name}` : ''}
          </span>
        }
        headerExtra={
          <div className="flex flex-wrap items-center gap-2">
            <LmsStatusBadge status={submission.status} kind="submission" />
            {late ?
              <span data-testid="late-badge" className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-black text-rose-700 ring-1 ring-rose-100">
                <CalendarClock className="h-3.5 w-3.5" aria-hidden />
                متأخر{dueDate && submission.submitted_at ? ` ${lateByText(dueDate, submission.submitted_at)}` : ''}
              </span>
            : null}
            <span className="text-[12px] font-semibold text-slate-500">
              سُلِّم: <span className="tabular-nums">{submission.submitted_at ? formatDateTime(submission.submitted_at) : '—'}</span>
            </span>
            {position ?
              <div className="mr-auto flex items-center gap-1" role="group" aria-label="التنقل بين التسليمات">
                <button type="button" onClick={() => navigate(prevId)} disabled={prevId == null || saving} aria-label="التسليم السابق" className="grid h-9 w-9 place-items-center rounded-lg border border-detail-line text-deepBlue transition hover:bg-slate-50 disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40">
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </button>
                <span className="min-w-14 text-center text-[12px] font-black tabular-nums text-deepBlue/70" data-testid="review-position">
                  {position.index} / {position.total}
                </span>
                <button type="button" onClick={() => navigate(nextId)} disabled={nextId == null || saving} aria-label="التسليم التالي" className="grid h-9 w-9 place-items-center rounded-lg border border-detail-line text-deepBlue transition hover:bg-slate-50 disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40">
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                </button>
              </div>
            : null}
          </div>
        }
        footer={(requestClose) => (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <p aria-live="polite" className="min-h-4 text-[12px] font-bold text-amber-700 sm:ml-auto">
              {dirty ? 'لديك تغييرات لم تُحفظ.' : ''}
            </p>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
              <button type="button" onClick={requestClose} disabled={saving} className="h-11 rounded-xl border border-detail-line bg-white px-5 text-[13px] font-black text-deepBlue transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/30 disabled:opacity-50">
                إغلاق
              </button>
              <button type="button" data-testid="save-review" onClick={() => void save(false)} disabled={!canEdit || saving} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-customOrange px-6 text-[13px] font-black text-white shadow-sm transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customOrange/50 disabled:opacity-55">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                {saving ? 'جارٍ الحفظ…' : 'حفظ التقييم'}
              </button>
              {nextId != null ?
                <button type="button" data-testid="save-and-next" onClick={() => void save(true)} disabled={!canEdit || saving} className="order-first col-span-2 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-customBlue px-6 text-[13px] font-black text-white shadow-sm transition hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40 disabled:opacity-55 sm:order-none sm:col-span-1">
                  حفظ والانتقال للتالي
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                </button>
              : null}
            </div>
          </div>
        )}
      >
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-4">
            <Card title="إجابة الطالب" icon={FileText} testId="student-answer">
              {detailLoading ?
                <div className="space-y-2" aria-busy="true">
                  <div className="h-4 w-11/12 animate-pulse rounded bg-slate-100" />
                  <div className="h-4 w-9/12 animate-pulse rounded bg-slate-100" />
                  <div className="h-4 w-10/12 animate-pulse rounded bg-slate-100" />
                </div>
              : detailFailed ?
                <p className="text-[13px] font-bold text-rose-700">تعذّر تحميل نص الإجابة كاملًا. أعد المحاولة من لوحة التقييم.</p>
              : (submission.body_text ?? '').trim() ?
                <p dir="auto" className="whitespace-pre-wrap break-words text-[15px] font-medium leading-8 text-deepBlue/90">
                  {submission.body_text}
                </p>
              : <p className="text-[13px] font-semibold text-slate-500">لم يكتب الطالب نصًا مع هذا التسليم.</p>}
            </Card>

            <Card title={<AttachmentsHeading count={attachments.length} />} icon={FileText} testId="student-attachments">
              <SubmissionAttachments submissionId={submission.id} attachments={attachments} />
            </Card>
          </div>

          <aside className="min-w-0 space-y-4 lg:sticky lg:top-0 lg:self-start">
            <Card title="التقييم" icon={Star} testId="grading-panel">
              {detailFailed ?
                <div role="alert" className="space-y-3 rounded-xl bg-rose-50 p-3 text-[13px] font-bold text-rose-800">
                  <p className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4" aria-hidden />
                    تعذّر تحميل تفاصيل التسليم.
                  </p>
                  <button type="button" onClick={onRetryDetail} className="h-10 rounded-lg bg-white px-4 text-[12px] font-black text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50">
                    إعادة المحاولة
                  </button>
                </div>
              : (
                <div className="space-y-4">
                  <label className="block">
                    <span className="mb-1.5 flex items-baseline justify-between gap-2 text-[12px] font-black text-deepBlue">
                      <span>الدرجة</span>
                      {max != null ? <span dir="ltr" className="text-[12px] font-bold tabular-nums text-slate-500">من {max}</span> : null}
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      dir="ltr"
                      ref={scoreRef}
                      data-testid="score-input"
                      value={form.score}
                      disabled={!canEdit || saving}
                      onChange={(e) => setForm((f) => ({ ...f, score: e.target.value }))}
                      onKeyDown={onFieldKey}
                      placeholder="0"
                      className={`${inputCls} text-start tabular-nums`}
                    />
                    <span className="mt-1.5 block text-[11px] font-semibold leading-5 text-slate-500">
                      {form.status === 'reviewed'
                        ? 'إن تركتها فارغة تُسجَّل الدرجة 0.'
                        : current.state === 'ungraded'
                          ? 'يمكنك طلب إعادة التسليم دون درجة.'
                          // A blank box sends no score, so the server keeps the saved grade: say it plainly.
                          : <span data-testid="grade-not-cleared-hint">حذف الرقم لا يمسح الدرجة المحفوظة؛ لتغييرها أدخل درجة جديدة.</span>}
                      {current.state !== 'ungraded' ? <span> الدرجة المحفوظة: <bdi dir="ltr" className="font-black tabular-nums">{current.text}</bdi>.</span> : null}
                      {form.status === 'needs_revision' && current.state !== 'ungraded' ?
                        <span data-testid="grade-kept-note"> تبقى هذه الدرجة كما هي حتى يعيد الطالب التسليم، وعندها تُمسح وتُحفظ في سجل المحاولات.</span>
                      : null}
                    </span>
                  </label>

                  <fieldset>
                    <legend className="mb-1.5 text-[12px] font-black text-deepBlue">حالة المراجعة</legend>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { value: 'reviewed', label: 'تمت المراجعة', icon: CheckCircle2 },
                          { value: 'needs_revision', label: 'إعادة التسليم', icon: RotateCcw },
                        ] as const
                      ).map(({ value, label, icon: Icon }) => (
                        <label
                          key={value}
                          className={`flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2 text-[12px] font-black transition focus-within:ring-2 focus-within:ring-customBlue/40 ${
                            form.status === value ? 'border-customBlue bg-customBlue/[0.07] text-customBlue' : 'border-detail-line bg-white text-slate-600 hover:border-customBlue/40'
                          } ${!canEdit || saving ? 'pointer-events-none opacity-60' : ''}`}
                        >
                          <input type="radio" name="review-status" value={value} checked={form.status === value} onChange={() => setForm((f) => ({ ...f, status: value }))} className="sr-only" />
                          <Icon className="h-4 w-4" aria-hidden />
                          {label}
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  <label className="block">
                    <span className="mb-1.5 block text-[12px] font-black text-deepBlue">ملاحظات المدرب</span>
                    <textarea
                      rows={5}
                      data-testid="feedback-input"
                      value={form.feedback}
                      disabled={!canEdit || saving}
                      onChange={(e) => setForm((f) => ({ ...f, feedback: e.target.value }))}
                      onKeyDown={onFieldKey}
                      placeholder="اكتب ملاحظاتك للطالب…"
                      className={`${inputCls} resize-y leading-7`}
                    />
                  </label>

                  {error ?
                    <p role="alert" className="flex items-start gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-[12px] font-bold text-rose-700">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                      {error}
                    </p>
                  : null}
                </div>
              )}
            </Card>

            <Card title="تفاصيل الواجب" icon={ClipboardList}>
              <dl className="space-y-2 text-[13px]">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="font-bold text-slate-500">الموعد النهائي</dt>
                  <dd className="font-black tabular-nums text-deepBlue">{dueDate ? formatDateTime(dueDate) : 'غير محدد'}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="font-bold text-slate-500">الدرجة القصوى</dt>
                  <dd className="font-black tabular-nums text-deepBlue">{max != null ? max : 'غير محددة'}</dd>
                </div>
                {submission.resubmitted_at ?
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="font-bold text-slate-500">أُعيد تسليمه</dt>
                    <dd className="font-black tabular-nums text-deepBlue">{formatDateTime(submission.resubmitted_at)}</dd>
                  </div>
                : null}
                {submission.learning_path?.title ?
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="font-bold text-slate-500">المسار</dt>
                    <dd className="font-black text-deepBlue">{submission.learning_path.title}</dd>
                  </div>
                : null}
              </dl>
            </Card>
          </aside>
        </div>
      </CenteredModal>

      <ConfirmDialog
        open={pendingNav != null}
        title="تجاهل التقييم غير المحفوظ؟"
        description="لديك درجة أو ملاحظات لم تُحفظ لهذا التسليم. إن انتقلت الآن ستضيع."
        confirmLabel="تجاهل وانتقال"
        cancelLabel="البقاء هنا"
        variant="danger"
        onConfirm={() => {
          const id = pendingNav
          setPendingNav(null)
          if (id != null) onOpenOther(id)
        }}
        onCancel={() => setPendingNav(null)}
      />
    </>
  )
}
