import axios from 'axios'
import apiClient from './axios'
import type { CatalogWorkshopRow } from '@/api/superAdminCatalogApi'
import { unwrapData } from '@/api/unwrap'

const silent = { skipErrorToast: true as const }

// ── Workflow types ────────────────────────────────────────────────────────────

export type WorkflowStepStatus = 'pending' | 'approved' | 'rejected' | 'returned'

export interface WorkflowStep {
  step_number: number
  department_key: string
  department_label: string
  status: WorkflowStepStatus
  actor_name: string | null
  actor_email: string | null
  acted_at: string | null
  notes: string | null
  is_current?: boolean
}

export interface WorkshopRequestDetail {
  id: number
  requester_name: string
  requester_email: string
  requester_phone: string | null
  requester_department: string | null
  program_name: string
  speaker_name: string
  speaker_job_title: string
  speaker_photo_url: string | null
  topics: string
  categories: string[]
  target_audience: string
  proposed_date_1: string | null
  proposed_time_1: string | null
  proposed_date_2: string | null
  proposed_time_2: string | null
  proposed_date_3: string | null
  proposed_time_3: string | null
  location_types: string[]
  price_type: 'free' | 'paid'
  price_amount: string | null
  generated_announcement_text: string | null
  status: string
  current_step: number
  current_department: string
  workflow_status: string
  created_at: string
  updated_at: string
  workflow_steps?: WorkflowStep[]
  can_act?: boolean
  is_history_viewer?: boolean
  selected_date_option?: number | null
}

export interface WorkflowHistoryResponse {
  success: boolean
  current_step: number
  current_department: string
  workflow_status: string
  can_act: boolean
  is_history_viewer?: boolean
  all_steps: (WorkflowStep & { is_current: boolean })[]
}

export interface WorkshopRequestsPage {
  data: WorkshopRequestDetail[]
  current_page: number
  last_page: number
  total: number
}

export async function submitWorkshopRequest(formData: FormData): Promise<void> {
  await apiClient.post('/workshop-requests', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
}

/** Extract rows from Laravel `[]`, `{ data: [] }`, or `{ data: { data: [] } }` pagination. */
function unwrapWorkshopRequestsPayload(payload: unknown): Record<string, unknown>[] {
  const inner = unwrapData<unknown>(payload)
  let rows: unknown[] = []
  if (Array.isArray(inner)) rows = inner
  else if (inner && typeof inner === 'object' && inner !== null) {
    const o = inner as Record<string, unknown>
    if (Array.isArray(o.data)) rows = o.data
    else if (o.data && typeof o.data === 'object') {
      const nested = (o.data as Record<string, unknown>).data
      if (Array.isArray(nested)) rows = nested
    }
  }
  return rows.filter((r): r is Record<string, unknown> => typeof r === 'object' && r !== null && !Array.isArray(r))
}

function strVal(v: unknown): string | null {
  if (v == null) return null
  const s = String(v).trim()
  return s || null
}

function inferOnline(locationTypes: unknown): boolean {
  if (!Array.isArray(locationTypes) || locationTypes.length === 0) return false
  return locationTypes.some((entry) => {
    const raw = String(entry).toLowerCase()
    return raw.includes('zoom') || raw.includes('meet') || raw.includes('google')
  })
}

function proposedAtIso(raw: Record<string, unknown>): string | null {
  const d = strVal(raw.proposed_date ?? raw.date)
  if (!d) return null
  const t = strVal(raw.proposed_time ?? raw.time)?.replace(/^\s+/, '')
  if (!t || t.length === 0) return d.slice(0, 10)
  const timePart =
    /\d{1,2}:\d{2}/.test(t) ?
      /\d{1,2}:\d{2}:\d{2}/.test(t) ?
        t
      : `${t}:00`
    : `${t}:00:00`
  return `${String(d).slice(0, 10)}T${timePart}`
}

/** Map Laravel `WorkshopRequest` (+ legacy aliases) to shared Super Admin workshop row UI. */
function mapApiWorkshopRequestToRow(raw: Record<string, unknown>): CatalogWorkshopRow {
  const id = Number(raw.id)
  const title =
    strVal(raw.program_name) ?? strVal(raw.title) ?? strVal(raw.name) ?? (Number.isFinite(id) ? `طلب ورشة #${id}` : 'طلب ورشة')
  const slug = strVal(raw.slug) ?? (Number.isFinite(id) ? `workshop-request-${id}` : 'workshop-request')
  const date = proposedAtIso(raw)
  const locationTypes =
    raw.location_types ?? raw.locationTypes ?? raw.location_type ?? raw.execution_modes
  const locArr = Array.isArray(locationTypes) ? locationTypes : []
  const isOnline =
    typeof raw.is_online === 'boolean' ? raw.is_online : (
      typeof raw.online === 'boolean' ?
        raw.online
      : inferOnline(locArr)
    )

  return {
    id: Number.isFinite(id) ? id : 0,
    title,
    slug,
    date,
    duration_hours: typeof raw.duration_hours === 'number' ? raw.duration_hours : null,
    trainer_name:
      strVal(raw.speaker_name) ?? strVal(raw.trainer_name) ?? strVal(raw.speaker_full_name),
    is_online: Boolean(isOnline),
    requester_email: strVal(raw.requester_email),
    requester_name: strVal(raw.requester_name),
  }
}

/**
 * قائمة طلبات الورش للإدارة — `GET /api/workshop-requests`
 * *(baseURL غالبًا تتضمن `/api`; المسار هنا هو `workshop-requests` فقط)*
 *
 * Middleware على الخادم: `auth:sanctum` + سياسات الدور؛ يعتمد Bearer من `apiClient`.
 */
export async function fetchWorkshopRequestsStrict(): Promise<
  | { ok: true; rows: CatalogWorkshopRow[] }
  | { ok: false; status?: number }
> {
  try {
    const res = await apiClient.get<unknown>('/workshop-requests', silent)
    const loose = unwrapWorkshopRequestsPayload(res.data)
    const rows = loose.map(mapApiWorkshopRequestToRow).filter((w) => w.id > 0)
    return { ok: true, rows }
  } catch (e) {
    const status = axios.isAxiosError(e) ? e.response?.status : undefined
    return { ok: false, status }
  }
}

// ── Admin workflow API ────────────────────────────────────────────────────────

export async function fetchAdminWorkshopRequests(
  params: { page?: number; per_page?: number; workflow_status?: string; search?: string } = {}
): Promise<WorkshopRequestsPage> {
  const res = await apiClient.get<{ data: WorkshopRequestDetail[]; current_page: number; last_page: number; total: number }>(
    '/admin/workshop-requests',
    { params }
  )
  const payload = res.data as unknown as Record<string, unknown>
  const inner = (payload.data ?? payload) as Record<string, unknown>
  if (Array.isArray(inner.data)) {
    return inner as unknown as WorkshopRequestsPage
  }
  if (Array.isArray(inner)) {
    return { data: inner as unknown as WorkshopRequestDetail[], current_page: 1, last_page: 1, total: (inner as unknown[]).length }
  }
  return { data: [], current_page: 1, last_page: 1, total: 0 }
}

export async function fetchAdminWorkshopRequestDetail(id: number): Promise<WorkshopRequestDetail> {
  const res = await apiClient.get<{ data: WorkshopRequestDetail; can_act?: boolean; is_history_viewer?: boolean }>(`/admin/workshop-requests/${id}`, silent)
  const payload = res.data as unknown as Record<string, unknown>
  const detail = (payload.data ?? payload) as WorkshopRequestDetail
  if (typeof payload.can_act === 'boolean') {
    detail.can_act = payload.can_act
  }
  if (typeof payload.is_history_viewer === 'boolean') {
    detail.is_history_viewer = payload.is_history_viewer
  }
  return detail
}

export async function approveWorkshopRequest(
  id: number,
  notes?: string,
  selectedDateOption?: number | null,
): Promise<{ message: string }> {
  const body: Record<string, unknown> = { notes }
  if (selectedDateOption != null) body.selected_date_option = selectedDateOption
  const res = await apiClient.post<{ message: string }>(`/admin/workshop-requests/${id}/approve`, body)
  return res.data
}

export async function rejectWorkshopRequest(id: number, notes?: string): Promise<{ message: string }> {
  const res = await apiClient.post<{ message: string }>(`/admin/workshop-requests/${id}/reject`, { notes })
  return res.data
}

export async function fetchWorkshopWorkflowHistory(id: number): Promise<WorkflowHistoryResponse> {
  const res = await apiClient.get<WorkflowHistoryResponse>(`/admin/workshop-requests/${id}/workflow-history`, silent)
  return res.data
}

// ── «إنشاء مسودة ورشة من الطلب» — program form prefill ─────────────────────────────────────────────────────────────

export type PrefillLocationType = 'online' | 'offline' | 'hybrid'

export type PrefillScheduleOption = { option: number; date: string | null; time: string | null }

/** Values the request PROPOSES: shown as «يحتاج تحديدًا», never written into the date / price / trainer fields. */
export type PrefillNeedsDecision =
  | { field: 'schedule'; labelAr: string; options: PrefillScheduleOption[]; selectedOption: number | null }
  | { field: 'price'; labelAr: string; type: 'free' | 'paid'; amount: number | null }
  | { field: 'instructor'; labelAr: string; name: string; jobTitle: string }

export type WorkshopRequestProgramPrefill = {
  request: { id: number; programName: string; status: string; workflowStatus: string }
  fromRequest: {
    title: string
    targetAudience: string
    topics: string
    categories: string[]
    locationType: PrefillLocationType | null
  }
  needsDecision: PrefillNeedsDecision[]
}

export type PrefillLoadResult =
  | { ok: true; prefill: WorkshopRequestProgramPrefill }
  | { ok: false; status: number | null; code: string | null; aborted?: boolean }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
const numOrNull = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  return Number.isFinite(n) ? n : null
}

function parseNeedsDecision(raw: unknown): PrefillNeedsDecision | null {
  if (!isObj(raw)) return null
  const labelAr = text(raw.label_ar)
  const value = isObj(raw.value) ? raw.value : {}
  if (raw.field === 'schedule') {
    const options = (Array.isArray(value.options) ? value.options : [])
      .filter(isObj)
      .map((o, i) => ({ option: numOrNull(o.option) ?? i + 1, date: text(o.date) || null, time: text(o.time) || null }))
      .filter((o) => o.date || o.time)
    if (options.length === 0) return null
    return { field: 'schedule', labelAr: labelAr || 'المواعيد المقترحة', options, selectedOption: numOrNull(value.selected_option) }
  }
  if (raw.field === 'price') {
    const type = value.type === 'paid' ? 'paid' : value.type === 'free' ? 'free' : null
    if (!type) return null
    return { field: 'price', labelAr: labelAr || 'رسوم الحضور', type, amount: numOrNull(value.amount) }
  }
  if (raw.field === 'instructor') {
    const name = text(value.name)
    if (!name) return null
    return { field: 'instructor', labelAr: labelAr || 'المدرب المقترح', name, jobTitle: text(value.job_title) }
  }
  return null
}

export function parseWorkshopRequestProgramPrefill(body: unknown): WorkshopRequestProgramPrefill | null {
  const data = isObj(body) && isObj(body.data) ? body.data : null
  if (!data || !isObj(data.request)) return null
  const id = numOrNull(data.request.id)
  if (!id || id <= 0) return null
  const from = isObj(data.from_request) ? data.from_request : {}
  const loc = from.location_type
  return {
    request: {
      id,
      programName: text(data.request.program_name),
      status: text(data.request.status),
      workflowStatus: text(data.request.workflow_status),
    },
    fromRequest: {
      title: text(from.title),
      targetAudience: text(from.target_audience),
      topics: text(from.topics),
      categories: Array.isArray(from.categories) ? from.categories.map(text).filter(Boolean) : [],
      locationType: loc === 'online' || loc === 'offline' || loc === 'hybrid' ? loc : null,
    },
    needsDecision: (Array.isArray(data.needs_decision) ? data.needs_decision : []).map(parseNeedsDecision).filter((x): x is PrefillNeedsDecision => x !== null),
  }
}

/** `GET /admin/workshop-requests/{id}/program-prefill` — never throws; a 403 (`workshop_request_forbidden`) is a normal answer. */
export async function fetchWorkshopRequestProgramPrefill(id: number, signal?: AbortSignal): Promise<PrefillLoadResult> {
  try {
    const res = await apiClient.get<unknown>(`/admin/workshop-requests/${id}/program-prefill`, { ...silent, signal })
    const prefill = parseWorkshopRequestProgramPrefill(res.data)
    return prefill ? { ok: true, prefill } : { ok: false, status: null, code: 'invalid' }
  } catch (e) {
    if (axios.isCancel(e) || (axios.isAxiosError(e) && e.code === 'ERR_CANCELED')) return { ok: false, status: null, code: null, aborted: true }
    const status = axios.isAxiosError(e) ? e.response?.status ?? null : null
    const body = axios.isAxiosError(e) && isObj(e.response?.data) ? e.response.data : {}
    return { ok: false, status, code: typeof body.code === 'string' ? body.code : null }
  }
}
