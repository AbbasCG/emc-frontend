import { Link } from 'react-router'
import { motion } from 'framer-motion'
import { Award, BookOpen, Bot, Languages, Smile, UserRound, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { useLanguage } from '@/i18n/useLanguage'
import { staggerContainer, staggerItem } from '@/utils/animations'
import HomeWhyBand from './HomeWhyBand'

const CAPABILITY_DEFS = [
  { id: 'lms', href: '/platform', icon: BookOpen },
  { id: 'certs', href: '/courses', icon: Award },
  { id: 'portal', href: '/dashboard', icon: UserRound },
  { id: 'ai', href: '/platform', icon: Bot },
] as const

type CapItem = {
  id: string
  title: string
  desc: string
  href: string
  icon: React.ComponentType<{ size?: number; className?: string }>
}

function CapabilityRow({ item }: { item: CapItem }) {
  const { dir } = useLanguage()
  const Icon = item.icon
  return (
    <motion.div
      variants={staggerItem}
      className="group relative border-b border-white/10 transition-colors duration-300 hover:bg-white/[0.03]"
    >
      <span
        aria-hidden
        className="absolute inset-y-[14%] start-0 w-[3px] origin-center scale-y-0 rounded-full bg-sky transition-transform duration-300 group-hover:scale-y-100"
      />
      <Link
        to={item.href}
        className="flex items-center gap-4 py-5 ps-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky sm:gap-5 sm:py-6 sm:ps-4"
      >
        <Icon size={22} className="shrink-0 text-sky transition-transform duration-300 group-hover:-translate-y-0.5" aria-hidden />
        <span className="min-w-0 flex-1 text-start">
          <span className="block font-display text-base font-black leading-snug text-white transition-colors group-hover:text-ice sm:text-lg">
            {item.title}
          </span>
          <span className="mt-1.5 line-clamp-2 block text-xs font-semibold leading-6 text-white/50 sm:text-sm">
            {item.desc}
          </span>
        </span>
        <ArrowLeftIcon
          size={16}
          className={`shrink-0 text-white/25 transition-all duration-300 group-hover:text-sky ${dir === 'ltr' ? 'rotate-180 group-hover:translate-x-1' : 'group-hover:-translate-x-1'}`}
        />
      </Link>
    </motion.div>
  )
}

/** One merged LMS/platform + Why EMC section. */
export default function HomeEcosystemBento() {
  const { t } = useTranslation()
  const { dir } = useLanguage()

  const capabilities: CapItem[] = CAPABILITY_DEFS.map((definition) => ({
    ...definition,
    title: t(`home.ecosystem.items.${definition.id}.title`),
    desc: t(`home.ecosystem.items.${definition.id}.desc`),
  }))
  const rawHighlights = t('home.ecosystem.leadHighlights', { returnObjects: true })
  const leadHighlights: string[] = Array.isArray(rawHighlights) ? (rawHighlights as string[]) : []
  const lead = capabilities[0]
  const rest = capabilities.slice(1)
  const LeadIcon = lead.icon

  return (
    <section dir={dir} className="emc-dawn relative overflow-hidden px-4 py-20 sm:px-6 lg:px-10 lg:py-24">
      <div aria-hidden className="emc-tricolor-on-dark absolute inset-x-0 top-0" />
      <div aria-hidden className="pointer-events-none absolute -right-40 top-0 h-[32rem] w-[32rem] rounded-full bg-customBlue/[0.12] blur-[120px]" />
      <div aria-hidden className="animate-slow-pulse pointer-events-none absolute -bottom-24 -left-32 h-96 w-96 rounded-full bg-customOrange/[0.06] blur-[110px]" />

      <div className="relative mx-auto max-w-[1540px]">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.55, ease: [0.22, 0.61, 0.36, 1] }}
          className="mb-10 grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end"
        >
          <div className="text-start">
            <span className="emc-eyebrow border-sky/25 bg-sky/10 text-sky">{t('home.ecosystem.eyebrow')}</span>
            <h2 className="mt-4 font-display text-3xl font-black leading-tight tracking-tight text-white sm:text-4xl xl:text-[2.8rem]">
              {t('home.proposal.lmsWhyTitleBefore')}
              <span className="bg-gradient-to-r from-ice to-sky bg-clip-text text-transparent">
                {t('home.proposal.lmsWhyTitleHighlight')}
              </span>
            </h2>
            <p className="mt-5 max-w-xl text-base font-medium leading-8 text-white/55">
              {t('home.proposal.lmsWhySubtitle')}
            </p>
          </div>
          <Link to="/platform" className="emc-cta-line shrink-0 self-start text-sm text-ice/80 transition-colors hover:text-white lg:self-end">
            {t('home.ecosystem.cta')}
            <ArrowLeftIcon size={15} className={dir === 'ltr' ? 'rotate-180' : undefined} />
          </Link>
        </motion.div>

        <div aria-hidden className="h-px bg-gradient-to-l from-transparent via-white/20 to-transparent" />

        <motion.div
          variants={staggerContainer}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.15 }}
          className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-14"
        >
          <motion.div variants={staggerItem} className="relative border-b border-white/10 lg:col-span-2">
            <div className="flex flex-col gap-6 py-8 ps-3 sm:ps-4 lg:flex-row lg:items-center lg:gap-12 lg:py-10">
              <div className="flex min-w-0 flex-1 items-start gap-4 text-start sm:gap-6">
                <LeadIcon size={30} className="mt-1 shrink-0 text-sky" aria-hidden />
                <div className="min-w-0">
                  <h3 className="font-display text-2xl font-black leading-tight text-white sm:text-3xl">
                    {lead.title}
                  </h3>
                  <p className="mt-3 max-w-2xl text-sm font-medium leading-8 text-white/55 sm:text-[15px]">
                    {lead.desc}
                  </p>
                  {leadHighlights.length > 0 && (
                    <ul className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2.5">
                      {leadHighlights.map((item) => (
                        <li key={item} className="flex items-center gap-2 text-xs font-bold text-white/45 sm:text-[13px]">
                          <span aria-hidden className="h-1 w-1 shrink-0 rounded-full bg-sky" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
              <Link to={lead.href} className="emc-cta-line shrink-0 self-start text-sm text-ice/80 transition-colors hover:text-white lg:self-center">
                {t('home.ecosystem.cta')}
                <ArrowLeftIcon size={15} className={dir === 'ltr' ? 'rotate-180' : undefined} />
              </Link>
            </div>
          </motion.div>

          {rest.map((item) => (
            <CapabilityRow key={item.id} item={item} />
          ))}
        </motion.div>

        <HomeWhyBand />

        {/* Sibling EMC brands stay as separate cards inside the merged section. */}
        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {[
            { key: 'sadeem', href: 'https://www.skool.com/emc', Icon: Users },
            { key: 'english', href: 'https://english.edumc.nl/', Icon: Languages },
            { key: 'kids', href: 'https://futureminds.space/', Icon: Smile },
          ].map(({ key, href, Icon }) => (
            <a
              key={key}
              href={href}
              target="_blank"
              rel="noreferrer"
              className="group flex items-center justify-between gap-4 rounded-3xl border border-white/10 bg-white/[0.04] p-6 text-start transition hover:border-customOrange/50 hover:bg-white/[0.07]"
            >
              <span className="flex items-center gap-3">
                <Icon size={22} className="text-sky transition group-hover:text-customOrange" aria-hidden />
                <span className="font-display text-lg font-black text-white">
                  {t(`home.learningHero.ecosystem.${key}`)}
                </span>
              </span>
              <ArrowLeftIcon size={16} className={`shrink-0 text-white/35 transition group-hover:text-customOrange${dir === 'ltr' ? ' rotate-180' : ''}`} />
            </a>
          ))}
        </div>
      </div>
    </section>
  )
}
