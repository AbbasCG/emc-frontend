import { Link } from 'react-router'
import { motion } from 'framer-motion'
import { CalendarDays, Ticket } from 'lucide-react'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import type { Course } from '../../types'
import { programPublicPath } from '@/utils/programLinks'
import { programDateTimeLabel, programPriceLabel } from '@/utils/homePrograms'
import { resolveCourseTitle } from '@/utils/courseLocalization'

type Props = {
  /** One specific upcoming workshop (free when available), never a generic date. */
  workshop: Course | null
  loading: boolean
  nowMs: number
}

export default function HomeGrandCTA({ workshop, loading, nowMs }: Props) {
  const { t } = useTranslation()
  const { lang, dir } = useLanguage()
  const dateLabel = workshop ? programDateTimeLabel(workshop, lang, nowMs) : null
  const priceLabel = workshop ? programPriceLabel(workshop, t, lang) : null
  const workshopTitle = workshop ? resolveCourseTitle(workshop, lang).text || workshop.title : null

  return (
    <section dir={dir} className="relative isolate overflow-hidden px-4 py-10 sm:px-6 lg:px-10 lg:py-16">
      <div
        className="relative mx-auto max-w-[1540px] overflow-hidden rounded-[2rem] px-8 py-16 text-white sm:px-14 sm:py-20 lg:px-20 lg:py-24"
        style={{ background: 'linear-gradient(135deg, #0C2A4B 0%, #1a4f78 40%, #0077B6 75%, #1e6a9a 100%)' }}
      >
        <div aria-hidden className="emc-pages-gold pointer-events-none absolute inset-0 opacity-[0.05]" />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)',
            backgroundSize: '36px 36px',
            maskImage: 'radial-gradient(ellipse at center, white 40%, transparent 75%)',
          }}
        />
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-customOrange/25 blur-[80px]" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-customBlue/35 blur-[80px]" />

        <div className="relative grid gap-12 lg:grid-cols-[1.3fr_0.7fr] lg:items-center">
          <div className="text-start">
            <motion.p initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.4 }}>
              <span className="emc-eyebrow border-white/15 bg-white/10 text-ice">
                {workshop ? t('home.proposal.grandCtaWorkshopEyebrow') : t('home.grandCta.eyebrow')}
              </span>
            </motion.p>

            {loading ? (
              <div className="mt-6 animate-pulse" aria-busy="true">
                <div className="h-10 w-4/5 rounded bg-white/15" />
                <div className="mt-4 h-5 w-3/5 rounded bg-white/10" />
              </div>
            ) : workshop ? (
              <>
                <motion.h2
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.55, delay: 0.05, ease: [0.22, 0.61, 0.36, 1] }}
                  className="mt-5 font-display text-[2.2rem] font-black leading-tight tracking-tight sm:text-5xl"
                >
                  {t('home.proposal.grandCtaWorkshopTitle', { title: workshopTitle })}
                </motion.h2>
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.5, delay: 0.1 }}
                  className="mt-6 flex flex-wrap items-center gap-3 text-sm font-black text-white/75"
                >
                  {dateLabel && (
                    <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2">
                      <CalendarDays size={16} className="text-customOrange" aria-hidden />
                      {dateLabel}
                    </span>
                  )}
                  {priceLabel && (
                    <span className="inline-flex items-center gap-2 rounded-full bg-emerald-400/15 px-4 py-2 text-emerald-100">
                      <Ticket size={16} aria-hidden />
                      {priceLabel}
                    </span>
                  )}
                </motion.div>
                <p className="mt-5 max-w-xl text-base font-medium leading-8 text-white/65">
                  {t('home.proposal.grandCtaWorkshopDescription')}
                </p>
              </>
            ) : (
              <>
                <motion.h2
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.55, delay: 0.05, ease: [0.22, 0.61, 0.36, 1] }}
                  className="mt-5 font-display text-[2.4rem] font-black leading-tight tracking-tight sm:text-5xl lg:text-[3.2rem]"
                >
                  {t('home.grandCta.titlePrefix')}{' '}
                  <span className="text-customOrange">{t('home.grandCta.titleHighlight')}</span>
                  <br />
                  {t('home.grandCta.titleSuffix')}
                </motion.h2>
                <p className="mt-6 max-w-lg text-lg font-medium leading-9 text-white/60">
                  {t('home.proposal.grandCtaFallbackDescription')}
                </p>
              </>
            )}
          </div>

          <motion.div
            initial={{ opacity: 0, x: -20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.55, delay: 0.15 }}
            className="flex flex-col gap-4"
          >
            <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
              <Link
                to={workshop ? programPublicPath(workshop) : '/workshops'}
                className="group relative flex min-h-12 w-full items-center justify-center gap-3 overflow-hidden rounded-2xl bg-customOrange px-8 py-[18px] text-center text-base font-extrabold text-white transition-all hover:brightness-105"
              >
                {workshop ? t('home.proposal.grandCtaWorkshopPrimary') : t('home.proposal.freeWorkshopCta')}
                <ArrowLeftIcon size={19} className={`transition-transform ${dir === 'ltr' ? 'rotate-180 group-hover:translate-x-1' : 'group-hover:-translate-x-1'}`} />
              </Link>
            </motion.div>
            <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
              <Link
                to="/contact"
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-8 py-4 text-base font-extrabold text-white backdrop-blur-md transition hover:border-white/35 hover:bg-white/20"
              >
                {t('learningPathsPage.advisorCta')}
              </Link>
            </motion.div>
            <p className="text-center text-xs font-semibold text-white/45">
              {t('home.proposal.grandCtaFootnote')}
            </p>
          </motion.div>
        </div>
      </div>
    </section>
  )
}
