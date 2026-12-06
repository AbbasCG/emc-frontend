import axios from 'axios'
import apiClient from '@/api/axios'
import { unwrapData } from '@/api/unwrap'

/**
 * Programs manager attendance & evaluation overview — `GET /admin/programs-attendance/overview`.
 * Gate: the program journey admin gate (manage_programs or a manager role). A 403 means "not for this user":
 * the dashboard hides the section quietly, so the call never raises the global error toast.
 */

export type ProgramKind = 'workshop' | 'course'

/**
 * Server-side narrowing of the program LIST (across all matches, before paging). The totals never follow it.
 * pending = course sheets awaiting save · not_joined = workshops with participants who did not join ·
 * absences = courses with an absent row · evaluations = programs with evaluations sent ·
 * upcoming = programs with a non-cancelled meeting still to start (the dashboard's «برامج قادمة» card).
 */
export type OverviewFocus = 'pending' | 'not_joined' | 'absences' | 'evaluations' | 'upcoming'

export const OVERVIEW_FOCUS_VALUES: readonly OverviewFocus[] = ['pending', 'not_joined', 'absences', 'evaluations', 'upcoming']

/** A known focus value, else null (unknown values are never sent nor trusted). */
export function overviewFocus(v: unknown): OverviewFocus | null {
  return OVERVIEW_FOCUS_VALUES.find((f) => f === v) ?? null
}

export interface OverviewFilters {
  /** Y-m-d (Europe/Amsterdam day) or null = no lower bound */
  from: string | null
  /** Y-m-d or null = no upper bound */
  to: string | null
  programType: ProgramKind | null
  instructorId: number | null
  focus: OverviewFocus | null
  page: number
}

export const EMPTY_OVERVIEW_FILTERS: OverviewFilters = { from: null, to: null, programType: null, instructorId: null, focus: null, page: 1 }

export interface OverviewInstructor {
  id: number
  name: string
}

export interface OverviewTotals {
  programs: number
  registered: number
  present: number
  attendance_rate: number | null
  workshops_not_joined: number
  absences: number
  sheets_pending: number
  evaluations_sent: number
  evaluations_answered: number
  response_rate: number | null
}

export interface OverviewMeeting {
  occurrence_id: number
  sequence: number
  title: string | null
  starts_at: string | null
  ends_at: string | null
  status: string
  sheet_status: string | null
  awaiting_save: boolean
  present: number
  absent: number
  unmarked: number
}

export interface OverviewProgram {
  course_id: number
  title: string
  kind: ProgramKind
  instructor: OverviewInstructor | null
  first_starts_at: string | null
  last_ends_at: string | null
  ended: boolean
  registered: number
  present: number
  attendance_rate: number | null
  /** workshops only; null for courses */
  not_joined: number | null
  meetings: OverviewMeeting[]
  sheets_pending: number
  evaluations: { sent: number; answered: number; response_rate: number | null }
  details_path: string
}

export interface OverviewPagination {
  page: number
  per_page: number
  total: number
  last_page: number
}

export interface ProgramsAttendanceOverview {
  filters: { from: string | null; to: string | null; program_type: ProgramKind | null; instructor_id: number | null; focus: OverviewFocus | null }
  instructors: OverviewInstructor[]
  totals: OverviewTotals
  programs: OverviewProgram[]
  pagination: OverviewPagination
}

// ── strict normalizer helpers ───────────────────────────────────────────────

type Rec = Record<string, unknown>

function rec(v: unknown): Rec {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {}
}

function toNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  return null
}

/** A non-negative count; anything unreadable counts as 0. */
function count(v: unknown): number {
  const n = toNumber(v)
  return n !== null && n >= 0 ? Math.floor(n) : 0
}

function positiveId(v: unknown): number | null {
  const n = toNumber(v)
  return n !== null && Number.isInteger(n) && n > 0 ? n : null
}

/** A percentage in [0, 100] or null (null stays null: "no data" is not 0%). */
function rate(v: unknown): number | null {
  const n = toNumber(v)
  if (n === null) return null
  return Math.min(100, Math.max(0, n))
}

function text(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v : null
}

const YMD = /^\d{4}-\d{2}-\d{2}$/

function ymd(v: unknown): string | null {
  return typeof v === 'string' && YMD.test(v) ? v : null
}

function kind(v: unknown): ProgramKind | null {
  return v === 'workshop' || v === 'course' ? v : null
}

function normalizeInstructor(v: unknown): OverviewInstructor | null {
  const r = rec(v)
  const id = positiveId(r.id)
  if (id === null) return null
  return { id, name: text(r.name) ?? `مدرب #${id}` }
}

const DETAILS_PREFIX = '/dashboard/admin/programs/'

function normalizeMeeting(v: unknown): OverviewMeeting | null {
  const r = rec(v)
  const occurrenceId = positiveId(r.occurrence_id)
  if (occurrenceId === null) return null
  return {
    occurrence_id: occurrenceId,
    sequence: count(r.sequence),
    title: text(r.title),
    starts_at: text(r.starts_at),
    ends_at: text(r.ends_at),
    status: text(r.status) ?? 'scheduled',
    sheet_status: text(r.sheet_status),
    awaiting_save: r.awaiting_save === true,
    present: count(r.present),
    absent: count(r.absent),
    unmarked: count(r.unmarked),
  }
}

export function normalizeOverviewProgram(v: unknown): OverviewProgram | null {
  const r = rec(v)
  const courseId = positiveId(r.course_id)
  if (courseId === null) return null
  // an unknown kind is read from the shape: only a workshop carries a `not_joined` number
  const k: ProgramKind = kind(r.kind) ?? (toNumber(r.not_joined) !== null ? 'workshop' : 'course')
  const meetings = k === 'course' && Array.isArray(r.meetings)
    ? r.meetings.map(normalizeMeeting).filter((m): m is OverviewMeeting => m !== null).sort((a, b) => a.sequence - b.sequence)
    : []
  const ev = rec(r.evaluations)
  const path = text(r.details_path)
  // only an in-app programs path is followed; anything else is rebuilt from the id (never an external URL)
  const detailsPath = path !== null && path.startsWith(DETAILS_PREFIX) && !path.includes('//', 1) ? path.split(/[?#]/)[0] : `${DETAILS_PREFIX}${courseId}`

  return {
    course_id: courseId,
    title: text(r.title) ?? `برنامج #${courseId}`,
    kind: k,
    instructor: normalizeInstructor(r.instructor),
    first_starts_at: text(r.first_starts_at),
    last_ends_at: text(r.last_ends_at),
    ended: r.ended === true,
    registered: count(r.registered),
    present: count(r.present),
    attendance_rate: rate(r.attendance_rate),
    not_joined: k === 'workshop' ? count(r.not_joined) : null,
    meetings,
    sheets_pending: k === 'course' ? count(r.sheets_pending) : 0,
    evaluations: { sent: count(ev.sent), answered: count(ev.answered), response_rate: rate(ev.response_rate) },
    details_path: detailsPath,
  }
}

export function normalizeProgramsAttendanceOverview(payload: unknown): ProgramsAttendanceOverview {
  const root = rec(unwrapData<unknown>(payload))
  const f = rec(root.filters)
  const t = rec(root.totals)
  const p = rec(root.pagination)

  const programs = Array.isArray(root.programs)
    ? root.programs.map(normalizeOverviewProgram).filter((x): x is OverviewProgram => x !== null)
    : []
  const instructors = Array.isArray(root.instructors)
    ? root.instructors.map(normalizeInstructor).filter((x): x is OverviewInstructor => x !== null)
    : []

  const perPage = count(p.per_page) || 20
  const total = count(p.total)
  const page = Math.max(1, count(p.page))
  const lastPage = Math.max(1, count(p.last_page) || Math.ceil(total / perPage))

  return {
    filters: { from: ymd(f.from), to: ymd(f.to), program_type: kind(f.program_type), instructor_id: positiveId(f.instructor_id), focus: overviewFocus(f.focus) },
    instructors,
    totals: {
      programs: count(t.programs),
      registered: count(t.registered),
      present: count(t.present),
      attendance_rate: rate(t.attendance_rate),
      workshops_not_joined: count(t.workshops_not_joined),
      absences: count(t.absences),
      sheets_pending: count(t.sheets_pending),
      evaluations_sent: count(t.evaluations_sent),
      evaluations_answered: count(t.evaluations_answered),
      response_rate: rate(t.response_rate),
    },
    programs,
    pagination: { page: Math.min(page, lastPage), per_page: perPage, total, last_page: lastPage },
  }
}

/**
 * Filters → API query (empty values are left out; the backend treats a missing key as "no filter").
 * `tz` (the viewer's IANA zone, sent by the programs manager dashboard) makes the server read from/to as local days in that zone;
 * without it the server keeps Amsterdam days.
 */
export function overviewFiltersToParams(filters: OverviewFilters, tz?: string | null): Record<string, string | number> {
  const params: Record<string, string | number> = {}
  if (tz) params.tz = tz
  if (filters.from && YMD.test(filters.from)) params.from = filters.from
  if (filters.to && YMD.test(filters.to)) params.to = filters.to
  if (filters.programType) params.program_type = filters.programType
  if (filters.instructorId !== null && filters.instructorId > 0) params.instructor_id = filters.instructorId
  const focus = overviewFocus(filters.focus)
  if (focus) params.focus = focus
  if (filters.page > 1) params.page = filters.page
  return params
}

/** The caller may not read the overview (403) — hide the section, no error. */
export function isOverviewForbidden(err: unknown): boolean {
  return axios.isAxiosError(err) && err.response?.status === 403
}

export async function fetchProgramsAttendanceOverview(filters: OverviewFilters, tz?: string | null): Promise<ProgramsAttendanceOverview> {
  const res = await apiClient.get<unknown>('/admin/programs-attendance/overview', {
    params: overviewFiltersToParams(filters, tz),
    skipErrorToast: true,
  })
  return normalizeProgramsAttendanceOverview(res.data)
}
