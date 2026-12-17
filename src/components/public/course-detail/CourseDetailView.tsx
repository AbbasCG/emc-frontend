import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useLanguage } from '@/i18n/useLanguage'
import {
  BadgeCheck,
  BookOpen,
  Clock3,
  Languages,
  MapPin,
  Monitor,
  Users,
} from 'lucide-react'
import type { Course } from '@/types'
import { safeTrimUnknown } from '@/utils/publicCourseNormalize'
import PublicMobileEnrollBar from '@/components/public/detail/PublicMobileEnrollBar'
import PublicDetailCtaButton from '@/components/public/detail/PublicDetailCtaButton'
import AppAlert from '@/components/ui/AppAlert'
import type { PublicEnrollCta } from '@/utils/publicCourseDetailCta'
import type { CourseDetailDerived } from '@/utils/courseDetailDerived'
import { formatPublicText, formatPublicTime, formatPublicCount } from '@/utils/publicDetailFormat'
import { LAUNCH_PROMISE, OPEN_ENROLLMENT_LABEL, REFUND_LINE, seatsLine } from '@/data/webSpec'
import {
  averageRatingFromReviews,
  categoryLabel,
  courseHasCertificate,
  extractCourseGallery,
  extractCourseVideoUrl,
  hasMeaningfulDuration,
  parseCourseReviews,
  resolveCourseSeatMetrics,
} from '@/utils/courseDetailPageData'
import type { MetricWidget } from '@/components/public/course-detail/CourseDetailMetricsDashboard'
import PremiumHero from '@/components/public/course-detail/premium/PremiumHero'
import PremiumSnapshot from '@/components/public/course-detail/premium/PremiumSnapshot'
import PremiumDescription from '@/components/public/course-detail/premium/PremiumDescription'
import PremiumSchedule from '@/components/public/course-detail/premium/PremiumSchedule'
import PremiumJourney from '@/components/public/course-detail/premium/PremiumJourney'
import ProgramScheduleLine from '@/components/public/course-detail/ProgramScheduleLine'
import PremiumLearnGrid from '@/components/public/course-detail/premium/PremiumLearnGrid'
import PremiumCurriculum from '@/components/public/course-detail/premium/PremiumCurriculum'
import PremiumStickyPanel from '@/components/public/course-detail/premium/PremiumStickyPanel'
import { programHasStarted, programLearningFormat, programScheduleLine, programStartLabel, viewerScheduleZone } from '@/utils/publicProgramSchedule'
import { buildJourneySteps } from '@/utils/programJourneySteps'
import { hasProgramCertificate } from '@/utils/programCertificateAvailability'
import { sectionOfProgram } from '@/utils/programLinks'

const PAGE_TOP = 'pt-[calc(4rem+1rem)] sm:pt-[calc(4.25rem+1.25rem)]'
const STICKY_TOP = 'lg:top-[calc(4.25rem+0.75rem)]'

function levelLabel(raw: unknown, t: TFunction): string | null {
  const s = safeTrimUnknown(raw)
  if (!s) return null
  const k = s.toLowerCase()
  if (k === 'beginner') return t('courseDetailsPage.levels.beginner')
  if (k === 'intermediate') return t('courseDetailsPage.levels.intermediate')
  if (k === 'advanced') return t('courseDetailsPage.levels.advanced')
  return s
}

function buildMetrics(
  course: Course,
  derived: CourseDetailDerived,
  t: TFunction,
): MetricWidget[] {
  const x = course as Record<string, unknown>
  const seats = resolveCourseSeatMetrics(course)
  const items: MetricWidget[] = []
  const push = (
    id: string,
    icon: MetricWidget['icon'],
    label: string,
    value: string,
    accent?: MetricWidget['accent'],
  ) => {
    const normalized = formatPublicText(value)
    if (!normalized.trim()) return
    items.push({ id, icon, label, value: normalized, accent })
  }

  // §1.3 — the snapshot never carries a start/end date for a paid product: the
  // batch opens when the seat is bought, and the promise below the CTA states when
  // it starts. Duration, seats and delivery carry the schedule meaning instead.
  if (hasMeaningfulDuration(derived.displayDuration)) {
    push('duration', Clock3, t('courseDetailsPage.metrics.duration'), derived.displayDuration, 'navy')
  }
  const startClock = formatPublicTime(course.start_time ?? x.start_time)
  const endClock = formatPublicTime(course.end_time ?? x.end_time)
  const clockRange =
 startClock && endClock ? `${startClock} ${endClock}`: startClock || endClock || ''
  // The confirmed schedule (or «not set yet») is shown under the title in the visitor's zone: the raw wall-clock time would contradict it.
  if (clockRange && !course.public_schedule) push('time', Clock3, t('courseDetailsPage.metrics.time'), clockRange, 'blue')
  if (seats.capacity != null && seats.capacity > 0) {
    push('capacity', Users, t('courseDetailsPage.metrics.capacity'), formatPublicCount(seats.capacity, t('courseDetailsPage.metrics.seatUnit')), 'green')
  }
  if (seats.enrolled != null && seats.enrolled >= 0) {
    push('enrolled', Users, t('courseDetailsPage.metrics.enrolled'), formatPublicCount(seats.enrolled, t('courseDetailsPage.metrics.enrolledUnit')), 'navy')
  }
  if (seats.remaining != null) {
    push('remaining', Users, t('courseDetailsPage.metrics.remaining'), formatPublicCount(seats.remaining, t('courseDetailsPage.metrics.seatUnit')), 'green')
  }
  if (derived.deliveryAr) push('delivery', Monitor, t('courseDetailsPage.metrics.delivery'), derived.deliveryAr, 'blue')
  const lang = safeTrimUnknown(course.language ?? x.language)
  if (lang) push('language', Languages, t('courseDetailsPage.metrics.language'), lang, 'navy')
  if (derived.locationLabel) push('location', MapPin, t('courseDetailsPage.metrics.location'), derived.locationLabel, 'navy')
  if (courseHasCertificate(course) && derived.certificateLine) {
    push('certificate', BadgeCheck, t('courseDetailsPage.metrics.certificate'), derived.certificateLine, 'orange')
  }
  if (derived.sessionsLabel) push('sessions', BookOpen, t('courseDetailsPage.metrics.sessions'), derived.sessionsLabel, 'orange')

  return items
}

export type CourseDetailViewProps = {
  course: Course
  derived: CourseDetailDerived
  /** The enroll action of the head, the registration card and the mobile bar (the preview passes a disabled one). */
  enrollCta: PublicEnrollCta
  /** The viewer's own time zone (signed in), for the schedule line. */
  viewerTimezone?: string | null
  /**
   * Visitor-style words that replace «الموعد لم يُحدد بعد» (and the blended «no live meeting yet») when nothing is drawable — the staff
   * preview's date known without its time (dateOnlyScheduleNote). Reaches the line under the title and the schedule rows alike. Never
   * staff text: the public pages pass nothing.
   */
  scheduleUnsetNote?: string | null
  wishlisted?: boolean
  /** Absent → no wishlist button (the preview). */
  onToggleWishlist?: () => void
  /** Absent → no share button (the preview). */
  onShare?: () => void
  /** The page's head tags (PublicSeo, JSON-LD), first in <main>. */
  seo?: ReactNode
  /** A banner at the top of the light content area (back from a completed enrolment). */
  banner?: ReactNode
  /** «انضم الآن» of a registered participant, right below the hero (after the banner), as on the workshop page. */
  joinPanel?: ReactNode
  /** What follows the main grid (the path upsell, related courses). */
  afterBody?: ReactNode
  /** The server refused a checkout because the program has ended: the page closes every register action. */
  onProgramEnded?: (message: string) => void
}

/**
 * The body of the public program page (`/courses/{slug}`, and `/workshops/{slug}` for a one-session workshop): hero, snapshot,
 * description, journey, curriculum, schedule, outcomes and the registration card. Presentational only: the public page
 * (CourseDetails) owns loading, the address, tracking and the live enroll CTA; the marketing preview renders the same body with
 * registration disabled.
 */
export default function CourseDetailView({
  course,
  derived,
  enrollCta,
  viewerTimezone = null,
  scheduleUnsetNote = null,
  wishlisted = false,
  onToggleWishlist,
  onShare,
  seo,
  banner,
  joinPanel,
  afterBody,
  onProgramEnded,
}: CourseDetailViewProps) {
  const { t, i18n } = useTranslation()
  const { dir } = useLanguage()

  // The date by the title and the journey's wording both come from the record (its confirmed schedule, its kind), never from the
  // address it was opened through: an old /courses/ link to a workshop still says «الورشة».
  const viewerZone = viewerScheduleZone(viewerTimezone)
  const uiLanguage = i18n.language
  const arabicUi = !/^(en|nl)/iu.test(uiLanguage ?? '')
  // live (every workshop), self-paced (no date: «التعلّم حسب وقتك») or recorded with live meetings (the next live meeting)
  const learningFormat = programLearningFormat(course)
  const scheduleLine = useMemo(() => {
    const line = programScheduleLine(course.public_schedule, { timezone: viewerZone, language: uiLanguage, format: learningFormat })
    return (line.state === 'unset' || line.state === 'liveUnset') && scheduleUnsetNote ? { ...line, note: scheduleUnsetNote } : line
  }, [course.public_schedule, viewerZone, uiLanguage, learningFormat, scheduleUnsetNote])
  const journeySteps = useMemo(() => {
    const selfPaced = learningFormat === 'self_paced'
    return buildJourneySteps(
      {
        kind: sectionOfProgram(course) === 'workshops' ? 'workshop' : 'course',
        startLabel: selfPaced ? null : programStartLabel(course.public_schedule, course.start_date, { timezone: viewerZone, language: uiLanguage }),
        started: !selfPaced && programHasStarted(course.public_schedule),
        registrationOpen: derived.registration.open && !derived.seatsFull,
        selfPaced,
        meetingsCount: !selfPaced && course.public_schedule?.confirmed ? course.public_schedule.meetings_count : null,
        // these labels are Arabic-only today: an English or Dutch sentence gets none rather than a mixed one
        sessionsLabel: arabicUi ? derived.sessionsLabel : null,
        hoursLabel: arabicUi ? derived.hoursLabel : null,
        deliveryLabel: arabicUi ? derived.deliveryAr : null,
        completionHint: derived.completionHint,
        certificate: { available: hasProgramCertificate(course), line: derived.certificateLine },
      },
      t,
    )
  }, [course, derived, viewerZone, uiLanguage, arabicUi, learningFormat, t])

  const learningItems = useMemo(() => {
    const fullDesc = derived.fullDescription?.trim() ?? ''
    return derived.learningItems.filter((item) => {
      const key = item.toLowerCase().slice(0, Math.min(28, item.length))
      return key.length < 8 || !fullDesc.toLowerCase().includes(key)
    })
  }, [derived])

  const reviews = useMemo(() => parseCourseReviews(course), [course])

  const averageRating = useMemo(() => {
    const x = course as Record<string, unknown>
    const apiAvg = x.average_rating ?? x.rating ?? x.avg_rating
    if (apiAvg != null && Number.isFinite(Number(apiAvg)))
      return Math.round(Number(apiAvg) * 10) / 10
    return averageRatingFromReviews(reviews)
  }, [course, reviews])

  const metrics = useMemo(
    () => buildMetrics(course, derived, t),
    [course, derived, t],
  )

  function handleVideoPreview() {
    const url = extractCourseVideoUrl(course)
    if (url) window.open(url, '_blank', 'noopener,noreferrer')
  }

  const {
    isFree,
    registration,
    coverUrl,
    instructor,
    curriculumGroups,
    requirementsItems,
    priceLabel,
    originalPriceLabel,
    seatsFull,
  } = derived

  // §1.3 — urgency is seats, never a date or a countdown. Rendered only when the
  // API reports a real remaining-seat number.
  const seatsUrgency =
    derived.isEnded || seatsFull ? null : seatsLine(resolveCourseSeatMetrics(course).remaining)

  const gallery = extractCourseGallery(course, coverUrl)
  const videoUrl = extractCourseVideoUrl(course)
  const category = categoryLabel(course, derived)
  const level = levelLabel(course.level ?? (course as Record<string, unknown>).level, t)

  const enrollSidebar = (
    <div className="overflow-hidden text-start">
      <div className="border-b border-deepBlue/6 bg-gradient-to-l from-brand-50 to-white px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-black tracking-tight text-deepBlue">{t('courseDetailsPage.sidebar.title')}</h3>
          <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ring-1 ${
            derived.isEnded ? 'bg-slate-100 text-slate-700 ring-slate-200'
            : registration.open && !seatsFull
              ? 'bg-brand-50 text-ocean ring-brand-100'
              : 'bg-orange-50 text-orange-800 ring-orange-100'
          }`}>
            {derived.isEnded ?
              t(`programRegistration.ended.${sectionOfProgram(course) === 'workshops' ? 'workshop' : 'course'}`)
            : registration.open && !seatsFull ?
              OPEN_ENROLLMENT_LABEL
            : seatsFull ? t('courseDetailsPage.sidebar.statusFull')
            : t('courseDetailsPage.sidebar.statusClosed')}
          </span>
        </div>
        {seatsUrgency && (
          <p className="mt-2 text-[11px] font-bold text-ink-400">{seatsUrgency}</p>
        )}
      </div>
      {derived.endedMessage ?
        <div className="border-b border-deepBlue/6 bg-slate-50 px-5 py-3">
          <p className="text-[12px] font-semibold leading-relaxed text-deepBlue/70">{derived.endedMessage}</p>
        </div>
      : null}
      <div className="border-b border-deepBlue/6 px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-black text-slate-400">{t('courseDetailsPage.sidebar.fees')}</span>
          <div className="text-left">
            {originalPriceLabel && !isFree && (
              <span className="block text-[10px] font-bold text-slate-400 line-through tabular-nums">
                {originalPriceLabel}
              </span>
            )}
            <span className={`text-xl font-black tabular-nums ${isFree ? 'text-customBlue' : 'text-accent-700'}`}>
              {isFree ? t('courseDetailsPage.sidebar.free') : priceLabel}
            </span>
          </div>
        </div>
        {originalPriceLabel && !isFree && (
          <p className="mt-2 text-[11px] font-bold text-ink-400">{t('courseDetailsPage.sidebar.accessPrice')}</p>
        )}
      </div>
      <div className="space-y-3 p-4 sm:p-5">
        <PublicDetailCtaButton cta={enrollCta} className="w-full justify-center" onProgramEnded={onProgramEnded} />
        {enrollCta.message && (
          <AppAlert type={enrollCta.disabled ? 'info' : 'error'} title={enrollCta.message} />
        )}

        {/* §8 the launch promise, verbatim from webSpec, on a hairline seam. Rendered only for paid courses */}
        {!isFree && (
          <>
            <div className="emc-hairline" aria-hidden />
            <p className="text-[12px] leading-6 text-ink-400">{LAUNCH_PROMISE}</p>
            <p className="text-[12px] font-bold leading-6 text-ink-500">{REFUND_LINE}</p>
          </>
        )}
      </div>
    </div>
  )

  return (
    <main
      className={`relative overflow-x-hidden bg-deepBlue pb-20 ${PAGE_TOP} lg:pb-8`}
      dir={dir}
    >
      {seo}

      {/* ── SECTION 1: Immersive hero ── */}
      <PremiumHero
        course={course}
        derived={derived}
        coverUrl={coverUrl}
        gallery={gallery}
        videoUrl={videoUrl}
        category={category}
        level={level}
        rating={averageRating}
        reviewCount={reviews.length}
        wishlisted={wishlisted}
        onToggleWishlist={onToggleWishlist}
        onShare={onShare}
        onVideoPreview={videoUrl ? handleVideoPreview : undefined}
        scheduleLine={<ProgramScheduleLine line={scheduleLine} />}
        cta={
          <PublicDetailCtaButton
            cta={enrollCta}
            size="lg"
            onProgramEnded={onProgramEnded}
          />
        }
      />

      {/* ── LIGHT CONTENT AREA ── */}
      <div className="bg-gradient-to-b from-[rgb(240,244,248)] to-slate-50">

        {banner}

        {joinPanel}

        {/* ── SECTION 2: Course snapshot ── */}
        <PremiumSnapshot items={metrics} />

        {/* ── MAIN BODY GRID ── */}
        {/* id="enroll": /courses/{slug}#enroll must land on the action. The enroll panel
            renders twice (mobile inline + desktop aside), each hidden in the opposite
            viewport an id on the panel itself would resolve to a display:none element
            and noop. This wrapper always has a box: on desktop the sticky enroll aside
            sits at its top edge, on mobile the fixed enroll bar stays pinned in view. */}
        <div id="enroll" className="mx-auto max-w-[88rem] scroll-mt-24 px-4 py-4 sm:px-6 lg:px-10 lg:py-5">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-6">

            <div className="space-y-3">

              <PremiumDescription
                derived={derived}
                shortDescription={course.short_description}
                requirementsItems={requirementsItems}
              />

              <div className="rounded-2xl border border-line bg-white p-3.5 sm:p-4">
                <PremiumJourney steps={journeySteps} />
              </div>

              {curriculumGroups.some((g) => g.items.some((x) => x.trim())) && (
                <div className="rounded-2xl border border-line bg-white p-3.5 sm:p-4">
                  <PremiumCurriculum groups={curriculumGroups} />
                </div>
              )}

              <PremiumSchedule course={course} derived={derived} scheduleLine={scheduleLine} />

              {learningItems.length > 0 && (
                <div className="rounded-2xl border border-line bg-white p-3.5 sm:p-4">
                  <PremiumLearnGrid items={learningItems} />
                </div>
              )}

              <div className="lg:hidden">
                <PremiumStickyPanel instructor={instructor}>
                  {enrollSidebar}
                </PremiumStickyPanel>
              </div>
            </div>

            <aside className={`hidden lg:sticky ${STICKY_TOP} lg:block lg:self-start`}>
              <PremiumStickyPanel instructor={instructor}>
                {enrollSidebar}
              </PremiumStickyPanel>
            </aside>
          </div>
        </div>

        {afterBody}
      </div>

      {/* Mobile floating enroll bar */}
      <PublicMobileEnrollBar
        visible
        priceHint={isFree ? t('courseDetailsPage.sidebar.free') : priceLabel}
        actionLabel={enrollCta.label}
        disabled={enrollCta.disabled}
        onAction={() => {}}
        extra={
          enrollCta.href ? (
            <Link
              to={enrollCta.href}
              className="inline-flex h-11 min-w-[8.5rem] flex-1 items-center justify-center rounded-xl bg-customOrange px-4 text-sm font-black text-white"
            >
              {enrollCta.label}
            </Link>
          ) : undefined
        }
      />
    </main>
  )
}
