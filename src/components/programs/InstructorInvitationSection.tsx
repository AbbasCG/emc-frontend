import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Info, Loader2, MailPlus, ShieldAlert, UserPlus, X } from 'lucide-react'
import toast from '@/lib/toast'
import ConfirmDialog from '@/components/feedback/ConfirmDialog'
import {
  InstructorInvitationError,
  cancelInstructorInvitation,
  createInstructorInvitation,
  fetchCourseInstructorInvitation,
  lookupInstructorEmail,
  resendInstructorInvitation,
  type InvitationLookup,
  type InvitationPanel,
} from '@/api/instructorInvitationApi'
import { InvitationPanelCard } from '@/components/programs/InstructorInvitationPanelCard'
import { COURSE_STATE_NOTE, EMAIL_PATTERN, REVIEW_TOAST, announceMail, describeError } from '@/components/programs/instructorInvitationShared'

export type ExistingInstructor = { id: number; name: string; email: string }

// with a course asked about, an open invitation elsewhere comes back without a panel: on another course, or a course-less one from the instructors page
const OTHER_COURSE_NOTE = 'لهذا البريد دعوة مفتوحة على دورة أخرى أو من صفحة المدربين (دون دورة). أكملها أو ألغها من مكانها أولًا.'
const WITHOUT_COURSE_HINT = 'تجدها في «الدعوات المرسلة» بصفحة إدارة المدربين: بعد أن يكمل المدرب بياناته اخترْه هنا من القائمة، أو ألغِ تلك الدعوة ثم ادعُه لهذه الدورة.'
// the course form never sends `without_course`, so a course-less invitation comes back bare (no panel), the same as one on another course
const MAYBE_WITHOUT_COURSE_HINT = 'إن كانت من صفحة المدربين فتجدها في «الدعوات المرسلة» بصفحة إدارة المدربين: بعد أن يكمل المدرب بياناته اخترْه هنا من القائمة، أو ألغِ تلك الدعوة ثم ادعُه لهذه الدورة.'
const NOT_DRAFT_NOTE = 'الدعوة متاحة للدورات في حالة المسودة فقط. أعد الدورة إلى المسودة، أو اختر مدربًا من القائمة.'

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
      else announceMail({ created: outcome.created, renewed: outcome.renewed, mailState: outcome.mailState, mailQueued: outcome.mailQueued, mailPanelState: created.mail.state }, courseId == null ? 'حُفظت المسودة وأُرسلت الدعوة إلى المدرب.' : 'حُفظت البيانات وأُرسلت الدعوة إلى المدرب.')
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
        if (e.code === 'email_has_open_invitation' && e.withoutCourse) {
          setError(`${describeError(e, 'توجد دعوة مفتوحة لهذا البريد من صفحة المدربين.')} ${WITHOUT_COURSE_HINT}`)
          return
        }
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
        announceMail({ created: false, mailState: resent.mailState, mailQueued: resent.mailQueued, mailPanelState: resent.panel.mail.state }, '', true)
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
  // an open invitation is «here» only when it is on THIS saved course; a course-less one (the instructors page's), or any for a course
  // not saved yet, lives elsewhere: never point to «إعادة إرسال الدعوة» on a panel this form does not show
  const openInvitation = result?.state === 'open_invitation' ? result.invitation : null
  const openHere = openInvitation != null && courseId != null && openInvitation.courseId === courseId
  const openElsewhere = result?.state === 'open_invitation' && !openHere

  return (
    <div className="space-y-3" data-testid="instructor-invitation-section">
      {panel ?
        <InvitationPanelCard
          panel={panel}
          notes={COURSE_STATE_NOTE}
          acting={acting}
          onResend={() => void act('resend')}
          onCancel={() => setConfirmCancel(true)}
          onRefresh={() => courseId != null && void loadPanel(courseId)}
          refreshing={panelLoading}
          error={panelError}
        >
          {hasChosenInstructor && panel.state === 'pending' ?
            <p className="mt-2 text-[11px] font-bold leading-6 text-amber-700">اخترتَ مدربًا آخر: تُلغى هذه الدعوة تلقائيًا عند حفظ الدورة.</p>
          : null}
        </InvitationPanelCard>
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

            {openHere && openInvitation ?
              <div className="rounded-xl bg-sky-50 p-3 text-xs font-bold leading-6 text-sky-900 ring-1 ring-sky-100" data-testid="instructor-invite-open-existing">
                توجد دعوة مفتوحة لهذا البريد ({openInvitation.stateLabel}). لا تُرسل دعوة ثانية؛ استخدم «إعادة إرسال الدعوة» من لوحة الدعوة إن كانت لهذه الدورة.
              </div>
            : null}

            {openElsewhere ?
              <div className="rounded-xl bg-sky-50 p-3 text-xs font-bold leading-6 text-sky-900 ring-1 ring-sky-100" data-testid="instructor-invite-open-other-course">
                {OTHER_COURSE_NOTE}
                <span className="mt-1 block" data-testid="instructor-invite-without-course-hint">
                  {openInvitation ? WITHOUT_COURSE_HINT : MAYBE_WITHOUT_COURSE_HINT}
                </span>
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
