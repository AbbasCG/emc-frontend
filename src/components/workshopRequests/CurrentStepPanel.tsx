import { useId, useState } from 'react'
import { Check, Info, Loader2, XCircle } from 'lucide-react'
import {
  approveWorkshopRequestStep,
  rejectWorkshopRequestStep,
  saveWorkshopOperationsSetup,
  setupFieldErrors,
  type OperationsSetup,
  type WorkshopRequestFlow,
} from '@/api/workshopRequestsApi'
import { cn } from '@/lib/utils'
import { EXECUTIVE_STEP, MARKETING_STEP, OPERATIONS_STEP, PROGRAMS_STEP } from './flowFormat'
import { BTN_APPROVE, BTN_QUIET, BTN_REJECT, FIELD, HINT, LABEL, SECTION_TITLE, FLOW_CARD, type RunFlowAction } from './flowUi'
import { MarketingStepPanel } from './MarketingStepPanel'
import { LinkedProgramCard, ProgramLinkPicker } from './ProgramLinkPanel'
import { SavedSchedule, ScheduleChooser } from './ScheduleChooser'
import { schedulePayload, type ScheduleChoice } from './flowLogic'
import { OperationsSetupEditor, SetupMissingChecklist } from './OperationsSetupPanel'
import { draftFromSetup, hasChanges, missingForApproval, setupChanges, timeProblem, type SetupDraft } from './operationsSetupLogic'

/** What the draft is seeded from: the saved values (as the editor reads them), the status and the time of the last save. */
function setupContentKey(setup: OperationsSetup | null): string {
  return JSON.stringify([setup?.status ?? null, setup?.updated_at ?? null, draftFromSetup(setup)])
}
const sameDraft = (a: SetupDraft, b: SetupDraft): boolean => JSON.stringify(a) === JSON.stringify(b)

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
  const missingId = useId()

  // «متطلبات التجهيز»: the editable draft of what the server holds (react.dev "adjusting state when a prop changes"). It is re-seeded
  // only when the server copy's CONTENT changed (its saved values, status and time; never a mere new object, e.g. the detail a failed
  // approve carries back), and never over the user's unsaved input — unless the save / approve that carried that input succeeded.
  const setupBase: OperationsSetup | null = flow.operations_setup
  const baseKey = setupContentKey(setupBase)
  const [draft, setDraft] = useState<SetupDraft>(() => draftFromSetup(setupBase))
  const [seeded, setSeeded] = useState<{ key: string; draft: SetupDraft }>(() => ({ key: baseKey, draft: draftFromSetup(setupBase) }))
  const [resyncAfterSuccess, setResyncAfterSuccess] = useState(false)
  const [setupErrors, setSetupErrors] = useState<Record<string, string>>({})
  const [setupMessage, setSetupMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  if (seeded.key !== baseKey || resyncAfterSuccess) {
    const fresh = draftFromSetup(setupBase)
    const untouched = sameDraft(draft, seeded.draft)
    setSeeded({ key: baseKey, draft: fresh })
    if (untouched || resyncAfterSuccess) setDraft(fresh)
    if (resyncAfterSuccess) setResyncAfterSuccess(false)
  }

  if (flow.is_closed) return null

  const atPrograms = step === PROGRAMS_STEP
  const atMarketing = step === MARKETING_STEP
  const needsLink = atPrograms && !flow.linked_program
  // the approve button is shown disabled at the programs step to whoever could decide once a program is linked
  const showBlockedApprove = needsLink && !a.can_approve && (a.can_link_program || a.can_reject)
  const showSchedule = step === OPERATIONS_STEP && a.can_set_schedule
  const editSetup = step === OPERATIONS_STEP && a.can_edit_operations_setup
  const changes = editSetup ? setupChanges(setupBase, draft) : {}
  const dirty = hasChanges(changes)
  // what approval still needs (only at step 3): the approve button waits for it. Whoever edits the setup gets the client rule on the
  // draft even when the server sent no setup (an older request): a mode, and city / address / hall for in person or hybrid.
  const missing =
    step !== OPERATIONS_STEP ? []
    : editSetup ? missingForApproval(setupBase?.missing_for_approval ?? [], draft)
    : (setupBase?.missing_for_approval ?? [])
  const approveBlocked = missing.length > 0
  const anyAction = a.can_approve || a.can_reject || a.can_link_program || showBlockedApprove || atMarketing || editSetup || Boolean(createDraftButton)
  if (!anyAction) return null

  function changeDraft(next: SetupDraft) {
    setDraft(next)
    setSetupMessage(null)
  }

  /** The client-side check of the doors-open time (the server's own rule); true when the draft may be sent. */
  function checkDraft(): boolean {
    const problem = timeProblem(draft.venue.doors_open_time)
    if (problem && changes.venue && 'doors_open_time' in changes.venue) {
      setSetupErrors({ 'venue.doors_open_time': problem })
      return false
    }
    return true
  }

  async function saveSetup() {
    if (!dirty || !checkDraft()) return
    setSetupErrors({})
    setSetupMessage(null)
    const err = await run(() => saveWorkshopOperationsSetup(requestId, { expectedStep: step, setup: changes }))
    if (err) {
      setSetupErrors(setupFieldErrors(err.body))
      setSetupMessage({ tone: 'error', text: err.message })
    } else {
      setSetupMessage({ tone: 'success', text: 'تم حفظ متطلبات التجهيز' })
      // the saved input is the server's now: take its copy (normalised values) as the new draft
      setResyncAfterSuccess(true)
    }
  }

  const reset = () => {
    setMode('idle')
    setError(null)
    setScheduleError(null)
  }

  async function approve() {
    setError(null)
    if (editSetup && !checkDraft()) return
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
    const setup = editSetup && dirty ? changes : null
    const err = await run(() => approveWorkshopRequestStep(requestId, { expectedStep: step, notes, ...payload, setup }))
    if (err) {
      setError(err.message)
      // OPERATIONS_SETUP_INCOMPLETE (and a SCHEDULE_* refusal carrying the setup's missing fields): each one on its field
      const fields = setupFieldErrors(err.body)
      if (Object.keys(fields).length > 0) setSetupErrors(fields)
    } else {
      setNotes('')
      setResyncAfterSuccess(true)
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

        {editSetup ?
          <OperationsSetupEditor
            setup={setupBase}
            draft={draft}
            onChange={changeDraft}
            errors={setupErrors}
            disabled={busy}
            saving={busy}
            dirty={dirty}
            onSave={() => void saveSetup()}
            message={setupMessage}
          />
        : null}

        {step === OPERATIONS_STEP && a.can_approve ?
          <div id={missingId}>
            <SetupMissingChecklist missing={missing} />
          </div>
        : null}

        {!atMarketing && (a.can_approve || a.can_reject || showBlockedApprove) && mode === 'idle' ?
          <div className="flex flex-wrap items-center gap-2">
            {a.can_approve || showBlockedApprove ?
              <button
                type="button"
                className={BTN_APPROVE}
                disabled={busy || !a.can_approve || approveBlocked}
                aria-describedby={!a.can_approve ? `${notesId}-blocked` : approveBlocked ? missingId : undefined}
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
              <button type="button" className={BTN_APPROVE} disabled={busy || approveBlocked} onClick={() => void approve()}>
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
