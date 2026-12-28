import { amsterdamWallClockParts, amsterdamWallClockToUtc, formatAmsterdamTime24 } from '@/utils/amsterdamTime'
import { isOneSessionWorkshop } from '@/utils/courseDuration'
import { ARABIC_GREGORIAN_LOCALE, SCHEDULE_TIMEZONE } from '@/utils/userTimezone'

/**
 * The ONE timing answer of a program (course / workshop / learning path) on the frontend: upcoming, live, ended or unscheduled, plus
 * the instants cards, badges, tabs, counters and detail pages show. Mirrors the backend (App\Support\ProgramScheduleStatus).
 *
 * Source
 *   1. the server's schedule fields (`schedule_status`, `schedule_starts_at`, `schedule_ends_at`, `next_meeting_*`,
 *      `schedule_time_known`): the instants are kept and the status is re-evaluated against the browser clock, so a page left open
 *      flips at the start and at the end without a reload;
 *   2. an older API without them: the row's own start/end date + time read as Europe/Amsterdam wall time (never UTC midnight).
 *
 * Rules (the same as the server)
 *   - before the first start: upcoming; from the first start until the LAST end: live (between meetings too); from the end: ended
 *     (end exclusive: a 19:00–21:00 workshop is live at 19:00 and ended at 21:00);
 *   - a missing time of day is never midnight: a date-only start stays upcoming for its whole Amsterdam day, a date-only end ends
 *     when that Amsterdam day is over;
 *   - no end at all: a one-session program ends with its start day, anything else stays open;
 *   - no dates: unscheduled.
 * Publication (draft / archived / cancelled) and registration are separate fields with their own rules: never derive them from here.
 */

export type ProgramScheduleStatus = 'upcoming' | 'live' | 'ended' | 'unscheduled'

export type ProgramSchedule = {
  status: ProgramScheduleStatus
  /** First meeting start (ms), null when unknown. */
  startsAt: number | null
  /** Last meeting end (ms, as sent: 23:59:59 Amsterdam for a date-only end), null when open / unknown. */
  endsAt: number | null
  /** The meeting that has not ended yet (ms): the program itself while it is coming; null when unknown or all ended. */
  nextStartsAt: number | null
  nextEndsAt: number | null
  /** false → the instants stand for Amsterdam calendar dates only: show the date, never a time. */
  timeKnown: boolean
}

export const PROGRAM_SCHEDULE_STATUSES: readonly ProgramScheduleStatus[] = ['upcoming', 'live', 'ended', 'unscheduled']

/** Arabic labels (admin / Arabic-only screens). Translated screens use `programScheduleLabelKey`. */
export const PROGRAM_SCHEDULE_LABEL_AR: Record<ProgramScheduleStatus, string> = {
  upcoming: 'قادمة',
  live: 'جارية الآن',
  ended: 'منتهية',
  unscheduled: 'موعد غير محدد',
}

/** i18n key of a status label (ar / en / nl): `shared.schedule.<status>`. */
export function programScheduleLabelKey(status: ProgramScheduleStatus): string {
  return `shared.schedule.${status}`
}

/** How often a page that shows statuses re-reads the clock (the hook useScheduleNow). */
export const SCHEDULE_CLOCK_TICK_MS = 30_000

type Row = Record<string, unknown>

/** The schedule fields the API sends on every program row (ISO UTC instants). */
export type ProgramScheduleFields = {
  schedule_status?: ProgramScheduleStatus | string | null
  schedule_starts_at?: string | null
  schedule_ends_at?: string | null
  next_meeting_starts_at?: string | null
  next_meeting_ends_at?: string | null
  schedule_time_known?: boolean | null
}

/** Copies the schedule fields of a raw payload (only those present), for normalizers that build their own row shape. */
export function pickProgramScheduleFields(raw: unknown): ProgramScheduleFields {
  if (!raw || typeof raw !== 'object') return {}
  const o = raw as Row
  const out: ProgramScheduleFields = {}
  if (typeof o.schedule_status === 'string' && o.schedule_status !== '') out.schedule_status = o.schedule_status
  for (const k of ['schedule_starts_at', 'schedule_ends_at', 'next_meeting_starts_at', 'next_meeting_ends_at'] as const) {
    if (o[k] !== undefined) out[k] = typeof o[k] === 'string' && o[k] !== '' ? (o[k] as string) : null
  }
  if (o.schedule_time_known !== undefined && o.schedule_time_known !== null) out.schedule_time_known = !isFlagFalse(o.schedule_time_known)
  return out
}

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})/

function str(v: unknown): string | null {
  if (v == null) return null
  const s = String(v).trim()
  return s === '' ? null : s
}

function instant(v: unknown): number | null {
  const s = str(v)
  if (!s) return null
  const ms = Date.parse(s)
  return Number.isFinite(ms) ? ms : null
}

function ymd(v: unknown): string | null {
  const s = str(v)
  if (!s) return null
  const m = DAY_RE.exec(s)
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null
}

function hm(v: unknown): string | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(str(v) ?? '')
  if (!m) return null
  const h = Number(m[1])
  const mi = Number(m[2])
  if (h > 23 || mi > 59) return null
  return `${String(h).padStart(2, '0')}:${m[2]}`
}

function nextDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10)
}

/**
 * Amsterdam wall time → UTC ms (never throws). A repeated hour takes its first occurrence; a time skipped by DST moves forward by the
 * gap, as Carbon / PHP read it on the server: 02:30 on the spring-forward day = 03:30 CEST.
 */
function wall(day: string, time: string): number {
  const exact = amsterdamWallClockToUtc(`${day}T${time}`)
  if (exact) return exact.getTime()
  const [h, mi] = time.split(':').map(Number) as [number, number]
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  // read with the offset in force before the gap (CET, +01:00): the same instant as the wall time pushed forward by the gap
  return Date.UTC(y, m - 1, d, h, mi) - 3_600_000
}

/** 00:00 Amsterdam of the day after (the exclusive end of a date-only day). */
function dayAfter(day: string): number {
  return wall(nextDay(day), '00:00')
}

function isFlagTrue(v: unknown): boolean {
  return v === true || v === 1 || v === '1' || v === 'true'
}

function isFlagFalse(v: unknown): boolean {
  return v === false || v === 0 || v === '0' || v === 'false'
}

function statusOf(endsExclusive: number | null, liveFrom: number | null, nowMs: number): ProgramScheduleStatus {
  if (endsExclusive != null && nowMs >= endsExclusive) return 'ended'
  if (liveFrom == null || nowMs < liveFrom) return 'upcoming'
  return 'live'
}

function isServerStatus(v: unknown): v is ProgramScheduleStatus {
  return typeof v === 'string' && (PROGRAM_SCHEDULE_STATUSES as readonly string[]).includes(v)
}

/** A one-session program (workshop): with no end it ends with its start day. */
function isSingleDayRow(r: Row): boolean {
  const pt = String(r.program_type ?? '').trim().toLowerCase()
  if (pt === 'workshop') return true
  return isOneSessionWorkshop(r)
}

function fromServer(r: Row, nowMs: number): ProgramSchedule {
  const startsAt = instant(r.schedule_starts_at)
  const endsAt = instant(r.schedule_ends_at)
  const timeKnown = !isFlagFalse(r.schedule_time_known)
  let nextStartsAt = instant(r.next_meeting_starts_at)
  let nextEndsAt = instant(r.next_meeting_ends_at)

  if (startsAt == null && endsAt == null) {
    // nothing to re-evaluate: the server's word
    const status = isServerStatus(r.schedule_status) ? r.schedule_status : 'unscheduled'
    return { status, startsAt: null, endsAt: null, nextStartsAt, nextEndsAt, timeKnown }
  }

  let liveFrom = startsAt
  let endsExclusive = endsAt
  if (!timeKnown) {
    // date-only instants: 00:00 start (cannot be live on that day) and 23:59:59 end (ends when the day is over)
    const startWall = startsAt != null ? amsterdamWallClockParts(new Date(startsAt)) : null
    if (startWall && startWall.time === '00:00') liveFrom = dayAfter(startWall.date)
    const endWall = endsAt != null ? amsterdamWallClockParts(new Date(endsAt)) : null
    if (endsAt != null && endWall && endWall.time === '23:59') endsExclusive = dayAfter(endWall.date)
  }

  const status = statusOf(endsExclusive, liveFrom, nowMs)

  if (status === 'ended') {
    nextStartsAt = null
    nextEndsAt = null
  } else if (nextStartsAt == null && status === 'upcoming') {
    nextStartsAt = startsAt
    nextEndsAt = endsAt
  } else if (nextEndsAt != null && nextEndsAt <= nowMs) {
    // the meeting the server named is over on this clock; the following one is not known here
    nextStartsAt = null
    nextEndsAt = null
  }

  return { status, startsAt, endsAt, nextStartsAt, nextEndsAt, timeKnown }
}

function fromDates(r: Row, nowMs: number, singleDay: boolean): ProgramSchedule {
  const startDay = ymd(r.start_date)
  let endDay = ymd(r.end_date)
  const startHm = hm(r.start_time)
  const endHm = hm(r.end_time)

  if (startDay == null && endDay == null) {
    return { status: 'unscheduled', startsAt: null, endsAt: null, nextStartsAt: null, nextEndsAt: null, timeKnown: false }
  }

  let startsAt: number | null = null
  let liveFrom: number | null = null
  if (startDay != null) {
    if (startHm != null) {
      startsAt = liveFrom = wall(startDay, startHm)
    } else {
      startsAt = wall(startDay, '00:00')
      liveFrom = dayAfter(startDay)
    }
  }

  // no end date: a one-session program ends on its start day — the next day when its end time is not after its start time (overnight,
  // e.g. 22:00–01:00); a multi-day one stays open (its times are a daily slot, not the end of the program)
  if (endDay == null && startDay != null && singleDay) endDay = startHm != null && endHm != null && endHm <= startHm ? nextDay(startDay) : startDay
  let endsAt: number | null = null
  let endsExclusive: number | null = null
  if (endDay != null) {
    if (endHm != null) {
      endsAt = endsExclusive = wall(endDay, endHm)
    } else {
      endsExclusive = dayAfter(endDay)
      endsAt = endsExclusive - 1000
    }
    if (startsAt != null && endsAt < startsAt) endsAt = endsExclusive = startsAt
  }

  const timeKnown = startDay != null && startHm != null && (endDay == null || endHm != null)
  const status = statusOf(endsExclusive, liveFrom, nowMs)
  const oneDay = singleDay || (startDay != null && startDay === endDay)
  const withNext = status === 'upcoming' || (status === 'live' && oneDay)

  return {
    status,
    startsAt,
    endsAt,
    nextStartsAt: withNext ? startsAt : null,
    nextEndsAt: withNext ? endsAt : null,
    timeKnown,
  }
}

export type ResolveScheduleOptions = {
  /** A one-session program (workshop): without an end date it ends with its start day. Default: read from the row. */
  singleDay?: boolean
}

/**
 * The options of one row, the same for everything a page derives from it (its badge, tab, counter and place in the order).
 * `kind: 'workshop'` = a row of a workshop list (/workshops, the spotlight, the workshop page): one-session, like the server reads a
 * program of type workshop.
 */
export function programScheduleOptions(row: object | null | undefined, kind?: 'workshop'): ResolveScheduleOptions {
  return { singleDay: kind === 'workshop' || isSingleDayRow((row ?? {}) as Row) }
}

/** The schedule of a row of a workshop list: `resolveProgramSchedule` with the workshop options. */
export function resolveWorkshopSchedule(row: object | null | undefined, nowMs: number): ProgramSchedule {
  return resolveProgramSchedule(row, nowMs, programScheduleOptions(row, 'workshop'))
}

/**
 * The schedule of one program row at `nowMs`. Accepts any program payload (course, workshop, learning path, catalog item, student
 * row): the server's schedule fields when present, else its date + time fields read as Amsterdam wall time.
 */
export function resolveProgramSchedule(row: object | null | undefined, nowMs: number, opts: ResolveScheduleOptions = {}): ProgramSchedule {
  const r = (row ?? {}) as Row
  if (isServerStatus(r.schedule_status)) return fromServer(r, nowMs)

  const schedule = fromDates(r, nowMs, opts.singleDay ?? isSingleDayRow(r))
  // an older API: its «ended» word is kept (a closed program never reopens here); its «not ended» is a snapshot of when it was sent,
  // so it never freezes a row as live — the dates decide
  if (schedule.status !== 'ended' && (isFlagTrue(r.is_ended) || String(r.computed_status ?? '').toLowerCase() === 'ended')) {
    return { ...schedule, status: 'ended', nextStartsAt: null, nextEndsAt: null }
  }
  return schedule
}

export function isProgramScheduleEnded(row: object | null | undefined, nowMs: number, opts?: ResolveScheduleOptions): boolean {
  return resolveProgramSchedule(row, nowMs, opts).status === 'ended'
}

// ─── Filters ─────────────────────────────────────────────────────────────────

/** A timing tab / filter. «upcoming» takes the live ones too (a running program is not over). */
export type ProgramTiming = 'all' | 'upcoming' | 'live' | 'ended' | 'unscheduled'

const TIMING_ALIASES: Record<string, ProgramTiming> = {
  past: 'ended',
  finished: 'ended',
  active: 'upcoming',
  future: 'upcoming',
  ongoing: 'live',
  current: 'live',
  running: 'live',
}

/** A timing word from a tab / select / URL (aliases: past → ended, active → upcoming …); unknown → all. */
export function normalizeProgramTiming(value: string | null | undefined): ProgramTiming {
  const v = String(value ?? '').trim().toLowerCase()
  const t = TIMING_ALIASES[v] ?? v
  return t === 'upcoming' || t === 'live' || t === 'ended' || t === 'unscheduled' ? t : 'all'
}

export function matchesProgramTiming(schedule: ProgramSchedule, timing: ProgramTiming | string): boolean {
  const t = normalizeProgramTiming(timing)
  if (t === 'all') return true
  if (t === 'upcoming') return schedule.status === 'upcoming' || schedule.status === 'live'
  return schedule.status === t
}

/** The `timing` query value for a server-paginated list (undefined = no filter). */
export function programTimingQueryParam(timing: ProgramTiming | string | null | undefined): 'upcoming' | 'live' | 'ended' | 'unscheduled' | undefined {
  const t = normalizeProgramTiming(timing)
  return t === 'all' ? undefined : t
}

// ─── Ordering ────────────────────────────────────────────────────────────────

export type ProgramScheduleOrder = 'all' | 'upcoming'

/**
 * The sort key of one schedule (compare ascending, the first number then the second): the same key as the server's
 * ProgramScheduleStatus::sortKey. «الكل» and «القادمة» share ONE order:
 *   0 live (next meeting soonest) · 1 upcoming (next start soonest) · 2 open-ended live (no end, no dated next meeting — an old open
 *   course: most recently started first) · 3 ended (latest end first) · 4 no date
 * A running program always leads, so a date-only workshop of today (its key is 00:00 Amsterdam) never sits above one that is live now.
 * `_order` is kept so callers name the tab they sort for; it does not change the key.
 */
export function programScheduleSortKey(s: ProgramSchedule, _order: ProgramScheduleOrder = 'all'): [number, number] {
  const next = s.nextStartsAt ?? s.startsAt
  const openLive = s.status === 'live' && s.endsAt == null && s.nextStartsAt == null
  const comingKey = next ?? s.endsAt ?? Number.POSITIVE_INFINITY
  if (openLive) return [2, -(s.startsAt ?? 0)]
  if (s.status === 'live') return [0, next ?? 0]
  if (s.status === 'upcoming') return [1, comingKey]
  if (s.status === 'ended') return [3, -(s.endsAt ?? 0)]
  return [4, 0]
}

function compareKeys(a: [number, number], b: [number, number]): number {
  if (a[0] !== b[0]) return a[0] - b[0]
  if (a[1] === b[1]) return 0
  return a[1] < b[1] ? -1 : 1
}

/**
 * «الكل»: live first, then upcoming by the nearest next start, then open-ended live ones (most recently started first), then ended by
 * the most recent end, then no date. Equal keys → 0 (a stable sort keeps the order the rows came in).
 */
export function compareProgramsBySchedule(a: ProgramSchedule, b: ProgramSchedule): number {
  return compareKeys(programScheduleSortKey(a, 'all'), programScheduleSortKey(b, 'all'))
}

/**
 * «القادمة»: the same order as «الكل» (`compareProgramsBySchedule`): live first, then upcoming by the nearest next start, then
 * open-ended live ones, then ended, then no date. Kept as its own name so the «القادمة» callers read as such.
 */
export function compareUpcomingBySchedule(a: ProgramSchedule, b: ProgramSchedule): number {
  return compareKeys(programScheduleSortKey(a, 'upcoming'), programScheduleSortKey(b, 'upcoming'))
}

/** The default value of a catalog sort select: the schedule order (live, upcoming nearest, ended latest, no date), as the server lists. */
export const DEFAULT_PROGRAM_SORT = 'schedule'

/** A sorted copy of the FULL list (sort before any slicing / client paging). Stable: equal keys keep their incoming order. */
export function sortProgramsBySchedule<T extends object>(
  rows: readonly T[],
  nowMs: number,
  order: ProgramScheduleOrder = 'all',
  opts?: ResolveScheduleOptions | ((row: T) => ResolveScheduleOptions),
): T[] {
  const cmp = order === 'upcoming' ? compareUpcomingBySchedule : compareProgramsBySchedule
  return rows
    .map((row, i) => ({ row, i, s: resolveProgramSchedule(row, nowMs, typeof opts === 'function' ? opts(row) : opts) }))
    .sort((a, b) => cmp(a.s, b.s) || a.i - b.i)
    .map((x) => x.row)
}

// ─── Display ─────────────────────────────────────────────────────────────────

export type ProgramScheduleMoment = {
  /** The instant to show (ms). */
  at: number
  /** Its end (ms) when known. */
  endAt: number | null
  /** Show a time of day (Amsterdam) next to the date; false → the Amsterdam calendar date only. */
  showTime: boolean
  /** The program is running: the moment is its next (or current) meeting. */
  isNextMeeting: boolean
}

/**
 * The date (and time) a card shows: the next meeting of a live program, the start of an upcoming one, the first start of an ended one.
 * null = nothing known.
 */
export function programScheduleMoment(schedule: ProgramSchedule): ProgramScheduleMoment | null {
  const live = schedule.status === 'live'
  const at = live ? schedule.nextStartsAt : schedule.status === 'upcoming' ? (schedule.nextStartsAt ?? schedule.startsAt) : schedule.startsAt
  if (at == null) return null
  const endAt = live || schedule.status === 'upcoming' ? (schedule.nextEndsAt ?? null) : null
  const showTime = schedule.timeKnown || formatAmsterdamTime24(new Date(at)) !== '00:00'
  return { at, endAt, showTime, isNextMeeting: live }
}

/** «16 ديسمبر 2026» (Amsterdam calendar date, Gregorian, Latin digits) in the interface language. */
export function formatProgramScheduleDate(ms: number, lang: string = 'ar'): string {
  const locale = lang.startsWith('en') ? 'en-GB' : lang.startsWith('nl') ? 'nl-NL' : ARABIC_GREGORIAN_LOCALE
  return new Intl.DateTimeFormat(locale, { timeZone: SCHEDULE_TIMEZONE, day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ms))
}

/**
 * «19:00» Amsterdam wall time in the interface language (Intl, Latin digits).
 * All three languages read a 24h clock here, so the digits match
 * `formatAmsterdamTime24`; the locale still decides the exact rendering.
 * The «Netherlands time» label next to it is the caller's i18n string
 * (`courseDetailsPage.scheduleLine.reference`), never hardcoded here.
 */
export function formatProgramScheduleTime(ms: number, lang: string = 'ar'): string {
  const locale = lang.startsWith('en') ? 'en-GB' : lang.startsWith('nl') ? 'nl-NL' : ARABIC_GREGORIAN_LOCALE
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: SCHEDULE_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      numberingSystem: 'latn',
    }).format(new Date(ms))
  } catch {
    return formatAmsterdamTime24(new Date(ms))
  }
}
