import axios from 'axios'
import apiClient from './axios'

/**
 * AI drafting («صياغة بالذكاء الاصطناعي») for the ticket and task create forms.
 *
 * The browser never holds a key: the server calls the model. The request is independent of saving a ticket or a
 * task, and a failure here never touches the form. The image, when there is one, is the bytes of the copy the
 * user reviewed and redacted in the dialog, uploaded in this very request (never an id or a URL of a saved file).
 */

export type AiDraftKind = 'ticket' | 'task'
export type AiDraftTicketCategory = 'OLD_ISSUE' | 'NEW_SUGGESTION'

export type AiDraftLimits = {
  maxTextChars: number
  maxImageBytes: number
  acceptedMimes: string[]
}

export type AiDraftStatus = {
  enabled: boolean
  /** `program` = «اقتراح تعبئة الحقول» in the program form; absent means not available. */
  can: { ticket: boolean; task: boolean; program?: boolean }
  limits: AiDraftLimits
}

export type TicketDraft = {
  title: string
  problemDescription: string
  expectedBehavior: string
  acceptanceCriteria: string[]
  stepsToReproduce: string[] | null
}

export type TaskDraft = {
  title: string
  requirement: string
  deliverables: string
  acceptanceCriteria: string[]
}

export type AiDraftResult<K extends AiDraftKind = AiDraftKind> = {
  kind: K
  draft: K extends 'ticket' ? TicketDraft : TaskDraft
  needsConfirmation: string[]
  /** The server masked emails / phone numbers in the text before calling the provider (absent on older servers). */
  contactDataRemoved?: boolean
}

export type AiDraftErrorCode =
  | 'ai_draft_disabled'
  | 'forbidden'
  | 'validation'
  | 'ai_draft_throttled'
  | 'ai_unavailable'
  | 'ai_invalid_output'
  | 'ai_timeout'
  | 'network'
  | 'aborted'
  | 'workshop_request_forbidden'
  | 'unknown'

/** The short Arabic reason for each failure; the form keeps everything the user typed whatever the code. */
export const AI_DRAFT_ERROR_MESSAGE_AR: Record<AiDraftErrorCode, string> = {
  ai_draft_disabled: 'ميزة الصياغة بالذكاء الاصطناعي غير مفعّلة حاليًا.',
  forbidden: 'ليست لديك صلاحية استخدام الصياغة بالذكاء الاصطناعي.',
  validation: 'تعذّر قبول النص أو الصورة. راجع المدخلات وحاول مرة أخرى.',
  ai_draft_throttled: 'وصلت إلى الحد المسموح من طلبات الصياغة. حاول مرة أخرى بعد قليل.',
  ai_unavailable: 'خدمة الصياغة غير متاحة الآن. حاول لاحقًا، وما كتبته لم يتغيّر.',
  ai_invalid_output: 'لم تُنتج الخدمة صياغة صالحة. حاول مرة أخرى.',
  ai_timeout: 'استغرقت الصياغة وقتًا أطول من المسموح. حاول مرة أخرى.',
  network: 'تعذّر الاتصال بالخادم. تحقق من الاتصال ثم حاول مرة أخرى.',
  aborted: 'أُلغي الطلب.',
  workshop_request_forbidden: 'لا تملك صلاحية الاطلاع على طلب الورشة المرتبط.',
  unknown: 'تعذّرت الصياغة الآن. حاول مرة أخرى، وما كتبته لم يتغيّر.',
}

export class AiDraftError extends Error {
  readonly code: AiDraftErrorCode
  readonly status: number | null
  /** Seconds from `Retry-After` on a 429, when the server sent one. */
  readonly retryAfter: number | null

  constructor(code: AiDraftErrorCode, status: number | null = null, message?: string, retryAfter: number | null = null) {
    super(message ?? AI_DRAFT_ERROR_MESSAGE_AR[code])
    this.name = 'AiDraftError'
    this.code = code
    this.status = status
    this.retryAfter = retryAfter
  }
}

const silent = { skipErrorToast: true as const }
const HAS_ARABIC = /[؀-ۿ]/
const KNOWN_CODES: ReadonlySet<string> = new Set(['ai_draft_disabled', 'ai_draft_throttled', 'ai_unavailable', 'ai_invalid_output', 'ai_timeout'])

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean) : [])

/** The `data` payload of `{ success, data }`, whatever else the envelope holds. */
function payload(body: unknown): Record<string, unknown> | null {
  if (!isRecord(body)) return null
  const data = body.data

  return isRecord(data) ? data : null
}

/** Turn any failed call into an {@link AiDraftError} with a short Arabic message and the contract code. */
export function normalizeAiDraftError(err: unknown): AiDraftError {
  if (err instanceof AiDraftError) return err
  if (axios.isCancel(err)) return new AiDraftError('aborted')
  if (!axios.isAxiosError(err)) return new AiDraftError('unknown')
  if (err.code === 'ERR_CANCELED') return new AiDraftError('aborted')
  if (err.code === 'ECONNABORTED' && !err.response) return new AiDraftError('ai_timeout')
  if (!err.response) return new AiDraftError('network')

  const status = err.response.status
  const body = isRecord(err.response.data) ? err.response.data : {}
  const code = typeof body.code === 'string' ? body.code : ''

  if (status === 422) {
    // The server's own Arabic validation text is safe to show; anything else gets the fixed message.
    const errors = isRecord(body.errors) ? Object.values(body.errors).flatMap((v) => (Array.isArray(v) ? v : [v])) : []
    const first = errors.find((v): v is string => typeof v === 'string' && HAS_ARABIC.test(v))

    return new AiDraftError('validation', status, first)
  }
  if (status === 429) {
    const header = Number(err.response.headers?.['retry-after'])
    const wait = Number.isFinite(header) && header > 0 ? Math.ceil(header) : null

    return new AiDraftError('ai_draft_throttled', status, wait ? `${AI_DRAFT_ERROR_MESSAGE_AR.ai_draft_throttled} (بعد ${wait} ثانية تقريبًا)` : undefined, wait)
  }
  if (status === 403 && code === 'workshop_request_forbidden') return new AiDraftError('workshop_request_forbidden', status)
  if (status === 403) return new AiDraftError(code === 'ai_draft_disabled' ? 'ai_draft_disabled' : 'forbidden', status)
  if (status === 504) return new AiDraftError('ai_timeout', status)
  if (status === 502 || status === 503) return new AiDraftError(code === 'ai_invalid_output' ? 'ai_invalid_output' : 'ai_unavailable', status)
  if (KNOWN_CODES.has(code)) return new AiDraftError(code as AiDraftErrorCode, status)

  return new AiDraftError('unknown', status)
}

const DISABLED_STATUS: AiDraftStatus = {
  enabled: false,
  can: { ticket: false, task: false },
  limits: { maxTextChars: 4000, maxImageBytes: 5 * 1024 * 1024, acceptedMimes: ['image/jpeg', 'image/png', 'image/webp'] },
}

/** What the UI treats as «not available» (also the answer when the status call itself fails). */
export const aiDraftDisabledStatus = (): AiDraftStatus => ({ ...DISABLED_STATUS, can: { ...DISABLED_STATUS.can }, limits: { ...DISABLED_STATUS.limits } })

export function parseAiDraftStatus(body: unknown): AiDraftStatus {
  const data = payload(body)
  if (!data) return aiDraftDisabledStatus()

  const can = isRecord(data.can) ? data.can : {}
  const limits = isRecord(data.limits) ? data.limits : {}
  const enabled = data.enabled === true
  const fallback = DISABLED_STATUS.limits
  const mimes = strList(limits.accepted_mimes)

  return {
    enabled,
    // enabled=false means nothing is available, whatever `can` says.
    // `program` is present only when granted (older servers never send it)
    can: { ticket: enabled && can.ticket === true, task: enabled && can.task === true, ...(enabled && can.program === true ? { program: true } : {}) },
    limits: {
      maxTextChars: typeof limits.max_text_chars === 'number' && limits.max_text_chars > 0 ? limits.max_text_chars : fallback.maxTextChars,
      maxImageBytes: typeof limits.max_image_bytes === 'number' && limits.max_image_bytes > 0 ? limits.max_image_bytes : fallback.maxImageBytes,
      acceptedMimes: mimes.length > 0 ? mimes : fallback.acceptedMimes,
    },
  }
}

/** Never throws: any failure is «not available», so the button simply does not show. */
export async function fetchAiDraftStatus(): Promise<AiDraftStatus> {
  try {
    const res = await apiClient.get<unknown>('/v1/ai-drafts/status', silent)

    return parseAiDraftStatus(res.data)
  } catch {
    return aiDraftDisabledStatus()
  }
}

/**
 * A file that came out of the privacy gate (`burnRedactions`: pixels burned into a NEW canvas, reviewed and confirmed by
 * the user). The only way to obtain one is that function, so a plain `File` (an attachment) does not compile as `image`.
 */
declare const redactedBrand: unique symbol
export type RedactedFile = File & { readonly [redactedBrand]: true }

export type AiDraftRequest = {
  text: string
  /** Tickets only. */
  category?: AiDraftTicketCategory
  /** The reviewed / redacted copy. Absent = a text-only request with no `image` field at all. */
  image?: RedactedFile | null
}

/** The multipart body. A text-only request carries no `image` key whatsoever. */
export function buildAiDraftFormData(kind: AiDraftKind, req: AiDraftRequest): FormData {
  const fd = new FormData()
  fd.append('text', req.text)
  if (kind === 'ticket' && req.category) fd.append('category', req.category)
  if (req.image) fd.append('image', req.image, req.image.name)

  return fd
}

export function parseAiDraftResult(kind: AiDraftKind, body: unknown): AiDraftResult {
  const data = payload(body)
  const raw = data && isRecord(data.draft) ? data.draft : null
  if (!data || !raw) throw new AiDraftError('ai_invalid_output')

  const needsConfirmation = strList(data.needs_confirmation)
  const masked = data.contact_data_removed === true ? { contactDataRemoved: true } : {}

  if (kind === 'ticket') {
    const draft: TicketDraft = {
      title: str(raw.title).trim(),
      problemDescription: str(raw.problem_description).trim(),
      expectedBehavior: str(raw.expected_behavior).trim(),
      acceptanceCriteria: strList(raw.acceptance_criteria),
      stepsToReproduce: Array.isArray(raw.steps_to_reproduce) ? strList(raw.steps_to_reproduce) : null,
    }
    if (!draft.title && !draft.problemDescription) throw new AiDraftError('ai_invalid_output')

    return { kind, draft, needsConfirmation, ...masked }
  }

  const draft: TaskDraft = {
    title: str(raw.title).trim(),
    requirement: str(raw.requirement).trim(),
    deliverables: str(raw.deliverables).trim(),
    acceptanceCriteria: strList(raw.acceptance_criteria),
  }
  if (!draft.title && !draft.requirement) throw new AiDraftError('ai_invalid_output')

  return { kind, draft, needsConfirmation, ...masked }
}

/** The server may take up to its own 20 s model timeout; leave room for the upload. */
const DRAFT_TIMEOUT_MS = 40_000

export async function requestAiDraft(kind: AiDraftKind, req: AiDraftRequest, signal?: AbortSignal): Promise<AiDraftResult> {
  try {
    const res = await apiClient.post<unknown>(`/v1/ai-drafts/${kind}`, buildAiDraftFormData(kind, req), {
      ...silent,
      signal,
      timeout: DRAFT_TIMEOUT_MS,
      headers: { 'Content-Type': 'multipart/form-data' },
    })

    return parseAiDraftResult(kind, res.data)
  } catch (err) {
    throw normalizeAiDraftError(err)
  }
}

// ── Program form: «اقتراح تعبئة الحقول» ───────────────────────────────────────────────────────────────────────────

export type ProgramDraftLocationType = 'online' | 'offline' | 'hybrid'

/** Suggested wording for the program form. Nothing here is saved: the manager reviews each value next to its field. */
export type ProgramDraft = {
  title: string
  shortDescription: string
  description: string
  targetAudience: string
  learningOutcomes: string[]
  requirements: string[]
  locationType: ProgramDraftLocationType | null
}

export type ProgramDraftResult = {
  kind: 'program'
  draft: ProgramDraft
  needsConfirmation: string[]
  /** The server masked emails / phone numbers before calling the provider (absent on older servers). */
  contactDataRemoved?: boolean
}

/** The current values of the form, so the suggestion builds on what the manager already wrote. */
export type ProgramDraftFields = {
  title?: string
  short_description?: string
  description?: string
  target_audience?: string
  learning_outcomes?: string[]
  requirements?: string[]
}

export type ProgramDraftRequest = {
  idea?: string
  workshop_request_id?: number
  fields?: ProgramDraftFields
}

const LOCATION_TYPES: ReadonlySet<string> = new Set(['online', 'offline', 'hybrid'])

export function parseProgramDraftResult(body: unknown): ProgramDraftResult {
  const data = payload(body)
  const raw = data && isRecord(data.draft) ? data.draft : null
  if (!data || !raw) throw new AiDraftError('ai_invalid_output')

  const location = typeof raw.location_type === 'string' && LOCATION_TYPES.has(raw.location_type) ? (raw.location_type as ProgramDraftLocationType) : null
  const draft: ProgramDraft = {
    title: str(raw.title).trim(),
    shortDescription: str(raw.short_description).trim(),
    description: str(raw.description).trim(),
    targetAudience: str(raw.target_audience).trim(),
    learningOutcomes: strList(raw.learning_outcomes),
    requirements: strList(raw.requirements),
    locationType: location,
  }
  const empty = !draft.title && !draft.shortDescription && !draft.description && !draft.targetAudience
    && draft.learningOutcomes.length === 0 && draft.requirements.length === 0 && !draft.locationType
  if (empty) throw new AiDraftError('ai_invalid_output')

  return { kind: 'program', draft, needsConfirmation: strList(data.needs_confirmation), ...(data.contact_data_removed === true ? { contactDataRemoved: true } : {}) }
}

/** Only what has a value is sent: an empty idea / field is left out of the JSON body. */
export function buildProgramDraftBody(req: ProgramDraftRequest): ProgramDraftRequest {
  const out: ProgramDraftRequest = {}
  const idea = req.idea?.trim()
  if (idea) out.idea = idea
  if (typeof req.workshop_request_id === 'number' && req.workshop_request_id > 0) out.workshop_request_id = req.workshop_request_id
  const fields: ProgramDraftFields = {}
  for (const [k, v] of Object.entries(req.fields ?? {}) as [keyof ProgramDraftFields, unknown][]) {
    if (typeof v === 'string' && v.trim()) (fields as Record<string, unknown>)[k] = v.trim()
    else if (Array.isArray(v)) {
      const list = strList(v)
      if (list.length > 0) (fields as Record<string, unknown>)[k] = list
    }
  }
  if (Object.keys(fields).length > 0) out.fields = fields

  return out
}

export async function requestProgramDraft(req: ProgramDraftRequest, signal?: AbortSignal): Promise<ProgramDraftResult> {
  try {
    const res = await apiClient.post<unknown>('/v1/ai-drafts/program', buildProgramDraftBody(req), { ...silent, signal, timeout: DRAFT_TIMEOUT_MS })

    return parseProgramDraftResult(res.data)
  } catch (err) {
    throw normalizeAiDraftError(err)
  }
}
