import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Ban, CalendarClock, Clock, History, Loader2, PauseCircle, PlayCircle, RefreshCw, RotateCcw } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import {
  EvaluationControlError,
  TRANSITION_NOT_ALLOWED_AR,
  cancelEvaluation,
  fetchEvaluationControl,
  openEvaluation,
  pauseEvaluation,
  reopenEvaluation,
  updateEvaluationValidity,
  type EvaluationControl,
  type EvaluationControlAction,
  type EvaluationControlHistoryEntry,
  type EvaluationControlResult,
  type EvaluationValidityMode,
  type ValidityInput,
  type ValiditySnapshot,
} from '@/api/programEvaluationControlApi'
import type { ProgramKind } from '@/api/programJourneyApi'
import { useFetch } from '@/hooks/useFetch'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { amsterdamWallClockParts, amsterdamWallClockToUtc } from '@/utils/amsterdamTime'
import { cn } from '@/lib/utils'
import { formatCount, nlStamp } from './detailsFormat'
import { EFFECTIVE_STATE_AR, NL_SUFFIX, VALIDITY_AR, endsAtText, sendingRule, statusLabel, validityPreview, waitingReasonText, zonedWithSuffix } from './evaluationControlCopy'

// ---------------------------------------------------------------------------------------------------------------------------------
// Copy
// ---------------------------------------------------------------------------------------------------------------------------------

const ACTION_AR: Record<EvaluationControlAction, string> = {
  open: 'فتح التقييم',
  pause: 'إيقاف مؤقت',
  reopen: 'إعادة فتح',
  validity: 'تعديل الصلاحية',
  cancel: 'إلغاء التقييم',
}

const HISTORY_ACTION_AR: Record<string, string> = { ...ACTION_AR, auto_open: 'فُتح تلقائيًا مع أول دعوة' }

const ACTION_DONE_AR: Record<EvaluationControlAction, string> = {
  open: 'فُتح التقييم. تُرسل الدعوات في موعدها المتفق عليه.',
  pause: 'أُوقف التقييم مؤقتًا. الروابط المرسلة لا تقبل إجابات حتى إعادة الفتح.',
  reopen: 'أُعيد فتح التقييم.',
  validity: 'حُفظت الصلاحية الجديدة.',
  cancel: 'أُلغي التقييم نهائيًا. الإجابات المستلمة وتقاريرها محفوظة.',
}

export const STILL_EXPIRED_AR = 'أُعيد فتح التقييم، لكن موعد انتهائه قد مضى، فالروابط لا تزال لا تقبل إجابات. لتمديده استخدم «تعديل الصلاحية».'
export const PRESETS_COUNT_NOTE_AR = 'تُحسب المدد الجاهزة من أول فتح فعلي للتقييم'
export const REOPEN_HINT_AR = 'إعادة الفتح لا تمدّد موعد الانتهاء.'
export const OPEN_HINT_AR = 'الفتح لا يرسل الدعوات قبل موعدها المتفق عليه.'

function stateExplanation(c: EvaluationControl): string {
  switch (c.effectiveState) {
    case 'scheduled_waiting':
      return c.status === 'open' ? 'فُتح التقييم، وتُرسل الدعوات في موعدها المتفق عليه.' : 'لم يُفتح التقييم بعد. تُرسل الدعوات تلقائيًا في موعدها المتفق عليه.'
    case 'open':
      return 'الروابط المرسلة تعمل، وتُرسل الدعوات الجديدة في موعدها.'
    case 'paused':
      return 'الروابط المرسلة لا تقبل إجابات الآن، ولا تُرسل دعوات جديدة حتى إعادة الفتح.'
    case 'expired':
      return 'انتهت صلاحية التقييم: الروابط لا تقبل إجابات ولا تُرسل دعوات جديدة. للتمديد استخدم «تعديل الصلاحية».'
    case 'cancelled':
      return 'أُلغي التقييم نهائيًا: كل الروابط المرسلة متوقفة. الإجابات والتقارير المستلمة محفوظة.'
  }
}

function validityText(v: ValiditySnapshot | null, timezone?: string | null): string {
  if (!v || !v.mode) return '—'
  if (v.mode === 'custom') return v.customExpiresAt ? `${VALIDITY_AR.custom} (${timezone ? zonedWithSuffix(v.customExpiresAt, timezone) : nlStamp(v.customExpiresAt)})` : VALIDITY_AR.custom

  return VALIDITY_AR[v.mode]
}

/** The detail lines of one history entry: the validity change only for `validity`; for the other actions the status change, plus the new end when the entry carries one (the first opening fixes it). */
function historyDetail(h: EvaluationControlHistoryEntry, timezone?: string | null): string[] {
  if (h.action === 'validity') {
    return h.oldValidity || h.newValidity ? [`الصلاحية: من ${validityText(h.oldValidity, timezone)} إلى ${validityText(h.newValidity, timezone)}`] : []
  }
  const lines: string[] = []
  if (h.fromStatus && h.toStatus && h.fromStatus !== h.toStatus) lines.push(`الحالة: من ${statusLabel(h.fromStatus)} إلى ${statusLabel(h.toStatus)}`)
  if (h.newValidity?.expiresAt) lines.push(`ينتهي في ${zonedWithSuffix(h.newValidity.expiresAt, timezone)}`)

  return lines
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Validity editor
// ---------------------------------------------------------------------------------------------------------------------------------

function ValidityEditor({
  id,
  control,
  busy,
  serverError,
  onSave,
  onClose,
}: {
  id: string
  control: EvaluationControl
  busy: boolean
  serverError: string | null
  onSave: (input: ValidityInput) => void
  onClose: () => void
}) {
  const initial = amsterdamWallClockParts(control.customExpiresAt)
  const [mode, setMode] = useState<EvaluationValidityMode>(control.validityMode)
  const [date, setDate] = useState(initial?.date ?? '')
  const [time, setTime] = useState(initial?.time ?? '')
  const [localError, setLocalError] = useState<string | null>(null)
  const local = date && time ? `${date}T${time}` : ''
  const preview = validityPreview(mode, control.firstOpenedAt, local)
  const errorText = localError ?? serverError
  const errorId = `${id}-error`

  function save() {
    if (mode !== 'custom') {
      setLocalError(null)
      onSave({ mode })

      return
    }
    if (!date || !time) return setLocalError('اختر التاريخ والوقت بتوقيت هولندا.')
    const at = amsterdamWallClockToUtc(local)
    if (!at) return setLocalError('هذا الوقت غير موجود بتوقيت هولندا (يوم تغيير الساعة). اختر وقتًا آخر.')
    if (at.getTime() <= Date.now()) return setLocalError('اختر موعدًا في المستقبل.')
    setLocalError(null)
    onSave({ mode: 'custom', customExpiresAtLocal: local })
  }

  return (
    <div id={id} className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4" data-testid="validity-editor">
      <fieldset className="space-y-2" disabled={busy}>
        <legend className="text-[13px] font-black text-deepBlue">مدة صلاحية روابط التقييم</legend>
        <p className="text-[11px] font-semibold leading-5 text-deepBlue/60" data-testid="validity-note">{PRESETS_COUNT_NOTE_AR}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {(['7d', '30d', 'custom', 'none'] as const).map((m) => (
            <label
              key={m}
              className={cn(
                'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border bg-white px-3 text-[12px] font-black text-deepBlue transition',
                mode === m ? 'border-customBlue ring-2 ring-customBlue/20' : 'border-slate-200 hover:bg-slate-50',
              )}
            >
              <input
                type="radio"
                name={`${id}-mode`}
                value={m}
                checked={mode === m}
                onChange={() => {
                  setMode(m)
                  setLocalError(null)
                }}
                className="h-4 w-4 accent-customBlue"
                data-testid={`validity-mode-${m}`}
              />
              {VALIDITY_AR[m]}
            </label>
          ))}
        </div>

        {mode === 'custom' ? (
          <div className="grid gap-2 sm:grid-cols-2" data-testid="validity-custom">
            <label className="grid gap-1 text-[11px] font-black text-deepBlue/70">
              التاريخ ({NL_SUFFIX})
              <input
                type="date"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value)
                  setLocalError(null)
                }}
                dir="ltr"
                aria-invalid={Boolean(errorText)}
                aria-describedby={errorText ? errorId : undefined}
                className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-right font-mono text-[13px] font-bold text-deepBlue outline-none focus:border-customBlue focus:ring-2 focus:ring-customBlue/20"
                data-testid="validity-date"
              />
            </label>
            <label className="grid gap-1 text-[11px] font-black text-deepBlue/70">
              الوقت ({NL_SUFFIX}، 24 ساعة)
              <input
                type="time"
                step={60}
                value={time}
                onChange={(e) => {
                  setTime(e.target.value.slice(0, 5))
                  setLocalError(null)
                }}
                dir="ltr"
                aria-invalid={Boolean(errorText)}
                aria-describedby={errorText ? errorId : undefined}
                className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-right font-mono text-[13px] font-bold text-deepBlue outline-none focus:border-customBlue focus:ring-2 focus:ring-customBlue/20"
                data-testid="validity-time"
              />
            </label>
          </div>
        ) : null}
      </fieldset>

      {preview ? (
        <p className={cn('text-[12px] font-bold leading-6', preview.past ? 'text-amber-800' : 'text-deepBlue/75')} data-testid="validity-preview">
          {mode === 'none' || (mode !== 'custom' && !control.firstOpenedAt) ? preview.text : `ينتهي في: ${preview.text}`}
          {preview.past ? <span className="ms-1">(هذا الموعد مضى، فسيصبح التقييم منتهيًا.)</span> : null}
        </p>
      ) : null}

      {errorText ? (
        <p id={errorId} role="alert" className="flex items-start gap-1.5 text-[12px] font-bold text-red-700" data-testid="validity-error">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          {errorText}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-customBlue px-4 text-[12px] font-black text-white transition hover:brightness-105 disabled:opacity-60"
          data-testid="validity-save"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
          حفظ الصلاحية
        </button>
        <button type="button" onClick={onClose} disabled={busy} className="min-h-10 rounded-xl border border-slate-200 bg-white px-4 text-[12px] font-black text-deepBlue/75 transition hover:bg-slate-50 disabled:opacity-60">
          تراجع
        </button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Cancel dialog
// ---------------------------------------------------------------------------------------------------------------------------------

function CancelDialog({ busy, error, onConfirm, onClose }: { busy: boolean; error: string | null; onConfirm: () => void; onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null)
  const [understood, setUnderstood] = useState(false)
  const titleId = useId()
  const bodyId = useId()
  useFocusTrap(panelRef, { active: true, onEscape: () => (busy ? undefined : onClose()) })

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/50 p-3 sm:items-center sm:p-6" dir="rtl" data-testid="cancel-overlay">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        className="max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 text-right shadow-xl outline-none sm:p-6"
        data-testid="cancel-dialog"
      >
        <div className="flex items-center gap-2.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-rose-50 text-rose-600 ring-1 ring-rose-100">
            <Ban className="h-5 w-5" aria-hidden />
          </span>
          <h2 id={titleId} className="text-[15px] font-black text-deepBlue">إلغاء التقييم نهائيًا</h2>
        </div>
        <ul id={bodyId} className="mt-4 list-disc space-y-1.5 ps-5 text-[12px] font-semibold leading-6 text-deepBlue/80">
          <li>الإلغاء نهائي ولا يمكن التراجع عنه.</li>
          <li>كل روابط التقييم المرسلة تتوقف عن العمل فورًا، ولن تُرسل دعوات جديدة.</li>
          <li>الإجابات المستلمة وتقاريرها تبقى محفوظة كما هي.</li>
        </ul>
        <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-[12px] font-black text-deepBlue">
          <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} disabled={busy} className="h-4 w-4 accent-rose-600" data-testid="cancel-understood" />
          أفهم أن الإلغاء نهائي
        </label>
        {error ? (
          <p role="alert" className="mt-3 text-[12px] font-bold text-red-700" data-testid="cancel-error">{error}</p>
        ) : null}
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onConfirm}
            disabled={!understood || busy}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-rose-600 px-4 text-[12px] font-black text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="cancel-confirm"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Ban className="h-3.5 w-3.5" aria-hidden />}
            إلغاء التقييم نهائيًا
          </button>
          <button type="button" onClick={onClose} disabled={busy} className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 text-[12px] font-black text-deepBlue/75 transition hover:bg-slate-50 disabled:opacity-60" data-testid="cancel-close">
            تراجع
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

// ---------------------------------------------------------------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------------------------------------------------------------

const HISTORY_PREVIEW = 8

function HistoryList({ history, timezone, collapsed = false }: { history: EvaluationControlHistoryEntry[]; timezone?: string | null; collapsed?: boolean }) {
  const [all, setAll] = useState(false)
  // `collapsed` (the programs manager dashboard): the history opens on demand; the details page shows it open, as before
  const [open, setOpen] = useState(!collapsed)
  const shown = all ? history : history.slice(0, HISTORY_PREVIEW)

  return (
    <section aria-labelledby="evaluation-history-title" className="space-y-2" data-testid="control-history">
      <h3 id="evaluation-history-title" className="flex items-center gap-1.5 text-[13px] font-black text-deepBlue">
        <History className="h-4 w-4 text-deepBlue/50" aria-hidden />
        {collapsed ? (
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="min-h-9 text-right font-black text-deepBlue hover:underline" data-testid="history-toggle">
            سجل التغييرات ({formatCount(history.length)}) · {open ? 'إخفاء' : 'عرض'}
          </button>
        ) : 'سجل التغييرات'}
      </h3>
      {!open ? null : history.length === 0 ? (
        <p className="text-[12px] font-semibold text-deepBlue/45" data-testid="history-empty">لا تغييرات بعد.</p>
      ) : (
        <>
          <ol className="space-y-1.5">
            {shown.map((h, i) => {
              const details = historyDetail(h, timezone)

              return (
                <li key={`${h.createdAt ?? ''}-${i}`} className="rounded-xl bg-slate-50 px-3 py-2 text-[12px] leading-6" data-testid="history-item">
                  <p className="font-black text-deepBlue">
                    {HISTORY_ACTION_AR[h.action] ?? h.action}
                    <span className="font-semibold text-deepBlue/60"> · {h.actor ? h.actor.name : 'النظام'}</span>
                  </p>
                  {details.map((line) => (
                    <p key={line} className="font-semibold text-deepBlue/70">{line}</p>
                  ))}
                  {h.createdAt ? (
                    <p className="text-[11px] font-semibold text-deepBlue/45">
                      <time dateTime={h.createdAt}>{zonedWithSuffix(h.createdAt, timezone)}</time>
                    </p>
                  ) : null}
                </li>
              )
            })}
          </ol>
          {history.length > HISTORY_PREVIEW ? (
            <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="min-h-9 text-[12px] font-black text-customBlue hover:underline">
              {all ? 'عرض أقل' : `عرض كل السجل (${formatCount(history.length)})`}
            </button>
          ) : null}
        </>
      )}
    </section>
  )
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------------------------------------------------------------

function Fact({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-slate-50 px-3 py-2">
      <dt className="text-[11px] font-black text-deepBlue/55">{label}</dt>
      <dd className="mt-0.5 break-words text-[12px] font-bold text-deepBlue" data-testid={testId}>{children}</dd>
    </div>
  )
}

const ACTION_ICON: Record<EvaluationControlAction, LucideIcon> = { open: PlayCircle, pause: PauseCircle, reopen: RotateCcw, validity: CalendarClock, cancel: Ban }

type Notice = { tone: 'ok' | 'warn' | 'error'; text: string } | null

/**
 * The control of ONE program's evaluation: state, dates, counts, the allowed actions and the history. Dates are Amsterdam time; with
 * `timezone` (the programs manager dashboard) the shown instants are in that zone, named. The validity editor always authors in Amsterdam.
 */
export default function EvaluationControlCard({
  courseId,
  kind,
  timezone = null,
  collapseHistory = false,
}: {
  courseId: number
  kind?: ProgramKind | null
  timezone?: string | null
  /** «سجل التغييرات» closed until opened (programs manager dashboard). */
  collapseHistory?: boolean
}) {
  const { data, loading, error, refetch } = useFetch(() => fetchEvaluationControl(courseId), [courseId])
  // the answer of the last write; dropped as soon as a newer read arrives
  const [written, setWritten] = useState<{ source: EvaluationControl | null; control: EvaluationControl } | null>(null)
  const control = written && written.source === data ? written.control : data
  const [busy, setBusy] = useState<EvaluationControlAction | null>(null)
  const [notice, setNotice] = useState<Notice>(null)
  const [editing, setEditing] = useState(false)
  const [validityError, setValidityError] = useState<string | null>(null)
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  const [cancelError, setCancelError] = useState<string | null>(null)
  const editorId = useId()
  const retry = useCallback(() => void refetch(), [refetch])
  // after a write that removed the control the user pressed (cancel, open, the validity editor…), focus lands on the result, not on <body>
  const noticeRef = useRef<HTMLParagraphElement>(null)
  const [focusNotice, setFocusNotice] = useState(0)
  useEffect(() => {
    if (focusNotice > 0) noticeRef.current?.focus()
  }, [focusNotice])

  async function run(action: EvaluationControlAction, call: () => Promise<EvaluationControlResult>) {
    if (busy) return
    setBusy(action)
    setNotice(null)
    try {
      const result = await call()
      setWritten({ source: data, control: result.control })
      setEditing(false)
      setConfirmingCancel(false)
      setValidityError(null)
      setCancelError(null)
      setNotice(action === 'reopen' && result.stillExpired ? { tone: 'warn', text: STILL_EXPIRED_AR } : { tone: 'ok', text: ACTION_DONE_AR[action] })
      if (action === 'validity' || action === 'cancel' || !result.control.allowedActions.includes(action)) setFocusNotice((n) => n + 1)
    } catch (e) {
      const err = e instanceof EvaluationControlError ? e : null
      const text = err?.message ?? 'تعذّر تنفيذ العملية الآن. حاول مرة أخرى.'
      if (err?.code === 'TRANSITION_NOT_ALLOWED') {
        // someone else changed it first: show the real state again
        setEditing(false)
        setConfirmingCancel(false)
        setNotice({ tone: 'error', text: TRANSITION_NOT_ALLOWED_AR })
        setFocusNotice((n) => n + 1)
        void refetch()
      } else if (action === 'validity' && err?.code === 'INVALID') {
        setValidityError(err.fieldErrors.custom_expires_at_local ?? err.fieldErrors.mode ?? text)
      } else if (action === 'cancel') {
        setCancelError(text)
      } else {
        setNotice({ tone: 'error', text })
      }
    } finally {
      setBusy(null)
    }
  }

  if (loading && !control) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-slate-200/80 bg-white p-4 text-[12px] font-bold text-deepBlue/60" role="status" data-testid="control-loading">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        جارٍ تحميل حالة التقييم…
      </div>
    )
  }
  if (!control) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-100 bg-red-50/60 p-4" role="alert" data-testid="control-error">
        <p className="text-[12px] font-bold text-red-800">{error ? 'تعذّر تحميل حالة التقييم.' : 'لا تتوفر حالة التقييم الآن.'}</p>
        <button type="button" onClick={retry} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-white px-3 text-[12px] font-black text-deepBlue ring-1 ring-slate-200">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          إعادة المحاولة
        </button>
      </div>
    )
  }

  const badge = EFFECTIVE_STATE_AR[control.effectiveState]
  const allowed = control.canManage ? control.allowedActions : []
  const has = (a: EvaluationControlAction) => allowed.includes(a)

  return (
    <article className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="evaluation-control-title" data-testid="evaluation-control" data-state={control.effectiveState}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h2 id="evaluation-control-title" className="text-[14px] font-black text-deepBlue">التحكم في التقييم</h2>
          <p className="text-[12px] font-semibold leading-6 text-deepBlue/70" data-testid="control-explanation">{stateExplanation(control)}</p>
        </div>
        <span className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-black ring-1', badge.cls)} data-testid="control-badge">
          <badge.Icon className="h-3.5 w-3.5" aria-hidden />
          {badge.label}
        </span>
      </header>

      <p className="text-[12px] font-semibold leading-6 text-deepBlue/65" data-testid="sending-rule">{sendingRule(kind)}</p>
      {control.effectiveState === 'scheduled_waiting' && waitingReasonText(control.waitingReason) ? (
        <p className="flex items-start gap-1.5 rounded-xl bg-sky-50 px-3 py-2 text-[12px] font-bold leading-6 text-sky-900 ring-1 ring-sky-100" data-testid="waiting-reason">
          <Clock className="mt-1 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>سبب الانتظار: {waitingReasonText(control.waitingReason)}</span>
        </p>
      ) : null}

      <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <Fact label="فُتح أول مرة" testId="fact-first-opened">{zonedWithSuffix(control.firstOpenedAt, timezone, 'لم يُفتح بعد')}</Fact>
        <Fact label="ينتهي في" testId="fact-expires">{endsAtText(control, timezone)}</Fact>
        <Fact label="الصلاحية" testId="fact-validity">{VALIDITY_AR[control.validityMode]}</Fact>
        {!control.firstOpenedAt && control.dueAt ? <Fact label="موعد إرسال الدعوات" testId="fact-due">{zonedWithSuffix(control.dueAt, timezone)}</Fact> : null}
        {control.effectiveState === 'paused' && control.pausedAt ? <Fact label="أُوقف في" testId="fact-paused">{zonedWithSuffix(control.pausedAt, timezone)}</Fact> : null}
        {control.cancelledAt ? <Fact label="أُلغي في" testId="fact-cancelled">{zonedWithSuffix(control.cancelledAt, timezone)}</Fact> : null}
      </dl>

      <dl className="grid grid-cols-3 gap-2" data-testid="control-counts">
        <Fact label="المدعوّون" testId="count-invited"><span className="font-mono tabular-nums">{formatCount(control.counts.invited)}</span></Fact>
        <Fact label="أجابوا" testId="count-answered"><span className="font-mono tabular-nums">{formatCount(control.counts.answered)}</span></Fact>
        <Fact label="رسائل محجوبة" testId="count-withheld"><span className="font-mono tabular-nums">{formatCount(control.counts.withheld)}</span></Fact>
      </dl>

      <div aria-live="polite" role="status">
        {notice ? (
          <p
            ref={noticeRef}
            tabIndex={-1}
            className={cn(
              'rounded-xl px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40 text-[12px] font-bold leading-6 ring-1',
              notice.tone === 'ok' ? 'bg-emerald-50 text-emerald-800 ring-emerald-100' : notice.tone === 'warn' ? 'bg-amber-50 text-amber-900 ring-amber-200' : 'bg-red-50 text-red-800 ring-red-100',
            )}
            data-testid="control-notice"
            data-tone={notice.tone}
          >
            {notice.text}
          </p>
        ) : null}
      </div>

      {allowed.length > 0 ? (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2" data-testid="control-actions">
            {(['open', 'pause', 'reopen', 'validity'] as const).filter(has).map((a) => {
              const Icon = ACTION_ICON[a]
              const primary = a === 'open' || a === 'reopen'

              return (
                <button
                  key={a}
                  type="button"
                  disabled={busy !== null}
                  aria-busy={busy === a}
                  aria-expanded={a === 'validity' ? editing : undefined}
                  aria-controls={a === 'validity' && editing ? editorId : undefined}
                  onClick={() => {
                    if (a === 'validity') {
                      setEditing((v) => !v)
                      setValidityError(null)
                    } else if (a === 'open') void run('open', () => openEvaluation(courseId))
                    else if (a === 'pause') void run('pause', () => pauseEvaluation(courseId))
                    else void run('reopen', () => reopenEvaluation(courseId))
                  }}
                  className={cn(
                    'inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 text-[12px] font-black transition disabled:opacity-60',
                    primary ? 'bg-customBlue text-white hover:brightness-105' : 'border border-slate-200 bg-white text-deepBlue hover:bg-slate-50',
                  )}
                  data-testid={`action-${a}`}
                >
                  {busy === a ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Icon className="h-3.5 w-3.5" aria-hidden />}
                  {ACTION_AR[a]}
                </button>
              )
            })}
            {has('cancel') ? (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  setCancelError(null)
                  setConfirmingCancel(true)
                }}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3.5 text-[12px] font-black text-rose-700 transition hover:bg-rose-50 disabled:opacity-60"
                data-testid="action-cancel"
              >
                <Ban className="h-3.5 w-3.5" aria-hidden />
                {ACTION_AR.cancel}
              </button>
            ) : null}
          </div>
          {has('open') ? <p className="text-[11px] font-semibold text-deepBlue/55" data-testid="open-hint">{OPEN_HINT_AR}</p> : null}
          {has('reopen') ? <p className="text-[11px] font-semibold text-deepBlue/55" data-testid="reopen-hint">{REOPEN_HINT_AR}</p> : null}
        </div>
      ) : null}

      {editing && has('validity') ? (
        <ValidityEditor
          id={editorId}
          control={control}
          busy={busy === 'validity'}
          serverError={validityError}
          onSave={(input) => void run('validity', () => updateEvaluationValidity(courseId, input))}
          onClose={() => {
            setEditing(false)
            setValidityError(null)
          }}
        />
      ) : null}

      <HistoryList history={control.history} timezone={timezone} collapsed={collapseHistory} />

      {confirmingCancel && has('cancel') ? (
        <CancelDialog busy={busy === 'cancel'} error={cancelError} onConfirm={() => void run('cancel', () => cancelEvaluation(courseId))} onClose={() => setConfirmingCancel(false)} />
      ) : null}
    </article>
  )
}
