import CoverImage from '@/components/ui/CoverImage'
import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { motion } from 'framer-motion'
import {
  ArrowLeft,
  BookOpen,
  ExternalLink,
  Languages,
  Mail,
  Phone,
  Presentation,
  Route,
  Sparkles,
  UserCircle,
} from 'lucide-react'
import { fetchInstructor, type InstructorProgram, type InstructorPublic } from '@/api/instructorsApi'
import { PublicPageHero } from '@/components/public'
import PublicSeo from '@/components/public/PublicSeo'
import { programPublicPath, learningPathPublicPath } from '@/utils/programLinks'
import { hasSplitCounts, isEnglishInstructor, programKind, programSection, specializationChip } from '@/utils/instructorTrack'

/* ── Helpers ───────────────────────────────────────────────────────── */

const fmt = (n: number) => new Intl.NumberFormat('en-US').format(n)

/** A count the server sent, else the length of the loaded list (an older server may send the list only). */
const countOr = (sent: number | undefined, fallback: number) => (typeof sent === 'number' && Number.isFinite(sent) && sent >= 0 ? sent : fallback)

/* ── Stat pill ─────────────────────────────────────────────────────── */

/** The stats grid has as many columns as tiles, so one or two tiles do not leave empty columns. */
const STAT_GRID: Record<number, string> = {
  1: 'grid-cols-1 sm:max-w-[14rem]',
  2: 'grid-cols-2 sm:max-w-md',
  3: 'grid-cols-3',
}

function StatPill({ icon: Icon, label, value, testId }: { icon: React.ElementType; label: string; value: string | number; testId?: string }) {
  return (
    <div data-testid={testId} className="flex flex-col items-center gap-1.5 rounded-2xl border border-deepBlue/[0.08] bg-white px-5 py-4 text-center shadow-emc ring-1 ring-line transition duration-300 ease-emc hover:-translate-y-0.5 hover:shadow-emc-md">
      <Icon className="h-5 w-5 text-customBlue" />
      <p className="font-latin text-[20px] font-black tabular-nums text-deepBlue" dir="ltr">{value}</p>
      {/* slate-600 on white at 12 px: AA contrast (the old slate-400 at 11 px was 2.6:1) */}
      <p className="text-[12px] font-bold text-slate-600">{label}</p>
    </div>
  )
}

/* ── Course item ───────────────────────────────────────────────────── */

function CourseItem({ course }: { course: InstructorProgram }) {
  // the same rule as its group: a program in «الورش» always opens /workshops/{slug}
  const section = programSection(course)
  return (
    <Link
      to={programPublicPath({ slug: course.slug, public_section: section })}
      className="group flex items-center justify-between gap-3 rounded-xl border border-deepBlue/[0.08] bg-deepBlue/[0.02] px-4 py-3 text-sm font-black text-deepBlue transition duration-300 ease-emc hover:border-customBlue/35 hover:bg-customBlue/[0.04]"
    >
      <div className="flex items-center gap-3 min-w-0">
        {course.image_url && (
          <CoverImage src={course.image_url} alt="" className="w-16 shrink-0 rounded-lg ring-1 ring-line" />
        )}
        <span className="line-clamp-2 leading-tight">{course.title}</span>
      </div>
      <ArrowLeft className="h-4 w-4 shrink-0 text-customOrange transition group-hover:text-customBlue" />
    </Link>
  )
}

/* ── Programs section («الدورات» / «الورش») ─────────────────────────── */

function ProgramsSection({ kind, items }: { kind: 'course' | 'workshop' | 'program'; items: InstructorProgram[] }) {
  const isWorkshop = kind === 'workshop'
  // 'program': an older server that does not say which program is a workshop, so they stay in one list
  const title = isWorkshop ? 'الورش' : kind === 'program' ? 'البرامج' : 'الدورات'
  const href = isWorkshop ? '/workshops' : '/courses'
  const Icon = isWorkshop ? Presentation : BookOpen

  return (
    <section
      aria-labelledby={`instructor-programs-${kind}`}
      data-testid={`programs-${kind}`}
      className="rounded-[1.35rem] border border-deepBlue/[0.08] bg-white p-6 text-right shadow-emc-lg ring-1 ring-line sm:p-8"
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h3 id={`instructor-programs-${kind}`} className="flex items-center gap-2 font-display text-[16px] font-black tracking-tight text-deepBlue">
          <Icon className={`h-5 w-5 ${isWorkshop ? 'text-accent-700' : 'text-customBlue'}`} aria-hidden />
          {title}
          {items.length > 0 && <span className="font-latin text-[13px] tabular-nums text-deepBlue/45">({fmt(items.length)})</span>}
        </h3>
        <Link
          to={href}
          className="inline-flex min-h-[44px] items-center gap-1 text-[12px] font-black text-customBlue hover:underline"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          {isWorkshop ? 'جميع الورش' : kind === 'program' ? 'تصفّح البرامج' : 'جميع الدورات'}
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-[13px] font-semibold text-slate-500">
          {isWorkshop ? 'لا توجد ورش منشورة حالياً لهذا المدرب.' : kind === 'program' ? 'لا توجد برامج منشورة حالياً لهذا المدرب.' : 'لا توجد دورات منشورة حالياً لهذا المدرب.'}
        </p>
      ) : (
        <ul className="space-y-2.5">
          {items.map((c) => (
            <li key={c.id}>
              <CourseItem course={c} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/* ── Learning path item ─────────────────────────────────────────────── */

function PathItem({ path }: { path: { id: number; slug: string; title: string } }) {
  return (
    <Link
      to={learningPathPublicPath(path)}
      className="group flex items-center justify-between gap-3 rounded-xl border border-customOrange/15 bg-customOrange/[0.04] px-4 py-3 text-sm font-black text-deepBlue transition duration-300 ease-emc hover:border-customOrange/40 hover:bg-customOrange/[0.08]"
    >
      <div className="flex items-center gap-2 min-w-0">
        <Route className="h-3.5 w-3.5 shrink-0 text-accent-700" />
        <span className="line-clamp-1">{path.title}</span>
      </div>
      <ArrowLeft className="h-4 w-4 shrink-0 text-accent-700 opacity-50 transition group-hover:opacity-100" />
    </Link>
  )
}

/* ── Page ──────────────────────────────────────────────────────────── */

export default function InstructorDetail() {
  const { slug } = useParams<{ slug: string }>()
  const { pathname } = useLocation()
  const [ins,     setIns]     = useState<InstructorPublic | null>(null)
  // Seeded exactly as the old mount-time effect left it: a missing slug resolves straight
  // to the invalid-link message instead of loading.
  const [loading, setLoading] = useState(Boolean(slug))
  const [err,     setErr]     = useState(slug ? '' : 'رابط المدرب غير صحيح.')

  // Same handling during render when the route slug disappears (react.dev "adjusting state
  // when a prop changes"). A slug change to another instructor keeps the previous
  // behaviour: only the effect below re-runs, the flags stay as they are.
  const [seenSlug, setSeenSlug] = useState(slug)
  if (seenSlug !== slug) {
    setSeenSlug(slug)
    if (!slug) {
      setErr('رابط المدرب غير صحيح.')
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!slug) return
    let alive = true
    fetchInstructor(slug)
      .then((row) => {
        if (!alive) return
        if (row) setIns(row)
        else setErr('المدرب غير موجود.')
      })
      .catch(() => { if (alive) setErr('تعذر تحميل بيانات المدرب.') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [slug])

  // Generic title before the data arrives (or on error); the instructor's name once loaded.
  const seo = (
    <PublicSeo
      title={ins?.name ?? 'ملف المدرب'}
      description={
        ins
          ? `تعرّف على ${ins.name}${isEnglishInstructor(ins) ? '، مدرب في المعهد الإنجليزي لدى EMC' : ' ضمن مدربي EMC'}: نبذة تعريفية والدورات والورش والمسارات التي يقدّمها.`
          : 'ملف مدرب ضمن مدربي EMC: نبذة تعريفية والدورات والورش والمسارات التي يقدّمها.'
      }
      path={pathname}
    />
  )

  /* ── Loading ── */
  if (loading) {
    return (
      <main className="min-h-[50vh] bg-emcBg px-4 pb-20 pt-28">
        {seo}
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="emc-skeleton h-44 rounded-3xl ring-1 ring-deepBlue/[0.06]" />
          <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
            <div className="emc-skeleton h-64 rounded-3xl ring-1 ring-deepBlue/[0.06]" />
            <div className="emc-skeleton h-64 rounded-3xl ring-1 ring-deepBlue/[0.06]" />
          </div>
        </div>
      </main>
    )
  }

  /* ── Error / not found ── */
  if (err || !ins) {
    return (
      <main className="bg-emcBg px-4 pb-20 pt-28 text-right" dir="rtl">
        {seo}
        <div className="mx-auto max-w-xl">
          <div className="flex flex-col items-center justify-center rounded-3xl border border-orange-200 bg-orange-50 py-16 text-center shadow-emc">
            <UserCircle className="mb-4 h-14 w-14 text-accent-700/40" />
            <p className="font-display text-[18px] font-black tracking-tight text-deepBlue">
              {err || 'المدرب غير موجود'}
            </p>
            <p className="mt-2 text-[13px] text-slate-500">
              تأكد من الرابط أو ابحث في قائمة المدربين
            </p>
          </div>
          <Link
            to="/instructors"
            className="mt-6 inline-flex items-center gap-2 font-black text-customBlue hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            العودة لقائمة المدربين
          </Link>
        </div>
      </main>
    )
  }

  const programs      = ins.courses ?? []
  const courseItems   = programs.filter((p) => programKind(p) === 'course')
  const workshopItems = programs.filter((p) => programKind(p) === 'workshop')
  const learningPaths = ins.learning_paths ?? []
  // the title or the department in free text: shown only when it is a real specialization
  const specialization = specializationChip(ins)
  const english = isEnglishInstructor(ins)
  // the current shape splits courses and workshops; an older server counted the workshops inside courses_count and sent no kind
  const split = hasSplitCounts(ins)
  // courses_count no longer includes workshops: every «has programs» check adds the three
  const coursesN   = countOr(ins.courses_count, split ? courseItems.length : programs.length)
  const workshopsN = split ? countOr(ins.workshops_count, workshopItems.length) : 0
  const pathsN     = countOr(ins.learning_paths_count, learningPaths.length)
  // the section the closing CTA sends to: the one this instructor delivers most in
  const ctaSection = workshopsN > coursesN ? 'workshops' : 'courses'
  const showContact  = ins.show_contact === true && (ins.email || ins.phone)

  return (
    <main className="bg-emcBg pt-20" dir="rtl">
      {seo}
      <PublicPageHero
        eyebrow="ملف المدرب"
        badge={english ? 'مدرب المعهد الإنجليزي' : undefined}
        badgeIcon={english ? <Languages className="h-3.5 w-3.5" aria-hidden /> : undefined}
        title={ins.name}
        subtitle={ins.title ?? 'مدرب ضمن منظومة EMC'}
        breadcrumbs={[
          { label: 'الرئيسية', href: '/' },
          { label: 'المدربون', href: '/instructors' },
          { label: ins.name },
        ]}
      />

      <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">

        {/* ── Stats strip ──────────────────────────────────────────── */}
        {coursesN + workshopsN + pathsN > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className={`mb-8 grid gap-3 ${STAT_GRID[[coursesN, workshopsN, pathsN].filter((v) => v > 0).length] ?? 'grid-cols-3'}`}
            data-testid="instructor-stats"
          >
            {coursesN > 0 && <StatPill testId="tile-courses" icon={BookOpen} label={split ? 'دورة' : 'برنامج'} value={fmt(coursesN)} />}
            {workshopsN > 0 && <StatPill testId="tile-workshops" icon={Presentation} label="ورشة" value={fmt(workshopsN)} />}
            {pathsN > 0 && <StatPill testId="tile-paths" icon={Route} label="مسار" value={fmt(pathsN)} />}
          </motion.div>
        )}

        <div className="grid gap-8 lg:grid-cols-[220px_1fr]">

          {/* ── Avatar sidebar ──────────────────────────────────────── */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col gap-4"
          >
            <div className="overflow-hidden rounded-[1.35rem] border border-deepBlue/[0.08] bg-white p-4 shadow-emc-lg ring-1 ring-line">
              <div className="aspect-square overflow-hidden rounded-2xl bg-gradient-to-br from-deepBlue/10 to-customBlue/15 ring-1 ring-deepBlue/[0.06]">
                {ins.image_url ? (
                  <img src={ins.image_url} alt={ins.name} className="h-full w-full object-cover" />
                ) : (
                  <div className="emc-depth flex h-full w-full items-center justify-center font-display text-[56px] font-black text-white">
                    {ins.name.charAt(0)}
                  </div>
                )}
              </div>
              {specialization && (
                <div className="mt-4 flex items-center justify-center gap-1.5 rounded-xl bg-customOrange/10 px-3 py-2">
                  <Sparkles className="h-3.5 w-3.5 text-accent-700" />
                  <p className="text-center text-[12px] font-black text-accent-700">{specialization}</p>
                </div>
              )}
            </div>

            {/* Contact only shown when backend allows it */}
            {showContact && (
              <div className="rounded-[1.35rem] border border-deepBlue/[0.08] bg-white p-4 shadow-emc ring-1 ring-line">
                <p className="mb-3 text-[11px] font-black uppercase tracking-widest text-deepBlue/40">تواصل</p>
                {ins.email && (
                  <a
                    href={`mailto:${ins.email}`}
                    className="flex items-center gap-2 rounded-xl border border-slate-100 px-3 py-2.5 text-[12px] font-semibold text-deepBlue transition duration-300 ease-emc hover:border-customBlue/30 hover:text-customBlue"
                    dir="ltr"
                  >
                    <Mail className="h-4 w-4 shrink-0 text-customBlue" />
                    {ins.email}
                  </a>
                )}
                {ins.phone && (
                  <a
                    href={`tel:${ins.phone}`}
                    className="mt-2 flex items-center gap-2 rounded-xl border border-slate-100 px-3 py-2.5 text-[12px] font-semibold text-deepBlue transition duration-300 ease-emc hover:border-customBlue/30 hover:text-customBlue"
                    dir="ltr"
                  >
                    <Phone className="h-4 w-4 shrink-0 text-accent-700" />
                    {ins.phone}
                  </a>
                )}
              </div>
            )}
          </motion.div>

          {/* ── Main content ────────────────────────────────────────── */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.06 }}
            className="space-y-6"
          >

            {/* Bio card */}
            <div className="rounded-[1.35rem] border border-deepBlue/[0.08] bg-white p-8 text-right shadow-emc-lg ring-1 ring-line">
              <h2 className="flex items-center gap-2 font-display text-[18px] font-black tracking-tight text-deepBlue">
                <UserCircle className="h-5 w-5 text-customBlue" />
                نبذة تعريفية
              </h2>
              <span className="mt-3 block h-1 w-12 rounded-full bg-customOrange" />
              {ins.bio ? (
                <p className="mt-5 whitespace-pre-line text-[14px] font-medium leading-9 text-deepBlue/75">
                  {ins.bio}
                </p>
              ) : (
                <p className="mt-5 text-[14px] text-slate-400 italic">لم تُضاف نبذة تفصيلية بعد.</p>
              )}
            </div>

            {/* Programs, grouped by kind (the same /courses vs /workshops rule as the counts) */}
            {split ? (
              <>
                {/* an empty section is shown only when the other one is empty too (each with its own empty text) */}
                {(courseItems.length > 0 || workshopItems.length === 0) && <ProgramsSection kind="course" items={courseItems} />}
                {(workshopItems.length > 0 || courseItems.length === 0) && <ProgramsSection kind="workshop" items={workshopItems} />}
              </>
            ) : (
              <ProgramsSection kind="program" items={programs} />
            )}

            {/* Related learning paths */}
            {learningPaths.length > 0 && (
              <div className="rounded-[1.35rem] border border-deepBlue/[0.08] bg-white p-8 text-right shadow-emc-lg ring-1 ring-line">
                <h3 className="mb-5 flex items-center gap-2 font-display text-[16px] font-black tracking-tight text-deepBlue">
                  <Route className="h-5 w-5 text-accent-700" />
                  مسارات تعليمية
                </h3>
                <ul className="space-y-2.5">
                  {learningPaths.map((p) => (
                    <li key={p.id}>
                      <PathItem path={p} />
                    </li>
                  ))}
                </ul>
              </div>
            )}

          </motion.div>
        </div>

        {/* Closing CTA: the section this instructor delivers most in, then back to the list */}
        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 rounded-[1.35rem] bg-deepBlue p-6 text-right text-white shadow-emc-lg sm:p-8">
          <div>
            <p className="font-display text-[18px] font-black">
              {ctaSection === 'workshops' ? 'احجز مقعدك في ورشة قادمة' : 'ابدأ دورة مع مدربي EMC'}
            </p>
            <p className="mt-1 text-[13px] font-medium text-white/75">
              {ctaSection === 'workshops' ? 'ورش مباشرة قصيرة، ومنها ما هو مجاني.' : 'دورات مباشرة تبني المهارة خطوة بخطوة.'}
            </p>
          </div>
          <Link
            to={ctaSection === 'workshops' ? '/workshops' : '/courses'}
            data-testid="instructor-cta"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-customOrange px-6 text-[13px] font-black text-white transition hover:brightness-105"
          >
            {ctaSection === 'workshops' ? 'تصفّح الورش' : 'تصفّح الدورات'}
            <ArrowLeft className="h-4 w-4" aria-hidden />
          </Link>
        </div>

        {/* Back link */}
        <div className="mt-6 text-right">
          <Link
            to="/instructors"
            className="inline-flex items-center gap-2 rounded-2xl border border-deepBlue/10 bg-white px-5 py-3 text-[13px] font-black text-deepBlue shadow-emc transition duration-300 ease-emc hover:border-customBlue/30 hover:shadow-emc-md hover:text-customBlue"
          >
            <ArrowLeft className="h-4 w-4" />
            العودة لقائمة المدربين
          </Link>
        </div>
      </section>
    </main>
  )
}
