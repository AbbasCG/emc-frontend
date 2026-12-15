import apiClient from '@/api/axios'
import { unwrapData } from '@/api/unwrap'
import { overviewFiltersToParams, type OverviewFilters, type ProgramKind } from '@/api/programsAttendanceOverviewApi'
import { programPath } from '@/utils/programLinks'

/**
 * Programs manager dashboard (round PMD-1):
 * - `GET /admin/programs-dashboard/summary` — quick cards, «الآن والقادم», «يحتاج متابعة», «آخر برنامج انتهى».
 * - `GET /admin/programs-dashboard/programs/{course}/performance` — «الأداء والتسويق» for one program.
 * Same gate as the attendance overview. Every instant is ISO-8601 UTC; the screen formats it in the viewer's zone, and `tz` (the viewer
 * zone) is sent on every request so `from`/`to` are read as LOCAL days in that zone. Payloads are read defensively: anything unreadable
 * becomes a safe default, never a crash and never a made-up number.
 */

// ── types ────────────────────────────────────────────────────────────────────

export type DashInstructor = { id: number; name: string }

export type ReadinessKey = 'join_link' | 'instructor' | 'published' | 'registration'

export type ReadinessCheck = { key: ReadinessKey | 'other'; ok: boolean; label: string }

export type DashOccurrence = {
  id: number
  code: string | null
  sequence: number
  title: string | null
  startsAt: string | null
  endsAt: string | null
  joinOpensAt: string | null
  joinClosesAt: string | null
  status: string
}

export type NowNextItem = {
  courseId: number
  slug: string | null
  title: string
  kind: ProgramKind
  instructor: DashInstructor | null
  occurrence: DashOccurrence
  registered: number
  readiness: { ready: boolean; checks: ReadinessCheck[] }
  /**
   * The program's joining page `/programs/{slug}` (http/https only) — the link staff copy and share; never the external meeting link
   * and never the public `/workshops` or `/courses` page. Null when the server offers no link (an unpublished program).
   */
  shareUrl: string | null
  detailsPath: string
}

export type AttentionType = 'missing_join_link' | 'instructor_invitation_pending' | 'sheet_pending' | 'evaluation_send_failed'
export type DetailsTabKey = 'participants' | 'attendance' | 'evaluations' | 'notifications'

export type AttentionItem = {
  type: AttentionType | 'other'
  severity: 'high' | 'medium'
  courseId: number
  title: string
  kind: ProgramKind
  occurrenceId: number | null
  occurrenceStartsAt: string | null
  dueAt: string | null
  count: number | null
  label: string
  target: { path: string; tab: DetailsTabKey | null; occurrenceId: number | null }
}

export type CountKpi = { count: number; definition: string | null }
export type RateKpi = { part: number; whole: number; rate: number | null; definition: string | null }

export type LastFinishedMeeting = {
  occurrenceId: number
  sequence: number
  title: string | null
  startsAt: string | null
  endsAt: string | null
  confirmed: boolean
  /** null while the meeting's sheet is not approved (never a guessed 0). */
  present: number | null
  absent: number | null
}

export type LastFinished = {
  courseId: number
  slug: string | null
  title: string
  kind: ProgramKind
  instructor: DashInstructor | null
  firstStartsAt: string | null
  lastEndsAt: string | null
  registered: number
  workshop: { presentAuto: number; notJoined: number } | null
  course: { meetings: LastFinishedMeeting[]; uniqueAttendees: number; sheetsPending: number; partial: boolean } | null
  evaluation: { sent: number; answered: number; rate: number | null; state: string | null; stateLabel: string | null; endsAt: string | null }
  detailsPath: string
}

export type DashboardSummary = {
  tz: string | null
  now: string | null
  kpis: {
    upcomingPrograms: CountKpi
    confirmedRegistrations: CountKpi
    attendance: RateKpi
    evaluationResponse: RateKpi
  }
  nowNext: { live: NowNextItem | null; next: NowNextItem | null }
  attention: { items: AttentionItem[]; total: number }
  lastFinished: LastFinished | null
}

export type PerformanceMeeting = {
  occurrenceId: number
  sequence: number
  title: string | null
  startsAt: string | null
  confirmed: boolean
  present: number | null
  absent: number | null
  unmarked: number | null
}

export type RetentionStep = { occurrenceId: number; sequence: number; base: number; retained: number; rate: number | null }

export type PerformanceSources = { dashboard_suggestion: number; whatsapp: number; share_link: number; other: number; unknown: number }

export type ProgramPerformance = {
  program: { courseId: number; slug: string | null; title: string; kind: ProgramKind }
  course: {
    registered: number
    meetings: PerformanceMeeting[]
    retention: RetentionStep[]
    uniqueAttendees: number
    attendedAllConfirmed: number
    confirmedMeetings: number
    totalMeetings: number
    partial: boolean
  } | null
  workshop: {
    registered: number
    presentAuto: number
    notJoined: number
    suggestions: { seen: number; engaged: number; registeredViaSuggestion: number; pendingViaSuggestion: number; joinedAfter: number }
    sources: PerformanceSources
  } | null
  /** The server's own Arabic definitions (key → text), only the readable ones. */
  definitions: { key: string; text: string }[]
}

// ── defensive readers ─────────────────────────────────────────────────────────

type Rec = Record<string, unknown>

function rec(v: unknown): Rec {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {}
}

function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v)

    return Number.isFinite(n) ? n : null
  }

  return null
}

function count(v: unknown): number {
  const n = num(v)

  return n !== null && n >= 0 ? Math.floor(n) : 0
}

function optCount(v: unknown): number | null {
  const n = num(v)

  return n !== null && n >= 0 ? Math.floor(n) : null
}

function id(v: unknown): number | null {
  const n = num(v)

  return n !== null && Number.isInteger(n) && n > 0 ? n : null
}

function rate(v: unknown): number | null {
  const n = num(v)

  return n === null ? null : Math.min(100, Math.max(0, n))
}

function text(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : null
}

/** An ISO instant that really parses, else null (a wrong time is worse than none). */
function instant(v: unknown): string | null {
  const s = text(v)

  return s !== null && !Number.isNaN(new Date(s).getTime()) ? s : null
}

function kind(v: unknown, fallback: ProgramKind = 'course'): ProgramKind {
  return v === 'workshop' || v === 'course' ? v : fallback
}

function instructor(v: unknown): DashInstructor | null {
  const r = rec(v)
  const i = id(r.id)

  return i === null ? null : { id: i, name: text(r.name) ?? `مدرب #${i}` }
}

const DETAILS_PREFIX = '/dashboard/admin/programs/'

/** Only an in-app programs details path is followed; anything else is rebuilt from the id (never an external URL). */
export function safeDetailsPath(v: unknown, courseId: number): string {
  const p = text(v)
  if (p !== null && p.startsWith(DETAILS_PREFIX) && !p.includes('//', 1)) return p.split(/[?#]/)[0]

  return `${DETAILS_PREFIX}${courseId}`
}

function shareUrl(v: unknown): string | null {
  const s = text(v)
  if (s === null) return null
  try {
    const u = new URL(s)

    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null
  } catch {
    return null
  }
}

/**
 * The joining page of a program, on the host the server's link is on. The server's `share_url` (the public `/workshops` or `/courses`
 * page) only tells that the program has a page to share (it is published); what is handed out is `/programs/{slug}`, the same page
 * the program details screen copies. Without a usable slug there is no link.
 */
function joinPageUrl(serverUrl: string | null, slug: string | null): string | null {
  // no slug (or a dot path that would resolve elsewhere) → no joining page to hand out, never the public section page
  if (serverUrl === null || slug === null || slug === '.' || slug === '..') return null
  try {
    return new URL(programPath(slug), serverUrl).href
  } catch {
    return null // a malformed slug never breaks the whole summary
  }
}

const READINESS_KEYS: readonly ReadinessKey[] = ['join_link', 'instructor', 'published', 'registration']

const READINESS_FALLBACK_AR: Record<ReadinessKey, string> = {
  join_link: 'رابط الانضمام',
  instructor: 'المدرب',
  published: 'النشر',
  registration: 'التسجيل',
}

function readiness(v: unknown): NowNextItem['readiness'] {
  const r = rec(v)
  const checks = (Array.isArray(r.checks) ? r.checks : []).flatMap((c): ReadinessCheck[] => {
    const cr = rec(c)
    const key = READINESS_KEYS.find((k) => k === cr.key) ?? 'other'
    const label = text(cr.label_ar) ?? (key === 'other' ? null : READINESS_FALLBACK_AR[key])

    return label === null ? [] : [{ key, ok: cr.ok === true, label }]
  })
  // «جاهز» only when the server says so AND no listed check fails
  const ready = r.ready === true && checks.every((c) => c.ok)

  return { ready, checks }
}

function occurrence(v: unknown): DashOccurrence | null {
  const r = rec(v)
  const oid = id(r.id)
  if (oid === null) return null

  return {
    id: oid,
    code: text(r.code),
    sequence: count(r.sequence),
    title: text(r.title),
    startsAt: instant(r.starts_at),
    endsAt: instant(r.ends_at),
    joinOpensAt: instant(r.join_opens_at),
    joinClosesAt: instant(r.join_closes_at),
    status: text(r.status) ?? 'scheduled',
  }
}

export function normalizeNowNextItem(v: unknown): NowNextItem | null {
  const r = rec(v)
  const cid = id(r.course_id)
  const occ = occurrence(r.occurrence)
  if (cid === null || occ === null) return null
  const slug = text(r.slug)

  return {
    courseId: cid,
    slug,
    title: text(r.title) ?? `برنامج #${cid}`,
    kind: kind(r.kind),
    instructor: instructor(r.instructor),
    occurrence: occ,
    registered: count(r.registered),
    readiness: readiness(r.readiness),
    shareUrl: joinPageUrl(shareUrl(r.share_url), slug),
    detailsPath: safeDetailsPath(r.details_path, cid),
  }
}

const ATTENTION_TYPES: readonly AttentionType[] = ['missing_join_link', 'instructor_invitation_pending', 'sheet_pending', 'evaluation_send_failed']
const DETAILS_TABS: readonly DetailsTabKey[] = ['participants', 'attendance', 'evaluations', 'notifications']

const ATTENTION_FALLBACK_AR: Record<AttentionType, string> = {
  missing_join_link: 'لقاء قريب بلا رابط انضمام',
  instructor_invitation_pending: 'دعوة المدرب لم تُقبل بعد',
  sheet_pending: 'كشف حضور بانتظار الحفظ',
  evaluation_send_failed: 'تعذّر إرسال دعوات التقييم',
}

export function normalizeAttentionItem(v: unknown): AttentionItem | null {
  const r = rec(v)
  const cid = id(r.course_id)
  if (cid === null) return null
  const type = ATTENTION_TYPES.find((t) => t === r.type) ?? 'other'
  const label = text(r.label_ar) ?? (type === 'other' ? null : ATTENTION_FALLBACK_AR[type])
  if (label === null) return null
  const t = rec(r.target)

  return {
    type,
    severity: r.severity === 'high' ? 'high' : 'medium',
    courseId: cid,
    title: text(r.title) ?? `برنامج #${cid}`,
    kind: kind(r.kind),
    occurrenceId: id(r.occurrence_id),
    occurrenceStartsAt: instant(r.occurrence_starts_at),
    dueAt: instant(r.due_at),
    count: optCount(r.count),
    label,
    target: {
      path: safeDetailsPath(t.path, cid),
      tab: DETAILS_TABS.find((k) => k === t.tab) ?? null,
      occurrenceId: id(t.occurrence_id),
    },
  }
}

/** `target.path?tab=…&occurrence=…` — the details page's own params (`tab`, `occurrence` read by parseOccurrenceParam). */
export function attentionHref(item: AttentionItem): string {
  const q = new URLSearchParams()
  if (item.target.tab) q.set('tab', item.target.tab)
  if (item.target.occurrenceId !== null) q.set('occurrence', String(item.target.occurrenceId))
  const qs = q.toString()

  return qs ? `${item.target.path}?${qs}` : item.target.path
}

function lastFinished(v: unknown): LastFinished | null {
  const r = rec(v)
  const cid = id(r.course_id)
  if (cid === null) return null
  const w = r.workshop !== null && typeof r.workshop === 'object' ? rec(r.workshop) : null
  const c = r.course !== null && typeof r.course === 'object' ? rec(r.course) : null
  const k = kind(r.kind, w !== null ? 'workshop' : 'course')
  const ev = rec(r.evaluation)

  const meetings = c !== null && Array.isArray(c.meetings)
    ? c.meetings
        .map((m): LastFinishedMeeting | null => {
          const mr = rec(m)
          const oid = id(mr.occurrence_id)
          if (oid === null) return null
          const confirmed = mr.confirmed === true

          return {
            occurrenceId: oid,
            sequence: count(mr.sequence),
            title: text(mr.title),
            startsAt: instant(mr.starts_at),
            endsAt: instant(mr.ends_at),
            confirmed,
            // counts come ONLY from an approved sheet
            present: confirmed ? optCount(mr.present) : null,
            absent: confirmed ? optCount(mr.absent) : null,
          }
        })
        .filter((m): m is LastFinishedMeeting => m !== null)
        .sort((a, b) => a.sequence - b.sequence)
    : []
  const sheetsPending = c !== null ? count(c.sheets_pending) : 0

  return {
    courseId: cid,
    slug: text(r.slug),
    title: text(r.title) ?? `برنامج #${cid}`,
    kind: k,
    instructor: instructor(r.instructor),
    firstStartsAt: instant(r.first_starts_at),
    lastEndsAt: instant(r.last_ends_at),
    registered: count(r.registered),
    workshop: k === 'workshop' && w !== null ? { presentAuto: count(w.present_auto), notJoined: count(w.not_joined) } : null,
    course: k === 'course' && c !== null
      ? {
          meetings,
          uniqueAttendees: count(c.unique_attendees),
          sheetsPending,
          // the server's flag (= a started meeting whose sheet is not approved), or a pending sheet it counted
          partial: c.partial === true || sheetsPending > 0,
        }
      : null,
    evaluation: {
      sent: count(ev.sent),
      answered: count(ev.answered),
      rate: rate(ev.rate),
      state: text(ev.state),
      stateLabel: text(ev.state_label_ar),
      endsAt: instant(ev.ends_at),
    },
    detailsPath: safeDetailsPath(r.details_path, cid),
  }
}

function countKpi(v: unknown): CountKpi {
  const r = rec(v)

  return { count: count(r.count), definition: text(r.definition_ar) }
}

function rateKpi(v: unknown, partKey: string, wholeKey: string): RateKpi {
  const r = rec(v)
  const whole = count(r[wholeKey])

  return { part: count(r[partKey]), whole, rate: whole > 0 ? rate(r.rate) : null, definition: text(r.definition_ar) }
}

export function normalizeDashboardSummary(payload: unknown): DashboardSummary {
  const root = rec(unwrapData<unknown>(payload))
  const k = rec(root.kpis)
  const nn = rec(root.now_next)
  const att = rec(root.attention)
  const items = (Array.isArray(att.items) ? att.items : []).map(normalizeAttentionItem).filter((x): x is AttentionItem => x !== null)

  return {
    tz: text(rec(root.filters).tz),
    now: instant(root.now),
    kpis: {
      upcomingPrograms: countKpi(k.upcoming_programs),
      confirmedRegistrations: countKpi(k.confirmed_registrations),
      attendance: rateKpi(k.attendance, 'present', 'registered'),
      evaluationResponse: rateKpi(k.evaluation_response, 'answered', 'sent'),
    },
    nowNext: { live: normalizeNowNextItem(nn.live), next: normalizeNowNextItem(nn.next) },
    attention: { items, total: Math.max(items.length, count(att.total)) },
    lastFinished: lastFinished(root.last_finished),
  }
}

function sources(v: unknown): PerformanceSources {
  const r = rec(v)

  return {
    dashboard_suggestion: count(r.dashboard_suggestion),
    whatsapp: count(r.whatsapp),
    share_link: count(r.share_link),
    other: count(r.other),
    unknown: count(r.unknown),
  }
}

export function normalizeProgramPerformance(payload: unknown, fallbackId: number): ProgramPerformance {
  const root = rec(unwrapData<unknown>(payload))
  const p = rec(root.program)
  const cid = id(p.course_id) ?? fallbackId
  const c = root.course !== null && typeof root.course === 'object' ? rec(root.course) : null
  const w = root.workshop !== null && typeof root.workshop === 'object' ? rec(root.workshop) : null
  const k = kind(p.kind, w !== null ? 'workshop' : 'course')

  const meetings = c !== null && Array.isArray(c.meetings)
    ? c.meetings
        .map((m): PerformanceMeeting | null => {
          const mr = rec(m)
          const oid = id(mr.occurrence_id)
          if (oid === null) return null
          const confirmed = mr.confirmed === true

          return {
            occurrenceId: oid,
            sequence: count(mr.sequence),
            title: text(mr.title),
            startsAt: instant(mr.starts_at),
            confirmed,
            present: confirmed ? optCount(mr.present) : null,
            absent: confirmed ? optCount(mr.absent) : null,
            unmarked: confirmed ? optCount(mr.unmarked) : null,
          }
        })
        .filter((m): m is PerformanceMeeting => m !== null)
        .sort((a, b) => a.sequence - b.sequence)
    : []
  const retention = c !== null && Array.isArray(c.retention)
    ? c.retention
        .map((s): RetentionStep | null => {
          const sr = rec(s)
          const oid = id(sr.occurrence_id)
          if (oid === null) return null
          const base = count(sr.base)

          return { occurrenceId: oid, sequence: count(sr.sequence), base, retained: Math.min(base, count(sr.retained)), rate: base > 0 ? rate(sr.rate) : null }
        })
        .filter((s): s is RetentionStep => s !== null)
        .sort((a, b) => a.sequence - b.sequence)
    : []
  const sug = w !== null ? rec(w.suggestions) : {}
  const defs = rec(root.definitions)

  return {
    program: { courseId: cid, slug: text(p.slug), title: text(p.title) ?? `برنامج #${cid}`, kind: k },
    course: k === 'course' && c !== null
      ? {
          registered: count(c.registered),
          meetings,
          retention,
          uniqueAttendees: count(c.unique_attendees),
          attendedAllConfirmed: count(c.attended_all_confirmed),
          confirmedMeetings: count(c.confirmed_meetings),
          totalMeetings: Math.max(count(c.total_meetings), meetings.length),
          // trusted as sent: it means a STARTED meeting whose sheet is not approved (a meeting still to come is not «partial»)
          partial: c.partial === true,
        }
      : null,
    workshop: k === 'workshop' && w !== null
      ? {
          registered: count(w.registered),
          presentAuto: count(w.present_auto),
          notJoined: count(w.not_joined),
          suggestions: {
            seen: count(sug.seen),
            engaged: count(sug.engaged),
            registeredViaSuggestion: count(sug.registered_via_suggestion),
            pendingViaSuggestion: count(sug.pending_via_suggestion),
            joinedAfter: count(sug.joined_after),
          },
          sources: sources(w.sources),
        }
      : null,
    definitions: Object.entries(defs).flatMap(([key, value]) => {
      const t = text(value)

      return t === null ? [] : [{ key, text: t.slice(0, 400) }]
    }),
  }
}

// ── requests ──────────────────────────────────────────────────────────────────

/** The dashboard's period/type/instructor filters + the viewer zone. Focus and page belong to the programs table only. */
export function summaryParams(filters: OverviewFilters, tz: string): Record<string, string | number> {
  const { from, to, program_type, instructor_id } = overviewFiltersToParams({ ...filters, focus: null, page: 1 })
  const params: Record<string, string | number> = { tz }
  if (from !== undefined) params.from = from
  if (to !== undefined) params.to = to
  if (program_type !== undefined) params.program_type = program_type
  if (instructor_id !== undefined) params.instructor_id = instructor_id

  return params
}

export async function fetchDashboardSummary(filters: OverviewFilters, tz: string): Promise<DashboardSummary> {
  const res = await apiClient.get<unknown>('/admin/programs-dashboard/summary', { params: summaryParams(filters, tz), skipErrorToast: true })

  return normalizeDashboardSummary(res.data)
}

export async function fetchProgramPerformance(courseId: number, tz: string): Promise<ProgramPerformance> {
  const res = await apiClient.get<unknown>(`/admin/programs-dashboard/programs/${courseId}/performance`, { params: { tz }, skipErrorToast: true })

  return normalizeProgramPerformance(res.data, courseId)
}
