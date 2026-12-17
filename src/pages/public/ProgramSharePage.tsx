import { useCallback, useEffect, useRef, useState } from 'react'
import CoverImage from '@/components/ui/CoverImage'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { motion } from 'framer-motion'
import { AlertCircle, CalendarClock, Globe2, Loader2, SearchX, Video } from 'lucide-react'
import PublicSeo from '@/components/public/PublicSeo'
import TimezonePrompt from '@/components/profile/TimezonePrompt'
import TimezoneSelect from '@/components/profile/TimezoneSelect'
import { useAuth, useOptionalAuth } from '@/contexts/AuthContext'
import { saveProfileTimezone } from '@/api/profileApi'
import { getApiErrorMessage } from '@/api/apiErrors'
import {
  ProgramNotFoundError,
  fetchProgramShare,
  type ProgramOccurrence,
  type ProgramShare,
} from '@/api/programJourneyApi'
import { ShareActionArea, ShareCopyButton } from '@/components/programJoin/ProgramShareActions'
import { SHARE_SECONDARY, useEffectiveAction } from '@/components/programJoin/shareActionUi'
import { rememberRegistrationSourceFromVisit, sourceFromProgramPageSearch } from '@/utils/registrationSource'
import { captureViaVisit } from '@/api/sourceClaimsApi'
import { displayProgramUrl, programPath, programUrl, sameSlug } from '@/utils/programLinks'
import { rememberAfterVerify } from '@/utils/afterVerifyReturn'
import { resolvePublicAssetUrl } from '@/utils/mediaUrl'
import { NL_REFERENCE_LABEL, resolveViewerZone, viewOccurrence } from '@/utils/programTime'
import { detectBrowserTimezone, isValidTimezone } from '@/utils/userTimezone'

type View =
  | { kind: 'loading' }
  | { kind: 'not_found' }
  | { kind: 'error'; message: string }
  /** `forSlug`: the route slug this answer was loaded for (an older answer is never used to move the address). */
  | { kind: 'ready'; share: ProgramShare; forSlug: string }

const CARD = 'mx-auto w-full max-w-2xl rounded-3xl bg-white p-6 text-right shadow-emc-lg ring-1 ring-line sm:p-10'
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
            <Link to="/courses" className={`${SHARE_SECONDARY} mt-6`}>تصفّح البرامج</Link>
          </div>
        : view.kind === 'error' ?
          <div className={`${card} text-center`} role="alert" data-testid="program-error">
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-red-50 text-red-500 ring-1 ring-red-100">
              <AlertCircle size={34} />
            </span>
            <p className="mt-6 text-lg font-black text-deepBlue">تعذّر تحميل البرنامج الآن</p>
            <p className="mt-2 text-sm font-semibold leading-7 text-slate-500">{view.message}</p>
            <button type="button" onClick={refresh} className={`${SHARE_SECONDARY} mt-6`}>إعادة المحاولة</button>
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
        <CoverImage src={cover} variant="detail" alt="" loading="eager" backdrop="blur" className="mb-6 rounded-2xl" imgTestId="program-cover" />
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
          <ShareCopyButton text={programUrl(program.slug)} label="نسخ رابط الصفحة" testId="copy-program-link" />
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
                    <ShareCopyButton text={url} label="نسخ رابط اللقاء" testId={`copy-${o.code}`} />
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
        <ShareActionArea share={{ ...share, action }} code={code} here={here} zoneId={zone.isFallback ? null : zone.timezone} onRefresh={onRefresh} />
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

