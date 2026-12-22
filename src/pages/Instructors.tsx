import { useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { motion } from 'framer-motion'
import {
  ArrowLeft,
  BookOpen,
  GraduationCap,
  Languages,
  Presentation,
  Route,
  Search,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { fetchAllInstructors, type InstructorPublic } from '@/api/instructorsApi'
import { CTASection, PublicPageHero } from '@/components/public'
import PublicSeo from '@/components/public/PublicSeo'
import EnglishInstituteBadge from '@/components/instructors/EnglishInstituteBadge'
import { staggerContainer, staggerItem } from '@/utils/motion'
import {
  INSTRUCTOR_TRACKS,
  deliveredCounts,
  isEnglishInstructor,
  matchesTrack,
  parseInstructorTrack,
  specializationChip,
  type InstructorTrack,
} from '@/utils/instructorTrack'

/* ── Helpers ───────────────────────────────────────────────────────── */

const fmt = (n: number) => new Intl.NumberFormat('en-US').format(n)

/** Returns a valid route segment (id or slug), or null if neither is usable. */
function getDetailPath(ins: InstructorPublic): string | null {
  if (ins.slug && ins.slug.trim() !== '') return `/instructors/${ins.slug}`
  if (ins.id > 0) return `/instructors/${ins.id}`
  return null
}

const TRACK_LABEL: Record<InstructorTrack, string> = {
  all: 'الكل',
  english: 'مدربو المعهد الإنجليزي',
  general: 'باقي المدربين',
}

/** Below `sm` (a 390 px phone) the three tabs share the width with these shorter labels, so nothing overflows. */
const TRACK_SHORT_LABEL: Record<InstructorTrack, string> = {
  all: 'الكل',
  english: 'الإنجليزي',
  general: 'الآخرون',
}

const EMPTY_TEXT: Record<InstructorTrack, { title: string; body: string }> = {
  all: {
    title: 'لا يوجد مدربون متاحون حالياً',
    body: 'نضيف مدربين جدداً باستمرار؛ تصفّح البرامج المتاحة الآن.',
  },
  english: {
    title: 'لا يوجد مدربون في المعهد الإنجليزي حالياً',
    body: 'تابع برامج اللغة الإنجليزية على صفحة الدورات، أو اطّلع على باقي المدربين.',
  },
  general: {
    title: 'لا يوجد مدربون آخرون حالياً',
    body: 'اطّلع على مدربي المعهد الإنجليزي أو تصفّح البرامج المتاحة.',
  },
}

function matchesSearch(r: InstructorPublic, q: string): boolean {
  if (!q) return true
  const chip = specializationChip(r) ?? ''

  return [r.name, r.title ?? '', chip].some((t) => t.toLowerCase().includes(q))
}

/* ── Instructor card ───────────────────────────────────────────────── */

type HeadingTag = 'h3' | 'h4'

function CardBody({ ins, linked, heading: Heading }: { ins: InstructorPublic; linked: boolean; heading: HeadingTag }) {
  const chip = specializationChip(ins)
  const english = isEnglishInstructor(ins)
  // courses_count no longer includes workshops: «has programs» is courses + workshops + paths
  const { split, courses, workshops, paths } = deliveredCounts(ins)
  const nothingYet = courses === 0 && workshops === 0 && paths === 0

  return (
    <>
      <div className="relative flex items-start gap-4 p-5 pb-3 sm:p-6 sm:pb-4">
        <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-deepBlue/10 to-customBlue/15 shadow-inner ring-1 ring-deepBlue/[0.08] sm:h-20 sm:w-20">
          {ins.image_url ? (
            <img
              src={ins.image_url}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-500 motion-safe:group-hover:scale-105"
            />
          ) : (
            <div aria-hidden className="emc-depth flex h-full w-full items-center justify-center font-display text-[26px] font-black text-white">
              {ins.name.charAt(0)}
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 pt-0.5">
          <Heading className="font-display text-[16px] font-black leading-tight tracking-tight text-deepBlue">{ins.name}</Heading>
          {ins.title && <p className="mt-1 text-[12px] font-black text-customBlue">{ins.title}</p>}
          {(english || chip) && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {english && <EnglishInstituteBadge />}
              {chip && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-customOrange/10 px-2 py-1 text-[11px] font-black text-accent-700">
                  <Sparkles className="h-3 w-3" aria-hidden />
                  {chip}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {ins.bio && (
        <p className="line-clamp-2 px-5 pb-3 text-[13px] font-medium leading-relaxed text-deepBlue/65 sm:px-6">{ins.bio}</p>
      )}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-deepBlue/[0.06] px-5 py-4 sm:px-6">
        <ul className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] font-black text-deepBlue/70" aria-label="برامج المدرب المنشورة">
          {courses > 0 && (
            <li className="flex items-center gap-1" data-testid="count-courses">
              <BookOpen className="h-3.5 w-3.5 text-customBlue" aria-hidden />
              <span className="font-latin tabular-nums">{fmt(courses)}</span> {split ? 'دورة' : 'برنامج'}
            </li>
          )}
          {workshops > 0 && (
            <li className="flex items-center gap-1" data-testid="count-workshops">
              <Presentation className="h-3.5 w-3.5 text-accent-700" aria-hidden />
              <span className="font-latin tabular-nums">{fmt(workshops)}</span> ورشة
            </li>
          )}
          {paths > 0 && (
            <li className="flex items-center gap-1" data-testid="count-paths">
              <Route className="h-3.5 w-3.5 text-deepBlue/60" aria-hidden />
              <span className="font-latin tabular-nums">{fmt(paths)}</span> مسار
            </li>
          )}
          {nothingYet && (
            <li className="flex items-center gap-1" data-testid="count-none">
              <GraduationCap className="h-3.5 w-3.5 text-customBlue" aria-hidden />
              مدرب معتمد
            </li>
          )}
        </ul>

        {linked ? (
          <span aria-hidden className="inline-flex items-center gap-1.5 text-[12px] font-black text-customBlue transition-all group-hover:gap-2">
            عرض الملف
            <ArrowLeft className="h-3.5 w-3.5" />
          </span>
        ) : (
          <span className="text-[12px] font-semibold text-slate-400">مدرب EMC</span>
        )}
      </div>
    </>
  )
}

const CARD_CLASS =
  'group relative flex h-full min-h-[44px] flex-col overflow-hidden rounded-[1.4rem] border border-deepBlue/[0.08] bg-white text-right shadow-emc-md ring-1 ring-line transition-all duration-300 ease-emc'

function InstructorCard({ ins, heading }: { ins: InstructorPublic; heading: HeadingTag }) {
  const detailPath = getDetailPath(ins)

  return (
    <motion.li variants={staggerItem} className="list-none" data-testid="instructor-card">
      {detailPath ? (
        // the whole card is one link (one tab stop, one large target); its text names the instructor, badge and counts
        <Link
          to={detailPath}
          className={`${CARD_CLASS} hover:border-customBlue/25 hover:shadow-emc-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-customBlue/30 motion-safe:hover:-translate-y-1`}
        >
          <CardBody ins={ins} linked heading={heading} />
        </Link>
      ) : (
        <article className={CARD_CLASS}>
          <CardBody ins={ins} linked={false} heading={heading} />
        </article>
      )}
    </motion.li>
  )
}

function CardGrid({ rows, label, heading = 'h3' }: { rows: InstructorPublic[]; label: string; heading?: HeadingTag }) {
  return (
    <motion.ul
      aria-label={label}
      className="grid gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3"
      variants={staggerContainer}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.05 }}
    >
      {rows.map((ins) => (
        <InstructorCard key={ins.id} ins={ins} heading={heading} />
      ))}
    </motion.ul>
  )
}

function GroupSection({ id, title, rows, english = false }: { id: string; title: string; rows: InstructorPublic[]; english?: boolean }) {
  return (
    <section aria-labelledby={`instructors-group-${id}`} data-testid={`group-${id}`}>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-right">
        <h3 id={`instructors-group-${id}`} className="flex items-center gap-2 font-display text-[18px] font-black text-deepBlue">
          {english && <Languages className="h-5 w-5 text-emerald-700" aria-hidden />}
          {title}
        </h3>
        <span className="font-latin text-[13px] font-black tabular-nums text-deepBlue/50">({fmt(rows.length)})</span>
      </div>
      <CardGrid rows={rows} label={title} heading="h4" />
    </section>
  )
}

/* ── Facts row ─────────────────────────────────────────────────────── */

type Fact = { key: string; icon: LucideIcon; value: number; label: string }

function FactsRow({ facts }: { facts: Fact[] }) {
  const shown = facts.filter((f) => f.value > 0)
  if (shown.length === 0) return null

  return (
    <section aria-label="مدربونا بالأرقام" className="relative z-[1] -mt-8 px-4 sm:px-6 lg:px-8">
      <dl className="mx-auto grid max-w-5xl grid-cols-2 gap-3 rounded-[1.4rem] border border-deepBlue/[0.08] bg-white p-3 shadow-emc-lg ring-1 ring-line sm:gap-4 sm:p-4 md:grid-cols-4">
        {shown.map((f) => (
          <div key={f.key} className="flex items-center gap-3 rounded-2xl bg-deepBlue/[0.03] px-3 py-3 sm:px-4" data-testid={`fact-${f.key}`}>
            <f.icon className="h-5 w-5 shrink-0 text-customBlue" aria-hidden />
            <div className="flex min-w-0 flex-col-reverse text-right">
              <dt className="mt-1 text-[11px] font-bold leading-snug text-deepBlue/60">{f.label}</dt>
              <dd className="font-latin text-[20px] font-black leading-none tabular-nums text-deepBlue">{fmt(f.value)}</dd>
            </div>
          </div>
        ))}
      </dl>
    </section>
  )
}

/* ── Page ──────────────────────────────────────────────────────────── */

export default function Instructors() {
  const [rows,    setRows]    = useState<InstructorPublic[]>([])
  const [loading, setLoading] = useState(true)
  const [err,     setErr]     = useState('')
  const [search,  setSearch]  = useState('')
  const [partial, setPartial] = useState(false)
  const [params, setParams] = useSearchParams()
  const rawTrack = params.get('track')
  const requestedTrack = parseInstructorTrack(rawTrack)
  // an older server sends no is_english_instructor: the track is UNKNOWN (the admin page's rule), so there are no tabs, no English
  // group and no English facts tile, only one plain list
  const trackKnown = useMemo(() => rows.some((r) => r.is_english_instructor != null), [rows])
  const track: InstructorTrack = trackKnown ? requestedTrack : 'all'

  // an unknown ?track= is rewritten to what is shown («الكل» drops it), replacing the history entry
  useEffect(() => {
    if (rawTrack !== null && rawTrack !== (requestedTrack === 'all' ? null : requestedTrack)) {
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev)
          if (requestedTrack === 'all') p.delete('track')
          else p.set('track', requestedTrack)
          return p
        },
        { replace: true },
      )
    }
  }, [rawTrack, requestedTrack, setParams])

  useEffect(() => {
    let alive = true
    fetchAllInstructors()
      .then((dir) => {
        if (!alive) return
        setRows(dir.rows)
        setPartial(dir.partial)
      })
      .catch(() => { if (alive) setErr('تعذر تحميل قائمة المدربين.') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [])

  /** The chosen track lives in `?track=` (english | general; «الكل» drops it) so it can be linked and survives a reload. */
  function selectTrack(next: InstructorTrack) {
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev)
        if (next === 'all') p.delete('track')
        else p.set('track', next)
        return p
      },
      { replace: true },
    )
  }

  function onTabKey(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    // from the key's own tab, not the rendered `track`: two quick presses arrive before the re-render and would lose a step
    const i = Math.max(0, INSTRUCTOR_TRACKS.indexOf(parseInstructorTrack(e.currentTarget.dataset.track)))
    const total = INSTRUCTOR_TRACKS.length
    // RTL: the left arrow moves forward
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? total - 1 : (i + (e.key === 'ArrowLeft' ? 1 : -1) + total) % total
    selectTrack(INSTRUCTOR_TRACKS[next])
    document.getElementById(`instructors-track-${INSTRUCTOR_TRACKS[next]}`)?.focus()
  }

  const q = search.trim().toLowerCase()
  const searched = useMemo(() => rows.filter((r) => matchesSearch(r, q)), [rows, q])
  // the tab counts follow the search, so a match in the other track is visible from here
  const counts = useMemo(
    () => ({
      all: searched.length,
      english: searched.filter(isEnglishInstructor).length,
      general: searched.filter((r) => !isEnglishInstructor(r)).length,
    }),
    [searched],
  )
  const visible = useMemo(() => searched.filter((r) => matchesTrack(r, track)), [searched, track])
  const englishRows = visible.filter(isEnglishInstructor)
  const generalRows = visible.filter((r) => !isEnglishInstructor(r))

  // computed from what was loaded, never estimated; a zero tile is hidden. The counts are PUBLISHED programs (upcoming ones included),
  // so the labels never say «قدّمها» (delivered)
  const facts = useMemo<Fact[]>(() => {
    const sum = rows.reduce(
      (a, r) => {
        const c = deliveredCounts(r)
        return { courses: a.courses + c.courses, workshops: a.workshops + c.workshops, split: a.split && c.split }
      },
      { courses: 0, workshops: 0, split: true },
    )
    return [
      { key: 'instructors', icon: Users, value: rows.length, label: 'مدرب ومدربة' },
      // an older server's courses_count includes the workshops: then it is one «برنامج» total
      { key: 'courses', icon: BookOpen, value: sum.courses, label: sum.split ? 'دورة منشورة' : 'برنامج منشور' },
      { key: 'workshops', icon: Presentation, value: sum.workshops, label: 'ورشة على المنصة' },
      // hidden (0) while the track is unknown
      { key: 'english', icon: Languages, value: trackKnown ? rows.filter(isEnglishInstructor).length : 0, label: 'مدرب في المعهد الإنجليزي' },
    ]
  }, [rows, trackKnown])

  // an empty directory is empty for every track: the general text, not «no English instructors»
  const empty = EMPTY_TEXT[rows.length === 0 ? 'all' : track]
  const ready = !loading && rows.length > 0
  const tabs = ready && trackKnown

  return (
    <main className="bg-emcBg pt-20">
      <PublicSeo
        title="تعرّف على مدربينا"
        description="تعرّف على مدربي EMC: ممارسون يقدّمون دورات وورشاً مباشرة، ومنهم مدربو المعهد الإنجليزي. لكل مدرب ملف عام يعرض الدورات والورش والمسارات التي يقدّمها."
        path="/instructors"
      />
      <PublicPageHero
        eyebrow="مدربو EMC"
        title="تعرّف على مدربينا"
        subtitle="ممارسون يقدّمون دورات وورشاً مباشرة بخبرة من الميدان، ولكل مدرب ملف عام يعرض دوراته وورشه ومساراته المنشورة على المنصة."
        breadcrumbs={[
          { label: 'الرئيسية', href: '/' },
          { label: 'المدربون' },
        ]}
        primaryAction={{ label: 'تصفّح البرامج', href: '/courses' }}
        secondaryAction={{ label: 'الورش المجانية', href: '/workshops' }}
      />

      {/* totals of a partly loaded list would be too low: the facts show only for the whole directory */}
      {!loading && !err && !partial && <FactsRow facts={facts} />}

      <section className="px-4 py-12 sm:px-6 sm:py-14 lg:px-8" aria-labelledby="instructors-catalog-title">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-2xl text-right">
            <h2 id="instructors-catalog-title" className="font-display text-[22px] font-black tracking-tight text-deepBlue sm:text-[26px]">
              اختر مدربك
            </h2>
            <p className="mt-2 text-[14px] font-medium leading-7 text-deepBlue/65">
              افتح ملف أي مدرب لتقرأ نبذته وترى الدورات والورش التي يقدّمها، ثم انضم إلى برنامجه القادم.
            </p>
          </div>

          {ready && (
            <div className="mt-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              {tabs ? (
              <div
                role="tablist"
                aria-label="أقسام المدربين"
                data-testid="instructors-track-tablist"
                className="grid w-full grid-cols-3 gap-1 rounded-2xl bg-white p-1 shadow-emc ring-1 ring-line sm:flex sm:w-auto"
              >
                {INSTRUCTOR_TRACKS.map((t) => (
                  <button
                    key={t}
                    id={`instructors-track-${t}`}
                    type="button"
                    role="tab"
                    aria-selected={track === t}
                    aria-controls="instructors-track-panel"
                    tabIndex={track === t ? 0 : -1}
                    onClick={() => selectTrack(t)}
                    onKeyDown={onTabKey}
                    data-testid={`track-tab-${t}`}
                    data-track={t}
                    className={`inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl px-1.5 text-[13px] font-black transition focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/50 sm:gap-1.5 sm:px-3 lg:px-4 ${
                      track === t ? 'bg-deepBlue text-white shadow' : 'text-deepBlue/70 hover:bg-deepBlue/[0.04]'
                    }`}
                  >
                    {t === 'english' && <Languages className="hidden h-4 w-4 sm:block" aria-hidden />}
                    {/* display:none drops the other label from the accessible name as well */}
                    <span className="sm:hidden" data-testid={`track-short-${t}`}>{TRACK_SHORT_LABEL[t]}</span>
                    <span className="hidden sm:inline">{TRACK_LABEL[t]}</span>
                    <span className={`font-latin rounded-full px-1.5 py-0.5 sm:px-2 text-[11px] tabular-nums ${track === t ? 'bg-white/20' : 'bg-deepBlue/[0.06]'}`}>
                      {fmt(counts[t])}
                    </span>
                  </button>
                ))}
              </div>
              ) : null}

              <div className="relative w-full lg:max-w-sm" dir="rtl">
                <label htmlFor="instructors-search" className="sr-only">
                  ابحث عن مدرب
                </label>
                <Search className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
                <input
                  id="instructors-search"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ابحث باسم المدرب أو مسمّاه..."
                  className="emc-focus-ring h-11 w-full rounded-2xl border border-deepBlue/10 bg-white pr-10 pl-4 text-[14px] font-semibold text-deepBlue shadow-emc outline-none transition placeholder:text-slate-400 focus:border-customBlue focus:ring-4 focus:ring-customBlue/10"
                />
              </div>
            </div>
          )}

          {partial && (
            <p role="status" data-testid="instructors-partial" className="mt-6 rounded-xl bg-sky-50 px-4 py-3 text-right text-[13px] font-bold text-sky-900 ring-1 ring-sky-100">
              تعذّر تحميل بعض المدربين، فقد لا تكون القائمة كاملة. حدّث الصفحة بعد قليل لرؤية الجميع.
            </p>
          )}

          {err && (
            <p role="alert" className="mt-6 rounded-xl bg-orange-50 px-4 py-3 text-right text-sm font-bold text-accent-700 ring-1 ring-orange-100">
              {err}
            </p>
          )}

          <div
            id="instructors-track-panel"
            {...(tabs ? { role: 'tabpanel', 'aria-labelledby': `instructors-track-${track}` } : {})}
            className="mt-8"
          >
            {loading ? (
              <div className="grid gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3" aria-busy="true" aria-label="جارٍ تحميل المدربين">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="emc-skeleton h-56 rounded-[1.4rem] ring-1 ring-deepBlue/[0.06]" />
                ))}
              </div>
            ) : visible.length === 0 ? (
              !err && (
                <div
                  className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-deepBlue/10 bg-white px-6 py-16 text-center shadow-emc"
                  data-testid="instructors-empty"
                >
                  <GraduationCap className="mb-4 h-12 w-12 text-deepBlue/15" aria-hidden />
                  <p className="font-display font-black tracking-tight text-deepBlue">
                    {q ? 'لا نتائج مطابقة للبحث في هذا القسم' : empty.title}
                  </p>
                  <p className="mt-2 max-w-md text-[13px] font-medium leading-6 text-deepBlue/60">
                    {q ? 'جرّب اسماً آخر أو امسح البحث.' : empty.body}
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    {q && (
                      <button
                        type="button"
                        onClick={() => setSearch('')}
                        className="min-h-[44px] rounded-xl border border-customBlue/25 px-5 text-[13px] font-black text-customBlue transition hover:bg-customBlue/[0.06]"
                      >
                        مسح البحث
                      </button>
                    )}
                    {!q && track !== 'all' && rows.length > 0 && (
                      <button
                        type="button"
                        onClick={() => selectTrack(track === 'english' ? 'general' : 'english')}
                        className="min-h-[44px] rounded-xl border border-customBlue/25 px-5 text-[13px] font-black text-customBlue transition hover:bg-customBlue/[0.06]"
                      >
                        {track === 'english' ? 'عرض باقي المدربين' : 'عرض مدربي المعهد الإنجليزي'}
                      </button>
                    )}
                    <Link
                      to="/courses"
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-customBlue px-5 text-[13px] font-black text-white transition hover:opacity-90"
                    >
                      تصفّح البرامج
                      <ArrowLeft className="h-4 w-4" aria-hidden />
                    </Link>
                  </div>
                </div>
              )
            ) : track === 'all' && englishRows.length > 0 ? (
              // «الكل»: the English-institute instructors first, under their own heading
              <div className="space-y-10">
                <GroupSection id="english" title="مدربو المعهد الإنجليزي" rows={englishRows} english />
                {generalRows.length > 0 && <GroupSection id="general" title="باقي المدربين" rows={generalRows} />}
              </div>
            ) : (
              <CardGrid rows={visible} label={TRACK_LABEL[track]} />
            )}
          </div>
        </div>
      </section>

      <CTASection
        title="تعلّم من مدرب يعرف الميدان"
        description="اختر دورة تبني بها مهارة كاملة، أو ابدأ بورشة مجانية قصيرة مع أحد مدربينا."
        primaryLabel="تصفّح البرامج"
        primaryHref="/courses"
        secondaryLabel="الورش المجانية"
        secondaryHref="/workshops"
      />
    </main>
  )
}
