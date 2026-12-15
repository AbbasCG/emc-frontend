import apiClient from '@/api/axios'
import { unwrapData } from '@/api/unwrap'

/**
 * The two insights dashboards (backend `routes/workshop_request_flow/insights.php`, one metrics core):
 *
 *   «مؤشرات البرامج والمسارات»  GET /insights/programs/summary | records
 *   «مؤشرات الجودة»             GET /insights/quality/summary | records | items/{type}/{id} | export
 *
 * Every instant is ISO-8601 UTC; every rate is a 0..1 ratio (4 decimals) or null when there is nothing to divide by. The server decides
 * who may read (403 otherwise) and, per drill-down row, whether the viewer may open the program / the request (`can_open_*`).
 */

export type InsightsType = 'workshop' | 'course' | 'path'
export type DeliveryMode = 'in_person' | 'remote' | 'hybrid'
export type RequestStatus = 'in_progress' | 'final_approved' | 'rejected'
export type ProgramState = 'upcoming' | 'in_progress' | 'executed' | 'unscheduled'
export type SourceKey = 'whatsapp' | 'instagram' | 'telegram' | 'linkedin' | 'tiktok' | 'public' | 'unknown'

/** The filters both dashboards (and their drill-downs / export) share. `tz` = the viewer's zone (local days of from / to). */
export interface InsightsFilters {
  from: string | null
  to: string | null
  type: InsightsType | null
  deliveryMode: DeliveryMode | null
  requestStatus: RequestStatus | null
}

export interface Pagination {
  page: number
  per_page: number
  total: number
  last_page: number
}

export interface ProgramLink {
  type: string | null
  id: number
  slug: string | null
  details_path: string | null
}

export interface RequestLink {
  id: number
  path: string
}

export interface SourceRow {
  source: SourceKey | string
  label: string
  registrations: number
  attendees: number
  attendance_rate: number | null
}

/* ── programs ─────────────────────────────────────────────────────────── */

export interface StageCount {
  stage: string
  step?: number
  label: string
  count: number
}

export interface ProgramsSummary {
  range: { start_utc: string | null; end_utc: string | null }
  now: string
  programs: Record<ProgramState, number> & {
    total: number
    by_type: Record<InsightsType, Record<ProgramState | 'total', number>>
  }
  workshop_requests: {
    applicable: boolean
    total: number
    stages: StageCount[]
    rejected: StageCount
    final_approved: StageCount
  }
  registrations: { registrations: number; attendees: number; attendance_rate: number | null }
  occupancy: { items_with_capacity: number; capacity: number; registrations: number; occupancy_rate: number | null }
  sources: SourceRow[]
  definitions: Record<string, string>
}

export interface ItemRow {
  type: InsightsType
  type_label: string
  id: number
  slug: string | null
  title: string
  state: ProgramState
  state_label: string
  starts_at: string | null
  ends_at: string | null
  delivery_mode: DeliveryMode | null
  capacity: number | null
  registrations: number | null
  attendees: number | null
  attendance_rate: number | null
  occupancy_rate: number | null
  workshop_request_id: number | null
  links: { program: ProgramLink; workshop_request: RequestLink | null }
  can_open_program: boolean
  can_open_request: boolean
  // executed_programs (quality) completeness columns
  meetings_started?: number | null
  sheets_approved?: number | null
  sheets_pending?: number | null
  evaluations_sent?: number | null
  evaluations_answered?: number | null
  evaluation_response_rate?: number | null
  has_attendance?: boolean | null
  has_evaluation?: boolean | null
  has_responses?: boolean | null
}

export interface RequestRow {
  id: number
  program_name: string
  stage: string
  stage_label: string
  current_step: number
  workflow_status: string | null
  delivery_mode: DeliveryMode | null
  submitted_at: string | null
  rejected_at: string | null
  rejected_step: number | null
  rejection_reason?: string | null
  linked_program: { type: string | null; id: number; slug: string | null; title: string } | null
  links: { workshop_request: RequestLink; program: ProgramLink | null }
  can_open_request: boolean
  can_open_program: boolean
}

export interface RegistrationRow {
  row_id: number
  row_kind: 'registration' | 'path_enrollment'
  item: { type: InsightsType; id: number; slug: string | null; title: string }
  source: string
  source_label: string
  attended: boolean
  registered_at: string | null
  links: { program: ProgramLink }
  can_open_program: boolean
}

export interface StepRow {
  workshop_request_id: number
  program_name: string | null
  step: number
  step_label: string
  department_key: string | null
  status: string
  status_label: string
  entered_at: string | null
  decided_at: string | null
  duration_hours: number | null
  actor_name: string | null
  links: { workshop_request: RequestLink }
  can_open_request: boolean
  /** Rejection reason; null when there is none or the viewer may not read it. */
  reason?: string | null
  cycle_hours?: number | null
  submitted_at?: string | null
  notes?: string | null
}

export type ProgramsMetric = 'programs' | 'occupancy' | 'workshop_requests' | 'registrations'
export type QualityMetric = 'requests' | 'pending' | 'reviews' | 'decisions' | 'rejections' | 'step_durations' | 'cycle' | 'executed_programs'

/** The extra keys of one drill-down (beside the filters). */
export type DrillParams = Record<string, string>

export interface RecordsPage<T = unknown> {
  metric: string
  data: T[]
  pagination: Pagination
}

/* ── quality ──────────────────────────────────────────────────────────── */

export interface DurationRow {
  step: number
  label: string
  decided?: number
  measured: number
  avg_hours: number | null
  median_hours: number | null
}

export interface DecisionByStep {
  step: number
  label: string
  approved: number
  rejected: number
  acknowledged: number
  skipped: number
}

export interface QualitySummary {
  range: { start_utc: string | null; end_utc: string | null }
  now: string
  period_basis: { requests: string; decisions: string; programs: string }
  pending: { first_review: StageCount; final_review: StageCount }
  workshop_requests: { applicable: boolean; total: number; stages: StageCount[] }
  review_time: DurationRow[]
  decisions: { quality: { approved: number; rejected: number }; by_step: DecisionByStep[] }
  rejections: { total: number; by_step: StageCount[]; latest: StepRow[] }
  step_durations: DurationRow[]
  cycle: { final_approvals: number; avg_hours: number | null; median_hours: number | null }
  programs: { total: number; executed: number }
  completeness: {
    attendance: {
      programs_executed: number
      with_attendance: number
      without_attendance: number
      rate: number | null
      registrations: number
      attendees: number
      attendance_rate: number | null
      meetings_started: number
      sheets_approved: number
      sheet_rate: number | null
      programs_with_pending_sheets: number
    }
    evaluation: {
      programs_executed: number
      with_evaluation: number
      without_evaluation: number
      with_responses: number
      without_responses: number
      invitations_sent: number
      responses: number
      evaluators: number
      response_rate: number | null
      coverage_rate: number | null
    }
  }
  definitions: Record<string, string>
}

export interface QuestionResult {
  key: string
  label_ar: string
  type: string
  answered?: number
  avg?: number | null
  distribution?: Record<string, number>
  counts?: Record<string, number>
  yes?: number
  no?: number
  /** Too few answers to show this question without exposing who answered. */
  suppressed?: boolean
}

export interface QualityItemDetail {
  item: ItemRow
  workshop_request: (RequestRow & { steps: StepRow[] }) | null
  registrations: { registrations: number; attendees: number; attendance_rate: number | null; sources: SourceRow[] }
  occupancy: { capacity: number | null; occupied: number; occupancy_rate: number | null }
  attendance: {
    registrations: number
    attendees: number
    attendance_rate: number | null
    meetings_started: number
    sheets_approved: number
    sheets_pending: number
  }
  evaluation: {
    invitations_sent: number
    responses: number
    evaluators: number
    response_rate: number | null
    average_rating: number | null
    per_question: QuestionResult[]
    template_version?: number | null
    legacy: { count: number; average_rating: number | null }
  }
}

export type ExportDataset = 'programs' | 'requests'

/* ── requests ─────────────────────────────────────────────────────────── */

const OWN_ERRORS = { skipErrorToast: true } as const

/**
 * The query string of every insights call: only the filters that are set, plus the viewer's zone. `requestStatus` is sent only by the
 * quality dashboard (the programs endpoints accept it but nothing there reads it).
 */
export function insightsParams(filters: InsightsFilters, tz: string | null, extra: DrillParams = {}): Record<string, string> {
  const params: Record<string, string> = {}
  if (filters.from) params.from = filters.from
  if (filters.to) params.to = filters.to
  if (tz) params.tz = tz
  if (filters.type) params.type = filters.type
  if (filters.deliveryMode) params.delivery_mode = filters.deliveryMode
  if (filters.requestStatus) params.request_status = filters.requestStatus
  for (const [k, v] of Object.entries(extra)) {
    if (v !== '') params[k] = v
  }

  return params
}

function payload<T>(raw: unknown): T {
  return unwrapData<T>(raw)
}

function records<T>(raw: unknown): RecordsPage<T> {
  const o = payload<Partial<RecordsPage<T>>>(raw) ?? {}
  const p = (o.pagination ?? {}) as Partial<Pagination>

  return {
    metric: String(o.metric ?? ''),
    data: Array.isArray(o.data) ? o.data : [],
    pagination: {
      page: Number(p.page ?? 1),
      per_page: Number(p.per_page ?? 20),
      total: Number(p.total ?? 0),
      last_page: Math.max(1, Number(p.last_page ?? 1)),
    },
  }
}

export async function fetchProgramsInsightsSummary(filters: InsightsFilters, tz: string | null): Promise<ProgramsSummary> {
  const { data } = await apiClient.get<unknown>('/insights/programs/summary', { ...OWN_ERRORS, params: insightsParams({ ...filters, requestStatus: null }, tz) })

  return payload<ProgramsSummary>(data)
}

export async function fetchProgramsInsightsRecords<T = unknown>(
  filters: InsightsFilters,
  tz: string | null,
  metric: ProgramsMetric,
  drill: DrillParams,
  page: number,
): Promise<RecordsPage<T>> {
  const { data } = await apiClient.get<unknown>('/insights/programs/records', {
    ...OWN_ERRORS,
    params: insightsParams({ ...filters, requestStatus: null }, tz, { ...drill, metric, page: String(page) }),
  })

  return records<T>(data)
}

export async function fetchQualityInsightsSummary(filters: InsightsFilters, tz: string | null): Promise<QualitySummary> {
  const { data } = await apiClient.get<unknown>('/insights/quality/summary', { ...OWN_ERRORS, params: insightsParams(filters, tz) })

  return payload<QualitySummary>(data)
}

export async function fetchQualityInsightsRecords<T = unknown>(
  filters: InsightsFilters,
  tz: string | null,
  metric: QualityMetric,
  drill: DrillParams,
  page: number,
): Promise<RecordsPage<T>> {
  const { data } = await apiClient.get<unknown>('/insights/quality/records', {
    ...OWN_ERRORS,
    params: insightsParams(filters, tz, { ...drill, metric, page: String(page) }),
  })

  return records<T>(data)
}

export async function fetchQualityInsightsItem(type: InsightsType, id: number): Promise<QualityItemDetail> {
  const { data } = await apiClient.get<unknown>(`/insights/quality/items/${type}/${id}`, OWN_ERRORS)

  return payload<QualityItemDetail>(data)
}

function filenameFrom(header: unknown, fallback: string): string {
  if (typeof header !== 'string') return fallback
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header)

  return match?.[1] ? decodeURIComponent(match[1]) : fallback
}

/** The report as a CSV file (UTF-8 BOM, Arabic headers), with the current filters, saved through the browser. */
export async function downloadQualityInsightsCsv(filters: InsightsFilters, tz: string | null, dataset: ExportDataset): Promise<void> {
  const res = await apiClient.get<Blob>('/insights/quality/export', {
    ...OWN_ERRORS,
    params: insightsParams(filters, tz, { dataset, format: 'csv' }),
    responseType: 'blob',
  })
  const filename = filenameFrom(res.headers?.['content-disposition'], `quality-insights-${dataset}.csv`)
  const url = URL.createObjectURL(res.data)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
