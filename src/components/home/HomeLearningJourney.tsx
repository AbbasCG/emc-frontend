
import { motion } from 'framer-motion'
import { Award } from 'lucide-react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'

// Design Language 2.0 — the learning journey.
const stations = [
  { key: 'workshop', to: '/workshops', final: false },
  { key: 'course', to: '/courses', final: false },
  { key: 'path', to: '/learning-paths', final: false },
  { key: 'certificate', to: '/learning-paths', final: true },
] as const

function StationMarker({ final }: { final: boolean }) {
  if (final) {
    return (
      <span className="relative z-10 flex h-10 w-10 items-center justify-center rounded-full bg-amber text-deepBlue transition-transform duration-300 group-hover:scale-110">
        <Award size={18} aria-hidden />
      </span>
    )
  }

  return (
    <span className="relative z-10 flex h-10 w-10 items-center justify-center">
      <span className="block h-3 w-3 rounded-full bg-sky ring-4 ring-white transition-transform duration-300 group-hover:scale-125" />
    </span>
  )
}

export default function HomeLearningJourney() {
  const { t, i18n } = useTranslation()
  const isArabic = i18n.language.startsWith('ar')

  return (
    <section
      dir={isArabic ? 'rtl' : 'ltr'}
      className="relative overflow-hidden bg-white px-4 py-20 sm:px-6 lg:px-10 lg:py-24"
    >
      <div className="relative mx-auto max-w-[1540px]">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.55, ease: [0.22, 0.61, 0.36, 1] }}
          className={isArabic ? 'text-right' : 'text-left'}
        >
          <span className="emc-eyebrow">
            {t('homeLearningJourney.eyebrow')}
          </span>

          <h2 className="emc-title-arc mt-4 font-display text-3xl font-black leading-tight tracking-tight text-deepBlue sm:text-4xl">
            {t('homeLearningJourney.title')}
          </h2>

          <p className="mt-4 max-w-xl text-base font-semibold leading-8 text-foreground/60">
            {t('homeLearningJourney.description')}
          </p>
        </motion.div>

        {/* Desktop rail */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.55, delay: 0.1, ease: [0.22, 0.61, 0.36, 1] }}
          className="relative mt-14 hidden lg:block"
        >
          <div aria-hidden className="emc-hairline absolute inset-x-0 top-5" />

          <div className="relative grid grid-cols-4 gap-6">
            {stations.map((station) => (
              <Link
                key={station.key}
                to={station.to}
                className="group flex flex-col items-center text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue focus-visible:ring-offset-2"
              >
                <StationMarker final={station.final} />

                <span className="mt-4 font-display text-xl font-black text-deepBlue transition group-hover:text-customBlue">
                  {t(`homeLearningJourney.stations.${station.key}.title`)}
                </span>

                <span className="mt-1.5 text-xs font-semibold leading-6 text-ink-400">
                  {t(`homeLearningJourney.stations.${station.key}.description`)}
                </span>
              </Link>
            ))}
          </div>
        </motion.div>

        {/* Mobile rail */}
        <div className="relative mt-10 lg:hidden">
          <div aria-hidden className="absolute inset-y-2 start-5 w-px bg-line" />

          <ul className="space-y-7">
            {stations.map((station, i) => (
              <motion.li
                key={station.key}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.45, delay: i * 0.06, ease: [0.22, 0.61, 0.36, 1] }}
              >
                <Link
                  to={station.to}
                  className="group relative flex items-center gap-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue"
                >
                  <StationMarker final={station.final} />

                  <span className="min-w-0">
                    <span className="block font-display text-lg font-black text-deepBlue transition group-hover:text-customBlue">
                      {t(`homeLearningJourney.stations.${station.key}.title`)}
                    </span>

                    <span className="mt-0.5 block text-xs font-semibold leading-6 text-ink-400">
                      {t(`homeLearningJourney.stations.${station.key}.description`)}
                    </span>
                  </span>
                </Link>
              </motion.li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
