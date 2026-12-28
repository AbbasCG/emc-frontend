import { useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useLanguage } from '@/i18n/useLanguage'
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock,
  Compass,
  MessageCircle,
  RotateCcw,
  Sparkles,
  Wallet,
  Zap,
} from 'lucide-react'
import type { Course } from '../../types'
import type { LearningPath } from '@/api/learningPathsApi'
import { resolveCourseIsEnded } from '@/utils/courseEnded'
import { learningPathPublicPath, programPublicPath, sectionOfProgram } from '@/utils/programLinks'
import {
  isFreeProgram,
  isPublishedProgram,
  programDateTimeLabel,
  programDurationLabel,
  programPriceLabel,
} from './UpcomingWorkshopsSection'
import { intlLocaleFor, resolveCourseDescription, resolveCourseTitle } from '@/utils/courseLocalization'

const QUESTION_DEFS = [
  { id: 'goal', options: ['ai', 'career', 'quick_workshop', 'full_track'] },
  { id: 'time', options: ['light', 'medium', 'intensive'] },
  { id: 'level', options: ['beginner', 'intermediate', 'advanced'] },
] as const

type Answers = Partial<Record<(typeof QUESTION_DEFS)[number]['id'], string>>

type Recommendation = {
  id: string
  title: string
  badge: string
  description: string | null
  duration: string | null
  price: string | null
  startDate: string | null
  href: string
  score: number
  sortTime: number
}

function pathDurationLabel(path: LearningPath, t: TFunction): string | null {
  if (path.duration == null || String(path.duration).trim() === '') return null
  const value = Number(path.duration)
  if (!Number.isFinite(value) || value <= 0) return String(path.duration).trim()
  const unit = String(path.duration_unit || 'weeks').toLowerCase()
  const unitKey =
    unit === 'months' || unit === 'month'
      ? 'home.proposal.durationUnits.months'
      : unit === 'days' || unit === 'day'
        ? 'home.proposal.durationUnits.days'
        : 'home.proposal.durationUnits.weeks'
  return t('home.proposal.durationValue', { count: value, unit: t(unitKey) })
}

function pathPriceLabel(path: LearningPath, t: TFunction, lang: string): string | null {
  const price = path.discount_price ?? path.price
  if (price == null) return null
  if (price <= 0) return t('home.pathFinder.meta.free')
  const locale = intlLocaleFor(lang)
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: Number.isInteger(price) ? 0 : 2,
  }).format(price)
}

function searchableText(parts: (string | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ').toLowerCase()
}

function scoreText(answers: Answers, text: string): number {
  let score = 0
  if (answers.goal === 'ai') {
    if (/ذكاء|بيانات|أتمتة|\bai\b|artificial|data|python|machine learning|kunstmatige/.test(text)) score += 45
  }
  if (answers.goal === 'career') {
    if (/مهني|وظيف|قياد|إدارة|تسويق|career|business|management|marketing|loopbaan/.test(text)) score += 25
  }
  if (answers.level === 'beginner') {
    if (/مبتدئ|أساسيات|من الصفر|beginner|fundamental|basis|starters/.test(text)) score += 25
  } else if (answers.level === 'advanced') {
    if (/متقدم|احتراف|advanced|professional|gevorderd/.test(text)) score += 20
  } else if (answers.level === 'intermediate') {
    if (/متوسط|intermediate|gemiddeld/.test(text)) score += 20
  }
  return score
}

function recommend(
  answers: Answers,
  programs: Course[],
  learningPaths: LearningPath[],
  t: TFunction,
  lang: string,
  nowMs: number,
): Recommendation | null {
  const candidates: Recommendation[] = []

  for (const program of programs) {
    if (!program.title || !isPublishedProgram(program) || resolveCourseIsEnded(program, nowMs)) continue
    const isWorkshop = sectionOfProgram(program) === 'workshops'
    const hours = Number(program.training_hours || 0)
    const text = searchableText([
      program.title,
      program.short_description,
      program.description,
      program.translations?.ar?.title,
      program.translations?.en?.title,
      program.translations?.nl?.title,
      program.translations?.ar?.short_description,
      program.translations?.en?.short_description,
      program.translations?.nl?.short_description,
      program.level,
      program.keywords,
    ])
    let score = 10 + scoreText(answers, text)

    if (answers.goal === 'quick_workshop') {
      if (isWorkshop) score += 55
      if (isFreeProgram(program)) score += 25
    } else if (answers.goal === 'full_track') {
      if (program.learning_path || program.is_part_of_learning_path) score += 15
      if (hours >= 40) score += 20
    } else if (answers.goal === 'career') {
      if (!isWorkshop) score += 15
      if (program.certificate) score += 15
    }

    if (answers.time === 'light') {
      if (isWorkshop || (hours > 0 && hours <= 8)) score += 30
      else if (hours > 30) score -= 20
    } else if (answers.time === 'medium') {
      if (hours >= 10 && hours <= 30) score += 30
    } else if (answers.time === 'intensive') {
      if (hours >= 20) score += 30
    }

    const start = program.schedule_starts_at || program.start_date
    const sortTime = start ? Date.parse(start) : Number.POSITIVE_INFINITY
    candidates.push({
      id: `program-${sectionOfProgram(program)}-${program.slug || program.id}`,
      title: resolveCourseTitle(program, lang).text || program.title,
      badge: isWorkshop
        ? t('home.pathFinder.meta.workshopBadge')
        : t('home.pathFinder.meta.courseBadge'),
      description: resolveCourseDescription(program, lang).text || null,
      duration: programDurationLabel(program, t),
      price: programPriceLabel(program, t, lang),
      startDate: programDateTimeLabel(program, lang, nowMs),
      href: programPublicPath(program),
      score,
      sortTime: Number.isFinite(sortTime) ? sortTime : Number.POSITIVE_INFINITY,
    })
  }

  for (const path of learningPaths) {
    if (!path.title || path.status !== 'published' || resolveCourseIsEnded(path, nowMs)) continue
    const text = searchableText([
      path.title,
      path.short_description,
      path.full_description,
      path.level,
      ...(path.learning_outcomes || []),
    ])
    let score = 15 + scoreText(answers, text)
    if (path.is_featured) score += 5
    if (answers.goal === 'full_track') score += 60
    if (answers.goal === 'career') score += 35
    if (answers.goal === 'quick_workshop') score -= 45
    if (answers.time === 'intensive') score += 30
    if (answers.time === 'medium') score += 15
    if (answers.time === 'light') score -= 25
    if (path.certificate_name) score += 10

    const start = path.schedule_starts_at || path.start_date
    const sortTime = start ? Date.parse(start) : Number.POSITIVE_INFINITY
    candidates.push({
      id: `path-${path.id}`,
      title: path.title,
      badge: t('home.pathFinder.meta.trackBadge'),
      description: path.short_description || path.full_description || null,
      duration: pathDurationLabel(path, t),
      price: pathPriceLabel(path, t, lang),
      startDate: programDateTimeLabel(path as unknown as Course, lang, nowMs),
      href: learningPathPublicPath(path),
      score,
      sortTime: Number.isFinite(sortTime) ? sortTime : Number.POSITIVE_INFINITY,
    })
  }

  return candidates.sort((a, b) => b.score - a.score || a.sortTime - b.sortTime)[0] ?? null
}

type Props = {
  programs: Course[]
  learningPaths: LearningPath[]
  loading: boolean
  nowMs: number
}

export default function HomePathFinder({ programs, learningPaths, loading, nowMs }: Props) {
  const { t } = useTranslation()
  const { lang, dir } = useLanguage()
  const [stepIndex, setStepIndex] = useState(0)
  const [answers, setAnswers] = useState<Answers>({})
  const [isCompleted, setIsCompleted] = useState(false)

  const questions = useMemo(
    () =>
      QUESTION_DEFS.map((question) => ({
        id: question.id,
        title: t(`home.pathFinder.questions.${question.id}.title`),
        subtitle: t(`home.pathFinder.questions.${question.id}.subtitle`),
        options: question.options.map((option) => ({
          value: option,
          label: t(`home.pathFinder.questions.${question.id}.options.${option}.label`),
          sub: t(`home.pathFinder.questions.${question.id}.options.${option}.sub`),
        })),
      })),
    [t],
  )
  const currentQuestion = questions[stepIndex]

  const recommendation = useMemo(
    () => (isCompleted ? recommend(answers, programs, learningPaths, t, lang, nowMs) : null),
    [answers, isCompleted, lang, learningPaths, nowMs, programs, t],
  )

  const reason = useMemo(() => {
    if (!answers.goal || !answers.time || !answers.level) return null
    return t('home.proposal.recommendationReason', {
      goal: t(`home.pathFinder.questions.goal.options.${answers.goal}.label`),
      time: t(`home.pathFinder.questions.time.options.${answers.time}.label`),
      level: t(`home.pathFinder.questions.level.options.${answers.level}.label`),
    })
  }, [answers, t])

  function handleSelect(value: string) {
    setAnswers((previous) => ({ ...previous, [currentQuestion.id]: value }))
    if (stepIndex < questions.length - 1) setStepIndex((previous) => previous + 1)
    else setIsCompleted(true)
  }

  function handleReset() {
    setAnswers({})
    setStepIndex(0)
    setIsCompleted(false)
  }

  const facts = recommendation
    ? [
        recommendation.duration
          ? { icon: Clock, label: t('courseDetailsPage.metrics.duration'), value: recommendation.duration }
          : null,
        recommendation.price
          ? { icon: Wallet, label: t('registerPage.priceLabel'), value: recommendation.price }
          : null,
        recommendation.startDate
          ? { icon: CalendarDays, label: t('home.proposal.startDate'), value: recommendation.startDate }
          : null,
      ].filter((fact): fact is NonNullable<typeof fact> => Boolean(fact))
    : []

  return (
    <section id="path-finder" dir={dir} className="relative scroll-mt-24 overflow-hidden border-b border-slate-200/60 bg-paper py-16 sm:py-24">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="mb-10 text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-customBlue/20 bg-customBlue/5 px-4 py-1 text-xs font-bold text-customBlue">
            <Compass size={14} className="text-customOrange" aria-hidden />
            <span>{t('home.pathFinder.badge')}</span>
          </div>
          <h2 className="font-display text-2xl font-black text-deepBlue sm:text-3xl lg:text-4xl">
            {t('home.pathFinder.titleBefore')}
            <span className="text-customBlue">{t('home.pathFinder.titleHighlight')}</span>
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-600">
            {t('home.proposal.pathFinderSubtitle')}
          </p>
        </div>

        <div className="relative overflow-hidden rounded-3xl border border-slate-100 bg-white p-6 shadow-xl sm:p-10">
          {!isCompleted ? (
            <div>
              <div className="mb-8">
                <div className="mb-2 flex items-center justify-between text-xs font-bold text-slate-400">
                  <span>{t('home.pathFinder.questionProgress', { current: stepIndex + 1, total: questions.length })}</span>
                  <span>{Math.round(((stepIndex + 1) / questions.length) * 100)}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <motion.div
                    className="h-full bg-customOrange"
                    initial={{ width: '33%' }}
                    animate={{ width: `${((stepIndex + 1) / questions.length) * 100}%` }}
                    transition={{ duration: 0.3 }}
                  />
                </div>
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={currentQuestion.id}
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ duration: 0.25 }}
                  className="space-y-6 text-start"
                >
                  <div>
                    <h3 className="text-lg font-black text-deepBlue sm:text-xl">{currentQuestion.title}</h3>
                    <p className="mt-1 text-xs text-slate-500">{currentQuestion.subtitle}</p>
                  </div>

                  <div className="grid grid-cols-1 gap-3">
                    {currentQuestion.options.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => handleSelect(option.value)}
                        className="group flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50/60 p-4 text-start transition-all duration-200 hover:border-customBlue hover:bg-white hover:shadow-md hover:ring-2 hover:ring-customBlue/15 sm:p-5"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-bold text-deepBlue transition group-hover:text-customBlue sm:text-base">
                            {option.label}
                          </span>
                          {option.sub && <span className="mt-1 block text-xs text-slate-500">{option.sub}</span>}
                        </span>
                        <span className="ms-4 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-400 transition group-hover:border-customBlue group-hover:bg-customBlue group-hover:text-white">
                          <ArrowLeft size={16} aria-hidden />
                        </span>
                      </button>
                    ))}
                  </div>

                  {stepIndex > 0 && (
                    <button
                      type="button"
                      onClick={() => setStepIndex((previous) => Math.max(previous - 1, 0))}
                      className="text-xs font-bold text-slate-400 transition hover:text-slate-600"
                    >
                      {t('home.pathFinder.prevQuestion')}
                    </button>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          ) : (
            <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.35 }} className="text-start">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-bold text-emerald-700">
                  <CheckCircle2 size={14} aria-hidden />
                  {t('home.proposal.recommendationBanner')}
                </span>
                <button type="button" onClick={handleReset} className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 transition hover:text-deepBlue">
                  <RotateCcw size={13} aria-hidden />
                  {t('home.pathFinder.reset')}
                </button>
              </div>

              {loading ? (
                <div className="animate-pulse rounded-2xl border border-slate-200 bg-slate-50 p-8" aria-busy="true">
                  <div className="h-6 w-2/3 rounded bg-slate-200" />
                  <div className="mt-4 h-4 w-1/2 rounded bg-slate-100" />
                  <p className="mt-6 text-sm font-bold text-slate-500">{t('home.proposal.recommendationLoading')}</p>
                </div>
              ) : recommendation ? (
                <article className="rounded-2xl border-2 border-customBlue/30 bg-gradient-to-br from-white via-sky-50/25 to-orange-50/20 p-6 shadow-sm sm:p-8">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-customBlue/10 px-3 py-1 text-xs font-black text-customBlue">
                    <Sparkles size={13} aria-hidden />
                    {recommendation.badge}
                  </span>

                  <h3 className="mt-4 font-display text-xl font-black leading-snug text-deepBlue sm:text-2xl">
                    {recommendation.title}
                  </h3>
                  {recommendation.description && (
                    <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-slate-600">
                      {recommendation.description}
                    </p>
                  )}

                  {reason && (
                    <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                      <p className="text-xs font-black text-emerald-800">{t('home.proposal.reasonLabel')}</p>
                      <p className="mt-1 text-sm font-semibold leading-7 text-emerald-900">{reason}</p>
                    </div>
                  )}

                  {facts.length > 0 && (
                    <dl className="mt-5 grid gap-3 sm:grid-cols-3">
                      {facts.map((fact) => {
                        const Icon = fact.icon
                        return (
                          <div key={fact.label} className="rounded-2xl bg-white px-4 py-3 ring-1 ring-slate-200/80">
                            <dt className="flex items-center gap-1.5 text-[11px] font-black text-slate-400">
                              <Icon size={14} className="text-customBlue" aria-hidden />
                              {fact.label}
                            </dt>
                            <dd className="mt-1 text-sm font-black text-deepBlue">{fact.value}</dd>
                          </div>
                        )
                      })}
                    </dl>
                  )}

                  <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-slate-200/60 pt-5">
                    <Link
                      to={recommendation.href}
                      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-customOrange px-6 py-3.5 text-sm font-black text-white shadow-lg shadow-customOrange/25 transition hover:bg-customOrange/90"
                    >
                      <Zap size={16} aria-hidden />
                      {t('home.proposal.bookRecommendation')}
                      <ArrowLeft size={16} aria-hidden />
                    </Link>
                    <a
                      href={`https://wa.me/3197010204555?text=${encodeURIComponent(
                        t('home.pathFinder.whatsappMessage', { title: recommendation.title }),
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                    >
                      <MessageCircle size={16} className="text-emerald-600" aria-hidden />
                      {t('learningPathsPage.advisorCta')}
                    </a>
                  </div>
                </article>
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
                  <h3 className="font-display text-xl font-black text-deepBlue">
                    {t('home.proposal.noRecommendationTitle')}
                  </h3>
                  <p className="mx-auto mt-2 max-w-lg text-sm font-semibold leading-7 text-slate-500">
                    {t('home.proposal.noRecommendationSubtitle')}
                  </p>
                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    <Link to="/workshops" className="inline-flex min-h-11 items-center justify-center rounded-xl bg-customOrange px-5 py-3 text-sm font-black text-white">
                      {t('home.proposal.viewAllWorkshops')}
                    </Link>
                    <Link to="/contact" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-black text-deepBlue">
                      {t('learningPathsPage.advisorCta')}
                    </Link>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </div>
      </div>
    </section>
  )
}
