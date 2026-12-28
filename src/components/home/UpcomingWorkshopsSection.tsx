import { Link } from 'react-router'
import { motion } from 'framer-motion'
import { CalendarDays, Clock, MapPin, Monitor, Ticket } from 'lucide-react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { useLanguage } from '@/i18n/useLanguage'
import type { Course } from '../../types'
import { resolveCourseIsEnded } from '@/utils/courseEnded'
import { programPublicPath, sectionOfProgram } from '@/utils/programLinks'
import {
  formatProgramScheduleDate,
  formatProgramScheduleTime,
  programScheduleMoment,
  resolveProgramSchedule,
  sortProgramsBySchedule,
} from '@/utils/programSchedule'
import { staggerContainer, staggerItem } from '@/utils/animations'
import { intlLocaleFor, resolveCourseDescription, resolveCourseTitle } from '@/utils/courseLocalization'

/**
 * Shared, read-only helpers for the homepage proposal sections.
 * They only format fields that arrived from the API; a missing price, date or
 * duration stays missing instead of being replaced with an invented value.
 */
export function isPublishedProgram(program: Course): boolean {
  const status = String(program.status ?? '').trim().toLowerCase()
  if (program.is_published === false || program.is_published === 0) return false
  return status === '' || status === 'published' || status === 'active'
}

export function isFreeProgram(program: Course): boolean {
  if (program.type === 'free' || program.is_free === true || program.is_free === 1) return true
  if (program.price === null || program.price === undefined || program.price === '') return false
  const price = Number(program.price)
  return Number.isFinite(price) && price <= 0
}

export function getUpcomingWorkshops(programs: Course[], nowMs: number, limit?: number): Course[] {
  const workshops = programs.filter((program) => {
    if (!program.title || !isPublishedProgram(program)) return false
    if (sectionOfProgram(program) !== 'workshops') return false
    if (resolveCourseIsEnded(program, nowMs)) return false
    const schedule = resolveProgramSchedule(program, nowMs, { singleDay: true })
    return schedule.status === 'upcoming' || schedule.status === 'live'
  })
  const sorted = sortProgramsBySchedule(workshops, nowMs, 'upcoming', { singleDay: true })
  return typeof limit === 'number' ? sorted.slice(0, limit) : sorted
}

export function programDateTimeLabel(program: Course, lang: string, nowMs: number): string | null {
  const schedule = resolveProgramSchedule(program, nowMs, {
    singleDay: sectionOfProgram(program) === 'workshops',
  })
  const moment = programScheduleMoment(schedule)
  if (!moment) return null
  const date = formatProgramScheduleDate(moment.at, lang)
  return moment.showTime ? `${date} · ${formatProgramScheduleTime(moment.at, lang)}` : date
}

export function programPriceLabel(program: Course, t: TFunction, lang: string): string | null {
  if (isFreeProgram(program)) return t('home.pathFinder.meta.free')
  if (program.price === null || program.price === undefined || program.price === '') return null
  const price = Number(program.price)
  if (!Number.isFinite(price)) return String(program.price)
  const locale = intlLocaleFor(lang)
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: program.currency || 'EUR',
      maximumFractionDigits: Number.isInteger(price) ? 0 : 2,
    }).format(price)
  } catch {
    return `${price} ${program.currency || 'EUR'}`
  }
}

export function programDurationLabel(program: Course, t: TFunction): string | null {
  const hours = Number(program.training_hours || 0)
  if (Number.isFinite(hours) && hours > 0) return t('home.pathFinder.meta.hours', { hours })
  const duration = program.duration?.trim()
  if (duration && /[^\d\s.,-]/.test(duration)) return duration
  return null
}

type Props = {
  workshops: Course[]
  loading: boolean
  nowMs: number
}

export default function UpcomingWorkshopsSection({ workshops, loading, nowMs }: Props) {
  const { t } = useTranslation()
  const { lang, dir } = useLanguage()
  const upcoming = workshops.slice(0, 3)

  return (
    <section
      id="upcoming-workshops"
      dir={dir}
      className="relative overflow-hidden bg-white px-4 py-16 sm:px-6 lg:px-10 lg:py-20"
    >
      <div className="relative mx-auto max-w-[1540px]">
        <div className="mb-9 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="text-start">
            <span className="emc-eyebrow">{t('home.proposal.upcomingEyebrow')}</span>
            <h2 className="emc-title-arc mt-3 font-display text-2xl font-black tracking-tight text-deepBlue sm:text-3xl lg:text-4xl">
              {t('home.proposal.upcomingTitle')}
            </h2>
            <p className="mt-2 max-w-2xl text-sm font-semibold leading-7 text-ink-400">
              {t('home.proposal.upcomingSubtitle')}
            </p>
          </div>
          <Link to="/workshops" className="emc-cta-line shrink-0 text-sm">
            {t('home.proposal.viewAllWorkshops')}
            <ArrowLeftIcon size={15} />
          </Link>
        </div>

        {loading ? (
          <div className="grid gap-5 md:grid-cols-3" aria-busy="true">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="animate-pulse rounded-3xl border border-line bg-paper p-6">
                <div className="h-6 w-24 rounded-lg bg-brand-100" />
                <div className="mt-5 h-6 w-4/5 rounded bg-brand-100/80" />
                <div className="mt-3 h-4 w-3/5 rounded bg-brand-50" />
                <div className="mt-8 h-11 rounded-xl bg-brand-100" />
              </div>
            ))}
          </div>
        ) : upcoming.length > 0 ? (
          <motion.div
            variants={staggerContainer}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.15 }}
            className="grid gap-5 md:grid-cols-3"
          >
            {upcoming.map((workshop) => {
              const dateLabel = programDateTimeLabel(workshop, lang, nowMs)
              const priceLabel = programPriceLabel(workshop, t, lang)
              const durationLabel = programDurationLabel(workshop, t)
              const instructor = workshop.instructor?.name || workshop.instructor_name
              const title = resolveCourseTitle(workshop, lang).text || workshop.title
              const description = resolveCourseDescription(workshop, lang).text || null
              const isOnline = workshop.is_online === true || workshop.is_online === 1

              return (
                <motion.article
                  key={`${workshop.slug}-${workshop.id}`}
                  variants={staggerItem}
                  className="flex flex-col rounded-3xl border border-line bg-paper p-6 shadow-sm transition hover:-translate-y-1 hover:border-customBlue/30 hover:shadow-lg"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-customOrange/10 px-3 py-1 text-[11px] font-black text-customOrange">
                      <Ticket size={13} aria-hidden />
                      {t('home.card.workshopTier')}
                    </span>
                    {priceLabel && (
                      <span className="rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-black text-emerald-700">
                        {priceLabel}
                      </span>
                    )}
                  </div>

                  <h3 className="mt-4 font-display text-xl font-black leading-snug text-deepBlue">
                    {title}
                  </h3>
                  {description && (
                    <p className="mt-2 line-clamp-3 text-sm font-medium leading-7 text-ink-400">
                      {description}
                    </p>
                  )}
                  {instructor && (
                    <p className="mt-3 text-xs font-black text-customBlue">
                      {t('home.card.presentedBy', { name: instructor })}
                    </p>
                  )}

                  <dl className="mt-5 space-y-2.5 border-t border-line pt-4 text-xs font-bold text-ink-500">
                    {dateLabel && (
                      <div className="flex items-center gap-2">
                        <CalendarDays size={15} className="shrink-0 text-customBlue" aria-hidden />
                        <dt className="sr-only">{t('home.proposal.startDate')}</dt>
                        <dd>{dateLabel}</dd>
                      </div>
                    )}
                    {durationLabel && (
                      <div className="flex items-center gap-2">
                        <Clock size={15} className="shrink-0 text-customBlue" aria-hidden />
                        <dt className="sr-only">{t('courseDetailsPage.metrics.duration')}</dt>
                        <dd>{durationLabel}</dd>
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      {isOnline ? (
                        <Monitor size={15} className="shrink-0 text-customBlue" aria-hidden />
                      ) : (
                        <MapPin size={15} className="shrink-0 text-customBlue" aria-hidden />
                      )}
                      <dd>{isOnline ? t('home.card.online') : workshop.location || t('home.card.onsite')}</dd>
                    </div>
                  </dl>

                  <Link
                    to={programPublicPath(workshop)}
                    className="mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-customOrange px-5 py-3 text-sm font-black text-white transition hover:bg-ember"
                  >
                    {t('home.card.workshopCta')}
                    <ArrowLeftIcon size={15} />
                  </Link>
                </motion.article>
              )
            })}
          </motion.div>
        ) : (
          <div className="rounded-3xl border border-dashed border-line bg-paper px-6 py-12 text-center">
            <h3 className="font-display text-xl font-black text-deepBlue">
              {t('home.proposal.upcomingEmptyTitle')}
            </h3>
            <p className="mx-auto mt-2 max-w-xl text-sm font-semibold leading-7 text-ink-400">
              {t('home.proposal.upcomingEmptySubtitle')}
            </p>
            <Link to="/workshops" className="emc-cta-line mt-5 text-sm">
              {t('home.proposal.viewAllWorkshops')}
              <ArrowLeftIcon size={15} />
            </Link>
          </div>
        )}
      </div>
    </section>
  )
}
