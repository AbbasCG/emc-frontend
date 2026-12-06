import apiClient from './axios'
import { unwrapData } from './unwrap'

/**
 * The per-program evaluation control (`/admin/programs/{course}/evaluation-control`): open, pause, reopen, change the validity or cancel
 * the evaluation of ONE workshop or course. The server is the only judge of what is allowed: the page shows a button only when the
 * action is in `allowed_actions` and `can_manage` is true, and every answer carries the whole new state.
 *
 * All datetimes arrive as ISO-8601 UTC; the page shows them in Amsterdam time. The custom end is SENT as Amsterdam wall time
 * (`custom_expires_at_local: 'YYYY-MM-DDTHH:mm'`) and turned into UTC by the server.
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
  return Math.max(0, Math.trunc(num(v) ?? 0))
}

export type EvaluationControlStatus = 'scheduled' | 'open' | 'paused' | 'cancelled'
export type EvaluationEffectiveState = 'scheduled_waiting' | 'open' | 'paused' | 'expired' | 'cancelled'
export type EvaluationValidityMode = '7d' | '30d' | 'custom' | 'none'
export type EvaluationControlAction = 'open' | 'pause' | 'reopen' | 'validity' | 'cancel'

export const CONTROL_ACTIONS: readonly EvaluationControlAction[] = ['open', 'pause', 'reopen', 'validity', 'cancel']
export const VALIDITY_MODES: readonly EvaluationValidityMode[] = ['7d', '30d', 'custom', 'none']

export type ValiditySnapshot = { mode: EvaluationValidityMode | null; customExpiresAt: string | null; expiresAt: string | null }

export type EvaluationControlHistoryEntry = {
  /** One of open / pause / reopen / validity / cancel / auto_open, or a later action this client does not know (shown as it is). */
  action: string
  fromStatus: string | null
  toStatus: string | null
  oldValidity: ValiditySnapshot | null
  newValidity: ValiditySnapshot | null
  /** null = the system (the first automatic opening). */
  actor: { id: number | null; name: string } | null
  createdAt: string | null
}

export type EvaluationControl = {
  status: EvaluationControlStatus
  effectiveState: EvaluationEffectiveState
  validityMode: EvaluationValidityMode
  customExpiresAt: string | null
  firstOpenedAt: string | null
  expiresAt: string | null
  dueAt: string | null
  /** Why the first invitations have not gone out yet (null once the schedule allows): not_ended | sheets_pending | no_meetings | … */
  waitingReason: string | null
  pausedAt: string | null
  cancelledAt: string | null
  timezone: string
  counts: { invited: number; answered: number; withheld: number }
  canManage: boolean
  allowedActions: EvaluationControlAction[]
  history: EvaluationControlHistoryEntry[]
}

function asStatus(v: unknown): EvaluationControlStatus {
  return v === 'open' || v === 'paused' || v === 'cancelled' ? v : 'scheduled'
}

function asEffective(v: unknown, status: EvaluationControlStatus): EvaluationEffectiveState {
  if (v === 'scheduled_waiting' || v === 'open' || v === 'paused' || v === 'expired' || v === 'cancelled') return v
  // an unknown or missing state never shows «مفتوح» by guess: fall back to what the stored status safely says
  if (status === 'cancelled') return 'cancelled'
  if (status === 'paused') return 'paused'

  return 'scheduled_waiting'
}

function asMode(v: unknown): EvaluationValidityMode | null {
  return typeof v === 'string' && (VALIDITY_MODES as readonly string[]).includes(v) ? (v as EvaluationValidityMode) : null
}

function validitySnapshot(raw: unknown): ValiditySnapshot | null {
  const o = asRecord(raw)
  if (!o) return null

  return { mode: asMode(o.mode ?? o.validity_mode), customExpiresAt: str(o.custom_expires_at), expiresAt: str(o.expires_at) }
}

function historyEntry(raw: unknown): EvaluationControlHistoryEntry | null {
  const o = asRecord(raw)
  const action = str(o?.action)
  if (!o || !action) return null
  const actor = asRecord(o.actor)
  const actorName = str(actor?.name)

  return {
    action,
    fromStatus: str(o.from_status),
    toStatus: str(o.to_status),
    oldValidity: validitySnapshot(o.old_validity),
    newValidity: validitySnapshot(o.new_validity),
    actor: actor ? { id: num(actor.id), name: actorName ?? '—' } : null,
    createdAt: str(o.created_at),
  }
}

export function normalizeEvaluationControl(body: unknown): EvaluationControl {
  const d = asRecord(unwrapData<unknown>(body)) ?? {}
  const status = asStatus(d.status)
  const counts = asRecord(d.counts) ?? {}
  const canManage = d.can_manage === true
  const allowed = Array.isArray(d.allowed_actions) ? d.allowed_actions : []

  return {
    status,
    effectiveState: asEffective(d.effective_state, status),
    validityMode: asMode(d.validity_mode) ?? '30d',
    customExpiresAt: str(d.custom_expires_at),
    firstOpenedAt: str(d.first_opened_at),
    expiresAt: str(d.expires_at),
    dueAt: str(d.due_at),
    waitingReason: str(d.waiting_reason),
    pausedAt: str(d.paused_at),
    cancelledAt: str(d.cancelled_at),
    timezone: str(d.timezone) ?? 'Europe/Amsterdam',
    counts: { invited: int(counts.invited), answered: int(counts.answered), withheld: int(counts.withheld) },
    canManage,
    // a read-only viewer gets no action, whatever the list says; unknown action names are dropped
    allowedActions: canManage ? CONTROL_ACTIONS.filter((a) => allowed.includes(a)) : [],
    history: (Array.isArray(d.history) ? d.history : []).map(historyEntry).filter((h): h is EvaluationControlHistoryEntry => h !== null),
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------------------------------------------------------------

export type EvaluationControlErrorCode = 'TRANSITION_NOT_ALLOWED' | 'FORBIDDEN' | 'INVALID' | 'THROTTLED' | 'NETWORK' | 'OTHER'

export const TRANSITION_NOT_ALLOWED_AR = 'لا يمكن تنفيذ هذا الإجراء في حالة التقييم الحالية. حدّثنا الحالة المعروضة، فراجعها ثم حاول مرة أخرى.'
export const CONTROL_FORBIDDEN_AR = 'ليست لديك صلاحية إدارة تقييم هذا البرنامج.'
export const CONTROL_IMPERSONATION_AR = 'لا يمكن تعديل التقييم أثناء معاينة حساب آخر.'
export const CONTROL_THROTTLED_AR = 'محاولات كثيرة في وقت قصير. انتظر قليلًا ثم حاول مرة أخرى.'
export const CONTROL_NETWORK_AR = 'تعذّر الاتصال بالخادم. تحقق من الاتصال وحاول مرة أخرى.'

export class EvaluationControlError extends Error {
  readonly code: EvaluationControlErrorCode
  readonly status: number | null
  /** 422: the first message per field (`custom_expires_at_local`, `mode`, `confirmation`). */
  readonly fieldErrors: Record<string, string>

  constructor(message: string, code: EvaluationControlErrorCode, status: number | null, fieldErrors: Record<string, string> = {}) {
    super(message)
    this.code = code
    this.status = status
    this.fieldErrors = fieldErrors
  }
}

function toControlError(e: unknown): EvaluationControlError {
  if (e instanceof EvaluationControlError) return e
  const response = (e as { response?: { status?: number; data?: unknown } })?.response
  if (!response) return new EvaluationControlError(CONTROL_NETWORK_AR, 'NETWORK', null)
  const status = response.status ?? null
  const body = asRecord(response.data) ?? {}
  const code = str(body.code) ?? str(asRecord(body.data)?.code)

  if (code === 'EVALUATION_TRANSITION_NOT_ALLOWED' || status === 409) return new EvaluationControlError(TRANSITION_NOT_ALLOWED_AR, 'TRANSITION_NOT_ALLOWED', status)
  if (status === 403 && code === 'IMPERSONATION_READ_ONLY') return new EvaluationControlError(CONTROL_IMPERSONATION_AR, 'FORBIDDEN', 403)
  if (status === 403) return new EvaluationControlError(CONTROL_FORBIDDEN_AR, 'FORBIDDEN', 403)
  if (status === 429) return new EvaluationControlError(CONTROL_THROTTLED_AR, 'THROTTLED', 429)
  if (status === 422) {
    const fieldErrors: Record<string, string> = {}
    for (const [k, v] of Object.entries(asRecord(body.errors) ?? {})) {
      const first = Array.isArray(v) ? v[0] : v
      if (typeof first === 'string' && first) fieldErrors[k] = first
    }

    return new EvaluationControlError(Object.values(fieldErrors)[0] ?? str(body.message) ?? 'تعذّر قبول القيم المدخلة. راجعها ثم حاول مرة أخرى.', 'INVALID', 422, fieldErrors)
  }

  return new EvaluationControlError(str(body.message) ?? 'تعذّر تنفيذ العملية الآن. حاول مرة أخرى.', 'OTHER', status)
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Calls
// ---------------------------------------------------------------------------------------------------------------------------------

const base = (courseId: number) => `/admin/programs/${courseId}/evaluation-control`

export async function fetchEvaluationControl(courseId: number): Promise<EvaluationControl> {
  const res = await apiClient.get<unknown>(base(courseId), QUIET)

  return normalizeEvaluationControl(res.data)
}

export type EvaluationControlResult = { control: EvaluationControl; stillExpired: boolean }

async function write(call: () => Promise<{ data: unknown }>): Promise<EvaluationControlResult> {
  try {
    const res = await call()
    const body = asRecord(res.data)
    const data = asRecord(unwrapData<unknown>(res.data))

    return { control: normalizeEvaluationControl(res.data), stillExpired: body?.still_expired === true || data?.still_expired === true }
  } catch (e) {
    throw toControlError(e)
  }
}

export function openEvaluation(courseId: number): Promise<EvaluationControlResult> {
  return write(() => apiClient.post<unknown>(`${base(courseId)}/open`, {}, QUIET))
}

export function pauseEvaluation(courseId: number): Promise<EvaluationControlResult> {
  return write(() => apiClient.post<unknown>(`${base(courseId)}/pause`, {}, QUIET))
}

export function reopenEvaluation(courseId: number): Promise<EvaluationControlResult> {
  return write(() => apiClient.post<unknown>(`${base(courseId)}/reopen`, {}, QUIET))
}

export type ValidityInput = { mode: Exclude<EvaluationValidityMode, 'custom'> } | { mode: 'custom'; customExpiresAtLocal: string }

/** The body exactly as the contract names it: `custom_expires_at_local` only for `custom`. */
export function validityBody(input: ValidityInput): { mode: EvaluationValidityMode; custom_expires_at_local?: string } {
  return input.mode === 'custom' ? { mode: 'custom', custom_expires_at_local: input.customExpiresAtLocal } : { mode: input.mode }
}

export function updateEvaluationValidity(courseId: number, input: ValidityInput): Promise<EvaluationControlResult> {
  return write(() => apiClient.put<unknown>(`${base(courseId)}/validity`, validityBody(input), QUIET))
}

export function cancelEvaluation(courseId: number): Promise<EvaluationControlResult> {
  return write(() => apiClient.post<unknown>(`${base(courseId)}/cancel`, { confirmation: 'CANCEL' }, QUIET))
}
