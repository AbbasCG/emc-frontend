import { Link } from 'react-router'
import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { CalendarDays, Compass, MapPin, Monitor, Sparkles, Ticket } from 'lucide-react'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { useLanguage } from '@/i18n/useLanguage'
import type { Course } from '../../types'
import { programPublicPath } from '@/utils/programLinks'
import { resolveCourseDescription, resolveCourseTitle } from '@/utils/courseLocalization'
import {
  programDateTimeLabel,
  programDurationLabel,
  programPriceLabel,
} from '@/utils/homePrograms'

type Props = {
  workshop: Course | null
  freeWorkshop: Course | null
  loading: boolean
  nowMs: number
}

/**
 * Simplified proposal hero: one clear headline, the free-workshop action, the
 * Path Finder action, and the nearest upcoming workshop. Search, intent pills,
 * ecosystem links, statistics and the syllabus preview were intentionally
 * removed from this surface.
 */
export default function HomeCinematicHero({ workshop, freeWorkshop, loading, nowMs }: Props) {
  const { t } = useTranslation()
  const { lang, dir } = useLanguage()

  const dateLabel = workshop ? programDateTimeLabel(workshop, lang, nowMs) : null
  const priceLabel = workshop ? programPriceLabel(workshop, t, lang) : null
  const durationLabel = workshop ? programDurationLabel(workshop, t) : null
  const instructor = workshop?.instructor?.name || workshop?.instructor_name
  const title = workshop ? resolveCourseTitle(workshop, lang).text || workshop.title : null
  const description = workshop ? resolveCourseDescription(workshop, lang).text || null : null
  const isOnline = workshop?.is_online === true || workshop?.is_online === 1
  const freeWorkshopHref = freeWorkshop ? programPublicPath(freeWorkshop) : '/workshops'

  return (
    <section dir={dir} className="relative isolate overflow-hidden bg-deepBlue pt-[4.75rem] lg:pt-[5.25rem]">
      <div aria-hidden className="emc-tricolor-on-dark absolute inset-x-0 top-0 z-10" />
      <div aria-hidden className="pointer-events-none absolute right-[-10%] top-[-5%] h-[42rem] w-[42rem] rounded-full bg-customBlue/[0.18] blur-[120px]" />
      <div aria-hidden className="pointer-events-none absolute bottom-[-10%] left-[-5%] h-[32rem] w-[32rem] rounded-full bg-customOrange/[0.1] blur-[100px]" />

      <div className="relative mx-auto grid max-w-[1540px] items-center gap-10 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:px-10 lg:pb-20 lg:pt-16">
        <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="flex flex-col text-start">
          <span className="mb-6 inline-flex w-fit items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.08] px-5 py-2.5 text-xs font-black tracking-wide text-white/90 backdrop-blur-md">
            <span className="h-2 w-2 rounded-full bg-customOrange" aria-hidden />
            {t('home.hero.badge')}
          </span>

          <h1 className="font-display text-[2.4rem] font-black leading-[1.22] tracking-tight text-white [text-wrap:balance] sm:text-[3.1rem] lg:text-[3.5rem] xl:text-[3.85rem]">
            {t('home.learningHero.headlineLine1')}
            <br />
            <span className="bg-clip-text text-transparent" style={{ backgroundImage: 'linear-gradient(135deg, #FFB054 0%, #ED8B1C 50%, #FFA733 100%)' }}>
              {t('home.learningHero.headlineLine2')}
            </span>
          </h1>

          <p className="mt-5 max-w-xl text-base font-medium leading-relaxed text-white/80 sm:text-lg">
            {t('home.learningHero.subheadline')}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link to={freeWorkshopHref} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-customOrange px-6 py-3.5 text-sm font-black text-white shadow-lg shadow-customOrange/25 transition hover:bg-ember">
              <Ticket size={18} aria-hidden />
              {t('home.proposal.freeWorkshopCta')}
              <ArrowLeftIcon size={16} className={dir === 'ltr' ? 'rotate-180' : undefined} />
            </Link>
            <a href="#path-finder" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/[0.08] px-6 py-3.5 text-sm font-black text-white backdrop-blur-md transition hover:border-customOrange hover:bg-white/[0.14]">
              <Compass size={18} className="text-customOrange" aria-hidden />
              {t('home.proposal.pathFinderCta')}
            </a>
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.22, 0.61, 0.36, 1], delay: 0.12 }} className="relative mx-auto w-full max-w-xl">
          <div aria-hidden className="pointer-events-none absolute -left-14 -top-14 h-52 w-52 rounded-full bg-customOrange/15 blur-3xl" />
          <div aria-hidden className="pointer-events-none absolute -bottom-14 -right-14 h-52 w-52 rounded-full bg-customBlue/20 blur-3xl" />

          <div className="relative rounded-3xl border border-white/15 bg-white/[0.05] p-6 shadow-2xl backdrop-blur-xl sm:p-8">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-customOrange/35 bg-customOrange/15 px-3.5 py-1 text-[11px] font-black text-customOrange">
                <Sparkles size={13} aria-hidden />
                {t('home.proposal.nearestWorkshop')}
              </span>
              {priceLabel && <span className="rounded-full bg-emerald-400/15 px-3 py-1 text-[11px] font-black text-emerald-200">{priceLabel}</span>}
            </div>

            {loading ? (
              <div className="animate-pulse" aria-busy="true">
                <div className="h-4 w-32 rounded bg-white/15" />
                <div className="mt-4 h-8 w-4/5 rounded bg-white/20" />
                <div className="mt-3 h-4 w-3/5 rounded bg-white/10" />
                <div className="mt-8 h-12 rounded-xl bg-white/15" />
              </div>
            ) : workshop ? (
              <>
                {dateLabel && (
                  <p className="flex items-center gap-2 text-xs font-black text-sky-200">
                    <CalendarDays size={15} className="text-customOrange" aria-hidden />
                    {dateLabel}
                  </p>
                )}
                <h2 className="mt-3 font-display text-2xl font-black leading-snug text-white sm:text-3xl">{title}</h2>
                {description && <p className="mt-3 line-clamp-3 text-sm font-medium leading-7 text-white/70">{description}</p>}
                {instructor && <p className="mt-3 text-xs font-black text-customOrange">{t('home.card.presentedBy', { name: instructor })}</p>}

                <div className="mt-6 flex flex-wrap gap-2 text-xs font-bold text-white/80">
                  {durationLabel && <span className="rounded-lg bg-white/10 px-3 py-1.5">{durationLabel}</span>}
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5">
                    {isOnline ? <Monitor size={14} aria-hidden /> : <MapPin size={14} aria-hidden />}
                    {isOnline ? t('home.card.online') : workshop.location || t('home.card.onsite')}
                  </span>
                </div>

                <Link to={programPublicPath(workshop)} className="mt-7 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-customOrange px-6 py-3.5 text-sm font-black text-white transition hover:bg-ember">
                  {t('home.card.workshopCta')}
                  <ArrowLeftIcon size={16} className={dir === 'ltr' ? 'rotate-180' : undefined} />
                </Link>
              </>
            ) : (
              <>
                <h2 className="font-display text-2xl font-black leading-snug text-white">{t('home.proposal.noUpcomingWorkshopTitle')}</h2>
                <p className="mt-3 text-sm font-medium leading-7 text-white/70">{t('home.proposal.noUpcomingWorkshopSubtitle')}</p>
                <Link to="/workshops" className="mt-7 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-customOrange px-6 py-3.5 text-sm font-black text-white transition hover:bg-ember">
                  {t('home.proposal.viewAllWorkshops')}
                  <ArrowLeftIcon size={16} className={dir === 'ltr' ? 'rotate-180' : undefined} />
                </Link>
              </>
            )}
          </div>
        </motion.div>
      </div>

      <div aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-l from-transparent via-customBlue/30 to-transparent" />
    </section>
  )
}
