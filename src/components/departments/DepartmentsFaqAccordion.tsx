
import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import SectionHeader from '@/components/sections/SectionHeader'

const faqs = [
  { id: 'structure' },
  { id: 'collaboration' },
  { id: 'contact' },
  { id: 'quality' },
] as const

export default function DepartmentsFaqAccordion() {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage || i18n.language
  const isRTL = language.startsWith('ar')

  const [open, setOpen] = useState<number | null>(0)

  return (
    <section
      dir={isRTL ? 'rtl' : 'ltr'}
      className="bg-emcBg px-4 py-16 sm:px-6 lg:px-8 lg:py-20"
    >
      <div className="mx-auto max-w-3xl">
        <SectionHeader
          align="right"
          className={`!mr-0 ${isRTL ? '!text-right' : '!text-left'}`}
          eyebrow={t('departmentsFaqAccordion.header.eyebrow')}
          title={t('departmentsFaqAccordion.header.title')}
          description={t('departmentsFaqAccordion.header.description')}
        />

        <div className="mt-10 space-y-3">
          {faqs.map((item, i) => {
            const isOpen = open === i

            return (
              <div
                key={item.id}
                className={[
                  'overflow-hidden rounded-2xl border bg-white/90 backdrop-blur-sm transition-shadow',
                  isOpen
                    ? 'border-customBlue/20 shadow-emc'
                    : 'border-deepBlue/10 shadow-emc-sm',
                ].join(' ')}
              >
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : i)}
                  className={`flex w-full items-center justify-between gap-4 p-5 ${isRTL ? 'text-right' : 'text-left'}`}
                >
                  <span className="text-sm font-black leading-relaxed text-deepBlue">
                    {t(`departmentsFaqAccordion.questions.${item.id}.question`)}
                  </span>

                  <ChevronDown
                    size={20}
                    className={[
                      'shrink-0 text-customBlue transition-transform',
                      isOpen ? '-rotate-180' : '',
                    ].join(' ')}
                  />
                </button>

                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.25 }}
                      className="border-t border-deepBlue/[0.06]"
                    >
                      <p
                        className={`px-5 pb-5 pt-3 text-sm leading-8 text-deepBlue/75 ${isRTL ? 'text-right' : 'text-left'}`}
                      >
                        {t(`departmentsFaqAccordion.questions.${item.id}.answer`)}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
