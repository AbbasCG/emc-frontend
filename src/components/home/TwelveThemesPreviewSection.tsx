import { Link } from 'react-router'
import { motion } from 'framer-motion'

import {
  Baby,
  Brain,
  Briefcase,
  Globe2,
  GraduationCap,
  Handshake,
  HeartPulse,
  Languages,
  Lightbulb,
  Map,
  Rocket,
  Wallet,
} from 'lucide-react'
import SectionHeader from '@/components/sections/SectionHeader'
import { useTranslation } from 'react-i18next'
import { themes12, t as contentT, type Locale } from '@/data/publicPages'
import { fadeUp, staggerContainer, staggerItem } from '@/utils/motion'

const iconMap = {
  GraduationCap,
  Globe2,
  Languages,
  Brain,
  Briefcase,
  Rocket,
  Lightbulb,
  HeartPulse,
  Wallet,
  Map,
  Baby,
  Handshake,
} as const

export default function TwelveThemesPreviewSection() {
  const { t, i18n } = useTranslation()
const currentLanguage = i18n.language
const resolvedLanguage = i18n.resolvedLanguage

const locale = (resolvedLanguage ?? currentLanguage ?? 'ar')
  .split('-')[0] as Locale

console.log('Current language:', currentLanguage)
console.log('Resolved language:', resolvedLanguage)
console.log('Content locale:', locale)  
const isRTL = locale === 'ar'
  const preview = themes12.slice(0, 12)

  return (
<section
  dir={isRTL ? 'rtl' : 'ltr'}
  className="bg-[#f4f7fb] px-4 py-20 sm:px-6 lg:px-8"
>      <div className="mx-auto max-w-7xl">
        <SectionHeader
  eyebrow={t('tracksPreview.eyebrow')}
  title={t('tracksPreview.title')}
  description={t('tracksPreview.description')}
/>

        <motion.div
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          variants={staggerContainer}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.12 }}
        >
          {preview.map((theme) => {
            const Icon = iconMap[theme.icon as keyof typeof iconMap] ?? GraduationCap
            return (
              <motion.div key={theme.id} variants={staggerItem}>
                <Link
                  to="/tracks"
className={`group flex h-full flex-col rounded-3xl bg-white p-6 ${isRTL ? 'text-right' : 'text-left'} ring-1 ring-line transition hover:-translate-y-1 hover:ring-customBlue/25`}                >
                  <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-50 text-customBlue transition group-hover:bg-customBlue group-hover:text-white">
                    <Icon size={22} />
                  </div>
                  <h3 className="text-base font-black leading-7 text-deepBlue">
  {contentT(theme.title, locale)}
</h3>
<p className="mt-2 flex-1 text-sm leading-7 text-slate-600">
  {contentT(theme.shortDescription, locale)}
</p>
<span className={`mt-4 text-xs font-bold text-customOrange ${isRTL ? 'text-right' : 'text-left'}`}>  {t('tracksPreview.exploreField')}
</span>
                </Link>
              </motion.div>
            )
          })}
        </motion.div>

        <motion.div
          className="mt-12 flex justify-center"
          variants={fadeUp}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true }}
          transition={{ duration: 0.45 }}
        >
          <Link
            to="/tracks"
            className="inline-flex items-center gap-2 rounded-xl bg-deepBlue px-8 py-4 text-sm font-black text-white transition hover:bg-deepBlue/90"
          >
{t('tracksPreview.exploreAll')}          </Link>
        </motion.div>
      </div>
    </section>
  )
}
