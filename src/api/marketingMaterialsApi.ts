import axios from 'axios'
import apiClient from './axios'
import { normalizeCampaignResults, rateOrNull, SOURCE_LABELS, type ResultsBlock } from './marketingResultsApi'

/**
 * «مواد النشر والروابط» (media & marketing) and the «مصدر رابط التسجيل» report.
 *
 * `{type}` is `workshop` | `course` | `path`; an item's key is `type:id` (`workshop:12`). Every call is silent (no global toast): the
 * page shows its own Arabic message next to what failed.
 */

const silent = { skipErrorToast: true as const }

export type MaterialType = 'workshop' | 'course' | 'path'
export type PlatformKey = 'whatsapp' | 'instagram' | 'telegram' | 'linkedin' | 'tiktok' | 'facebook'
export type RegistrationState = 'open' | 'closed' | 'none'

export const MATERIAL_TYPES: readonly MaterialType[] = ['workshop', 'course', 'path']

export interface MaterialPlatform {
  key: PlatformKey | string
  label: string
}

export interface MaterialAbilities {
  manage_images: boolean
  manage_links: boolean
  view_registration_sources: boolean
  /** Activate / deactivate a platform link: the marketing manager only. */
  activate_links?: boolean
}

export interface MaterialLink {
  platform: PlatformKey | string
  platform_label: string
  code: string | null
  url: string | null
  created_at: string | null
  /** The fields below come with the links list (GET …/links); an older answer leaves them out. */
  exists?: boolean
  /** null: no link for this platform yet. A deactivated link still opens the page but attributes new registrations to «الرابط العام». */
  active?: boolean | null
  deactivated_at?: string | null
  deactivated_by?: { id: number; name: string } | null
  /** null when the viewer may not see results (`can.viewResults`). */
  registrations?: number | null
  attendees?: number | null
  attendance_rate?: number | null
}

export interface MaterialItem {
  key: string
  type: MaterialType
  type_label: string
  id: number
  title: string
  slug: string | null
  status: string | null
  date: { start_date: string | null; start_time: string | null; end_date: string | null; source: 'program' | 'workshop_request' } | null
  registration: { state: RegistrationState; label: string }
  public_url: string | null
  /** The visitor page when the item is published with a public page; null for a draft / unpublished item (see the preview). */
  public_page_url?: string | null
  /** Any item may be seen through the protected preview (GET {preview_api_path}). */
  preview_available?: boolean
  preview_api_path?: string | null
  image_url: string | null
  /** Smaller card cover; falls back to image_url. */
  image_card_url?: string | null
  presenter: { name: string | null; photo_url: string | null; photo_downloadable: boolean; photo_source: string | null }
  links: MaterialLink[]
  can_have_links: boolean
  workshop_request_id: number | null
  created_at: string | null
  /** The program schedule (resolveProgramSchedule); absent on an older API. */
  schedule_status?: string | null
  schedule_starts_at?: string | null
  schedule_ends_at?: string | null
  next_meeting_starts_at?: string | null
  next_meeting_ends_at?: string | null
  schedule_time_known?: boolean | null
}

export interface MaterialsListMeta {
  current_page: number
  last_page: number
  per_page: number
  total: number
  platforms: MaterialPlatform[]
  abilities: MaterialAbilities
  link_query_param: string
}

export interface MaterialsListResponse {
  data: MaterialItem[]
  meta: MaterialsListMeta
}

export interface MaterialDetailResponse {
  data: MaterialItem
  meta: { platforms: MaterialPlatform[]; abilities: MaterialAbilities }
}

export const NO_ABILITIES: MaterialAbilities = { manage_images: false, manage_links: false, view_registration_sources: false, activate_links: false }

type Raw = Record<string, unknown>
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const textOr = (v: unknown, fallback: string | null): string | null => (typeof v === 'string' && v.trim() !== '' ? v : fallback)
const countOrNull = (v: unknown): number | null =>
  v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Math.max(0, Math.trunc(Number(v)))

/** One link row read defensively (the list, a create, an activate / deactivate answer). */
export function normalizeMaterialLink(v: unknown): MaterialLink | null {
  if (!isObj(v)) return null
  const platform = textOr(v.platform, null)
  if (!platform) return null
  const code = textOr(v.code, null)
  const by = isObj(v.deactivated_by) && Number.isInteger(Number(v.deactivated_by.id)) ? v.deactivated_by : null
  const exists = typeof v.exists === 'boolean' ? v.exists : code !== null

  return {
    platform,
    platform_label: textOr(v.platform_label, null) ?? SOURCE_LABELS[platform] ?? platform,
    code,
    url: textOr(v.url, null),
    created_at: textOr(v.created_at, null),
    exists,
    active: !exists ? null : typeof v.active === 'boolean' ? v.active : true,
    deactivated_at: textOr(v.deactivated_at, null),
    deactivated_by: by ? { id: Number(by.id), name: textOr(by.name, null) ?? 'عضو' } : null,
    registrations: countOrNull(v.registrations),
    attendees: countOrNull(v.attendees),
    attendance_rate: rateOrNull(v.attendance_rate),
  }
}

function normalizeAbilities(v: unknown): MaterialAbilities {
  const r = isObj(v) ? v : {}

  return {
    manage_images: r.manage_images === true,
    manage_links: r.manage_links === true,
    view_registration_sources: r.view_registration_sources === true,
    activate_links: r.activate_links === true,
  }
}

/** `workshop:12` → `{type, id}`; anything else → null (a hand-typed deep link never reaches the API). */
export function parseMaterialKey(raw: string | null | undefined): { type: MaterialType; id: number } | null {
  const m = /^(workshop|course|path):(\d{1,10})$/.exec((raw ?? '').trim())
  if (!m) return null
  const id = Number(m[2])

  return id > 0 ? { type: m[1] as MaterialType, id } : null
}

export function materialKey(type: MaterialType, id: number): string {
  return `${type}:${id}`
}

/** The in-app address of one item's detail (the creation alert links here). */
export function materialDetailHref(type: MaterialType, id: number): string {
  return `/dashboard/marketing/materials?item=${encodeURIComponent(materialKey(type, id))}`
}

export async function fetchMaterials(params: {
  search?: string
  type?: MaterialType | ''
  page?: number
  per_page?: number
}): Promise<MaterialsListResponse> {
  const query: Record<string, string | number> = {}
  if (params.search?.trim()) query.search = params.search.trim()
  if (params.type) query.type = params.type
  if (params.page) query.page = params.page
  query.per_page = Math.min(50, Math.max(1, params.per_page ?? 20))
  const res = await apiClient.get('/marketing/materials', { params: query, ...silent })
  const body = res.data as { data?: MaterialItem[]; meta?: Partial<MaterialsListMeta> }
  const meta = body.meta ?? {}

  return {
    data: Array.isArray(body.data) ? body.data : [],
    meta: {
      current_page: meta.current_page ?? 1,
      last_page: meta.last_page ?? 1,
      per_page: meta.per_page ?? query.per_page,
      total: meta.total ?? 0,
      platforms: meta.platforms ?? [],
      abilities: normalizeAbilities(meta.abilities),
      link_query_param: meta.link_query_param ?? 'via',
    },
  }
}

export async function fetchMaterial(type: MaterialType, id: number): Promise<MaterialDetailResponse> {
  const res = await apiClient.get(`/marketing/materials/${type}/${id}`, silent)
  const body = res.data as { data: MaterialItem; meta?: Partial<MaterialDetailResponse['meta']> }

  return {
    data: body.data,
    meta: { platforms: body.meta?.platforms ?? [], abilities: normalizeAbilities(body.meta?.abilities) },
  }
}

export interface MaterialLinksCan {
  manageLinks: boolean
  /** The marketing manager only. */
  activateLinks: boolean
  viewResults: boolean
}

export interface MaterialLinksResponse {
  links: MaterialLink[]
  /** null with an older answer (no `meta.can`): the caller keeps the item's abilities. */
  can: MaterialLinksCan | null
  attributionWindowDays: number | null
  /** The program's full results (no campaign); null when the viewer may not see them or the answer has none. */
  results: ResultsBlock | null
}

/** One row per platform with its state and (for those allowed) its registrations and attendance, and the window shown to staff. */
export async function fetchMaterialLinks(type: MaterialType, id: number): Promise<MaterialLinksResponse> {
  const res = await apiClient.get(`/marketing/materials/${type}/${id}/links`, silent)
  const body = (isObj(res.data) ? res.data : {}) as Raw
  const meta = isObj(body.meta) ? body.meta : null
  const can = meta && isObj(meta.can) ? meta.can : null
  const days = meta ? countOrNull(meta.attribution_window_days) : null
  const results = meta && isObj(meta.results) ? normalizeCampaignResults(meta.results) : null

  return {
    links: (Array.isArray(body.data) ? body.data : []).map(normalizeMaterialLink).filter((l): l is MaterialLink => l !== null),
    can: can ? { manageLinks: can.manageLinks === true, activateLinks: can.activateLinks === true, viewResults: can.viewResults === true } : null,
    attributionWindowDays: days && days > 0 ? days : null,
    results: results && results.available ? results : null,
  }
}

function linkFrom(body: unknown, platform: string): MaterialLink {
  const data = isObj(body) ? body.data : null

  return normalizeMaterialLink(data) ?? { platform, platform_label: SOURCE_LABELS[platform] ?? platform, code: null, url: null, created_at: null }
}

/** The ONE link of this item for that platform (created the first time, the same one afterwards — never re-activated). */
export async function createMaterialLink(
  type: MaterialType,
  id: number,
  platform: string,
): Promise<{ created: boolean; link: MaterialLink }> {
  const res = await apiClient.post(`/marketing/materials/${type}/${id}/links`, { platform }, silent)

  return { created: isObj(res.data) && res.data.created === true, link: linkFrom(res.data, platform) }
}

/**
 * Activate or deactivate this item's link for a platform (the marketing manager only). `changed: false` = it already was in that state.
 * A deactivated link keeps opening the page; new registrations through it count under «الرابط العام».
 */
export async function setMaterialLinkActive(
  type: MaterialType,
  id: number,
  platform: string,
  active: boolean,
): Promise<{ changed: boolean; link: MaterialLink }> {
  const res = await apiClient.post(`/marketing/materials/${type}/${id}/links/${encodeURIComponent(platform)}/${active ? 'activate' : 'deactivate'}`, {}, silent)

  return { changed: isObj(res.data) && res.data.changed === true, link: linkFrom(res.data, platform) }
}

/**
 * Upload or replace the cover. The answer's top-level `image_url` carries a version (`?v=hash`), so the new cover replaces a cached
 * one at once: it wins over `data.image_url`. A failure (422, or 500 IMAGE_UPLOAD_FAILED) leaves the previous cover on the server.
 */
export async function uploadMaterialImage(type: MaterialType, id: number, file: File): Promise<MaterialItem> {
  const form = new FormData()
  form.append('image', file)
  const res = await apiClient.post(`/marketing/materials/${type}/${id}/image`, form, silent)
  const body = res.data as { data: MaterialItem; image_url?: string | null }
  const versioned = typeof body.image_url === 'string' && body.image_url !== '' ? body.image_url : null

  return versioned ? { ...body.data, image_url: versioned } : body.data
}

/** The in-app (protected) address of an item's visitor-page preview. */
export function materialPreviewHref(type: MaterialType, id: number): string {
  return `/dashboard/marketing/materials/${type}/${id}/preview`
}

// ─── Visitor-page preview (drafts and unpublished items too) ─────────────────────────────────────────────────────────────────────────

export type PreviewSection = 'workshops' | 'courses' | 'learning-paths'

/** Where the date the preview shows comes from: the program's own schedule, the approved workshop request, or nowhere yet. */
export type PreviewScheduleSourceKind = 'program' | 'approved_request' | 'none'

/** «مصدر الموعد» — staff-only facts about the date the preview draws (never shown on the public page). */
export interface PreviewScheduleSource {
  source: PreviewScheduleSourceKind
  /** true = the public page shows this date; false = the program has it but does not publish it yet; null = a learning path. */
  program_confirmed: boolean | null
  /** YYYY-MM-DD */
  displayed_date: string | null
  /** HH:MM, Europe/Amsterdam wall clock */
  displayed_time: string | null
  timezone: string
  request_id: number | null
  request_status: string | null
  approved_date: string | null
  approved_time: string | null
  differs_from_request: boolean
  label_ar: string
  warning_ar: string | null
}

export interface MaterialPreview {
  type: MaterialType
  status: string
  section: PreviewSection
  registration: { enabled: false; reason: string; message: string }
  public_page_url: string | null
  /** The SAME shape as the public detail endpoint of its section (registration disabled, no meeting link). */
  data: Record<string, unknown>
  /** null with an older API (no `schedule_source`) or an answer that cannot be read: the page then adds nothing. */
  schedule_source: PreviewScheduleSource | null
}

const SCHEDULE_SOURCES: readonly PreviewScheduleSourceKind[] = ['program', 'approved_request', 'none']

function textOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : null
}

function matchOrNull(v: unknown, pattern: RegExp): string | null {
  const s = textOrNull(v)
  return s && pattern.test(s) ? s : null
}

const YMD = /^\d{4}-\d{2}-\d{2}$/u
const HM = /^\d{2}:\d{2}$/u

/** The top-level `schedule_source` of the preview answer, read defensively: an unknown or missing source → null (nothing shown). */
export function parseScheduleSource(raw: unknown): PreviewScheduleSource | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  const source = SCHEDULE_SOURCES.includes(r.source as PreviewScheduleSourceKind) ? (r.source as PreviewScheduleSourceKind) : null
  if (!source) return null
  const requestId = typeof r.request_id === 'number' ? r.request_id : typeof r.request_id === 'string' ? Number(r.request_id) : Number.NaN

  return {
    source,
    program_confirmed: typeof r.program_confirmed === 'boolean' ? r.program_confirmed : null,
    displayed_date: matchOrNull(r.displayed_date, YMD),
    displayed_time: matchOrNull(r.displayed_time, HM),
    timezone: textOrNull(r.timezone) ?? 'Europe/Amsterdam',
    request_id: Number.isInteger(requestId) && requestId > 0 ? requestId : null,
    request_status: textOrNull(r.request_status),
    approved_date: matchOrNull(r.approved_date, YMD),
    approved_time: matchOrNull(r.approved_time, HM),
    differs_from_request: r.differs_from_request === true,
    label_ar: textOrNull(r.label_ar) ?? '',
    warning_ar: textOrNull(r.warning_ar),
  }
}

export type MaterialPreviewResult = { ok: true; preview: MaterialPreview } | { ok: false; status: number | null; message: string }

const SECTIONS: readonly PreviewSection[] = ['workshops', 'courses', 'learning-paths']

/** GET /marketing/materials/{type}/{id}/preview — never throws; 403 / 404 come back as an Arabic message. */
export async function fetchMaterialPreview(type: MaterialType, id: number, signal?: AbortSignal): Promise<MaterialPreviewResult> {
  try {
    const res = await apiClient.get(`/marketing/materials/${type}/${id}/preview`, { ...silent, signal })
    const body = (res.data ?? {}) as Record<string, unknown>
    const data = body.data
    const section = SECTIONS.includes(body.section as PreviewSection) ? (body.section as PreviewSection) : null
    if (!section || !data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, status: null, message: 'تعذّر قراءة بيانات المعاينة.' }
    }
    const reg = (body.registration ?? {}) as Record<string, unknown>
    return {
      ok: true,
      preview: {
        type: (MATERIAL_TYPES.includes(body.type as MaterialType) ? body.type : type) as MaterialType,
        status: typeof body.status === 'string' ? body.status : '',
        section,
        registration: {
          enabled: false,
          reason: typeof reg.reason === 'string' ? reg.reason : 'preview',
          message: typeof reg.message === 'string' && reg.message.trim() ? reg.message : 'معاينة فقط — التسجيل غير متاح من صفحة المعاينة.',
        },
        public_page_url: typeof body.public_page_url === 'string' && body.public_page_url ? body.public_page_url : null,
        data: data as Record<string, unknown>,
        schedule_source: parseScheduleSource(body.schedule_source),
      },
    }
  } catch (error) {
    const status = axios.isAxiosError(error) ? (error.response?.status ?? null) : null
    return {
      ok: false,
      status,
      message:
        status === 404 ? 'العنصر غير موجود أو حُذف.'
        : status === 403 ? 'لا تملك صلاحية معاينة هذه الصفحة.'
        : status === 401 ? 'انتهت الجلسة. سجّل الدخول مرة أخرى.'
        : 'تعذّر تحميل المعاينة. حاول مرة أخرى.',
    }
  }
}

// ─── Image rules (the server's: jpg/jpeg/png/webp/gif, ≤ 4 MB) ─────────────────────────────────────────────────────────────────────────

export const MATERIAL_IMAGE_MAX_BYTES = 4 * 1024 * 1024
export const MATERIAL_IMAGE_ACCEPT = '.jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif'
const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif']
const IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

/** The Arabic reason a file cannot be the item's image, or null when it can. */
export function materialImageError(file: File): string | null {
  const ext = (file.name.split('.').pop() ?? '').toLowerCase()
  const typeOk = file.type ? IMAGE_MIMES.includes(file.type.toLowerCase()) : IMAGE_EXTENSIONS.includes(ext)
  if (!typeOk || !IMAGE_EXTENSIONS.includes(ext)) return 'الصورة يجب أن تكون بصيغة JPG أو PNG أو WEBP أو GIF.'
  if (file.size <= 0) return 'الملف المرفوع فارغ.'
  if (file.size > MATERIAL_IMAGE_MAX_BYTES) return 'حجم الصورة يجب ألا يتجاوز 4 ميجابايت.'

  return null
}

// ─── Presenter photo download ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export const PRESENTER_PHOTO_UNAVAILABLE = 'صورة المقدم غير متوفرة'

function filenameFrom(header: unknown, fallback: string): string {
  if (typeof header !== 'string' || header === '') return fallback
  const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(header)
  if (star?.[1]) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ''))
    } catch {
      /* fall through to the plain name */
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(header)

  return plain?.[1]?.trim() || fallback
}

/** The server's JSON error inside a blob response (`responseType: 'blob'` turns the 404 body into a Blob too). */
async function blobErrorMessage(error: unknown): Promise<string | null> {
  if (!axios.isAxiosError(error)) return null
  const data = error.response?.data as unknown
  try {
    const text = data instanceof Blob ? await data.text() : typeof data === 'string' ? data : JSON.stringify(data ?? {})
    const parsed = JSON.parse(text) as { message?: unknown }

    return typeof parsed.message === 'string' && parsed.message.trim() ? parsed.message.trim() : null
  } catch {
    return null
  }
}

export class PresenterPhotoError extends Error {}

/** Downloads the presenter photo (an attachment): a blob saved under the server's file name. Throws PresenterPhotoError with Arabic text. */
export async function downloadPresenterPhoto(type: MaterialType, id: number): Promise<string> {
  let res
  try {
    res = await apiClient.get(`/marketing/materials/${type}/${id}/presenter-photo`, { responseType: 'blob', ...silent })
  } catch (error) {
    const status = axios.isAxiosError(error) ? error.response?.status : undefined
    const message = await blobErrorMessage(error)
    throw new PresenterPhotoError(status === 404 ? (message ?? PRESENTER_PHOTO_UNAVAILABLE) : (message ?? 'تعذّر تنزيل صورة المقدم. حاول مرة أخرى.'))
  }
  const headers = (res.headers ?? {}) as Record<string, unknown>
  const filename = filenameFrom(headers['content-disposition'] ?? headers['Content-Disposition'], `presenter-${type}-${id}.jpg`)
  const url = URL.createObjectURL(res.data as Blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    a.remove()
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  return filename
}

// ─── «مصدر رابط التسجيل» report ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface RegistrationSourceRow {
  source: string
  label: string
  registrations: number
  attendees: number
  /** attendees ÷ registrations as a fraction (0..1); null when there are no registrations. */
  attendance_rate: number | null
}

export interface RegistrationSourceReport {
  item: { key: string; type: MaterialType; type_label: string; id: number; title: string }
  sources: RegistrationSourceRow[]
  totals: { registrations: number; attendees: number; attendance_rate: number | null }
  definitions: Record<string, string>
}

/** The report, or null when this viewer may not see it (403: `registration_sources.view`). Other failures throw. */
export async function fetchRegistrationSourceReport(type: MaterialType, id: number): Promise<RegistrationSourceReport | null> {
  try {
    const res = await apiClient.get(`/registration-sources/${type}/${id}`, silent)
    const body = res.data as { data?: RegistrationSourceReport } & Partial<RegistrationSourceReport>
    const report = (body.data ?? body) as RegistrationSourceReport

    return {
      item: report.item,
      sources: Array.isArray(report.sources) ? report.sources : [],
      totals: report.totals ?? { registrations: 0, attendees: 0, attendance_rate: null },
      definitions: report.definitions ?? {},
    }
  } catch (error) {
    if (axios.isAxiosError(error) && (error.response?.status === 403 || error.response?.status === 401)) return null
    throw error
  }
}
