import { useMemo, type ReactNode, type Ref } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { motion } from 'framer-motion'
import { BadgeCheck, CalendarDays, Clock3, MapPin, Monitor, Share2, Users, Wifi } from 'lucide-react'
import { useLanguage } from '@/i18n/useLanguage'
import type { PublicWorkshop } from '@/api/workshopsApi.public'
import { formatPublicDate, formatPublicTime, WORKSHOP_TZ_LABEL } from '@/utils/publicDetailFormat'
import { resolvePublicAssetUrl } from '@/utils/mediaUrl'
import CoverImage from '@/components/ui/CoverImage'
import { resolveCertificateAvailability } from '@/utils/programCertificateAvailability'
import { workshopPriceLabel } from './workshopPrice'
import PremiumSnapshot from '@/components/public/course-detail/premium/PremiumSnapshot'
import type { MetricWidget } from '@/components/public/course-detail/CourseDetailMetricsDashboard'
import type { ProgramScheduleStatus } from '@/utils/programSchedule'

const PAGE_TOP = 'pt-[calc(4rem+1rem)] sm:pt-[calc(4.25rem+1.25rem)]'
const STICKY_TOP = 'lg:top-[calc(4.25rem+0.75rem)]'

const AVATAR_PLACEHOLDER =
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><circle cx="40" cy="40" r="40" fill="rgb(0,119,182)"/><circle cx="40" cy="30" r="13" fill="rgba(255,255,255,0.35)"/><path fill="rgba(255,255,255,0.25)" d="M10 74c7-18 17-26 30-26s23 8 30 26"/></svg>`,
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

export type WorkshopDetailViewProps = {
  workshop: PublicWorkshop
  coverUrl: string
  isEnded: boolean
  /** The shared schedule status (programSchedule): a running workshop says «جارية الآن». */
  scheduleStatus?: ProgramScheduleStatus
  registrationOpen: boolean
  seatsFull: boolean
  /** The enroll action (hero «lg», sidebar «sm»): the public page's live CTA, or the preview's disabled one. */
  renderCta: (size?: 'sm' | 'lg') => ReactNode
  /** «مشاركة»; absent → no share button (the preview). */
  onShare?: () => void
  enrollRef?: Ref<HTMLDivElement>
  /** The page's head tags (PublicSeo), first in <main>. */
  seo?: ReactNode
  /** The mobile floating enroll bar, last in <main>. */
  mobileBar?: ReactNode
  /** «انضم الآن» of a registered participant, at the top of the light content area (the public page; never the preview). */
  joinPanel?: ReactNode
}

/**
 * The body of the public workshop page (`/workshops/{slug}` for a legacy workshop row): hero, metrics, description and the enroll
 * sidebar. Presentational only: the public page (WorkshopDetails) owns loading, registration state and the live CTA; the marketing
 * preview renders the same body with registration disabled.
 */
export default function WorkshopDetailView({
  workshop,
  coverUrl,
  isEnded,
  scheduleStatus,
  registrationOpen,
  seatsFull,
  renderCta,
  onShare,
  enrollRef,
  seo,
  mobileBar,
  joinPanel,
}: WorkshopDetailViewProps) {
  const { t } = useTranslation()
  const { lang, dir } = useLanguage()
  const metrics = useMemo(() => buildMetrics(workshop, t), [workshop, t])
  const certificateAvailability = useMemo(() => resolveCertificateAvailability(workshop), [workshop])

  const w = workshop
  const isFree = w.is_free
  const priceLabel = workshopPriceLabel(w, t, lang)
  const instructorAvatarUrl = resolvePublicAssetUrl(w.instructor_avatar)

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
      <div className="border-b border-deepBlue/6 px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-black text-slate-400">{t('workshopDetailsPage.fees')}</span>
          <div className="text-left">
            <span className={`text-xl font-black tabular-nums ${isFree ? 'text-customBlue' : 'text-customOrange'}`}>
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
        <div className="border-t border-deepBlue/6 bg-gradient-to-br from-customBlue/6 to-white px-4 py-3.5 text-start">
          <p className="mb-2 text-[10px] font-black text-deepBlue/45">{t('workshopDetailsPage.instructorLabel')}</p>
          <div className="flex items-start gap-2.5">
            <img
              src={instructorAvatarUrl ?? AVATAR_PLACEHOLDER}
              alt=""
              loading="lazy"
              className="h-11 w-11 shrink-0 rounded-xl object-cover ring-2 ring-customBlue/15"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black text-deepBlue">{w.instructor_name}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  )

  return (
    <main className={`relative overflow-x-hidden bg-deepBlue pb-20 ${PAGE_TOP} lg:pb-8`} dir={dir}>
      {seo}

      {/* ── SECTION 1: Premium dark gradient hero (matches PremiumHero exactly) ── */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[rgb(42,69,104)] via-[rgb(37,106,154)] to-[rgb(47,160,212)]">
        {/* Glows */}
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-32 right-1/4 h-[420px] w-[420px] rounded-full bg-[rgb(61,180,232)]/28 blur-[100px]" />
          <div className="absolute -bottom-16 left-0 h-[320px] w-[320px] rounded-full bg-customOrange/16 blur-[80px]" />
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
              ) : scheduleStatus === 'live' ? (
                <span data-testid="workshop-detail-live" className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/45 bg-emerald-300/22 px-3 py-1 text-[11px] font-black text-white">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-100" />
                  {t('shared.schedule.live')}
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
              {onShare ? (
                <button
                  type="button"
                  onClick={onShare}
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/30 bg-white/18 px-3.5 text-sm font-bold text-white backdrop-blur-sm transition hover:bg-white/28"
                >
                  <Share2 className="h-4 w-4" />
                  {t('workshopDetailsPage.shareBtn')}
                </button>
              ) : null}
            </div>
          </motion.div>

          {/* Right: cover image */}
          <motion.div
            initial={{ opacity: 0, x: -20, scale: 0.98 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1], delay: 0.06 }}
            // one element at every width: on phones it leads the hero (the cover is the first thing seen, whole, no crop), from lg it sits beside the text
            className="order-first flex w-full max-w-xl shrink-0 flex-col gap-2 lg:order-none lg:w-[400px] lg:max-w-none xl:w-[460px]"
            data-testid="detail-hero-cover"
          >
            <div className="group relative overflow-hidden rounded-2xl border border-white/15">
              <CoverImage
                src={coverUrl}
                variant="detail"
                alt=""
                ratio={16 / 10}
                loading="eager"
                fetchPriority="high"
                backdrop="blur"
                imgClassName="transition-transform duration-700 group-hover:scale-[1.02]"
              />
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── LIGHT CONTENT AREA ── */}
      <div className="bg-gradient-to-b from-[rgb(240,244,248)] to-slate-50">

        {joinPanel}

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
                  <h2 className="mb-3 flex items-center gap-2 text-sm font-black text-deepBlue">
                    <span className="h-4 w-1 rounded-full bg-customBlue" aria-hidden />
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

      {mobileBar}
    </main>
  )
}
