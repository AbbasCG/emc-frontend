
import { Link } from 'react-router'
import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { ArrowLeft } from 'lucide-react'
import SectionHeader from '@/components/sections/SectionHeader'
import { fadeUp, viewportOnce } from '@/utils/animations'

export default function TracksPageContinued() {
  const { t, i18n } = useTranslation()
  const isRTL = i18n.dir() === 'rtl'

  const stats = [
    { value: t('tracksPageContinued.stats.items.network.value'), label: t('tracksPageContinued.stats.items.network.label') },
    { value: t('tracksPageContinued.stats.items.platform.value'), label: t('tracksPageContinued.stats.items.platform.label') },
    { value: t('tracksPageContinued.stats.items.direction.value'), label: t('tracksPageContinued.stats.items.direction.label') },
  ]

  const journey = [
    { title: t('tracksPageContinued.journey.steps.choose.title'), body: t('tracksPageContinued.journey.steps.choose.body') },
    { title: t('tracksPageContinued.journey.steps.learn.title'), body: t('tracksPageContinued.journey.steps.learn.body') },
    { title: t('tracksPageContinued.journey.steps.programs.title'), body: t('tracksPageContinued.journey.steps.programs.body') },
  ]

  return (
    <>
      <section
        className="relative border-t border-deepBlue/[0.06] bg-gradient-to-b from-emcBg via-white to-white px-4 py-14 sm:px-6 lg:px-10 lg:py-16"
        dir={isRTL ? 'rtl' : 'ltr'}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-emc-radial opacity-[0.35] [mask-image:linear-gradient(180deg,rgba(0,0,0,1),transparent)]"
        />
        <div className="relative mx-auto max-w-[1540px]">
          <motion.div
            className="grid gap-6 rounded-[1.75rem] border border-deepBlue/[0.07] bg-white p-8 ring-1 ring-white sm:grid-cols-3 sm:p-10"
            variants={fadeUp}
            initial="hidden"
            whileInView="visible"
            viewport={viewportOnce}
          >
            {stats.map((s) => (
              <div key={s.label} className={isRTL ? 'text-right' : 'text-left'}>
                <p className="font-display text-3xl font-black text-customBlue sm:text-4xl">{s.value}</p>
                <p className="mt-2 text-sm font-semibold leading-7 text-deepBlue/72">{s.label}</p>
              </div>
            ))}
          </motion.div>
        </div>
      </section>

      <section
        className="bg-deepBlue/[0.02] px-4 pb-16 pt-4 sm:px-6 lg:px-10"
        dir={isRTL ? 'rtl' : 'ltr'}
      >
        <div className="mx-auto max-w-[1540px]">
          <SectionHeader
            align={isRTL ? 'right' : 'left'}
            eyebrow={t('tracksPageContinued.journey.eyebrow')}
            title={t('tracksPageContinued.journey.title')}
            description={t('tracksPageContinued.journey.description')}
          />
          <motion.ol
            className="mt-10 grid list-none gap-6 p-0 md:grid-cols-3"
            variants={fadeUp}
            initial="hidden"
            whileInView="visible"
            viewport={viewportOnce}
          >
            {journey.map((step, i) => (
              <li
                key={step.title}
                className={`relative rounded-3xl border border-deepBlue/[0.06] bg-white p-7 ring-1 ring-white ${isRTL ? 'text-right' : 'text-left'}`}
              >
                <span className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-accent-50 text-sm font-black text-customOrange ring-1 ring-customOrange/25">
                  {i + 1}
                </span>
                <h3 className="text-lg font-black text-deepBlue">{step.title}</h3>
                <p className="mt-2 text-sm font-medium leading-7 text-deepBlue/70">{step.body}</p>
              </li>
            ))}
          </motion.ol>
        </div>
      </section>

      <section className="px-4 pb-20 sm:px-6 lg:px-10">
        <motion.div
          className="relative mx-auto max-w-[1540px] overflow-hidden rounded-[1.85rem] border border-deepBlue/[0.08] bg-deepBlue px-6 py-12 text-white ring-1 ring-white/10 sm:p-14"
          variants={fadeUp}
          initial="hidden"
          whileInView="visible"
          viewport={viewportOnce}
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_90%_0%,rgba(0,119,182,0.22),transparent_55%),radial-gradient(ellipse_60%_50%_at_10%_100%,rgba(242,140,0,0.14),transparent_50%)]"
          />
          <div className={`relative flex flex-col items-stretch gap-10 lg:items-center lg:justify-between ${isRTL ? 'text-right lg:flex-row-reverse' : 'text-left lg:flex-row'}`}>
            <div className="max-w-xl">
              <span className="emc-eyebrow mb-3 border-white/25 bg-white/10 text-amber">
                {t('tracksPageContinued.cta.eyebrow')}
              </span>
              <h2 className="mt-3 font-display text-2xl font-black tracking-tight sm:text-4xl">
                {t('tracksPageContinued.cta.title')}
              </h2>
              <p className="mt-4 text-base font-semibold leading-8 text-white/78">
                {t('tracksPageContinued.cta.description')}
              </p>
            </div>
            <div className={`flex flex-col gap-3 sm:flex-row ${isRTL ? 'sm:flex-row-reverse' : ''}`}>
              <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.99 }}>
                <Link
                  to="/courses"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-8 py-3.5 text-sm font-black text-deepBlue transition hover:bg-emcBg"
                >
                  {t('tracksPageContinued.cta.courses')}
                  <ArrowLeft size={18} aria-hidden className={isRTL ? '' : 'rotate-180'} />
                </Link>
              </motion.div>
              <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.99 }}>
                <Link
                  to="/partnerships"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/25 bg-white/[0.06] px-7 py-3.5 text-sm font-black text-white backdrop-blur-sm transition hover:bg-white/10"
                >
                  {t('tracksPageContinued.cta.partnerships')}
                  <ArrowLeft size={18} aria-hidden className={isRTL ? '' : 'rotate-180'} />
                </Link>
              </motion.div>
            </div>
          </div>
        </motion.div>
      </section>
    </>
  )
}
