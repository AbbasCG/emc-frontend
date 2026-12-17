import apiClient from './axios'
import { toContentError } from './marketingContentApi'

/**
 * «نتائج الحملة» — registrations, attendance and attendance rate per platform link of a campaign's program
 * (GET /marketing/content/campaigns/{id}/results?from=&to=&tz=), and the same `ResultsBlock` the links list sends as `meta.results`.
 *
 * The numbers come from the shared metrics core the Programs and Quality dashboards use, so they match there (`cross_check` names the
 * exact equivalent filters). A campaign with no program answers `available: false` with a quiet reason, never zeros.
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
/** A fraction 0..1, or null (no registrations). */
export const rateOrNull = (v: unknown): number | null =>
  v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Math.min(1, Math.max(0, Number(v)))
/**
 * The program's public page as an href: only an http(s) address on THIS site's origin (the server builds it from the frontend URL).
 * Anything else (another host, `javascript:`, `data:`, unparsable) → null, so the link is simply not shown.
 */
export function sameOriginPageUrl(v: unknown): string | null {
  const raw = strOrNull(v)
  if (raw === null || typeof window === 'undefined') return null
  try {
    const u = new URL(raw.trim(), window.location.origin)

    return (u.protocol === 'http:' || u.protocol === 'https:') && u.origin === window.location.origin ? u.href : null
  } catch {
    return null
  }
}

const YMD = /^\d{4}-\d{2}-\d{2}$/
const ymdOrNull = (v: unknown): string | null => (typeof v === 'string' && YMD.test(v) ? v : null)

/** The six platforms of the links area, in the server's display order (facebook appended last). */
export const LINK_PLATFORMS = ['whatsapp', 'instagram', 'telegram', 'linkedin', 'tiktok', 'facebook'] as const
export type LinkPlatform = (typeof LINK_PLATFORMS)[number]

export const SOURCE_LABELS: Record<string, string> = {
  whatsapp: 'واتساب',
  instagram: 'إنستغرام',
  telegram: 'تيليجرام',
  linkedin: 'لينكدإن',
  tiktok: 'تيك توك',
  facebook: 'فيسبوك',
  public: 'الرابط العام',
  unknown: 'غير معروف',
}

export type SourceKind = 'platform' | 'public' | 'unknown'

export interface Tally {
  registrations: number
  attendees: number
  /** attendees ÷ registrations (0..1); null when there are no registrations. */
  attendanceRate: number | null
}

export interface ResultsRow extends Tally {
  source: string
  label: string
  kind: SourceKind
  link: { code: string | null; url: string | null; active: boolean; deactivatedAt: string | null } | null
}

export interface CrossCheckTarget {
  /** API path (e.g. `/insights/quality/items/workshop/12`), not a page address. */
  path: string
  query: Record<string, string>
  compare: string
  applies: boolean
}

export interface ResultsBlock {
  available: true
  campaign: { id: number; title: string } | null
  program: { itemType: string; itemId: number; type: string; title: string; publicUrl: string | null } | null
  timezone: string
  period: { from: string | null; to: string | null; tz: string; startUtc: string | null; endUtc: string | null } | null
  inPeriod: boolean
  inDashboardsScope: boolean
  rows: ResultsRow[]
  totals: Tally
  definitions: Record<string, string>
  crossCheck: {
    filter: Record<string, string>
    programsSummary: CrossCheckTarget | null
    qualityItem: CrossCheckTarget | null
    registrationSources: CrossCheckTarget | null
  } | null
  generatedAt: string | null
}

export interface ResultsUnavailable {
  available: false
  reason: string
  message: string
  campaign: { id: number; title: string } | null
}

export type CampaignResults = ResultsBlock | ResultsUnavailable

export const NO_PROGRAM_MESSAGE = 'هذه الحملة غير مرتبطة ببرنامج، فلا تسجيلات تُحسب لها.'
const UNAVAILABLE_MESSAGES: Record<string, string> = {
  no_program: NO_PROGRAM_MESSAGE,
  program_missing: 'البرنامج المرتبط بهذه الحملة لم يعد موجودًا، فلا تسجيلات تُحسب لها.',
}

export function normalizeTally(v: unknown): Tally {
  const r = obj(v)

  return { registrations: count(r.registrations), attendees: count(r.attendees), attendanceRate: rateOrNull(r.attendance_rate) }
}

function kindOf(source: string, raw: unknown): SourceKind {
  if (raw === 'platform' || raw === 'public' || raw === 'unknown') return raw
  if (source === 'public' || source === 'unknown') return source

  return 'platform'
}

export function normalizeResultsRow(v: unknown): ResultsRow | null {
  const r = obj(v)
  const source = strOrNull(r.source)
  if (!source) return null
  const link = isObj(r.link) ? r.link : null

  return {
    source,
    label: strOrNull(r.label) ?? SOURCE_LABELS[source] ?? source,
    kind: kindOf(source, r.kind),
    ...normalizeTally(r),
    link:
      link ?
        { code: strOrNull(link.code), url: strOrNull(link.url), active: link.active !== false, deactivatedAt: strOrNull(link.deactivated_at) }
      : null,
  }
}

function stringQuery(v: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, val] of Object.entries(obj(v))) {
    if (typeof val === 'string' && val !== '') out[k] = val
    else if (typeof val === 'number' && Number.isFinite(val)) out[k] = String(val)
  }

  return out
}

function target(v: unknown): CrossCheckTarget | null {
  const r = obj(v)
  const path = strOrNull(r.path)
  if (!path) return null

  return { path, query: stringQuery(r.query), compare: str(r.compare), applies: r.applies === undefined ? true : r.applies === true }
}

function campaignOf(v: unknown): { id: number; title: string } | null {
  const r = obj(v)
  const id = Number(r.id)

  return Number.isInteger(id) && id > 0 ? { id, title: str(r.title) } : null
}

/** The results block (campaign results, or the links list's `meta.results`); anything unreadable or `available: false` → unavailable. */
export function normalizeCampaignResults(body: unknown): CampaignResults {
  const b = obj(body)
  const d = isObj(b.data) && b.available === undefined ? b.data : b
  if (d.available !== true) {
    const reason = str(d.reason, 'no_program')

    return { available: false, reason, message: strOrNull(d.message) ?? UNAVAILABLE_MESSAGES[reason] ?? NO_PROGRAM_MESSAGE, campaign: campaignOf(d.campaign) }
  }
  const program = isObj(d.program) ? d.program : null
  const period = isObj(d.period) ? d.period : null
  const cc = isObj(d.cross_check) ? d.cross_check : null
  const programId = Number(program?.item_id)
  const definitions: Record<string, string> = {}
  for (const [k, val] of Object.entries(obj(d.definitions))) if (typeof val === 'string' && val.trim() !== '') definitions[k] = val

  return {
    available: true,
    campaign: campaignOf(d.campaign),
    program:
      program && Number.isInteger(programId) && programId > 0 ?
        { itemType: str(program.item_type, 'course'), itemId: programId, type: str(program.type, str(program.item_type, 'course')), title: str(program.title), publicUrl: sameOriginPageUrl(program.public_url) }
      : null,
    timezone: str(d.timezone, 'Asia/Riyadh'),
    period: period ? { from: ymdOrNull(period.from), to: ymdOrNull(period.to), tz: str(period.tz, str(d.timezone, 'Asia/Riyadh')), startUtc: strOrNull(period.start_utc), endUtc: strOrNull(period.end_utc) } : null,
    inPeriod: d.in_period !== false,
    inDashboardsScope: d.in_dashboards_scope !== false,
    rows: arr(d.rows)
      .map(normalizeResultsRow)
      .filter((x): x is ResultsRow => x !== null),
    totals: normalizeTally(d.totals),
    definitions,
    crossCheck: cc ? { filter: stringQuery(cc.filter), programsSummary: target(cc.programs_summary), qualityItem: target(cc.quality_item), registrationSources: target(cc.registration_sources) } : null,
    generatedAt: strOrNull(d.generated_at),
  }
}

export interface ResultsQuery {
  from?: string | null
  to?: string | null
  tz?: string | null
}

/** Only well-formed days are sent; a `to` before `from` is dropped (the server would refuse it). */
export function resultsParams(q: ResultsQuery): Record<string, string> {
  const p: Record<string, string> = {}
  const from = ymdOrNull(q.from ?? null)
  const to = ymdOrNull(q.to ?? null)
  if (from) p.from = from
  if (to && (!from || to >= from)) p.to = to
  if (q.tz && q.tz.trim() !== '') p.tz = q.tz.trim()

  return p
}

export async function fetchCampaignResults(campaignId: number, q: ResultsQuery, signal?: AbortSignal): Promise<CampaignResults> {
  try {
    const res = await apiClient.get(`/marketing/content/campaigns/${campaignId}/results`, { params: resultsParams(q), signal, ...silent })

    return normalizeCampaignResults(res.data)
  } catch (e) {
    throw toContentError(e)
  }
}

// ─── In-app addresses for the cross-check ──────────────────────────────────────────────────────────────────────────────────────────────

/**
 * «مؤشرات الجودة» opened on the same program (its per-program window), when the server says the item view applies and the program is
 * in the dashboards' scope. Whether the viewer may open it is the caller's check (page access).
 */
export function qualityCrossCheckHref(block: ResultsBlock): string | null {
  const t = block.crossCheck?.qualityItem
  if (!t || !t.applies || !block.inDashboardsScope) return null
  const m = /\/insights\/quality\/items\/(workshop|course|path)\/(\d{1,10})$/.exec(t.path)

  return m ? `/dashboard/quality/insights?item=${m[1]}:${m[2]}` : null
}

/** «مؤشرات البرامج والمسارات». */
export const PROGRAMS_INSIGHTS_PAGE = '/dashboard/programs/insights'

/**
 * «مؤشرات البرامج والمسارات» limited to this program (`item`, a course / workshop or a learning path) with the same days and zone
 * (`from` / `to` / `tz`), so its registrations and sources are the very numbers to compare. Only when the Programs comparison applies
 * (`programs_summary.applies`, absent = applies) and the program is in the dashboards' scope. Page access is the caller's check.
 */
export function programCrossCheckHref(block: ResultsBlock): string | null {
  const p = block.program
  if (!p || (p.itemType !== 'course' && p.itemType !== 'learning_path') || !block.inDashboardsScope) return null
  if (block.crossCheck?.programsSummary && !block.crossCheck.programsSummary.applies) return null
  const q = new URLSearchParams({ item: `${p.itemType}:${p.itemId}` })
  if (block.period?.from) q.set('from', block.period.from)
  if (block.period?.to) q.set('to', block.period.to)
  q.set('tz', block.period?.tz || block.timezone)

  return `${PROGRAMS_INSIGHTS_PAGE}?${q.toString()}`
}
