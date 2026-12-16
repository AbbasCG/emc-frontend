import apiClient from './axios'
import {
  normalizeModuleCan,
  PLATFORMS,
  STAGES,
  toContentError,
  type ModuleCan,
  type Platform,
  type Stage,
} from './marketingContentApi'
import { normalizeTally, SOURCE_LABELS, type Tally } from './marketingResultsApi'

/**
 * «نظرة عامة» of «الإعلام والتسويق»: GET /marketing/content/overview?tz=&week_of=&campaign=&platform=
 *
 * Real numbers only. Every indicator carries the server's `filter`: the planner opened with it shows exactly the counted pieces
 * (GET /pieces answers the same total). Blocks the viewer may not see (unassigned, workload) arrive as null and are not shown; the
 * registrations block carries real numbers by platform (the Programs / Quality metrics core), or `available: false` with a quiet note
 * when no program-linked campaign is in scope (never demo numbers).
 */

const BASE = '/marketing/content'
const silent = { skipErrorToast: true as const }

type Raw = Record<string, unknown>
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const obj = (v: unknown): Raw => (isObj(v) ? v : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : fallback)
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)
const int = (v: unknown): number => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.max(0, Math.trunc(Number(v))) : 0)
const intOrNull = (v: unknown): number | null => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Math.trunc(Number(v)))
const positiveOrNull = (v: unknown): number | null => {
  const n = intOrNull(v)

  return n !== null && n > 0 ? n : null
}
const bool = (v: unknown): boolean => v === true || v === 1 || v === '1' || v === 'true'
const platformOf = (v: unknown): Platform | null => ((PLATFORMS as readonly string[]).includes(str(v)) ? (str(v) as Platform) : null)
const platforms = (v: unknown): Platform[] => arr(v).map(platformOf).filter((p): p is Platform => p !== null)
const stageOf = (v: unknown): Stage | null => ((STAGES as readonly string[]).includes(str(v)) ? (str(v) as Stage) : null)

/** The query a planner indicator opens with; kept as the server sent it (the planner's parser validates each key). */
export type OverviewFilter = Record<string, unknown>

const filterOf = (v: unknown): OverviewFilter | null => (isObj(v) && Object.keys(v).length > 0 ? v : null)

export interface CountIndicator {
  count: number
  filter: OverviewFilter | null
}

export interface OverviewIndicators {
  /** `mine`: what this viewer may review (null without a review right). */
  awaitingReview: CountIndicator & { versions: number; publishingToday: number; mine: CountIndicator | null }
  overdue: CountIndicator & { byReason: { content: number; design: number; publish: number; proposed: number } }
  /** null: the viewer has no assign right (the block is not shown). */
  unassigned:
    | (CountIndicator & {
        contentOwner: CountIndicator
        designer: CountIndicator
        platformOwner: CountIndicator & { platforms: Platform[] }
      })
    | null
  onTime: { rate: number | null; published: number; onTime: number; windowDays: number }
  registrations: OverviewRegistrations
}

export type RegistrationsPeriod = 'all' | 'week'

export interface SourceTally extends Tally {
  source: string
  label: string
}

export interface RegistrationsCampaign {
  campaignId: number
  title: string
  program: { itemType: string; itemId: number; title: string } | null
  totals: Tally
  bySource: SourceTally[]
  /** The scope «نتائج الحملة» opens with (from, to, tz): the same numbers. */
  resultsQuery: Record<string, string>
}

export interface OverviewRegistrations {
  available: boolean
  /** The server's quiet sentence when unavailable. */
  note: string | null
  reason: string | null
  period: RegistrationsPeriod
  range: { from: string; to: string; tz: string } | null
  platform: string | null
  campaignsCounted: number
  programsCounted: number
  totals: Tally
  bySource: SourceTally[]
  campaigns: RegistrationsCampaign[]
}

export const ATTENTION_KINDS = [
  'review',
  'content_late',
  'design_late',
  'publish_late',
  'proposed_late',
  'no_content_owner',
  'no_designer',
  'platform_without_owner',
  'campaign_on_hold',
] as const
export type AttentionKind = (typeof ATTENTION_KINDS)[number]

export interface AttentionItem {
  kind: AttentionKind
  label: string
  pieceId: number | null
  campaignId: number | null
  title: string
  campaignTitle: string | null
  at: string | null
  detail: string | null
  platforms: Platform[]
  filter: OverviewFilter | null
}

export const OVERVIEW_STAGES = ['idea', 'writing', 'design', 'review', 'approved', 'scheduled', 'published'] as const satisfies readonly Stage[]

export interface CampaignProgressRow {
  id: number
  title: string
  onHold: boolean
  onHoldReasons: string[]
  program: { startsAt: string | null; startDate: string | null; startConfirmed: boolean } | null
  total: number
  approved: number
  byStage: Partial<Record<Stage, number>>
  versionsPublished: number
  versionsActive: number
  late: number
  filter: OverviewFilter | null
}

export type ScheduleKind = 'scheduled' | 'published' | 'proposed'

export interface ScheduleItem {
  kind: ScheduleKind
  pieceId: number
  versionId: number | null
  platform: Platform | null
  at: string | null
  title: string
  campaignTitle: string | null
  stage: Stage | null
  late: boolean
}

export interface ScheduleDay {
  date: string
  weekday: string
  isToday: boolean
  items: ScheduleItem[]
  filter: OverviewFilter | null
}

export type WorkRole = 'writer' | 'designer' | 'platform_owner'

export interface WorkloadRow {
  user: { id: number; name: string }
  roles: WorkRole[]
  platforms: Platform[]
  open: number
  byStage: Partial<Record<Stage, number>>
  late: number
  filter: OverviewFilter | null
}

/** «يحتاج تدخلك» by kind: the real totals (the list itself is capped) and the planner filter that opens each kind («عرض الكل»). */
export interface AttentionSummary {
  total: number
  shown: number
  /**
   * `count` is always PIECES (exactly what `filter` opens). `campaigns` is sent for `campaign_on_hold` only: how many campaigns
   * are held (the wording), while «عرض الكل» opens their `count` pieces.
   */
  kinds: { kind: AttentionKind; label: string; count: number; campaigns: number | null; filter: OverviewFilter | null }[]
}

export function normalizeAttentionSummary(v: unknown): AttentionSummary | null {
  if (!isObj(v)) return null
  const kinds = arr(v.kinds)
    .map((k) => {
      const r = obj(k)
      const kind = str(r.kind) as AttentionKind
      if (!(ATTENTION_KINDS as readonly string[]).includes(kind)) return null

      return { kind, label: str(r.label), count: int(r.count), campaigns: r.campaigns === undefined || r.campaigns === null ? null : int(r.campaigns), filter: filterOf(r.filter) }
    })
    .filter((k): k is AttentionSummary['kinds'][number] => k !== null && k.count > 0)

  return { total: int(v.total), shown: int(v.shown), kinds }
}

export interface Overview {
  generatedAt: string | null
  timezone: string
  week: { from: string; to: string }
  indicators: OverviewIndicators
  attention: AttentionItem[]
  /** The server's cap on `attention` when it says it (the list is cut there); null: not sent. */
  attentionLimit: number | null
  /** null: an older server without `attention_summary`. */
  attentionSummary: AttentionSummary | null
  campaigns: CampaignProgressRow[]
  schedule: ScheduleDay[]
  /** null: the viewer has no assign right (the block is not shown). */
  workload: WorkloadRow[] | null
  can: ModuleCan
}

const countOf = (v: unknown): CountIndicator => {
  const r = obj(v)

  return { count: int(r.count), filter: filterOf(r.filter) }
}

const byStage = (v: unknown): Partial<Record<Stage, number>> => {
  const out: Partial<Record<Stage, number>> = {}
  for (const [k, n] of Object.entries(obj(v))) {
    const s = stageOf(k)
    if (s) out[s] = int(n)
  }

  return out
}

export function normalizeIndicators(v: unknown): OverviewIndicators {
  const r = obj(v)
  const review = obj(r.awaiting_review)
  const overdue = obj(r.overdue)
  const reasons = obj(overdue.by_reason)
  const onTime = obj(r.on_time)
  const reg = obj(r.registrations)
  const un = isObj(r.unassigned) ? r.unassigned : null

  return {
    awaitingReview: { ...countOf(review), versions: int(review.versions), publishingToday: int(review.publishing_today), mine: isObj(review.mine) ? countOf(review.mine) : null },
    overdue: {
      ...countOf(overdue),
      byReason: { content: int(reasons.content_due), design: int(reasons.design_due), publish: int(reasons.publish_due), proposed: int(reasons.proposed_due) },
    },
    unassigned:
      un ?
        {
          ...countOf(un),
          contentOwner: countOf(un.content_owner),
          designer: countOf(un.designer),
          platformOwner: { ...countOf(un.platform_owner), platforms: platforms(obj(un.platform_owner).platforms) },
        }
      : null,
    onTime: {
      rate: onTime.rate === null || onTime.rate === undefined || !Number.isFinite(Number(onTime.rate)) ? null : Math.min(1, Math.max(0, Number(onTime.rate))),
      published: int(onTime.published),
      onTime: int(onTime.on_time),
      windowDays: int(onTime.window_days) || 30,
    },
    // Only an explicit `available: true` shows numbers; anything else is the quiet state.
    registrations: normalizeRegistrations(reg),
  }
}

function sourceTally(v: unknown): SourceTally | null {
  const r = obj(v)
  const source = strOrNull(r.source)

  return source ? { source, label: strOrNull(r.label) ?? SOURCE_LABELS[source] ?? source, ...normalizeTally(r) } : null
}

const sourceTallies = (v: unknown): SourceTally[] => arr(v).map(sourceTally).filter((x): x is SourceTally => x !== null)

function rangeQuery(v: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, val] of Object.entries(obj(v))) {
    if ((k === 'from' || k === 'to' || k === 'tz') && typeof val === 'string' && val !== '') out[k] = val
  }

  return out
}

export function normalizeRegistrations(v: unknown): OverviewRegistrations {
  const r = obj(v)
  const rg = obj(r.range)
  const range = strOrNull(rg.from) && strOrNull(rg.to) ? { from: str(rg.from), to: str(rg.to), tz: str(rg.tz, 'Asia/Riyadh') } : null
  const available = r.available === true

  return {
    available,
    note: strOrNull(r.note),
    reason: strOrNull(r.reason),
    period: r.period === 'week' ? 'week' : 'all',
    range,
    platform: strOrNull(r.platform),
    campaignsCounted: int(r.campaigns_counted),
    programsCounted: int(r.programs_counted),
    totals: normalizeTally(r.totals),
    bySource: sourceTallies(r.by_source),
    campaigns:
      available ?
        arr(r.campaigns)
          .map((x): RegistrationsCampaign | null => {
            const c = obj(x)
            const id = positiveOrNull(c.campaign_id)
            if (id === null) return null
            const program = obj(c.program)
            const programId = positiveOrNull(program.item_id)

            return {
              campaignId: id,
              title: str(c.title),
              program: programId !== null ? { itemType: str(program.item_type, 'course'), itemId: programId, title: str(program.title) } : null,
              totals: normalizeTally(c.totals),
              bySource: sourceTallies(c.by_source),
              resultsQuery: rangeQuery(obj(c.results).query),
            }
          })
          .filter((x): x is RegistrationsCampaign => x !== null)
      : [],
  }
}

export function normalizeAttention(v: unknown): AttentionItem | null {
  const r = obj(v)
  const kind = (ATTENTION_KINDS as readonly string[]).includes(str(r.kind)) ? (str(r.kind) as AttentionKind) : null
  if (!kind) return null

  return {
    kind,
    label: str(r.label),
    pieceId: intOrNull(r.piece_id),
    campaignId: intOrNull(r.campaign_id),
    title: str(r.title),
    campaignTitle: strOrNull(r.campaign_title),
    at: strOrNull(r.at),
    detail: strOrNull(r.detail),
    platforms: platforms(r.platforms),
    filter: filterOf(r.filter),
  }
}

export function normalizeCampaignProgress(v: unknown): CampaignProgressRow | null {
  const r = obj(v)
  const id = intOrNull(r.id)
  if (id === null) return null
  const program = isObj(r.program) ? r.program : null
  const versions = obj(r.versions)

  return {
    id,
    title: str(r.title),
    onHold: bool(r.on_hold),
    onHoldReasons: arr(r.on_hold_reasons)
      .map((x) => (isObj(x) ? str(x.label) : str(x)))
      .filter((x) => x !== ''),
    program: program ? { startsAt: strOrNull(program.starts_at), startDate: strOrNull(program.start_date), startConfirmed: bool(program.start_confirmed) } : null,
    total: int(r.pieces_total),
    approved: int(r.pieces_approved),
    byStage: byStage(r.pieces_by_stage),
    versionsPublished: int(versions.published),
    versionsActive: int(versions.active),
    late: int(r.late),
    filter: filterOf(r.filter),
  }
}

export function normalizeScheduleItem(v: unknown): ScheduleItem | null {
  const r = obj(v)
  const pieceId = intOrNull(r.piece_id)
  const kind = r.kind === 'scheduled' || r.kind === 'published' || r.kind === 'proposed' ? r.kind : null
  if (pieceId === null || !kind) return null

  return {
    kind,
    pieceId,
    versionId: intOrNull(r.version_id),
    platform: platformOf(r.platform),
    at: strOrNull(r.at),
    title: str(r.title),
    campaignTitle: strOrNull(r.campaign_title),
    stage: stageOf(r.stage),
    late: bool(r.late),
  }
}

export function normalizeScheduleDay(v: unknown): ScheduleDay {
  const r = obj(v)

  return {
    date: str(r.date),
    weekday: str(r.weekday),
    isToday: bool(r.is_today),
    items: arr(r.items)
      .map(normalizeScheduleItem)
      .filter((x): x is ScheduleItem => x !== null),
    filter: filterOf(r.filter),
  }
}

const ROLES: readonly WorkRole[] = ['writer', 'designer', 'platform_owner']

export function normalizeWorkload(v: unknown): WorkloadRow | null {
  const r = obj(v)
  const user = obj(r.user)
  const id = intOrNull(user.id)
  if (id === null) return null

  return {
    user: { id, name: strOrNull(typeof user.name === 'string' ? user.name.trim() : null) ?? 'عضو' },
    roles: arr(r.roles).filter((x): x is WorkRole => (ROLES as readonly unknown[]).includes(x)),
    platforms: platforms(r.platforms),
    open: int(r.open),
    byStage: byStage(r.by_stage),
    late: int(r.late),
    filter: filterOf(r.filter),
  }
}

export function normalizeOverview(body: unknown): Overview {
  const b = obj(body)
  const d = obj(b.data)
  const week = obj(d.week)

  return {
    generatedAt: strOrNull(d.generated_at),
    timezone: str(d.timezone, 'Asia/Riyadh'),
    week: { from: str(week.from), to: str(week.to) },
    indicators: normalizeIndicators(d.indicators),
    attention: arr(d.attention)
      .map(normalizeAttention)
      .filter((x): x is AttentionItem => x !== null),
    attentionLimit: positiveOrNull(d.attention_limit ?? obj(b.meta).attention_limit),
    attentionSummary: normalizeAttentionSummary(d.attention_summary),
    campaigns: arr(d.campaigns)
      .map(normalizeCampaignProgress)
      .filter((x): x is CampaignProgressRow => x !== null),
    schedule: arr(d.schedule).map(normalizeScheduleDay),
    workload: Array.isArray(d.workload) ? d.workload.map(normalizeWorkload).filter((x): x is WorkloadRow => x !== null) : null,
    can: normalizeModuleCan(obj(b.meta).can),
  }
}

export interface OverviewQuery {
  /** The viewer's IANA zone: week boundaries and «اليوم». */
  tz: string
  /** Any day of the wanted week (Y-m-d); the server's default is today. */
  weekOf?: string | null
  campaign?: number | null
  platform?: Platform | null
  /** The registrations block's period: all time (default) or the overview week. */
  registrationsPeriod?: RegistrationsPeriod | null
}

export function overviewParams(q: OverviewQuery): Record<string, string | number> {
  const p: Record<string, string | number> = { tz: q.tz }
  if (q.weekOf && /^\d{4}-\d{2}-\d{2}$/.test(q.weekOf)) p.week_of = q.weekOf
  if (q.campaign) p.campaign = q.campaign
  if (q.platform) p.platform = q.platform
  if (q.registrationsPeriod === 'week') p.registrations_period = 'week'

  return p
}

export async function fetchOverview(q: OverviewQuery, signal?: AbortSignal): Promise<Overview> {
  try {
    const res = await apiClient.get(`${BASE}/overview`, { params: overviewParams(q), signal, ...silent })

    return normalizeOverview(res.data)
  } catch (e) {
    throw toContentError(e)
  }
}
