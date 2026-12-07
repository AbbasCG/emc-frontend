import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { motion, AnimatePresence } from 'framer-motion'
import { Brain, GraduationCap, Languages, Smile, BadgeCheck, Clock } from 'lucide-react'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import {
  PROFESSIONAL_TRACKS,
  ACADEMIC_UNITS,
  LANGUAGE_PROGRAMS,
  CHILDREN_PROGRAMS,
} from '@/data/officialTracks'

// Track data lives in src/data/officialTracks.ts — the single approved catalogue.

// Design Language 2.0 — the tab item card became an editorial row:
// icon · serif name · one-line description · «استكشف» line CTA, all seated
// on the emc-row hairline (hover: paper tint + sliding sky bar). No boxes.
function EditorialRow({
  icon: Icon,
  title,
  titleEn,
  desc,
  duration,
  href,
  index,
  isRTL,
  exploreLabel,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>
  title: string
  titleEn?: string
  desc: string
  duration?: string
  href?: string
  index: number
  isRTL: boolean
  exploreLabel: string
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.45, delay: index * 0.04, ease: [0.22, 0.61, 0.36, 1] }}
      className="emc-row"
    >
      <Link
        to={href ?? '/courses'}
        className="group flex items-center gap-4 py-5 ps-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue sm:gap-6 sm:py-6 sm:ps-4"
      >
        <Icon
          size={22}
          className="shrink-0 text-customBlue transition-transform duration-300 group-hover:-translate-y-0.5"
        />
<div className={`min-w-0 flex-1 ${isRTL ? 'text-right' : 'text-left'}`}>          <div className="flex flex-wrap items-baseline gap-x-3">
            <h3 className="font-display text-lg font-black leading-snug text-deepBlue transition group-hover:text-customBlue sm:text-xl">
              {title}
            </h3>
            {titleEn && <span className="font-latin text-[11px] font-bold text-ink-400">{titleEn}</span>}
          </div>
          <p className="mt-1 line-clamp-2 text-xs font-semibold leading-6 text-ink-400 sm:line-clamp-1 sm:text-sm">
            {desc}
          </p>
        </div>
        {duration && (
          <span className="hidden shrink-0 items-center gap-1.5 text-xs font-bold text-ink-400 lg:flex">
            <Clock size={14} className="text-customBlue" aria-hidden />
            {duration}
          </span>
        )}
        <span className="emc-cta-line shrink-0 text-xs sm:text-sm">
                    {exploreLabel}
          <ArrowLeftIcon size={14} />
        </span>
      </Link>
    </motion.div>
  )
}

export default function HomeLearningTracks() {
  const { t, i18n } = useTranslation()
const isRTL = i18n.language.startsWith('ar')
const isEnglish = i18n.language.startsWith('en')
const exploreLabel = t('homeLearningTracks.explore')
  const [activeTab, setActiveTab] = useState<
    'professional' | 'academic' | 'languages' | 'children'
  >('professional')
  return (
    <section
      id="learning-tracks"
dir={isRTL ? 'rtl' : 'ltr'}
      className="relative scroll-mt-24 overflow-hidden bg-brand-50/40 px-4 py-20 sm:px-6 lg:px-10 lg:py-28"
    >
      {/* V3 decorative layer flying-pages texture + ghost numeral (scene signatures, max 2) */}
      <div aria-hidden className="emc-pages-light pointer-events-none absolute inset-0 opacity-[0.05]" />
      <span aria-hidden className="emc-ghost-num absolute -top-5 left-4 text-[7rem] sm:text-[10rem]">
        02
      </span>

      <div className="relative mx-auto max-w-[1540px]">
        {/* Header canonical eyebrow + title-arc language */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.5, ease: [0.22, 0.61, 0.36, 1] }}
          className="mb-10 text-center"
        >
         <span className="emc-eyebrow">
  <BadgeCheck className="h-3.5 w-3.5" aria-hidden />
  {t('homeLearningTracks.eyebrow')}
</span>

<h2 className="emc-title-arc is-center mt-4 font-display text-3xl font-black tracking-tight text-deepBlue [text-wrap:balance] sm:text-4xl lg:text-[2.75rem]">
  {t('homeLearningTracks.title')}
  <span className="text-customBlue">
    {' '}{t('homeLearningTracks.titleHighlight')}
  </span>
</h2>
          <p className="mx-auto mt-5 max-w-2xl text-base font-semibold leading-relaxed text-ink-400">
           {t('homeLearningTracks.description')}
          </p>
        </motion.div>

        {/* Tab Navigation functional segmented control (kept) */}
        <div className="mb-10 flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-line bg-paper2/80 p-2">
          <button
            type="button"
            onClick={() => setActiveTab('professional')}
            className={`flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-black transition-all ${
              activeTab === 'professional'
                ? 'bg-deepBlue text-white scale-[1.02]'
                : 'text-ink-400 hover:text-deepBlue hover:bg-white/60'
            }`}
          >
            <Brain size={18} />
            <span>{t('homeLearningTracks.professional')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('academic')}
            className={`flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-black transition-all ${
              activeTab === 'academic'
                ? 'bg-deepBlue text-white scale-[1.02]'
                : 'text-ink-400 hover:text-deepBlue hover:bg-white/60'
            }`}
          >
            <GraduationCap size={18} />
            <span> {t('homeLearningTracks.academic')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('languages')}
            className={`flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-black transition-all ${
              activeTab === 'languages'
                ? 'bg-deepBlue text-white scale-[1.02]'
                : 'text-ink-400 hover:text-deepBlue hover:bg-white/60'
            }`}
          >
            <Languages size={18} />
            <span> {t('homeLearningTracks.languages')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('children')}
            className={`flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-black transition-all ${
              activeTab === 'children'
                ? 'bg-deepBlue text-white scale-[1.02]'
                : 'text-ink-400 hover:text-deepBlue hover:bg-white/60'
            }`}
          >
            <Smile size={18} />
            <span>{t('homeLearningTracks.children')}</span>
          </button>
        </div>

        {/* Tab Content editorial row lists (Design Language 2.0) */}
        <AnimatePresence mode="wait">
          {activeTab === 'professional' && (
            <motion.div
              key="professional"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.3 }}
            >
              <div aria-hidden className="emc-hairline" />
              {PROFESSIONAL_TRACKS.map((track, i) => (
                <EditorialRow
                  key={track.id}
                  icon={track.icon}
                  title={t(`professionalTracks.${track.id}.title`, {
  defaultValue: track.title,
})}
titleEn={isEnglish ? undefined : track.titleEn}
desc={t(`professionalTracks.${track.id}.focus`, {
  defaultValue: track.focus,
})}
duration={t(`professionalTracks.${track.id}.duration`, {
  defaultValue: track.duration,
})}
                  href={track.landingSlug ? `/tracks/${track.landingSlug}` : undefined}
                  index={i}
                  isRTL={isRTL}
exploreLabel={exploreLabel}
                />
              ))}
            </motion.div>
          )}

          {activeTab === 'academic' && (
            <motion.div
              key="academic"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.3 }}
            >
              <div aria-hidden className="emc-hairline" />
              {ACADEMIC_UNITS.map((unit, i) => (
                <EditorialRow
  key={unit.id}
  icon={unit.icon}
  title={t(`academicUnits.${unit.id}.title`, {
    defaultValue: unit.title,
  })}
  desc={t(`academicUnits.${unit.id}.desc`, {
    defaultValue: unit.desc,
  })}
  index={i}
  isRTL={isRTL}
  exploreLabel={exploreLabel}
/>
              ))}
            </motion.div>
          )}

          {activeTab === 'languages' && (
            <motion.div
              key="languages"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.3 }}
            >
              <div aria-hidden className="emc-hairline" />
              {LANGUAGE_PROGRAMS.map((lang, i) => (
                <EditorialRow
  key={lang.id}
  icon={lang.icon}
  title={t(`languagePrograms.${lang.id}.title`, {
    defaultValue: lang.title,
  })}
  desc={t(`languagePrograms.${lang.id}.desc`, {
    defaultValue: lang.desc,
  })}
  index={i}
  isRTL={isRTL}
  exploreLabel={exploreLabel}
/>
              ))}
            </motion.div>
          )}

          {activeTab === 'children' && (
            <motion.div
              key="children"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.3 }}
            >
              <div aria-hidden className="emc-hairline" />
              {CHILDREN_PROGRAMS.map((prog, i) => (
              <EditorialRow
  key={prog.id}
  icon={prog.icon}
  title={t(`childrenPrograms.${prog.id}.title`, {
    defaultValue: prog.title,
  })}
  desc={t(`childrenPrograms.${prog.id}.desc`, {
    defaultValue: prog.desc,
  })}
  index={i}
  isRTL={isRTL}
  exploreLabel={exploreLabel}
/>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  )
}
