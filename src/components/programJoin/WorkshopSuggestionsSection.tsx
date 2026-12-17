import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import CoverImage from '@/components/ui/CoverImage'
import { Link, useLocation, useNavigate } from 'react-router'
import { AlertCircle, CheckCircle2, Clock, ExternalLink, Hourglass, Loader2, MailWarning, Radio, Sparkles } from 'lucide-react'
import { getApiErrorMessage } from '@/api/apiErrors'
import { resendMyVerification } from '@/api/authApi'
import { registerSignedInForCourse } from '@/api/registrationsApi'
import { notifyStudentScopeRefresh } from '@/api/studentApi'
import { STUDENT_SCOPE_REFRESH_EVENT } from '@/api/studentApi'
import {
  PROGRAM_JOIN_REFRESH_EVENT,
  fetchWorkshopSuggestions,
  reportSuggestionEngaged,
  reportSuggestionSeen,
  type SuggestionCta,
  type WorkshopSuggestion,
  type WorkshopSuggestions,
} from '@/api/studentProgramJoinApi'
import { useAuth } from '@/contexts/AuthContext'
import { closeTab, useProgramJoin } from '@/hooks/useProgramJoin'
import { rememberAfterVerify } from '@/utils/afterVerifyReturn'
import { formatPrice } from '@/utils/course'
import { resolvePublicAssetUrl } from '@/utils/mediaUrl'
import { formatParticipantInstant, formatParticipantRange } from '@/utils/programTime'
import { programPath } from '@/utils/programLinks'
import { programPageHrefFromSuggestion, rememberRegistrationSource } from '@/utils/registrationSource'
import { JOIN_CARDS_REFRESH_MS } from './joinClock'
import { JOIN_PRIMARY } from './joinCardUi'
import { usePolledLoad } from './usePolledLoad'
import { sessionFlag, setSessionFlag, suggestionSeenKey, useProgramJoinCards } from './programJoinContext'

const SECONDARY =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-customBlue/30 bg-white px-5 text-sm font-extrabold text-deepBlue transition hover:bg-customBlue/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue'

const REFRESH_EVENTS = [PROGRAM_JOIN_REFRESH_EVENT, STUDENT_SCOPE_REFRESH_EVENT] as const
/** setTimeout's ceiling is ~24.8 days; a boundary further away is reached by the regular reloads anyway. */
const MAX_TIMER_MS = 6 * 3600_000

/** A registration the server left waiting (the only waiting state is an unpaid one): it is not joined from here. */
function isPendingStatus(status: string | null): boolean {
  return status !== null && /pending|wait/i.test(status)
}

/** The fee in the program's own currency («25,00 US$»); EUR formatting when the server named none. */
function formatFee(price: number, currency: string | null): string {
  if (!currency) return formatPrice(price)
  try {
    return new Intl.NumberFormat('nl-NL', { style: 'currency', currency }).format(price)
  } catch {
    return `${price} ${currency}`
  }
}

/**
 * «ورش يمكنك الانضمام إليها» on the student dashboard: up to two workshops the SERVER suggests, each with the action it chose (`cta`).
 * Viewing never registers anyone; a view is reported once per session per workshop when half the card is on screen. After a
 * registration both this list and the join cards are fetched again, so the workshop moves to the join card at once.
 */
export default function WorkshopSuggestionsSection() {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const { cards } = useProgramJoinCards()
  /** The last answer, with the account it was loaded for: another account (impersonation ended, sign-in) never sees it. */
  const [state, setState] = useState<(WorkshopSuggestions & { offsetMs: number; userId: number | string }) | null>(null)
  /** Request numbers: the latest started, and the latest whose answer is on screen. Only an answer older than that one is dropped. */
  const started = useRef(0)
  const applied = useRef(0)

  // a new `load` per account: the poller restarts (and loads at once) when the account changes
  const load = useCallback(async () => {
    if (userId === null) return
    const mine = ++started.current
    try {
      const next = await fetchWorkshopSuggestions()
      if (mine < applied.current) return
      applied.current = mine
      const serverMs = next.serverNow ? Date.parse(next.serverNow) : Number.NaN
      setState({ ...next, userId, offsetMs: Number.isFinite(serverMs) ? serverMs - Date.now() : 0 })
    } catch (e) {
      if (mine < applied.current) return
      throw e
    }
  }, [userId])
  const data = state !== null && userId !== null && state.userId === userId ? state : null

  // at mount, every minute while visible, on focus, after a registration (any surface), retried with backoff when a load fails
  usePolledLoad(load, { enabled: userId !== null, intervalMs: JOIN_CARDS_REFRESH_MS, events: REFRESH_EVENTS })

  // and exactly when a suggested workshop's join window opens or it ends: the server's action changes then
  // (e.g. «عرض التفاصيل والتسجيل» becomes «سجّل وانضم»)
  useEffect(() => {
    if (!data || data.items.length === 0) return
    const now = Date.now() + data.offsetMs
    let next: number | null = null
    for (const s of data.items) {
      for (const iso of [s.occurrence.opensAt, s.occurrence.endsAt]) {
        const t = Date.parse(iso)
        if (Number.isFinite(t) && t > now && (next === null || t < next)) next = t
      }
    }
    if (next === null) return
    const timer = window.setTimeout(() => {
      load().catch(() => {
        /* the regular reload catches up */
      })
    }, Math.min(next - now + 250, MAX_TIMER_MS))

    return () => window.clearTimeout(timer)
  }, [data, load])

  // every listener of a registration change: the join cards in the dashboard shell, this list, the enrollments on the page
  const refreshAll = useCallback(() => notifyStudentScopeRefresh(), [])

  if (userId === null || !data || data.items.length === 0) return null
  const hint = data.timezoneHint ?? cards?.timezoneHint ?? null

  return (
    <section aria-labelledby="workshop-suggestions-title" className="space-y-3" data-testid="workshop-suggestions">
      <h2 id="workshop-suggestions-title" className="flex items-center gap-2 text-base font-black text-deepBlue">
        <Sparkles size={18} className="text-customOrange" aria-hidden />
        ورش يمكنك الانضمام إليها
      </h2>
      <ul className="grid gap-3 md:grid-cols-2">
        {data.items.map((s) => (
          <SuggestionCard key={`${data.userId}:${s.course.id}`} suggestion={s} userId={data.userId} timezoneHint={hint} onRegistered={refreshAll} />
        ))}
      </ul>
    </section>
  )
}

function SuggestionCard({
  suggestion,
  userId,
  timezoneHint,
  onRegistered,
}: {
  suggestion: WorkshopSuggestion
  userId: number | string
  timezoneHint: string | null
  onRegistered: () => void
}) {
  const { course, occurrence } = suggestion
  const ref = useRef<HTMLLIElement>(null)
  const cover = resolvePublicAssetUrl(course.coverUrl)

  // a view counts once per session per workshop, when at least half of the card is on screen
  useEffect(() => {
    const el = ref.current
    const key = suggestionSeenKey(userId, course.id)
    if (!el || sessionFlag(key) || typeof IntersectionObserver === 'undefined') return
    let active = true
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting && e.intersectionRatio >= 0.5)) return
        // a card that has left the screen (another account, a newer list) never reports, even if a late callback arrives
        if (!active || sessionFlag(key)) return
        setSessionFlag(key)
        observer.disconnect()
        void reportSuggestionSeen(course.id)
      },
      { threshold: [0.5] },
    )
    observer.observe(el)

    return () => {
      active = false
      observer.disconnect()
    }
  }, [userId, course.id])

  return (
    <li ref={ref} className="flex flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200" data-testid="suggestion-card" data-course={course.id}>
      {cover ? <CoverImage src={cover} alt="" /> : null}
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="text-sm font-black leading-7 text-deepBlue">{course.title}</h3>
        {course.benefit ? <p className="text-xs font-semibold leading-6 text-slate-600">{course.benefit}</p> : null}
        {suggestion.liveNow ?
          <p className="inline-flex w-fit items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-black text-emerald-800 ring-1 ring-emerald-200" data-testid="suggestion-live">
            <Radio size={14} aria-hidden />
            جارية الآن
          </p>
        : <p className="flex items-start gap-1.5 text-xs font-semibold leading-6 text-slate-600" data-testid="suggestion-time">
            <Clock size={14} className="mt-1 shrink-0" aria-hidden />
            {formatParticipantRange(occurrence.startsAt, occurrence.endsAt, timezoneHint)}
          </p>
        }
        {suggestion.registration.mode === 'payment' && suggestion.registration.price !== null ?
          <p className="text-xs font-bold text-slate-600" data-testid="suggestion-fee">الرسوم: {formatFee(suggestion.registration.price, suggestion.registration.currency)}</p>
        : null}
        <div className="mt-auto pt-2">
          <SuggestionAction suggestion={suggestion} timezoneHint={timezoneHint} onRegistered={onRegistered} />
        </div>
      </div>
    </li>
  )
}

/**
 * The engage report for one card (see `reportSuggestionEngaged`): awaited before the action, ≤ 3 s, never throws. A super admin
 * previewing an account (impersonation is read-only) records nothing, silently.
 */
function useEngage(courseId: number): (cta: SuggestionCta) => Promise<void> {
  const { isImpersonating } = useAuth()

  return useCallback(
    (cta: SuggestionCta) => (isImpersonating ? Promise.resolve() : reportSuggestionEngaged(courseId, cta).catch(() => undefined)),
    [courseId, isImpersonating],
  )
}

/**
 * A suggestion link that reports the click first, then navigates in the app. A modified click (new tab / window) is left to the
 * browser and the report is sent without waiting, since this page stays open anyway.
 */
function EngageLink({
  to,
  cta,
  courseId,
  onClick,
  className,
  testId,
  children,
}: {
  to: string
  cta: SuggestionCta
  courseId: number
  onClick?: () => void
  className: string
  testId: string
  children: ReactNode
}) {
  const navigate = useNavigate()
  const engage = useEngage(courseId)
  const [leaving, setLeaving] = useState(false)

  function handle(e: MouseEvent<HTMLAnchorElement>) {
    onClick?.()
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      void engage(cta)
      return
    }
    e.preventDefault()
    if (leaving) return
    setLeaving(true)
    void engage(cta).then(() => navigate(to))
  }

  return (
    <Link to={to} onClick={handle} aria-busy={leaving || undefined} className={className} data-testid={testId}>
      {leaving ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
      {children}
    </Link>
  )
}

function SuggestionAction({
  suggestion,
  timezoneHint,
  onRegistered,
}: {
  suggestion: WorkshopSuggestion
  timezoneHint: string | null
  onRegistered: () => void
}) {
  const { course } = suggestion
  const href = programPageHrefFromSuggestion(course.slug)
  const remember = () => rememberRegistrationSource(course.id, 'dashboard_suggestion')

  switch (suggestion.cta) {
    case 'register_and_join':
      return <RegisterAndJoin suggestion={suggestion} timezoneHint={timezoneHint} onRegistered={onRegistered} />
    case 'details_and_register':
      return (
        <EngageLink to={href} cta="details_and_register" courseId={course.id} onClick={remember} className={SECONDARY} testId="suggestion-details">
          عرض التفاصيل والتسجيل
        </EngageLink>
      )
    case 'pay':
      return (
        <EngageLink to={href} cta="pay" courseId={course.id} onClick={remember} className={SECONDARY} testId="suggestion-pay">
          سجّل وادفع الرسوم
        </EngageLink>
      )
    case 'request':
      // `request` (approval mode) is not an action the engage endpoint accepts: the link reports nothing
      return (
        <EngageLink to={href} cta="request" courseId={course.id} onClick={remember} className={SECONDARY} testId="suggestion-request">
          اطلب التسجيل
        </EngageLink>
      )
    case 'pending':
      // the only waiting registration is an unpaid one; checkout picks the same row up again. Same tagged link as the other
      // suggestion actions, so the program page never claims `share_link` for it
      return (
        <div className="flex flex-wrap items-center gap-3" data-testid="suggestion-pending">
          <p className="flex items-center gap-1.5 text-xs font-black text-amber-800" role="status">
            <Hourglass size={14} aria-hidden />
            بانتظار الدفع
          </p>
          <EngageLink to={href} cta="pending" courseId={course.id} onClick={remember} className={SECONDARY} testId="suggestion-complete-payment">
            أكمل الدفع
          </EngageLink>
        </div>
      )
    case 'verify_email':
      // not an engage action: nothing is reported, the card only offers the verification email
      return <VerifyEmailSuggestion reasonAr={suggestion.reasonAr} />
  }
}

/**
 * An unverified account with an earlier guest registration (same email) for this workshop: verification links that registration to
 * the account. Same resend + return flow as the program page: the way back here is remembered before the email is requested, and the
 * server's own message is shown (sent / please wait / already verified).
 */
function VerifyEmailSuggestion({ reasonAr }: { reasonAr: string | null }) {
  const { pathname, search } = useLocation()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  async function resend() {
    if (busy) return
    setBusy(true)
    setMessage(null)
    rememberAfterVerify(`${pathname}${search}`)
    try {
      setMessage({ ok: true, text: await resendMyVerification() })
    } catch (e) {
      setMessage({ ok: false, text: getApiErrorMessage(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2" data-testid="suggestion-verify-email">
      <p className="flex items-start gap-1.5 text-xs font-bold leading-6 text-amber-900" data-testid="suggestion-reason">
        <MailWarning size={14} className="mt-1 shrink-0" aria-hidden />
        <span className="min-w-0 break-words">{reasonAr ?? 'وثّق بريدك الإلكتروني لربط تسجيلك السابق بحسابك'}</span>
      </p>
      <button type="button" onClick={() => void resend()} disabled={busy} aria-busy={busy} className={SECONDARY} data-testid="suggestion-resend-verification">
        {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
        أرسل رابط التوثيق
      </button>
      {message ?
        <p className={`text-xs font-bold leading-6 ${message.ok ? 'text-emerald-700' : 'text-red-600'}`} role="status" data-testid="suggestion-resend-message">
          {message.text}
        </p>
      : null}
    </div>
  )
}

/**
 * «سجّل وانضم»: one click reports the engagement, registers this account with `source: dashboard_suggestion` (the course page's own endpoint) and, when the
 * registration is active and joining is open, joins through the shared join. The meeting tab is opened inside the click (popup-safe).
 */
function RegisterAndJoin({ suggestion, timezoneHint, onRegistered }: { suggestion: WorkshopSuggestion; timezoneHint: string | null; onRegistered: () => void }) {
  const { course } = suggestion
  const { busy, error, fallbackUrl, join } = useProgramJoin()
  const engage = useEngage(course.id)
  const [pendingNote, setPendingNote] = useState<string | null>(null)

  async function run() {
    setPendingNote(null)
    rememberRegistrationSource(course.id, 'dashboard_suggestion')
    let registered = false
    try {
      await join({ slug: course.slug, occurrenceId: suggestion.occurrence.id || null }, async (tab) => {
        // the tab is already open (popup-safe); the click is recorded before the registration so the server can attribute it
        await engage('register_and_join')
        const r = await registerSignedInForCourse(course.id, 'dashboard_suggestion')
        registered = true
        if (r.checkoutUrl) {
          closeTab(tab)
          window.location.assign(r.checkoutUrl)
          return false
        }
        if (isPendingStatus(r.status)) {
          setPendingNote('تم استلام تسجيلك وهو بانتظار الدفع. أكمل الدفع ليظهر زر الانضمام.')
          return false
        }

        return true
      })
    } finally {
      // registered (joined or not): the workshop leaves the suggestions and shows up in the join card
      if (registered) onRegistered()
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => void run()} disabled={busy} aria-busy={busy} className={JOIN_PRIMARY} data-testid="suggestion-register-join">
        {busy ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <ExternalLink size={18} aria-hidden />}
        سجّل وانضم
      </button>
      {pendingNote ?
        <div className="text-xs font-bold leading-6 text-amber-800" role="status" data-testid="suggestion-register-pending">
          <p className="flex items-start gap-1.5">
            <CheckCircle2 size={14} className="mt-1 shrink-0" aria-hidden />
            {pendingNote}
          </p>
          <Link to={programPath(course.slug)} className="underline underline-offset-2">
            أكمل الدفع
          </Link>
        </div>
      : null}
      {fallbackUrl ?
        <p className="text-xs font-bold leading-6 text-deepBlue" role="status" data-testid="join-fallback">
          منع المتصفح فتح اللقاء تلقائيًا.{' '}
          <a href={fallbackUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            افتح اللقاء من هنا
          </a>
        </p>
      : null}
      {error ?
        <div className="rounded-lg bg-red-50 px-3 py-2 text-xs font-bold leading-6 text-red-700 ring-1 ring-red-100" role="alert" data-testid="join-error" data-code={error.code ?? undefined}>
          <p className="flex items-start gap-1.5">
            <AlertCircle size={14} className="mt-1 shrink-0" aria-hidden />
            <span>{error.message}</span>
          </p>
          {error.code === 'NOT_YET_OPEN' && error.opensAt ?
            <p data-testid="join-opens-at">يفتح الانضمام في {formatParticipantInstant(error.opensAt, timezoneHint)}</p>
          : null}
        </div>
      : null}
    </div>
  )
}
