import { useId, useState } from 'react'
import { Check, Info, Loader2, XCircle } from 'lucide-react'
import {
  approveWorkshopRequestStep,
  rejectWorkshopRequestStep,
  type WorkshopRequestFlow,
} from '@/api/workshopRequestsApi'
import { cn } from '@/lib/utils'
import { EXECUTIVE_STEP, MARKETING_STEP, OPERATIONS_STEP, PROGRAMS_STEP } from './flowFormat'
import { BTN_APPROVE, BTN_QUIET, BTN_REJECT, FIELD, HINT, LABEL, SECTION_TITLE, FLOW_CARD, type RunFlowAction } from './flowUi'
import { MarketingStepPanel } from './MarketingStepPanel'
import { LinkedProgramCard, ProgramLinkPicker } from './ProgramLinkPanel'
import { SavedSchedule, ScheduleChooser } from './ScheduleChooser'
import { schedulePayload, type ScheduleChoice } from './flowLogic'

const PROGRAM_LINK_REQUIRED_TEXT = 'أنشئ الورشة أو اربط الطلب بالسجل المرتبط قبل القبول'

function approveLabel(step: number): string {
  if (step === OPERATIONS_STEP) return 'اعتماد الموعد والقبول'
  if (step === EXECUTIVE_STEP) return 'الاعتماد النهائي'
  return 'قبول'
}

/**
 * «الإجراء المطلوب الآن»: what the viewer may do at the request's current step, exactly as the server's `flow.actions` says.
 * Approve and reject confirm inline; every call carries the step the viewer saw (`expected_step`), and all buttons are disabled while
 * any call is in flight, so a double click can never move the request twice.
 */
export function CurrentStepPanel({
  requestId,
  flow,
  busy,
  run,
  createDraftButton,
}: {
  requestId: number
  flow: WorkshopRequestFlow
  busy: boolean
  run: RunFlowAction
  /** The existing «إنشاء مسودة ورشة من الطلب» button, shown at the programs step. */
  createDraftButton?: React.ReactNode
}) {
  const step = flow.current_step
  const a = flow.actions
  const [mode, setMode] = useState<'idle' | 'approve' | 'reject'>('idle')
  const [notes, setNotes] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [schedule, setSchedule] = useState<ScheduleChoice>(null)
  const [scheduleError, setScheduleError] = useState<string | null>(null)
  const notesId = useId()
  const reasonId = useId()
  const reasonErrId = useId()

  if (flow.is_closed) return null

  const atPrograms = step === PROGRAMS_STEP
  const atMarketing = step === MARKETING_STEP
  const needsLink = atPrograms && !flow.linked_program
  // the approve button is shown disabled at the programs step to whoever could decide once a program is linked
  const showBlockedApprove = needsLink && !a.can_approve && (a.can_link_program || a.can_reject)
  const showSchedule = step === OPERATIONS_STEP && a.can_set_schedule
  const anyAction = a.can_approve || a.can_reject || a.can_link_program || showBlockedApprove || atMarketing || Boolean(createDraftButton)
  if (!anyAction) return null

  const reset = () => {
    setMode('idle')
    setError(null)
    setScheduleError(null)
  }

  async function approve() {
    setError(null)
    let payload = {}
    if (showSchedule) {
      const s = schedulePayload(schedule)
      if (!s.ok) {
        setScheduleError(s.error)
        return
      }
      setScheduleError(null)
      payload = s.payload
    }
    const err = await run(() => approveWorkshopRequestStep(requestId, { expectedStep: step, notes, ...payload }))
    if (err) setError(err.message)
    else {
      setNotes('')
      reset()
    }
  }

  async function reject() {
    if (!reason.trim()) {
      setError('سبب الرفض مطلوب.')
      return
    }
    setError(null)
    const err = await run(() => rejectWorkshopRequestStep(requestId, { expectedStep: step, reason }))
    if (err) setError(err.message)
    else {
      setReason('')
      reset()
    }
  }

  return (
    <section className={FLOW_CARD} aria-labelledby="current-step-title" data-testid="current-step-panel">
      <h2 id="current-step-title" className={SECTION_TITLE}>الإجراء المطلوب الآن</h2>
      <p className={cn(HINT, 'mt-1')}>
        المرحلة {step}: {flow.steps.find((s) => s.number === step)?.label ?? ''}
      </p>

      <div className="mt-4 space-y-4">
        {atMarketing ?
          <MarketingStepPanel requestId={requestId} flow={flow} busy={busy} run={run} />
        : null}

        {atPrograms ?
          <div className="space-y-3" data-testid="programs-step">
            {flow.linked_program ?
              <LinkedProgramCard program={flow.linked_program} />
            : <p className="flex items-start gap-2 rounded-2xl bg-amber-50 px-4 py-2.5 text-[12px] font-bold text-amber-800 ring-1 ring-amber-200">
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                {PROGRAM_LINK_REQUIRED_TEXT}
              </p>
            }
            <div className="flex flex-wrap gap-2">
              {createDraftButton}
              {a.can_link_program && !flow.linked_program ?
                <ProgramLinkPicker requestId={requestId} expectedStep={step} busy={busy} run={run} />
              : null}
            </div>
          </div>
        : null}

        {showSchedule ?
          <div className="space-y-3">
            <SavedSchedule schedule={flow.schedule} />
            <ScheduleChooser
              schedule={flow.schedule}
              value={schedule}
              onChange={(next) => {
                setSchedule(next)
                setScheduleError(null)
              }}
              disabled={busy}
              error={scheduleError}
            />
          </div>
        : null}

        {!atMarketing && (a.can_approve || a.can_reject || showBlockedApprove) && mode === 'idle' ?
          <div className="flex flex-wrap items-center gap-2">
            {a.can_approve || showBlockedApprove ?
              <button
                type="button"
                className={BTN_APPROVE}
                disabled={busy || !a.can_approve}
                aria-describedby={!a.can_approve ? `${notesId}-blocked` : undefined}
                onClick={() => {
                  setError(null)
                  setMode('approve')
                }}
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                {approveLabel(step)}
              </button>
            : null}
            {a.can_reject ?
              <button
                type="button"
                className={BTN_REJECT}
                disabled={busy}
                onClick={() => {
                  setError(null)
                  setMode('reject')
                }}
              >
                <XCircle className="h-4 w-4" aria-hidden="true" />
                رفض الطلب
              </button>
            : null}
            {!a.can_approve && showBlockedApprove ?
              <p id={`${notesId}-blocked`} className="w-full text-[12px] font-bold text-amber-800" data-testid="approve-blocked-reason">
                {PROGRAM_LINK_REQUIRED_TEXT}
              </p>
            : null}
          </div>
        : null}

        {mode === 'approve' ?
          <div className="space-y-3 rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200" role="group" aria-label="تأكيد القبول">
            <label htmlFor={notesId} className={LABEL}>ملاحظات للمرحلة التالية (اختياري)</label>
            <textarea id={notesId} rows={3} className={cn(FIELD, 'bg-white')} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={5000} />
            {error ? <p className="text-[12px] font-bold text-red-700" role="alert">{error}</p> : null}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={BTN_APPROVE} disabled={busy} onClick={() => void approve()}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
                تأكيد {approveLabel(step) === 'قبول' ? 'القبول' : approveLabel(step)}
              </button>
              <button type="button" className={BTN_QUIET} disabled={busy} onClick={reset}>إلغاء</button>
            </div>
          </div>
        : null}

        {mode === 'reject' ?
          <div className="space-y-3 rounded-2xl bg-red-50 p-4 ring-1 ring-red-200" role="group" aria-label="تأكيد الرفض">
            <label htmlFor={reasonId} className={LABEL}>
              سبب الرفض <span className="text-red-700">(مطلوب)</span>
            </label>
            <textarea
              id={reasonId}
              rows={4}
              required
              aria-required="true"
              aria-invalid={Boolean(error) || undefined}
              aria-describedby={error ? reasonErrId : undefined}
              className={cn(FIELD, 'bg-white')}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={5000}
              placeholder="اكتب سبب الرفض كما سيُراجع داخليًا…"
            />
            <p className={HINT}>السبب داخلي؛ يصل مقدم الطلب لاحقًا قرار الرفض والنص الذي يعتمده مسؤول الإبلاغ فقط.</p>
            {error ? <p id={reasonErrId} className="text-[12px] font-bold text-red-700" role="alert">{error}</p> : null}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={BTN_REJECT} disabled={busy} onClick={() => void reject()}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <XCircle className="h-4 w-4" aria-hidden="true" />}
                تأكيد الرفض
              </button>
              <button type="button" className={BTN_QUIET} disabled={busy} onClick={reset}>إلغاء</button>
            </div>
          </div>
        : null}
      </div>
    </section>
  )
}
