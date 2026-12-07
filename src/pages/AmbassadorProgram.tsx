
import { Link } from 'react-router'
import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Check,
  Globe,
  Lightbulb,
  Megaphone,
  Rocket,
  Star,
  Users,
} from 'lucide-react'
import { PublicPageHero } from '@/components/public'
import PublicSeo from '@/components/public/PublicSeo'
import { fadeUp, staggerContainer, staggerItem } from '@/utils/motion'

const benefits = [
  {
    icon: Award,
    accentBg: 'bg-customBlue/[0.08]',
    accentBorder: 'border-customBlue/20',
    accentIcon: 'text-customBlue',
    accentBar: 'bg-customBlue',
    key: 'certificate',
  },
  {
    icon: Megaphone,
    accentBg: 'bg-customOrange/10',
    accentBorder: 'border-customOrange/20',
    accentIcon: 'text-customOrange',
    accentBar: 'bg-customOrange',
    key: 'leadership',
  },
  {
    icon: BookOpen,
    accentBg: 'bg-emerald-50',
    accentBorder: 'border-emerald-100',
    accentIcon: 'text-emerald-600',
    accentBar: 'bg-emerald-500',
    key: 'training',
  },
]

const journey = [
  { step: '01', key: 'application' },
  { step: '02', key: 'review' },
  { step: '03', key: 'interview' },
  { step: '04', key: 'training' },
  { step: '05', key: 'launch' },
]

const skills = [
  'activeStudent',
  'technologyPassion',
  'communicationLeadership',
  'languageSkills',
  'monthlyAvailability',
  'initiative',
]

const roles = [
  { icon: Globe, key: 'awareness' },
  { icon: Users, key: 'community' },
  { icon: Lightbulb, key: 'events' },
  { icon: Rocket, key: 'marketing' },
  { icon: Star, key: 'guidance' },
]

export default function AmbassadorProgram() {
  const { t, i18n } = useTranslation()

  const language = (
    ['ar', 'en', 'nl'].includes(
      i18n.resolvedLanguage?.split('-')[0] ?? '',
    )
      ? i18n.resolvedLanguage?.split('-')[0]
      : 'ar'
  ) as 'ar' | 'en' | 'nl'

  const isRTL = language === 'ar'
  const textAlign = isRTL ? 'text-right' : 'text-left'
  const ArrowIcon = isRTL ? ArrowLeft : ArrowRight

  return (
    <main
      dir={isRTL ? 'rtl' : 'ltr'}
      className="bg-[#f4f7fb] pt-20"
    >
      <PublicSeo
        title={t('ambassadorProgram.seo.title')}
        description={t('ambassadorProgram.seo.description')}
        path="/ambassador"
      />

      <PublicPageHero
        eyebrow={t('ambassadorProgram.hero.eyebrow')}
        title={t('ambassadorProgram.hero.title')}
        subtitle={t('ambassadorProgram.hero.subtitle')}
        breadcrumbs={[
          { label: t('ambassadorProgram.breadcrumbs.home'), href: '/' },
          { label: t('ambassadorProgram.breadcrumbs.join'), href: '/volunteer' },
          { label: t('ambassadorProgram.breadcrumbs.ambassador') },
        ]}
        primaryAction={{
          label: t('ambassadorProgram.hero.primaryAction'),
          href: '/ambassador/apply',
        }}
        secondaryAction={{
          label: t('ambassadorProgram.hero.secondaryAction'),
          href: '/team',
        }}
      />

      {/* ── Benefits ── */}
      <section className="px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-customBlue/[0.08] px-4 py-1.5 text-xs font-black text-customBlue">
            <span className="h-1.5 w-1.5 rounded-full bg-customBlue" />
            {t('ambassadorProgram.benefits.eyebrow')}
          </div>

          <h2 className={`mb-2 mt-4 text-2xl font-black text-deepBlue sm:text-3xl ${textAlign}`}>
            {t('ambassadorProgram.benefits.title')}
          </h2>

          <p className={`mb-10 max-w-2xl text-sm leading-8 text-slate-600 ${textAlign}`}>
            {t('ambassadorProgram.benefits.description')}
          </p>

          <motion.div
            variants={staggerContainer}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 'some', margin: '0px 0px -96px 0px' }}
            className="grid gap-6 md:grid-cols-3"
          >
            {benefits.map((item) => {
              const Icon = item.icon

              return (
                <motion.div
                  key={item.key}
                  variants={staggerItem}
                  className={`group relative overflow-hidden rounded-3xl bg-white p-8 shadow-[0_4px_24px_-4px_rgba(12,42,75,0.08)] ring-1 ring-slate-100 transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_16px_48px_-12px_rgba(12,42,75,0.14)] ${textAlign}`}
                >
                  <div className={`absolute inset-x-0 top-0 h-[3px] ${item.accentBar}`} />

                  <div
                    className={`mb-5 inline-flex h-12 w-12 items-center justify-center rounded-2xl border ${item.accentBg} ${item.accentBorder}`}
                  >
                    <Icon className={item.accentIcon} size={22} />
                  </div>

                  <h3 className="text-lg font-black text-deepBlue">
                    {t(`ambassadorProgram.benefits.items.${item.key}.title`)}
                  </h3>

                  <p className="mt-2 text-sm leading-7 text-slate-600">
                    {t(`ambassadorProgram.benefits.items.${item.key}.description`)}
                  </p>
                </motion.div>
              )
            })}
          </motion.div>
        </div>
      </section>

      {/* ── Roles ── */}
      <section className="px-4 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-customOrange/10 px-4 py-1.5 text-xs font-black text-customOrange">
            <span className="h-1.5 w-1.5 rounded-full bg-customOrange" />
            {t('ambassadorProgram.roles.eyebrow')}
          </div>

          <h2 className={`mb-2 mt-4 text-2xl font-black text-deepBlue sm:text-3xl ${textAlign}`}>
            {t('ambassadorProgram.roles.title')}
          </h2>

          <p className={`mb-10 max-w-2xl text-sm leading-8 text-slate-600 ${textAlign}`}>
            {t('ambassadorProgram.roles.description')}
          </p>

          <motion.div
            className="grid gap-4 md:grid-cols-2 lg:grid-cols-3"
            variants={staggerContainer}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.1 }}
          >
            {roles.map((role, i) => {
              const Icon = role.icon

              return (
                <motion.article
                  key={role.key}
                  variants={staggerItem}
                  className={`group relative overflow-hidden rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-100 transition-all duration-300 hover:shadow-[0_8px_32px_-6px_rgba(12,42,75,0.12)] hover:ring-customBlue/20 ${textAlign}`}
                >
                  <div
                    className={`absolute inset-y-0 ${isRTL ? 'right-0 rounded-r-2xl' : 'left-0 rounded-l-2xl'} w-[3px] bg-gradient-to-b from-customBlue/60 to-customBlue/20 opacity-0 transition-opacity duration-300 group-hover:opacity-100`}
                  />

                  <div className="flex items-start gap-4">
                    <span className="emc-num mt-0.5 shrink-0 text-xs font-black text-slate-300">
                      {String(i + 1).padStart(2, '0')}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-customBlue/[0.08]">
                        <Icon className="text-customBlue" size={18} />
                      </div>

                      <h3 className="text-base font-black text-deepBlue">
                        {t(`ambassadorProgram.roles.items.${role.key}.title`)}
                      </h3>

                      <p className="mt-1.5 text-sm leading-7 text-slate-600">
                        {t(`ambassadorProgram.roles.items.${role.key}.description`)}
                      </p>
                    </div>
                  </div>
                </motion.article>
              )
            })}
          </motion.div>
        </div>
      </section>

      {/* ── Journey ── */}
      <section className="px-4 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-4xl">
          <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-deepBlue/[0.07] px-4 py-1.5 text-xs font-black text-deepBlue">
            <span className="h-1.5 w-1.5 rounded-full bg-deepBlue" />
            {t('ambassadorProgram.journey.eyebrow')}
          </div>

          <h2 className={`mb-2 mt-4 text-2xl font-black text-deepBlue sm:text-3xl ${textAlign}`}>
            {t('ambassadorProgram.journey.title')}
          </h2>

          <p className={`mb-12 max-w-2xl text-sm leading-8 text-slate-600 ${textAlign}`}>
            {t('ambassadorProgram.journey.description')}
          </p>

          <div className="relative">
            <div
              className={`absolute top-12 h-[calc(100%-5rem)] w-px bg-gradient-to-b from-customBlue/40 via-customBlue/15 to-transparent sm:${isRTL ? 'right-6' : 'left-6'} ${isRTL ? 'right-5' : 'left-5'}`}
            />

            <div className="grid gap-5">
              {journey.map((step, i) => (
                <motion.div
                  key={step.step}
                  variants={fadeUp}
                  initial="hidden"
                  whileInView="visible"
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.4, delay: i * 0.08 }}
                  className={`flex items-start gap-5 sm:gap-6 ${isRTL ? 'flex-row' : 'flex-row'}`}
                >
                  <div className="relative shrink-0">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-deepBlue text-white shadow-lg shadow-deepBlue/25 sm:h-12 sm:w-12">
                      <span className="emc-num text-sm font-black">
                        {step.step}
                      </span>
                    </div>
                  </div>

                  <div className={`flex-1 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100 sm:p-6 ${textAlign}`}>
                    <h3 className="text-base font-black text-deepBlue">
                      {t(`ambassadorProgram.journey.steps.${step.key}.title`)}
                    </h3>

                    <p className="mt-2 text-sm leading-7 text-slate-600">
                      {t(`ambassadorProgram.journey.steps.${step.key}.description`)}
                    </p>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── Requirements ── */}
      <section className="px-4 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-customBlue/[0.08] px-4 py-1.5 text-xs font-black text-customBlue">
            <span className="h-1.5 w-1.5 rounded-full bg-customBlue" />
            {t('ambassadorProgram.requirements.eyebrow')}
          </div>

          <h2 className={`mb-2 mt-4 text-2xl font-black text-deepBlue sm:text-3xl ${textAlign}`}>
            {t('ambassadorProgram.requirements.title')}
          </h2>

          <p className={`mb-8 max-w-2xl text-sm leading-8 text-slate-600 ${textAlign}`}>
            {t('ambassadorProgram.requirements.description')}
          </p>

          <motion.ul
            className={`flex flex-wrap gap-3 ${isRTL ? 'flex-row' : 'flex-row'}`}
            variants={staggerContainer}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.15 }}
          >
            {skills.map((skill) => (
              <motion.li
                key={skill}
                variants={staggerItem}
                className="flex items-center gap-2.5 rounded-2xl bg-white px-4 py-3 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-100"
              >
                <Check className="h-4 w-4 shrink-0 text-customBlue" />
                {t(`ambassadorProgram.requirements.items.${skill}`)}
              </motion.li>
            ))}
          </motion.ul>
        </div>
      </section>

      {/* ── Final CTA ── */}
      <section className="px-4 pb-20 pt-8 sm:px-6 lg:px-8">
        <motion.div
          variants={fadeUp}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 'some', margin: '0px 0px -96px 0px' }}
          transition={{ duration: 0.5 }}
          className={`relative mx-auto max-w-7xl overflow-hidden rounded-3xl bg-deepBlue text-white shadow-2xl ${textAlign}`}
        >
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_60%_at_110%_-10%,rgba(0,119,182,0.38),transparent_55%)]" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_50%_40%_at_-10%_110%,rgba(242,140,0,0.18),transparent_52%)]" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-customBlue/40 to-transparent" />

          <div className="relative px-8 py-12 lg:px-14 lg:py-14">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.08] px-4 py-1.5 text-xs font-black text-white/90 backdrop-blur-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-customOrange" />
              {t('ambassadorProgram.cta.badge')}
            </span>

            <h2 className="mt-5 text-2xl font-black sm:text-3xl lg:text-[2.25rem] lg:leading-tight">
              {t('ambassadorProgram.cta.title')}
            </h2>

            <p className="mt-4 max-w-2xl text-base leading-9 text-slate-300">
              {t('ambassadorProgram.cta.description')}
            </p>

            <div className="mt-8 flex flex-wrap gap-4">
              <Link
                to="/ambassador/apply"
                className="inline-flex items-center gap-2 rounded-2xl bg-customOrange px-7 py-4 text-sm font-extrabold text-white shadow-lg shadow-orange-900/30 transition hover:brightness-110"
              >
                {t('ambassadorProgram.cta.apply')}
                <ArrowIcon size={16} />
              </Link>

              <Link
                to="/volunteer"
                className="inline-flex items-center gap-2 rounded-2xl border border-white/25 bg-white/[0.08] px-7 py-4 text-sm font-extrabold text-white backdrop-blur-sm transition hover:border-white/40 hover:bg-white/[0.14]"
              >
                {t('ambassadorProgram.cta.volunteer')}
              </Link>
            </div>
          </div>
        </motion.div>
      </section>
    </main>
  )
}
