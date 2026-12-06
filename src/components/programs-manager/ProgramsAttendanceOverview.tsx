import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { AlertTriangle, CalendarRange, ChevronLeft, ChevronRight, ClipboardCheck, RefreshCw, X } from 'lucide-react'
import {
  fetchProgramsAttendanceOverview,
  isOverviewForbidden,
  type OverviewFilters,
  type OverviewMeeting,
  type OverviewProgram,
  type ProgramKind,
  type ProgramsAttendanceOverview as OverviewData,
} from '@/api/programsAttendanceOverviewApi'
import { formatAmsterdamDMY } from '@/utils/amsterdamTime'
import { formatInZone } from '@/utils/userTimezone'
import {
  activePreset,
  filtersFromSearchParams,
  formatCount,
  formatRate,
  presetRange,
  programDetailsHref,
  resolveListFocus,
  matchesFocus,
  type ListFocus,
  serverFiltersKey,
  writeFiltersToSearchParams,
  type OverviewFocus,
  type PeriodPreset,
} from './attendanceOverviewFilters'

/** A response plus the focus it was REQUESTED with (the URL may already ask for another one while it loads). */
type ShownView = { data: OverviewData; requestedFocus: OverviewFocus | null }

type LoadResult =
  | { key: string; kind: 'ok'; view: ShownView }
  | { key: string; kind: 'error' }
  | { key: string; kind: 'forbidden' }

const PRESETS: { key: PeriodPreset; label: string }[] = [
  { key: 'week', label: 'هذا الأسبوع' },
  { key: 'month', label: 'هذا الشهر' },
  { key: 'last30', label: 'آخر 30 يومًا' },
]

const TYPES: { key: ProgramKind | null; label: string }[] = [
  { key: null, label: 'الكل' },
  { key: 'workshop', label: 'ورش' },
  { key: 'course', label: 'دورات' },
]

const FOCUS_LABELS: Record<OverviewFocus, string> = {
  pending: 'برامج فيها كشوف بانتظار الحفظ',
  not_joined: 'ورش فيها مشاركون لم ينضموا',
  absences: 'دورات فيها غياب',
  evaluations: 'برامج أُرسلت لها تقييمات',
  upcoming: 'برامج لها لقاء قادم',
}

const LIST_ID = 'programs-attendance-list'

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue'

/** Router `state` every details link of the table carries (the dashboard puts its own URL there for «العودة إلى اللوحة»). */
const LinkStateContext = createContext<unknown>(undefined)

export type ProgramsAttendanceOverviewProps = {
  /**
   * Inside the programs manager dashboard: the period / type / instructor controls live in the dashboard's own filter bar (the SAME URL
   * keys), so they are not repeated here; the focus tiles and the pagination stay.
   */
  embedded?: boolean
  /** The viewer's IANA zone: sent as `tz` (from/to = local days in it) and used to show the program dates. Absent = Amsterdam, as before. */
  tz?: string | null
  /** Every good answer, so the dashboard can reuse the instructor list and the programs of the page on screen. */
  onData?: (data: OverviewData) => void
  /** Router `state` for the details links (back navigation to the dashboard URL). */
  linkState?: unknown
  /** Dashboard only: a «الأداء» button per program that opens it in «الأداء والتسويق». */
  onShowPerformance?: (courseId: number) => void
}

/**
 * «الحضور والتقييم» on the programs manager dashboard: totals, filters (in the URL) and one row per program.
 * Every number opens the program details page on the matching tab; the totals tiles narrow the list.
 * A caller without access (403) never sees the section.
 */
export default function ProgramsAttendanceOverview({ embedded = false, tz = null, onData, linkState, onShowPerformance }: ProgramsAttendanceOverviewProps = {}) {
  const [searchParams, setSearchParams] = useSearchParams()
  // the fetch depends on this stable key of the server filters (focus included); an unrelated dashboard param never refetches
  const filterKey = serverFiltersKey(searchParams)
  const filters = useMemo(() => filtersFromSearchParams(new URLSearchParams(filterKey)), [filterKey])
  const focus = filters.focus
  const [attempt, setAttempt] = useState(0)
  const requestKey = `${filterKey}|${tz ?? ''}#${attempt}`
  const onDataRef = useRef(onData)
  useEffect(() => { onDataRef.current = onData }, [onData])

  const [result, setResult] = useState<LoadResult | null>(null)
  // the last good answer stays on screen while the next one loads (no skeleton flash on every filter change)
  const [shown, setShown] = useState<ShownView | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  // setSearchParams changes identity with every URL change; the fetch effect reads it through a ref so it stays keyed on filterKey
  const setParamsRef = useRef(setSearchParams)
  useEffect(() => { setParamsRef.current = setSearchParams }, [setSearchParams])

  useEffect(() => {
    // stale-response guard: a newer request key runs this cleanup first, so an older answer that arrives late never
    // reaches setResult/setShown (and `result` is keyed by request as well)
    let alive = true
    fetchProgramsAttendanceOverview(filters, tz).then(
      (data) => {
        if (!alive) return
        // a page past the end (shared link, fewer programs now): go to the last valid page once. The target is always
        // <= last_page and pages only go down, so this cannot loop.
        if (filters.page > data.pagination.last_page) {
          const lastPage = data.pagination.last_page
          setParamsRef.current((prev) => writeFiltersToSearchParams(prev, { ...filters, page: lastPage }), { replace: true })
          return
        }
        const view: ShownView = { data, requestedFocus: filters.focus }
        setResult({ key: requestKey, kind: 'ok', view })
        setShown(view)
        onDataRef.current?.(data)
      },
      (err: unknown) => {
        if (alive) setResult({ key: requestKey, kind: isOverviewForbidden(err) ? 'forbidden' : 'error' })
      },
    )
    return () => { alive = false }
  }, [filters, requestKey, tz])

  const update = useCallback(
    (next: Partial<OverviewFilters>) => {
      // a new question starts on page 1; the focus stays (the server applies it to the new period too)
      setSearchParams((prev) => writeFiltersToSearchParams(prev, { ...filters, page: 1, ...next }), { replace: true })
    },
    [filters, setSearchParams],
  )

  const setFocus = useCallback(
    (next: OverviewFocus | null) => {
      // the server narrows the whole list (all pages): a focus change fetches again from page 1
      setSearchParams((prev) => writeFiltersToSearchParams(prev, { ...filters, focus: next, page: 1 }), { replace: true })
      listRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    },
    [filters, setSearchParams],
  )

  const current = result?.key === requestKey ? result : null
  if (current?.kind === 'forbidden' || (result?.kind === 'forbidden' && shown === null)) return null

  const loading = current === null
  const failed = current?.kind === 'error'
  const view = current?.kind === 'ok' ? current.view : shown
  const data = view?.data ?? null

  return (
    <section
      aria-labelledby="programs-attendance-title"
      data-testid="programs-attendance-overview"
      className="rounded-2xl border border-navy/6 bg-white p-4 shadow-[0_1px_3px_rgba(12,42,75,0.06),0_8px_24px_-8px_rgba(12,42,75,0.08)] sm:p-5"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-customBlue">الحضور والتقييم</p>
          <h2 id="programs-attendance-title" className="mt-1 text-base font-black text-navy">
            هل حضر المشاركون؟ وهل قيّموا البرامج؟
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setAttempt((a) => a + 1)}
          disabled={loading}
          className={`inline-flex items-center gap-1.5 rounded-lg border border-navy/10 px-3 py-1.5 text-[11px] font-black text-navy/75 transition hover:bg-slate-50 disabled:opacity-60 ${focusRing}`}
        >
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} aria-hidden /> تحديث
        </button>
      </div>

      {embedded ? null : <FilterBar filters={filters} instructors={data?.instructors ?? []} onChange={update} />}

      {failed ? (
        <ErrorState onRetry={() => setAttempt((a) => a + 1)} />
      ) : data === null ? (
        <OverviewSkeleton />
      ) : (
        <div className={`space-y-5 transition-opacity ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
          <TotalsTiles data={data} focus={focus} onFocus={setFocus} />
          <div ref={listRef} id={LIST_ID} className="scroll-mt-4">
            {loading ? (
              <p role="status" data-testid="overview-loading" className="mb-2 inline-flex items-center gap-1.5 text-[11px] font-bold text-navy/60">
                <RefreshCw size={11} className="animate-spin" aria-hidden /> جارٍ التحميل…
              </p>
            ) : null}
            <LinkStateContext.Provider value={linkState}>
              <ProgramList data={data} tz={tz} onShowPerformance={onShowPerformance} listFocus={resolveListFocus(data.filters.focus, view?.requestedFocus ?? null)} onClearFocus={() => setFocus(null)} />
            </LinkStateContext.Provider>
            {data.pagination.last_page > 1 || filters.page > 1 ? (
              // the pager works from the REQUESTED page (URL), not the response on screen: a slow answer never makes
              // «التالي» ask for the same page twice; both buttons wait while a page is loading
              <Pagination
                page={filters.page}
                lastPage={data.pagination.last_page}
                total={data.pagination.total}
                pending={loading}
                onPage={(page) => setSearchParams((prev) => writeFiltersToSearchParams(prev, { ...filters, page }), { replace: false })}
              />
            ) : null}
          </div>
        </div>
      )}
    </section>
  )
}

// ── filters ─────────────────────────────────────────────────────────────────────

function FilterBar({
  filters,
  instructors,
  onChange,
}: {
  filters: OverviewFilters
  instructors: { id: number; name: string }[]
  onChange: (next: Partial<OverviewFilters>) => void
}) {
  const preset = activePreset(filters)
  const hasFilters = filters.from !== null || filters.to !== null || filters.programType !== null || filters.instructorId !== null
  // a selected instructor that is not in this answer (e.g. shared link) stays selectable
  const options = filters.instructorId !== null && !instructors.some((i) => i.id === filters.instructorId)
    ? [...instructors, { id: filters.instructorId, name: `مدرب #${filters.instructorId}` }]
    : instructors

  const chip = (active: boolean) =>
    `h-9 rounded-lg px-3 text-[11px] font-black transition ${focusRing} ${
      active ? 'bg-navy text-white' : 'border border-navy/10 bg-white text-navy/70 hover:bg-slate-50'
    }`

  return (
    <div className="mb-5 space-y-3 rounded-xl border border-navy/6 bg-slate-50/70 p-3" role="group" aria-label="فلاتر الحضور والتقييم">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="فترة سريعة">
          <CalendarRange size={14} className="text-navy/40" aria-hidden />
          {PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={preset === p.key}
              onClick={() => onChange(presetRange(p.key))}
              className={chip(preset === p.key)}
            >
              {p.label}
            </button>
          ))}
        </div>
        <label className="flex flex-col gap-1 text-[10px] font-black text-navy/55">
          من
          <input
            type="date"
            value={filters.from ?? ''}
            max={filters.to ?? undefined}
            onChange={(e) => onChange({ from: e.target.value || null })}
            className={`h-9 rounded-lg border border-navy/12 bg-white px-2 text-[12px] font-bold text-navy ${focusRing}`}
          />
        </label>
        <label className="flex flex-col gap-1 text-[10px] font-black text-navy/55">
          إلى
          <input
            type="date"
            value={filters.to ?? ''}
            min={filters.from ?? undefined}
            onChange={(e) => onChange({ to: e.target.value || null })}
            className={`h-9 rounded-lg border border-navy/12 bg-white px-2 text-[12px] font-bold text-navy ${focusRing}`}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="نوع البرنامج">
          {TYPES.map((t) => (
            <button
              key={t.label}
              type="button"
              aria-pressed={filters.programType === t.key}
              onClick={() => onChange({ programType: t.key })}
              className={chip(filters.programType === t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <label className="flex min-w-[12rem] flex-col gap-1 text-[10px] font-black text-navy/55">
          المدرب
          <select
            value={filters.instructorId ?? ''}
            onChange={(e) => onChange({ instructorId: e.target.value ? Number(e.target.value) : null })}
            className={`h-9 rounded-lg border border-navy/12 bg-white px-2 text-[12px] font-bold text-navy ${focusRing}`}
          >
            <option value="">كل المدربين</option>
            {options.map((i) => (
              <option key={i.id} value={i.id}>{i.name}</option>
            ))}
          </select>
        </label>
        {hasFilters ? (
          <button
            type="button"
            onClick={() => onChange({ from: null, to: null, programType: null, instructorId: null })}
            className={`inline-flex h-9 items-center gap-1 rounded-lg px-3 text-[11px] font-black text-customBlue hover:underline ${focusRing}`}
          >
            <X size={12} aria-hidden /> مسح الفلاتر
          </button>
        ) : null}
      </div>
    </div>
  )
}

// ── totals ──────────────────────────────────────────────────────────────────────

function Tile({
  label,
  value,
  hint,
  tone = 'neutral',
  active = false,
  onClick,
  testId,
}: {
  label: string
  value: string
  hint: string
  tone?: 'neutral' | 'good' | 'warn' | 'bad'
  active?: boolean
  onClick: () => void
  testId: string
}) {
  const toneCls =
    tone === 'good' ? 'text-emerald-700'
    : tone === 'warn' ? 'text-amber-700'
    : tone === 'bad' ? 'text-rose-700'
    : 'text-navy'
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={active}
      onClick={onClick}
      className={`flex min-h-[5.5rem] flex-col items-start justify-between rounded-xl border p-3 text-right transition hover:-translate-y-0.5 hover:shadow-sm ${focusRing} ${
        active ? 'border-customBlue bg-customBlue/5' : 'border-navy/8 bg-white'
      }`}
    >
      <span className="text-[11px] font-black text-navy/55">{label}</span>
      <span className={`mt-1 text-xl font-black tabular-nums ${toneCls}`}>{value}</span>
      <span className="mt-1 text-[10px] font-medium text-navy/45">{hint}</span>
    </button>
  )
}

function TotalsTiles({ data, focus, onFocus }: { data: OverviewData; focus: OverviewFocus | null; onFocus: (f: OverviewFocus | null) => void }) {
  const t = data.totals
  const toggle = (f: OverviewFocus) => onFocus(focus === f ? null : f)
  return (
    <div className="space-y-3">
      <p className="text-[11px] font-bold text-navy/55">
        {formatCount(t.programs)} برنامج في هذه الفترة
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6" role="group" aria-label="مؤشرات الحضور">
        <Tile testId="tile-registered" label="المسجلون" value={formatCount(t.registered)} hint="عرض البرامج" onClick={() => onFocus(null)} />
        <Tile testId="tile-present" label="الحاضرون" value={formatCount(t.present)} hint="عرض البرامج" tone="good" onClick={() => onFocus(null)} />
        <Tile testId="tile-rate" label="نسبة الحضور" value={formatRate(t.attendance_rate)} hint="عرض البرامج" onClick={() => onFocus(null)} />
        <Tile
          testId="tile-not-joined"
          label="لم ينضم (ورش)"
          value={formatCount(t.workshops_not_joined)}
          hint="الورش المعنية"
          tone={t.workshops_not_joined > 0 ? 'warn' : 'neutral'}
          active={focus === 'not_joined'}
          onClick={() => toggle('not_joined')}
        />
        <Tile
          testId="tile-absences"
          label="الغياب (دورات)"
          value={formatCount(t.absences)}
          hint="الدورات المعنية"
          tone={t.absences > 0 ? 'bad' : 'neutral'}
          active={focus === 'absences'}
          onClick={() => toggle('absences')}
        />
        <Tile
          testId="tile-pending"
          label="كشوف بانتظار الحفظ"
          value={formatCount(t.sheets_pending)}
          hint="ما يحتاج متابعة"
          tone={t.sheets_pending > 0 ? 'warn' : 'neutral'}
          active={focus === 'pending'}
          onClick={() => toggle('pending')}
        />
      </div>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="مؤشرات التقييم">
        <Tile testId="tile-eval-sent" label="تقييمات أُرسلت" value={formatCount(t.evaluations_sent)} hint="البرامج المعنية" active={focus === 'evaluations'} onClick={() => toggle('evaluations')} />
        <Tile testId="tile-eval-answered" label="تقييمات أُجيبت" value={formatCount(t.evaluations_answered)} hint="البرامج المعنية" tone="good" active={focus === 'evaluations'} onClick={() => toggle('evaluations')} />
        <Tile testId="tile-eval-rate" label="نسبة الاستجابة" value={formatRate(t.response_rate)} hint="البرامج المعنية" active={focus === 'evaluations'} onClick={() => toggle('evaluations')} />
      </div>
    </div>
  )
}

// ── list ────────────────────────────────────────────────────────────────────────

function NumberLink({ to, children, label, className = '' }: { to: string; children: ReactNode; label: string; className?: string }) {
  const linkState = useContext(LinkStateContext)
  return (
    <Link
      to={to}
      state={linkState}
      aria-label={label}
      className={`inline-flex min-h-[2rem] items-center rounded-md px-1.5 font-black tabular-nums text-navy underline-offset-4 hover:bg-customBlue/8 hover:text-customBlue hover:underline ${focusRing} ${className}`}
    >
      {children}
    </Link>
  )
}

function KindBadge({ kind }: { kind: ProgramKind }) {
  return kind === 'workshop'
    ? <span className="rounded-full bg-customOrange/12 px-2 py-0.5 text-[10px] font-black text-amber-800">ورشة</span>
    : <span className="rounded-full bg-customBlue/10 px-2 py-0.5 text-[10px] font-black text-customBlue">دورة</span>
}

function PendingBadge() {
  return <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-900">بانتظار الحفظ</span>
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * When the program runs. In the viewer's zone (dashboard) the first start also carries its clock time (24h), so a late-evening
 * Amsterdam meeting reads as the next day's «01:30» in Riyadh: «الجمعة 11 ديسمبر 2026 · 01:30», then «– <last day>» when it spans days.
 * A single meeting, or a program whose last meeting ends within 24 h of the first start, also shows the end time:
 * «… · 22:00–23:00» on the same local day, «… · 23:30 – الجمعة 00:30» across local midnight. Without an end timestamp: the start only.
 * Without a zone: the Amsterdam days, as before.
 */
function programWhen(p: OverviewProgram, tz: string | null): string {
  if (tz !== null) {
    const single = p.meetings.length === 1
    const endIso = p.last_ends_at ?? (single ? p.meetings[0].ends_at : null)
    const s = p.first_starts_at ? formatInZone(p.first_starts_at, tz) : null
    const e = endIso ? formatInZone(endIso, tz) : null
    if (!s) return e ? `${e.dayName} ${e.dateLabel}` : '—'
    const start = `${s.dayName} ${s.dateLabel} · ${s.startLabel}`
    if (!e || !p.first_starts_at || !endIso) return start
    const spanMs = new Date(endIso).getTime() - new Date(p.first_starts_at).getTime()
    if (spanMs < 0) return start
    if (single || spanMs <= DAY_MS) {
      // one sitting: give its end time; across local midnight the end names its day («– الجمعة 00:30»)
      if (e.dateKey === s.dateKey) return `${start}–${e.startLabel}`
      return spanMs <= DAY_MS ? `${start} – ${e.dayName} ${e.startLabel}` : `${start} – ${e.dayName} ${e.dateLabel} · ${e.startLabel}`
    }
    return e.dateKey !== s.dateKey ? `${start} – ${e.dayName} ${e.dateLabel}` : start
  }
  const start = formatAmsterdamDMY(p.first_starts_at)
  const end = formatAmsterdamDMY(p.last_ends_at)
  return start === end || end === '—' ? start : `${start} – ${end}`
}

function MeetingChip({ meeting, detailsPath }: { meeting: OverviewMeeting; detailsPath: string }) {
  const linkState = useContext(LinkStateContext)
  const cancelled = meeting.status === 'cancelled'
  const total = meeting.present + meeting.absent + meeting.unmarked
  const pct = (n: number) => (total > 0 ? `${(n / total) * 100}%` : '0%')
  const label = cancelled
    ? `اللقاء ${meeting.sequence}: ملغى`
    : `اللقاء ${meeting.sequence}: حاضر ${meeting.present}، غائب ${meeting.absent}، غير محدد ${meeting.unmarked}${meeting.awaiting_save ? '، بانتظار الحفظ' : ''}`
  return (
    <li>
      <Link
        to={programDetailsHref(detailsPath, 'attendance', meeting.occurrence_id)}
        state={linkState}
        aria-label={label}
        title={label}
        data-testid={`meeting-${meeting.occurrence_id}`}
        className={`flex w-[4.25rem] flex-col gap-1 rounded-lg border px-1.5 py-1 transition hover:shadow-sm ${focusRing} ${
          meeting.awaiting_save ? 'border-amber-300 bg-amber-50' : 'border-navy/8 bg-white'
        } ${cancelled ? 'opacity-50' : ''}`}
      >
        <span className="flex items-center justify-between text-[10px] font-black text-navy/60">
          <span className={cancelled ? 'line-through' : ''}>ل{meeting.sequence}</span>
          <span className={`tabular-nums ${meeting.absent > 0 ? 'text-rose-700' : 'text-navy/40'}`}>{cancelled ? '—' : `غ ${meeting.absent}`}</span>
        </span>
        <span className="flex h-1.5 overflow-hidden rounded-full bg-navy/8" aria-hidden>
          <span className="bg-emerald-500" style={{ width: pct(meeting.present) }} />
          <span className="bg-rose-500" style={{ width: pct(meeting.absent) }} />
          <span className="bg-slate-300" style={{ width: pct(meeting.unmarked) }} />
        </span>
      </Link>
    </li>
  )
}

function AttendanceDetail({ p }: { p: OverviewProgram }) {
  if (p.kind === 'workshop') {
    return (
      <span className="inline-flex items-center gap-1 text-[12px]">
        <span className="text-navy/55">{p.ended ? 'لم ينضم' : 'لم ينضم بعد'}</span>
        <NumberLink to={programDetailsHref(p.details_path, 'attendance')} label={`${p.ended ? 'لم ينضم' : 'لم ينضم بعد'}: ${p.not_joined ?? 0} — ${p.title}`} className={(p.not_joined ?? 0) > 0 ? 'text-amber-700' : ''}>
          {formatCount(p.not_joined ?? 0)}
        </NumberLink>
      </span>
    )
  }
  if (p.meetings.length === 0) return <span className="text-[11px] text-navy/45">لا لقاءات</span>
  return (
    <ul className="flex flex-wrap gap-1" aria-label={`لقاءات ${p.title}`}>
      {p.meetings.map((m) => <MeetingChip key={m.occurrence_id} meeting={m} detailsPath={p.details_path} />)}
    </ul>
  )
}

function EvaluationNumbers({ p }: { p: OverviewProgram }) {
  const href = programDetailsHref(p.details_path, 'evaluations')
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 text-[12px]">
      <NumberLink to={href} label={`تقييمات أُرسلت: ${p.evaluations.sent} — ${p.title}`}>{formatCount(p.evaluations.sent)}</NumberLink>
      <span className="text-navy/35">/</span>
      <NumberLink to={href} label={`تقييمات أُجيبت: ${p.evaluations.answered} — ${p.title}`}>{formatCount(p.evaluations.answered)}</NumberLink>
      <NumberLink to={href} label={`نسبة الاستجابة: ${formatRate(p.evaluations.response_rate)} — ${p.title}`} className="text-navy/60">
        ({formatRate(p.evaluations.response_rate)})
      </NumberLink>
    </span>
  )
}

/**
 * The label and the empty state follow the focus of the response on screen: narrowed by the server (all pages, echoed in
 * `filters.focus`), or — when an older backend ignored the focus — narrowed here on the loaded page only. The totals above
 * never follow it.
 */
function PerformanceButton({ p, onShow }: { p: OverviewProgram; onShow: (courseId: number) => void }) {
  return (
    <button
      type="button"
      onClick={() => onShow(p.course_id)}
      aria-label={`الأداء — ${p.title}`}
      data-testid={`perf-open-${p.course_id}`}
      className={`inline-flex min-h-[2rem] items-center rounded-md px-1.5 text-[11px] font-black text-customBlue hover:underline ${focusRing}`}
    >
      الأداء
    </button>
  )
}

function ProgramList({
  data,
  tz,
  listFocus,
  onClearFocus,
  onShowPerformance,
}: {
  data: OverviewData
  tz: string | null
  listFocus: ListFocus | null
  onClearFocus: () => void
  onShowPerformance?: (courseId: number) => void
}) {
  const linkState = useContext(LinkStateContext)
  const pageOnly = listFocus?.scope === 'page'
  const programs = listFocus !== null && pageOnly ? data.programs.filter((p) => matchesFocus(p, listFocus.focus)) : data.programs

  return (
    <div className="space-y-3">
      {listFocus !== null ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-customBlue/6 px-3 py-2 text-[11px] font-bold text-navy/75" role="status">
          <span data-testid="overview-focus-label">يعرض: {FOCUS_LABELS[listFocus.focus]}{pageOnly ? ' (ضمن هذه الصفحة)' : ''}</span>
          <button type="button" onClick={onClearFocus} className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-black text-customBlue hover:underline ${focusRing}`}>
            <X size={11} aria-hidden /> عرض الكل
          </button>
        </div>
      ) : null}

      {programs.length === 0 && listFocus !== null && !pageOnly ? (
        <EmptyState message="لا برامج تطابق هذا المؤشر في هذه الفترة" hint="اعرض كل البرامج أو غيّر الفترة." />
      ) : programs.length === 0 && pageOnly && data.programs.length > 0 ? (
        <EmptyState message="لا برامج تطابق هذا المؤشر في هذه الصفحة" hint="جرّب الصفحة التالية أو اعرض كل البرامج." />
      ) : programs.length === 0 ? (
        <EmptyState message="لا توجد برامج في هذه الفترة" hint="غيّر الفترة أو نوع البرنامج أو المدرب لعرض نتائج أخرى." />
      ) : (
        <>
          {/* desktop / wide tablet: table */}
          <div className="hidden overflow-x-auto lg:block" data-testid="overview-table">
            <table className="w-full min-w-[56rem] text-right text-[12px]">
              <caption className="sr-only">حضور البرامج وتقييماتها</caption>
              <thead>
                <tr className="border-b border-navy/8 text-[10px] font-black text-navy/50">
                  <th scope="col" className="py-2 pe-3 font-black">البرنامج</th>
                  <th scope="col" className="px-2 py-2 font-black">المسجلون</th>
                  <th scope="col" className="px-2 py-2 font-black">الحاضرون</th>
                  <th scope="col" className="px-2 py-2 font-black">نسبة الحضور</th>
                  <th scope="col" className="px-2 py-2 font-black">لم ينضم / الغياب لكل لقاء</th>
                  <th scope="col" className="px-2 py-2 font-black">بانتظار الحفظ</th>
                  <th scope="col" className="px-2 py-2 font-black">التقييم (أُرسل / أُجيب)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy/6">
                {programs.map((p) => {
                  const att = programDetailsHref(p.details_path, 'attendance')
                  return (
                    <tr key={p.course_id} data-testid={`program-row-${p.course_id}`} className="align-middle">
                      <td className="py-3 pe-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <KindBadge kind={p.kind} />
                          <Link to={att} state={linkState} className={`font-black text-navy hover:text-customBlue hover:underline ${focusRing}`}>{p.title}</Link>
                        </div>
                        <p className="mt-1 text-[10px] text-navy/50">
                          {programWhen(p, tz)}{p.instructor ? ` · ${p.instructor.name}` : ' · بلا مدرب'}
                        </p>
                        {onShowPerformance ? <PerformanceButton p={p} onShow={onShowPerformance} /> : null}
                      </td>
                      <td className="px-2 py-3"><NumberLink to={att} label={`المسجلون: ${p.registered} — ${p.title}`}>{formatCount(p.registered)}</NumberLink></td>
                      <td className="px-2 py-3"><NumberLink to={att} label={`الحاضرون: ${p.present} — ${p.title}`}>{formatCount(p.present)}</NumberLink></td>
                      <td className="px-2 py-3"><NumberLink to={att} label={`نسبة الحضور: ${formatRate(p.attendance_rate)} — ${p.title}`}>{formatRate(p.attendance_rate)}</NumberLink></td>
                      <td className="px-2 py-3"><AttendanceDetail p={p} /></td>
                      <td className="px-2 py-3">
                        {p.sheets_pending > 0 ? (
                          <span className="inline-flex items-center gap-1">
                            <PendingBadge />
                            <NumberLink to={att} label={`كشوف بانتظار الحفظ: ${p.sheets_pending} — ${p.title}`}>{formatCount(p.sheets_pending)}</NumberLink>
                          </span>
                        ) : <span className="text-navy/35">—</span>}
                      </td>
                      <td className="px-2 py-3"><EvaluationNumbers p={p} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* mobile / tablet: cards */}
          <ul className="grid gap-3 sm:grid-cols-2 lg:hidden" data-testid="overview-cards">
            {programs.map((p) => {
              const att = programDetailsHref(p.details_path, 'attendance')
              return (
                <li key={p.course_id} data-testid={`program-card-${p.course_id}`} className="rounded-xl border border-navy/8 p-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <KindBadge kind={p.kind} />
                    {p.sheets_pending > 0 ? <PendingBadge /> : null}
                  </div>
                  <Link to={att} state={linkState} className={`mt-1.5 block text-[13px] font-black text-navy hover:text-customBlue ${focusRing}`}>{p.title}</Link>
                  <p className="mt-0.5 text-[10px] text-navy/50">
                    {programWhen(p, tz)}{p.instructor ? ` · ${p.instructor.name}` : ' · بلا مدرب'}
                  </p>
                  {onShowPerformance ? <PerformanceButton p={p} onShow={onShowPerformance} /> : null}
                  <dl className="mt-3 grid grid-cols-3 gap-1 text-center">
                    <div className="rounded-lg bg-slate-50 py-1.5">
                      <dt className="text-[10px] font-bold text-navy/50">المسجلون</dt>
                      <dd><NumberLink to={att} label={`المسجلون: ${p.registered} — ${p.title}`}>{formatCount(p.registered)}</NumberLink></dd>
                    </div>
                    <div className="rounded-lg bg-slate-50 py-1.5">
                      <dt className="text-[10px] font-bold text-navy/50">الحاضرون</dt>
                      <dd><NumberLink to={att} label={`الحاضرون: ${p.present} — ${p.title}`}>{formatCount(p.present)}</NumberLink></dd>
                    </div>
                    <div className="rounded-lg bg-slate-50 py-1.5">
                      <dt className="text-[10px] font-bold text-navy/50">النسبة</dt>
                      <dd><NumberLink to={att} label={`نسبة الحضور: ${formatRate(p.attendance_rate)} — ${p.title}`}>{formatRate(p.attendance_rate)}</NumberLink></dd>
                    </div>
                  </dl>
                  <div className="mt-3"><AttendanceDetail p={p} /></div>
                  <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-navy/6 pt-2 text-[11px]">
                    <span className="font-bold text-navy/55">التقييم:</span>
                    <EvaluationNumbers p={p} />
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}

function Pagination({ page, lastPage, total, pending, onPage }: { page: number; lastPage: number; total: number; pending: boolean; onPage: (p: number) => void }) {
  const btn = `inline-flex h-9 items-center gap-1 rounded-lg border border-navy/10 px-3 text-[11px] font-black text-navy/75 hover:bg-slate-50 disabled:opacity-40 ${focusRing}`
  return (
    <nav aria-label="صفحات البرامج" className="mt-4 flex flex-wrap items-center justify-between gap-2">
      <button type="button" className={btn} disabled={pending || page <= 1} onClick={() => onPage(page - 1)}>
        <ChevronRight size={13} aria-hidden /> السابق
      </button>
      <span className="text-[11px] font-bold text-navy/55">
        صفحة {formatCount(page)} من {formatCount(lastPage)} · {formatCount(total)} برنامج{pending ? ' · جارٍ التحميل…' : ''}
      </span>
      <button type="button" className={btn} disabled={pending || page >= lastPage} onClick={() => onPage(page + 1)}>
        التالي <ChevronLeft size={13} aria-hidden />
      </button>
    </nav>
  )
}

// ── states ──────────────────────────────────────────────────────────────────────

function EmptyState({ message, hint }: { message: string; hint: string }) {
  return (
    <div className="rounded-xl border border-dashed border-navy/12 bg-slate-50/80 px-5 py-8 text-center">
      <ClipboardCheck size={22} className="mx-auto text-navy/30" aria-hidden />
      <p className="mt-2 text-sm font-black text-navy/75">{message}</p>
      <p className="mx-auto mt-1 max-w-sm text-[12px] font-medium text-navy/50">{hint}</p>
    </div>
  )
}

function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-rose-200 bg-rose-50/70 px-5 py-8 text-center">
      <AlertTriangle size={22} className="text-rose-500" aria-hidden />
      <p className="text-[13px] font-bold text-rose-900">تعذّر تحميل بيانات الحضور والتقييم.</p>
      <button type="button" onClick={onRetry} className={`inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-[11px] font-black text-white hover:bg-rose-700 ${focusRing}`}>
        <RefreshCw size={12} aria-hidden /> إعادة المحاولة
      </button>
    </div>
  )
}

function OverviewSkeleton() {
  return (
    <div role="status" aria-label="جارٍ تحميل بيانات الحضور والتقييم" className="animate-pulse space-y-3" data-testid="overview-skeleton">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-[5.5rem] rounded-xl bg-navy/8" />)}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-[5.5rem] rounded-xl bg-navy/8" />)}
      </div>
      {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-16 rounded-xl bg-navy/6" />)}
    </div>
  )
}
