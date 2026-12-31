import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import axios from 'axios'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import { motion } from 'framer-motion'
import { BadgeCheck } from 'lucide-react'
import api from '../api/axios'
import toast from '@/lib/toast'
import StateMessage from '../components/StateMessage'
import type { Course } from '../types'
import { unwrapPublicCoursePayload, sanitizeCourseForDisplay } from '@/utils/publicCourseNormalize'
import { useAuth } from '@/contexts/AuthContext'
import PublicSeo from '@/components/public/PublicSeo'
import { CourseJsonLd } from '@/components/public/JsonLd'
import CourseDetailView from '@/components/public/course-detail/CourseDetailView'
import PublicPageJoinPanel from '@/components/programJoin/PublicPageJoinPanel'
import { resolveCourseEnrollCta } from '@/utils/publicCourseDetailCta'
import { buildPublicLoginHref } from '@/utils/publicEnrollAuth'
import { hasEnrollIntentHost, setEnrollIntent } from '@/lib/enrollIntent'
import { resolvePriceZone, trackFunnelEvent } from '@/lib/funnelEvents'
import { resolveItemType } from '@/utils/publicCourseDisplay'
import { findPathsContainingCourse, type PathUpsellMatch } from '@/utils/pathUpsell'
import type { LearningPath } from '@/api/learningPathsApi'
import { deriveCourseDetail } from '@/utils/courseDetailDerived'
import { fetchStudentRegistrations, type StudentCourseAccess } from '@/api/studentApi'
import { fetchCoursesFromApi } from '@/api/coursesApi.public'
import { useFetch } from '@/hooks/useFetch'
import { UPGRADE_COUPON_NOTE } from '@/data/webSpec'
import { publicProgramPath, sameSlug, programPublicPath, sectionOfProgram, learningPathPublicPath } from '@/utils/programLinks'
import { learningPathEffectivePrice } from '@/utils/learningPathPrice'
import {
  enteredOnProgramPage,
  rememberRegistrationSourceFromVisit,
  rememberViaWindowFrom,
  sourceFromPublicPageVisit,
} from '@/utils/registrationSource'
import { captureViaVisit } from '@/api/sourceClaimsApi'
import { ENDED_COURSE_DETAIL_MESSAGE } from '@/utils/courseEnded'

const CourseDetailRelatedCarousel = lazy(
  () => import('@/components/public/course-detail/CourseDetailRelatedCarousel'),
)

const PAGE_TOP = 'pt-[calc(4rem+1rem)] sm:pt-[calc(4.25rem+1.25rem)]'
const WISHLIST_KEY = 'emc_course_wishlist'
const EMPTY_RELATED: Course[] = []
const SKELETON_SLOTS = Array.from({ length: 5 }, (_, i) => i)


function readWishlist(): string[] {
  try {
    const raw = localStorage.getItem(WISHLIST_KEY)
    return raw ? (JSON.parse(raw) as string[]) : []
  } catch {
    return []
  }
}

export default function CourseDetails() {
  const { t } = useTranslation()
  const { dir } = useLanguage()
  const { slug } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const justEnrolled = searchParams.get('enrolled') === '1'
  const { isAuthenticated, user, isLoading: authLoading } = useAuth()
  // the session is known (not a stale local hint): only then may a page view hand the stored link claim to the server
  const claimsSignedIn = !authLoading && Boolean(user)

  const [course, setCourse] = useState<Course | null>(null)
  // Seeded exactly as the old mount-time effect left it: a missing slug resolves straight
  // to the not-found state instead of loading.
  const [isLoading, setIsLoading] = useState(Boolean(slug))
  const [error, setError] = useState('')
  const [notFound, setNotFound] = useState(!slug)
  const [alreadyEnrolled, setAlreadyEnrolled] = useState(false)
  const [courseAccess, setCourseAccess] = useState<StudentCourseAccess | null>(null)
  const [wishlisted, setWishlisted] = useState(false)
  /** The route slug the shown course was loaded for (an older answer never moves the address). */
  const [loadedForSlug, setLoadedForSlug] = useState<string | undefined>(undefined)
  /** The server refused a checkout because the program has ended (422 program_ended): every register action closes. */
  const [serverEnded, setServerEnded] = useState(false)

  // Re-arm the loading/error state during render when the route slug changes (react.dev
  // "adjusting state when a prop changes"), so the fetch effect below never writes state
  // synchronously.
  const [seenSlug, setSeenSlug] = useState(slug)
  if (seenSlug !== slug) {
    setSeenSlug(slug)
    setServerEnded(false)
    if (slug) {
      setIsLoading(true)
      setError('')
      setNotFound(false)
    } else {
      setIsLoading(false)
      setNotFound(true)
    }
  }

  useEffect(() => {
    const slugKey = slug
    if (!slugKey) return
    const controller = new AbortController()
    void (async () => {
      try {
        const response = await api.get<Course | { data?: Course }>(
          `/courses/${encodeURIComponent(slugKey)}`,
          { signal: controller.signal, skipErrorToast: true },
        )
        rememberViaWindowFrom(response.data) // the platform-link window the visitor's claims are kept for
        const item =
          unwrapPublicCoursePayload(response.data) ??
          (typeof response.data === 'object' &&
            response.data !== null &&
            'slug' in response.data ?
            (response.data as Course)
          : null)
        if (!item?.slug) {
          setNotFound(true)
          setCourse(null)
          return
        }
        setCourse(sanitizeCourseForDisplay(item))
        setLoadedForSlug(slugKey)
        setWishlisted(readWishlist().includes(item.slug))
      } catch (err) {
        if (axios.isCancel(err)) return
        if (axios.isAxiosError(err) && err.response?.status === 404) {
          setNotFound(true)
          setCourse(null)
          return
        }
        setError(t('courseDetailsPage.loadError'))
      } finally {
        // a cancelled request (a newer slug, or React's dev double mount) must not end the newer request's loading state
        if (!controller.signal.aborted) setIsLoading(false)
      }
    })()
    return () => controller.abort()
  }, [slug])

  // THE address of a program is `/workshops/{slug}` for a workshop and `/courses/{slug}` for a course (the link that is copied and
  // shared). The address moves there, once, when the page was reached through the other section or an old (alias) slug, keeping the
  // query (`?src=wa`, `?payment=cancelled`) and the hash (`#enroll`). Only a course loaded for THIS route slug may move it.
  const canonicalCourseSlug = course?.slug && loadedForSlug === slug ? course.slug : ''
  const section = course ? sectionOfProgram(course) : 'courses'
  const routeSection = location.pathname.startsWith('/workshops/') ? 'workshops' : 'courses'
  const movedFromPath = useRef<string | null>(null)
  const { pathname: locationPath, search: locationSearch, hash: locationHash } = location
  useEffect(() => {
    if (!slug || !canonicalCourseSlug) return
    if (sameSlug(canonicalCourseSlug, slug) && section === routeSection) return
    if (movedFromPath.current === locationPath) return
    movedFromPath.current = locationPath
    navigate(`${publicProgramPath(section, canonicalCourseSlug)}${locationSearch}${locationHash}`, { replace: true })
  }, [canonicalCourseSlug, slug, section, routeSection, locationPath, locationSearch, locationHash, navigate])

  // The address is about to move (other section, old slug): this page is left at once, so it records nothing; the page at the final
  // address does.
  const movePending = Boolean(canonicalCourseSlug) && (!sameSlug(canonicalCourseSlug, slug ?? '') || section !== routeSection)
  const settledCourse = course && loadedForSlug === slug && !movePending ? course : null

  // §17 — product_view. Fires once per program, at its final address: the dependency is the loaded course object, which `setCourse`
  // writes exactly once per slug, so a re-render (wishlist, related carousel, auth hydration) can never repeat it. Side-effect only,
  // no state writes (effects law).
  const viewedCourse = useRef<Course | null>(null)
  useEffect(() => {
    if (!settledCourse || viewedCourse.current === settledCourse) return
    viewedCourse.current = settledCourse
    trackFunnelEvent('product_view', {
      product_id: settledCourse.slug,
      type: resolveItemType(settledCourse),
      price_zone: resolvePriceZone(),
    })
  }, [settledCourse])

  // Where a registration from this page came from: `?src=wa` (the WhatsApp button), or a tab opened on this page (the copied link).
  useEffect(() => {
    if (!settledCourse || typeof settledCourse.id !== 'number') return
    const source = sourceFromPublicPageVisit(locationSearch, enteredOnProgramPage([slug, settledCourse.slug]))
    if (source) rememberRegistrationSourceFromVisit(settledCourse.id, source)
    // «مصدر رابط التسجيل»: the first platform link (`?via=CODE`) opened for THIS course is its claim; register / checkout send it
    captureViaVisit('course', settledCourse.id, locationSearch, claimsSignedIn)
  }, [settledCourse, slug, locationSearch, claimsSignedIn])

  // Errors intentionally ignored (as before): the carousel simply stays empty.
  const { data: relatedCoursesData } = useFetch(() => fetchCoursesFromApi(), [])
  const relatedCourses = relatedCoursesData ?? EMPTY_RELATED

  // G4 — path upsell: which public learning paths include this course. The list
  // fetch is cached module-level in pathUpsell, so repeat course visits don't
  // refetch. Errors resolve [] inside the util → the band simply never renders.
  const { data: upsellMatches, loading: upsellLoading } = useFetch<PathUpsellMatch[]>(
    () => (slug ? findPathsContainingCourse(slug) : Promise.resolve([])),
    [slug],
  )
  // Prefer a path that is actually open for enrollment; fall back to the first match.
  const upsell = upsellMatches?.find((m) => m.path.enrollment_open) ?? upsellMatches?.[0] ?? null
  const upsellPath = upsell?.path ?? null

  // View event only once the band can actually render (course loaded + matches
  // resolved for THIS slug — useFetch keeps stale data while a slug change loads).
  useEffect(() => {
    if (settledCourse && upsellPath && !upsellLoading) trackFunnelEvent('upsell_view', { slug: upsellPath.slug })
  }, [settledCourse, upsellPath, upsellLoading])

  /** Upsell «{t('courseDetailsPage.upsell.enrollPath')}»: guests get the in-context PATH intent (mirrors
   *  LearningPathDetail.handleEnroll); signed-in users go to the path detail,
   *  which owns the real enroll gating. */
  function handleUpsellEnroll(path: LearningPath) {
    trackFunnelEvent('upsell_click', { target: 'path', slug: path.slug })
    if (!user) {
      if (hasEnrollIntentHost()) {
        setEnrollIntent({
          kind: 'path',
          slug: path.slug,
          title: path.title,
          isFree: (learningPathEffectivePrice(path) ?? 0) === 0,
          id: path.id,
          price: learningPathEffectivePrice(path) ?? undefined,
        })
        return
      }
      navigate(buildPublicLoginHref(location.pathname))
      return
    }
    navigate(learningPathPublicPath(path))
  }

  useEffect(() => {
    if (!isAuthenticated || !course) return
    let cancelled = false
    void (async () => {
      try {
        const rows = await fetchStudentRegistrations()
        if (cancelled) return
        const matched = rows.find(
          (r) => r.course_id === course.id || (course.slug && r.slug === course.slug),
        )
        setAlreadyEnrolled(Boolean(matched))
        // Backend eligibility (CourseAccessEligibilityService) — never re-derived
        // from registration presence alone; see resolveAccessBlockedCta().
        setCourseAccess(matched?.access ?? null)
      } catch {
        /* default false / no access block */
      }
    })()
    return () => {
      cancelled = true
    }
  }, [isAuthenticated, course?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const displayRelatedCourses = useMemo(
    () => relatedCourses.map((c) => sanitizeCourseForDisplay(c)),
    [relatedCourses],
  )

  const scheduleDerived = useMemo(() => (course ? deriveCourseDetail(course) : null), [course])
  // the server refused a checkout because the program ended (422 program_ended): the page reads ended everywhere (status chips,
  // «التسجيل مفتوح», the journey, every register action), the same as a program whose schedule ended
  const derived = useMemo(
    () =>
      scheduleDerived && serverEnded && !scheduleDerived.isEnded ?
        { ...scheduleDerived, isEnded: true, endedMessage: ENDED_COURSE_DETAIL_MESSAGE, registration: { open: false, labelAr: 'التسجيل مغلق' } }
      : scheduleDerived,
    [scheduleDerived, serverEnded],
  )

  async function handleShare() {
    // the program's own address (/workshops/{slug} or /courses/{slug}), never this tab's query (?payment=cancelled, ?enrolled=1)
    const url = course?.slug ? `${window.location.origin}${programPublicPath(course)}` : window.location.href
    const title = course?.title ?? t('courseDetailsPage.shareFallbackTitle')
    if (navigator.share) {
      try {
        await navigator.share({ title, url })
        return
      } catch {
        /* fallback */
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      toast.success(t('courseDetailsPage.linkCopied'))
    } catch {
      toast.error(t('courseDetailsPage.linkCopyError'))
    }
  }

  function toggleWishlist() {
    if (!course?.slug) return
    const list = readWishlist()
    const next =
      list.includes(course.slug) ?
        list.filter((s) => s !== course.slug)
      : [...list, course.slug]
    localStorage.setItem(WISHLIST_KEY, JSON.stringify(next))
    setWishlisted(next.includes(course.slug))
    toast.success(next.includes(course.slug) ? t('courseDetailsPage.wishlistAdded') : t('courseDetailsPage.wishlistRemoved'))
  }


  // ── Loading / error / not-found states ──────────────────────────────────────
  // M6.f: the loaded branch overrides this with the course's real meta; without a
  // fallback here the pre-data document ships no description at all (SEO audit).
  const fallbackSeo = (
    <PublicSeo
      title={t('courseDetailsPage.seoFallbackTitle')}
      description={t('courseDetailsPage.seoFallbackDesc')}
      path={slug ? `/${routeSection}/${slug}` : '/courses'}
    />
  )
  if (isLoading) {
    return (
      <>
        {fallbackSeo}
        <CourseDetailsLoading dir={dir} />
      </>
    )
  }
  if (error) {
    return (
      <main
        className={`overflow-x-hidden bg-[#f8fafc] px-4 pb-20 ${PAGE_TOP} sm:px-6 lg:px-8`}
        dir={dir}
      >
        {fallbackSeo}
        <StateMessage type="error" title={t('courseDetailsPage.errorTitle')} message={error} />
      </main>
    )
  }
  if (notFound || !course || !derived) {
    return (
      <main
        className={`overflow-x-hidden bg-[#f8fafc] px-4 pb-20 ${PAGE_TOP} sm:px-6 lg:px-8`}
        dir={dir}
      >
        <PublicSeo
          title={t('courseDetailsPage.notFoundTitle')}
          description={t('courseDetailsPage.notFoundSeoDesc')}
          path="/courses"
          noIndex
        />
        <StateMessage
          type="empty"
          title={t('courseDetailsPage.notFoundTitle')}
          message={t('courseDetailsPage.notFoundMessage')}
        />
      </main>
    )
  }

  // ── Derived display values ──────────────────────────────────────────────────
  const { registration, seatsFull } = derived

  const courseX = course as unknown as Record<string, unknown>
  const isPartOfLearningPath = Boolean(
    courseX.is_part_of_learning_path ?? courseX.is_path_owned ?? false,
  )
  const learningPathSlug =
    (courseX.learning_path as { slug?: string } | null | undefined)?.slug ?? null

  const courseX2 = course as Record<string, unknown>
  const enrollCta = resolveCourseEnrollCta({
    registrationOpen: registration.open,
    seatsFull,
    alreadyEnrolled,
    isAuthenticated,
    courseSlug: course.slug,
    publicSection: section,
    enrollLabel: t(section === 'workshops' ? 'courseDetailsPage.enrollAction.workshop' : 'courseDetailsPage.enrollAction.course'),
    courseId: course.id,
    isEnded: derived.isEnded,
    isPartOfLearningPath,
    learningPathSlug,
    isPaid: Boolean(courseX2.is_paid),
    price: typeof courseX2.price === 'number' ? courseX2.price : undefined,
    currency: typeof courseX2.currency === 'string' ? courseX2.currency : 'EUR',
    access: courseAccess,
  })


  // G4 upsell band — station count + duration rendered as calm ink meta.
  const upsellStations = upsellPath ? upsellPath.courses?.length || upsellPath.courses_count : 0
  const upsellDuration =
    upsellPath?.duration ?
      `${upsellPath.duration} ${
        upsellPath.duration_unit === 'weeks' ? t('courseDetailsPage.upsell.unitWeeks')
        : upsellPath.duration_unit === 'months' ? t('courseDetailsPage.upsell.unitMonths')
        : t('courseDetailsPage.upsell.unitDays')
      }`
    : null

  return (
    <CourseDetailView
      course={course}
      derived={derived}
      enrollCta={enrollCta}
      onProgramEnded={() => setServerEnded(true)}
      viewerTimezone={user?.timezone}
      wishlisted={wishlisted}
      onToggleWishlist={toggleWishlist}
      onShare={() => void handleShare()}
      seo={
        <>
          <PublicSeo
            title={course.title}
            description={
              course.short_description ||
              course.description?.slice(0, 160) ||
              t('courseDetailsPage.seoCoursePrefix', { title: course.title })
            }
            path={`/${section}/${course.slug}`}
            image={derived.coverUrl}
            type="article"
          />
          <CourseJsonLd
            name={course.title}
            description={course.short_description || course.description?.slice(0, 160) || t('courseDetailsPage.seoCoursePrefix', { title: course.title })}
            slug={course.slug}
            section={section}
            image={derived.coverUrl}
          />
        </>
      }
      banner={
        justEnrolled ? (
          <div className="flex items-center justify-center gap-2 border-b border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-black text-emerald-800">
            <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
            {t('courseDetailsPage.justEnrolledBanner')}
          </div>
        ) : null
      }
      // «انضم الآن» for a registered participant, below the hero: the same join as /programs/{slug} (nothing for a visitor)
      joinPanel={<PublicPageJoinPanel slug={settledCourse?.slug} />}
      afterBody={
        <>
            {/* ── G4 UPSELL BAND this course is a station in a path (editorial seam, no box).
                Renders nothing while loading / when no path contains the course, and mounts
                below the enroll area so nothing above it ever shifts. ── */}
            {!upsellLoading && upsell && upsellPath && (
              <motion.section
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                className="mx-auto max-w-[88rem] px-4 pb-4 sm:px-6 lg:px-10"
                dir={dir}
              >
                <div className="emc-hairline" aria-hidden />
                <div className="flex flex-col gap-5 py-8 text-start lg:flex-row lg:items-center lg:justify-between lg:gap-8">
                  <div>
                    <p className="font-display text-lg font-black tracking-tight text-deepBlue sm:text-xl">
                      {t('courseDetailsPage.upsell.stationIn', { title: upsellPath.title })}{' '}
                      {upsell.savingsPercent != null ?
                        <>
                          {t('courseDetailsPage.upsell.savePrefix')}{' '}
                          <span dir="ltr" className="tabular-nums">
                            {upsell.savingsPercent}%
                          </span>{' '}
                          {t('courseDetailsPage.upsell.saveSuffix')}
                        </>
                      : t('courseDetailsPage.upsell.certifiedFallback')}
                    </p>
                    <p className="mt-1.5 text-sm font-semibold text-ink-400">
                      <span dir="ltr" className="tabular-nums">{upsellStations}</span> {t('courseDetailsPage.upsell.stationUnit')}
                      {upsellDuration ? ` · ${upsellDuration}` : ''}
                    </p>
                    {/* §11 the price never stands bare: the course value carries into the path. */}
                    <p className="mt-2 text-[13px] font-semibold leading-6 text-ink-400">
                      {UPGRADE_COUPON_NOTE}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-6">
                    <Link
                      to={learningPathPublicPath(upsellPath)}
                      onClick={() => trackFunnelEvent('upsell_click', { target: 'path', slug: upsellPath.slug })}
                      className="emc-cta-line text-sm"
                    >
                      {t('courseDetailsPage.upsell.viewPath')}
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleUpsellEnroll(upsellPath)}
                      className="inline-flex items-center justify-center rounded-xl bg-customOrange px-6 py-3 text-sm font-black text-white transition duration-200 hover:brightness-[1.03]"
                    >
                      {t('courseDetailsPage.upsell.enrollPath')}
                    </button>
                  </div>
                </div>
                <div className="emc-hairline" aria-hidden />
              </motion.section>
            )}

            {/* Related courses */}
            <div className="mx-auto max-w-[88rem] space-y-3 px-4 pb-4 sm:px-6 lg:px-10">
              <Suspense
                fallback={
                  <div className="h-40 animate-pulse rounded-2xl bg-white/60 ring-1 ring-slate-100" />
                }
              >
                <CourseDetailRelatedCarousel courses={displayRelatedCourses} currentSlug={course.slug} />
              </Suspense>
            </div>
        </>
      }
    />
  )
}

function CourseDetailsLoading({ dir }: { dir: 'rtl' | 'ltr' }) {
  return (
    <main
      className={`relative overflow-x-hidden bg-gradient-to-br from-[#0C2A4B] to-[#0077B6] ${PAGE_TOP}`}
      dir={dir}
    >
      <div className="flex min-h-[280px] items-center justify-center py-12">
        <div className="flex flex-col items-center gap-4">
          <div className="h-3 w-3 animate-bounce rounded-full bg-[#0077B6] [animation-delay:0s]" />
          <div className="h-3 w-3 animate-bounce rounded-full bg-[#F28C00] [animation-delay:0.15s]" />
          <div className="h-3 w-3 animate-bounce rounded-full bg-[#0077B6] [animation-delay:0.3s]" />
        </div>
      </div>

      {/* Content skeleton */}
      <div className="bg-gradient-to-b from-[#f0f4f8] to-[#f8fafc] px-4 pb-16 sm:px-6 lg:px-10">
        <div className="flex gap-2 overflow-hidden border-b border-[#0C2A4B]/8 bg-white py-4">
          {SKELETON_SLOTS.map((i) => (
            <div key={i} className="h-12 w-32 shrink-0 animate-pulse rounded-xl bg-slate-100" />
          ))}
        </div>
        <div className="mx-auto mt-6 max-w-[88rem]">
          <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
            <div className="space-y-4">
              <div className="h-40 animate-pulse rounded-2xl bg-white ring-1 ring-slate-100" />
              <div className="h-48 animate-pulse rounded-2xl bg-white ring-1 ring-slate-100" />
              <div className="h-32 animate-pulse rounded-2xl bg-white ring-1 ring-slate-100" />
            </div>
            <div className="hidden h-72 animate-pulse rounded-[1.5rem] bg-white ring-1 ring-slate-100 lg:block" />
          </div>
        </div>
      </div>
    </main>
  )
}
