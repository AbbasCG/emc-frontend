import { Link } from 'react-router'
import { motion } from 'framer-motion'
import { Award, BadgeCheck, CalendarDays, Clock, FolderKanban, Wallet } from 'lucide-react'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useLanguage } from '@/i18n/useLanguage'
import type { LearningPath } from '@/api/learningPathsApi'
import type { Course } from '../../types'
import { PROFESSIONAL_TRACKS } from '@/data/officialTracks'
import { resolveCourseIsEnded } from '@/utils/courseEnded'
import { learningPathPublicPath } from '@/utils/programLinks'
import { learningPathEffectivePrice } from '@/utils/learningPathPrice'
import { resolveProgramSchedule } from '@/utils/programSchedule'
import { programDateTimeLabel } from '@/utils/homePrograms'
import { intlLocaleFor } from '@/utils/courseLocalization'

type TrackCard = {
  id: string
  title: string
  description: string | null
  href: string
  startingPrice: string | null
  priceLabel: string
  duration: string | null
  capstone: string | null
  certificate: string | null
  nextCohort: string | null
}

function formatMoney(value: number, lang: string): string {
  const locale = intlLocaleFor(lang)
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
  }).format(value)
}

function apiDuration(path: LearningPath, t: TFunction): string | null {
  if (path.duration == null || String(path.duration).trim() === '') return null
  const value = Number(path.duration)
  if (!Number.isFinite(value) || value <= 0) return String(path.duration).trim()
  const unit = String(path.duration_unit || 'weeks').toLowerCase()
  const unitKey =
    unit === 'months' || unit === 'month'
      ? 'home.proposal.durationUnits.months'
      : unit === 'days' || unit === 'day'
        ? 'home.proposal.durationUnits.days'
        : 'home.proposal.durationUnits.weeks'
  return t('home.proposal.durationValue', { count: value, unit: t(unitKey) })
}

function apiCapstone(path: LearningPath): string | null {
  const outcome = (path.learning_outcomes || []).find((item) =>
    /مشروع|project|eindproject|capstone/i.test(item),
  )
  return outcome?.trim() || null
}

function apiTrackCard(path: LearningPath, t: TFunction, lang: string, nowMs: number): TrackCard {
  const schedule = resolveProgramSchedule(path, nowMs)
  const price = learningPathEffectivePrice(path)
  return {
    id: `api-${path.id}`,
    title: path.title,
    description: path.short_description || path.full_description || null,
    href: learningPathPublicPath(path),
    startingPrice: price == null ? null : price <= 0 ? t('home.pathFinder.meta.free') : formatMoney(price, lang),
    priceLabel: t('home.proposal.startingPrice'),
    duration: apiDuration(path, t),
    capstone: apiCapstone(path),
    certificate: path.certificate_name?.trim() || null,
    nextCohort:
      schedule.status === 'upcoming' || schedule.status === 'live'
        ? programDateTimeLabel(path as unknown as Course, lang, nowMs)
        : null,
  }
}

function officialTrackCard(
  track: (typeof PROFESSIONAL_TRACKS)[number],
  t: TFunction,
  lang: string,
): TrackCard {
  return {
    id: `official-${track.id}`,
    title: t(
      `home.tracksSection.catalog.professional.${track.id}.title`,
      lang === 'ar' ? track.title : track.titleEn || track.title,
    ),
    description: t(`home.tracksSection.catalog.professional.${track.id}.focus`, track.focus),
    href: track.landingSlug ? `/tracks/${track.landingSlug}` : '/learning-paths',
    startingPrice: track.price == null ? null : formatMoney(track.price, lang),
    priceLabel: t('registerPage.priceLabel'),
    duration: t(`home.tracksSection.catalog.professional.${track.id}.duration`, track.duration),
    capstone: null,
    certificate: track.certificate || null,
    nextCohort: null,
  }
}

type Props = {
  learningPaths: LearningPath[]
  loading: boolean
  nowMs: number
}

export default function HomeLearningTracks({ learningPaths, loading, nowMs }: Props) {
  const { t } = useTranslation()
  const { lang, dir } = useLanguage()

  const apiTracks = learningPaths
    .filter((path) => path.title && path.status === 'published' && !resolveCourseIsEnded(path, nowMs))
    .sort((a, b) => {
      if (a.is_featured !== b.is_featured) return a.is_featured ? -1 : 1
      const aSchedule = resolveProgramSchedule(a, nowMs)
      const bSchedule = resolveProgramSchedule(b, nowMs)
      const aRank = aSchedule.status === 'live' ? 0 : aSchedule.status === 'upcoming' ? 1 : 2
      const bRank = bSchedule.status === 'live' ? 0 : bSchedule.status === 'upcoming' ? 1 : 2
      if (aRank !== bRank) return aRank - bRank
      return (aSchedule.startsAt ?? Number.POSITIVE_INFINITY) - (bSchedule.startsAt ?? Number.POSITIVE_INFINITY)
    })
    .slice(0, 3)
    .map((path) => apiTrackCard(path, t, lang, nowMs))

  // The approved official catalogue only fills the three-card surface when the
  // API has fewer than three publishable paths. Fields it does not carry
  // (capstone / next cohort) remain hidden rather than invented.
  const officialFill = PROFESSIONAL_TRACKS.filter(
    (track) => !apiTracks.some((card) => card.title === track.title || card.title === track.titleEn),
  )
    .slice(0, Math.max(0, 3 - apiTracks.length))
    .map((track) => officialTrackCard(track, t, lang))

  const tracks = [...apiTracks, ...officialFill].slice(0, 3)

  return (
    <section
      id="learning-tracks"
      dir={dir}
      className="relative scroll-mt-24 overflow-hidden bg-brand-50/40 px-4 py-20 sm:px-6 lg:px-10 lg:py-24"
    >
      <div aria-hidden className="emc-pages-light pointer-events-none absolute inset-0 opacity-[0.05]" />
      <span aria-hidden className="emc-ghost-num absolute -top-5 left-4 text-[7rem] sm:text-[10rem]">
        02
      </span>

      <div className="relative mx-auto max-w-[1540px]">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.5, ease: [0.22, 0.61, 0.36, 1] }}
          className="mb-10 text-center"
        >
          <span className="emc-eyebrow">
            <BadgeCheck className="h-3.5 w-3.5" aria-hidden />
            {t('home.tracksSection.eyebrow')}
          </span>
          <h2 className="emc-title-arc is-center mt-4 font-display text-3xl font-black tracking-tight text-deepBlue [text-wrap:balance] sm:text-4xl lg:text-[2.75rem]">
            {t('home.tracksSection.titleBefore')}
            <span className="text-customBlue">{t('home.tracksSection.titleHighlight')}</span>
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-base font-semibold leading-relaxed text-ink-400">
            {t('home.proposal.tracksSubtitle')}
          </p>
        </motion.div>

        {loading ? (
          <div className="grid gap-5 lg:grid-cols-3" aria-busy="true">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="animate-pulse rounded-3xl border border-line bg-white p-7">
                <div className="h-7 w-3/4 rounded bg-brand-100" />
                <div className="mt-4 h-4 w-full rounded bg-brand-50" />
                <div className="mt-2 h-4 w-2/3 rounded bg-brand-50" />
                <div className="mt-8 h-11 rounded-xl bg-brand-100" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-3">
            {tracks.map((track, index) => {
              const facts = [
                track.startingPrice
                  ? { icon: Wallet, label: track.priceLabel, value: track.startingPrice }
                  : null,
                track.duration
                  ? { icon: Clock, label: t('courseDetailsPage.metrics.duration'), value: track.duration }
                  : null,
                track.capstone
                  ? { icon: FolderKanban, label: t('home.proposal.capstoneProject'), value: track.capstone }
                  : null,
                track.certificate
                  ? { icon: Award, label: t('courseDetailsPage.metrics.certificate'), value: track.certificate }
                  : null,
                track.nextCohort
                  ? { icon: CalendarDays, label: t('home.proposal.nextCohort'), value: track.nextCohort }
                  : null,
              ].filter((fact): fact is NonNullable<typeof fact> => Boolean(fact))

              return (
                <motion.article
                  key={track.id}
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.45, delay: index * 0.06, ease: [0.22, 0.61, 0.36, 1] }}
                  className="flex flex-col rounded-3xl border border-line bg-white p-7 shadow-sm transition hover:-translate-y-1 hover:border-customBlue/30 hover:shadow-lg"
                >
                  <h3 className="font-display text-2xl font-black leading-snug text-deepBlue">{track.title}</h3>
                  {track.description && (
                    <p className="mt-3 line-clamp-3 text-sm font-medium leading-7 text-ink-400">
                      {track.description}
                    </p>
                  )}

                  {facts.length > 0 && (
                    <dl className="mt-6 space-y-3 border-t border-line pt-5">
                      {facts.map((fact) => {
                        const Icon = fact.icon
                        return (
                          <div key={fact.label} className="flex items-start gap-3 text-sm">
                            <Icon size={17} className="mt-0.5 shrink-0 text-customBlue" aria-hidden />
                            <dt className="shrink-0 font-black text-ink-400">{fact.label}</dt>
                            <dd className="font-bold leading-6 text-deepBlue">{fact.value}</dd>
                          </div>
                        )
                      })}
                    </dl>
                  )}

                  <Link
                    to={track.href}
                    className="mt-7 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-deepBlue px-5 py-3 text-sm font-black text-white transition hover:bg-customBlue"
                  >
                    {t('home.tracksSection.explore')}
                    <ArrowLeftIcon size={15} className={dir === 'ltr' ? 'rotate-180' : undefined} />
                  </Link>
                </motion.article>
              )
            })}
          </div>
        )}

        <div className="mt-10 text-center">
          <Link
            to="/learning-paths"
            className="inline-flex min-h-12 items-center gap-2.5 rounded-2xl border border-deepBlue/20 bg-white px-8 py-4 text-sm font-black text-deepBlue shadow-sm transition hover:border-customOrange hover:text-customOrange hover:shadow-md"
          >
            <span>{t('home.proposal.viewAllTracks')}</span>
            <ArrowLeftIcon size={16} className={dir === 'ltr' ? 'rotate-180' : undefined} />
          </Link>
        </div>
      </div>
    </section>
  )
}
