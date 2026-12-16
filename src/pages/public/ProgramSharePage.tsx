import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { motion } from 'framer-motion'
import { AlertCircle, Ban, CalendarClock, CheckCircle2, Clock, Copy, ExternalLink, Globe2, Loader2, LogIn, MailWarning, SearchX, Video } from 'lucide-react'
import PublicSeo from '@/components/public/PublicSeo'
import TimezonePrompt from '@/components/profile/TimezonePrompt'
import TimezoneSelect from '@/components/profile/TimezoneSelect'
import { useAuth, useOptionalAuth } from '@/contexts/AuthContext'
import { saveProfileTimezone } from '@/api/profileApi'
import { getApiErrorMessage } from '@/api/apiErrors'
import { resendMyVerification } from '@/api/authApi'
import {
  ProgramNotFoundError,
  fetchProgramShare,
  type ProgramOccurrence,
  type ProgramShare,
  type ShareAction,
} from '@/api/programJourneyApi'
import { copyText } from '@/components/operations/formAdmin/shareUrl'
import { useProgramJoin } from '@/hooks/useProgramJoin'
import { rememberRegistrationSourceFromVisit, sourceFromProgramPageSearch } from '@/utils/registrationSource'
import { captureViaVisit } from '@/api/sourceClaimsApi'
import { displayProgramUrl, programPath, programUrl, publicProgramPath, sameSlug } from '@/utils/programLinks'
import { rememberAfterVerify } from '@/utils/afterVerifyReturn'
import { safeEnrollmentRedirect } from '@/utils/enrollmentRedirect'
import { resolvePublicAssetUrl } from '@/utils/mediaUrl'
import { buildPublicLoginHref } from '@/utils/publicEnrollAuth'
import { NL_REFERENCE_LABEL, formatInstantForViewer, resolveViewerZone, viewOccurrence } from '@/utils/programTime'
import { detectBrowserTimezone, isValidTimezone } from '@/utils/userTimezone'

type View =
  | { kind: 'loading' }
  | { kind: 'not_found' }
  | { kind: 'error'; message: string }
  /** `forSlug`: the route slug this answer was loaded for (an older answer is never used to move the address). */
  | { kind: 'ready'; share: ProgramShare; forSlug: string }

const CARD = 'mx-auto w-full max-w-2xl rounded-3xl bg-white p-6 text-right shadow-emc-lg ring-1 ring-line sm:p-10'
const PRIMARY =
  'inline-flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-customOrange px-7 font-extrabold text-white shadow-lg shadow-orange-100 transition hover:brightness-[1.03] disabled:cursor-not-allowed disabled:opacity-60'
const SECONDARY = 'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-black text-deepBlue transition hover:bg-slate-50 disabled:opacity-60'

/** A server `href` is followed only when it is an internal path (or this very site): never an arbitrary address. */
function internalHref(href: string | null): string | null {
  if (!href) return null
  const direct = safeEnrollmentRedirect(href)
  if (direct) return direct
  try {
    const u = new URL(href)
    if (typeof window !== 'undefined' && u.origin === window.location.origin) return safeEnrollmentRedirect(u.pathname + u.search + u.hash)
  } catch {
    /* not a URL */
  }

  return null
}

function CopyButton({ text, label = 'نسخ الرابط', testId }: { text: string; label?: string; testId?: string }) {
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
    <button type="button" onClick={() => void copy()} data-testid={testId} className={SECONDARY}>
      {state === 'copied' ? <CheckCircle2 size={16} className="text-emerald-600" aria-hidden /> : <Copy size={16} aria-hidden />}
      <span aria-live="polite">{state === 'copied' ? 'تم النسخ' : state === 'failed' ? 'تعذّر النسخ، انسخه يدويًا' : label}</span>
    </button>
  )
}

/** One meeting in the visitor's zone first, then Amsterdam as a reference. */
function OccurrenceTimes({ occ, timezone }: { occ: ProgramOccurrence; timezone: string | null }) {
  const view = viewOccurrence(occ.startsAtUtc, occ.endsAtUtc, timezone)
  if (!view) return <p className="text-sm font-bold text-slate-500">الموعد غير متاح للعرض.</p>
  const { local, reference, zone, dateDiffers } = view

  return (
    <div className="grid gap-1" data-testid={`occurrence-times-${occ.code}`}>
      <p className="text-base font-black text-deepBlue" data-testid="occurrence-date">
        {local.dayName} {local.dateLabel}
      </p>
      <p className="text-sm font-bold text-slate-700">
        <bdi dir="ltr" data-testid="occurrence-range">{local.startLabel} – {local.endLabel}</bdi>
        <span className="ms-2 text-slate-500" data-testid="occurrence-zone">({zone.label})</span>
        {local.endsNextDay ? <span className="ms-2 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-black text-amber-700 ring-1 ring-amber-100" data-testid="occurrence-next-day">ينتهي في اليوم التالي</span> : null}
      </p>
      {reference ?
        <p className="text-xs font-semibold leading-6 text-slate-500" data-testid="occurrence-reference">
          {NL_REFERENCE_LABEL}: {reference.dayName} {reference.dateLabel}، <bdi dir="ltr">{reference.startLabel} – {reference.endLabel}</bdi>
          {reference.endsNextDay ? ' (ينتهي في اليوم التالي)' : ''}
        </p>
      : null}
      {dateDiffers && reference ?
        <p className="text-xs font-bold text-amber-700" data-testid="occurrence-date-differs">
          يختلف اليوم عندك عن يوم الجدول بتوقيت هولندا ({reference.dayName} {reference.dateLabel}).
        </p>
      : null}
    </div>
  )
}

/** The longest a single timer waits: long enough to be cheap, short enough that a throttled background tab catches up quickly. */
const WAIT_RECHECK_MS = 30_000

/**
 * «wait» → «join» without a reload: the share already carries `opensAt`, so the page compares it with the clock on a timer, when the tab
 * becomes visible again and when the window regains focus. The server still decides at the join call (a refusal is shown as such).
 */
function useEffectiveAction(action: ShareAction): ShareAction {
  const opensMs = action.type === 'wait' && action.opensAt ? Date.parse(action.opensAt) : Number.NaN
  const [now, setNow] = useState(() => Date.now())
  const open = Number.isFinite(opensMs) && now >= opensMs

  useEffect(() => {
    if (!Number.isFinite(opensMs)) return
    let timer: number | undefined
    const check = () => {
      window.clearTimeout(timer)
      const current = Date.now()
      setNow(current)
      const remaining = opensMs - current
      if (remaining > 0) timer = window.setTimeout(check, Math.min(remaining + 50, WAIT_RECHECK_MS))
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    // first look asynchronously (a new share may carry a different opening time than the clock last saw)
    timer = window.setTimeout(check, 0)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', check)

    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', check)
    }
  }, [opensMs])

  return action.type === 'wait' && open ? { ...action, type: 'join' } : action
}

export default function ProgramSharePage() {
  const { slug = '', code } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const here = location.pathname + location.search
  const auth = useOptionalAuth()
  // the session is known (not a stale local hint): only then may a `?via=` view hand the stored claim to the server
  const claimsSignedIn = Boolean(auth && !auth.isLoading && auth.user)
  const [view, setView] = useState<View>({ kind: 'loading' })
  const [reload, setReload] = useState(0)
  /** A zone the visitor just saved: it replaces the one the share was loaded with, without waiting for a refetch. */
  const [savedZone, setSavedZone] = useState<string | null>(null)
  const [changingZone, setChangingZone] = useState(false)

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const share = await fetchProgramShare(slug, code)
        if (alive) setView({ kind: 'ready', share, forSlug: slug })
      } catch (e) {
        if (!alive) return
        setView(e instanceof ProgramNotFoundError ? { kind: 'not_found' } : { kind: 'error', message: getApiErrorMessage(e) })
      }
    })()

    return () => {
      alive = false
    }
  }, [slug, code, reload])

  const share = view.kind === 'ready' ? view.share : null
  const actionType = share?.action.type
  const programId = share?.program.id ?? 0
  const search = location.search
  const hash = location.hash

  // An old (alias) slug answers too: the address moves to the canonical one, once, keeping the meeting code, `?src=wa` and the hash.
  // Only an answer loaded for THIS route slug may move it (a stale answer of the previous program never does).
  const canonicalSlug = view.kind === 'ready' && view.forSlug === slug ? view.share.program.slug : ''
  const movedFrom = useRef<string | null>(null)
  useEffect(() => {
    if (!canonicalSlug || sameSlug(canonicalSlug, slug) || movedFrom.current === slug) return
    movedFrom.current = slug
    navigate(programPath(canonicalSlug, code) + search + hash, { replace: true })
  }, [canonicalSlug, slug, code, search, hash, navigate])

  // a registration that starts from this page (on the course page it links to) records where the visitor came in from
  useEffect(() => {
    if (programId > 0) rememberRegistrationSourceFromVisit(programId, sourceFromProgramPageSearch(search))
    // «مصدر رابط التسجيل»: the first platform link (`?via=CODE`) opened for THIS program is its claim; its registration sends it
    if (programId > 0) captureViaVisit('course', programId, search, claimsSignedIn)
  }, [programId, search, claimsSignedIn])

  // Someone who must verify their email will leave for their inbox: remember where to come back to.
  useEffect(() => {
    if (actionType === 'verify_email') rememberAfterVerify(here)
  }, [actionType, here])

  const refresh = useCallback(() => {
    setView({ kind: 'loading' })
    setReload((n) => n + 1)
  }, [])

  const card = CARD

  return (
    <div className="bg-paper pt-20" dir="rtl" lang="ar">
      <PublicSeo title={share?.program.title ?? 'برنامج EMC'} description="موعد برنامجك وخطوة التسجيل والانضمام في منصة EMC." path={here} noIndex />
      <section className="px-4 py-12 sm:px-6 sm:py-20 lg:px-8">
        {view.kind === 'loading' ?
          <div className={`${card} text-center`} role="status" data-testid="program-loading">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-customBlue" aria-hidden />
            <p className="mt-4 text-sm font-bold text-slate-500">جارٍ تحميل البرنامج…</p>
          </div>
        : view.kind === 'not_found' ?
          <div className={`${card} text-center`} role="status" data-testid="program-not-found">
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-slate-50 text-slate-500 ring-1 ring-slate-200">
              <SearchX size={34} />
            </span>
            <h1 className="mt-6 text-lg font-black text-deepBlue">هذا البرنامج غير متاح</h1>
            <p className="mt-2 text-sm font-semibold leading-7 text-slate-500">الرابط غير صحيح أو لم يعد البرنامج منشورًا.</p>
            <Link to="/courses" className={`${SECONDARY} mt-6`}>تصفّح البرامج</Link>
          </div>
        : view.kind === 'error' ?
          <div className={`${card} text-center`} role="alert" data-testid="program-error">
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-red-50 text-red-500 ring-1 ring-red-100">
              <AlertCircle size={34} />
            </span>
            <p className="mt-6 text-lg font-black text-deepBlue">تعذّر تحميل البرنامج الآن</p>
            <p className="mt-2 text-sm font-semibold leading-7 text-slate-500">{view.message}</p>
            <button type="button" onClick={refresh} className={`${SECONDARY} mt-6`}>إعادة المحاولة</button>
          </div>
        : (
          <ReadyCard
            share={view.share}
            code={code ?? null}
            here={here}
            savedZone={savedZone}
            changingZone={changingZone}
            onToggleZone={() => setChangingZone((v) => !v)}
            onZoneSaved={(tz) => {
              setSavedZone(tz)
              setChangingZone(false)
              refresh()
            }}
            onRefresh={refresh}
          />
        )}
      </section>
    </div>
  )
}

function ReadyCard({
  share,
  code,
  here,
  savedZone,
  changingZone,
  onToggleZone,
  onZoneSaved,
  onRefresh,
}: {
  share: ProgramShare
  code: string | null
  here: string
  savedZone: string | null
  changingZone: boolean
  onToggleZone: () => void
  onZoneSaved: (tz: string) => void
  onRefresh: () => void
}) {
  const { program, occurrences, viewer } = share
  // a «wait» turns into «join» by itself once its opening time passes (decided from the data the server already returned)
  const action = useEffectiveAction(share.action)
  const isCourse = program.kind === 'course'
  const cover = resolvePublicAssetUrl(program.coverUrl)

  // Whose clock: a signed-in account's saved zone, otherwise (a guest) the browser's own zone. No zone at all = Amsterdam, said out loud.
  const viewerZoneId = viewer.authenticated ? (savedZone ?? viewer.timezone) : detectBrowserTimezone()
  const zone = resolveViewerZone(viewerZoneId)
  // The change control must never be a dead end: it opens the changer whatever the server says (the prompt hides itself once dismissed
  // or when the saved account zone is set), and a saved zone the runtime rejects is repaired in the changer, not left as a silent fallback.
  const storedZoneRejected = viewer.authenticated && !viewer.needsTimezone && savedZone === null && !isValidTimezone(viewer.timezone)
  const showChanger = viewer.authenticated && (changingZone || storedZoneRejected)
  const showPrompt = viewer.authenticated && viewer.needsTimezone && !showChanger

  return (
    <motion.div className={CARD} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }} data-testid="program-share">
      {cover ?
        <img src={cover} alt="" className="mb-6 h-44 w-full rounded-2xl object-cover sm:h-56" data-testid="program-cover" />
      : null}

      <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1 text-xs font-black text-customBlue ring-1 ring-sky-100" data-testid="program-kind">
        <Video size={14} aria-hidden />
        {isCourse ? 'دورة' : 'ورشة'}
      </span>
      <h1 className="mt-3 text-balance font-display text-2xl font-black tracking-tight text-deepBlue" data-testid="program-title">{program.title}</h1>
      {program.instructorName ? <p className="mt-1 text-sm font-bold text-slate-500">المدرب: {program.instructorName}</p> : null}
      {/* share this joining page itself (never the public /workshops or /courses page) */}
      {program.slug ?
        <div className="mt-3">
          <CopyButton text={programUrl(program.slug)} label="نسخ رابط الصفحة" testId="copy-program-link" />
        </div>
      : null}
      {program.excerpt ? <p className="mt-3 text-sm font-semibold leading-7 text-slate-600">{program.excerpt}</p> : null}
      <p className="mt-3 text-sm font-black text-deepBlue" data-testid="program-price">
        {program.isFree ? 'مجاني' : program.price !== null ? <bdi dir="ltr">{program.price} {program.currency ?? ''}</bdi> : null}
        {share.registration.seatsLeft !== null && share.registration.isOpen ? <span className="ms-3 text-xs font-bold text-slate-500">المقاعد المتبقية: {share.registration.seatsLeft}</span> : null}
      </p>

      {/* the viewer's clock */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200" data-testid="program-zone">
        <p className="flex items-center gap-2 text-xs font-bold text-slate-600">
          <Globe2 size={16} className="text-customBlue" aria-hidden />
          <span>
            الأوقات معروضة {zone.isFallback ? '' : 'حسب '}
            <strong className="text-deepBlue" data-testid="program-zone-label">{zone.label}</strong>
            {zone.isFallback && viewer.authenticated ? ' (لم تحدّد توقيتك بعد)' : ''}
          </span>
        </p>
        {viewer.authenticated ?
          <button type="button" onClick={onToggleZone} className="text-xs font-black text-customBlue hover:text-accent-700" data-testid="program-change-zone">
            غير توقيتي
          </button>
        : null}
      </div>
      {showPrompt ?
        <div className="mt-3" data-testid="program-zone-prompt">
          <TimezonePrompt compact onSaved={onZoneSaved} />
        </div>
      : null}
      {showChanger ? <ZoneChanger current={viewerZoneId} onSaved={onZoneSaved} /> : null}

      {/* the meetings */}
      <div className="mt-6" data-testid="program-meetings">
        {occurrences.length === 0 ?
          <p className="flex items-center gap-2 text-sm font-bold text-slate-500" data-testid="program-no-schedule">
            <CalendarClock size={18} aria-hidden /> سيُعلن موعد اللقاء قريبًا.
          </p>
        : isCourse ?
          <ul className="grid gap-3">
            {occurrences.map((o) => {
              const focused = (code ?? share.focusCode) === o.code
              const cancelled = o.status === 'cancelled'
              const url = programUrl(program.slug, o.code)

              return (
                <li
                  key={o.code}
                  data-testid={`occurrence-row-${o.code}`}
                  data-focused={focused ? 'true' : undefined}
                  className={`rounded-2xl p-4 ring-1 ${focused ? 'bg-sky-50/60 ring-customBlue/40' : 'bg-white ring-slate-200'} ${cancelled ? 'opacity-70' : ''}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-black text-deepBlue">
                      اللقاء {o.sequence}{o.title ? `: ${o.title}` : ''}
                      {focused ? <span className="ms-2 rounded-full bg-customBlue px-2 py-0.5 text-[10px] font-black text-white">هذا اللقاء</span> : null}
                      {cancelled ? <span className="ms-2 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-black text-red-600 ring-1 ring-red-100">أُلغي</span> : null}
                    </p>
                    <CopyButton text={url} label="نسخ رابط اللقاء" testId={`copy-${o.code}`} />
                  </div>
                  <div className={`mt-2 ${cancelled ? 'line-through decoration-slate-400' : ''}`}>
                    <OccurrenceTimes occ={o} timezone={zone.isFallback ? null : zone.timezone} />
                  </div>
                  <p className="mt-2 break-all text-[11px] font-semibold text-slate-400" dir="ltr" data-testid={`share-link-${o.code}`}>{displayProgramUrl(url)}</p>
                </li>
              )
            })}
          </ul>
        : (
          <div className="grid gap-2">
            {occurrences.map((o) => (
              <div key={o.code}>
                {o.status === 'cancelled' ? <p className="mb-1 text-xs font-black text-red-600">أُلغي هذا اللقاء</p> : null}
                <OccurrenceTimes occ={o} timezone={zone.isFallback ? null : zone.timezone} />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-8" data-testid="program-action" data-action={action.type}>
        <ActionArea share={{ ...share, action }} code={code} here={here} zoneId={zone.isFallback ? null : zone.timezone} onRefresh={onRefresh} />
      </div>
    </motion.div>
  )
}

/** «غير توقيتي» for an account that already has a zone (the prompt only appears for one that has none). */
function ZoneChanger({ current, onSaved }: { current: string | null; onSaved: (tz: string) => void }) {
  const { refreshUser } = useAuth()
  const [choice, setChoice] = useState<string | null>(isValidTimezone(current) ? current : detectBrowserTimezone())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    if (!choice || saving) return
    setSaving(true)
    setError('')
    try {
      const saved = await saveProfileTimezone(choice)
      void refreshUser().catch(() => null)
      onSaved(saved.timezone)
    } catch (e) {
      setError(getApiErrorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-3 rounded-2xl border border-sky-100 bg-sky-50/70 p-4" data-testid="program-zone-changer">
      <div className="max-w-md">
        <TimezoneSelect value={choice} onChange={setChoice} compact instanceId="emc-program-zone" ariaLabel="اختر منطقتك الزمنية" invalid={Boolean(error)} disabled={saving} />
      </div>
      {error ? <p role="alert" className="mt-2 text-[12px] font-bold text-red-600">{error}</p> : null}
      <button
        type="button"
        onClick={() => void save()}
        disabled={saving || !choice}
        aria-busy={saving}
        data-testid="program-zone-save"
        className="mt-3 inline-flex h-9 items-center gap-2 rounded-xl bg-customBlue px-4 text-[13px] font-black text-white transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {saving ? <Loader2 size={14} className="animate-spin" aria-hidden /> : null}
        حفظ
      </button>
    </div>
  )
}

function ActionArea({ share, code, here, zoneId, onRefresh }: { share: ProgramShare; code: string | null; here: string; zoneId: string | null; onRefresh: () => void }) {
  const { program, action } = share
  const [now] = useState(() => Date.now())
  // Enrolling happens on the program's public page, at the address of its kind (`/workshops/{slug}` or `/courses/{slug}`).
  const enrollHref = internalHref(action.href) ?? `${publicProgramPath(program.kind === 'course' ? 'courses' : 'workshops', program.slug)}#enroll`

  switch (action.type) {
    case 'login':
      return (
        <>
          <Link to={buildPublicLoginHref(here)} className={PRIMARY} data-testid="action-login">
            <LogIn size={20} aria-hidden />
            سجّل الدخول للتسجيل
          </Link>
          <Reason action={action} />
        </>
      )
    case 'register':
      return (
        <>
          <Link to={enrollHref} className={PRIMARY} data-testid="action-register">سجّل الآن</Link>
          <Reason action={action} />
        </>
      )
    case 'verify_email':
      return <VerifyEmailAction action={action} />
    case 'pay': {
      const href = internalHref(action.href) ?? enrollHref

      return (
        <>
          <Link to={href} className={PRIMARY} data-testid="action-pay">أكمل الدفع</Link>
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
      <button type="button" onClick={() => void resend()} disabled={busy} aria-busy={busy} className={`${SECONDARY} mt-3`} data-testid="action-resend-verification">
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
      <button type="button" onClick={join} disabled={busy} aria-busy={busy} className={PRIMARY} data-testid="action-join">
        {busy ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <ExternalLink size={20} aria-hidden />}
        انضم الآن
      </button>

      {fallbackUrl ?
        <div className="mt-4 rounded-xl bg-sky-50 p-4 ring-1 ring-sky-100" role="status" data-testid="join-fallback">
          <p className="text-xs font-bold leading-6 text-deepBlue">منع المتصفح فتح اللقاء تلقائيًا. افتحه من هنا أو انسخ الرابط:</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <a href={fallbackUrl} target="_blank" rel="noopener noreferrer" className={SECONDARY} data-testid="join-fallback-open">
              <ExternalLink size={16} aria-hidden /> فتح اللقاء
            </a>
            <CopyButton text={fallbackUrl} label="نسخ رابط اللقاء" testId="join-fallback-copy" />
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
              className={`${SECONDARY} mt-3`}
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
    <button type="button" onClick={onDone} className={`${SECONDARY} mt-3`} data-testid="join-recheck">
      وثّقتُ بريدي، حدّث الصفحة
    </button>
  )
}
