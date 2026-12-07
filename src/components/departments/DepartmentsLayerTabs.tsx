
import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Compass, Gauge, Network } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import SectionHeader from '@/components/sections/SectionHeader'

const tabs = [
  {
    id: 'strategy',
    icon: Compass,
    translationKey: 'strategy',
  },
  {
    id: 'ops',
    icon: Gauge,
    translationKey: 'ops',
  },
  {
    id: 'mesh',
    icon: Network,
    translationKey: 'mesh',
  },
] as const

export default function DepartmentsLayerTabs() {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage || i18n.language
  const isRTL = language.startsWith('ar')

  const [active, setActive] = useState<(typeof tabs)[number]['id']>('strategy')

  const current = tabs.find((tab) => tab.id === active)!

  return (
    <section
      dir={isRTL ? 'rtl' : 'ltr'}
      className="bg-gradient-to-b from-emcBg to-white px-4 py-16 sm:px-6 lg:px-8 lg:py-20"
    >
      <div className="mx-auto max-w-7xl">
        <SectionHeader
          align="right"
          className={`!mr-0 !max-w-3xl ${isRTL ? '!text-right' : '!text-left'}`}
          eyebrow={t('departmentsLayerTabs.header.eyebrow')}
          title={t('departmentsLayerTabs.header.title')}
          description={t('departmentsLayerTabs.header.description')}
        />

        <div className="mt-10 flex flex-wrap gap-2 border-b border-deepBlue/[0.08] pb-4">
          {tabs.map((tab) => {
            const Icon = tab.icon
            const on = active === tab.id

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActive(tab.id)}
                className={[
                  'inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-black transition-all duration-200',
                  on
                    ? 'bg-deepBlue text-white shadow-[0_12px_28px_-12px_rgba(15,42,67,0.45)] ring-2 ring-customBlue/40'
                    : 'bg-white text-deepBlue ring-1 ring-deepBlue/10 hover:ring-customBlue/30',
                ].join(' ')}
              >
                <Icon size={17} strokeWidth={2.25} />
                {t(`departmentsLayerTabs.tabs.${tab.translationKey}.label`)}
              </button>
            )
          })}
        </div>

        <div
          className={`relative mt-8 min-h-[200px] overflow-hidden rounded-3xl border border-deepBlue/10 bg-white/90 p-8 shadow-emc-lg backdrop-blur-md sm:p-10 ${isRTL ? 'text-right' : 'text-left'}`}
        >
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-customBlue/[0.04] via-transparent to-transparent" />

          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.28 }}
              className="relative"
            >
              <p className="text-lg font-bold leading-9 text-deepBlue/85">
                {t(`departmentsLayerTabs.tabs.${current.translationKey}.body`)}
              </p>

              <ul className={`mt-6 flex flex-wrap gap-2 ${isRTL ? 'justify-start' : 'justify-end'}`}>
                {(
                  t(`departmentsLayerTabs.tabs.${current.translationKey}.bullets`, {
                    returnObjects: true,
                  }) as string[]
                ).map((bullet) => (
                  <li
                    key={bullet}
                    className="rounded-full border border-customBlue/20 bg-customBlue/[0.07] px-4 py-2 text-xs font-black text-customBlue"
                  >
                    {bullet}
                  </li>
                ))}
              </ul>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  )
}
