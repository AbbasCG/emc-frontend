import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { motion } from 'framer-motion'
import { BookOpen } from 'lucide-react'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import HomeCourseCard from './HomeCourseCard'
import type { Course } from '../../types'
import type { LearningPath } from '@/api/learningPathsApi'
import { sortFeaturedPrograms } from '@/utils/featuredPrograms'
import { resolveCourseIsEnded } from '@/utils/courseEnded'
import { programPublicPath, sectionOfProgram } from '@/utils/programLinks'
import { staggerContainer } from '@/utils/animations'
import { isPublishedProgram, learningPathAsProgram } from '@/utils/homePrograms'

type TierTabId = 'all' | 'workshops' | 'courses' | 'paths'

const TIER_TABS: { id: TierTabId; label: string }[] = [
  { id: 'all', label: 'home.featured.tabs.all' },
  { id: 'workshops', label: 'home.featured.tabs.workshops' },
  { id: 'courses', label: 'home.featured.tabs.courses' },
  { id: 'paths', label: 'home.featured.tabs.paths' },
]

function isPathProgram(course: Course): boolean {
  const rawCatalogType = (course as Record<string, unknown>).catalog_type as string | undefined
  const kind = String(course.program_kind || course.program_type || rawCatalogType || '').toLowerCase()
  return kind === 'path' || kind === 'learning_path' || course.public_section === 'learning-paths'
}

function matchTier(course: Course, tier: TierTabId): boolean {
  if (tier === 'all') return true
  if (tier === 'workshops') return sectionOfProgram(course) === 'workshops'
  if (tier === 'paths') return isPathProgram(course)
  return sectionOfProgram(course) === 'courses' && !isPathProgram(course)
}

function CardSkeleton() {
  return (
    <div className="flex animate-pulse flex-col justify-between rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
      <div>
        <div className="mb-4 flex items-center justify-between">
          <div className="h-6 w-32 rounded-lg bg-slate-200" />
          <div className="h-6 w-16 rounded-lg bg-slate-100" />
        </div>
        <div className="mb-4 flex items-start gap-4">
          <div className="aspect-video w-24 shrink-0 rounded-2xl bg-slate-200 sm:w-32" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-20 rounded bg-slate-100" />
            <div className="h-5 w-4/5 rounded bg-slate-200" />
            <div className="h-3 w-1/2 rounded bg-slate-100" />
          </div>
        </div>
        <div className="mb-4 h-12 rounded-xl bg-slate-100" />
        <div className="grid grid-cols-3 gap-2 py-2">
          <div className="h-7 rounded-lg bg-slate-100" />
          <div className="h-7 rounded-lg bg-slate-100" />
          <div className="h-7 rounded-lg bg-slate-100" />
        </div>
      </div>
      <div className="mt-4 border-t border-slate-100 pt-3">
        <div className="h-11 rounded-xl bg-slate-200" />
      </div>
    </div>
  )
}

type Props = {
  programs: Course[]
  /** The published learning paths (their own endpoint; /courses never carries them). */
  learningPaths: LearningPath[]
  loading: boolean
  nowMs: number
}

export default function FeaturedCoursesSection({ programs, learningPaths, loading, nowMs }: Props) {
  const { t } = useTranslation()
  const { dir } = useLanguage()
  const [activeTier, setActiveTier] = useState<TierTabId>('all')

  // Ended and unpublished rows are removed before counting, filtering or
  // slicing, so no tab can surface an ended program.
  const availablePrograms = useMemo(
    () =>
      [...programs, ...learningPaths.map((path) => learningPathAsProgram(path, t))].filter(
        (program) =>
          Boolean(program.title) &&
          isPublishedProgram(program) &&
          !resolveCourseIsEnded(program, nowMs),
      ),
    [programs, learningPaths, nowMs, t],
  )

  const counts = useMemo(
    () => ({
      all: availablePrograms.length,
      workshops: availablePrograms.filter((c) => matchTier(c, 'workshops')).length,
      courses: availablePrograms.filter((c) => matchTier(c, 'courses')).length,
      paths: availablePrograms.filter((c) => matchTier(c, 'paths')).length,
    }),
    [availablePrograms],
  )

  const displayedCourses = useMemo(() => {
    const filtered = availablePrograms.filter((c) => matchTier(c, activeTier))
    return sortFeaturedPrograms(filtered, nowMs).slice(0, 6)
  }, [availablePrograms, activeTier, nowMs])

  return (
    <section
      dir={dir}
      className="relative overflow-hidden border-y border-deepBlue/[0.05] bg-paper px-4 py-16 sm:px-6 lg:px-10 lg:py-24"
    >
      <div
        aria-hidden
        className="animate-soft-float pointer-events-none absolute -right-32 -top-32 h-[26rem] w-[26rem] rounded-full bg-customBlue/10 blur-3xl"
      />
      <span aria-hidden className="emc-ghost-num absolute -top-5 left-4 text-[7rem] sm:text-[10rem]">
        01
      </span>

      <div className="relative mx-auto max-w-[1540px]">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.5, ease: [0.25, 0.46, 0.45, 0.94] }}
          className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end"
        >
          <div className="text-start">
            <span className="emc-eyebrow">{t('home.featured.eyebrow')}</span>
            <h2 className="emc-title-arc mt-3 font-display text-2xl font-black tracking-tight text-deepBlue sm:text-3xl lg:text-4xl">
              {t('home.featured.title')}
            </h2>
            <p className="mt-2 text-xs font-semibold text-ink-400 sm:text-sm">
              {t('home.proposal.featuredSubtitle')}
            </p>
          </div>

          <Link to="/courses" className="emc-cta-line shrink-0 text-sm">
            {t('home.featured.viewAll')}
            <ArrowLeftIcon size={15} className={dir === 'ltr' ? 'rotate-180' : undefined} />
          </Link>
        </motion.div>

        <div className="mb-8 overflow-x-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex min-w-max items-center gap-2 border-b border-line pb-3">
            {TIER_TABS.map((tab) => {
              const isSelected = activeTier === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTier(tab.id)}
                  aria-pressed={isSelected}
                  className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all sm:text-sm ${
                    isSelected
                      ? 'bg-deepBlue text-white shadow-md'
                      : 'bg-paper2 text-ink-500 hover:bg-slate-200/70 hover:text-deepBlue'
                  }`}
                >
                  <span>{t(tab.label)}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-black tabular-nums ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-slate-300/60 text-ink-500'
                    }`}
                  >
                    {counts[tab.id]}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-5 sm:gap-6 md:grid-cols-2" aria-busy="true">
            {Array.from({ length: 6 }).map((_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : displayedCourses.length > 0 ? (
          <motion.div
            key={activeTier}
            variants={staggerContainer}
            initial="hidden"
            animate="visible"
            className="grid grid-cols-1 gap-5 sm:gap-6 md:grid-cols-2"
          >
            {displayedCourses.map((course, i) => (
              <div key={`${programPublicPath(course)}-${course.id}`}>
                <HomeCourseCard course={course} index={i} nowMs={nowMs} />
              </div>
            ))}
          </motion.div>
        ) : (
          <div className="py-14 text-center">
            <div aria-hidden className="emc-hairline mb-10" />
            <BookOpen size={36} className="mx-auto text-customBlue/30" aria-hidden />
            <p className="mt-3 text-sm font-black text-deepBlue">{t('home.featured.emptyTitle')}</p>
            <p className="mt-1 text-xs text-ink-400">{t('home.featured.emptySubtitle')}</p>
            <Link to="/courses" className="emc-cta-line mt-4 text-xs">
              {t('home.featured.emptyCta')}
            </Link>
            <div aria-hidden className="emc-hairline mt-10" />
          </div>
        )}
      </div>
    </section>
  )
}
