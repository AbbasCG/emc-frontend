import { memo } from 'react'
import { Link } from 'react-router'
import { motion } from 'framer-motion'
import { Compass } from 'lucide-react'
import { staggerContainer, staggerItem } from '@/utils/animations'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { THEMES_BENTO_DATA } from '@/data/themesBentoData'

/** The 12 knowledge themes as one compact, fully visible map. */
function HomeThemesBento() {
  const { t } = useTranslation()
  const { dir } = useLanguage()

  const themes = THEMES_BENTO_DATA.map((item) => ({
    ...item,
    title: t(`home.themesBento.items.${item.id}.title`, item.title),
    desc: t(`home.themesBento.items.${item.id}.desc`, item.desc),
  }))

  return (
    <section
      id="themes-bento"
      dir={dir}
      className="relative overflow-hidden border-y border-slate-200/70 bg-paper px-4 py-16 sm:px-6 lg:px-10 lg:py-20"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.035] [background-image:linear-gradient(to_right,#0C2A4B_1px,transparent_1px),linear-gradient(to_bottom,#0C2A4B_1px,transparent_1px)] [background-size:40px_40px]"
      />

      <div className="relative mx-auto max-w-[1440px]">
        <div className="mx-auto mb-10 max-w-3xl text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-deepBlue/15 bg-deepBlue/5 px-4 py-1.5 text-xs font-black text-deepBlue">
            <Compass size={14} className="text-customOrange" aria-hidden />
            <span>{t('home.themesBento.badge')}</span>
          </div>
          <h2 className="font-display text-2xl font-black tracking-tight text-deepBlue sm:text-4xl">
            {t('home.themesBento.titleBefore')}
            <span className="text-customBlue">{t('home.themesBento.titleHighlight')}</span>
          </h2>
          <p className="mt-3 text-sm font-semibold leading-relaxed text-ink-400">
            {t('home.proposal.themesSubtitle')}
          </p>
        </div>

        <motion.div
          variants={staggerContainer}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.08 }}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          {themes.map((theme) => {
            const Icon = theme.icon
            return (
              <motion.article
                key={theme.id}
                variants={staggerItem}
                className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-customBlue/35 hover:shadow-md"
              >
                <div className="mb-3 flex items-center justify-between gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-deepBlue/5 text-deepBlue transition group-hover:bg-deepBlue group-hover:text-white">
                    <Icon size={20} aria-hidden />
                  </span>
                  <span className="font-latin text-xs font-black text-slate-400">#{theme.num}</span>
                </div>
                <h3 className="font-display text-base font-black leading-snug text-deepBlue transition group-hover:text-customBlue">
                  {theme.title}
                </h3>
                <p className="mt-1.5 line-clamp-2 text-xs font-medium leading-6 text-slate-500">
                  {theme.desc}
                </p>
                <Link
                  to={theme.link}
                  className="mt-4 inline-flex items-center gap-1 text-xs font-black text-customBlue transition hover:text-customOrange"
                >
                  {t('home.themesBento.details')}
                  <ArrowLeftIcon size={12} className={dir === 'ltr' ? 'rotate-180' : undefined} />
                </Link>
              </motion.article>
            )
          })}
        </motion.div>
      </div>
    </section>
  )
}

export default memo(HomeThemesBento)
