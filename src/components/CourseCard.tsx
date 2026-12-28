import { memo } from 'react'
import { Link } from 'react-router'
import { motion } from 'framer-motion'
import { ArrowLeft, BookOpen, Building2, Clock3, Languages, MapPin, Monitor } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Course } from '../types'
import { fadeUp, formatPrice } from '../utils/course'
import { resolveCourseCoverImageUrl } from '@/utils/publicCourseDisplay'
import CourseStatusBadge from '@/components/shared/CourseStatusBadge'
import { resolveCourseIsEnded } from '@/utils/courseEnded'
import { formatPublicCount } from '@/utils/publicDetailFormat'
import { programPublicPath } from '@/utils/programLinks'
import { resolveLang } from '@/i18n'
import {
  courseDeliveryLabel,
  courseLevelLabel,
  formatLocalizedNumber,
  programLanguageLabel,
  resolveCourseDeliveryKind,
  resolveCourseDescription,
  resolveCourseTitle,
} from '@/utils/courseLocalization'

type CourseCardProps = {
  course: Course
  index: number
}

function CourseCard({ course, index }: CourseCardProps) {
  const { t, i18n } = useTranslation()
  // Language switching is purely local: title/description re-resolve from the
  // already-loaded `translations` object (selected → en → ar → legacy), no API request.
  const { code: lang, dir } = resolveLang(i18n.resolvedLanguage ?? i18n.language)

  const image = resolveCourseCoverImageUrl(course)
  const isFree = course.type === 'free' || Boolean(course.is_free) || Number(course.price) === 0
  const isEnded = resolveCourseIsEnded(course)

  const localizedTitle = resolveCourseTitle(course, lang)
  const titleText = localizedTitle.text || t('courseDetailsPage.shareFallbackTitle')
  const description = resolveCourseDescription(course, lang)
  const descriptionText = description.text || t('shared.card.defaultDescription')

  // Attendance from its code (delivery_type/location_type/session_format) or the is_online flag;
  // this card keeps its established «أونلاين / حضوري» wording through the workshops keys.
  const deliveryKind = resolveCourseDeliveryKind(course)
  const deliveryLabel =
    courseDeliveryLabel(course, t, {
      online: 'workshopsPage.card.online',
      onsite: 'workshopsPage.card.offline',
      hybrid: 'workshopsPage.card.hybrid',
    }) ?? t('workshopsPage.card.offline')
  const isOnline = deliveryKind === 'online' || deliveryKind === 'hybrid'

  // Delivery-language badge, named in the interface language; absent when the row sends no language.
  const languageLabel = programLanguageLabel(course.language, lang)
  const levelLabel = courseLevelLabel(course.level, t)
  const priceLabel = formatPrice(course.price, lang, course.currency) || t('workshopsPage.paid')

  return (
    <motion.article
      variants={fadeUp}
      initial="hidden"
      animate="visible"
      whileHover={{ y: -6 }}
      transition={{ duration: 0.45, delay: index * 0.05 }}
      dir={dir}
      aria-label={titleText}
      className="group overflow-hidden rounded-2xl bg-white text-start shadow-lg shadow-slate-200/80 ring-1 ring-slate-100 transition-shadow hover:shadow-2xl hover:shadow-slate-200"
    >
      <div className="relative h-52 overflow-hidden">
        {image ? (
          <img
            src={image}
            alt={titleText}
            className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-deepBlue via-[#0E5A8A] to-customBlue">
            <BookOpen className="h-14 w-14 text-white/25" aria-hidden />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-deepBlue/60 via-transparent to-transparent" />

        {isEnded ? (
          <div className="absolute end-4 top-4 z-10">
            <CourseStatusBadge isEnded placement="overlay" />
          </div>
        ) : null}

        <span
          dir="auto"
          className={`absolute start-4 top-4 rounded-full px-4 py-1.5 text-xs font-black text-white backdrop-blur-sm ${
            isFree ? 'bg-customBlue/90' : 'bg-customOrange/90'
          }`}
        >
          {isFree ? t('courseDetailsPage.sidebar.free') : priceLabel}
        </span>

        <span className="absolute bottom-4 end-4 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-black text-deepBlue shadow">
          {isOnline ? (
            <Monitor size={13} className="text-customBlue" />
          ) : (
            <MapPin size={13} className="text-customOrange" />
          )}
          {deliveryLabel}
        </span>

        {languageLabel ? (
          <span className="absolute bottom-4 start-4 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-black text-deepBlue shadow">
            <Languages size={13} className="text-customBlue" />
            {t('shared.card.programLanguage', { language: languageLabel })}
          </span>
        ) : null}
      </div>

      <div className="flex min-h-[256px] flex-col p-6">
        <h3
          lang={localizedTitle.locale ?? undefined}
          className="line-clamp-2 font-display text-xl font-black leading-8 text-deepBlue"
        >
          {titleText}
        </h3>
        <p
          lang={description.locale ?? undefined}
          className="mt-3 line-clamp-3 min-h-[66px] text-sm leading-7 text-slate-500"
        >
          {descriptionText}
        </p>

        <div className="mt-4 grid gap-2 text-sm font-semibold text-slate-500">
          {course.training_hours ? (
            <span className="inline-flex items-center gap-2">
              <Clock3 size={15} className="text-customBlue" />
              {t('home.pathFinder.meta.hours', {
                hours: formatLocalizedNumber(Math.round(Number(course.training_hours)), lang),
              })}
            </span>
          ) : null}
          <span className="inline-flex items-center gap-2">
            <Building2 size={15} className="text-customBlue" />
            {course.capacity
              ? formatPublicCount(Number(course.capacity), t('workshopsPage.card.seatsAvailable'), lang)
              : t('shared.card.limitedSeats')}
          </span>
          {levelLabel ? (
            <span className="inline-flex items-center gap-2">
              <BookOpen size={15} className="text-customOrange" />
              {levelLabel}
            </span>
          ) : null}
        </div>

        <motion.div whileHover={{ scale: 1.02 }} className="mt-auto pt-5">
          <Link
            to={programPublicPath(course)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-customBlue px-5 py-3 text-sm font-extrabold text-white transition hover:bg-[#1f7aab]"
          >
            {t('shared.card.courseDetails')}
            {/* Forward arrow follows the language direction: left in RTL, right in LTR. */}
            <ArrowLeft size={17} className={dir === 'ltr' ? 'rotate-180' : undefined} />
          </Link>
        </motion.div>
      </div>
    </motion.article>
  )
}

export default memo(CourseCard)
