import apiClient from './axios'
import { unwrapData } from './unwrap'
import type { ProgramKind, ProgramOccurrence } from './programJourneyApi'

/**
 * Staff side of the program journey (workshops + courses): the details page of ONE program (`/admin/programs/{id}/...`) and the attendance
 * sheet of ONE meeting, which has two doors with the same shape: the admin one and the course instructor's one
 * (`/instructor/programs/{course}/occurrences/{occurrence}/attendance`).
 *
 * Every call is quiet (`skipErrorToast`): each section turns the server's answer into its own Arabic state. Nothing here ever reads or
 * returns the external meeting link.
 */

const QUIET = { skipErrorToast: true } as Record<string, unknown>

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v : null
}

function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN

  return Number.isFinite(n) ? n : null
}

function int(v: unknown): number {
  return num(v) ?? 0
}

function list(v: unknown): unknown[] {
  return Array.isArray(v) ? v : []
}

export const SCHEDULE_TIMEZONE_LABEL_AR = 'بتوقيت هولندا (Europe/Amsterdam)'

// ---------------------------------------------------------------------------------------------------------------------------------
// Occurrences
// ---------------------------------------------------------------------------------------------------------------------------------

export type SheetStatus = 'draft' | 'approved'

export type AdminOccurrence = ProgramOccurrence & {
  startsAtNl: string | null
  endsAtNl: string | null
  counts: { registered: number; triedJoin: number; confirmed: number }
  sheetStatus: SheetStatus | null
}

function asSheetStatus(v: unknown): SheetStatus | null {
  return v === 'approved' ? 'approved' : v === 'draft' ? 'draft' : null
}

export function normalizeAdminOccurrence(raw: unknown): AdminOccurrence | null {
  const o = asRecord(raw)
  if (!o) return null
  const id = num(o.id)
  const startsAtUtc = str(o.starts_at_utc)
  const endsAtUtc = str(o.ends_at_utc)
  if (id === null || !startsAtUtc || !endsAtUtc) return null
  const counts = asRecord(o.counts) ?? {}

  return {
    id,
    code: str(o.code) ?? String(id),
    sequence: num(o.sequence) ?? 1,
    title: str(o.title),
    startsAtUtc,
    endsAtUtc,
    scheduleTimezone: str(o.schedule_timezone) ?? 'Europe/Amsterdam',
    status: o.status === 'cancelled' ? 'cancelled' : 'scheduled',
    revision: num(o.revision) ?? 0,
    startsAtNl: str(o.starts_at_nl),
    endsAtNl: str(o.ends_at_nl),
    counts: { registered: int(counts.registered), triedJoin: int(counts.tried_join), confirmed: int(counts.confirmed) },
    sheetStatus: asSheetStatus(o.sheet_status),
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------------------------------------------------------------

export type AdminProgramOverview = {
  program: {
    id: number
    slug: string
    kind: ProgramKind
    title: string
    status: string
    registrationOpen: boolean
    isPaid: boolean
    financeApprovalStatus: string | null
    coverUrl: string | null
  }
  instructor: {
    id: number | null
    name: string
    email: string | null
    timezone: string | null
    invitation: { state: string; expiresAt: string | null } | null
  } | null
  schedule: {
    timezone: string
    timezoneLabel: string
    confirmed: boolean
    confirmedAt: string | null
    occurrences: AdminOccurrence[]
  }
  share: { programUrl: string | null; registrationStatusLabel: string | null; registrationIsOpen: boolean }
  counts: {
    registered: number
    pendingPayment: number
    triedJoinUnique: number
    confirmedUnique: number
    evaluationInvited: number
    evaluationResponses: number
    /** 0..100, or null when nobody was invited yet. Always derived from the two counts when they are known. */
    responseRate: number | null
  }
}

/** The response rate as a 0..100 number. Derived from the counts when anyone was invited, otherwise from the server's own figure. */
export function ratePercent(invited: number, responses: number, serverRate: unknown): number | null {
  if (invited > 0) return Math.round((responses / invited) * 1000) / 10
  const n = num(serverRate)
  if (n === null) return null

  return n > 0 && n <= 1 ? Math.round(n * 1000) / 10 : n
}

export function normalizeOverview(body: unknown): AdminProgramOverview {
  const d = asRecord(unwrapData<unknown>(body)) ?? {}
  const p = asRecord(d.program) ?? {}
  const s = asRecord(d.schedule) ?? {}
  const sh = asRecord(d.share) ?? {}
  const c = asRecord(d.counts) ?? {}
  const ins = asRecord(d.instructor)
  const inv = ins ? asRecord(ins.invitation) : null
  const invited = int(c.evaluation_invited)
  const responses = int(c.evaluation_responses)

  return {
    program: {
      id: int(p.id),
      slug: str(p.slug) ?? '',
      kind: p.kind === 'course' ? 'course' : 'workshop',
      title: str(p.title) ?? '',
      status: str(p.status) ?? 'draft',
      registrationOpen: p.registration_open === true || p.registration_open === 1,
      isPaid: p.is_paid === true || p.is_paid === 1,
      financeApprovalStatus: str(p.finance_approval_status),
      coverUrl: str(p.cover_url),
    },
    instructor: ins
      ? {
          id: num(ins.id),
          name: str(ins.name) ?? '—',
          email: str(ins.email),
          timezone: str(ins.timezone),
          invitation: inv ? { state: str(inv.state) ?? 'pending', expiresAt: str(inv.expires_at) } : null,
        }
      : null,
    schedule: {
      timezone: str(s.timezone) ?? 'Europe/Amsterdam',
      timezoneLabel: str(s.timezone_label) ?? SCHEDULE_TIMEZONE_LABEL_AR,
      confirmed: s.confirmed === true,
      confirmedAt: str(s.confirmed_at),
      occurrences: list(s.occurrences).map(normalizeAdminOccurrence).filter((o): o is AdminOccurrence => o !== null),
    },
    share: {
      programUrl: str(sh.program_url),
      registrationStatusLabel: str(sh.registration_status_label_ar),
      registrationIsOpen: sh.registration_is_open === true,
    },
    counts: {
      registered: int(c.registered),
      pendingPayment: int(c.pending_payment),
      triedJoinUnique: int(c.tried_join_unique),
      confirmedUnique: int(c.confirmed_unique),
      evaluationInvited: invited,
      evaluationResponses: responses,
      responseRate: ratePercent(invited, responses, c.response_rate),
    },
  }
}

/** Thrown when the program does not exist (or is not the caller's to see): the page shows one neutral «not found». */
export class AdminProgramNotFoundError extends Error {
  constructor() {
    super('البرنامج غير موجود.')
  }
}

function statusOf(e: unknown): number | null {
  return (e as { response?: { status?: number } })?.response?.status ?? null
}

export async function fetchAdminProgramOverview(courseId: number): Promise<AdminProgramOverview> {
  try {
    const res = await apiClient.get<unknown>(`/admin/programs/${courseId}/overview`, QUIET)

    return normalizeOverview(res.data)
  } catch (e) {
    if (statusOf(e) === 404) throw new AdminProgramNotFoundError()
    throw e
  }
}

/** The public address of one meeting: built from the program address so it is always the EMC page, never an external meeting link. */
export function meetingShareUrl(programUrl: string | null, code: string): string | null {
  return programUrl ? `${programUrl.replace(/\/+$/, '')}/sessions/${encodeURIComponent(code)}` : null
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Attendance
// ---------------------------------------------------------------------------------------------------------------------------------

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused'
export const ATTENDANCE_STATUSES: readonly AttendanceStatus[] = ['present', 'absent', 'late', 'excused']
export const ATTENDANCE_STATUS_AR: Record<AttendanceStatus, string> = { present: 'حاضر', absent: 'غائب', late: 'متأخر', excused: 'معذور' }

function asAttendanceStatus(v: unknown): AttendanceStatus | null {
  return typeof v === 'string' && (ATTENDANCE_STATUSES as readonly string[]).includes(v) ? (v as AttendanceStatus) : null
}

export type PersonRef = { id: number | null; name: string }

function person(raw: unknown): PersonRef | null {
  const r = asRecord(raw)
  if (!r) return null
  const name = str(r.name)

  return name ? { id: num(r.id), name } : null
}

export type JoinAttempt = { count: number; firstAt: string | null; lastAt: string | null }

function joinAttempt(raw: unknown): JoinAttempt | null {
  const r = asRecord(raw)
  if (!r) return null
  const count = num(r.count) ?? num(r.attempts_count) ?? 0

  return count > 0 ? { count, firstAt: str(r.first_at) ?? str(r.first_attempt_at), lastAt: str(r.last_at) ?? str(r.last_attempt_at) } : null
}

export type AttendanceRecord = {
  status: AttendanceStatus
  source: 'sheet' | 'direct' | null
  confirmedBy: PersonRef | null
  confirmedAt: string | null
}

function attendanceRecord(raw: unknown): AttendanceRecord | null {
  const r = asRecord(raw)
  if (!r) return null
  const status = asAttendanceStatus(r.status)
  if (!status) return null

  return {
    status,
    source: r.source === 'direct' ? 'direct' : r.source === 'sheet' ? 'sheet' : null,
    confirmedBy: person(r.confirmed_by),
    confirmedAt: str(r.confirmed_at),
  }
}

export type AttendanceSheetRow = {
  userId: number
  name: string
  email: string | null
  registrationStatus: string | null
  joinAttempt: JoinAttempt | null
  attendance: AttendanceRecord | null
}

function sheetRow(raw: unknown): AttendanceSheetRow | null {
  const r = asRecord(raw)
  if (!r) return null
  const userId = num(r.user_id)
  if (userId === null) return null

  return {
    userId,
    name: str(r.name) ?? `مشارك #${userId}`,
    email: str(r.email),
    registrationStatus: str(r.registration_status),
    joinAttempt: joinAttempt(r.join_attempt),
    attendance: attendanceRecord(r.attendance),
  }
}

export type AttendanceSheetData = {
  occurrence: AdminOccurrence | null
  sheet: {
    status: SheetStatus
    approvedAt: string | null
    approvedBy: PersonRef | null
    /** The legacy instructor screen saved and locked this meeting before it joined the program journey; the sheet still awaits approval. */
    legacyLocked: boolean
  }
  rows: AttendanceSheetRow[]
  /** user ids of each of the three groups (from the server when it sends them, otherwise derived from the rows). */
  groups: { registered: number[]; triedJoin: number[]; confirmed: number[] }
  summary: { registered: number; triedJoin: number; confirmed: number }
  /** True when the answer carried the roster (a save/approve answer without it makes the adapter reload). */
  hasRows: boolean
}

function groupIds(raw: unknown): number[] | null {
  if (!Array.isArray(raw)) return null
  const ids: number[] = []
  for (const item of raw) {
    const id = typeof item === 'number' ? item : (num(asRecord(item)?.user_id) ?? null)
    if (id !== null) ids.push(id)
  }

  return ids
}

export function normalizeAttendanceSheet(body: unknown): AttendanceSheetData {
  const d = asRecord(unwrapData<unknown>(body)) ?? {}
  const sh = asRecord(d.sheet) ?? {}
  const g = asRecord(d.groups) ?? {}
  const sm = asRecord(d.summary) ?? {}
  const hasRows = Array.isArray(d.rows)
  const rows = list(d.rows).map(sheetRow).filter((r): r is AttendanceSheetRow => r !== null)

  const registered = groupIds(g.registered) ?? rows.map((r) => r.userId)
  const triedJoin = groupIds(g.tried_join) ?? rows.filter((r) => r.joinAttempt).map((r) => r.userId)
  const confirmed = groupIds(g.confirmed) ?? rows.filter((r) => r.attendance && (r.attendance.status === 'present' || r.attendance.status === 'late')).map((r) => r.userId)

  return {
    occurrence: normalizeAdminOccurrence(d.occurrence),
    sheet: {
      status: sh.status === 'approved' ? 'approved' : 'draft',
      approvedAt: str(sh.approved_at),
      approvedBy: person(sh.approved_by),
      legacyLocked: sh.legacy_locked === true,
    },
    rows,
    groups: { registered, triedJoin, confirmed },
    summary: {
      registered: num(sm.registered) ?? registered.length,
      triedJoin: num(sm.tried_join) ?? triedJoin.length,
      confirmed: num(sm.confirmed) ?? confirmed.length,
    },
    hasRows,
  }
}

export type AttendanceErrorCode =
  | 'WORKSHOP_ATTENDANCE_RESTRICTED'
  | 'FORBIDDEN'
  /** ATTENDANCE_SHEET_APPROVED (423), or any other 423 / 409. */
  | 'LOCKED'
  /** ATTENDANCE_LOCKED (423): the meeting was saved once through the legacy screen. */
  | 'ATTENDANCE_LOCKED'
  | 'MEETING_NOT_STARTED'
  | 'EMPTY_SHEET'
  | 'TOO_MANY_ROWS'
  | 'INVALID'
  | 'OTHER'

/** The most rows the server takes in ONE save (`ProgramAttendanceService::MAX_ROWS`); a bigger sheet is saved in chunks of this size. */
export const MAX_ATTENDANCE_ROWS_PER_SAVE = 500

export const WORKSHOP_RESTRICTED_AR = 'تسجيل الحضور للورشة من مدير البرامج، ولا يتاح للمدرّب. يمكنك الاطلاع على تفاصيل الورشة وموعدها من صفحة دوراتي.'
export const ATTENDANCE_LOCKED_AR = 'تم حفظ الحضور مسبقًا ولا يمكن تعديله إلا من فريق البرامج.'
export const MEETING_NOT_STARTED_AR = 'لا يمكن اعتماد كشف الحضور قبل بدء اللقاء.'
export const EMPTY_SHEET_AR = 'لا يمكن اعتماد كشف فارغ للقاء لم يبدأ بعد.'
export const TOO_MANY_ROWS_AR = `عدد الصفوف أكبر من الحد المسموح في الحفظ الواحد (${MAX_ATTENDANCE_ROWS_PER_SAVE}). احفظ الكشف على دفعات.`
export const COURSE_FORBIDDEN_AR = 'ليس لديك صلاحية على كشف حضور هذه الدورة: الكشف متاح للمدرّب المسند إليها ولإدارة البرامج فقط.'
export const SHEET_LOCKED_AR = 'اعتُمد هذا الكشف ولا يمكن تعديله إلا من إدارة البرامج.'

export class ProgramAttendanceError extends Error {
  readonly code: AttendanceErrorCode
  readonly status: number | null

  constructor(message: string, code: AttendanceErrorCode, status: number | null) {
    super(message)
    this.code = code
    this.status = status
  }
}

/** The server's machine code of a failed response (`code` at the top or under `data`), or null. */
export function errorCodeOf(e: unknown): string | null {
  const body = asRecord((e as { response?: { data?: unknown } })?.response?.data)
  if (!body) return null

  return str(body.code) ?? str(asRecord(body.data)?.code) ?? str(asRecord(body.error)?.code)
}

/** True for the one refusal the legacy instructor attendance pages must turn into a clear message instead of an empty sheet. */
export function isWorkshopAttendanceRestricted(e: unknown): boolean {
  if (statusOf(e) !== 403) return false
  const body = asRecord((e as { response?: { data?: unknown } })?.response?.data)

  // the program-journey endpoints also say it as `attendance_restricted: true`; the legacy ones only by `code`
  return errorCodeOf(e) === 'WORKSHOP_ATTENDANCE_RESTRICTED' || body?.attendance_restricted === true
}

export function toAttendanceError(e: unknown): ProgramAttendanceError {
  if (e instanceof ProgramAttendanceError) return e
  const status = statusOf(e)
  const body = asRecord((e as { response?: { data?: unknown } })?.response?.data) ?? {}
  const serverMessage = str(body.message)

  const code = errorCodeOf(e)

  if (status === 403) {
    return isWorkshopAttendanceRestricted(e)
      ? new ProgramAttendanceError(WORKSHOP_RESTRICTED_AR, 'WORKSHOP_ATTENDANCE_RESTRICTED', 403)
      : new ProgramAttendanceError(COURSE_FORBIDDEN_AR, 'FORBIDDEN', 403)
  }
  if (code === 'ATTENDANCE_LOCKED') return new ProgramAttendanceError(ATTENDANCE_LOCKED_AR, 'ATTENDANCE_LOCKED', status)
  if (code === 'ATTENDANCE_SHEET_APPROVED') return new ProgramAttendanceError(SHEET_LOCKED_AR, 'LOCKED', status)
  if (code === 'MEETING_NOT_STARTED') return new ProgramAttendanceError(MEETING_NOT_STARTED_AR, 'MEETING_NOT_STARTED', status)
  if (code === 'EMPTY_SHEET') return new ProgramAttendanceError(EMPTY_SHEET_AR, 'EMPTY_SHEET', status)
  if (code === 'TOO_MANY_ROWS') return new ProgramAttendanceError(TOO_MANY_ROWS_AR, 'TOO_MANY_ROWS', status)
  if (status === 423 || status === 409) return new ProgramAttendanceError(SHEET_LOCKED_AR, 'LOCKED', status)
  if (status === 422) {
    const first = Object.values(asRecord(body.errors) ?? {}).map((v) => (Array.isArray(v) ? v[0] : v)).find((v): v is string => typeof v === 'string' && v !== '')

    return new ProgramAttendanceError(first ?? serverMessage ?? 'تعذّر قبول الكشف: راجع الحالات المدخلة.', 'INVALID', 422)
  }
  if (!(e as { response?: unknown })?.response) return new ProgramAttendanceError('تعذّر الاتصال بالخادم. تحقق من الاتصال وحاول مرة أخرى.', 'OTHER', null)

  return new ProgramAttendanceError(serverMessage ?? 'تعذّر تنفيذ العملية الآن. حاول مرة أخرى.', 'OTHER', status)
}

export type AttendanceSaveRow = { userId: number; status: AttendanceStatus; source?: 'sheet' | 'direct'; notes?: string | null }

/** What the shared attendance sheet needs from the server. The admin and the instructor doors implement the same three calls. */
export type AttendanceAdapter = {
  load: (occurrenceId: number) => Promise<AttendanceSheetData>
  save: (occurrenceId: number, rows: AttendanceSaveRow[]) => Promise<AttendanceSheetData>
  approve: (occurrenceId: number) => Promise<AttendanceSheetData>
}

function makeAdapter(base: (occurrenceId: number) => string): AttendanceAdapter {
  const load = async (occurrenceId: number): Promise<AttendanceSheetData> => {
    try {
      const res = await apiClient.get<unknown>(base(occurrenceId), QUIET)

      return normalizeAttendanceSheet(res.data)
    } catch (e) {
      throw toAttendanceError(e)
    }
  }

  // a save / approve answer normally carries the whole sheet; when it does not, the sheet is read again
  const settle = async (occurrenceId: number, body: unknown): Promise<AttendanceSheetData> => {
    const data = normalizeAttendanceSheet(body)

    return data.hasRows ? data : load(occurrenceId)
  }

  return {
    load,
    async save(occurrenceId, rows) {
      try {
        const payload = rows.map((r) => ({ user_id: r.userId, status: r.status, source: r.source ?? 'sheet', ...(r.notes !== undefined ? { notes: r.notes } : {}) }))
        // the server takes at most MAX_ATTENDANCE_ROWS_PER_SAVE rows per save: a bigger sheet goes in chunks (a row is idempotent per participant)
        let body: unknown = null
        for (let i = 0; i < Math.max(payload.length, 1); i += MAX_ATTENDANCE_ROWS_PER_SAVE) {
          body = (await apiClient.put<unknown>(base(occurrenceId), { rows: payload.slice(i, i + MAX_ATTENDANCE_ROWS_PER_SAVE) }, QUIET)).data
        }

        return await settle(occurrenceId, body)
      } catch (e) {
        throw toAttendanceError(e)
      }
    },
    async approve(occurrenceId) {
      try {
        const res = await apiClient.post<unknown>(`${base(occurrenceId)}/approve`, {}, QUIET)

        return await settle(occurrenceId, res.data)
      } catch (e) {
        throw toAttendanceError(e)
      }
    },
  }
}

/** Programs managers: any program (workshop or course). */
export function adminAttendanceAdapter(courseId: number): AttendanceAdapter {
  return makeAdapter((occ) => `/admin/programs/${courseId}/occurrences/${occ}/attendance`)
}

/** The instructor of THAT course (a workshop's instructor is refused by the server with WORKSHOP_ATTENDANCE_RESTRICTED). */
export function instructorAttendanceAdapter(courseId: number): AttendanceAdapter {
  return makeAdapter((occ) => `/instructor/programs/${courseId}/occurrences/${occ}/attendance`)
}

export type InstructorProgramMeetings = {
  courseTitle: string | null
  occurrences: AdminOccurrence[]
  uniqueAttended: number | null
  /** The server's own word that this program's attendance is not the instructor's (a one-session workshop). Only `true` restricts. */
  attendanceRestricted: boolean
}

/** The meetings of a course the instructor teaches (the picker of the instructor attendance page). */
export async function fetchInstructorProgramMeetings(courseId: number): Promise<InstructorProgramMeetings> {
  try {
    const res = await apiClient.get<unknown>(`/instructor/programs/${courseId}/occurrences`, QUIET)
    const d = asRecord(unwrapData<unknown>(res.data)) ?? {}
    const course = asRecord(d.course)
    const rawList = Array.isArray(d) ? d : list(d.occurrences)

    return {
      courseTitle: str(course?.title) ?? str(d.title),
      occurrences: rawList.map(normalizeAdminOccurrence).filter((o): o is AdminOccurrence => o !== null),
      uniqueAttended: num(d.unique_attended),
      attendanceRestricted: d.attendance_restricted === true,
    }
  } catch (e) {
    throw toAttendanceError(e)
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Participants
// ---------------------------------------------------------------------------------------------------------------------------------

export type ParticipantRow = {
  userId: number | null
  name: string
  email: string | null
  registrationStatus: string | null
  registrationStatusLabel: string | null
  joinAttempt: JoinAttempt | null
  attendance: AttendanceRecord | null
}

export type ParticipantsPage = { rows: ParticipantRow[]; page: number; lastPage: number; total: number }

export type ParticipantsQuery = { occurrence?: number | null; status?: string; q?: string; page?: number }

function participantRow(raw: unknown): ParticipantRow | null {
  const r = asRecord(raw)
  if (!r) return null
  const user = asRecord(r.user)
  const attempt = joinAttempt(r.join_attempt) ?? joinAttempt({ count: r.join_attempts_count, first_at: r.first_join_at, last_at: r.last_join_at })

  return {
    userId: num(r.user_id) ?? num(user?.id),
    name: str(r.name) ?? str(user?.name) ?? '—',
    email: str(r.email) ?? str(user?.email),
    registrationStatus: str(r.registration_status),
    registrationStatusLabel: str(r.registration_status_label_ar),
    joinAttempt: attempt,
    attendance: attendanceRecord(r.attendance),
  }
}

/** Reads a Laravel paginator in any of its usual envelopes: `{data:[...], meta}`, `{data:{data:[...], ...}}` or bare links/meta at the top. */
function readPaginated(body: unknown): { items: unknown[]; page: number; lastPage: number; total: number } {
  const top = asRecord(body) ?? {}
  const inner = asRecord(top.data)
  const items = Array.isArray(top.data) ? top.data : inner ? list(inner.data ?? inner.items ?? inner.rows) : list(top.rows ?? top.items)
  const meta = asRecord(top.meta) ?? asRecord(inner?.meta) ?? inner ?? top

  return {
    items,
    page: num(meta.current_page) ?? 1,
    lastPage: num(meta.last_page) ?? 1,
    total: num(meta.total) ?? items.length,
  }
}

export async function fetchAdminProgramParticipants(courseId: number, query: ParticipantsQuery = {}): Promise<ParticipantsPage> {
  const params: Record<string, string | number> = {}
  if (query.occurrence) params.occurrence = query.occurrence
  if (query.status) params.status = query.status
  if (query.q && query.q.trim() !== '') params.q = query.q.trim()
  if (query.page && query.page > 1) params.page = query.page

  const res = await apiClient.get<unknown>(`/admin/programs/${courseId}/participants`, { ...QUIET, params })
  const p = readPaginated(res.data)

  return { rows: p.items.map(participantRow).filter((r): r is ParticipantRow => r !== null), page: p.page, lastPage: Math.max(1, p.lastPage), total: p.total }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Evaluations
// ---------------------------------------------------------------------------------------------------------------------------------

export type EvaluationQuestionKind = 'rating' | 'choice' | 'text' | 'boolean'

export type EvaluationQuestionResult = {
  key: string
  label: string
  type: EvaluationQuestionKind
  average: number | null
  /** rating: how many gave 1..5 (always five entries for a rating). */
  distribution: Array<{ value: number; count: number }>
  /** choice: how many chose each option. */
  choices: Array<{ label: string; count: number }>
  yes: number
  no: number
}

export type EvaluationComment = { key: string; text: string; submittedAt: string | null }

export type EvaluationResults = {
  invited: number
  responses: number
  responseRate: number | null
  templateVersion: number | null
  perQuestion: EvaluationQuestionResult[]
  comments: EvaluationComment[]
  /** How many comments exist, even while they are hidden. */
  commentsTotal: number
  /** True while there are comments but too few responses for them to be shown (anonymity): `comments` is then empty. */
  commentsHidden: boolean
  /** The number of responses from which comments are shown. */
  commentsMinResponses: number | null
  completed: boolean
}

function asKind(v: unknown): EvaluationQuestionKind {
  return v === 'choice' || v === 'text' || v === 'boolean' ? v : 'rating'
}

/** `{ "1": 0, "2": 1, ... }`, `[0, 1, ...]` (index 0 = value 1) or `[{value, count}, ...]` -> five entries. */
function normalizeDistribution(raw: unknown): Array<{ value: number; count: number }> {
  const counts = new Map<number, number>()
  if (Array.isArray(raw)) {
    raw.forEach((item, i) => {
      const rec = asRecord(item)
      if (rec) {
        const v = num(rec.value) ?? num(rec.rating)
        if (v !== null) counts.set(v, int(rec.count))
      } else counts.set(i + 1, int(item))
    })
  } else {
    for (const [k, v] of Object.entries(asRecord(raw) ?? {})) {
      const value = num(k)
      if (value !== null) counts.set(value, int(v))
    }
  }

  return [1, 2, 3, 4, 5].map((value) => ({ value, count: counts.get(value) ?? 0 }))
}

function normalizeChoices(raw: unknown): Array<{ label: string; count: number }> {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        const rec = asRecord(item)
        const label = str(rec?.label_ar) ?? str(rec?.label) ?? str(rec?.value)

        return rec && label ? { label, count: int(rec.count) } : null
      })
      .filter((x): x is { label: string; count: number } => x !== null)
  }

  return Object.entries(asRecord(raw) ?? {}).map(([label, count]) => ({ label, count: int(count) }))
}

function questionResult(raw: unknown): EvaluationQuestionResult | null {
  const q = asRecord(raw)
  const key = str(q?.key)
  if (!q || !key) return null

  return {
    key,
    label: str(q.label_ar) ?? str(q.label) ?? key,
    type: asKind(q.type),
    average: num(q.avg) ?? num(q.average),
    distribution: normalizeDistribution(q.distribution),
    choices: normalizeChoices(q.counts),
    yes: int(q.yes),
    no: int(q.no),
  }
}

export async function fetchAdminProgramEvaluations(courseId: number): Promise<EvaluationResults> {
  const res = await apiClient.get<unknown>(`/admin/programs/${courseId}/evaluations`, QUIET)
  const d = asRecord(unwrapData<unknown>(res.data)) ?? {}
  const invited = int(d.invited)
  const responses = int(d.responses)

  return {
    invited,
    responses,
    responseRate: ratePercent(invited, responses, d.response_rate),
    templateVersion: num(d.template_version),
    perQuestion: list(d.per_question).map(questionResult).filter((q): q is EvaluationQuestionResult => q !== null),
    comments: list(d.comments)
      .map((c) => {
        const r = asRecord(c)
        const text = str(r?.text)

        return r && text ? { key: str(r.key) ?? '', text, submittedAt: str(r.submitted_at) } : null
      })
      .filter((c): c is EvaluationComment => c !== null),
    commentsTotal: int(d.comments_total),
    commentsHidden: d.comments_hidden === true,
    commentsMinResponses: num(d.comments_min_responses),
    completed: d.completed === true,
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------------------------------------------------------------

export type NotificationStatus = 'pending' | 'queued' | 'sent' | 'failed' | 'skipped'
const NOTIFICATION_STATUSES: readonly NotificationStatus[] = ['pending', 'queued', 'sent', 'failed', 'skipped']

export type SnapshotMeeting = { startsAtUtc: string; endsAtUtc: string | null; sequence: number | null }

export type NotificationRow = {
  id: number
  type: string
  typeLabel: string
  recipientName: string | null
  recipientEmail: string
  status: NotificationStatus
  sentAt: string | null
  error: string | null
  /** For an update mail: the schedule before and after. null when the row carries none. */
  snapshot: { previous: SnapshotMeeting[]; next: SnapshotMeeting[] } | null
}

export const NOTIFICATION_TYPE_AR: Record<string, string> = {
  program_schedule_confirmed: 'تأكيد الجدول',
  program_schedule_updated: 'تحديث الجدول',
  program_registration_confirmed: 'تأكيد التسجيل',
  program_evaluation_invite: 'دعوة التقييم',
}

function snapshotMeetings(raw: unknown): SnapshotMeeting[] {
  return list(raw)
    .map((item) => {
      const r = asRecord(item)
      const start = str(r?.starts_at_utc) ?? str(r?.starts_at)

      return r && start ? { startsAtUtc: start, endsAtUtc: str(r.ends_at_utc) ?? str(r.ends_at), sequence: num(r.sequence) } : null
    })
    .filter((m): m is SnapshotMeeting => m !== null)
}

function snapshotOf(raw: unknown): NotificationRow['snapshot'] {
  const r = asRecord(raw)
  if (!r) return null
  const previous = snapshotMeetings(r.previous ?? r.old ?? r.before)
  const next = snapshotMeetings(r.new ?? r.current ?? r.after ?? r.next)

  return previous.length > 0 || next.length > 0 ? { previous, next } : null
}

function notificationRow(raw: unknown): NotificationRow | null {
  const r = asRecord(raw)
  const id = num(r?.id)
  if (!r || id === null) return null
  const type = str(r.type) ?? ''
  const status = String(r.status ?? '')

  return {
    id,
    type,
    typeLabel: str(r.type_label_ar) ?? NOTIFICATION_TYPE_AR[type] ?? type,
    recipientName: str(r.recipient_name),
    recipientEmail: str(r.recipient_email) ?? '—',
    status: (NOTIFICATION_STATUSES as readonly string[]).includes(status) ? (status as NotificationStatus) : 'pending',
    sentAt: str(r.sent_at),
    error: str(r.error),
    snapshot: snapshotOf(r.schedule_snapshot),
  }
}

export async function fetchAdminProgramNotifications(courseId: number, type?: string): Promise<NotificationRow[]> {
  const res = await apiClient.get<unknown>(`/admin/programs/${courseId}/notifications`, { ...QUIET, params: type ? { type } : undefined })

  return readPaginated(res.data).items.map(notificationRow).filter((n): n is NotificationRow => n !== null)
}
