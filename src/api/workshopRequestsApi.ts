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
  workshop_image_url?: string | null
  approved_date?: string | null
  approved_time?: string | null
  approved_date_option?: number | null
  status_label?: string | null
  rejection_notice_status?: RejectionNoticeStatus | null
  /** The delivery mode operations chose at step 3, else the one the request implies (list rows and detail). */
  delivery_mode?: DeliveryMode | null
  delivery_mode_label?: string | null
  /** The request's path, computed by the server for the viewer (detail endpoints only). */
  flow?: WorkshopRequestFlow | null
}

// ── «متطلبات التجهيز» (step 3) — `flow.operations_setup` ─────────────────────────────────────────────────────

export type DeliveryMode = 'in_person' | 'remote' | 'hybrid'
export const DELIVERY_MODES: readonly DeliveryMode[] = ['in_person', 'remote', 'hybrid']
export type OperationsSetupStatus = 'empty' | 'draft' | 'approved'

export interface OperationsSetupEquipment {
  screen: boolean | null
  sound: boolean | null
  internet: boolean | null
  hall_arrangement: string | null
}

/** The venue as the server sent it. `coordinator_contact` is ABSENT (not null) for a viewer who may not see it. */
export interface OperationsSetupVenue {
  city: string | null
  address: string | null
  hall_name: string | null
  map_url: string | null
  seat_capacity: number | null
  equipment: OperationsSetupEquipment
  doors_open_time: string | null
  check_in_method: string | null
  accessibility: string | null
  coordinator_name: string | null
  coordinator_contact?: string | null
  notes: string | null
}

/** Remote setup. `join_url`, `join_details` and `instructions` are ABSENT for a viewer who may not see them. */
export interface OperationsSetupRemote {
  platform: string | null
  join_url?: string | null
  join_details?: string | null
  instructions?: string | null
}

export interface OperationsSetupMissing {
  /** The input path of the field, e.g. `setup.venue.city`. */
  field: string
  message: string
}

export interface OperationsSetup {
  status: OperationsSetupStatus
  status_label: string | null
  delivery_mode: DeliveryMode | null
  delivery_mode_label: string | null
  delivery_mode_source: 'operations' | 'request' | null
  requested_delivery_mode: DeliveryMode | null
  requested_location_types: string[]
  needs_venue: boolean
  needs_remote: boolean
  venue: OperationsSetupVenue
  remote: OperationsSetupRemote
  internals_visible: boolean
  missing_for_approval: OperationsSetupMissing[]
  updated_by: FlowPerson | null
  updated_at: string | null
}

/** The `setup` input of PUT …/operations-setup and of the step-3 approve: sent keys replace the stored ones, null clears. */
export interface OperationsSetupInput {
  delivery_mode?: DeliveryMode | null
  venue?: Partial<Record<Exclude<keyof OperationsSetupVenue, 'equipment' | 'seat_capacity'>, string | null>> & {
    seat_capacity?: number | string | null
    equipment?: Partial<{ screen: boolean | null; sound: boolean | null; internet: boolean | null; hall_arrangement: string | null }>
  }
  remote?: Partial<Record<keyof OperationsSetupRemote, string | null>>
}

// ── The request's path («تسلسل الطلب») — the `flow` block of the detail endpoints ──────────────────────────

export type FlowStepStatus = 'approved' | 'rejected' | 'pending' | 'upcoming' | 'skipped' | 'acknowledged' | 'returned'
export type RejectionNoticeStatus = 'pending' | 'sending' | 'sent' | 'failed'

export interface FlowPerson {
  id: number
  name: string
}

export interface FlowStep {
  number: number
  key: string
  label: string
  status: FlowStepStatus | string
  status_label: string | null
  actor: FlowPerson | null
  actor_name: string | null
  acted_at: string | null
  notes: string | null
  is_current: boolean
}

export interface FlowScheduleOption {
  option: number
  date: string | null
  time: string | null
}

export interface FlowSchedule {
  approved_date: string | null
  approved_time: string | null
  approved_date_option: number | null
  is_custom: boolean
  set_by: FlowPerson | null
  set_at: string | null
  options: FlowScheduleOption[]
}

export interface FlowLinkedProgram {
  id: number
  title: string
  slug: string | null
  program_type: string | null
}

export interface FlowMarketingTask {
  id: number
  title: string
  status: string | null
  acceptance_status: string | null
  assigned_to: FlowPerson | null
  assigned_to_name: string | null
  department_id: number | null
}

export interface RejectionNotice {
  status: RejectionNoticeStatus | null
  status_label: string | null
  text: string | null
  sent_by: FlowPerson | null
  sent_at: string | null
  error: string | null
}

export interface FlowRejection {
  step: number | null
  department_key: string | null
  department_label: string | null
  rejected_by: FlowPerson | null
  rejected_at: string | null
  reason: string | null
  status_label: string | null
  notice: RejectionNotice
}

export interface FlowActions {
  can_approve: boolean
  can_reject: boolean
  can_link_program: boolean
  can_set_schedule: boolean
  can_marketing_acknowledge: boolean
  can_send_rejection: boolean
  can_open_marketing_task: boolean
  /** Step 3: may save «متطلبات التجهيز» (PUT …/operations-setup, or with the approval). */
  can_edit_operations_setup: boolean
}

export interface WorkshopRequestFlow {
  current_step: number
  current_department: string | null
  workflow_status: string
  status_label: string | null
  is_closed: boolean
  is_paid: boolean
  steps: FlowStep[]
  schedule: FlowSchedule
  /** «متطلبات التجهيز»; null when the server sent none (an older server). */
  operations_setup: OperationsSetup | null
  linked_program: FlowLinkedProgram | null
  marketing_task: FlowMarketingTask | null
  marketing_acknowledged_by: FlowPerson | null
  marketing_acknowledged_at: string | null
  rejection: FlowRejection | null
  images: { workshop_image_url: string | null; speaker_photo_url: string | null }
  actions: FlowActions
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
  if (detail && typeof detail === 'object' && 'flow' in detail) {
    detail.flow = parseWorkshopFlow(detail.flow)
  }
  if (typeof payload.can_act === 'boolean') {
    detail.can_act = payload.can_act
  }
  if (typeof payload.is_history_viewer === 'boolean') {
    detail.is_history_viewer = payload.is_history_viewer
  }
  return detail
}

/** @deprecated No `expected_step` and no schedule/link rules: use `approveWorkshopRequestStep`. Kept for older callers. */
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

/** @deprecated Sends the legacy `notes` field: use `rejectWorkshopRequestStep` (reason + expected_step). */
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

// ── The request path: flow parsing, transitions, rejection notices ──────────────────────────────────────────

const person = (v: unknown): FlowPerson | null => {
  if (!isObj(v)) return null
  const id = numOrNull(v.id)
  const name = text(v.name)
  return id !== null && name ? { id, name } : null
}
const textOrNull = (v: unknown): string | null => text(v) || null
const bool = (v: unknown): boolean => v === true

const NOTICE_STATUSES: readonly RejectionNoticeStatus[] = ['pending', 'sending', 'sent', 'failed']
const noticeStatus = (v: unknown): RejectionNoticeStatus | null =>
  NOTICE_STATUSES.includes(v as RejectionNoticeStatus) ? (v as RejectionNoticeStatus) : null

function parseNotice(raw: unknown): RejectionNotice {
  const n = isObj(raw) ? raw : {}
  return {
    status: noticeStatus(n.status),
    status_label: textOrNull(n.status_label),
    text: typeof n.text === 'string' ? n.text : null,
    sent_by: person(n.sent_by),
    sent_at: textOrNull(n.sent_at),
    error: textOrNull(n.error),
  }
}

const deliveryMode = (v: unknown): DeliveryMode | null => (DELIVERY_MODES.includes(v as DeliveryMode) ? (v as DeliveryMode) : null)
const flag = (v: unknown): boolean | null => (v === true ? true : v === false ? false : null)
const SETUP_STATUSES: readonly OperationsSetupStatus[] = ['empty', 'draft', 'approved']

/**
 * `flow.operations_setup`, read defensively. The internal keys (`venue.coordinator_contact`, `remote.join_url / join_details /
 * instructions`) are kept ONLY when the server sent them: their absence means «not for this viewer», and the UI never shows the field.
 */
export function parseOperationsSetup(raw: unknown): OperationsSetup | null {
  if (!isObj(raw)) return null
  const v = isObj(raw.venue) ? raw.venue : {}
  const eq = isObj(v.equipment) ? v.equipment : {}
  const r = isObj(raw.remote) ? raw.remote : {}
  const cap = numOrNull(v.seat_capacity)
  const venue: OperationsSetupVenue = {
    city: textOrNull(v.city),
    address: textOrNull(v.address),
    hall_name: textOrNull(v.hall_name),
    map_url: textOrNull(v.map_url),
    seat_capacity: cap !== null && cap >= 1 ? Math.trunc(cap) : null,
    equipment: { screen: flag(eq.screen), sound: flag(eq.sound), internet: flag(eq.internet), hall_arrangement: textOrNull(eq.hall_arrangement) },
    doors_open_time: textOrNull(v.doors_open_time),
    check_in_method: textOrNull(v.check_in_method),
    accessibility: textOrNull(v.accessibility),
    coordinator_name: textOrNull(v.coordinator_name),
    notes: textOrNull(v.notes),
  }
  if ('coordinator_contact' in v) venue.coordinator_contact = textOrNull(v.coordinator_contact)
  const remote: OperationsSetupRemote = { platform: textOrNull(r.platform) }
  for (const key of ['join_url', 'join_details', 'instructions'] as const) {
    if (key in r) remote[key] = textOrNull(r[key])
  }
  const source = raw.delivery_mode_source === 'operations' || raw.delivery_mode_source === 'request' ? raw.delivery_mode_source : null
  return {
    status: SETUP_STATUSES.includes(raw.status as OperationsSetupStatus) ? (raw.status as OperationsSetupStatus) : 'empty',
    status_label: textOrNull(raw.status_label),
    delivery_mode: deliveryMode(raw.delivery_mode),
    delivery_mode_label: textOrNull(raw.delivery_mode_label),
    delivery_mode_source: source,
    requested_delivery_mode: deliveryMode(raw.requested_delivery_mode),
    requested_location_types: (Array.isArray(raw.requested_location_types) ? raw.requested_location_types : []).map(text).filter(Boolean),
    needs_venue: bool(raw.needs_venue),
    needs_remote: bool(raw.needs_remote),
    venue,
    remote,
    internals_visible: bool(raw.internals_visible),
    missing_for_approval: (Array.isArray(raw.missing_for_approval) ? raw.missing_for_approval : [])
      .filter(isObj)
      .map((m) => ({ field: text(m.field), message: text(m.message) }))
      .filter((m) => m.field !== ''),
    updated_by: person(raw.updated_by),
    updated_at: textOrNull(raw.updated_at),
  }
}

/** The `flow` block, read defensively: a field the server did not send becomes its «nothing» value, never a crash. */
export function parseWorkshopFlow(raw: unknown): WorkshopRequestFlow | null {
  if (!isObj(raw)) return null
  const steps: FlowStep[] = (Array.isArray(raw.steps) ? raw.steps : []).filter(isObj).map((s) => ({
    number: numOrNull(s.number) ?? 0,
    key: text(s.key),
    label: text(s.label),
    status: text(s.status) || 'upcoming',
    status_label: textOrNull(s.status_label),
    actor: person(s.actor),
    actor_name: textOrNull(s.actor_name) ?? person(s.actor)?.name ?? null,
    acted_at: textOrNull(s.acted_at),
    notes: textOrNull(s.notes),
    is_current: bool(s.is_current),
  }))
  const sch = isObj(raw.schedule) ? raw.schedule : {}
  const lp = isObj(raw.linked_program) ? raw.linked_program : null
  const mt = isObj(raw.marketing_task) ? raw.marketing_task : null
  const rj = isObj(raw.rejection) ? raw.rejection : null
  const img = isObj(raw.images) ? raw.images : {}
  const act = isObj(raw.actions) ? raw.actions : {}
  return {
    current_step: numOrNull(raw.current_step) ?? 0,
    current_department: textOrNull(raw.current_department),
    workflow_status: text(raw.workflow_status),
    status_label: textOrNull(raw.status_label),
    is_closed: bool(raw.is_closed),
    is_paid: bool(raw.is_paid),
    steps,
    schedule: {
      approved_date: textOrNull(sch.approved_date),
      approved_time: textOrNull(sch.approved_time),
      approved_date_option: numOrNull(sch.approved_date_option),
      is_custom: bool(sch.is_custom),
      set_by: person(sch.set_by),
      set_at: textOrNull(sch.set_at),
      options: (Array.isArray(sch.options) ? sch.options : []).filter(isObj).map((o, i) => ({
        option: numOrNull(o.option) ?? i + 1,
        date: textOrNull(o.date),
        time: textOrNull(o.time),
      })),
    },
    operations_setup: parseOperationsSetup(raw.operations_setup),
    linked_program:
      lp && numOrNull(lp.id) ?
        { id: numOrNull(lp.id)!, title: text(lp.title) || `#${text(lp.id)}`, slug: textOrNull(lp.slug), program_type: textOrNull(lp.program_type) }
      : null,
    marketing_task:
      mt && numOrNull(mt.id) ?
        {
          id: numOrNull(mt.id)!,
          title: text(mt.title),
          status: textOrNull(mt.status),
          acceptance_status: textOrNull(mt.acceptance_status),
          assigned_to: person(mt.assigned_to),
          assigned_to_name: textOrNull(mt.assigned_to_name) ?? person(mt.assigned_to)?.name ?? null,
          department_id: numOrNull(mt.department_id),
        }
      : null,
    marketing_acknowledged_by: person(raw.marketing_acknowledged_by),
    marketing_acknowledged_at: textOrNull(raw.marketing_acknowledged_at),
    rejection:
      rj ?
        {
          step: numOrNull(rj.step),
          department_key: textOrNull(rj.department_key),
          department_label: textOrNull(rj.department_label),
          rejected_by: person(rj.rejected_by),
          rejected_at: textOrNull(rj.rejected_at),
          reason: typeof rj.reason === 'string' ? rj.reason : null,
          status_label: textOrNull(rj.status_label),
          notice: parseNotice(rj.notice),
        }
      : null,
    images: { workshop_image_url: textOrNull(img.workshop_image_url), speaker_photo_url: textOrNull(img.speaker_photo_url) },
    actions: {
      can_approve: bool(act.can_approve),
      can_reject: bool(act.can_reject),
      can_link_program: bool(act.can_link_program),
      can_set_schedule: bool(act.can_set_schedule),
      can_marketing_acknowledge: bool(act.can_marketing_acknowledge),
      can_send_rejection: bool(act.can_send_rejection),
      can_open_marketing_task: bool(act.can_open_marketing_task),
      can_edit_operations_setup: bool(act.can_edit_operations_setup),
    },
  }
}

/** The step the user acted on was already processed (double click, retry, someone else first): refetch and say so. */
export const STEP_ALREADY_PROCESSED = 'STEP_ALREADY_PROCESSED'
export const STEP_ALREADY_PROCESSED_MESSAGE = 'تم تنفيذ هذا الإجراء مسبقًا، تم تحديث الطلب'

const HAS_ARABIC = /[؀-ۿ]/

/** Arabic copy for the path's error codes, used only when the server's own message is missing or not Arabic. */
const FLOW_ERROR_COPY: Record<string, string> = {
  STEP_ALREADY_PROCESSED: STEP_ALREADY_PROCESSED_MESSAGE,
  PROGRAM_LINK_REQUIRED: 'أنشئ الورشة أو اربط الطلب بالسجل المرتبط قبل القبول',
  SCHEDULE_REQUIRED: 'حدّد موعد الورشة قبل القبول.',
  SCHEDULE_OPTION_INVALID: 'الموعد المقترح المختار غير متاح في هذا الطلب.',
  OPTION_INVALID: 'الموعد المقترح المختار غير متاح في هذا الطلب.',
  SCHEDULE_DATE_INVALID: 'تاريخ الورشة غير صحيح.',
  DATE_INVALID: 'تاريخ الورشة غير صحيح.',
  SCHEDULE_TIME_INVALID: 'وقت الورشة غير صحيح.',
  TIME_INVALID: 'وقت الورشة غير صحيح.',
  MARKETING_STEP_NO_DECISION: 'مرحلة الإعلام والتسويق لا تتضمن موافقة أو رفضًا.',
  REQUEST_CLOSED: 'الطلب في حالة نهائية ولا يمكن تعديله.',
  REJECTION_REASON_REQUIRED: 'سبب الرفض مطلوب.',
  NOT_AT_MARKETING_STEP: 'الطلب ليس في مرحلة الإعلام والتسويق.',
  WORKSHOP_REQUEST_ALREADY_LINKED: 'هذا الطلب مرتبط ببرنامج بالفعل.',
  COURSE_ALREADY_LINKED: 'هذا البرنامج مرتبط بطلب ورشة آخر.',
  COURSE_NOT_FOUND: 'البرنامج المحدد غير موجود.',
  COURSE_NOT_LINKABLE: 'لا يمكن ربط هذا السجل بالطلب',
  EXPECTED_STEP_REQUIRED: 'تعذّر تحديد مرحلة الطلب الحالية؛ حدّث الصفحة وحاول مجددًا.',
  LINK_ONLY_AT_PROGRAMS_STEP: 'ربط البرنامج متاح في مرحلة إدارة البرامج والمسارات فقط.',
  REJECTION_NOTICE_FAILED: 'تعذّر إرسال البريد لمقدم الطلب؛ يمكنك إعادة المحاولة.',
  REJECTION_ALREADY_SENT: 'تم إبلاغ مقدم الطلب بهذا الرفض مسبقًا.',
  REJECTION_NOTICE_IN_PROGRESS: 'الإرسال جارٍ بالفعل؛ حدّث الصفحة بعد قليل.',
  NOT_PENDING_REJECTION_NOTICE: 'لا يوجد رفض بانتظار الإبلاغ في هذا الطلب.',
  SEND_REJECTION_FORBIDDEN: 'لا تملك صلاحية إرسال الرفض لمقدم الطلب.',
  REJECTION_QUEUE_FORBIDDEN: 'لا تملك صلاحية عرض قائمة الرفض بانتظار الإبلاغ.',
  OPERATIONS_SETUP_INCOMPLETE: 'أكمل متطلبات التجهيز قبل القبول.',
  SETUP_ONLY_AT_OPERATIONS_STEP: 'متطلبات التجهيز تُسجَّل في مرحلة إدارة العمليات والتشغيل فقط.',
}

/** A refused path action: the server's Arabic message, its code, and (when it sent one) the request as it now is. */
export class WorkshopFlowError extends Error {
  readonly status: number | null
  readonly code: string | null
  readonly body: Record<string, unknown>
  readonly detail: WorkshopRequestDetail | null

  constructor(message: string, status: number | null, code: string | null, body: Record<string, unknown>, detail: WorkshopRequestDetail | null) {
    super(message)
    this.name = 'WorkshopFlowError'
    this.status = status
    this.code = code
    this.body = body
    this.detail = detail
  }

  get alreadyProcessed(): boolean {
    return this.status === 409 && this.code === STEP_ALREADY_PROCESSED
  }

  /** The server's own message when it is Arabic (null when missing or not Arabic) — unlike `message`, never a client fallback. */
  get serverMessage(): string | null {
    const m = this.body.message
    return typeof m === 'string' && HAS_ARABIC.test(m) ? m : null
  }
}

function detailFrom(body: unknown): WorkshopRequestDetail | null {
  const data = isObj(body) && isObj(body.data) ? body.data : null
  if (!data || numOrNull(data.id) === null) return null
  const detail = data as unknown as WorkshopRequestDetail
  detail.flow = parseWorkshopFlow(data.flow)
  return detail
}

function toFlowError(e: unknown, fallback: string): WorkshopFlowError {
  if (e instanceof WorkshopFlowError) return e
  if (!axios.isAxiosError(e)) return new WorkshopFlowError(fallback, null, null, {}, null)
  if (!e.response) return new WorkshopFlowError('تعذّر الاتصال بالخادم. تحقق من الاتصال ثم حاول مجددًا.', null, null, {}, null)
  const status = e.response.status
  const body = isObj(e.response.data) ? e.response.data : {}
  const code = typeof body.code === 'string' ? body.code : null
  const serverText = typeof body.message === 'string' && HAS_ARABIC.test(body.message) ? body.message : null
  let fieldText: string | null = null
  if (isObj(body.errors)) {
    const first = Object.values(body.errors).flatMap((v) => (Array.isArray(v) ? v : [v])).find((v) => typeof v === 'string' && HAS_ARABIC.test(v))
    fieldText = typeof first === 'string' ? first : null
  }
  const byStatus = status === 403 ? 'لا تملك صلاحية تنفيذ هذا الإجراء على هذا الطلب.' : status === 404 ? 'الطلب غير موجود.' : null
  const message =
    code === STEP_ALREADY_PROCESSED ? STEP_ALREADY_PROCESSED_MESSAGE
    : (serverText ?? (code ? FLOW_ERROR_COPY[code] : undefined) ?? fieldText ?? byStatus ?? fallback)
  return new WorkshopFlowError(message, status, code, body, detailFrom(body))
}

export type FlowActionResult = { message: string; detail: WorkshopRequestDetail | null }

async function postFlow(path: string, body: Record<string, unknown>, fallback: string): Promise<FlowActionResult> {
  try {
    const res = await apiClient.post<unknown>(path, body, silent)
    const payload = isObj(res.data) ? res.data : {}
    return { message: text(payload.message), detail: detailFrom(payload) }
  } catch (e) {
    throw toFlowError(e, fallback)
  }
}

/** Drop the keys that carry nothing, so the server never sees an empty field it would validate. */
function compact(body: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined && v !== null && v !== ''))
}

export type ApproveStepInput = {
  expectedStep: number
  notes?: string
  selectedDateOption?: number | null
  approvedDate?: string | null
  approvedTime?: string | null
  /** Step 3: the setup fields changed since the last save (merge semantics); omitted when nothing changed. */
  setup?: OperationsSetupInput | null
}

/** POST …/approve — always carries the step the user saw (`expected_step`). */
export function approveWorkshopRequestStep(id: number, input: ApproveStepInput): Promise<FlowActionResult> {
  const body = compact({
    expected_step: input.expectedStep,
    notes: input.notes?.trim(),
    selected_date_option: input.selectedDateOption,
    approved_date: input.selectedDateOption ? null : input.approvedDate,
    approved_time: input.selectedDateOption ? null : input.approvedTime,
  })
  // `setup` keeps its nulls (a null clears a stored field), so it is added after the compaction
  if (input.setup && Object.keys(input.setup).length > 0) body.setup = input.setup
  return postFlow(`/admin/workshop-requests/${id}/approve`, body, 'تعذّرت الموافقة على الطلب.')
}

/**
 * PUT …/operations-setup — saves «متطلبات التجهيز» as a draft at step 3 (the request does not move). Only the changed keys are sent:
 * the server merges them into the stored document, and a null clears a field.
 */
export async function saveWorkshopOperationsSetup(id: number, input: { expectedStep: number; setup: OperationsSetupInput }): Promise<FlowActionResult> {
  try {
    const res = await apiClient.put<unknown>(`/admin/workshop-requests/${id}/operations-setup`, { expected_step: input.expectedStep, setup: input.setup }, silent)
    const payload = isObj(res.data) ? res.data : {}
    return { message: text(payload.message), detail: detailFrom(payload) }
  } catch (e) {
    throw toFlowError(e, 'تعذّر حفظ متطلبات التجهيز.')
  }
}

/**
 * The field errors of a 422 (validation, OPERATIONS_SETUP_INCOMPLETE, or a SCHEDULE_* refusal that carries the setup's missing fields),
 * keyed by the setup path without its `setup.` prefix (`venue.address`, `delivery_mode`, `remote.join_url`). Other keys are dropped.
 */
export function setupFieldErrors(body: Record<string, unknown> | null | undefined): Record<string, string> {
  const errors = body && isObj(body.errors) ? body.errors : {}
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(errors)) {
    if (!key.startsWith('setup.')) continue
    const first = (Array.isArray(value) ? value : [value]).find((m) => typeof m === 'string' && m.trim() !== '')
    if (typeof first === 'string') out[key.slice('setup.'.length)] = first
  }
  return out
}

/** POST …/reject — the reason is required (client and server). */
export function rejectWorkshopRequestStep(id: number, input: { expectedStep: number; reason: string }): Promise<FlowActionResult> {
  return postFlow(`/admin/workshop-requests/${id}/reject`, { expected_step: input.expectedStep, reason: input.reason.trim() }, 'تعذّر رفض الطلب.')
}

/** POST …/marketing-acknowledge — step 5's only action: moves the request to the quality final review. */
export function acknowledgeWorkshopRequestMarketing(id: number, expectedStep: number): Promise<FlowActionResult> {
  return postFlow(`/admin/workshop-requests/${id}/marketing-acknowledge`, { expected_step: expectedStep }, 'تعذّر تأكيد الاطلاع.')
}

/** POST …/link-program — step 2 links a program that already exists. */
export function linkWorkshopRequestProgram(id: number, courseId: number, expectedStep: number): Promise<FlowActionResult> {
  return postFlow(`/admin/workshop-requests/${id}/link-program`, { course_id: courseId, expected_step: expectedStep }, 'تعذّر ربط البرنامج.')
}

/** The send action was refused (403): only the Quality & Governance manager and the active member he delegated may send. */
export const SEND_REJECTION_FORBIDDEN = 'SEND_REJECTION_FORBIDDEN'
/** The rejection-notices list itself was refused (403). Older servers answered the list with SEND_REJECTION_FORBIDDEN. */
export const REJECTION_QUEUE_FORBIDDEN = 'REJECTION_QUEUE_FORBIDDEN'

/** POST …/send-rejection — 200 sent; 502 failed (the error carries the request, retry allowed); 403 SEND_REJECTION_FORBIDDEN refused. */
export function sendWorkshopRejectionNotice(id: number, finalText: string): Promise<FlowActionResult> {
  return postFlow(`/admin/workshop-requests/${id}/send-rejection`, { final_text: finalText.trim() }, 'تعذّر إرسال الرفض لمقدم الطلب.')
}

export const REJECTION_TEXT_MIN = 2
export const REJECTION_TEXT_MAX = 5000

// ── «الرفض بانتظار الإبلاغ» ─────────────────────────────────────────────────────────────────────────────────

export type RejectionQueueFilter = 'open' | 'pending' | 'failed' | 'sent'

export interface RejectionQueueItem {
  id: number
  program_name: string
  requester_name: string
  requester_email: string
  rejected_step: number | null
  rejected_department_key: string | null
  rejected_department_label: string | null
  rejected_by: FlowPerson | null
  rejected_at: string | null
  reason: string | null
  notice: RejectionNotice
  /** The viewer may send this row's notice now (server-decided). Missing or not `true` → false (fail closed). */
  can_send: boolean
}

export interface RejectionQueuePage {
  items: RejectionQueueItem[]
  meta: { current_page: number; last_page: number; total: number }
  /** The viewer may send rejection notices at all. Support viewers (super_admin, tech_admin, admin) get false: read-only. */
  can_send: boolean
}

export type RejectionQueueResult =
  | { ok: true; page: RejectionQueuePage }
  | { ok: false; status: number | null; code: string | null; message: string }

function parseQueueItem(raw: Record<string, unknown>): RejectionQueueItem | null {
  const id = numOrNull(raw.id)
  if (!id) return null
  // the notice is either nested (`notice: {...}`) or flat (`notice_status`, `notice_text`, …)
  const notice =
    isObj(raw.notice) ?
      parseNotice(raw.notice)
    : parseNotice({
        status: raw.notice_status,
        status_label: raw.notice_status_label,
        text: raw.notice_text,
        sent_by: raw.notice_sent_by,
        sent_at: raw.notice_sent_at,
        error: raw.notice_error,
      })
  return {
    id,
    program_name: text(raw.program_name) || `طلب ورشة #${id}`,
    requester_name: text(raw.requester_name),
    requester_email: text(raw.requester_email),
    rejected_step: numOrNull(raw.rejected_step),
    rejected_department_key: textOrNull(raw.rejected_department_key),
    rejected_department_label: textOrNull(raw.rejected_department_label),
    rejected_by: person(raw.rejected_by),
    rejected_at: textOrNull(raw.rejected_at),
    reason: typeof raw.reason === 'string' ? raw.reason : null,
    notice,
    can_send: bool(raw.can_send),
  }
}

/** GET admin/workshop-requests-rejection-notices — never throws; a 403 is a normal answer the page explains. */
export async function fetchRejectionNoticeQueue(status: RejectionQueueFilter, page = 1, signal?: AbortSignal): Promise<RejectionQueueResult> {
  try {
    const res = await apiClient.get<unknown>('/admin/workshop-requests-rejection-notices', { ...silent, signal, params: { status, page } })
    const body = isObj(res.data) ? res.data : {}
    const rows = Array.isArray(body.data) ? body.data : isObj(body.data) && Array.isArray(body.data.data) ? body.data.data : []
    const items = rows.filter(isObj).map(parseQueueItem).filter((x): x is RejectionQueueItem => x !== null)
    const meta = isObj(body.meta) ? body.meta : {}
    return {
      ok: true,
      page: {
        items,
        meta: { current_page: numOrNull(meta.current_page) ?? page, last_page: numOrNull(meta.last_page) ?? 1, total: numOrNull(meta.total) ?? items.length },
        // top-level `can_send` (also read from `meta` in case the server nests it); anything but `true` → read-only
        can_send: bool(body.can_send) || bool(meta.can_send),
      },
    }
  } catch (e) {
    const err = toFlowError(e, 'تعذّر تحميل قائمة الرفض بانتظار الإبلاغ.')
    return { ok: false, status: err.status, code: err.code, message: err.message }
  }
}
