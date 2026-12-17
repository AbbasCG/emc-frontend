import axios from 'axios'
import apiClient from '@/api/axios'
import { SOURCE_LABELS } from './marketingResultsApi'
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
  /**
   * One program (the server's `item`: `course:ID` or `learning_path:ID`): the programs, their registrations and sources are limited to
   * it (workshop requests are not). Only the programs dashboard sets it (its `?item=`); the quality page's `?item=` opens a window.
   */
  item?: string | null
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

/**
 * A summary as the page reads it (see normalizeProgramsSummary): a block the server left out is null (its panel shows an empty
 * state), a list it left out is [], so one omitted block never breaks the page.
 */
export interface ProgramsSummary {
  range: { start_utc: string | null; end_utc: string | null } | null
  now: string | null
  programs:
    | (Record<ProgramState, number> & {
        total: number
        by_type: Partial<Record<InsightsType, Partial<Record<ProgramState | 'total', number>>>>
      })
    | null
  workshop_requests: {
    applicable: boolean
    total: number
    stages: StageCount[]
    rejected: StageCount | null
    final_approved: StageCount | null
  } | null
  registrations: { registrations: number; attendees: number; attendance_rate: number | null } | null
  occupancy: { items_with_capacity: number; capacity: number; registrations: number; occupancy_rate: number | null } | null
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
  /** The registration DAY in the viewer's zone ("2026-12-15"), not an instant. */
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

/** Read like ProgramsSummary: an omitted block is null, an omitted list is [] (see normalizeQualitySummary). */
export interface QualitySummary {
  range: { start_utc: string | null; end_utc: string | null } | null
  now: string | null
  period_basis: { requests: string; decisions: string; programs: string } | null
  pending: { first_review: StageCount | null; final_review: StageCount | null } | null
  workshop_requests: { applicable: boolean; total: number; stages: StageCount[] } | null
  review_time: DurationRow[]
  decisions: { quality: { approved: number; rejected: number } | null; by_step: DecisionByStep[] } | null
  rejections: { total: number; by_step: StageCount[]; latest: StepRow[] } | null
  step_durations: DurationRow[]
  cycle: { final_approvals: number; avg_hours: number | null; median_hours: number | null } | null
  programs: { total: number; executed: number } | null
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
    } | null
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
    } | null
  } | null
  /** Every program in scope for the filters (same computation as the programs summary); null from an older server. */
  registrations: { registrations: number; attendees: number; attendance_rate: number | null } | null
  /** Registrations and attendance by registration-link source: the 8 buckets with the marketing labels. */
  sources: SourceRow[]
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

/** Read like the summaries: `item` is required (otherwise the read fails), every other block may be null (see normalizeQualityItem). */
export interface QualityItemDetail {
  item: ItemRow
  workshop_request: (RequestRow & { steps: StepRow[] }) | null
  registrations: { registrations: number; attendees: number; attendance_rate: number | null; sources: SourceRow[] } | null
  occupancy: { capacity: number | null; occupied: number; occupancy_rate: number | null } | null
  attendance: {
    registrations: number
    attendees: number
    attendance_rate: number | null
    meetings_started: number
    sheets_approved: number
    sheets_pending: number
  } | null
  evaluation: {
    invitations_sent: number
    responses: number
    evaluators: number
    response_rate: number | null
    average_rating: number | null
    per_question: QuestionResult[]
    template_version?: number | null
    legacy: { count: number; average_rating: number | null } | null
  } | null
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
  if (filters.item) params.item = filters.item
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

/* ── defensive reading of the summaries and the item window ─────────────── */

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj | null => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null)
const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])
const strings = (v: unknown): Record<string, string> => {
  const o = obj(v)
  const out: Record<string, string> = {}
  for (const [k, t] of Object.entries(o ?? {})) if (typeof t === 'string') out[k] = t

  return out
}
/** A block's own lists are read as [] too, so a present block with a missing list still renders. */
function block<T>(v: unknown, lists: string[] = [], nested: string[] = []): T | null {
  const o = obj(v)
  if (!o) return null
  const out: Obj = { ...o }
  for (const k of lists) out[k] = list(o[k])
  for (const k of nested) out[k] = obj(o[k])

  return out as T
}

export function normalizeProgramsSummary(raw: unknown): ProgramsSummary {
  const o = obj(raw) ?? {}
  const programs = block<Obj>(o.programs)
  const wr = block<Obj>(o.workshop_requests, ['stages'], ['rejected', 'final_approved'])

  return {
    range: block(o.range),
    now: typeof o.now === 'string' ? o.now : null,
    programs: programs ? ({ ...programs, by_type: obj(programs.by_type) ?? {} } as unknown as ProgramsSummary['programs']) : null,
    workshop_requests: wr ? ({ ...wr, applicable: wr.applicable !== false } as unknown as ProgramsSummary['workshop_requests']) : null,
    registrations: block(o.registrations),
    occupancy: block(o.occupancy),
    sources: list<SourceRow>(o.sources),
    definitions: strings(o.definitions),
  }
}

export function normalizeQualitySummary(raw: unknown): QualitySummary {
  const o = obj(raw) ?? {}
  const wr = block<Obj>(o.workshop_requests, ['stages'])

  return {
    range: block(o.range),
    now: typeof o.now === 'string' ? o.now : null,
    period_basis: block(o.period_basis),
    pending: block(o.pending, [], ['first_review', 'final_review']),
    workshop_requests: wr ? ({ ...wr, applicable: wr.applicable !== false } as unknown as QualitySummary['workshop_requests']) : null,
    review_time: list<DurationRow>(o.review_time),
    decisions: block(o.decisions, ['by_step'], ['quality']),
    rejections: block(o.rejections, ['by_step', 'latest']),
    step_durations: list<DurationRow>(o.step_durations),
    cycle: block(o.cycle),
    programs: block(o.programs),
    completeness: block(o.completeness, [], ['attendance', 'evaluation']),
    registrations: block(o.registrations),
    // The marketing module's bucket names when the server leaves one out (the same 8 buckets on both sides).
    sources: list<SourceRow>(o.sources).map((r) => ({ ...r, label: r.label || SOURCE_LABELS[r.source] || r.source })),
    definitions: strings(o.definitions),
  }
}

/** «تسجيلات بلا مصدر»: the `unknown` bucket's share of all registrations (null when there are none). */
export function unknownSourceShare(summary: Pick<QualitySummary, 'registrations' | 'sources'>): { count: number; share: number | null } | null {
  const unknown = summary.sources.find((s) => s.source === 'unknown')
  if (!unknown || !summary.registrations) return null
  const total = summary.registrations.registrations

  return { count: unknown.registrations, share: total > 0 ? unknown.registrations / total : null }
}

export function normalizeQualityItem(raw: unknown): QualityItemDetail {
  const o = obj(raw) ?? {}
  const item = obj(o.item)
  if (!item) throw new Error('تعذّر قراءة تفاصيل هذا البرنامج. أعد المحاولة.')

  return {
    item: { ...item, links: obj(item.links) ?? {} } as unknown as ItemRow,
    workshop_request: block(o.workshop_request, ['steps']),
    registrations: block(o.registrations, ['sources']),
    occupancy: block(o.occupancy),
    attendance: block(o.attendance),
    evaluation: block(o.evaluation, ['per_question'], ['legacy']),
  }
}

export async function fetchProgramsInsightsSummary(filters: InsightsFilters, tz: string | null): Promise<ProgramsSummary> {
  const { data } = await apiClient.get<unknown>('/insights/programs/summary', { ...OWN_ERRORS, params: insightsParams({ ...filters, requestStatus: null }, tz) })

  return normalizeProgramsSummary(payload<unknown>(data))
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

  return normalizeQualitySummary(payload<unknown>(data))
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

  return normalizeQualityItem(payload<unknown>(data))
}

/** The file name from Content-Disposition; a malformed %-escape keeps the raw name, and no usable name falls back. */
export function filenameFrom(header: unknown, fallback: string): string {
  if (typeof header !== 'string') return fallback
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header)
  if (!match?.[1]) return fallback
  let name = match[1]
  try {
    name = decodeURIComponent(name)
  } catch {
    // keep the name as sent
  }
  name = name.replace(/[\\/]/g, '_').trim()

  return name || fallback
}

export const EXPORT_FAILED = 'تعذّر تصدير الملف. أعد المحاولة.'
const HAS_ARABIC = /[\u0600-\u06FF]/

/** An export the server refused; `message` is the server's Arabic text when it sent one, otherwise EXPORT_FAILED. */
export class InsightsExportError extends Error {
  readonly status: number | null

  constructor(message: string, status: number | null) {
    super(message)
    this.name = 'InsightsExportError'
    this.status = status
  }
}

async function blobText(b: Blob): Promise<string> {
  if (typeof b.text === 'function') return b.text()

  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(b)
  })
}

/** A blob-typed error answer is JSON text: read its Arabic `message` (or the first Arabic field error). */
async function exportError(e: unknown): Promise<InsightsExportError> {
  const res = axios.isAxiosError(e) ? e.response : undefined
  if (!res) return new InsightsExportError(EXPORT_FAILED, null)
  let body: unknown = res.data
  try {
    if (typeof Blob !== 'undefined' && body instanceof Blob) body = JSON.parse(await blobText(body))
    else if (typeof body === 'string') body = JSON.parse(body)
  } catch {
    body = null
  }
  const o = obj(body)
  const message = typeof o?.message === 'string' && HAS_ARABIC.test(o.message) ? o.message : null
  const field = Object.values(obj(o?.errors) ?? {})
    .flatMap((v) => (Array.isArray(v) ? v : [v]))
    .find((v): v is string => typeof v === 'string' && HAS_ARABIC.test(v))

  return new InsightsExportError(message ?? field ?? EXPORT_FAILED, res.status)
}

/**
 * The report as a CSV file (UTF-8 BOM, Arabic headers), with the current filters, saved through the browser. A refusal throws an
 * InsightsExportError carrying the server's Arabic message.
 */
export async function downloadQualityInsightsCsv(filters: InsightsFilters, tz: string | null, dataset: ExportDataset): Promise<void> {
  let res
  try {
    res = await apiClient.get<Blob>('/insights/quality/export', {
      ...OWN_ERRORS,
      params: insightsParams(filters, tz, { dataset, format: 'csv' }),
      responseType: 'blob',
    })
  } catch (e) {
    throw await exportError(e)
  }
  const filename = filenameFrom(res.headers?.['content-disposition'], `quality-insights-${dataset}.csv`)
  const url = URL.createObjectURL(res.data)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  // revoked after the click has handed the URL to the download (an immediate revoke can cancel it in some browsers)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
