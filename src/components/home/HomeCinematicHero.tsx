import { Link, useNavigate } from 'react-router'
import { motion } from 'framer-motion'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Languages,
  Sparkles,
  Smile,
  ChevronDown,
  Search,
  Users,
  BookOpen,
  Clock,
  CheckCircle2,
  PlayCircle,
  Award,
} from 'lucide-react'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { useLanguage } from '@/i18n/useLanguage'

interface SyllabusLesson {
  num: string
  title: string
  duration: string
  outcome: string
}

function LiveSyllabusPreviewCard() {
  const { t } = useTranslation()
  const [selectedIdx, setSelectedIdx] = useState(0)

  const rawLessons = t('home.learningHero.syllabusCard.lessons', { returnObjects: true })
  const lessons: SyllabusLesson[] = Array.isArray(rawLessons)
    ? (rawLessons as SyllabusLesson[])
    : [
        {
          num: '01',
          title: 'هندسة الأوامر المتقدمة وصياغة السياق',
          duration: '45 د',
          outcome: 'بناء مكتبة أوامر معيارية قابلة لإعادة الاستخدام',
        },
        {
          num: '02',
          title: 'ربط النماذج بقواعد المعرفة (RAG Systems)',
          duration: '60 د',
          outcome: 'تطوير مساعد ذكي يجيب من مستنداتك بدقة',
        },
        {
          num: '03',
          title: 'أتمتة سير العمل وبناء وكيل مستقل',
          duration: '75 د',
          outcome: 'إطلاق وكيل عملي متكامل كمشروع تخرج',
        },
      ]

  const activeLesson = lessons[selectedIdx] ?? lessons[0]

  return (
    <div className="relative w-full max-w-xl">
      {/* Subtle ambient corner glows */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-14 -left-14 h-52 w-52 rounded-full bg-customOrange/15 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-14 -right-14 h-52 w-52 rounded-full bg-customBlue/20 blur-3xl"
      />

      <div className="relative rounded-3xl border border-white/15 bg-white/[0.05] p-6 sm:p-8 backdrop-blur-xl shadow-2xl">
        {/* Top Live Badge */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
          <span className="inline-flex items-center gap-2 rounded-full border border-customOrange/35 bg-customOrange/15 px-3.5 py-1 text-[11px] font-black text-customOrange">
            <Sparkles size={13} className="text-customOrange shrink-0" />
            <span>{t('home.learningHero.syllabusCard.badge')}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sky-200/80">
            <Award size={14} className="text-sky" />
            <span>EMC LMS</span>
          </span>
        </div>

        {/* Module & Title */}
        <p className="text-xs font-bold text-sky-200/85 mb-1.5">
          {t('home.learningHero.syllabusCard.moduleTag')}
        </p>
        <h2 className="font-display text-xl sm:text-2xl font-black leading-snug text-white">
          {t('home.learningHero.syllabusCard.title')}
        </h2>
        <div className="mt-2.5 flex items-center gap-2 text-xs font-semibold text-white/65">
          <Clock size={14} className="text-customOrange shrink-0" />
          <span>{t('home.learningHero.syllabusCard.duration')}</span>
        </div>

        {/* Interactive Lessons List */}
        <div className="mt-5 space-y-2.5">
          {lessons.map((lesson, idx) => {
            const isSelected = idx === selectedIdx
            return (
              <button
                key={lesson.num}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={`w-full flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-start transition-all ${
                  isSelected
                    ? 'border-customOrange bg-white/[0.12] text-white shadow-md'
                    : 'border-white/10 bg-white/[0.03] text-white/75 hover:bg-white/[0.07] hover:text-white'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-latin text-xs font-black ${
                      isSelected ? 'bg-customOrange text-white' : 'bg-white/10 text-sky-200'
                    }`}
                  >
                    {lesson.num}
                  </span>
                  <span className="truncate text-xs sm:text-sm font-bold">{lesson.title}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-latin text-[11px] font-bold text-white/55">{lesson.duration}</span>
                  <PlayCircle
                    size={16}
                    className={isSelected ? 'text-customOrange' : 'text-white/40'}
                  />
                </div>
              </button>
            )
          })}
        </div>

        {/* Active Lesson Practical Outcome */}
        {activeLesson && (
          <div className="mt-4 rounded-2xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-400" />
              <div className="text-xs leading-relaxed">
                <span className="font-black text-emerald-300">
                  {t('home.learningHero.syllabusCard.selectedOutcomeLabel')}{' '}
                </span>
                <span className="font-semibold text-white/90">{activeLesson.outcome}</span>
              </div>
            </div>
          </div>
        )}

        {/* Footer CTA */}
        <div className="mt-6 pt-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
          <Link
            to="/learning-paths"
            className="inline-flex items-center gap-2 text-xs font-black text-customOrange hover:text-white transition"
          >
            <BookOpen size={15} />
            <span>{t('home.learningHero.syllabusCard.cta')}</span>
            <ArrowLeftIcon size={14} />
          </Link>

          <Link
            to="/learn#placement"
            className="text-xs font-bold text-sky-200/90 hover:text-white transition"
          >
            {t('nav.startJourney')} →
          </Link>
        </div>
      </div>
    </div>
  )
}

// ── Calm Subtle Dot Grid ──────────────────────────────────────────────────────

function DotGrid() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    function drawStatic() {
      if (!canvas || !ctx) return
      canvas.width = canvas.offsetWidth
      canvas.height = canvas.offsetHeight
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      const spacing = 36
      for (let x = 0; x < canvas.width; x += spacing) {
        for (let y = 0; y < canvas.height; y += spacing) {
          ctx.beginPath()
          ctx.arc(x, y, 1.1, 0, Math.PI * 2)
          ctx.fillStyle = 'rgba(0, 119, 182, 0.14)'
          ctx.fill()
        }
      }
    }

    drawStatic()
    window.addEventListener('resize', drawStatic)
    return () => window.removeEventListener('resize', drawStatic)
  }, [])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="pointer-events-none absolute inset-0 h-full w-full opacity-60"
    />
  )
}

// ── Hero Stat ─────────────────────────────────────────────────────────────────

function HeroStat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <span
        className="emc-stat-num block font-display text-[2.25rem] font-black text-white sm:text-5xl"
        dir="ltr"
      >
        {value}
      </span>
      <span className="mt-1.5 block text-xs font-bold leading-5 text-white/75">{label}</span>
    </div>
  )
}

// ── Learning-First Hero ───────────────────────────────────────────────────────

export default function HomeCinematicHero() {
  const { t } = useTranslation()
  const { dir } = useLanguage()
  const navigate = useNavigate()
  const [searchQuery, setSearchQuery] = useState('')

  const ecosystem = [
    {
      key: 'sadeem',
      label: t('home.learningHero.ecosystem.sadeem'),
      href: 'https://www.skool.com/emc',
      Icon: Users,
    },
    {
      key: 'english',
      label: t('home.learningHero.ecosystem.english'),
      href: 'https://english.edumc.nl/',
      Icon: Languages,
    },
    {
      key: 'kids',
      label: t('home.learningHero.ecosystem.kids'),
      href: 'https://futureminds.space/',
      Icon: Smile,
    },
  ] as const

  const intentPills = [
    { label: t('home.learningHero.intents.freeWorkshops'), href: '/workshops' },
    { label: t('home.learningHero.intents.learnAi'), href: '/courses?q=AI' },
    { label: t('home.learningHero.intents.careerGrowth'), href: '/learn#placement' },
    { label: t('home.learningHero.intents.dataTrack'), href: '/learning-paths' },
  ]

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault()
    const trimmed = searchQuery.trim()
    navigate(trimmed ? `/courses?q=${encodeURIComponent(trimmed)}` : '/courses')
  }

  return (
    <section
      dir={dir}
      className="relative isolate min-h-[100svh] overflow-hidden bg-deepBlue pt-[4.75rem] lg:pt-[5.25rem]"
    >
      {/* V3 signature: tricolor hairline pinned to top edge */}
      <div aria-hidden className="emc-tricolor-on-dark absolute inset-x-0 top-0 z-10" />

      {/* Calm Dot Grid */}
      <DotGrid />

      {/* Ambient glow orbs */}
      <div
        aria-hidden
        className="pointer-events-none absolute right-[-10%] top-[-5%] h-[42rem] w-[42rem] rounded-full bg-customBlue/[0.18] blur-[120px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute bottom-[-10%] left-[-5%] h-[32rem] w-[32rem] rounded-full bg-customOrange/[0.1] blur-[100px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-deepBlue to-transparent"
      />

      <div className="relative mx-auto grid max-w-[1540px] items-center gap-10 px-4 pb-16 pt-12 sm:px-6 lg:min-h-[calc(100svh-5.25rem)] lg:grid-cols-2 lg:gap-12 lg:px-10 lg:pb-20">
        {/* ── Primary Column: Headline + Intent Search + Stats ── */}
        <motion.div
          initial="hidden"
          animate="visible"
          variants={{ visible: { transition: { staggerChildren: 0.08 } } }}
          className="flex flex-col text-start"
        >
          {/* Eyebrow badge */}
          <motion.div
            variants={{ hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0, transition: { duration: 0.45 } } }}
            className="mb-6 flex justify-start"
          >
            <span className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.08] px-5 py-2.5 text-xs font-black tracking-wide text-white/90 backdrop-blur-md">
              <span className="h-2 w-2 rounded-full bg-customOrange" aria-hidden />
              {t('home.hero.badge')}
            </span>
          </motion.div>

          {/* Headline (Strictly Two Lines) */}
          <motion.h1
            variants={{ hidden: { opacity: 0, y: 18 }, visible: { opacity: 1, y: 0, transition: { duration: 0.5 } } }}
            className="font-display text-[2.4rem] font-black leading-[1.22] tracking-tight text-white [text-wrap:balance] sm:text-[3.1rem] lg:text-[3.5rem] xl:text-[3.85rem]"
          >
            {t('home.learningHero.headlineLine1')}
            <br />
            <span
              className="bg-clip-text text-transparent"
              style={{ backgroundImage: 'linear-gradient(135deg, #FFB054 0%, #ED8B1C 50%, #FFA733 100%)' }}
            >
              {t('home.learningHero.headlineLine2')}
            </span>
          </motion.h1>

          {/* Concise Two-Line Value Proposition */}
          <motion.p
            variants={{ hidden: { opacity: 0, y: 14 }, visible: { opacity: 1, y: 0, transition: { duration: 0.45 } } }}
            className="mt-5 max-w-xl text-base sm:text-lg font-medium leading-relaxed text-white/80"
          >
            {t('home.learningHero.subheadline')}
          </motion.p>

          {/* ── Predictive Learning Search Bar ── */}
          <motion.form
            onSubmit={handleSearchSubmit}
            variants={{ hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0, transition: { duration: 0.45 } } }}
            className="mt-7 flex w-full max-w-xl items-center gap-2 rounded-2xl border border-white/20 bg-white p-1.5 shadow-xl"
          >
            <div className="flex flex-1 items-center gap-2.5 px-3">
              <Search size={18} className="shrink-0 text-slate-400" aria-hidden />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('home.learningHero.searchPlaceholder')}
                aria-label={t('home.learningHero.searchPlaceholder')}
                className="w-full bg-transparent py-2 text-xs sm:text-sm font-bold text-deepBlue placeholder:text-slate-400 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-customOrange px-5 text-xs sm:text-sm font-black text-white transition hover:bg-ember"
            >
              <span>{t('home.learningHero.searchButton')}</span>
              <ArrowLeftIcon size={15} />
            </button>
          </motion.form>

          {/* ── Intent Quick Pills (Replaces Student/Company Tabs) ── */}
          <motion.div
            variants={{ hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0, transition: { duration: 0.45 } } }}
            className="mt-4 flex flex-wrap items-center gap-2 max-w-xl"
          >
            <span className="text-[11px] font-bold text-white/55 me-1">
              {t('home.learningHero.intentsLabel')}
            </span>
            {intentPills.map((pill) => (
              <Link
                key={pill.href}
                to={pill.href}
                className="rounded-full border border-white/15 bg-white/[0.07] px-3.5 py-1.5 text-xs font-bold text-white/90 transition hover:border-customOrange hover:bg-customOrange/20 hover:text-white"
              >
                {pill.label}
              </Link>
            ))}
          </motion.div>

          {/* Sibling platforms of ecosystem */}
          <motion.div
            variants={{ hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0, transition: { duration: 0.45, delay: 0.06 } } }}
            className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2.5"
          >
            <span className="text-[11px] font-black tracking-wider text-white/45">
              {t('home.learningHero.ecosystemLabel')}
            </span>
            {ecosystem.map(({ key, label, href, Icon }) => (
              <a
                key={key}
                href={href}
                target="_blank"
                rel="noreferrer"
                className="group inline-flex items-center gap-1.5 text-xs font-bold text-white/75 hover:text-white transition"
              >
                <Icon size={14} className="text-sky group-hover:text-amber" aria-hidden />
                {label}
              </a>
            ))}
          </motion.div>

          {/* Unified Prominent Impact Metrics Row */}
          <motion.div
            variants={{ hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0, transition: { duration: 0.45, delay: 0.1 } } }}
            className="mt-10 flex flex-wrap items-stretch justify-start gap-x-7 gap-y-6 border-t border-white/[0.1] pt-8"
          >
            <HeroStat
              value={t('home.learningHero.stats.beneficiaries.value')}
              label={t('home.learningHero.stats.beneficiaries.label')}
            />
            <div aria-hidden className="hidden w-px self-stretch bg-white/15 sm:block" />
            <HeroStat
              value={t('home.learningHero.stats.campRegistrants.value')}
              label={t('home.learningHero.stats.campRegistrants.label')}
            />
            <div aria-hidden className="hidden w-px self-stretch bg-white/15 sm:block" />
            <HeroStat
              value={t('home.learningHero.stats.countries.value')}
              label={t('home.learningHero.stats.countries.label')}
            />
          </motion.div>
        </motion.div>

        {/* ── Secondary Column: Interactive Live Syllabus Preview Card ── */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 0.61, 0.36, 1], delay: 0.12 }}
          className="flex justify-center items-center"
        >
          <LiveSyllabusPreviewCard />
        </motion.div>
      </div>

      {/* Scroll cue */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-5 z-10 hidden justify-center lg:flex">
        <span className="animate-soft-float flex h-9 w-9 items-center justify-center text-white/45">
          <ChevronDown size={22} />
        </span>
      </div>

      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-l from-transparent via-customBlue/30 to-transparent"
      />
    </section>
  )
}
