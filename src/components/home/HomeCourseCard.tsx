import { memo } from 'react'
import { Link } from 'react-router'
import { learningPathPublicPath, publicProgramPath, publicSectionOf } from '@/utils/programLinks'
import { motion } from 'framer-motion'
import {
  Clock,
  MapPin,
  Monitor,
  Calendar,
  Sparkles,
  Target,
  CheckCircle2,
  Languages,
} from 'lucide-react'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import type { Course } from '../../types'
import { formatPrice } from '../../utils/course'
import { resolvePublicAssetUrl } from '@/utils/mediaUrl'
import CourseStatusBadge from '@/components/shared/CourseStatusBadge'
import CoverImage from '@/components/ui/CoverImage'
import { resolveCourseSeatMetrics } from '@/utils/courseDetailPageData'
import {
  allCourseTitles,
  courseDeliveryLabel,
  courseLevelLabel,
  formatLocalizedNumber,
  programLanguageLabel,
  resolveCourseDeliveryKind,
  resolveCourseDescription,
  resolveCourseTitle,
} from '@/utils/courseLocalization'
import { useLanguage } from '@/i18n/useLanguage'
import { staggerItem } from '@/utils/animations'
import { useScheduleNow } from '@/hooks/useScheduleNow'
import {
  formatProgramScheduleDate,
  formatProgramScheduleTime,
  programScheduleMoment,
  resolveProgramSchedule,
  type ProgramScheduleMoment,
} from '@/utils/programSchedule'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'

type Props = {
  course: Course
  index?: number
  /** The page's schedule clock (one clock per page); default: the shared clock. */
  nowMs?: number
}

/** The card's date (Amsterdam calendar date, never UTC midnight) with its Amsterdam time when known. */
function formatMomentLabel(moment: ProgramScheduleMoment | null, lang: string, t: TFunction): string | null {
  if (!moment) return null
  const date = formatProgramScheduleDate(moment.at, lang)
  // «بتوقيت هولندا / Netherlands time / Nederlandse tijd» from i18n, never hardcoded.
  return moment.showTime
    ? `${date} · ${formatProgramScheduleTime(moment.at, lang)} ${t('courseDetailsPage.scheduleLine.reference')}`
    : date
}

function resolveProgramTier(course: Course, t: TFunction): { kind: 'workshop' | 'path' | 'course'; label: string; badgeCls: string; isFree: boolean } {
  const isFree = course.type === 'free' || Boolean(course.is_free) || Number(course.price) === 0
  // Classification reads every language's title, so the tier never flips with the interface language.
  const title = allCourseTitles(course).toLowerCase()
  const rawCatalogType = (course as Record<string, unknown>).catalog_type as string | undefined
  const kind = ((course.program_kind || course.program_type || rawCatalogType || '') as string).toLowerCase()
  const hours = Number(course.training_hours || 0)

  // A row from the learning-paths endpoint is a path whatever its title says.
  if (course.public_section === 'learning-paths') {
    return {
      kind: 'path',
      label: t('home.card.tiers.path'),
      badgeCls: 'bg-customBlue/10 text-customBlue border-customBlue/30',
      isFree,
    }
  }

  if (
    kind === 'workshop' ||
    title.includes('ورشة') ||
    title.includes('ندوة') ||
    title.includes('workshop') ||
    title.includes('seminar') ||
    (hours > 0 && hours <= 6)
  ) {
    return {
      kind: 'workshop',
      label: isFree ? t('home.card.tiers.workshopFree') : t('home.card.tiers.workshopPaid'),
      badgeCls: 'bg-amber-500/10 text-amber-800 border-amber-300/60',
      isFree,
    }
  }

  if (
    course.learning_path != null ||
    Boolean(course.is_part_of_learning_path) ||
    kind === 'path' ||
    title.includes('مسار') ||
    title.includes('دبلوم') ||
    title.includes('diploma') ||
    title.includes('leertraject') ||
    hours >= 40
  ) {
    return {
      kind: 'path',
      label: t('home.card.tiers.path'),
      badgeCls: 'bg-customBlue/10 text-customBlue border-customBlue/30',
      isFree,
    }
  }

  return {
    kind: 'course',
    label: t('home.card.tiers.course'),
    badgeCls: 'bg-deepBlue/10 text-deepBlue border-deepBlue/20',
    isFree,
  }
}

function resolveOutcomeHook(course: Course, t: TFunction, lang: string): { text: string; locale: string | null } {
  // The program's own description in the interface language (translations → en → ar → legacy).
  const description = resolveCourseDescription(course, lang)
  if (description.text) return description
  const title = allCourseTitles(course).toLowerCase()
  if (
    title.includes('برمج') || title.includes('كود') || title.includes('ويب') || title.includes('مطور') ||
    title.includes('develop') || title.includes('coding') || title.includes('web') || title.includes('programmeren')
  ) {
    return { text: t('home.card.outcomes.dev'), locale: lang }
  }
  if (
    title.includes('ذكاء') || title.includes('بيان') || title.includes('آل') || title.includes('ai') ||
    title.includes('data') || title.includes('kunstmatige')
  ) {
    return { text: t('home.card.outcomes.ai'), locale: lang }
  }
  if (
    title.includes('إدارة') || title.includes('قياد') || title.includes('مشروع') ||
    title.includes('manage') || title.includes('leadership') || title.includes('project')
  ) {
    return { text: t('home.card.outcomes.mgmt'), locale: lang }
  }
  if (title.includes('تصميم') || title.includes('واجه') || title.includes('design') || title.includes('ontwerp')) {
    return { text: t('home.card.outcomes.design'), locale: lang }
  }
  if (
    title.includes('لغ') || title.includes('إنجليز') || title.includes('هولند') ||
    title.includes('english') || title.includes('dutch') || title.includes('nederlands') || title.includes('taal')
  ) {
    return { text: t('home.card.outcomes.lang'), locale: lang }
  }
  return { text: t('home.card.outcomes.default'), locale: lang }
}

function resolveLevelText(course: Course, tierKind: 'workshop' | 'path' | 'course', t: TFunction): string {
  // A level CODE ('beginner') is translated; backend free text is shown as sent.
  const label = courseLevelLabel(course.level, t)
  if (label) return label
  if (tierKind === 'workshop') return t('home.card.levels.beginnerToInter')
  if (tierKind === 'path') return t('home.card.levels.interToAdv')
  return t('home.card.levels.all')
}

function HomeCourseCard({ course, nowMs: pageNowMs }: Props) {
  const { t } = useTranslation()
  // Language switching is purely local: title/description re-resolve from the
  // already-loaded `translations` object, with no API request.
  const { lang, dir } = useLanguage()
  const ownNowMs = useScheduleNow()
  const nowMs = pageNowMs ?? ownNowMs
  const rawImg =
    course.course_image ||
    course.image_url ||
    course.thumbnail ||
    course.image ||
    course.cover_image

  const imgSrc = rawImg ? (resolvePublicAssetUrl(rawImg) ?? rawImg) : null
  const cardSrc = course.image_card_url ? (resolvePublicAssetUrl(course.image_card_url) ?? course.image_card_url) : null

  const isFree = course.type === 'free' || Boolean(course.is_free) || Number(course.price) === 0
  // Attendance from its code (delivery_type/location_type/session_format) or the is_online flag.
  const deliveryKind = resolveCourseDeliveryKind(course)
  const deliveryLabel = courseDeliveryLabel(course, t) ?? t('home.card.onsite')
  const isOnline = deliveryKind === 'online' || deliveryKind === 'hybrid'
  // Delivery-language badge, named in the interface language; absent when the row sends no language.
  const languageLabel = programLanguageLabel(course.language, lang)
  const localizedTitle = resolveCourseTitle(course, lang)
  const titleText = localizedTitle.text || t('courseDetailsPage.shareFallbackTitle')

  const instructorName = course.instructor?.name || course.instructor_name || null
  const hours = course.training_hours ? Math.round(Number(course.training_hours)) : null

  const isWorkshop = course.program_type === 'workshop' || Boolean((course as Record<string, unknown>).is_workshop)
  // one status for the badge and the order of the section (programSchedule), re-read on this clock
  const schedule = resolveProgramSchedule(course, nowMs)
  const isEnded = schedule.status === 'ended'
  const isLive = schedule.status === 'live'
  const moment = programScheduleMoment(schedule)
  // the address of its kind (a one-session workshop too), the same one that is copied and shared
  const isLearningPath = course.public_section === 'learning-paths'
  const detailHref = isLearningPath ? learningPathPublicPath(course) : publicProgramPath(isWorkshop ? 'workshops' : publicSectionOf(course), course.slug)
  // A path shows only what the API sent: no chip rather than an invented duration, attendance or level.
  const showDuration = !isLearningPath || Boolean(hours || course.duration)
  const showModality = !isLearningPath || deliveryKind !== null
  const showLevel = !isLearningPath || courseLevelLabel(course.level, t) != null
  const chipCount = [showDuration, showModality, showLevel].filter(Boolean).length
  const detailLabel = isWorkshop ? t('home.card.workshopCta') : t('home.card.programCta')

  const tier = resolveProgramTier(course, t)
  const formattedDate = formatMomentLabel(moment, lang, t)
  const outcomeHook = resolveOutcomeHook(course, t, lang)
  const levelText = resolveLevelText(course, tier.kind, t)
  const priceLabel = formatPrice(course.price, lang, course.currency) || t('workshopsPage.paid')

  const seatMetrics = resolveCourseSeatMetrics(course)
  // Never invent scarcity: nothing is shown unless a real remaining-seats number exists (same rule as webSpec's seatsLine, now translated).
  const remainingSeats = seatMetrics.remaining
  const seatsUrgency = isEnded || remainingSeats == null || !Number.isFinite(remainingSeats) ? null : t('home.card.seatsLeft', { n: formatLocalizedNumber(Math.round(remainingSeats), lang) })
  const isHighDemand = !isEnded && seatMetrics.remaining != null && seatMetrics.remaining <= 5 && seatMetrics.remaining > 0
  const isFullCapacity = !isEnded && seatMetrics.remaining === 0

  return (
    <motion.article
      variants={staggerItem}
      dir={dir}
      aria-label={titleText}
      className={`group relative flex flex-col justify-between rounded-2xl border border-line bg-white p-5 sm:p-6 transition-colors duration-200 hover:border-customBlue/50 ${
        isEnded ? 'opacity-85 grayscale-[0.2]' : ''
      }`}
    >
      <div>
        {/* 1. Top Classification Bar (3-Second Rule) */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Primary Tier Badge */}
            <span
              className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1 text-xs font-black shadow-xs ${tier.badgeCls}`}
            >
              <Sparkles size={12} className="shrink-0" />
              <span>{tier.label}</span>
            </span>

            {/* Chronological Status */}
            {isEnded ? (
              <span className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
                {t('home.card.ended')}
              </span>
            ) : isLive ? (
              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-300/70 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                <Calendar size={11} className="text-emerald-600" />
                <span>{t('shared.schedule.live')}</span>
                {formattedDate ? <span className="font-semibold">· {t('shared.schedule.nextMeeting')}: {formattedDate}</span> : null}
              </span>
            ) : formattedDate ? (
              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-300/70 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                <Calendar size={11} className="text-emerald-600" />
                <span>{t('home.card.startsPrefix', { date: formattedDate })}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-lg border border-sky-300/70 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-800">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-500 animate-pulse" />
                <span>{t('home.card.instantEnroll')}</span>
              </span>
            )}
            {/* Delivery language, named in the interface language */}
            {languageLabel ? (
              <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-600">
                <Languages size={11} className="shrink-0 text-customBlue" />
                <span>{t('shared.card.programLanguage', { language: languageLabel })}</span>
              </span>
            ) : null}
          </div>

          {/* Price Tag */}
          <div className="shrink-0">
            {isFree ? (
              <span className="inline-block rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-black text-white shadow-xs">
                {t('home.card.freeBadge')}
              </span>
            ) : (
              <span className="font-latin text-base font-black text-deepBlue" dir="auto">
                {priceLabel}
              </span>
            )}
          </div>
        </div>

        {/* Thumbnail & Title Layout */}
        <div className="flex items-start gap-4 mb-4">
          <div className="flex w-24 shrink-0 flex-col items-center gap-1.5 sm:w-32">
            <CoverImage
              src={imgSrc}
              cardSrc={cardSrc}
              alt={titleText}
              className="rounded-2xl border border-slate-100"
              imgClassName="transition-transform duration-500 group-hover:scale-105"
            />
            {/* status sits under the cover, never on it (the cover's own title/logo stays visible) */}
            {isEnded && <CourseStatusBadge isEnded placement="inline" />}
          </div>

          <div className="min-w-0 flex-1 text-start">
            {instructorName && (
              <p className="text-[11px] font-bold text-customBlue mb-1">
                {t('home.card.presentedBy', { name: instructorName })}
              </p>
            )}

            <h3
              lang={localizedTitle.locale ?? undefined}
              className="line-clamp-2 font-display text-base font-black leading-snug text-deepBlue transition group-hover:text-customBlue sm:text-lg"
            >
              <Link to={detailHref}>{titleText}</Link>
            </h3>

            {/* Dynamic Demand / Seats Indicator */}
            {isHighDemand && seatsUrgency ? (
              <div className="mt-1.5 flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/10 px-2 py-0.5 text-[11px] font-black text-customOrange border border-amber-300/60">
                  <span className="h-1.5 w-1.5 rounded-full bg-customOrange animate-ping" />
                  <span>{seatsUrgency}</span>
                </span>
              </div>
            ) : seatsUrgency ? (
              <p className="mt-1 text-[11px] font-black text-customOrange">
                {seatsUrgency}
              </p>
            ) : isFullCapacity ? (
              <div className="mt-1.5 flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-black text-rose-700 border border-rose-200">
                  {t('home.card.fullCapacity')}
                </span>
              </div>
            ) : seatMetrics.enrolled != null && seatMetrics.enrolled >= 5 ? (
              <p className="mt-1 text-[11px] font-bold text-slate-500">
                {t('home.card.enrolledCount', { count: formatLocalizedNumber(seatMetrics.enrolled, lang) })}
              </p>
            ) : null}
          </div>
        </div>

        {/* 2. Practical Outcome Hook (مؤشر القيمة التطبيقية) */}
        <div className="mb-4 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 text-start">
          <div className="flex items-start gap-2">
            <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-600" />
            <p lang={outcomeHook.locale ?? undefined} className="text-xs font-bold leading-relaxed text-slate-700">
              {outcomeHook.text}
            </p>
          </div>
        </div>

        {/* 3. Triad Metadata Tokens (شريط البيانات الثلاثي) */}
        {chipCount > 0 ? (
          <div className={`grid gap-2 py-3 border-t border-slate-100 text-center text-[11px] font-bold text-slate-600 ${chipCount === 3 ? 'grid-cols-3' : chipCount === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {/* Duration */}
            {showDuration ? (
              <div className="flex items-center justify-center gap-1.5 rounded-lg bg-slate-50 py-1.5 px-2">
                <Clock size={13} className="text-customBlue shrink-0" />
                <span className="truncate">{hours ? t('home.card.hours', { count: formatLocalizedNumber(hours, lang) }) : (isLearningPath && course.duration) || t('home.card.flexible')}</span>
              </div>
            ) : null}

            {/* Modality */}
            {showModality ? (
              <div className="flex items-center justify-center gap-1.5 rounded-lg bg-slate-50 py-1.5 px-2">
                {isOnline ? (
                  <Monitor size={13} className="text-customBlue shrink-0" />
                ) : (
                  <MapPin size={13} className="text-customBlue shrink-0" />
                )}
                <span className="truncate">{deliveryLabel}</span>
              </div>
            ) : null}

            {/* Level */}
            {showLevel ? (
              <div className="flex items-center justify-center gap-1.5 rounded-lg bg-slate-50 py-1.5 px-2">
                <Target size={13} className="text-customBlue shrink-0" />
                <span className="truncate">{levelText}</span>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* 4. Full-Width Direct CTA (10% Accent Orange, min 44px touch target) */}
      <div className="mt-4 pt-3 border-t border-slate-100">
        <Link
          to={detailHref}
          className="flex h-11 sm:h-12 w-full items-center justify-center gap-2 rounded-xl bg-customOrange px-4 text-xs sm:text-sm font-black text-white shadow-md shadow-customOrange/20 transition-all duration-200 hover:bg-customOrange/90 hover:shadow-lg active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-customOrange focus:ring-offset-2"
        >
          <span>{detailLabel}</span>
          <ArrowLeftIcon size={16} className={dir === 'ltr' ? 'rotate-180' : undefined} />
        </Link>
      </div>
    </motion.article>
  )
}

export default memo(HomeCourseCard)
