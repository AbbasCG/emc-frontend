import { Link } from 'react-router'
import { motion } from 'framer-motion'
import { CalendarDays, Clock, MapPin, Monitor, Ticket } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { useLanguage } from '@/i18n/useLanguage'
import type { Course } from '../../types'
import { programPublicPath } from '@/utils/programLinks'
import { staggerContainer, staggerItem } from '@/utils/animations'
import { resolveCourseDescription, resolveCourseTitle } from '@/utils/courseLocalization'
import { programDateTimeLabel, programDurationLabel, programPriceLabel } from '@/utils/homePrograms'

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
            <ArrowLeftIcon size={15} className={dir === 'ltr' ? 'rotate-180' : undefined} />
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
                    <ArrowLeftIcon size={15} className={dir === 'ltr' ? 'rotate-180' : undefined} />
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
              <ArrowLeftIcon size={15} className={dir === 'ltr' ? 'rotate-180' : undefined} />
            </Link>
          </div>
        )}
      </div>
    </section>
  )
}
