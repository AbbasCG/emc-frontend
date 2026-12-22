import apiClient from './axios'

/**
 * «دعوة مدرب جديد»: from inside course creation (an invitation for a course), and from the instructors page (an invitation with no
 * course: the instructor completes the profile and can then be chosen in any program).
 *
 * Staff side (auth): look an email up, create the invitation (for a course, or with none), list / resend / cancel it.
 * Public side (no auth): the page behind the link inspects the token and accepts it. The token travels in the request BODY only
 * (never a URL, so it is in no access log) and nothing in this module stores it.
 *
 * The permission the server enforces for the staff calls; the UI uses it to hide the entry point (the server re-checks everything).
 */
export const INSTRUCTOR_INVITATIONS_PERMISSION = 'instructor_invitations.manage'

/** The roles the server's invitation routes admit (`role:` middleware); the permission is required on top of the role. */
const INVITING_ROLES = new Set(['admin', 'super_admin', 'tech_admin', 'department_manager', 'programs_manager'])
/** Same rule the backend uses: the root roles bypass the permission check (but still have to be in the role list). */
const ROOT_ROLES = new Set(['super_admin', 'tech_admin'])

/**
 * Whether to SHOW the invitation entry points (course form, instructors page). Mirrors the server gate: one of the admitted roles AND
 * the permission (root roles bypass the permission). The server enforces it on every call regardless.
 */
export function canManageInstructorInvitations(viewer: { role?: string | null; permissions?: readonly string[] | null } | null | undefined): boolean {
  if (!viewer?.role || !INVITING_ROLES.has(viewer.role)) return false
  if (ROOT_ROLES.has(viewer.role)) return true

  return viewer.permissions?.includes(INSTRUCTOR_INVITATIONS_PERMISSION) === true
}

/** Owner decision: the course-less entry (instructors page) is for the platform admins only, never the program/department/tech roles. */
const STANDALONE_INVITING_ROLES = new Set(['admin', 'super_admin'])

/**
 * Whether to SHOW the course-less entry points on the instructors page («دعوة مدرب جديد», «الدعوات المرسلة», the standalone dialog):
 * admin or super_admin only, on top of the course-form gate (so admin still needs the permission; super_admin bypasses it as a root
 * role). The course form keeps {@link canManageInstructorInvitations}. The server re-checks every call.
 */
export function canManageStandaloneInstructorInvitations(viewer: { role?: string | null; permissions?: readonly string[] | null } | null | undefined): boolean {
  if (!viewer?.role || !STANDALONE_INVITING_ROLES.has(viewer.role)) return false

  return canManageInstructorInvitations(viewer)
}

const QUIET = { skipErrorToast: true } as Record<string, unknown>

// ---------------------------------------------------------------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------------------------------------------------------------

export type InvitationState = 'pending' | 'completed' | 'expired' | 'cancelled' | 'needs_review'
/** `skipped` = the email settings held the message back (a central pause); it is not a failure and not a delivery. */
export type InvitationMailState = 'none' | 'queued' | 'sent' | 'failed' | 'skipped'

export const INVITATION_STATE_LABEL_AR: Record<InvitationState, string> = {
  pending: 'بانتظار إكمال البيانات',
  completed: 'اكتملت',
  expired: 'انتهت',
  cancelled: 'أُلغيت',
  needs_review: 'بحاجة لمراجعة',
}

export type InvitationMail = {
  state: InvitationMailState
  queuedAt: string | null
  sentAt: string | null
  failedAt: string | null
  /** An Arabic reason, only when the message failed. */
  error: string | null
}

export type InvitationPanel = {
  id: number
  courseId: number | null
  email: string
  state: InvitationState
  stateLabel: string
  createdAt: string | null
  createdBy: string | null
  expiresAt: string | null
  completedAt: string | null
  cancelledAt: string | null
  mail: InvitationMail
  can: { resend: boolean; cancel: boolean }
  /** Only for `needs_review`: why an account has to be looked at by an authorised admin. Never carries the account's role or id. */
  review: { reasonAr: string | null } | null
}

/** `needs_review` = the email belongs to an existing account that is not an instructor: the server reveals nothing more (no role, no status). */
export type LookupState = 'available' | 'instructor' | 'needs_review' | 'open_invitation'

export type InvitationLookup = {
  state: LookupState
  /** `id` is null when the account has the instructor role but no instructor profile row yet: it cannot be chosen for a course. */
  instructor: { id: number | null; name: string; email: string } | null
  invitation: InvitationPanel | null
}

/** Why a staff call was refused, as a machine code (`instructor_exists`, `account_needs_review`, `course_has_instructor`, …). */
export class InstructorInvitationError extends Error {
  readonly code: string | null
  readonly status: number | null
  /** The invitation row the server returned with the refusal (e.g. one that moved to `needs_review`). */
  readonly panel: InvitationPanel | null
  readonly instructor: { id: number; name: string; email: string } | null
  /** Seconds to wait before retrying (a 429 `throttled`), when the server said. */
  readonly retryAfter: number | null
  /** For `invitation_expired`: why the expired link could not be renewed right now (`throttled` | `mail_paused`). */
  readonly reason: string | null
  /** For `email_has_open_invitation`: the open invitation is a course-less one (sent from the instructors page). */
  readonly withoutCourse: boolean

  constructor(
    message: string,
    opts: {
      code?: string | null
      status?: number | null
      panel?: InvitationPanel | null
      instructor?: { id: number; name: string; email: string } | null
      retryAfter?: number | null
      reason?: string | null
      withoutCourse?: boolean
    } = {},
  ) {
    super(message)
    this.code = opts.code ?? null
    this.status = opts.status ?? null
    this.panel = opts.panel ?? null
    this.instructor = opts.instructor ?? null
    this.retryAfter = opts.retryAfter ?? null
    this.reason = opts.reason ?? null
    this.withoutCourse = opts.withoutCourse ?? false
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Normalisers (tolerant: a missing field never throws)
// ---------------------------------------------------------------------------------------------------------------------------------

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v : null
}

function bool(v: unknown): boolean {
  return v === true || v === 1 || v === '1'
}

/** `{ success, data: {…} }` and a bare object both read the same. */
function readData(body: unknown): Record<string, unknown> {
  const root = asRecord(body)
  if (!root) return {}
  const data = asRecord(root.data)

  return data ?? root
}

const STATES: readonly InvitationState[] = ['pending', 'completed', 'expired', 'cancelled', 'needs_review']
const MAIL_STATES: readonly InvitationMailState[] = ['none', 'queued', 'sent', 'failed', 'skipped']

export function normalizeInvitationPanel(raw: unknown): InvitationPanel | null {
  const o = asRecord(raw)
  if (!o) return null
  const id = Number(o.id)
  if (!Number.isFinite(id) || id <= 0) return null

  const stateRaw = String(o.state ?? '')
  const state: InvitationState = (STATES as readonly string[]).includes(stateRaw) ? (stateRaw as InvitationState) : 'needs_review'
  const mailRaw = asRecord(o.mail) ?? {}
  const mailStateRaw = String(mailRaw.state ?? 'none')
  const can = asRecord(o.can) ?? {}
  const courseId = Number(o.course_id)

  return {
    id,
    courseId: Number.isFinite(courseId) && courseId > 0 ? courseId : null,
    email: str(o.email) ?? '',
    state,
    stateLabel: str(o.state_label_ar) ?? INVITATION_STATE_LABEL_AR[state],
    createdAt: str(o.created_at),
    createdBy: typeof o.created_by === 'string' ? o.created_by : asRecord(o.created_by) ? str(asRecord(o.created_by)?.name) : null,
    expiresAt: str(o.expires_at),
    completedAt: str(o.completed_at),
    cancelledAt: str(o.cancelled_at),
    mail: {
      state: (MAIL_STATES as readonly string[]).includes(mailStateRaw) ? (mailStateRaw as InvitationMailState) : 'none',
      queuedAt: str(mailRaw.queued_at),
      sentAt: str(mailRaw.sent_at),
      failedAt: str(mailRaw.failed_at),
      error: str(mailRaw.error_ar) ?? str(mailRaw.error),
    },
    can: { resend: bool(can.resend), cancel: bool(can.cancel) },
    // the server may send nothing but the reason; any account_role / account_id that slips in is deliberately ignored
    review: asRecord(o.review) ? { reasonAr: str(asRecord(o.review)?.reason_ar) } : null,
  }
}

function normalizeInstructor(raw: unknown): { id: number; name: string; email: string } | null {
  const o = asRecord(raw)
  if (!o) return null
  const id = Number(o.id)
  if (!Number.isFinite(id) || id <= 0) return null

  return { id, name: str(o.name) ?? '', email: str(o.email) ?? '' }
}

/** The lookup's instructor: unlike a refusal's, it may have no profile id yet. */
function normalizeLookupInstructor(raw: unknown): { id: number | null; name: string; email: string } | null {
  const o = asRecord(raw)
  if (!o) return null
  const id = Number(o.id)

  return { id: Number.isFinite(id) && id > 0 ? id : null, name: str(o.name) ?? '', email: str(o.email) ?? '' }
}

const LOOKUP_STATES: readonly LookupState[] = ['available', 'instructor', 'needs_review', 'open_invitation']
/** States an older server used for the same situation: all of them read as the one neutral «needs review». */
const LEGACY_REVIEW_STATES = new Set(['other_role', 'disabled', 'deleted'])

function asLookupState(v: unknown): LookupState {
  const s = String(v ?? '')
  if (LEGACY_REVIEW_STATES.has(s)) return 'needs_review'

  return (LOOKUP_STATES as readonly string[]).includes(s) ? (s as LookupState) : 'available'
}

/** Arabic fallbacks for the refusals the UI tells apart, used only when the server sent no message of its own. */
const CODE_FALLBACK: Record<string, string> = {
  course_not_draft: 'الدعوة متاحة للدورات في حالة المسودة فقط.',
  throttled: 'محاولات كثيرة خلال وقت قصير.',
  invitation_expired: 'انتهت صلاحية الدعوة السابقة لهذا البريد ولم يمكن تجديدها الآن.',
  mail_paused: 'الإرسال موقوف من إعدادات البريد، فلا يمكن إعادة إرسال الدعوة الآن.',
  email_has_open_invitation: 'توجد دعوة مفتوحة لهذا البريد.',
}

function retryAfterSeconds(response: { headers?: unknown }, body: Record<string, unknown>, data: Record<string, unknown>): number | null {
  const headers = asRecord(response.headers) ?? {}
  const raw = body.retry_after ?? data.retry_after ?? headers['retry-after'] ?? headers['Retry-After']
  const n = Number(raw)

  return Number.isFinite(n) && n > 0 ? Math.ceil(n) : null
}

/** The first message of a Laravel `errors` bag: the given field's first, otherwise any field's. */
function firstFieldError(raw: unknown, prefer: string): string | null {
  const errors = asRecord(raw)
  if (!errors) return null
  const first = (v: unknown): string | null => str(Array.isArray(v) ? v[0] : v)

  return first(errors[prefer]) ?? Object.values(errors).map(first).find((m): m is string => m != null) ?? null
}

/** Turns a failed staff call into an InstructorInvitationError carrying the server's Arabic message and `code`. */
function toInvitationError(e: unknown, fallback: string): unknown {
  const response = (e as { response?: { status?: number; data?: unknown; headers?: unknown } })?.response
  if (!response) return e
  const body = asRecord(response.data) ?? {}
  const data = asRecord(body.data) ?? {}
  // Laravel's own throttle answers 429 without our code
  const code = str(body.code) ?? str(data.code) ?? (response.status === 429 ? 'throttled' : null)
  // a plain validation refusal (422, no code of ours): the server's own message for the email field, not Laravel's summary line
  const fieldMessage = !code && response.status === 422 ? firstFieldError(body.errors ?? data.errors, 'email') : null
  const message = fieldMessage ?? str(body.message) ?? str(data.message) ?? (code ? CODE_FALLBACK[code] : undefined) ?? fallback
  // an open invitation of ANOTHER course is never shown: the refusal is generic on purpose
  const panel = code === 'email_has_open_invitation'
    ? null
    : normalizeInvitationPanel(body.invitation ?? body.panel ?? data.invitation ?? data.panel ?? (data.id !== undefined ? data : null))
  const instructor = normalizeInstructor(body.instructor ?? data.instructor)
  const reason = str(body.reason) ?? str(data.reason)
  const retryAfter = code === 'throttled' || (code === 'invitation_expired' && reason === 'throttled') ? retryAfterSeconds(response, body, data) : null

  const withoutCourse = code === 'email_has_open_invitation' && (bool(body.without_course) || bool(data.without_course))

  return new InstructorInvitationError(message, { code, status: response.status ?? null, panel, instructor, retryAfter, reason: code === 'invitation_expired' ? reason : null, withoutCourse })
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Staff calls
// ---------------------------------------------------------------------------------------------------------------------------------

/**
 * POST with the email in the body (never in a URL, so it is in no access log). With `courseId` the server answers about THIS course:
 * an open invitation on it comes back with its panel; one on another course comes back as `open_invitation` with no panel.
 * `withoutCourse` (the instructors page's «دعوة مدرب جديد» only) sends `without_course: true`: the server then describes a course-less
 * open invitation with its full panel (admin with the permission / super_admin). Without the flag, as from the course form, a course-less
 * one is a bare `{state: open_invitation}` for everyone.
 */
export async function lookupInstructorEmail(
  email: string,
  courseId?: number | null,
  opts: { withoutCourse?: boolean } = {},
): Promise<InvitationLookup> {
  try {
    const body: Record<string, unknown> = { email }
    if (courseId != null && courseId > 0) body.course_id = courseId
    if (opts.withoutCourse === true) body.without_course = true
    const res = await apiClient.post<unknown>('/admin/instructor-invitations/lookup', body, QUIET)
    const d = readData(res.data)

    return {
      state: asLookupState(d.state),
      instructor: normalizeLookupInstructor(d.instructor),
      invitation: normalizeInvitationPanel(d.invitation),
    }
  } catch (e) {
    throw toInvitationError(e, 'تعذّر فحص البريد الآن.')
  }
}

/** `null` when the course has no invitation yet. */
export async function fetchCourseInstructorInvitation(courseId: number): Promise<InvitationPanel | null> {
  try {
    const res = await apiClient.get<unknown>(`/admin/courses/${courseId}/instructor-invitation`, QUIET)
    const root = asRecord(res.data)

    return normalizeInvitationPanel(root && 'data' in root ? root.data : root)
  } catch (e) {
    throw toInvitationError(e, 'تعذّر تحميل حالة الدعوة.')
  }
}

/** What happened to the message: `queued` (on its way), `skipped` (the email settings are paused), `failed` (it could not be queued). null = the server did not say. */
export type MailOutcome = 'queued' | 'skipped' | 'failed'

function readMailOutcome(root: Record<string, unknown> | null): MailOutcome | null {
  const raw = root?.mail_state ?? asRecord(root?.data)?.mail_state
  if (raw === 'queued' || raw === 'skipped' || raw === 'failed') return raw

  return null
}

function readMailQueued(root: Record<string, unknown> | null): boolean | null {
  const flag = root?.mail_queued ?? asRecord(root?.data)?.mail_queued

  return typeof flag === 'boolean' ? flag : null
}

export type CreatedInvitation = {
  panel: InvitationPanel
  /** false = an invitation for this email already existed on the course. */
  created: boolean
  /** true = that invitation had EXPIRED and was renewed (new link, message sent again); `mailState` says how the sending went. */
  renewed: boolean
  /** The server's `mail_queued`: false = the invitation is saved but no message went out. null = not reported. */
  mailQueued: boolean | null
  mailState: MailOutcome | null
}

export type ResentInvitation = { panel: InvitationPanel; mailQueued: boolean | null; mailState: MailOutcome | null }

async function postCreate(path: string, email: string): Promise<CreatedInvitation> {
  try {
    const res = await apiClient.post<unknown>(path, { email }, QUIET)
    const root = asRecord(res.data)
    const panel = normalizeInvitationPanel(root && 'data' in root ? root.data : root)
    if (!panel) throw new InstructorInvitationError('تعذّر قراءة ردّ الخادم عن الدعوة.')

    return { panel, created: res.status === 201, renewed: root?.renewed === true, mailQueued: readMailQueued(root), mailState: readMailOutcome(root) }
  } catch (e) {
    if (e instanceof InstructorInvitationError) throw e
    throw toInvitationError(e, 'تعذّر إنشاء الدعوة.')
  }
}

/** 201 for a new invitation; 200 with the SAME panel when an identical open one exists (no second message is sent). */
export function createInstructorInvitation(courseId: number, email: string): Promise<CreatedInvitation> {
  return postCreate(`/admin/courses/${courseId}/instructor-invitations`, email)
}

/**
 * An invitation with NO course (from the instructors page): the same answers and refusals as the course route (201 / 200 + renewed,
 * mail state, `instructor_exists`, `account_needs_review`, `email_has_open_invitation`, `throttled`, 422).
 */
export function createStandaloneInstructorInvitation(email: string): Promise<CreatedInvitation> {
  return postCreate('/admin/instructor-invitations', email)
}

async function panelAction(path: string, fallback: string): Promise<ResentInvitation> {
  try {
    const res = await apiClient.post<unknown>(path, {}, QUIET)
    const root = asRecord(res.data)
    const panel = normalizeInvitationPanel(root && 'data' in root ? root.data : root)
    if (!panel) throw new InstructorInvitationError('تعذّر قراءة ردّ الخادم عن الدعوة.')

    return { panel, mailQueued: readMailQueued(root), mailState: readMailOutcome(root) }
  } catch (e) {
    if (e instanceof InstructorInvitationError) throw e
    throw toInvitationError(e, fallback)
  }
}

/** The invitation's own routes: under its course, or the course-less ones (`courseId` null). */
function invitationPath(courseId: number | null, invitationId: number, action: 'resend' | 'cancel'): string {
  return courseId != null && courseId > 0
    ? `/admin/courses/${courseId}/instructor-invitations/${invitationId}/${action}`
    : `/admin/instructor-invitations/${invitationId}/${action}`
}

/** Rotates the token (the previous link stops working) and queues a new message. `courseId` null = a course-less invitation. */
export function resendInstructorInvitation(courseId: number | null, invitationId: number): Promise<ResentInvitation> {
  return panelAction(invitationPath(courseId, invitationId, 'resend'), 'تعذّرت إعادة إرسال الدعوة.')
}

/** `courseId` null = a course-less invitation. */
export async function cancelInstructorInvitation(courseId: number | null, invitationId: number): Promise<InvitationPanel> {
  return (await panelAction(invitationPath(courseId, invitationId, 'cancel'), 'تعذّر إلغاء الدعوة.')).panel
}

export type InvitationListFilter = 'all' | InvitationState

export type InvitationPage = {
  items: InvitationPanel[]
  currentPage: number
  lastPage: number
  total: number
  /** How many invitations are in each state (all pages), when the server sent them. */
  counts: Partial<Record<InvitationState, number>>
}

function positiveInt(v: unknown, fallback: number): number {
  const n = Number(v)

  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : fallback
}

/**
 * The course-less invitations, newest first, one page at a time. Reads a Laravel paginator in any of its usual envelopes:
 * `{ data: [...], meta: {...} }`, `{ data: { data: [...], current_page, ... } }`, or a bare list.
 */
export async function listStandaloneInstructorInvitations(params: { state?: InvitationListFilter; page?: number } = {}): Promise<InvitationPage> {
  const query: Record<string, string | number> = {}
  if (params.state && params.state !== 'all') query.state = params.state
  if (params.page && params.page > 1) query.page = params.page
  try {
    const res = await apiClient.get<unknown>('/admin/instructor-invitations', { ...QUIET, params: query })
    const root = asRecord(res.data)
    const inner = asRecord(root?.data)
    const list: unknown[] = Array.isArray(res.data) ? res.data
      : Array.isArray(root?.data) ? (root?.data as unknown[])
      : Array.isArray(inner?.data) ? (inner?.data as unknown[])
      : Array.isArray(root?.items) ? (root?.items as unknown[])
      : []
    const meta = asRecord(root?.meta) ?? asRecord(inner?.meta) ?? inner ?? root ?? {}
    const items = list.map(normalizeInvitationPanel).filter((p): p is InvitationPanel => p != null)
    const currentPage = positiveInt(meta.current_page, params.page ?? 1)
    const countsRaw = asRecord(root?.counts) ?? asRecord(inner?.counts) ?? {}
    const counts: Partial<Record<InvitationState, number>> = {}
    for (const st of STATES) {
      const n = Number(countsRaw[st])
      if (countsRaw[st] != null && Number.isFinite(n) && n >= 0) counts[st] = n
    }

    return {
      items,
      currentPage,
      // may be below currentPage when the last row of the last page went away (the list then steps back)
      lastPage: positiveInt(meta.last_page, currentPage),
      total: Number.isFinite(Number(meta.total)) ? Number(meta.total) : items.length,
      counts,
    }
  } catch (e) {
    throw toInvitationError(e, 'تعذّر تحميل الدعوات المرسلة.')
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Public calls (the link in the message)
// ---------------------------------------------------------------------------------------------------------------------------------

export type PublicInvitationState = 'valid' | 'expired' | 'used' | 'cancelled' | 'unavailable' | 'needs_review'
export type UnusableInvitationState = Exclude<PublicInvitationState, 'valid'>

export type PublicInvitationInspection = {
  state: PublicInvitationState
  courseTitle: string | null
  emailMasked: string | null
  expiresAt: string | null
  /** Extra profile fields the server wants on top of name / specialty / bio / photo / password. */
  requiredFields: string[]
  /** The server's limits for the form (`name`, `title`, `bio` lengths); empty when it sent none. */
  limits: Record<string, number>
}

/** Thrown by acceptInstructorInvitation. `kind: 'link'` = the link itself is no longer usable; `'validation'` = a rejected field. */
export class InstructorAcceptError extends Error {
  readonly kind: 'link' | 'validation'
  readonly state: UnusableInvitationState | null
  readonly code: string | null
  readonly fieldErrors: Record<string, string>

  constructor(message: string, opts: { kind: 'link' | 'validation'; state?: UnusableInvitationState | null; code?: string | null; fieldErrors?: Record<string, string> }) {
    super(message)
    this.kind = opts.kind
    this.state = opts.state ?? null
    this.code = opts.code ?? null
    this.fieldErrors = opts.fieldErrors ?? {}
  }
}

const PUBLIC_STATES: readonly PublicInvitationState[] = ['valid', 'expired', 'used', 'cancelled', 'unavailable', 'needs_review']

function asPublicState(v: unknown): PublicInvitationState {
  const s = typeof v === 'string' ? v.replace(/^invitation_/, '') : ''
  if ((PUBLIC_STATES as readonly string[]).includes(s)) return s as PublicInvitationState
  if (s === 'invalid' || s === 'revoked' || s === 'not_found') return 'unavailable'

  return 'unavailable'
}

export async function inspectInstructorInvitation(token: string): Promise<PublicInvitationInspection> {
  const none: PublicInvitationInspection = { state: 'unavailable', courseTitle: null, emailMasked: null, expiresAt: null, requiredFields: [], limits: {} }
  if (!token) return none

  try {
    const res = await apiClient.post<unknown>('/instructor-invitations/inspect', { token }, QUIET)
    const d = readData(res.data)

    return {
      state: asPublicState(d.state ?? d.status),
      // a course-less invitation has no course at all: `course_title` / `course` missing or null
      courseTitle: d.with_course === false ? null : str(d.course_title) ?? str(asRecord(d.course)?.title),
      emailMasked: str(d.email_masked),
      expiresAt: str(d.expires_at),
      requiredFields: Array.isArray(d.required_fields) ? d.required_fields.filter((f): f is string => typeof f === 'string') : [],
      limits: Object.fromEntries(Object.entries(asRecord(d.limits) ?? {}).filter((e): e is [string, number] => typeof e[1] === 'number')),
    }
  } catch (e) {
    const response = (e as { response?: { status?: number; data?: unknown } })?.response
    // the server's own answer for an unusable link (404 / 410) says which kind; anything else (network, 5xx) is an error to show
    if (response?.status === 410 || response?.status === 404) {
      const d = readData(response.data)

      return { ...none, state: asPublicState(d.state ?? d.status ?? asRecord(response.data)?.state ?? asRecord(response.data)?.code) }
    }
    throw e
  }
}

export type InstructorAcceptInput = {
  token: string
  name: string
  title: string
  bio: string
  password: string
  passwordConfirmation: string
  image: File | null
  /** Both must be true: the terms + privacy policy, and being old enough (or a guardian). The server refuses the acceptance without them. */
  termsAccepted: boolean
  ageConfirmed: boolean
  /** Any extra profile field the server listed in `required_fields`. */
  extra: Record<string, string>
  /** ISO 3166-1 alpha-2 country, the city, and the IANA time zone the instructor confirmed (program times are shown to them in it). */
  countryCode: string
  city: string
  timezone: string
}

export type InstructorAcceptResult = { message: string | null; loginUrl: string | null }

const LINK_CODES = new Set(['expired', 'used', 'cancelled', 'unavailable', 'needs_review', 'invalid', 'revoked', 'not_found'])

export async function acceptInstructorInvitation(input: InstructorAcceptInput): Promise<InstructorAcceptResult> {
  const fd = new FormData()
  fd.append('token', input.token)
  fd.append('name', input.name)
  fd.append('title', input.title)
  fd.append('bio', input.bio)
  fd.append('password', input.password)
  fd.append('password_confirmation', input.passwordConfirmation)
  fd.append('terms_accepted', input.termsAccepted ? '1' : '0')
  fd.append('age_confirmed', input.ageConfirmed ? '1' : '0')
  for (const [k, v] of Object.entries(input.extra)) fd.append(k, v)
  fd.append('country_code', input.countryCode)
  fd.append('city', input.city)
  fd.append('timezone', input.timezone)
  if (input.image) fd.append('image', input.image)

  try {
    const res = await apiClient.post<unknown>('/instructor-invitations/accept', fd, QUIET)
    const root = asRecord(res.data) ?? {}
    const d = readData(res.data)

    return { message: str(root.message) ?? str(d.message), loginUrl: str(root.login_url) ?? str(d.login_url) }
  } catch (e) {
    const response = (e as { response?: { status?: number; data?: unknown } })?.response
    const body = asRecord(response?.data) ?? {}
    const data = asRecord(body.data) ?? {}
    const code = (str(body.code) ?? str(data.code) ?? '').replace(/^invitation_/, '')
    const message = str(body.message) ?? str(data.message)

    if (code && LINK_CODES.has(code)) {
      throw new InstructorAcceptError(message ?? 'رابط الدعوة غير صالح.', { kind: 'link', state: asPublicState(code) as UnusableInvitationState, code })
    }
    if (response?.status === 410) {
      throw new InstructorAcceptError(message ?? 'رابط الدعوة غير صالح.', { kind: 'link', state: asPublicState(body.state ?? data.state) as UnusableInvitationState, code: code || null })
    }
    if (response?.status === 422) {
      const errors = asRecord(body.errors) ?? {}
      const fieldErrors: Record<string, string> = {}
      for (const [k, v] of Object.entries(errors)) {
        const first = Array.isArray(v) ? v[0] : v
        if (typeof first === 'string' && first) fieldErrors[k] = first
      }
      const firstMessage = Object.values(fieldErrors)[0]

      throw new InstructorAcceptError(firstMessage ?? message ?? 'تعذّر قبول البيانات. راجع الحقول وحاول مرة أخرى.', { kind: 'validation', code: code || null, fieldErrors })
    }
    throw e
  }
}

/** Where «تسجيل الدخول» goes: the server's `login_url` only when it is a path or this very site; anything else falls back to /login. */
export function safeLoginTarget(loginUrl: string | null): string {
  if (!loginUrl) return '/login'
  if (loginUrl.startsWith('/') && !loginUrl.startsWith('//')) return loginUrl
  try {
    const u = new URL(loginUrl)
    if (typeof window !== 'undefined' && u.origin === window.location.origin) return u.pathname + u.search
  } catch {
    /* not a URL */
  }

  return '/login'
}
