import { overviewFocus, type OverviewFilters, type OverviewFocus, type OverviewProgram, type ProgramKind } from '@/api/programsAttendanceOverviewApi'

export type { OverviewFocus } from '@/api/programsAttendanceOverviewApi'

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
    // a totals tile narrows the list on the SERVER (all pages); unknown values are dropped
    focus: overviewFocus(sp.get(FILTER_KEYS.focus)),
    page: positiveInt(sp.get(FILTER_KEYS.page)) ?? 1,
  }
}

/** Writes the filters (focus included) into a copy of `base`; other query keys are kept. */
export function writeFiltersToSearchParams(base: URLSearchParams, filters: OverviewFilters): URLSearchParams {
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
  set(FILTER_KEYS.focus, filters.focus)
  return next
}

/**
 * A canonical string of ONLY the server filters (from/to/type/instructor/focus/page). An unrelated dashboard param never
 * changes it, so the overview is fetched again only when the server question really changed.
 */
export function serverFiltersKey(sp: URLSearchParams): string {
  return writeFiltersToSearchParams(new URLSearchParams(), filtersFromSearchParams(sp)).toString()
}

// ── period presets (a calendar in one zone — Europe/Amsterdam by default — ISO week starting Monday) ──────────

export type PeriodPreset = 'week' | 'month' | 'last30'

const DEFAULT_PRESET_ZONE = 'Europe/Amsterdam'

/** Today's calendar day in `timezone` (an invalid zone falls back to Amsterdam), as a UTC-midnight Date for day arithmetic. */
function todayIn(now: Date, timezone: string): Date {
  let fmt: Intl.DateTimeFormat
  try {
    fmt = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' })
  } catch {
    fmt = new Intl.DateTimeFormat('en-CA', { timeZone: DEFAULT_PRESET_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
  }
  const [y, m, d] = fmt.format(now).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

function toYmd(d: Date): string {
  return d.toISOString().slice(0, 10)
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000)
}

/** The preset's days on the calendar of `timezone` (the dashboard passes the viewer zone; the default stays Amsterdam). */
export function presetRange(preset: PeriodPreset, now: Date = new Date(), timezone: string = DEFAULT_PRESET_ZONE): { from: string; to: string } {
  const today = todayIn(now, timezone)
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

export function activePreset(filters: OverviewFilters, now: Date = new Date(), timezone: string = DEFAULT_PRESET_ZONE): PeriodPreset | null {
  const presets: PeriodPreset[] = ['week', 'month', 'last30']
  return presets.find((p) => {
    const r = presetRange(p, now, timezone)
    return r.from === filters.from && r.to === filters.to
  }) ?? null
}

// ── focus of the list on screen ────────────────────────────────────────────────

/**
 * Which focus the list on screen really has:
 * - `server`: the response echoes `filters.focus` → the server narrowed every page; the list is shown as it came.
 * - `page`: the URL asked for a focus but the echo is null (an older backend ignored it) → narrow the loaded page only.
 * `requested` is the focus the shown response was REQUESTED with (not the URL now), so a focus still loading never
 * labels the previous list.
 */
export type ListFocus = { focus: OverviewFocus; scope: 'server' | 'page' }

export function resolveListFocus(echo: OverviewFocus | null, requested: OverviewFocus | null): ListFocus | null {
  if (echo !== null) return { focus: echo, scope: 'server' }
  if (requested !== null) return { focus: requested, scope: 'page' }
  return null
}

/** Fallback only (scope `page`): the client-side narrowing used before the server applied the focus. */
export function matchesFocus(p: OverviewProgram, focus: OverviewFocus): boolean {
  if (focus === 'pending') return p.sheets_pending > 0
  if (focus === 'not_joined') return p.kind === 'workshop' && (p.not_joined ?? 0) > 0
  if (focus === 'absences') return p.kind === 'course' && p.meetings.some((m) => m.absent > 0)
  if (focus === 'upcoming') return !p.ended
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
