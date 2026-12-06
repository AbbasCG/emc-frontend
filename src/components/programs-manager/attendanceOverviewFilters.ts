import type { OverviewFilters, OverviewProgram, ProgramKind } from '@/api/programsAttendanceOverviewApi'

/**
 * The overview filters live in the dashboard URL (shareable view):
 *   ?att_from=2026-12-01&att_to=2026-12-31&att_type=course&att_instructor=3&att_page=2&att_focus=pending
 * Prefixed so they never collide with anything else the dashboard page may put in its query.
 */
export const FILTER_KEYS = {
  from: 'att_from',
  to: 'att_to',
  type: 'att_type',
  instructor: 'att_instructor',
  page: 'att_page',
  focus: 'att_focus',
} as const

/** A totals tile narrows the list it sits above (within the loaded page). */
export type OverviewFocus = 'pending' | 'not_joined' | 'absences' | 'evaluations'

const FOCUS_VALUES: readonly OverviewFocus[] = ['pending', 'not_joined', 'absences', 'evaluations']

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/

/** A real calendar day in Y-m-d, else null (2026-02-31 is refused). */
export function validYmd(v: string | null): string | null {
  if (!v) return null
  const m = YMD.exec(v)
  if (!m) return null
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) ? v : null
}

function positiveInt(v: string | null): number | null {
  if (!v || !/^\d+$/.test(v)) return null
  const n = Number(v)
  return Number.isSafeInteger(n) && n > 0 ? n : null
}

export function filtersFromSearchParams(sp: URLSearchParams): OverviewFilters {
  let from = validYmd(sp.get(FILTER_KEYS.from))
  let to = validYmd(sp.get(FILTER_KEYS.to))
  // a reversed range is read the way it was meant
  if (from && to && from > to) [from, to] = [to, from]
  const type = sp.get(FILTER_KEYS.type)
  const programType: ProgramKind | null = type === 'workshop' || type === 'course' ? type : null

  return {
    from,
    to,
    programType,
    instructorId: positiveInt(sp.get(FILTER_KEYS.instructor)),
    page: positiveInt(sp.get(FILTER_KEYS.page)) ?? 1,
  }
}

export function focusFromSearchParams(sp: URLSearchParams): OverviewFocus | null {
  const v = sp.get(FILTER_KEYS.focus)
  return FOCUS_VALUES.find((f) => f === v) ?? null
}

/**
 * Writes the filters into a copy of `base` (other query keys are kept). Changing a filter resets the page
 * (the caller passes page 1) and the focus (a narrowed list of another period would be misleading).
 */
export function writeFiltersToSearchParams(base: URLSearchParams, filters: OverviewFilters, focus: OverviewFocus | null): URLSearchParams {
  const next = new URLSearchParams(base)
  const set = (key: string, value: string | null) => {
    if (value) next.set(key, value)
    else next.delete(key)
  }
  set(FILTER_KEYS.from, filters.from)
  set(FILTER_KEYS.to, filters.to)
  set(FILTER_KEYS.type, filters.programType)
  set(FILTER_KEYS.instructor, filters.instructorId !== null ? String(filters.instructorId) : null)
  set(FILTER_KEYS.page, filters.page > 1 ? String(filters.page) : null)
  set(FILTER_KEYS.focus, focus)
  return next
}

/**
 * A canonical string of ONLY the server filters (from/to/type/instructor/page). It does not change when `att_focus` or any
 * unrelated dashboard param changes, so the overview is fetched again only when the server question really changed.
 */
export function serverFiltersKey(sp: URLSearchParams): string {
  return writeFiltersToSearchParams(new URLSearchParams(), filtersFromSearchParams(sp), null).toString()
}

// ── period presets (Europe/Amsterdam calendar, ISO week starting Monday) ──────────

export type PeriodPreset = 'week' | 'month' | 'last30'

const amsterdamDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit' })

function todayInAmsterdam(now: Date): Date {
  const [y, m, d] = amsterdamDay.format(now).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

function toYmd(d: Date): string {
  return d.toISOString().slice(0, 10)
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000)
}

export function presetRange(preset: PeriodPreset, now: Date = new Date()): { from: string; to: string } {
  const today = todayInAmsterdam(now)
  if (preset === 'week') {
    const offset = (today.getUTCDay() + 6) % 7 // Monday = 0
    const monday = addDays(today, -offset)
    return { from: toYmd(monday), to: toYmd(addDays(monday, 6)) }
  }
  if (preset === 'month') {
    const first = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1))
    const last = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0))
    return { from: toYmd(first), to: toYmd(last) }
  }
  return { from: toYmd(addDays(today, -29)), to: toYmd(today) }
}

export function activePreset(filters: OverviewFilters, now: Date = new Date()): PeriodPreset | null {
  const presets: PeriodPreset[] = ['week', 'month', 'last30']
  return presets.find((p) => {
    const r = presetRange(p, now)
    return r.from === filters.from && r.to === filters.to
  }) ?? null
}

// ── focus (totals tiles) ───────────────────────────────────────────────────────

export function matchesFocus(p: OverviewProgram, focus: OverviewFocus | null): boolean {
  if (focus === null) return true
  if (focus === 'pending') return p.sheets_pending > 0
  if (focus === 'not_joined') return p.kind === 'workshop' && (p.not_joined ?? 0) > 0
  if (focus === 'absences') return p.kind === 'course' && p.meetings.some((m) => m.absent > 0)
  return p.evaluations.sent > 0
}

// ── links to the program details page ────────────────────────────────────────

export type DetailsTab = 'attendance' | 'evaluations'

/** `details_path` + the tab ProgramDetailsPage understands (+ `occurrence` to open one meeting's sheet). */
export function programDetailsHref(detailsPath: string, tab: DetailsTab, occurrenceId?: number): string {
  const q = new URLSearchParams({ tab })
  if (occurrenceId !== undefined) q.set('occurrence', String(occurrenceId))
  return `${detailsPath}?${q.toString()}`
}

// ── formatting (same conventions as the dashboard: Latin digits) ──────────────────

export function formatCount(n: number): string {
  return n.toLocaleString('en-US')
}

/** 1 decimal; null ("nothing to divide by") renders as «—», never as 0%. */
export function formatRate(n: number | null): string {
  return n === null ? '—' : `${n.toFixed(1)}%`
}
