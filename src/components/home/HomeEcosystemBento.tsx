import { Link } from 'react-router'
import { motion } from 'framer-motion'
import {
  Award,
  BarChart3,
  BookOpen,
  Bot,
  LayoutDashboard,
  Sparkles,
  UserRound,
  Video,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { useLanguage } from '@/i18n/useLanguage'
import { staggerContainer, staggerItem } from '@/utils/animations'

const CAPABILITY_DEFS = [
  { id: 'lms', href: '/platform', icon: BookOpen },
  { id: 'certs', href: '/courses', icon: Award },
  { id: 'admin', href: '/departments', icon: LayoutDashboard },
  { id: 'portal', href: '/dashboard', icon: UserRound },
  { id: 'analytics', href: '/impact', icon: BarChart3 },
  { id: 'workshops', href: '/submit-workshop', icon: Video },
  { id: 'ai', href: '/platform', icon: Bot },
  { id: 'knowledge', href: '/tracks', icon: Sparkles },
] as const

type CapItem = {
  id: string
  title: string
  desc: string
  href: string
  icon: React.ComponentType<{ size?: number; className?: string }>
}

const DARK_SEAM = 'h-px bg-gradient-to-l from-transparent via-white/20 to-transparent'
const SKY_BAR =
  'absolute inset-y-[14%] start-0 w-[3px] origin-center scale-y-0 rounded-full bg-sky transition-transform duration-300 group-hover:scale-y-100'

function CapabilityRow({ c }: { c: CapItem }) {
  const Icon = c.icon
  return (
    <motion.div
      variants={staggerItem}
      className="group relative border-b border-white/10 transition-colors duration-300 hover:bg-white/[0.03]"
    >
      <span aria-hidden className={SKY_BAR} />
      <Link
        to={c.href}
        className="flex items-center gap-4 py-5 ps-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky sm:gap-5 sm:py-6 sm:ps-4"
      >
        <Icon
          size={22}
          className="shrink-0 text-sky transition-transform duration-300 group-hover:-translate-y-0.5"
          aria-hidden
        />
        <div className="min-w-0 flex-1 text-start">
          <h3 className="font-display text-base font-black leading-snug text-white transition-colors group-hover:text-ice sm:text-lg">
            {c.title}
          </h3>
          <p className="mt-1.5 line-clamp-2 text-xs font-semibold leading-6 text-white/50 sm:text-sm">
            {c.desc}
          </p>
        </div>
        <ArrowLeftIcon
          size={16}
          className="shrink-0 text-white/25 transition-all duration-300 group-hover:-translate-x-1 group-hover:text-sky"
        />
      </Link>
    </motion.div>
  )
}

function LeadCapability({ c, highlights, ctaLabel }: { c: CapItem; highlights: string[]; ctaLabel: string }) {
  const Icon = c.icon
  return (
    <motion.div variants={staggerItem} className="relative border-b border-white/10 lg:col-span-2">
      <div className="flex flex-col gap-6 py-8 ps-3 sm:ps-4 lg:flex-row lg:items-center lg:gap-12 lg:py-10">
        <div className="flex min-w-0 flex-1 items-start gap-4 text-start sm:gap-6">
          <Icon size={30} className="mt-1 shrink-0 text-sky" aria-hidden />
          <div className="min-w-0">
            <h3 className="font-display text-2xl font-black leading-tight text-white sm:text-3xl">
              {c.title}
            </h3>
            <p className="mt-3 max-w-2xl text-sm font-medium leading-8 text-white/55 sm:text-[15px]">
              {c.desc}
            </p>
            <ul className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2.5">
              {highlights.map((item) => (
                <li
                  key={item}
                  className="flex items-center gap-2 text-xs font-bold text-white/45 sm:text-[13px]"
                >
                  <span aria-hidden className="h-1 w-1 shrink-0 rounded-full bg-sky" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <Link
          to={c.href}
          className="emc-cta-line shrink-0 self-start text-sm text-ice/80 transition-colors duration-200 hover:text-white focus-visible:outline-none lg:self-center"
        >
          {ctaLabel}
          <ArrowLeftIcon size={15} />
        </Link>
      </div>
    </motion.div>
  )
}

function ClosingCapability({ c }: { c: CapItem }) {
  const Icon = c.icon
  return (
    <motion.div
      variants={staggerItem}
      className="group relative border-b border-white/10 transition-colors duration-300 hover:bg-white/[0.03] lg:col-span-2"
    >
      <span aria-hidden className={SKY_BAR} />
      <Link
        to={c.href}
        className="flex items-center gap-4 py-6 ps-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky sm:gap-6 sm:py-7 sm:ps-4"
      >
        <Icon
          size={26}
          className="shrink-0 text-sky transition-transform duration-300 group-hover:-translate-y-0.5"
          aria-hidden
        />
        <div className="min-w-0 flex-1 text-start">
          <h3 className="font-display text-lg font-black leading-snug text-white transition-colors group-hover:text-ice sm:text-xl">
            {c.title}
          </h3>
          <p className="mt-1.5 text-xs font-semibold leading-6 text-white/50 sm:text-sm">{c.desc}</p>
        </div>
        <ArrowLeftIcon
          size={18}
          className="shrink-0 text-white/25 transition-all duration-300 group-hover:-translate-x-1 group-hover:text-sky"
        />
      </Link>
    </motion.div>
  )
}

export default function HomeEcosystemBento() {
  const { t } = useTranslation()
  const { dir } = useLanguage()

  const capabilities: CapItem[] = CAPABILITY_DEFS.map((d) => ({
    ...d,
    title: t(`home.ecosystem.items.${d.id}.title`),
    desc: t(`home.ecosystem.items.${d.id}.desc`),
  }))

  const rawHighlights = t('home.ecosystem.leadHighlights', { returnObjects: true })
  const leadHighlights: string[] = Array.isArray(rawHighlights) ? (rawHighlights as string[]) : []
  const ctaLabel = t('home.ecosystem.cta')

  const lead = capabilities[0]
  const middle = capabilities.slice(1, 7)
  const closing = capabilities[7]

  return (
    <section
      dir={dir}
      className="emc-dawn relative overflow-hidden px-4 py-24 sm:px-6 lg:px-10 lg:py-28"
    >
      <div aria-hidden className="pointer-events-none absolute -right-40 top-0 h-[32rem] w-[32rem] rounded-full bg-customBlue/[0.12] blur-[120px]" />
      <div
        aria-hidden
        className="animate-slow-pulse pointer-events-none absolute -bottom-24 -left-32 h-96 w-96 rounded-full bg-customOrange/[0.06] blur-[110px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.025]"
        style={{
          backgroundImage: `linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)`,
          backgroundSize: '48px 48px',
        }}
      />

      <div className="relative mx-auto max-w-[1540px]">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.55, ease: [0.22, 0.61, 0.36, 1] }}
          className="mb-12 grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end"
        >
          <div className="text-start">
            <span className="emc-eyebrow border-sky/25 bg-sky/10 text-sky">{t('home.ecosystem.eyebrow')}</span>
            <h2 className="mt-4 font-display text-3xl font-black leading-tight tracking-tight text-white sm:text-4xl xl:text-[2.8rem]">
              {t('home.ecosystem.titleBefore')}
              <span className="bg-gradient-to-r from-ice to-sky bg-clip-text text-transparent">
                {t('home.ecosystem.titleHighlight')}
              </span>
            </h2>
            <p className="mt-5 max-w-xl text-base font-medium leading-8 text-white/55">
              {t('home.ecosystem.subtitle')}
            </p>
          </div>
          <Link
            to="/platform"
            className="emc-cta-line shrink-0 self-start text-sm text-ice/80 transition-colors duration-200 hover:text-white focus-visible:outline-none lg:self-end"
          >
            {ctaLabel}
            <ArrowLeftIcon size={15} />
          </Link>
        </motion.div>

        <div aria-hidden className={DARK_SEAM} />
        <motion.div
          variants={staggerContainer}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.15 }}
          className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-14"
        >
          <LeadCapability c={lead} highlights={leadHighlights} ctaLabel={ctaLabel} />
          {middle.map((c) => (
            <CapabilityRow key={c.id} c={c} />
          ))}
          <ClosingCapability c={closing} />
        </motion.div>
      </div>
    </section>
  )
}
