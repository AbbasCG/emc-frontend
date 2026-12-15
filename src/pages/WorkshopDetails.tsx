import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useLanguage } from '@/i18n/useLanguage'
import { UNDER_REVIEW_LABEL } from '@/utils/publicCourseDetailCta'
import { motion } from 'framer-motion'
import {
  BadgeCheck,
  CalendarDays,
  Clock3,
  ExternalLink,
  GraduationCap,
  Loader2,
  MapPin,
  Monitor,
  Share2,
  Users,
  Wifi,
} from 'lucide-react'
import toast from '@/lib/toast'
import PublicSeo from '@/components/public/PublicSeo'
import StateMessage from '@/components/StateMessage'
import { fetchPublicWorkshopBySlug, type PublicWorkshop } from '@/api/workshopsApi.public'
import { sameSlug, workshopOpensProgramPage } from '@/utils/programLinks'
import {
  enteredOnProgramPage,
  rememberRegistrationSourceFromVisit,
  rememberViaFromVisit,
  sourceFromPublicPageVisit,
} from '@/utils/registrationSource'
import { fetchStudentRegistrations } from '@/api/studentApi'
import { useAuth } from '@/contexts/AuthContext'
import { EMC_COURSE_COVER_PLACEHOLDER } from '@/utils/publicCourseDisplay'
import { formatPublicDate, formatPublicTime, toLatinDigits, WORKSHOP_TZ_LABEL } from '@/utils/publicDetailFormat'
import { resolvePublicAssetUrl } from '@/utils/mediaUrl'
import {
  buildPublicLoginHref,
  buildWorkshopDetailEnrollHref,
  gatePublicEnrollClick,
} from '@/utils/publicEnrollAuth'
import { resolveCertificateAvailability } from '@/utils/programCertificateAvailability'
import { formatEuroInteger } from '@/utils/currency'
import PremiumSnapshot from '@/components/public/course-detail/premium/PremiumSnapshot'
import PublicMobileEnrollBar from '@/components/public/detail/PublicMobileEnrollBar'
import type { MetricWidget } from '@/components/public/course-detail/CourseDetailMetricsDashboard'
import { useNow } from '@/hooks/useNow'

const PAGE_TOP = 'pt-[calc(4rem+1rem)] sm:pt-[calc(4.25rem+1.25rem)]'
const STICKY_TOP = 'lg:top-[calc(4.25rem+0.75rem)]'

const AVATAR_PLACEHOLDER =
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><circle cx="40" cy="40" r="40" fill="#0077B6"/><circle cx="40" cy="30" r="13" fill="rgba(255,255,255,0.35)"/><path fill="rgba(255,255,255,0.25)" d="M10 74c7-18 17-26 30-26s23 8 30 26"/></svg>`,
  )

function buildMetrics(workshop: PublicWorkshop, t: TFunction): MetricWidget[] {
  const items: MetricWidget[] = []

  const startDate = formatPublicDate(workshop.start_date)
  const startTime = formatPublicTime(workshop.start_time)
  const endTime = formatPublicTime(workshop.end_time)
  const clockRange =
 startTime && endTime ? `${startTime} – ${endTime}`: startTime || endTime || ''

  const deliveryMode = workshop.is_online
    ? t('workshopDetailsPage.metrics.online')
    : workshop.location_type === 'offline'
      ? t('workshopDetailsPage.metrics.offline')
      : t('workshopDetailsPage.metrics.hybrid')

  items.push({ id: 'delivery', icon: workshop.is_online ? Wifi : MapPin, label: t('workshopDetailsPage.metrics.deliveryLabel'), value: deliveryMode, accent: 'blue' })

  if (workshop.duration_hours != null && workshop.duration_hours > 0) {
    items.push({ id: 'duration', icon: Clock3, label: t('workshopDetailsPage.metrics.durationLabel'), value: t('workshopDetailsPage.metrics.hoursValue', { hours: workshop.duration_hours }), accent: 'navy' })
  }
  if (startDate) {
    items.push({ id: 'start', icon: CalendarDays, label: t('workshopDetailsPage.metrics.startLabel'), value: startDate, accent: 'blue' })
  }
  if (clockRange) {
    items.push({ id: 'time', icon: Clock3, label: t('workshopDetailsPage.metrics.timeLabel'), value: `${clockRange} ${WORKSHOP_TZ_LABEL}`, accent: 'blue' })
  }
  if (workshop.seats_total != null && workshop.seats_total > 0) {
    items.push({ id: 'seats', icon: Users, label: t('workshopDetailsPage.metrics.seatsTotalLabel'), value: t('workshopDetailsPage.metrics.seatsValue', { count: workshop.seats_total }), accent: 'green' })
  }
  if (workshop.seats_remaining != null) {
    items.push({ id: 'remaining', icon: Users, label: t('workshopDetailsPage.metrics.seatsRemainingLabel'), value: t('workshopDetailsPage.metrics.seatsValue', { count: workshop.seats_remaining }), accent: 'green' })
  }
  const cert = resolveCertificateAvailability(workshop)
  if (cert.hasCertificate && cert.label) {
    items.push({ id: 'cert', icon: BadgeCheck, label: t('workshopDetailsPage.metrics.certLabel'), value: cert.label, accent: 'orange' })
  }
  if (!workshop.is_online && workshop.location_type) {
    items.push({ id: 'location', icon: MapPin, label: t('workshopDetailsPage.metrics.locationLabel'), value: workshop.location_type === 'offline' ? t('workshopDetailsPage.metrics.offline') : t('workshopDetailsPage.metrics.hybrid'), accent: 'navy' })
  }
  if (workshop.is_online && workshop.meeting_link) {
    items.push({ id: 'mode', icon: Monitor, label: t('workshopDetailsPage.metrics.modeLabel'), value: t('workshopDetailsPage.metrics.onlineShort'), accent: 'blue' })
  }

  return items
}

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
  const { isAuthenticated } = useAuth()
  const enrollRef = useRef<HTMLDivElement>(null)
  const nowMs = useNow()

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
    if (typeof workshopCourseId === 'number' && workshopCourseId > 0) rememberViaFromVisit('course', workshopCourseId, locationSearch)
  }, [workshopCourseId, locationSearch])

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
  const isEnded = Boolean(
    workshop?.is_ended ||
    workshop?.computed_status === 'ended' ||
    (workshop?.end_date && new Date(workshop.end_date).getTime() < nowMs)
  )
  const registrationOpen = !isEnded && workshop?.registration_open !== false
  const seatsFull = (workshop?.seats_remaining ?? 1) <= 0 && (workshop?.seats_total ?? 0) > 0

  const metrics = useMemo(() => (workshop ? buildMetrics(workshop, t) : []), [workshop, t])
  const certificateAvailability = useMemo(
    () => (workshop ? resolveCertificateAvailability(workshop) : null),
    [workshop],
  )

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
    if (isEnded) return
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

    if (isEnded) {
      return (
        <span className={`${base} cursor-not-allowed bg-slate-300 text-slate-500`}>
          {t('workshopDetailsPage.statusEnded')}
        </span>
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
  const price = w.price ?? 0
  const isFree = w.is_free
  const priceLabel = isFree ? t('workshopDetailsPage.free') : toLatinDigits(formatEuroInteger(price, lang === 'ar' ? 'ar' : 'nl-NL'))
  const instructorAvatarUrl = resolvePublicAssetUrl(w.instructor_avatar)
 const seoDesc = w.short_description ?? (w.description ? w.description.slice(0, 160): t('workshopDetailsPage.seoFallbackDesc', { title: w.title }))

  // ── Sidebar enrollment panel (matches CourseDetails enrollSidebar) ───────────
  const enrollSidebar = (
    <div className="overflow-hidden text-start">
      <div className="border-b border-navy/[0.06] bg-gradient-to-l from-customBlue/[0.08] to-white px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-black text-navy">{t('workshopDetailsPage.sidebarTitle')}</h3>
          <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ring-1 ${
            isEnded
              ? 'bg-slate-100 text-slate-700 ring-slate-200'
              : !registrationOpen || seatsFull
              ? 'bg-orange-50 text-orange-800 ring-orange-100'
              : 'bg-emerald-50 text-emerald-800 ring-emerald-100'
          }`}>
            {isEnded ? t('workshopDetailsPage.statusEnded') : seatsFull ? t('workshopDetailsPage.statusFull') : registrationOpen ? t('workshopDetailsPage.statusAvailable') : t('workshopDetailsPage.statusClosed')}
          </span>
        </div>
      </div>
      <div className="border-b border-[#0C2A4B]/6 px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-black text-slate-400">{t('workshopDetailsPage.fees')}</span>
          <div className="text-left">
            <span className={`text-xl font-black tabular-nums ${isFree ? 'text-[#0077B6]' : 'text-[#F28C00]'}`}>
              {isFree ? t('workshopDetailsPage.free') : priceLabel}
            </span>
          </div>
        </div>
      </div>
      <div className="p-4 sm:p-5">
        {renderCta('sm')}
      </div>
      {/* Instructor in sidebar */}
      {w.instructor_name && (
        <div className="border-t border-[#0C2A4B]/6 bg-gradient-to-br from-[#0077B6]/6 to-white px-4 py-3.5 text-start">
          <p className="mb-2 text-[10px] font-black text-[#0C2A4B]/45">{t('workshopDetailsPage.instructorLabel')}</p>
          <div className="flex items-start gap-2.5">
            <img
              src={instructorAvatarUrl ?? AVATAR_PLACEHOLDER}
              alt=""
              loading="lazy"
              className="h-11 w-11 shrink-0 rounded-xl object-cover ring-2 ring-[#0077B6]/15"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black text-[#0C2A4B]">{w.instructor_name}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  )

  return (
    <main className={`relative overflow-x-hidden bg-[#0C2A4B] pb-20 ${PAGE_TOP} lg:pb-8`} dir={dir}>
      <PublicSeo
        title={w.title}
        description={seoDesc}
        path={`/workshops/${w.slug}`}
        image={coverUrl}
        type="article"
      />

      {/* ── SECTION 1: Premium dark gradient hero (matches PremiumHero exactly) ── */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#2a4568] via-[#256a9a] to-[#2fa0d4]">
        {/* Glows */}
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-32 right-1/4 h-[420px] w-[420px] rounded-full bg-[#3db4e8]/28 blur-[100px]" />
          <div className="absolute -bottom-16 left-0 h-[320px] w-[320px] rounded-full bg-[#F28C00]/16 blur-[80px]" />
        </div>
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(135deg,rgba(255,255,255,0.14)_0%,rgba(255,255,255,0.06)_42%,rgba(255,255,255,0.1)_100%)]"
        />

        <div className="relative mx-auto flex max-w-[88rem] flex-col items-center gap-6 px-4 py-7 sm:px-6 lg:flex-row lg:items-center lg:gap-10 lg:px-10 lg:py-8 xl:px-12">

          {/* Left: text */}
          <motion.div
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-1 flex-col gap-3.5 text-start"
          >
            {/* Breadcrumbs */}
            <nav className="flex items-center gap-1.5 text-[11px] font-semibold text-white/85">
              <Link to="/" className="transition-colors hover:text-white">{t('workshopDetailsPage.breadcrumbHome')}</Link>
              <span className="text-white/50">/</span>
              <Link to="/workshops" className="transition-colors hover:text-white">{t('workshopDetailsPage.breadcrumbWorkshops')}</Link>
              <span className="text-white/50">/</span>
              <span className="max-w-[160px] truncate text-white/90">{w.title}</span>
            </nav>

            {/* Badges */}
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center rounded-full border border-white/35 bg-white/20 px-3 py-1 text-[11px] font-black text-white backdrop-blur-sm">
                {t('workshopDetailsPage.badgeWorkshop')}
              </span>
              {certificateAvailability?.hasCertificate && certificateAvailability.badgeLabel && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200/45 bg-emerald-300/22 px-3 py-1 text-[11px] font-black text-white">
                  <BadgeCheck className="h-3 w-3" />
                  {certificateAvailability.badgeLabel}
                </span>
              )}
              {isEnded ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200/45 bg-rose-500/22 px-3 py-1 text-[11px] font-black text-white">
                  {t('workshopDetailsPage.statusEnded')}
                </span>
              ) : registrationOpen && !seatsFull ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/45 bg-emerald-300/22 px-3 py-1 text-[11px] font-black text-white">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-100" />
                  {t('workshopDetailsPage.statusOpen')}
                </span>
              ) : null}
            </div>

            {/* Title */}
            <h1 className="text-2xl font-black leading-[1.2] tracking-tight text-white sm:text-3xl lg:text-[2.25rem]">
              {w.title}
            </h1>

            {/* Short description */}
            {w.short_description && (
              <p className="max-w-[520px] text-[14px] leading-[1.75] text-white/95 sm:text-[15px]">
                {w.short_description}
              </p>
            )}

            {/* Instructor card in hero */}
            {w.instructor_name && (
              <div className="flex items-center gap-2.5 rounded-xl border border-white/28 bg-white/16 px-3 py-2 backdrop-blur-md">
                <img
                  src={instructorAvatarUrl ?? AVATAR_PLACEHOLDER}
                  alt=""
                  loading="eager"
                  className="h-9 w-9 shrink-0 rounded-full border border-white/35 object-cover"
                />
                <div className="text-start">
                  <p className="text-[10px] font-semibold text-white/80">{t('workshopDetailsPage.instructorLabel')}</p>
                  <p className="text-sm font-black text-white">{w.instructor_name}</p>
                </div>
              </div>
            )}

            {/* CTA + share */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {renderCta('lg')}
              <button
                type="button"
                onClick={() => void handleShare()}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/30 bg-white/18 px-3.5 text-sm font-bold text-white backdrop-blur-sm transition hover:bg-white/28"
              >
                <Share2 className="h-4 w-4" />
                {t('workshopDetailsPage.shareBtn')}
              </button>
            </div>
          </motion.div>

          {/* Right: cover image */}
          <motion.div
            initial={{ opacity: 0, x: -20, scale: 0.98 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1], delay: 0.06 }}
            className="hidden shrink-0 flex-col gap-2 lg:flex lg:w-[400px] xl:w-[460px]"
          >
            <div className="group relative overflow-hidden rounded-2xl border border-white/15">
              <img
                src={coverUrl}
                alt=""
                loading="eager"
                className="aspect-[16/10] w-full object-cover transition-transform duration-700 group-hover:scale-[1.02]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#2a4568]/45 via-transparent to-transparent" />
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── LIGHT CONTENT AREA ── */}
      <div className="bg-gradient-to-b from-[#f0f4f8] to-[#f8fafc]">

        {/* ── SECTION 2: Metrics snapshot (same as PremiumSnapshot in CourseDetails) ── */}
        <PremiumSnapshot items={metrics} />

        {/* ── MAIN BODY GRID ── */}
        <div className="mx-auto max-w-[88rem] px-4 py-4 sm:px-6 lg:px-10 lg:py-5">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-6">

            {/* ── Left column: content ── */}
            <div className="space-y-3">

              {/* Description same style as PremiumDescription */}
              {(w.description || w.short_description) && (
                <section
                  aria-label={t('workshopDetailsPage.aboutAria')}
                  dir={dir}
                  className="rounded-2xl border border-line bg-white/90 p-3.5 sm:p-4"
                >
                  <h2 className="mb-3 flex items-center gap-2 text-sm font-black text-[#0C2A4B]">
                    <span className="h-4 w-1 rounded-full bg-[#0077B6]" aria-hidden />
                    {t('workshopDetailsPage.aboutTitle')}
                  </h2>
                  <div className="space-y-3">
                    {w.description && w.description !== w.short_description ? (
                      <p className="whitespace-pre-line text-[13px] leading-[1.75] text-slate-700">
                        {w.description}
                      </p>
                    ) : w.short_description ? (
                      <p className="whitespace-pre-line text-[13px] leading-[1.75] text-slate-700">
                        {w.short_description}
                      </p>
                    ) : null}
                  </div>
                </section>
              )}

              {/* Mobile enrollment card */}
              <div ref={enrollRef} id="enroll" className="scroll-mt-[calc(4.25rem+1rem)] lg:hidden">
                <div className="overflow-hidden rounded-[1.25rem] border border-line bg-white backdrop-blur-xl ring-1 ring-navy/5">
                  {enrollSidebar}
                </div>
              </div>
            </div>

            {/* ── Right sidebar: sticky enrollment panel ── */}
            <aside className={`hidden lg:sticky ${STICKY_TOP} lg:block lg:self-start`}>
              <div className="overflow-hidden rounded-[1.25rem] border border-line bg-white backdrop-blur-xl ring-1 ring-navy/5">
                {enrollSidebar}
              </div>
            </aside>
          </div>
        </div>
      </div>

      {/* ── Mobile floating enroll bar ── */}
      <PublicMobileEnrollBar
        visible
        priceHint={isFree ? t('workshopDetailsPage.free') : priceLabel}
        actionLabel={
          !isAuthenticated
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
          !isAuthenticated ? (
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
    </main>
  )
}
