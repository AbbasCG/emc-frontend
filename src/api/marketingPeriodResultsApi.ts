import apiClient from './axios'
import { blobErrorOf, dispositionFilename, normalizeModuleCan, PLATFORMS, toContentError, type ModuleCan, type Platform } from './marketingContentApi'
import { normalizeResultsRow, normalizeTally, rateOrNull, type ResultsRow, type Tally } from './marketingResultsApi'

/**
 * «نتائج الحملات» — the period results of every program-linked campaign the viewer can see
 * (GET /marketing/content/results?from=&to=&tz=&campaign_id=&platform=&item=), and its CSV (…/results/export.csv, same params).
 *
 * Same metrics core as the campaign window and the Programs / Quality dashboards: a program counts when one of its meetings STARTS
 * inside the period, then with its full numbers, each program once in the totals. `tz` is ALWAYS sent (the module defaults to Mecca,
 * the dashboards to the Netherlands; sending it keeps the three comparable). Fields the server does not send stay empty, never made up.
 */

const silent = { skipErrorToast: true as const }

type Raw = Record<string, unknown>
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const obj = (v: unknown): Raw => (isObj(v) ? v : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback)
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null)
const count = (v: unknown): number => {
  const n = Number(v)

  return v !== null && v !== '' && Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0
}
const YMD = /^\d{4}-\d{2}-\d{2}$/
const ymdOrNull = (v: unknown): string | null => (typeof v === 'string' && YMD.test(v) ? v : null)

export interface OnTime {
  rate: number | null
  published: number
  onTime: number
  graceMinutes: number | null
}

export interface BestPlatform extends Tally {
  source: string
  label: string
}

export interface PeriodCampaignRow extends Tally {
  id: number
  title: string
  status: string
  program: {
    itemType: string
    itemId: number
    /** workshop | course | path (the materials `?item=` kind). */
    type: string
    title: string
    state: string
    /** An ISO instant (first meeting) OR a date only («2027-03-20», a program without meetings), or null. */
    startsAt: string | null
  } | null
  pieces: { total: number; published: number }
  versions: { active: number; published: number }
  bestPlatform: BestPlatform | null
  bySource: ResultsRow[]
  /** The campaign window's query (from, to, tz) for «نتائج الحملة». */
  resultsQuery: Record<string, string>
}

export interface PeriodFilters {
  from: string | null
  to: string | null
  tz: string
  campaignId: number | null
  platform: Platform | null
  item: string | null
}

export interface PeriodResultsAvailable {
  available: true
  filters: PeriodFilters
  period: { from: string | null; to: string | null; tz: string } | null
  kpis: {
    registrations: number
    attendees: number
    attendanceRate: number | null
    fromPlatformLinks: Tally
    /** null when narrowed to one platform. */
    public: Tally | null
    unknown: Tally | null
    bestPlatform: BestPlatform | null
    onTime: OnTime
  }
  bySource: ResultsRow[]
  campaigns: PeriodCampaignRow[]
  notCounted: { id: number; title: string; reason: string }[]
  campaignsCounted: number
  programsCounted: number
  definitions: Record<string, string>
  /** `/insights/programs/summary` with the same `{from?, to?, tz}` (the server's own query, never rebuilt here). */
  crossCheck: { query: Record<string, string>; items: string[] } | null
  generatedAt: string | null
  can: ModuleCan
}

export interface PeriodResultsUnavailable {
  available: false
  reason: string
  message: string
  filters: PeriodFilters
  onTime: OnTime
  can: ModuleCan
}

export type PeriodResults = PeriodResultsAvailable | PeriodResultsUnavailable

export const PERIOD_UNAVAILABLE_MESSAGES: Record<string, string> = {
  no_program_campaigns: 'لا حملة مرتبطة ببرنامج تطابق هذه التصفية، فلا تسجيلات تُحسب.',
  no_program: 'هذه الحملة غير مرتبطة ببرنامج، فلا تسجيلات تُحسب لها.',
  program_missing: 'البرنامج المرتبط بهذه الحملة لم يعد موجودًا، فلا تسجيلات تُحسب لها.',
}

export const NOT_COUNTED_LABELS: Record<string, string> = {
  out_of_period: 'لا لقاء لبرنامجها يبدأ في هذه الفترة',
  out_of_dashboards_scope: 'برنامجها خارج لوحتي البرامج والجودة (غير منشور أو بلا موعد)',
  program_missing: 'برنامجها لم يعد موجودًا',
}

function stringQuery(v: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, val] of Object.entries(obj(v))) {
    if (typeof val === 'string' && val !== '') out[k] = val
    else if (typeof val === 'number' && Number.isFinite(val)) out[k] = String(val)
  }

  return out
}

function onTimeOf(v: unknown): OnTime {
  const r = obj(v)
  const grace = Number(r.grace_minutes)

  return { rate: rateOrNull(r.rate), published: count(r.published), onTime: count(r.on_time), graceMinutes: r.grace_minutes === undefined || !Number.isFinite(grace) ? null : grace }
}

function bestOf(v: unknown): BestPlatform | null {
  if (!isObj(v)) return null
  const source = strOrNull(v.source)

  return source ? { source, label: str(v.label, source), ...normalizeTally(v) } : null
}

const tallyOrNull = (v: unknown): Tally | null => (isObj(v) ? normalizeTally(v) : null)
const rows = (v: unknown): ResultsRow[] => arr(v).map(normalizeResultsRow).filter((x): x is ResultsRow => x !== null)

function filtersOf(v: unknown, fallbackTz: string): PeriodFilters {
  const r = obj(v)
  const id = Number(r.campaign_id)
  const platform = str(r.platform)

  return {
    from: ymdOrNull(r.from),
    to: ymdOrNull(r.to),
    tz: str(r.tz, fallbackTz) || fallbackTz,
    campaignId: Number.isInteger(id) && id > 0 ? id : null,
    platform: (PLATFORMS as readonly string[]).includes(platform) ? (platform as Platform) : null,
    item: strOrNull(r.item),
  }
}

function campaignRow(v: unknown): PeriodCampaignRow | null {
  const r = obj(v)
  const id = Number(r.id)
  if (!Number.isInteger(id) || id <= 0) return null
  const p = isObj(r.program) ? r.program : null
  const itemId = Number(p?.item_id)
  const pieces = obj(r.pieces)
  const versions = obj(r.versions)

  return {
    id,
    title: str(r.title),
    status: str(r.status),
    program:
      p && Number.isInteger(itemId) && itemId > 0 ?
        { itemType: str(p.item_type), itemId, type: str(p.type), title: str(p.title), state: str(p.state), startsAt: strOrNull(p.starts_at) }
      : null,
    pieces: { total: count(pieces.total), published: count(pieces.published) },
    versions: { active: count(versions.active), published: count(versions.published) },
    ...normalizeTally(r),
    bestPlatform: bestOf(r.best_platform),
    bySource: rows(r.by_source),
    resultsQuery: stringQuery(obj(r.results).query),
  }
}

export function normalizePeriodResults(body: unknown, fallbackTz = 'Asia/Riyadh'): PeriodResults {
  const b = obj(body)
  const d = obj(b.data)
  const can = normalizeModuleCan(obj(b.meta).can)
  const filters = filtersOf(d.filters, fallbackTz)
  const kpis = obj(d.kpis)
  if (d.available !== true) {
    const reason = str(d.reason, 'no_program_campaigns')

    return { available: false, reason, message: strOrNull(d.message) ?? PERIOD_UNAVAILABLE_MESSAGES[reason] ?? PERIOD_UNAVAILABLE_MESSAGES.no_program_campaigns, filters, onTime: onTimeOf(kpis.on_time), can }
  }
  const period = isObj(d.period) ? d.period : null
  const definitions: Record<string, string> = {}
  for (const [k, val] of Object.entries(obj(d.definitions))) if (typeof val === 'string' && val.trim() !== '') definitions[k] = val
  const ps = obj(obj(d.cross_check).programs_summary)

  return {
    available: true,
    filters,
    period: period ? { from: ymdOrNull(period.from), to: ymdOrNull(period.to), tz: str(period.tz, filters.tz) } : null,
    kpis: {
      ...normalizeTally(kpis),
      fromPlatformLinks: normalizeTally(kpis.from_platform_links),
      public: tallyOrNull(kpis.public),
      unknown: tallyOrNull(kpis.unknown),
      bestPlatform: bestOf(kpis.best_platform),
      onTime: onTimeOf(kpis.on_time),
    },
    bySource: rows(d.by_source),
    campaigns: arr(d.campaigns)
      .map(campaignRow)
      .filter((x): x is PeriodCampaignRow => x !== null),
    notCounted: arr(d.not_counted)
      .map((x) => {
        const r = obj(x)
        const id = Number(r.id)

        return Number.isInteger(id) && id > 0 ? { id, title: str(r.title), reason: str(r.reason) } : null
      })
      .filter((x): x is { id: number; title: string; reason: string } => x !== null),
    campaignsCounted: count(d.campaigns_counted),
    programsCounted: count(d.programs_counted),
    definitions,
    crossCheck: strOrNull(ps.path) ? { query: stringQuery(ps.query), items: arr(ps.items).filter((x): x is string => typeof x === 'string') } : null,
    generatedAt: strOrNull(d.generated_at),
    can,
  }
}

export interface PeriodQuery {
  from?: string | null
  to?: string | null
  tz: string
  campaignId?: number | null
  platform?: Platform | null
  item?: string | null
}

/** Well-formed days only (a `to` before `from` is dropped); `tz` always. */
export function periodParams(q: PeriodQuery): Record<string, string> {
  const p: Record<string, string> = { tz: q.tz }
  const from = ymdOrNull(q.from ?? null)
  const to = ymdOrNull(q.to ?? null)
  if (from) p.from = from
  if (to && (!from || to >= from)) p.to = to
  if (q.campaignId) p.campaign_id = String(q.campaignId)
  if (q.platform) p.platform = q.platform
  if (q.item) p.item = q.item

  return p
}

export async function fetchPeriodResults(q: PeriodQuery, signal?: AbortSignal): Promise<PeriodResults> {
  try {
    const res = await apiClient.get('/marketing/content/results', { params: periodParams(q), signal, ...silent })

    return normalizePeriodResults(res.data, q.tz)
  } catch (e) {
    throw toContentError(e)
  }
}

export async function exportPeriodResults(q: PeriodQuery): Promise<{ blob: Blob; filename: string }> {
  try {
    const res = await apiClient.get('/marketing/content/results/export.csv', { params: periodParams(q), responseType: 'blob', ...silent })

    return { blob: res.data as Blob, filename: dispositionFilename(res.headers?.['content-disposition'], 'campaign-results.csv') }
  } catch (e) {
    throw await blobErrorOf(e)
  }
}
