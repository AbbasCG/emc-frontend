import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Info, Loader2, MailPlus, RefreshCw, Send, ShieldAlert, UserPlus, X } from 'lucide-react'
import toast from '@/lib/toast'
import ConfirmDialog from '@/components/feedback/ConfirmDialog'
import { formatDateTime } from '@/utils/dateTime'
import {
  InstructorInvitationError,
  cancelInstructorInvitation,
  createInstructorInvitation,
  fetchCourseInstructorInvitation,
  lookupInstructorEmail,
  resendInstructorInvitation,
  type InvitationLookup,
  type InvitationMailState,
  type InvitationPanel,
  type InvitationState,
  type MailOutcome,
} from '@/api/instructorInvitationApi'

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type ExistingInstructor = { id: number; name: string; email: string }

const STATE_TONE: Record<InvitationState, string> = {
  pending: 'bg-amber-50 text-amber-800 ring-amber-200',
  completed: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  expired: 'bg-rose-50 text-rose-800 ring-rose-200',
  cancelled: 'bg-slate-100 text-slate-700 ring-slate-200',
  needs_review: 'bg-orange-50 text-orange-800 ring-orange-200',
}

const MAIL_TEXT: Record<InvitationMailState, { text: string; tone: string }> = {
  none: { text: 'لم تُرسل رسالة', tone: 'text-slate-600' },
  queued: { text: 'في طابور الإرسال', tone: 'text-amber-700' },
  sent: { text: 'أُرسلت الرسالة', tone: 'text-emerald-700' },
  failed: { text: 'فشل إرسال الرسالة', tone: 'text-rose-700' },
  skipped: { text: 'لم تُرسل (الإرسال موقوف من إعدادات البريد)', tone: 'text-slate-600' },
}

const STATE_NOTE: Partial<Record<InvitationState, string>> = {
  pending: 'الرابط صالح لمدة 72 ساعة ويعمل مرة واحدة. الدورة تبقى مسودة حتى تنشرها أنت.',
  completed: 'أكمل المدرب بياناته وعُيّن على الدورة. تبقى الدورة مسودة حتى يعتمد نشرها مسؤول مخوَّل.',
  expired: 'انتهت صلاحية الرابط. أعد إرسال الدعوة ليصل المدرب رابط جديد.',
  cancelled: 'أُلغيت الدعوة، ولا يغيّر رابطها القديم أي تعيين.',
  needs_review: 'البريد يخص حسابًا قائمًا ويحتاج مراجعة مسؤول مخوَّل. لم تُرسل رسالة، ولم يتغيّر دور الحساب ولا صلاحياته ولا أي شيء فيه.',
}

const REVIEW_TOAST = 'أُحيل البريد للمراجعة: لم تُرسل رسالة ولم يتغيّر دور الحساب ولا صلاحياته.'
const MAIL_HELD_TOAST = 'حُفظت الدعوة لكن الإرسال موقوف من إعدادات البريد'
const MAIL_FAILED_TOAST = 'حُفظت الدعوة لكن فشل إرسال رسالتها. استخدم «إعادة إرسال الدعوة» من لوحة الدعوة.'
const OTHER_COURSE_NOTE = 'لهذا البريد دعوة مفتوحة على دورة أخرى. أكملها أو ألغها هناك أولًا.'

/**
 * One toast for what really happened to the message: paused (skipped), failed to queue, or on its way. A created:false answer is
 * either the same open invitation (nothing sent) or an expired one re-armed (the server says `queued`).
 */
function announceMail(result: { created: boolean; renewed?: boolean; mailState: MailOutcome | null; mailQueued: boolean | null; mailPanelState: InvitationMailState }, firstSave: boolean, resend = false) {
  const { created, renewed = false, mailState, mailQueued, mailPanelState } = result
  if (mailState === 'skipped' || (mailState == null && (mailPanelState === 'skipped' || (mailQueued === false && mailPanelState !== 'failed')))) {
    toast.warning(MAIL_HELD_TOAST)
  } else if (mailState === 'failed' || (mailState == null && mailPanelState === 'failed')) {
    toast.error(MAIL_FAILED_TOAST)
  } else if (resend) {
    toast.success('أُعيد إرسال الدعوة برابط جديد؛ الرابط السابق لم يعد يعمل.')
  } else if (created) {
    toast.success(firstSave ? 'حُفظت المسودة وأُرسلت الدعوة إلى المدرب.' : 'حُفظت البيانات وأُرسلت الدعوة إلى المدرب.')
  } else if (renewed || mailState === 'queued') {
    toast.success('جُدِّد الرابط وأُعيد الإرسال.')
  } else {
    toast.message('توجد دعوة مفتوحة لهذا البريد؛ لم تُرسل رسالة جديدة.')
  }
}
const NOT_DRAFT_NOTE = 'الدعوة متاحة للدورات في حالة المسودة فقط. أعد الدورة إلى المسودة، أو اختر مدربًا من القائمة.'

/** The server's Arabic message, plus a retry hint when it throttled the call (`throttled`). */
function describeError(e: unknown, fallback: string): string {
  // an expired link that could not be renewed because of the throttle is told the same way as a plain throttle
  if (e instanceof InstructorInvitationError && (e.code === 'throttled' || (e.code === 'invitation_expired' && e.reason === 'throttled'))) {
    return `${e.message} ${e.retryAfter ? `حاول مرة أخرى بعد ${e.retryAfter} ثانية.` : 'حاول مرة أخرى بعد قليل.'}`
  }

  return e instanceof Error && e.message ? e.message : fallback
}

type Flow =
  | { step: 'idle' }
  | { step: 'form' }
  | { step: 'checking' }
  | { step: 'result'; lookup: InvitationLookup }
  | { step: 'sending' }

function flowStepOpen(flow: Flow): boolean {
  return flow.step !== 'idle'
}

type Props = {
  /** The course (existing, or the draft just saved); `null` while the course has not been saved yet. */
  courseId: number | null
  courseTitle: string
  /** An invitation exists only for a draft course (a new course is always saved as a draft first); for any other status the entry is replaced by an explanation. */
  courseIsDraft?: boolean
  /** The viewer may use instructor invitations (the server re-checks every call). */
  canInvite: boolean
  /** The picker found nobody (and no instructor is chosen): that is when «دعوة مدرب جديد» shows. */
  showEntry: boolean
  /** What the staff member typed in the instructor search; used as the email when it is one. */
  searchText: string
  /** A different instructor is chosen in the form: an open invitation is cancelled by the server when the course is saved. */
  hasChosenInstructor: boolean
  /** Saves the course as a draft when it does not exist yet, and returns its id (null = refused; the form says why). */
  ensureCourse: () => Promise<number | null>
  /** An existing instructor was found for the email: select them through the normal picker path. */
  onSelectExisting: (instructor: ExistingInstructor) => void
}

/**
 * «دعوة مدرب جديد» inside the course form's instructor field, and the invitation's state on the course.
 *
 * The invitation state (بانتظار إكمال البيانات / اكتملت / انتهت / أُلغيت / بحاجة لمراجعة) and the email delivery state
 * (queued / sent / failed / none) are separate lines, so staff can tell a pending invitation from a message that failed to send.
 * Resend / cancel show only when the server says `can`.
 */
export default function InstructorInvitationSection({
  courseId,
  courseTitle,
  courseIsDraft = true,
  canInvite,
  showEntry,
  searchText,
  hasChosenInstructor,
  ensureCourse,
  onSelectExisting,
}: Props) {
  const [panel, setPanel] = useState<InvitationPanel | null>(null)
  const [panelLoading, setPanelLoading] = useState(false)
  const [panelError, setPanelError] = useState<string | null>(null)
  const [flow, setFlow] = useState<Flow>({ step: 'idle' })
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [offeredInstructor, setOfferedInstructor] = useState<ExistingInstructor | null>(null)
  const [acting, setActing] = useState<'resend' | 'cancel' | null>(null)
  const [confirmCancel, setConfirmCancel] = useState(false)
  // a synchronous guard: two quick presses in the same tick must still send ONE request (state updates are not instant)
  const busy = useRef(false)
  // bumped whenever an action sets the panel itself, so a slower earlier GET can never overwrite what the action just showed
  const seq = useRef(0)
  // the course whose panel an action already set: the id arrives (draft just saved) after the create answered, and the GET that follows must not run over it
  const knownCourse = useRef<number | null>(null)

  const loadPanel = useCallback(
    async (id: number, alive?: () => boolean) => {
      const started = seq.current
      setPanelLoading(true)
      setPanelError(null)
      try {
        const p = await fetchCourseInstructorInvitation(id)
        if ((!alive || alive()) && seq.current === started) setPanel(p)
      } catch (e) {
        // 403 / 404: nothing to show for this viewer; anything else is told, not hidden
        const status = e instanceof InstructorInvitationError ? e.status : null
        if ((!alive || alive()) && seq.current === started) {
          setPanel(null)
          if (status !== 403 && status !== 404) setPanelError('تعذّر تحميل حالة الدعوة. حاول التحديث.')
        }
      } finally {
        if (!alive || alive()) setPanelLoading(false)
      }
    },
    [],
  )

  useEffect(() => {
    if (!canInvite || courseId == null) return
    if (knownCourse.current === courseId) return
    let live = true
    void loadPanel(courseId, () => live)

    return () => {
      live = false
    }
  }, [canInvite, courseId, loadPanel])

  if (!canInvite) return null

  // an open invitation (waiting, or waiting for review) blocks a second one until it is cancelled
  const pendingOpen = panel?.state === 'pending' || panel?.state === 'needs_review'
  // an expired invitation is re-armed with «إعادة إرسال الدعوة», not by inviting again: the entry stays hidden
  const expiredOpen = panel?.state === 'expired'
  const notDraft = courseId != null && !courseIsDraft
  const formOpen = flowStepOpen(flow)
  // once the form is open it stays open while the staff member keeps typing in the search box
  const entryVisible = (showEntry || formOpen) && !pendingOpen && !expiredOpen && !hasChosenInstructor && !notDraft
  const notDraftNote = notDraft && showEntry && !pendingOpen && !expiredOpen && !hasChosenInstructor
  const q = searchText.trim()

  function openForm() {
    setEmail(EMAIL_PATTERN.test(q) ? q : '')
    setError(null)
    setOfferedInstructor(null)
    setFlow({ step: 'form' })
  }

  function reset() {
    setFlow({ step: 'idle' })
    setError(null)
    setOfferedInstructor(null)
  }

  async function check() {
    const value = email.trim()
    if (!EMAIL_PATTERN.test(value)) {
      setError('أدخل بريدًا إلكترونيًا صحيحًا.')
      return
    }
    if (busy.current) return
    busy.current = true
    setError(null)
    setFlow({ step: 'checking' })
    try {
      const lookup = await lookupInstructorEmail(value, courseId)
      setFlow({ step: 'result', lookup })
    } catch (e) {
      setFlow({ step: 'form' })
      setError(describeError(e, 'تعذّر فحص البريد الآن.'))
    } finally {
      busy.current = false
    }
  }

  /** Saves the course first, then asks the server for the invitation. For an email that belongs to another account the server stores it for review instead (no message, no account change). */
  async function send() {
    if (busy.current) return
    busy.current = true
    setError(null)
    setOfferedInstructor(null)
    const previous = flow
    setFlow({ step: 'sending' })
    try {
      const id = await ensureCourse()
      if (id == null) {
        // the form already told the staff member what is missing; the typed email is kept
        setFlow(previous)
        return
      }
      const outcome = await createInstructorInvitation(id, email.trim())
      const created = outcome.panel
      seq.current += 1
      knownCourse.current = id
      setPanel(created)
      setFlow({ step: 'idle' })
      if (created.state === 'needs_review') toast.warning(REVIEW_TOAST)
      else announceMail({ created: outcome.created, renewed: outcome.renewed, mailState: outcome.mailState, mailQueued: outcome.mailQueued, mailPanelState: created.mail.state }, courseId == null)
    } catch (e) {
      setFlow(previous)
      if (e instanceof InstructorInvitationError) {
        if (e.panel) {
          seq.current += 1
          setPanel(e.panel)
        }
        if (e.code === 'account_needs_review' && e.panel) {
          setFlow({ step: 'idle' })
          toast.warning(REVIEW_TOAST)
          return
        }
        if (e.code === 'invitation_expired' && e.panel) {
          // the form is no longer offered (the expired invitation is shown instead): the reason is told under the panel, next to «إعادة إرسال الدعوة»
          setFlow({ step: 'idle' })
          setPanelError(describeError(e, 'تعذّر تجديد الدعوة المنتهية.'))
          return
        }
        if (e.code === 'instructor_exists' && e.instructor) setOfferedInstructor(e.instructor)
      }
      setError(describeError(e, 'تعذّر إنشاء الدعوة.'))
    } finally {
      busy.current = false
    }
  }

  async function act(kind: 'resend' | 'cancel') {
    if (!panel || courseId == null || busy.current) return
    busy.current = true
    setActing(kind)
    setConfirmCancel(false)
    setPanelError(null)
    try {
      if (kind === 'resend') {
        const resent = await resendInstructorInvitation(courseId, panel.id)
        seq.current += 1
        setPanel(resent.panel)
        announceMail({ created: false, mailState: resent.mailState, mailQueued: resent.mailQueued, mailPanelState: resent.panel.mail.state }, false, true)
      } else {
        const next = await cancelInstructorInvitation(courseId, panel.id)
        seq.current += 1
        setPanel(next)
        toast.success('أُلغيت الدعوة.')
      }
    } catch (e) {
      setPanelError(describeError(e, 'تعذّر تنفيذ الإجراء.'))
    } finally {
      busy.current = false
      setActing(null)
    }
  }

  const checking = flow.step === 'checking'
  const sending = flow.step === 'sending'
  const result = flow.step === 'result' ? flow.lookup : null

  return (
    <div className="space-y-3" data-testid="instructor-invitation-section">
      {panel ?
        <div className="rounded-2xl border border-slate-200 bg-white p-4 text-right shadow-sm" data-testid="instructor-invitation-panel" data-state={panel.state}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-black text-deepBlue">دعوة المدرب</p>
            <span className={`rounded-full px-3 py-1 text-xs font-black ring-1 ${STATE_TONE[panel.state]}`} data-testid="instructor-invitation-state">
              {panel.stateLabel}
            </span>
          </div>
          <p className="mt-2 text-xs font-semibold text-slate-600">
            البريد: <bdi dir="ltr" className="font-black text-deepBlue">{panel.email}</bdi>
          </p>
          <dl className="mt-2 grid gap-1 text-[11px] font-semibold text-slate-500 sm:grid-cols-2">
            {panel.createdAt ? <div>أُنشئت: {formatDateTime(panel.createdAt)}{panel.createdBy ? ` · ${panel.createdBy}` : ''}</div> : null}
            {panel.state === 'pending' && panel.expiresAt ? <div>تنتهي: {formatDateTime(panel.expiresAt)}</div> : null}
            {panel.completedAt ? <div>اكتملت: {formatDateTime(panel.completedAt)}</div> : null}
            {panel.cancelledAt ? <div>أُلغيت: {formatDateTime(panel.cancelledAt)}</div> : null}
          </dl>

          {/* the message delivery state is its own line: a pending invitation whose message failed is a different problem */}
          <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600" data-testid="instructor-invitation-mail" data-mail-state={panel.mail.state}>
            حالة الرسالة: <span className={`font-black ${MAIL_TEXT[panel.mail.state].tone}`}>{MAIL_TEXT[panel.mail.state].text}</span>
            {panel.mail.state === 'failed' && panel.mail.error ? <span className="mt-1 block text-[11px] font-semibold text-rose-600">{panel.mail.error}</span> : null}
          </div>

          {STATE_NOTE[panel.state] ? <p className="mt-3 text-[11px] font-semibold leading-6 text-slate-600">{STATE_NOTE[panel.state]}</p> : null}
          {panel.state === 'needs_review' && panel.review?.reasonAr ?
            <p className="mt-1 text-[11px] font-black leading-6 text-orange-800" data-testid="instructor-invitation-review-reason">
              سبب المراجعة: {panel.review.reasonAr}
            </p>
          : null}
          {hasChosenInstructor && panel.state === 'pending' ?
            <p className="mt-2 text-[11px] font-bold leading-6 text-amber-700">اخترتَ مدربًا آخر: تُلغى هذه الدعوة تلقائيًا عند حفظ الدورة.</p>
          : null}
          {panelError ?
            <p role="alert" className="mt-2 text-[11px] font-bold text-rose-600">{panelError}</p>
          : null}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {panel.can.resend ?
              <button
                type="button"
                onClick={() => void act('resend')}
                disabled={acting !== null}
                data-testid="instructor-invitation-resend"
                className="inline-flex items-center gap-1.5 rounded-xl bg-deepBlue px-3 py-2 text-xs font-black text-white transition disabled:opacity-50"
              >
                {acting === 'resend' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Send className="h-3.5 w-3.5" aria-hidden />}
                إعادة إرسال الدعوة
              </button>
            : null}
            {panel.can.cancel ?
              <button
                type="button"
                onClick={() => setConfirmCancel(true)}
                disabled={acting !== null}
                data-testid="instructor-invitation-cancel"
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-black text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
              >
                {acting === 'cancel' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <X className="h-3.5 w-3.5" aria-hidden />}
                إلغاء الدعوة
              </button>
            : null}
            <button
              type="button"
              onClick={() => courseId != null && void loadPanel(courseId)}
              disabled={panelLoading}
              data-testid="instructor-invitation-refresh"
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black text-customBlue transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${panelLoading ? 'animate-spin' : ''}`} aria-hidden />
              تحديث الحالة
            </button>
          </div>
        </div>
      : panelError ?
        <p role="alert" className="text-[11px] font-bold text-rose-600">{panelError}</p>
      : null}

      {notDraftNote ?
        <p className="flex items-start gap-2 rounded-2xl bg-slate-50 p-3 text-right text-xs font-bold leading-6 text-slate-600 ring-1 ring-slate-200" data-testid="instructor-invite-not-draft">
          <Info className="mt-1 h-4 w-4 shrink-0" aria-hidden />
          {NOT_DRAFT_NOTE}
        </p>
      : null}

      {entryVisible && !formOpen ?
        <button
          type="button"
          onClick={openForm}
          data-testid="instructor-invite-open"
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-customBlue/40 bg-customBlue/5 px-4 py-3 text-sm font-black text-deepBlue transition hover:bg-customBlue/10"
        >
          <UserPlus className="h-4 w-4" aria-hidden />
          دعوة مدرب جديد
        </button>
      : null}

      {entryVisible && formOpen ?
        <div className="space-y-3 rounded-2xl border border-customBlue/30 bg-white p-4 text-right" data-testid="instructor-invite-form">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-black text-deepBlue">دعوة مدرب جديد</p>
            <button type="button" onClick={reset} disabled={sending} aria-label="إغلاق" className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-50">
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>

          <label className="block text-[11px] font-black text-deepBlue">
            بريد المدرب الإلكتروني
            <input
              type="email"
              dir="ltr"
              inputMode="email"
              autoComplete="off"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                setError(null)
                if (flow.step === 'result') setFlow({ step: 'form' })
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (flow.step === 'form') void check()
                }
              }}
              disabled={checking || sending}
              data-testid="instructor-invite-email"
              className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-left text-sm font-semibold text-deepBlue outline-none focus:border-customBlue focus:bg-white focus:ring-2 focus:ring-customBlue/20"
              placeholder="name@example.com"
            />
          </label>
          <p className="text-[11px] font-semibold leading-6 text-slate-500">نطلب البريد فقط. يكمل المدرب اسمه وتخصصه ونبذته وصورته وكلمة مروره من الرابط الذي يصله.</p>

          {error ?
            <div role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-rose-700 ring-1 ring-rose-100" data-testid="instructor-invite-error">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <div className="min-w-0 text-xs font-bold">
                <p>{error}</p>
                {offeredInstructor ?
                  <button
                    type="button"
                    onClick={() => {
                      onSelectExisting(offeredInstructor)
                      reset()
                    }}
                    className="mt-2 rounded-lg bg-white px-3 py-1.5 text-[11px] font-black text-deepBlue ring-1 ring-slate-200"
                  >
                    اختيار {offeredInstructor.name || 'هذا المدرب'}
                  </button>
                : null}
              </div>
            </div>
          : null}

          {/* the lookup answer is announced to screen readers when it appears */}
          <div aria-live="polite" data-testid="instructor-invite-result" className="space-y-3">
            {result?.state === 'available' ?
              <div className="space-y-3 rounded-xl bg-slate-50 p-3" data-testid="instructor-invite-confirm">
                <p className="text-xs font-bold leading-6 text-slate-700">
                  {courseId == null ? 'ستُحفظ بيانات الدورة كمسودة، ثم تُرسل الدعوة.' : 'ستُحفظ بيانات الدورة كما كتبتها (وتبقى مسودة)، ثم تُرسل الدعوة.'}
                </p>
                <dl className="grid gap-1 text-xs font-semibold text-slate-600">
                  <div>الدورة: <span className="font-black text-deepBlue">{courseTitle.trim() || '—'}</span></div>
                  <div>البريد: <bdi dir="ltr" className="font-black text-deepBlue">{email.trim()}</bdi></div>
                </dl>
                <button
                  type="button"
                  onClick={() => void send()}
                  disabled={sending}
                  aria-busy={sending}
                  data-testid="instructor-invite-send"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-customOrange px-4 py-3 text-sm font-black text-white shadow-md transition disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <MailPlus className="h-4 w-4" aria-hidden />}
                  حفظ المسودة وإرسال الدعوة
                </button>
              </div>
            : null}

            {result?.state === 'instructor' && result.instructor && result.instructor.id == null ?
              <p className="rounded-xl bg-amber-50 p-3 text-xs font-bold leading-6 text-amber-800 ring-1 ring-amber-100" data-testid="instructor-invite-no-profile">
                هذا البريد لحساب مدرب ({result.instructor.name || 'بدون اسم'}) لكن ملفه التدريبي غير مكتمل بعد، فلا يمكن اختياره لدورة. أكمل ملفه من «إدارة المدربين» ثم اخترْه.
              </p>
            : null}

            {result?.state === 'instructor' && result.instructor && result.instructor.id != null ?
              <div className="space-y-2 rounded-xl bg-emerald-50 p-3 ring-1 ring-emerald-100" data-testid="instructor-invite-existing">
                <p className="flex items-start gap-2 text-xs font-bold leading-6 text-emerald-800">
                  <CheckCircle2 className="mt-1 h-4 w-4 shrink-0" aria-hidden />
                  هذا البريد لمدرب موجود: {result.instructor.name}. لا حاجة لدعوة؛ اخترْه مباشرة.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    if (result.instructor && result.instructor.id != null) onSelectExisting({ id: result.instructor.id, name: result.instructor.name, email: result.instructor.email })
                    reset()
                  }}
                  data-testid="instructor-invite-pick-existing"
                  className="rounded-xl bg-deepBlue px-4 py-2 text-xs font-black text-white"
                >
                  اختيار {result.instructor.name || 'هذا المدرب'}
                </button>
              </div>
            : null}

            {result?.state === 'needs_review' ?
              <div className="space-y-3 rounded-xl bg-amber-50 p-3 ring-1 ring-amber-100" data-testid="instructor-invite-review" data-lookup-state={result.state}>
                <p className="text-xs font-bold leading-6 text-amber-800">هذا البريد يخص حسابًا قائمًا ويحتاج إلى مراجعة مسؤول مخوَّل.</p>
                <p className="text-[11px] font-bold leading-6 text-amber-900">
                  لا تُرسل دعوة، ولا يتغيّر دور الحساب ولا صلاحياته من هنا. «إحالة للمراجعة» تعرض الطلب على مسؤول مخوَّل ليقرر عبر المسار المعتمد.
                </p>
                <button
                  type="button"
                  onClick={() => void send()}
                  disabled={sending}
                  aria-busy={sending}
                  data-testid="instructor-invite-refer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-deepBlue px-4 py-3 text-sm font-black text-white transition disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ShieldAlert className="h-4 w-4" aria-hidden />}
                  إحالة للمراجعة
                </button>
              </div>
            : null}

            {result?.state === 'open_invitation' && result.invitation ?
              <div className="rounded-xl bg-sky-50 p-3 text-xs font-bold leading-6 text-sky-900 ring-1 ring-sky-100" data-testid="instructor-invite-open-existing">
                توجد دعوة مفتوحة لهذا البريد ({result.invitation.stateLabel}). لا تُرسل دعوة ثانية؛ استخدم «إعادة إرسال الدعوة» من لوحة الدعوة إن كانت لهذه الدورة.
              </div>
            : null}

            {result?.state === 'open_invitation' && !result.invitation ?
              <div className="rounded-xl bg-sky-50 p-3 text-xs font-bold leading-6 text-sky-900 ring-1 ring-sky-100" data-testid="instructor-invite-open-other-course">
                {OTHER_COURSE_NOTE}
              </div>
            : null}
          </div>

          {flow.step === 'form' || checking ?
            <button
              type="button"
              onClick={() => void check()}
              disabled={checking || !email.trim()}
              aria-busy={checking}
              data-testid="instructor-invite-check"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-deepBlue px-4 py-3 text-sm font-black text-white transition disabled:cursor-not-allowed disabled:opacity-50"
            >
              {checking ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              متابعة
            </button>
          : null}
        </div>
      : null}

      <ConfirmDialog
        open={confirmCancel}
        title="إلغاء الدعوة؟"
        description="يتوقف الرابط المُرسل عن العمل فورًا، ولن يُنشأ حساب منه. يمكنك دعوة مدرب جديد بعد ذلك."
        confirmLabel="إلغاء الدعوة"
        cancelLabel="تراجع"
        onConfirm={() => void act('cancel')}
        onCancel={() => setConfirmCancel(false)}
      />
    </div>
  )
}
