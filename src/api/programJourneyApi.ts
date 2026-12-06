import apiClient from './axios'
import { unwrapData } from './unwrap'

/**
 * Public side of the program journey: the share page (`/programs/:slug[/sessions/:code]`), the join action, and the evaluation link.
 * Every call is quiet (`skipErrorToast`): the pages turn the server's answer into their own Arabic states.
 *
 * The external meeting link is NEVER part of any read here. It is returned only by `joinProgram`, after the server has checked the
 * participant, and only for the caller to open in a new tab.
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

// ---------------------------------------------------------------------------------------------------------------------------------
// Share page
// ---------------------------------------------------------------------------------------------------------------------------------

export type ProgramKind = 'workshop' | 'course'

export type ProgramOccurrence = {
  id: number
  code: string
  sequence: number
  title: string | null
  startsAtUtc: string
  endsAtUtc: string
  scheduleTimezone: string
  status: 'scheduled' | 'cancelled'
  revision: number
}

export type ShareActionType = 'login' | 'register' | 'verify_email' | 'pay' | 'wait' | 'join' | 'closed' | 'ended' | 'unavailable' | 'cancelled'

const ACTION_TYPES: readonly ShareActionType[] = ['login', 'register', 'verify_email', 'pay', 'wait', 'join', 'closed', 'ended', 'unavailable', 'cancelled']

export type ShareAction = {
  type: ShareActionType
  labelAr: string | null
  reasonAr: string | null
  href: string | null
  /** UTC ISO instant when joining opens (`wait`). */
  opensAt: string | null
  /** The meeting the server decided this action is about (the focused one, else the one in progress or next). Sent back as-is to join. */
  targetCode: string | null
}

export type ProgramShare = {
  program: {
    id: number
    slug: string
    kind: ProgramKind
    title: string
    coverUrl: string | null
    excerpt: string | null
    instructorName: string | null
    isFree: boolean
    price: number | null
    currency: string | null
  }
  occurrences: ProgramOccurrence[]
  focusCode: string | null
  viewer: { authenticated: boolean; timezone: string | null; registrationStatus: string | null; needsTimezone: boolean }
  action: ShareAction
  registration: { isOpen: boolean; seatsLeft: number | null }
  links: { shareUrl: string | null; sessionUrl: string | null }
}

function normalizeOccurrence(raw: unknown): ProgramOccurrence | null {
  const o = asRecord(raw)
  if (!o) return null
  const id = num(o.id)
  const code = str(o.code)
  const startsAtUtc = str(o.starts_at_utc)
  const endsAtUtc = str(o.ends_at_utc)
  if (id === null || !code || !startsAtUtc || !endsAtUtc) return null

  return {
    id,
    code,
    sequence: num(o.sequence) ?? 1,
    title: str(o.title),
    startsAtUtc,
    endsAtUtc,
    scheduleTimezone: str(o.schedule_timezone) ?? 'Europe/Amsterdam',
    status: o.status === 'cancelled' ? 'cancelled' : 'scheduled',
    revision: num(o.revision) ?? 0,
  }
}

function normalizeShare(body: unknown): ProgramShare {
  const d = asRecord(unwrapData<unknown>(body)) ?? {}
  const p = asRecord(d.program) ?? {}
  const v = asRecord(d.viewer) ?? {}
  const a = asRecord(d.action) ?? {}
  const r = asRecord(d.registration) ?? {}
  const l = asRecord(d.links) ?? {}
  const typeRaw = String(a.type ?? '')

  return {
    program: {
      id: num(p.id) ?? 0,
      slug: str(p.slug) ?? '',
      kind: p.kind === 'course' ? 'course' : 'workshop',
      title: str(p.title) ?? '',
      coverUrl: str(p.cover_url),
      excerpt: str(p.excerpt),
      instructorName: str(p.instructor_name),
      isFree: p.is_free === true || p.is_free === 1,
      price: num(p.price),
      currency: str(p.currency),
    },
    occurrences: (Array.isArray(d.occurrences) ? d.occurrences : []).map(normalizeOccurrence).filter((o): o is ProgramOccurrence => o !== null),
    focusCode: str(d.focus_code),
    viewer: {
      authenticated: v.authenticated === true,
      timezone: str(v.timezone),
      registrationStatus: str(v.registration_status),
      needsTimezone: v.needs_timezone === true,
    },
    action: {
      type: (ACTION_TYPES as readonly string[]).includes(typeRaw) ? (typeRaw as ShareActionType) : 'unavailable',
      labelAr: str(a.label_ar),
      reasonAr: str(a.reason_ar),
      href: str(a.href),
      opensAt: str(a.opens_at),
      targetCode: str(a.target_code),
    },
    registration: { isOpen: r.is_open === true, seatsLeft: num(r.seats_left) },
    links: { shareUrl: str(l.share_url), sessionUrl: str(l.session_url) },
  }
}

/** The path (under the API) of a program, or of one of its meetings. */
function programPath(slug: string, code?: string | null): string {
  const base = `/programs/${encodeURIComponent(slug)}`

  return code ? `${base}/sessions/${encodeURIComponent(code)}` : base
}

/** Thrown when the program is not public (draft, unpublished, not finance-approved) or does not exist: the page shows one neutral «not found». */
export class ProgramNotFoundError extends Error {
  constructor() {
    super('البرنامج غير متاح.')
  }
}

export async function fetchProgramShare(slug: string, code?: string | null): Promise<ProgramShare> {
  try {
    const res = await apiClient.get<unknown>(`${programPath(slug, code)}/share`, QUIET)

    return normalizeShare(res.data)
  } catch (e) {
    if ((e as { response?: { status?: number } })?.response?.status === 404) throw new ProgramNotFoundError()
    throw e
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Join
// ---------------------------------------------------------------------------------------------------------------------------------

export type JoinErrorCode = 'NOT_ENROLLED' | 'NOT_YET_OPEN' | 'ENDED' | 'CANCELLED' | 'NO_LINK' | 'EMAIL_NOT_VERIFIED' | 'SESSION_REQUIRED' | 'IMPERSONATION_READ_ONLY'

const JOIN_CODES: readonly JoinErrorCode[] = ['NOT_ENROLLED', 'NOT_YET_OPEN', 'ENDED', 'CANCELLED', 'NO_LINK', 'EMAIL_NOT_VERIFIED', 'SESSION_REQUIRED', 'IMPERSONATION_READ_ONLY']

/** Why the server refused a join. `code` is null for anything else (network, 5xx, an unauthenticated call). */
export class ProgramJoinError extends Error {
  readonly code: JoinErrorCode | null
  readonly status: number | null
  readonly opensAt: string | null

  constructor(message: string, opts: { code?: JoinErrorCode | null; status?: number | null; opensAt?: string | null } = {}) {
    super(message)
    this.code = opts.code ?? null
    this.status = opts.status ?? null
    this.opensAt = opts.opensAt ?? null
  }
}

/** The Arabic wording for each refusal; the server's own message is only used for an unknown refusal. */
export const JOIN_ERROR_AR: Record<JoinErrorCode, string> = {
  NOT_ENROLLED: 'لا يوجد تسجيل فعّال لحسابك في هذا البرنامج. سجّل أولًا ثم عد للانضمام.',
  NOT_YET_OPEN: 'لم يفتح الانضمام بعد.',
  ENDED: 'انتهى هذا اللقاء، ولم يعد الانضمام متاحًا.',
  CANCELLED: 'أُلغي هذا اللقاء.',
  NO_LINK: 'لم يُضَف رابط اللقاء بعد. سيصلك إشعار حين يتوفر، أو تواصل مع فريق البرامج.',
  EMAIL_NOT_VERIFIED: 'وثّق بريدك الإلكتروني أولًا ثم عد للانضمام.',
  SESSION_REQUIRED: 'اختر اللقاء الذي تريد الانضمام إليه من القائمة أعلاه، ثم اضغط «انضم الآن» من صفحة اللقاء.',
  IMPERSONATION_READ_ONLY: 'لا يمكن الانضمام نيابةً عن مشارك أثناء المعاينة.',
}

/**
 * Asks the server to let THIS account in. `code` = the meeting named by the page's own address (`/sessions/:code/join`); omitted = the
 * program-level button (`/join`), which carries `targetCode` (the `action.target_code` the share payload named) in the body. The client
 * never works out «the next meeting» itself. A course joined with neither is refused by the server with SESSION_REQUIRED.
 * Resolves with the external meeting URL, which the caller opens in a new tab and never renders.
 */
export async function joinProgram(slug: string, code?: string | null, targetCode?: string | null): Promise<string> {
  try {
    const res = await apiClient.post<unknown>(`${programPath(slug, code)}/join`, !code && targetCode ? { code: targetCode } : {}, QUIET)
    const d = asRecord(unwrapData<unknown>(res.data)) ?? {}
    const url = str(d.url)
    if (!url) throw new ProgramJoinError(JOIN_ERROR_AR.NO_LINK, { code: 'NO_LINK' })

    return url
  } catch (e) {
    if (e instanceof ProgramJoinError) throw e
    const response = (e as { response?: { status?: number; data?: unknown } })?.response
    if (!response) throw new ProgramJoinError('تعذّر الاتصال بالخادم. تحقق من الاتصال وحاول مرة أخرى.')
    const body = asRecord(response.data) ?? {}
    const data = asRecord(body.data) ?? {}
    const codeRaw = str(body.code) ?? str(data.code)
    const code2 = (JOIN_CODES as readonly (string | null)[]).includes(codeRaw) ? (codeRaw as JoinErrorCode) : null
    const message = code2 ? JOIN_ERROR_AR[code2] : (str(body.message) ?? 'تعذّر الانضمام الآن. حاول مرة أخرى.')

    throw new ProgramJoinError(message, { code: code2, status: response.status ?? null, opensAt: str(body.opens_at) ?? str(data.opens_at) })
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------------------------------------------------------------

/**
 * `unavailable`: the program was cancelled or is no longer published, so its evaluation is closed for good (no form, no resubmission).
 * `not_eligible`: the person no longer qualifies (not recorded present), so the form is never shown and a submit is refused (403 NOT_ELIGIBLE).
 */
export type EvaluationState = 'open' | 'answered' | 'expired' | 'invalid' | 'unavailable' | 'not_eligible'
export type EvaluationQuestionType = 'rating' | 'choice' | 'text' | 'boolean'
export type EvaluationOption = { value: string; label: string }

export type EvaluationQuestion = {
  key: string
  type: EvaluationQuestionType
  label: string
  required: boolean
  options: EvaluationOption[]
}

export type EvaluationInspection = {
  state: EvaluationState
  program: { title: string; kind: ProgramKind } | null
  questions: EvaluationQuestion[]
}

export type EvaluationAnswer = number | string | boolean
export type EvaluationAnswers = Record<string, EvaluationAnswer>

const QUESTION_TYPES: readonly EvaluationQuestionType[] = ['rating', 'choice', 'text', 'boolean']

function normalizeOptions(raw: unknown): EvaluationOption[] {
  if (!Array.isArray(raw)) return []
  const out: EvaluationOption[] = []
  for (const item of raw) {
    if (typeof item === 'string' && item !== '') out.push({ value: item, label: item })
    else if (typeof item === 'number') out.push({ value: String(item), label: String(item) })
    else {
      const o = asRecord(item)
      const value = o ? (str(o.value) ?? (num(o.value) !== null ? String(o.value) : null)) : null
      if (o && value) out.push({ value, label: str(o.label_ar) ?? str(o.label) ?? value })
    }
  }

  return out
}

function normalizeQuestion(raw: unknown): EvaluationQuestion | null {
  const o = asRecord(raw)
  if (!o) return null
  const key = str(o.key)
  const type = String(o.type ?? '')
  if (!key || !(QUESTION_TYPES as readonly string[]).includes(type)) return null

  return { key, type: type as EvaluationQuestionType, label: str(o.label_ar) ?? str(o.label) ?? key, required: o.required === true, options: normalizeOptions(o.options) }
}

function asEvaluationState(v: unknown): EvaluationState {
  // any state this client does not know degrades to the invalid screen, never to a blank page
  if (v === 'open' || v === 'answered' || v === 'expired' || v === 'unavailable' || v === 'not_eligible') return v

  // the server may also say it as the refusal code (NOT_ELIGIBLE)
  return typeof v === 'string' && v.toLowerCase() === 'not_eligible' ? 'not_eligible' : 'invalid'
}

/** The token travels in the request BODY only (never a URL), so it is in no access log. */
export async function inspectProgramEvaluation(token: string): Promise<EvaluationInspection> {
  const none: EvaluationInspection = { state: 'invalid', program: null, questions: [] }
  if (!token) return none

  try {
    const res = await apiClient.post<unknown>('/program-evaluations/inspect', { token }, QUIET)
    const d = asRecord(unwrapData<unknown>(res.data)) ?? {}
    const p = asRecord(d.program)
    const state = asEvaluationState(d.state)

    return {
      state,
      program: p && str(p.title) ? { title: String(p.title), kind: p.kind === 'course' ? 'course' : 'workshop' } : null,
      questions: state === 'open' ? (Array.isArray(d.questions) ? d.questions : []).map(normalizeQuestion).filter((q): q is EvaluationQuestion => q !== null) : [],
    }
  } catch (e) {
    const response = (e as { response?: { status?: number; data?: unknown } })?.response
    // the server's own answer for an unusable link says which kind; a network failure or a 5xx is an error to show
    if (response?.status === 403 || response?.status === 404 || response?.status === 410 || response?.status === 409 || response?.status === 422) {
      const d = asRecord(unwrapData<unknown>(response.data)) ?? {}

      return { ...none, state: asEvaluationState(d.state ?? asRecord(response.data)?.state ?? asRecord(response.data)?.code) }
    }
    throw e
  }
}

/** Thrown by submitProgramEvaluation. `state` is set when the link itself is no longer usable (answered / expired / invalid / unavailable). */
export class EvaluationSubmitError extends Error {
  readonly state: Exclude<EvaluationState, 'open'> | null
  readonly fieldErrors: Record<string, string>

  constructor(message: string, opts: { state?: Exclude<EvaluationState, 'open'> | null; fieldErrors?: Record<string, string> } = {}) {
    super(message)
    this.state = opts.state ?? null
    this.fieldErrors = opts.fieldErrors ?? {}
  }
}

export async function submitProgramEvaluation(token: string, answers: EvaluationAnswers): Promise<void> {
  try {
    await apiClient.post<unknown>('/program-evaluations/submit', { token, answers }, QUIET)
  } catch (e) {
    const response = (e as { response?: { status?: number; data?: unknown } })?.response
    if (!response) throw e
    const body = asRecord(response.data) ?? {}
    const data = asRecord(body.data) ?? {}
    const message = str(body.message) ?? str(data.message) ?? 'تعذّر إرسال التقييم الآن. حاول مرة أخرى.'
    const hint = String(body.state ?? data.state ?? body.code ?? data.code ?? '').toLowerCase()

    if (hint === 'answered' || hint === 'expired' || hint === 'invalid' || hint === 'unavailable' || hint === 'not_eligible') throw new EvaluationSubmitError(message, { state: hint })
    // a 403 is the person no longer qualifying: the same final page as on opening, never a retry
    if (response.status === 403) throw new EvaluationSubmitError(message, { state: 'not_eligible' })
    if (response.status === 410) throw new EvaluationSubmitError(message, { state: 'expired' })
    if (response.status === 409) throw new EvaluationSubmitError(message, { state: 'answered' })
    if (response.status === 422) {
      const fieldErrors: Record<string, string> = {}
      for (const [k, v] of Object.entries(asRecord(body.errors) ?? {})) {
        const first = Array.isArray(v) ? v[0] : v
        // `answers.what_did_you_like` → `what_did_you_like`
        if (typeof first === 'string' && first) fieldErrors[k.replace(/^answers\./, '')] = first
      }

      throw new EvaluationSubmitError(Object.values(fieldErrors)[0] ?? message, { fieldErrors })
    }
    throw new EvaluationSubmitError(message)
  }
}
