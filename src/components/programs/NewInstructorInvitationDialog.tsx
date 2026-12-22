import { useEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Loader2, MailPlus, ShieldAlert, UserPlus, UserSearch } from 'lucide-react'
import ConfirmDialog from '@/components/feedback/ConfirmDialog'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import {
  InstructorInvitationError,
  cancelInstructorInvitation,
  createStandaloneInstructorInvitation,
  lookupInstructorEmail,
  resendInstructorInvitation,
  type InvitationLookup,
  type InvitationPanel,
} from '@/api/instructorInvitationApi'
import { InvitationPanelCard } from '@/components/programs/InstructorInvitationPanelCard'
import { EMAIL_PATTERN, REVIEW_TOAST, STANDALONE_STATE_NOTE, announceMail, describeError, dialogToastPlacement, toastAt } from '@/components/programs/instructorInvitationShared'

/** An instructor the lookup / a refusal pointed at: the page opens it (by profile id, else by email). */
export type FoundInstructor = { id: number | null; name: string; email: string }

type Step = 'form' | 'checking' | 'result' | 'sending'

const OPEN_ELSEWHERE_NOTE = 'لهذا البريد دعوة مفتوحة على دورة. أكملها أو ألغها من صفحة الدورة أولًا.'

type Props = {
  open: boolean
  onClose: () => void
  /** An invitation was created / resent / cancelled: the «الدعوات المرسلة» list reloads. */
  onChanged: () => void
  /** The email already belongs to an instructor: show that instructor instead of inviting. */
  onShowInstructor: (instructor: FoundInstructor) => void
}

/**
 * «دعوة مدرب جديد» from the instructors page: an invitation with NO course. Staff type the email only; the instructor gets a link and
 * fills in their own name, specialty, bio, photo and password, then shows up in the instructors list and can be chosen in any program.
 *
 * Same flow as the course form's: look the email up first (already an instructor → open them; an account to review → refer it; an open
 * invitation → show it), then send; the invitation card follows with its state, the message state, resend and cancel.
 * Mount it with a new `key` per opening so every opening starts clean.
 */
export default function NewInstructorInvitationDialog({ open, onClose, onChanged, onShowInstructor }: Props) {
  const [email, setEmail] = useState('')
  const [step, setStep] = useState<Step>('form')
  const [lookup, setLookup] = useState<InvitationLookup | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [offered, setOffered] = useState<FoundInstructor | null>(null)
  const [panel, setPanel] = useState<InvitationPanel | null>(null)
  const [panelNote, setPanelNote] = useState<string | null>(null)
  const [panelError, setPanelError] = useState<string | null>(null)
  const [acting, setActing] = useState<'resend' | 'cancel' | null>(null)
  const [confirmCancel, setConfirmCancel] = useState(false)
  // two quick presses in the same tick still send ONE request
  const busy = useRef(false)
  // when the form gives way to the invitation card, focus moves to «دعوة مدرب آخر» (the form field that had it is gone)
  const anotherRef = useRef<HTMLButtonElement>(null)
  const hasPanel = panel != null
  useEffect(() => {
    if (hasPanel) anotherRef.current?.focus()
  }, [hasPanel])

  const checking = step === 'checking'
  const sending = step === 'sending'

  function startOver() {
    setEmail('')
    setStep('form')
    setLookup(null)
    setError(null)
    setOffered(null)
    setPanel(null)
    setPanelNote(null)
    setPanelError(null)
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
    setOffered(null)
    setStep('checking')
    try {
      // the course-less lookup: with `without_course` the server describes an open course-less invitation with its panel
      const found = await lookupInstructorEmail(value, null, { withoutCourse: true })
      if (found.state === 'open_invitation' && found.invitation) {
        // the open invitation itself is shown (with resend / cancel when allowed): no second one is sent
        setPanel(found.invitation)
        setPanelNote('توجد دعوة مفتوحة لهذا البريد؛ لم تُرسل دعوة ثانية.')
        setStep('form')
        return
      }
      setLookup(found)
      setStep('result')
    } catch (e) {
      setStep('form')
      setError(describeError(e, 'تعذّر فحص البريد الآن.'))
    } finally {
      busy.current = false
    }
  }

  /** For an email of an account that is not an instructor the server stores the invitation for review (no message, no account change). */
  async function send() {
    if (busy.current) return
    busy.current = true
    setError(null)
    setOffered(null)
    setStep('sending')
    try {
      const outcome = await createStandaloneInstructorInvitation(email.trim())
      setPanel(outcome.panel)
      setPanelNote(null)
      setStep('form')
      if (outcome.panel.state === 'needs_review') toastAt('warning', REVIEW_TOAST, dialogToastPlacement())
      else announceMail({ created: outcome.created, renewed: outcome.renewed, mailState: outcome.mailState, mailQueued: outcome.mailQueued, mailPanelState: outcome.panel.mail.state }, 'أُرسلت الدعوة إلى المدرب.', false, dialogToastPlacement())
      onChanged()
    } catch (e) {
      setStep('result')
      if (e instanceof InstructorInvitationError) {
        // instructor_exists (or any refusal naming the instructor): offer to open them instead
        if (e.instructor) setOffered(e.instructor)
        if (e.panel) {
          // the refusal came with the invitation row: the card shows it, and the server's reason sits on the card
          setPanel(e.panel)
          setPanelNote(null)
          setStep('form')
          onChanged()
          if (e.code === 'account_needs_review') {
            toastAt('warning', REVIEW_TOAST, dialogToastPlacement())
            return
          }
          setPanelError(describeError(e, e.code === 'invitation_expired' ? 'تعذّر تجديد الدعوة المنتهية.' : 'تعذّر إنشاء الدعوة.'))
          return
        }
      }
      setError(describeError(e, 'تعذّر إنشاء الدعوة.'))
    } finally {
      busy.current = false
    }
  }

  async function act(kind: 'resend' | 'cancel') {
    if (!panel || busy.current) return
    busy.current = true
    setActing(kind)
    setConfirmCancel(false)
    setPanelError(null)
    try {
      // an open invitation found by the lookup may belong to a course: its own routes are used
      if (kind === 'resend') {
        const resent = await resendInstructorInvitation(panel.courseId, panel.id)
        setPanel(resent.panel)
        announceMail({ created: false, mailState: resent.mailState, mailQueued: resent.mailQueued, mailPanelState: resent.panel.mail.state }, '', true, dialogToastPlacement())
      } else {
        setPanel(await cancelInstructorInvitation(panel.courseId, panel.id))
        toastAt('success', 'أُلغيت الدعوة.', dialogToastPlacement())
      }
      setPanelNote(null)
      onChanged()
    } catch (e) {
      if (e instanceof InstructorInvitationError) {
        // a refusal may carry the row's new state (e.g. the address became an instructor meanwhile) and that instructor
        if (e.panel) {
          setPanel(e.panel)
          onChanged()
        }
        if (e.instructor) setOffered(e.instructor)
      }
      setPanelError(describeError(e, 'تعذّر تنفيذ الإجراء.'))
    } finally {
      busy.current = false
      setActing(null)
    }
  }

  const result = step === 'result' ? lookup : null

  return (
    <CenteredDialog
      open={open}
      onClose={onClose}
      size="md"
      eyebrow="إدارة المدربين"
      title="دعوة مدرب جديد"
      subtitle="رابط يكمل منه المدرب بياناته بنفسه"
      leading={
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-customBlue/10 text-customBlue">
          <UserPlus className="h-5 w-5" aria-hidden />
        </span>
      }
      busy={checking || sending || acting !== null}
      testId="new-instructor-invitation-dialog"
      footer={(requestClose) => (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {panel ?
            <button
              ref={anotherRef}
              type="button"
              onClick={startOver}
              disabled={acting !== null}
              data-testid="new-instructor-invite-another"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-black text-deepBlue transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40 disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" aria-hidden />
              دعوة مدرب آخر
            </button>
          : null}
          <button
            type="button"
            onClick={requestClose}
            disabled={checking || sending || acting !== null}
            className="inline-flex min-h-10 items-center rounded-xl bg-slate-100 px-4 py-2 text-xs font-black text-deepBlue transition hover:bg-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40 disabled:opacity-50"
          >
            {panel ? 'تم' : 'إغلاق'}
          </button>
        </div>
      )}
    >
      {panel ?
        <div className="space-y-3" aria-live="polite">
          {panelNote ?
            <p className="rounded-xl bg-sky-50 p-3 text-xs font-bold leading-6 text-sky-900 ring-1 ring-sky-100" data-testid="new-instructor-invite-open-existing">
              {panelNote}
            </p>
          : null}
          <InvitationPanelCard
            panel={panel}
            notes={STANDALONE_STATE_NOTE}
            acting={acting}
            onResend={() => void act('resend')}
            onCancel={() => setConfirmCancel(true)}
            error={panelError}
          >
            {offered ?
              <button
                type="button"
                onClick={() => onShowInstructor(offered)}
                data-testid="new-instructor-invite-show-offered"
                className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[11px] font-black text-deepBlue ring-1 ring-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/50"
              >
                <UserSearch className="h-3.5 w-3.5" aria-hidden />
                عرض {offered.name || 'المدرب'}
              </button>
            : null}
          </InvitationPanelCard>
        </div>
      : <div className="space-y-4 text-right" data-testid="new-instructor-invite-form">
          <p className="text-xs font-semibold leading-6 text-slate-600">
            نطلب البريد فقط. يصل المدرب رابط صالح لمدة 72 ساعة يكمل منه اسمه وتخصصه ونبذته وصورته وكلمة مروره، ثم يظهر في قائمة المدربين ويمكن
            اختياره عند إنشاء البرامج.
          </p>

          <div>
            <label htmlFor="new-instructor-invite-email" className="block text-[12px] font-black text-deepBlue">
              بريد المدرب الإلكتروني
            </label>
            <input
              id="new-instructor-invite-email"
              type="email"
              dir="ltr"
              inputMode="email"
              autoComplete="off"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                setError(null)
                setOffered(null)
                if (step === 'result') setStep('form')
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (step === 'form') void check()
                }
              }}
              disabled={checking || sending}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'new-instructor-invite-error' : undefined}
              data-testid="new-instructor-invite-email"
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-left text-sm font-semibold text-deepBlue outline-none focus:border-customBlue focus:ring-2 focus:ring-customBlue/20"
              placeholder="name@example.com"
            />
          </div>

          {error ?
            <div id="new-instructor-invite-error" role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-rose-700 ring-1 ring-rose-100" data-testid="new-instructor-invite-error">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <div className="min-w-0 text-xs font-bold leading-6">
                <p>{error}</p>
                {offered ?
                  <button
                    type="button"
                    onClick={() => onShowInstructor(offered)}
                    data-testid="new-instructor-invite-show-offered"
                    className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[11px] font-black text-deepBlue ring-1 ring-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/50"
                  >
                    <UserSearch className="h-3.5 w-3.5" aria-hidden />
                    عرض {offered.name || 'هذا المدرب'}
                  </button>
                : null}
              </div>
            </div>
          : null}

          {/* the lookup answer is announced to screen readers when it appears */}
          <div aria-live="polite" data-testid="new-instructor-invite-result" className="space-y-3">
            {result?.state === 'available' ?
              <div className="space-y-3 rounded-xl bg-white p-3 ring-1 ring-slate-200" data-testid="new-instructor-invite-confirm">
                <p className="text-xs font-bold leading-6 text-slate-700">البريد متاح. ستُرسل الدعوة إلى:</p>
                <p className="break-all text-sm font-black text-deepBlue">
                  <bdi dir="ltr">{email.trim()}</bdi>
                </p>
                <button
                  type="button"
                  onClick={() => void send()}
                  disabled={sending}
                  aria-busy={sending}
                  data-testid="new-instructor-invite-send"
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-customOrange px-4 py-3 text-sm font-black text-white shadow-md transition focus:outline-none focus-visible:ring-2 focus-visible:ring-customOrange/50 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <MailPlus className="h-4 w-4" aria-hidden />}
                  إرسال الدعوة
                </button>
              </div>
            : null}

            {result?.state === 'instructor' && result.instructor ?
              <div className="space-y-2 rounded-xl bg-emerald-50 p-3 ring-1 ring-emerald-100" data-testid="new-instructor-invite-existing">
                <p className="flex items-start gap-2 text-xs font-bold leading-6 text-emerald-800">
                  <CheckCircle2 className="mt-1 h-4 w-4 shrink-0" aria-hidden />
                  {result.instructor.id != null ?
                    `هذا البريد لمدرب موجود: ${result.instructor.name || 'بدون اسم'}. لا حاجة لدعوة؛ يمكن اختياره مباشرة عند إنشاء البرامج.`
                  : `هذا البريد لحساب مدرب (${result.instructor.name || 'بدون اسم'}) لكن ملفه التدريبي غير مكتمل بعد. أكمل ملفه من قائمة المدربين بدل إرسال دعوة.`}
                </p>
                <button
                  type="button"
                  onClick={() => result.instructor && onShowInstructor(result.instructor)}
                  data-testid="new-instructor-invite-show-existing"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-deepBlue px-4 py-2 text-xs font-black text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/50 focus-visible:ring-offset-2"
                >
                  <UserSearch className="h-4 w-4" aria-hidden />
                  عرض المدرب
                </button>
              </div>
            : null}

            {result?.state === 'needs_review' ?
              <div className="space-y-3 rounded-xl bg-amber-50 p-3 ring-1 ring-amber-100" data-testid="new-instructor-invite-review">
                <p className="text-xs font-bold leading-6 text-amber-800">هذا البريد يخص حسابًا قائمًا ويحتاج إلى مراجعة مسؤول مخوَّل.</p>
                <p className="text-[11px] font-bold leading-6 text-amber-900">
                  لا تُرسل دعوة، ولا يتغيّر دور الحساب ولا صلاحياته من هنا. «إحالة للمراجعة» تعرض الطلب على مسؤول مخوَّل ليقرر عبر المسار المعتمد.
                </p>
                <button
                  type="button"
                  onClick={() => void send()}
                  disabled={sending}
                  aria-busy={sending}
                  data-testid="new-instructor-invite-refer"
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-deepBlue px-4 py-3 text-sm font-black text-white transition focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/50 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ShieldAlert className="h-4 w-4" aria-hidden />}
                  إحالة للمراجعة
                </button>
              </div>
            : null}

            {result?.state === 'open_invitation' ?
              <div className="rounded-xl bg-sky-50 p-3 text-xs font-bold leading-6 text-sky-900 ring-1 ring-sky-100" data-testid="new-instructor-invite-open-elsewhere">
                {OPEN_ELSEWHERE_NOTE}
              </div>
            : null}
          </div>

          {step === 'form' || checking ?
            <button
              type="button"
              onClick={() => void check()}
              disabled={checking || !email.trim()}
              aria-busy={checking}
              data-testid="new-instructor-invite-check"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-deepBlue px-4 py-3 text-sm font-black text-white transition focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/50 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {checking ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              متابعة
            </button>
          : null}
        </div>
      }

      <ConfirmDialog
        open={confirmCancel}
        title="إلغاء الدعوة؟"
        description="يتوقف الرابط المُرسل عن العمل فورًا، ولن يُنشأ حساب منه. يمكنك دعوة المدرب من جديد بعد ذلك."
        confirmLabel="إلغاء الدعوة"
        cancelLabel="تراجع"
        onConfirm={() => void act('cancel')}
        onCancel={() => setConfirmCancel(false)}
      />
    </CenteredDialog>
  )
}
