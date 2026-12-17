import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import { UNDER_REVIEW_LABEL } from '@/utils/publicCourseDetailCta'
import { ExternalLink, GraduationCap, Loader2 } from 'lucide-react'
import toast from '@/lib/toast'
import PublicSeo from '@/components/public/PublicSeo'
import StateMessage from '@/components/StateMessage'
import { fetchPublicWorkshopBySlug, type PublicWorkshop } from '@/api/workshopsApi.public'
import { sameSlug, workshopOpensProgramPage } from '@/utils/programLinks'
import {
  enteredOnProgramPage,
  rememberRegistrationSourceFromVisit,
  sourceFromPublicPageVisit,
} from '@/utils/registrationSource'
import { captureViaVisit } from '@/api/sourceClaimsApi'
import { fetchStudentRegistrations } from '@/api/studentApi'
import { useAuth } from '@/contexts/AuthContext'
import { EMC_COURSE_COVER_PLACEHOLDER } from '@/utils/publicCourseDisplay'
import { resolvePublicAssetUrl } from '@/utils/mediaUrl'
import {
  buildPublicLoginHref,
  buildWorkshopDetailEnrollHref,
  gatePublicEnrollClick,
} from '@/utils/publicEnrollAuth'
import PublicMobileEnrollBar from '@/components/public/detail/PublicMobileEnrollBar'
import WorkshopDetailView from '@/components/public/workshop-detail/WorkshopDetailView'
import PublicPageJoinPanel from '@/components/programJoin/PublicPageJoinPanel'
import { workshopPriceLabel } from '@/components/public/workshop-detail/workshopPrice'
import { useScheduleNow } from '@/hooks/useScheduleNow'
import { resolveWorkshopSchedule } from '@/utils/programSchedule'
import { programRegistrationClosedReason } from '@/utils/programRegistration'

const PAGE_TOP = 'pt-[calc(4rem+1rem)] sm:pt-[calc(4.25rem+1.25rem)]'

/** The full program page (schedule, calendar, registration): what a one-session workshop shows at `/workshops/{slug}`. */
const CourseDetails = lazy(() => import('./CourseDetails'))

function WorkshopLoading({ dir }: { dir: 'rtl' | 'ltr' }) {
  return (
    <main className={`relative overflow-x-hidden bg-gradient-to-br from-[#0C2A4B] to-[#0077B6] ${PAGE_TOP}`} dir={dir}>
      <div className="flex min-h-[280px] items-center justify-center py-12">
        <Loader2 className="h-10 w-10 animate-spin text-white/80" />
      </div>
    </main>
  )
}

export default function WorkshopDetailsPage() {
  const { t } = useTranslation()
  const { lang, dir } = useLanguage()
  const { slug } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  /** The canonical slug the API named, with the route slug it was loaded for (an older answer never moves the address). */
  const [canonical, setCanonical] = useState<{ forSlug: string; slug: string } | null>(null)
  const movedFromSlug = useRef<string | null>(null)
  const { isAuthenticated, user, isLoading: authLoading } = useAuth()
  const claimsSignedIn = !authLoading && Boolean(user)
  const enrollRef = useRef<HTMLDivElement>(null)
  const nowMs = useScheduleNow()

  const [workshop, setWorkshop] = useState<PublicWorkshop | null>(null)
  // Seeded from the initial slug so the "missing slug" case is already settled on the
  // first render, exactly as the old mount effect left it.
  const [loading, setLoading] = useState(() => Boolean(slug))
  const [notFound, setNotFound] = useState(() => !slug)
  const [loadError, setLoadError] = useState(false)
  const [alreadyEnrolled, setAlreadyEnrolled] = useState(false)
  // The payment arrived but the enrollment awaits a financial review (server-authoritative): never "complete payment".
  const [paymentUnderReview, setPaymentUnderReview] = useState(false)

  // Re-arm the load state during render when the slug changes (react.dev "adjusting
  // state when a prop changes") instead of from the fetch effect below.
  const [seenSlug, setSeenSlug] = useState(slug)
  if (seenSlug !== slug) {
    setSeenSlug(slug)
    if (slug) {
      setLoading(true)
      setLoadError(false)
    } else {
      setNotFound(true)
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!slug) return
    let alive = true
    void fetchPublicWorkshopBySlug(slug).then((res) => {
      if (!alive) return
      if (!res.workshop) {
        setNotFound(!res.ok)
        setLoadError(!res.ok)
        setWorkshop(null)
      } else {
        setWorkshop(res.workshop)
        setNotFound(false)
      }
      setCanonical(res.canonicalSlug ? { forSlug: slug, slug: res.canonicalSlug } : null)
      setLoading(false)
    })
    return () => { alive = false }
  }, [slug])

  // An old (alias) slug answers too: the address moves to the canonical one, once, keeping the query and the hash.
  const canonicalSlug = canonical && canonical.forSlug === slug ? canonical.slug : ''
  const { search: locationSearch, hash: locationHash } = location
  useEffect(() => {
    if (!slug || !canonicalSlug || sameSlug(canonicalSlug, slug) || movedFromSlug.current === slug) return
    movedFromSlug.current = slug
    navigate(`/workshops/${encodeURIComponent(canonicalSlug)}${locationSearch}${locationHash}`, { replace: true })
  }, [canonicalSlug, slug, locationSearch, locationHash, navigate])

  // Where a registration from the older workshop page came from (`?src=wa`, or a tab opened on it). A one-session workshop shows the
  // program page, which records it itself.
  const legacySourceCourseId =
    workshop && !workshopOpensProgramPage(workshop) && (!canonicalSlug || sameSlug(canonicalSlug, slug ?? '')) ? workshop.course_id : null
  const legacySlug = workshop?.slug
  useEffect(() => {
    if (typeof legacySourceCourseId !== 'number' || legacySourceCourseId <= 0) return
    const source = sourceFromPublicPageVisit(locationSearch, enteredOnProgramPage([slug, legacySlug]))
    if (source) rememberRegistrationSourceFromVisit(legacySourceCourseId, source)
  }, [legacySourceCourseId, legacySlug, slug, locationSearch])
  // «مصدر رابط التسجيل»: a platform link (`?via=CODE`) opened on this workshop is remembered for its course (both the program page and
  // the older workshop page register through that course id); the register / checkout call sends it as `source_code`
  const workshopCourseId = workshop?.course_id
  useEffect(() => {
    if (typeof workshopCourseId === 'number' && workshopCourseId > 0) captureViaVisit('course', workshopCourseId, locationSearch, claimsSignedIn)
  }, [workshopCourseId, locationSearch, claimsSignedIn])

  // Clear the enrolment flag during render when the viewer signs out or the workshop
  // loses its course, then let the effect below only handle the fetching case.
  const enrolledCourseId = workshop?.course_id
  const [seenEnrollment, setSeenEnrollment] = useState({ isAuthenticated, enrolledCourseId })
  if (
    seenEnrollment.isAuthenticated !== isAuthenticated ||
    seenEnrollment.enrolledCourseId !== enrolledCourseId
  ) {
    setSeenEnrollment({ isAuthenticated, enrolledCourseId })
    if (!isAuthenticated || !enrolledCourseId) {
      setAlreadyEnrolled(false)
      setPaymentUnderReview(false)
    }
  }

  useEffect(() => {
    if (!isAuthenticated || !enrolledCourseId) return
    let alive = true
    void fetchStudentRegistrations().then((regs) => {
      if (!alive) return
      setAlreadyEnrolled(regs.some((r) => r.course_id === enrolledCourseId))
      setPaymentUnderReview(regs.some((r) => r.course_id === enrolledCourseId && r.access?.payment_under_review === true))
    })
    return () => { alive = false }
  }, [isAuthenticated, enrolledCourseId])

  const coverUrl = useMemo(
    () => resolvePublicAssetUrl(workshop?.cover_image ?? null) ?? EMC_COURSE_COVER_PLACEHOLDER,
    [workshop?.cover_image],
  )

  const redirectPath = slug ? `/workshops/${slug}` : '/workshops'
  const externalUrl = workshop?.external_registration_url ?? null
  // when: the shared schedule (re-read every 30 s), the same rule as the /workshops card; whether one can register: the one rule
  // (programRegistration) — closed when ended, when the server closed registration, or when no seat is left
  const scheduleStatus = workshop ? resolveWorkshopSchedule(workshop, nowMs).status : 'unscheduled'
  const isEnded = scheduleStatus === 'ended'
  const seatsFull = (workshop?.seats_remaining ?? 1) <= 0 && (workshop?.seats_total ?? 0) > 0
  const closedReason = programRegistrationClosedReason({ status: scheduleStatus, registrationOpen: workshop?.registration_open, seatsFull })
  // open = nothing closes it; «full» keeps its own label (seatsFull) in the view
  const registrationOpen = closedReason == null || closedReason === 'full'

  async function handleShare() {
    const url = window.location.href
    const title = workshop?.title ?? t('workshopDetailsPage.shareFallbackTitle')
    if (navigator.share) {
      try { await navigator.share({ title, url }); return } catch { /* fallback */ }
    }
    try {
      await navigator.clipboard.writeText(url)
      toast.success(t('workshopDetailsPage.linkCopied'))
    } catch {
      toast.error(t('workshopDetailsPage.linkCopyError'))
    }
  }

  function scrollToEnroll() {
    if (!registrationOpen) return
    gatePublicEnrollClick({
      isAuthenticated,
      redirectPath,
      navigate,
      onLearner: () => enrollRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    })
  }

  // ── CTA button (same pattern as CourseDetails) ──────────────────────────────
  function renderCta(size: 'sm' | 'lg' = 'lg') {
    const sm = size === 'sm'
    const base = `inline-flex items-center justify-center gap-2 rounded-xl font-extrabold text-white transition ${
      sm ? 'px-5 py-2.5 text-sm' : 'px-7 py-3.5 text-sm'
    }`

    if (closedReason === 'ended' && alreadyEnrolled) {
      return (
        <span className={`${base} cursor-not-allowed bg-slate-300 text-slate-500`}>
          {t('programRegistration.ended.workshop')}
        </span>
      )
    }
    if (closedReason === 'ended') {
      // the status badge keeps «الورشة منتهية»; the register action stays in its place, closed
      return (
        <button type="button" disabled aria-disabled="true" data-testid="workshop-register-closed-ended" className={`${base} cursor-not-allowed bg-slate-300 text-slate-500`}>
          {t('programRegistration.endedClosed')}
        </button>
      )
    }
    if (!registrationOpen || seatsFull) {
      return (
        <span className={`${base} cursor-not-allowed bg-slate-300 text-slate-500`}>
          {seatsFull ? t('workshopDetailsPage.statusFull') : t('workshopDetailsPage.statusClosedLong')}
        </span>
      )
    }
    if (externalUrl) {
      return (
        <a href={externalUrl} target="_blank" rel="noopener noreferrer" className={`${base} bg-[#F28C00]`}>
          <ExternalLink size={18} />
          {t('workshopDetailsPage.ctaExternal')}
        </a>
      )
    }
    if (paymentUnderReview) {
      return (
        <span role="status" data-testid="workshop-payment-under-review" className={`${base} cursor-default bg-slate-500`}>
          {UNDER_REVIEW_LABEL}
        </span>
      )
    }
    if (alreadyEnrolled) {
      return (
        <Link to="/dashboard/student/courses" className={`${base} bg-emerald-600`}>
          {t('workshopDetailsPage.ctaViewEnrollment')}
        </Link>
      )
    }
    if (!isAuthenticated) {
      return (
        <Link to={buildPublicLoginHref(redirectPath)} className={`${base} bg-[#F28C00]`}>
          <GraduationCap size={18} />
          {t('workshopDetailsPage.ctaLoginToRegister')}
        </Link>
      )
    }
    if (workshop?.course_slug) {
      return (
        <Link to={buildWorkshopDetailEnrollHref(workshop.course_slug)} className={`${base} bg-[#F28C00]`}>
          <GraduationCap size={18} />
          {t('workshopDetailsPage.ctaRegister')}
        </Link>
      )
    }
    return (
      <button type="button" onClick={scrollToEnroll} className={`${base} bg-[#F28C00]`}>
        <GraduationCap size={18} />
        {t('workshopDetailsPage.ctaRegister')}
      </button>
    )
  }

  // ── Loading / error states ───────────────────────────────────────────────────
  // `/workshops/{slug}` is THE address of a workshop. A one-session program (how the program form saves a workshop) shows its full
  // program page right here (schedule, calendar, registration), and so does any slug this endpoint does not list (a workshop inside a
  // learning path, a course): the program page loads it by itself and moves a course to /courses/{slug}.
  if (!loading && (!workshop || workshopOpensProgramPage(workshop))) {
    return (
      <Suspense fallback={<WorkshopLoading dir={dir} />}>
        <CourseDetails />
      </Suspense>
    )
  }

  if (loading) {
    return <WorkshopLoading dir={dir} />
  }

  if (loadError && !workshop) {
    return (
      <main className={`overflow-x-hidden bg-[#f8fafc] px-4 pb-20 ${PAGE_TOP} sm:px-6 lg:px-8`} dir={dir}>
        <StateMessage type="error" title={t('workshopDetailsPage.errorTitle')} message={t('workshopDetailsPage.errorMessage')} />
      </main>
    )
  }

  if (notFound || !workshop) {
    return (
      <main className={`overflow-x-hidden bg-[#f8fafc] px-4 pb-20 ${PAGE_TOP} sm:px-6 lg:px-8`} dir={dir}>
        <StateMessage type="empty" title={t('workshopDetailsPage.notFoundTitle')} message={t('workshopDetailsPage.notFoundMessage')} />
      </main>
    )
  }

  const w = workshop
  const isFree = w.is_free
  const priceLabel = workshopPriceLabel(w, t, lang)
 const seoDesc = w.short_description ?? (w.description ? w.description.slice(0, 160): t('workshopDetailsPage.seoFallbackDesc', { title: w.title }))

  return (
    <WorkshopDetailView
      workshop={w}
      coverUrl={coverUrl}
      isEnded={isEnded}
      scheduleStatus={scheduleStatus}
      registrationOpen={registrationOpen}
      seatsFull={seatsFull}
      renderCta={renderCta}
      onShare={() => void handleShare()}
      enrollRef={enrollRef}
      joinPanel={<PublicPageJoinPanel slug={w.course_slug} />}
      seo={
        <PublicSeo
          title={w.title}
          description={seoDesc}
          path={`/workshops/${w.slug}`}
          image={coverUrl}
          type="article"
        />
      }
      mobileBar={
          <PublicMobileEnrollBar
            visible
            priceHint={isFree ? t('workshopDetailsPage.free') : priceLabel}
            actionLabel={
              closedReason === 'ended' && !alreadyEnrolled
                ? t('programRegistration.endedClosed')
                : !isAuthenticated
                ? t('workshopDetailsPage.ctaLoginToJoin')
                : paymentUnderReview
                  ? UNDER_REVIEW_LABEL
                  : alreadyEnrolled
                    ? t('workshopDetailsPage.ctaViewEnrollment')
                  : t('workshopDetailsPage.ctaRegister')
            }
            disabled={!registrationOpen || seatsFull || paymentUnderReview}
            onAction={scrollToEnroll}
            extra={
              closedReason === 'ended' ? undefined : !isAuthenticated ? (
                <Link
                  to={buildPublicLoginHref(redirectPath)}
                  className="inline-flex h-12 flex-1 items-center justify-center rounded-xl bg-[#F28C00] px-4 text-sm font-black text-white"
                >
                  {t('workshopDetailsPage.ctaLoginToJoin')}
                </Link>
              ) : externalUrl ? (
                <a
                  href={externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-12 flex-1 items-center justify-center rounded-xl bg-[#F28C00] px-4 text-sm font-black text-white"
                >
                  {t('workshopDetailsPage.ctaExternal')}
                </a>
              ) : undefined
            }
          />
      }
    />
  )
}
