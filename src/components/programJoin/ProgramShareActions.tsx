import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Ban, CheckCircle2, Clock, Copy, ExternalLink, Loader2, LogIn, MailWarning } from 'lucide-react'
import { getApiErrorMessage } from '@/api/apiErrors'
import { resendMyVerification } from '@/api/authApi'
import type { ProgramShare, ShareAction } from '@/api/programJourneyApi'
import { copyText } from '@/components/operations/formAdmin/shareUrl'
import { useProgramJoin } from '@/hooks/useProgramJoin'
import { rememberAfterVerify } from '@/utils/afterVerifyReturn'
import { publicProgramPath } from '@/utils/programLinks'
import { buildPublicLoginHref } from '@/utils/publicEnrollAuth'
import { formatInstantForViewer } from '@/utils/programTime'
import { internalHref, SHARE_PRIMARY, SHARE_SECONDARY } from './shareActionUi'

/**
 * The action of a program's share answer (GET /programs/{slug}/share): log in, register, verify the email, pay, wait (with the time
 * joining opens), «انضم الآن», ended, cancelled, closed or unavailable. «انضم الآن» is the ONE join of the program journey
 * (`useProgramJoin` → POST /programs/{slug}/join: server checks, attendance recorded once, meeting link only in its answer). Rendered
 * by the joining page `/programs/{slug}` and, for a registered participant, by the program's public page.
 */

export function ShareCopyButton({ text, label = 'نسخ الرابط', testId }: { text: string; label?: string; testId?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function copy() {
    const ok = await copyText(text)
    setState(ok ? 'copied' : 'failed')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setState('idle'), ok ? 2000 : 4000)
  }

  return (
    <button type="button" onClick={() => void copy()} data-testid={testId} className={SHARE_SECONDARY}>
      {state === 'copied' ? <CheckCircle2 size={16} className="text-emerald-600" aria-hidden /> : <Copy size={16} aria-hidden />}
      <span aria-live="polite">{state === 'copied' ? 'تم النسخ' : state === 'failed' ? 'تعذّر النسخ، انسخه يدويًا' : label}</span>
    </button>
  )
}

export function ShareActionArea({ share, code, here, zoneId, onRefresh }: { share: ProgramShare; code: string | null; here: string; zoneId: string | null; onRefresh: () => void }) {
  const { program, action } = share
  const [now] = useState(() => Date.now())
  // Enrolling happens on the program's public page, at the address of its kind (`/workshops/{slug}` or `/courses/{slug}`).
  const enrollHref = internalHref(action.href) ?? `${publicProgramPath(program.kind === 'course' ? 'courses' : 'workshops', program.slug)}#enroll`

  switch (action.type) {
    case 'login':
      return (
        <>
          <Link to={buildPublicLoginHref(here)} className={SHARE_PRIMARY} data-testid="action-login">
            <LogIn size={20} aria-hidden />
            سجّل الدخول للتسجيل
          </Link>
          <Reason action={action} />
        </>
      )
    case 'register':
      return (
        <>
          <Link to={enrollHref} className={SHARE_PRIMARY} data-testid="action-register">سجّل الآن</Link>
          <Reason action={action} />
        </>
      )
    case 'verify_email':
      return <VerifyEmailAction action={action} />
    case 'pay': {
      const href = internalHref(action.href) ?? enrollHref

      return (
        <>
          <Link to={href} className={SHARE_PRIMARY} data-testid="action-pay">أكمل الدفع</Link>
          <Reason action={action} />
        </>
      )
    }
    case 'wait':
      return (
        <div className="rounded-xl bg-amber-50 p-4 text-amber-800 ring-1 ring-amber-100" role="status" data-testid="action-wait">
          <p className="flex items-center gap-2 text-sm font-black">
            <Clock size={18} aria-hidden />
            {action.opensAt ? `يفتح الانضمام في ${formatInstantForViewer(action.opensAt, zoneId)}` : 'لم يفتح الانضمام بعد.'}
          </p>
          <Reason action={action} />
        </div>
      )
    case 'join':
      return <JoinAction share={share} code={code} here={here} zoneId={zoneId} onRefresh={onRefresh} />
    case 'cancelled': {
      // every meeting cancelled = the whole program was cancelled; the details stay on the page, only the join is closed
      const whole = share.occurrences.length > 0 && share.occurrences.every((o) => o.status === 'cancelled')

      return <Notice testId="action-cancelled" tone="red" title={whole ? 'أُلغي هذا البرنامج' : 'أُلغي هذا اللقاء'} action={action} />
    }
    case 'ended': {
      // every meeting is over = the whole program ended; its details stay on the page, only the join is closed
      const whole = share.occurrences.length > 0 && share.occurrences.every((o) => Date.parse(o.endsAtUtc) < now)

      return <Notice testId="action-ended" tone="slate" title={whole ? 'انتهى هذا البرنامج' : 'انتهى هذا اللقاء'} action={action} />
    }
    case 'closed':
      return <Notice testId="action-closed" tone="amber" title="التسجيل مغلق حاليًا" action={action} />
    default:
      return <Notice testId="action-unavailable" tone="slate" title="البرنامج غير متاح للتسجيل الآن" action={action} />
  }
}

function Reason({ action }: { action: ShareAction }) {
  return action.reasonAr ? <p className="mt-3 text-center text-xs font-semibold leading-6 text-slate-500" data-testid="action-reason">{action.reasonAr}</p> : null
}

function Notice({ testId, tone, title, action }: { testId: string; tone: 'red' | 'amber' | 'slate'; title: string; action: ShareAction }) {
  const cls = tone === 'red' ? 'bg-red-50 text-red-700 ring-red-100' : tone === 'amber' ? 'bg-amber-50 text-amber-800 ring-amber-100' : 'bg-slate-50 text-slate-700 ring-slate-200'

  return (
    <div className={`rounded-xl p-4 ring-1 ${cls}`} role="status" data-testid={testId}>
      <p className="flex items-center gap-2 text-sm font-black">
        <Ban size={18} aria-hidden />
        {title}
      </p>
      {action.reasonAr ? <p className="mt-2 text-xs font-semibold leading-6">{action.reasonAr}</p> : null}
    </div>
  )
}

function VerifyEmailAction({ action }: { action: ShareAction }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  async function resend() {
    if (busy) return
    setBusy(true)
    try {
      setMessage({ ok: true, text: await resendMyVerification() })
    } catch (e) {
      setMessage({ ok: false, text: getApiErrorMessage(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-xl bg-amber-50 p-4 text-amber-900 ring-1 ring-amber-100" data-testid="action-verify-email">
      <p className="flex items-center gap-2 text-sm font-black">
        <MailWarning size={18} aria-hidden />
        وثّق بريدك الإلكتروني أولًا
      </p>
      <p className="mt-2 text-xs font-semibold leading-6">
        {action.reasonAr ?? 'نرسل تفاصيل التسجيل والانضمام إلى بريدك الموثّق. افتح رابط التوثيق في رسالتنا، وبعدها سنعيدك إلى هذه الصفحة.'}
      </p>
      <button type="button" onClick={() => void resend()} disabled={busy} aria-busy={busy} className={`${SHARE_SECONDARY} mt-3`} data-testid="action-resend-verification">
        {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
        إعادة إرسال رابط التوثيق
      </button>
      {message ?
        <p className={`mt-2 text-xs font-bold ${message.ok ? 'text-emerald-700' : 'text-red-600'}`} role="status" data-testid="resend-message">{message.text}</p>
      : null}
    </div>
  )
}

function JoinAction({ share, code, here, zoneId, onRefresh }: { share: ProgramShare; code: string | null; here: string; zoneId: string | null; onRefresh: () => void }) {
  const { program } = share
  const { busy, error, fallbackUrl, join: runJoin } = useProgramJoin()
  // workshop = the shorthand route; a course meeting = the meeting in the address, else the one the SERVER named (`action.target_code`)
  const pathCode = program.kind === 'course' ? code : null
  const targetCode = program.kind === 'course' ? share.action.targetCode : null

  // the meeting this join is about (the address's, else the one the server named; a one-meeting workshop has just one)
  const meetingCode = pathCode ?? share.action.targetCode
  const occurrenceId =
    share.occurrences.find((o) => meetingCode !== null && o.code === meetingCode)?.id ??
    (share.occurrences.length === 1 ? share.occurrences[0]?.id : undefined) ??
    null

  function join() {
    void runJoin({ slug: program.slug, pathCode, targetCode, occurrenceId })
  }

  return (
    <div data-testid="action-join-area">
      <button type="button" onClick={join} disabled={busy} aria-busy={busy} className={SHARE_PRIMARY} data-testid="action-join">
        {busy ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <ExternalLink size={20} aria-hidden />}
        انضم الآن
      </button>

      {fallbackUrl ?
        <div className="mt-4 rounded-xl bg-sky-50 p-4 ring-1 ring-sky-100" role="status" data-testid="join-fallback">
          <p className="text-xs font-bold leading-6 text-deepBlue">منع المتصفح فتح اللقاء تلقائيًا. افتحه من هنا أو انسخ الرابط:</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <a href={fallbackUrl} target="_blank" rel="noopener noreferrer" className={SHARE_SECONDARY} data-testid="join-fallback-open">
              <ExternalLink size={16} aria-hidden /> فتح اللقاء
            </a>
            <ShareCopyButton text={fallbackUrl} label="نسخ رابط اللقاء" testId="join-fallback-copy" />
          </div>
          <input readOnly dir="ltr" value={fallbackUrl} aria-label="رابط اللقاء" onFocus={(e) => e.currentTarget.select()} className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600" data-testid="join-fallback-input" />
        </div>
      : null}

      {error ?
        <div className="mt-4 rounded-xl bg-red-50 p-4 text-red-700 ring-1 ring-red-100" role="alert" data-testid="join-error" data-code={error.code ?? undefined}>
          <p className="text-sm font-black">{error.message}</p>
          {error.code === 'NOT_YET_OPEN' && error.opensAt ?
            <p className="mt-1 text-xs font-bold" data-testid="join-opens-at">يفتح الانضمام في {formatInstantForViewer(error.opensAt, zoneId)}</p>
          : null}
          {error.code === 'NOT_ENROLLED' ?
            <Link
              to={`${publicProgramPath(program.kind === 'course' ? 'courses' : 'workshops', program.slug)}#enroll`}
              className={`${SHARE_SECONDARY} mt-3`}
              data-testid="join-enroll"
            >
              سجّل الآن
            </Link>
          : null}
          {error.code === 'EMAIL_NOT_VERIFIED' ? <VerifyHint here={here} onDone={onRefresh} /> : null}
        </div>
      : null}
    </div>
  )
}

/** After a refused join because the email is unverified: remember the way back and offer the new link. */
function VerifyHint({ here, onDone }: { here: string; onDone: () => void }) {
  useEffect(() => {
    rememberAfterVerify(here)
  }, [here])

  return (
    <button type="button" onClick={onDone} className={`${SHARE_SECONDARY} mt-3`} data-testid="join-recheck">
      وثّقتُ بريدي، حدّث الصفحة
    </button>
  )
}
