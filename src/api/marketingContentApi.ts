import axios from 'axios'
import apiClient from './axios'

/**
 * «الإعلام والتسويق» content flow (campaigns, pieces, platform versions, revisions, publications, platform owners).
 *
 * Every endpoint lives under `/marketing/content/...`. Answers are `{success, data, meta}`; refusals are
 * `{success: false, message (Arabic), code}` with the HTTP status (403 / 404 / 409 / 422). Every write except a comment
 * carries the `lock_version` the client last read; a mismatch answers 409 `STALE_WRITE`, which the UI turns into a
 * «refresh» path (see `ContentApiError.isStale`).
 *
 * The UI never decides who may do what: every action is shown / enabled from the `can` object the server sends with each
 * piece, version and revision, and every server refusal is shown with its own Arabic `message`.
 *
 * All calls are silent (no global toast): the screen shows the server's message next to what failed, or in its own toast.
 */

const silent = { skipErrorToast: true as const }
const BASE = '/marketing/content'

// ── vocabulary ────────────────────────────────────────────────────────────────

export const STAGES = ['idea', 'writing', 'design', 'review', 'approved', 'scheduled', 'published', 'cancelled'] as const
export type Stage = (typeof STAGES)[number]

/** The only stages a person can move a piece to; approved / scheduled / published follow from the versions. */
export const MANUAL_STAGES = ['idea', 'writing', 'design', 'review'] as const
export type ManualStage = (typeof MANUAL_STAGES)[number]

/** The seven steps of the stepper (cancelled is a state, not a step). */
export const FLOW_STAGES = ['idea', 'writing', 'design', 'review', 'approved', 'scheduled', 'published'] as const
export type FlowStage = (typeof FLOW_STAGES)[number]

export const PLATFORMS = ['instagram', 'facebook', 'linkedin', 'whatsapp', 'tiktok', 'telegram'] as const
export type Platform = (typeof PLATFORMS)[number]

export const PIECE_TYPES = ['post', 'story', 'reel', 'video', 'carousel', 'article', 'announcement', 'other'] as const
export type PieceType = (typeof PIECE_TYPES)[number]

export const VERSION_FORMATS = ['post', 'story', 'reel', 'video', 'carousel', 'article', 'message', 'other'] as const
export type VersionFormat = (typeof VERSION_FORMATS)[number]

export type VersionStatus = 'draft' | 'pending' | 'changes' | 'approved' | 'published'
export type RevisionStatus = 'draft' | 'pending' | 'changes' | 'approved' | 'discarded'
export type RevisionAction = 'submit' | 'approve' | 'request-changes' | 'discard'
export type PlatformRole = 'owner' | 'backup' | null

export const STAGE_LABELS: Record<Stage, string> = {
  idea: 'فكرة',
  writing: 'كتابة',
  design: 'تصميم',
  review: 'مراجعة',
  approved: 'معتمدة',
  scheduled: 'مجدولة',
  published: 'منشورة',
  cancelled: 'ملغاة',
}

export const PLATFORM_LABELS: Record<Platform, string> = {
  instagram: 'إنستغرام',
  facebook: 'فيسبوك',
  linkedin: 'لينكدإن',
  whatsapp: 'واتساب',
  tiktok: 'تيك توك',
  telegram: 'تيليجرام',
}

/** Short Latin marks for the platform badges (the full Arabic name is the badge's accessible name). */
export const PLATFORM_CODES: Record<Platform, string> = {
  instagram: 'IG',
  facebook: 'FB',
  linkedin: 'in',
  whatsapp: 'WA',
  tiktok: 'TT',
  telegram: 'TG',
}

export const PIECE_TYPE_LABELS: Record<PieceType, string> = {
  post: 'بوست',
  story: 'ستوري',
  reel: 'ريل',
  video: 'فيديو',
  carousel: 'كاروسيل',
  article: 'مقال',
  announcement: 'إعلان',
  other: 'أخرى',
}

export const FORMAT_LABELS: Record<VersionFormat, string> = {
  post: 'بوست',
  story: 'ستوري',
  reel: 'ريل',
  video: 'فيديو',
  carousel: 'كاروسيل',
  article: 'مقال',
  message: 'رسالة',
  other: 'أخرى',
}

export const VERSION_STATUS_LABELS: Record<VersionStatus, string> = {
  draft: 'مسودة',
  pending: 'بانتظار المراجعة',
  changes: 'مطلوب تعديل',
  approved: 'معتمدة',
  published: 'منشورة',
}

export const REVISION_STATUS_LABELS: Record<RevisionStatus, string> = {
  draft: 'مسودة',
  pending: 'بانتظار الاعتماد',
  changes: 'مطلوب تعديل',
  approved: 'معتمدة',
  discarded: 'مُهملة',
}

/** Hosts the server accepts for a post URL (the server is the authority; this is a hint while typing). */
export const POST_URL_HOSTS: Record<Platform, readonly string[]> = {
  instagram: ['instagram.com'],
  facebook: ['facebook.com', 'fb.com', 'fb.watch'],
  linkedin: ['linkedin.com', 'lnkd.in'],
  whatsapp: ['whatsapp.com', 'wa.me'],
  tiktok: ['tiktok.com'],
  telegram: ['t.me', 'telegram.me'],
}

// ── resources ─────────────────────────────────────────────────────────────────

export interface Person {
  id: number
  name: string
}

export interface Labelled {
  code: string
  label: string
}

export interface Member extends Person {
  is_manager: boolean
}

export interface ModuleCan {
  createCampaign: boolean
  createPiece: boolean
  assign: boolean
  review: boolean
  managePlatformOwners: boolean
  readOnly: boolean
}

export const NO_MODULE_CAN: ModuleCan = {
  createCampaign: false,
  createPiece: false,
  assign: false,
  review: false,
  managePlatformOwners: false,
  readOnly: true,
}

/** Per-platform flags are keyed by the version's platform. */
export type PlatformFlags = Partial<Record<Platform, boolean>>

export interface PieceCan {
  view: boolean
  editBase: boolean
  editDesignText: boolean
  editPlanning: boolean
  /** May switch «تحتاج تصميمًا» (separate from editPlanning: the server refuses it once design work exists). */
  changeRequiresDesign: boolean
  /** May add platforms to the piece. */
  addPlatforms: boolean
  editVersion: PlatformFlags
  toggleVersion: PlatformFlags
  submitVersion: PlatformFlags
  requestChanges: PlatformFlags
  schedule: PlatformFlags
  logPublish: PlatformFlags
  createRevision: PlatformFlags
  move: Partial<Record<ManualStage, boolean>>
  approve: boolean
  cancel: boolean
  assign: boolean
  comment: boolean
}

export interface RevisionCan {
  edit: boolean
  submit: boolean
  approve: boolean
  requestChanges: boolean
  discard: boolean
}

export interface Publication {
  id: number
  post_url: string | null
  published_at: string | null
  published_by: Person | null
  revision_id: number | null
  source: string
  migrated_without_link: boolean
  created_at: string | null
}

export interface Revision {
  id: number
  text: string
  status: RevisionStatus
  author: Person | null
  last_editor: Person | null
  submitted_by: Person | null
  reviewed_by: Person | null
  reviewed_at: string | null
  changes_note: string | null
  source: string
  lock_version: number
  created_at: string | null
  can: RevisionCan
}

export interface Version {
  id: number
  platform: Platform
  platform_label: string
  platform_role: PlatformRole
  is_active: boolean
  format: VersionFormat | null
  status: VersionStatus
  planned_publish_at: string | null
  approved_at: string | null
  approved_by: Person | null
  base_changed_since_approval: boolean
  platform_link_id: number | null
  lock_version: number
  open_revision_id: number | null
  /** Detail-only fields (empty defaults in the list shape). */
  text: string | null
  text_author: Person | null
  last_editor: Person | null
  submitted_by: Person | null
  changes_note: string | null
  publications: Publication[]
  revisions: Revision[]
}

export interface Progress {
  published: number
  active: number
  label: string
}

export interface PieceCampaignRef {
  id: number
  title: string
  linked_to_program: boolean
}

export interface Piece {
  id: number
  public_ref: string | null
  campaign: PieceCampaignRef | null
  type: PieceType | null
  title: string
  requires_design: boolean
  stage: Stage
  stage_label: string
  content_owner: Person | null
  designer: Person | null
  content_due_at: string | null
  design_due_at: string | null
  on_hold: boolean
  on_hold_reasons: Labelled[]
  late: boolean
  late_reasons: Labelled[]
  progress: Progress
  lock_version: number
  updated_at: string | null
  versions: Version[]
  can: PieceCan
  /** True when the detail shape was read (GET /pieces/{id} or the answer of a write). */
  detail: boolean
  audience: string | null
  message: string | null
  caption: string | null
  cta: string | null
  design_text: string | null
  base_changed_at: string | null
  cancelled_at: string | null
  cancel_reason: string | null
  cancelled_by: Person | null
  created_by: Person | null
  created_at: string | null
}

export interface CampaignItem {
  type: string
  id: number
  title: string | null
  kind: string | null
}

export interface Campaign {
  id: number
  title: string
  status: 'active' | 'archived'
  item: CampaignItem | null
  occurrence_id: number | null
  workshop_request_id: number | null
  external_code: string | null
  on_hold: boolean
  on_hold_reasons: Labelled[]
  pieces_count: number | null
  /** Summed over the campaign's non-cancelled pieces; null while the server does not send it. */
  progress: Progress | null
  created_by: Person | null
  created_at: string | null
}

export interface PageMeta {
  current_page: number
  last_page: number
  per_page: number
  total: number
}

export interface KeyLabel<K extends string = string> {
  key: K
  label: string
}

export interface PiecesPage {
  data: Piece[]
  meta: PageMeta & { can: ModuleCan; stages: KeyLabel[]; platforms: KeyLabel[] }
}

export interface CampaignsPage {
  data: Campaign[]
  meta: PageMeta & { can: ModuleCan }
}

export interface Comment {
  id: number
  body: string
  user: Person | null
  mine: boolean
  created_at: string | null
}

export interface ActivityEntry {
  id: number
  action: string
  user: Person | null
  details: Record<string, unknown>
  created_at: string | null
}

export interface PlatformOwnerRow {
  platform: Platform
  platform_label: string
  owner: Person | null
  backup: Person | null
  delegation_starts_at: string | null
  delegation_ends_at: string | null
  backup_active_now: boolean
  is_enabled: boolean
  configured: boolean
  updated_at: string | null
}

export interface ApproveReadySummary {
  approved_count: number
  remaining_count: number
  skipped_own_count: number
}

// ── normalizers ───────────────────────────────────────────────────────────────

type Raw = Record<string, unknown>

const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const obj = (v: unknown): Raw => (isObj(v) ? v : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : fallback)
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)
const int = (v: unknown, fallback = 0): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN

  return Number.isFinite(n) ? Math.trunc(n) : fallback
}
const intOrNull = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : null)
const bool = (v: unknown): boolean => v === true || v === 1 || v === '1' || v === 'true'

function oneOf<T extends string>(list: readonly T[], v: unknown): T | null {
  return typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null
}

export function normalizePerson(v: unknown): Person | null {
  if (!isObj(v)) return null
  const id = int(v.id, 0)

  return id > 0 ? { id, name: str(v.name) } : null
}

function normalizeLabelled(v: unknown): Labelled[] {
  return arr(v)
    .filter(isObj)
    .map((x) => ({ code: str(x.code), label: str(x.label, str(x.code)) }))
}

function flags(v: unknown): PlatformFlags {
  const out: PlatformFlags = {}
  for (const [k, val] of Object.entries(obj(v))) {
    const p = oneOf(PLATFORMS, k)
    if (p) out[p] = bool(val)
  }

  return out
}

export function normalizeModuleCan(v: unknown): ModuleCan {
  const r = obj(v)

  return {
    createCampaign: bool(r.createCampaign),
    createPiece: bool(r.createPiece),
    assign: bool(r.assign),
    review: bool(r.review),
    managePlatformOwners: bool(r.managePlatformOwners),
    readOnly: r.readOnly === undefined ? true : bool(r.readOnly),
  }
}

export function normalizePieceCan(v: unknown): PieceCan {
  const r = obj(v)
  const move: Partial<Record<ManualStage, boolean>> = {}
  for (const [k, val] of Object.entries(obj(r.move))) {
    const s = oneOf(MANUAL_STAGES, k)
    if (s) move[s] = bool(val)
  }

  return {
    view: bool(r.view),
    editBase: bool(r.editBase),
    editDesignText: bool(r.editDesignText),
    editPlanning: bool(r.editPlanning),
    changeRequiresDesign: bool(r.changeRequiresDesign),
    addPlatforms: bool(r.addPlatforms),
    editVersion: flags(r.editVersion),
    toggleVersion: flags(r.toggleVersion),
    submitVersion: flags(r.submitVersion),
    requestChanges: flags(r.requestChanges),
    schedule: flags(r.schedule),
    logPublish: flags(r.logPublish),
    createRevision: flags(r.createRevision),
    move,
    approve: bool(r.approve),
    cancel: bool(r.cancel),
    assign: bool(r.assign),
    comment: bool(r.comment),
  }
}

export function normalizeRevisionCan(v: unknown): RevisionCan {
  const r = obj(v)

  return { edit: bool(r.edit), submit: bool(r.submit), approve: bool(r.approve), requestChanges: bool(r.requestChanges), discard: bool(r.discard) }
}

export function normalizePublication(v: unknown): Publication {
  const r = obj(v)

  return {
    id: int(r.id),
    post_url: strOrNull(r.post_url),
    published_at: strOrNull(r.published_at),
    published_by: normalizePerson(r.published_by),
    revision_id: intOrNull(r.revision_id),
    source: str(r.source, 'manual'),
    migrated_without_link: bool(r.migrated_without_link),
    created_at: strOrNull(r.created_at),
  }
}

export function normalizeRevision(v: unknown): Revision {
  const r = obj(v)

  return {
    id: int(r.id),
    text: str(r.text),
    status: oneOf(['draft', 'pending', 'changes', 'approved', 'discarded'] as const, r.status) ?? 'draft',
    author: normalizePerson(r.author),
    last_editor: normalizePerson(r.last_editor),
    submitted_by: normalizePerson(r.submitted_by),
    reviewed_by: normalizePerson(r.reviewed_by),
    reviewed_at: strOrNull(r.reviewed_at),
    changes_note: strOrNull(r.changes_note),
    source: str(r.source, 'manual'),
    lock_version: int(r.lock_version),
    created_at: strOrNull(r.created_at),
    can: normalizeRevisionCan(r.can),
  }
}

/** null for a row whose platform is unknown to this client (it is dropped rather than shown wrongly). */
export function normalizeVersion(v: unknown): Version | null {
  const r = obj(v)
  const platform = oneOf(PLATFORMS, r.platform)
  if (!platform) return null

  return {
    id: int(r.id),
    platform,
    platform_label: str(r.platform_label, PLATFORM_LABELS[platform]),
    platform_role: oneOf(['owner', 'backup'] as const, r.platform_role),
    is_active: bool(r.is_active),
    format: oneOf(VERSION_FORMATS, r.format),
    status: oneOf(['draft', 'pending', 'changes', 'approved', 'published'] as const, r.status) ?? 'draft',
    planned_publish_at: strOrNull(r.planned_publish_at),
    approved_at: strOrNull(r.approved_at),
    approved_by: normalizePerson(r.approved_by),
    base_changed_since_approval: bool(r.base_changed_since_approval),
    platform_link_id: intOrNull(r.platform_link_id),
    lock_version: int(r.lock_version),
    open_revision_id: intOrNull(r.open_revision_id),
    text: typeof r.text === 'string' ? r.text : null,
    text_author: normalizePerson(r.text_author),
    last_editor: normalizePerson(r.last_editor),
    submitted_by: normalizePerson(r.submitted_by),
    changes_note: strOrNull(r.changes_note),
    publications: arr(r.publications).map(normalizePublication),
    revisions: arr(r.revisions).map(normalizeRevision),
  }
}

export function normalizeProgress(v: unknown, versions: Version[]): Progress {
  const r = obj(v)
  const active = versions.filter((x) => x.is_active)
  const published = int(r.published, active.filter((x) => x.status === 'published').length)
  const total = int(r.active, active.length)

  return { published, active: total, label: str(r.label, `منشور ${published} من ${total}`) }
}

export function normalizePiece(v: unknown): Piece {
  const r = obj(v)
  const stage = oneOf(STAGES, r.stage) ?? 'idea'
  const versions = arr(r.versions)
    .map(normalizeVersion)
    .filter((x): x is Version => x !== null)
  const campaign = isObj(r.campaign) && int(r.campaign.id) > 0
    ? { id: int(r.campaign.id), title: str(r.campaign.title), linked_to_program: bool(r.campaign.linked_to_program) }
    : null

  return {
    id: int(r.id),
    public_ref: strOrNull(r.public_ref),
    campaign,
    type: oneOf(PIECE_TYPES, r.type),
    title: str(r.title),
    requires_design: bool(r.requires_design),
    stage,
    stage_label: str(r.stage_label, STAGE_LABELS[stage]),
    content_owner: normalizePerson(r.content_owner),
    designer: normalizePerson(r.designer),
    content_due_at: strOrNull(r.content_due_at),
    design_due_at: strOrNull(r.design_due_at),
    on_hold: bool(r.on_hold),
    on_hold_reasons: normalizeLabelled(r.on_hold_reasons),
    late: bool(r.late),
    late_reasons: normalizeLabelled(r.late_reasons),
    progress: normalizeProgress(r.progress, versions),
    lock_version: int(r.lock_version),
    updated_at: strOrNull(r.updated_at),
    versions,
    can: normalizePieceCan(r.can),
    detail: 'audience' in r || 'design_text' in r || 'created_at' in r,
    audience: strOrNull(r.audience),
    message: strOrNull(r.message),
    caption: strOrNull(r.caption),
    cta: strOrNull(r.cta),
    design_text: strOrNull(r.design_text),
    base_changed_at: strOrNull(r.base_changed_at),
    cancelled_at: strOrNull(r.cancelled_at),
    cancel_reason: strOrNull(r.cancel_reason),
    cancelled_by: normalizePerson(r.cancelled_by),
    created_by: normalizePerson(r.created_by),
    created_at: strOrNull(r.created_at),
  }
}

export function normalizeCampaign(v: unknown): Campaign {
  const r = obj(v)
  const item = isObj(r.item) ? { type: str(r.item.type), id: int(r.item.id), title: strOrNull(r.item.title), kind: strOrNull(r.item.kind) } : null

  return {
    id: int(r.id),
    title: str(r.title),
    status: r.status === 'archived' ? 'archived' : 'active',
    item,
    occurrence_id: intOrNull(r.occurrence_id),
    workshop_request_id: intOrNull(r.workshop_request_id),
    external_code: strOrNull(r.external_code),
    on_hold: bool(r.on_hold),
    on_hold_reasons: normalizeLabelled(r.on_hold_reasons),
    pieces_count: intOrNull(r.pieces_count),
    progress: isObj(r.progress) ? normalizeProgress(r.progress, []) : null,
    created_by: normalizePerson(r.created_by),
    created_at: strOrNull(r.created_at),
  }
}

export function normalizePageMeta(v: unknown): PageMeta {
  const r = obj(v)

  return {
    current_page: Math.max(1, int(r.current_page, 1)),
    last_page: Math.max(1, int(r.last_page, 1)),
    per_page: int(r.per_page, 20),
    total: Math.max(0, int(r.total)),
  }
}

function keyLabels(v: unknown): KeyLabel[] {
  return arr(v)
    .filter(isObj)
    .map((x) => ({ key: str(x.key), label: str(x.label, str(x.key)) }))
    .filter((x) => x.key !== '')
}

export function normalizeComment(v: unknown): Comment {
  const r = obj(v)

  return { id: int(r.id), body: str(r.body), user: normalizePerson(r.user), mine: bool(r.mine), created_at: strOrNull(r.created_at) }
}

export function normalizeActivity(v: unknown): ActivityEntry {
  const r = obj(v)

  return { id: int(r.id), action: str(r.action), user: normalizePerson(r.user), details: obj(r.details), created_at: strOrNull(r.created_at) }
}

export function normalizePlatformOwner(v: unknown): PlatformOwnerRow | null {
  const r = obj(v)
  const platform = oneOf(PLATFORMS, r.platform)
  if (!platform) return null

  return {
    platform,
    platform_label: str(r.platform_label, PLATFORM_LABELS[platform]),
    owner: normalizePerson(r.owner),
    backup: normalizePerson(r.backup),
    delegation_starts_at: strOrNull(r.delegation_starts_at),
    delegation_ends_at: strOrNull(r.delegation_ends_at),
    backup_active_now: bool(r.backup_active_now),
    is_enabled: bool(r.is_enabled),
    configured: bool(r.configured),
    updated_at: strOrNull(r.updated_at),
  }
}

export function normalizeMember(v: unknown): Member | null {
  const p = normalizePerson(v)

  return p ? { ...p, is_manager: bool(obj(v).is_manager) } : null
}

function normalizeSummary(v: unknown): ApproveReadySummary {
  const r = obj(v)

  return { approved_count: int(r.approved_count), remaining_count: int(r.remaining_count), skipped_own_count: int(r.skipped_own_count) }
}

// ── errors ────────────────────────────────────────────────────────────────────

const STATUS_FALLBACK: Record<number, string> = {
  403: 'لا تملك صلاحية تنفيذ هذا الإجراء.',
  404: 'العنصر المطلوب غير موجود أو لا تملك صلاحية عرضه.',
  409: 'تغيّرت حالة العنصر؛ حدّث الصفحة ثم أعد المحاولة.',
  422: 'البيانات المرسلة غير صالحة.',
  429: 'طلبات كثيرة في وقت قصير؛ انتظر قليلًا ثم أعد المحاولة.',
}

const NETWORK_MESSAGE = 'تعذّر الاتصال بالخادم. تحقق من الاتصال وأعد المحاولة.'
const UNKNOWN_MESSAGE = 'تعذّر تنفيذ الطلب. أعد المحاولة.'

/** A refusal of the content flow: the server's code + Arabic message, and what the UI needs to recover. */
export class ContentApiError extends Error {
  readonly status: number | null
  readonly code: string
  readonly fieldErrors: Record<string, string>
  readonly currentLockVersion: number | null
  readonly allowedHosts: string[]

  constructor(init: { status: number | null; code: string; message: string; fieldErrors?: Record<string, string>; currentLockVersion?: number | null; allowedHosts?: string[] }) {
    super(init.message)
    this.name = 'ContentApiError'
    this.status = init.status
    this.code = init.code
    this.fieldErrors = init.fieldErrors ?? {}
    this.currentLockVersion = init.currentLockVersion ?? null
    this.allowedHosts = init.allowedHosts ?? []
  }

  /** Someone else changed the record first: the UI offers «تحديث» and re-reads it. */
  get isStale(): boolean {
    return this.code === 'STALE_WRITE'
  }
}

/** Any thrown value → ContentApiError (the server's Arabic message wins; a status fallback otherwise). */
export function toContentError(error: unknown): ContentApiError {
  if (error instanceof ContentApiError) return error
  if (!axios.isAxiosError(error)) {
    return new ContentApiError({ status: null, code: 'UNKNOWN', message: UNKNOWN_MESSAGE })
  }
  const status = error.response?.status ?? null
  if (status === null) return new ContentApiError({ status: null, code: 'NETWORK', message: NETWORK_MESSAGE })

  const data = obj(error.response?.data)
  const fieldErrors: Record<string, string> = {}
  for (const [k, val] of Object.entries(obj(data.errors))) {
    const first = Array.isArray(val) ? val[0] : val
    if (typeof first === 'string' && first) fieldErrors[k] = first
  }
  const serverMessage = typeof data.message === 'string' && data.message.trim() ? data.message.trim() : null
  const firstField = Object.values(fieldErrors)[0]
  const message =
    status === 422 && data.code === 'VALIDATION_FAILED' && firstField ? firstField : (serverMessage ?? STATUS_FALLBACK[status] ?? UNKNOWN_MESSAGE)

  return new ContentApiError({
    status,
    code: typeof data.code === 'string' && data.code ? data.code : `HTTP_${status}`,
    message,
    fieldErrors,
    currentLockVersion: intOrNull(data.current_lock_version),
    allowedHosts: arr(data.allowed_hosts).filter((h): h is string => typeof h === 'string'),
  })
}

async function call<T>(run: () => Promise<{ data: unknown }>, read: (body: Raw) => T): Promise<T> {
  try {
    const res = await run()

    return read(obj(res.data))
  } catch (e) {
    throw toContentError(e)
  }
}

const readPiece = (body: Raw): Piece => normalizePiece(body.data)

// ── reads ─────────────────────────────────────────────────────────────────────

export interface PieceFilters {
  campaign?: number | null
  stage?: Stage | null
  platform?: Platform | null
  owner?: number | null
  on_hold?: boolean | null
  late?: boolean | null
  include_cancelled?: boolean
  /** ISO instants with offset: pieces having an active version planned in [from, to). */
  planned_from?: string | null
  planned_to?: string | null
  page?: number
  per_page?: number
}

/** The query string the server understands; empty values are left out. */
export function pieceQuery(f: PieceFilters): Record<string, string | number> {
  const q: Record<string, string | number> = {}
  if (f.campaign) q.campaign = f.campaign
  if (f.stage) q.stage = f.stage
  if (f.platform) q.platform = f.platform
  if (f.owner) q.owner = f.owner
  if (typeof f.on_hold === 'boolean') q.on_hold = f.on_hold ? 1 : 0
  if (typeof f.late === 'boolean') q.late = f.late ? 1 : 0
  if (f.include_cancelled) q.include_cancelled = 1
  if (f.planned_from) q.planned_from = f.planned_from
  if (f.planned_to) q.planned_to = f.planned_to
  if (f.page && f.page > 1) q.page = f.page
  if (f.per_page) q.per_page = f.per_page

  return q
}

export function fetchPieces(filters: PieceFilters, signal?: AbortSignal): Promise<PiecesPage> {
  return call(
    () => apiClient.get(`${BASE}/pieces`, { params: pieceQuery(filters), signal, ...silent }),
    (body) => {
      const meta = obj(body.meta)

      return {
        data: arr(body.data).map(normalizePiece),
        meta: { ...normalizePageMeta(meta), can: normalizeModuleCan(meta.can), stages: keyLabels(meta.stages), platforms: keyLabels(meta.platforms) },
      }
    },
  )
}

export function fetchPiece(id: number, signal?: AbortSignal): Promise<Piece> {
  return call(() => apiClient.get(`${BASE}/pieces/${id}`, { signal, ...silent }), readPiece)
}

export function fetchCampaigns(params: { search?: string; status?: 'active' | 'archived'; page?: number; per_page?: number } = {}, signal?: AbortSignal): Promise<CampaignsPage> {
  const q: Record<string, string | number> = {}
  if (params.search?.trim()) q.search = params.search.trim()
  if (params.status) q.status = params.status
  if (params.page && params.page > 1) q.page = params.page
  if (params.per_page) q.per_page = params.per_page

  return call(
    () => apiClient.get(`${BASE}/campaigns`, { params: q, signal, ...silent }),
    (body) => {
      const meta = obj(body.meta)

      return { data: arr(body.data).map(normalizeCampaign), meta: { ...normalizePageMeta(meta), can: normalizeModuleCan(meta.can) } }
    },
  )
}

/** Comments, NEWEST first: page 1 is the latest ones, later pages go back in time (the screen shows them oldest → newest). */
export function fetchComments(pieceId: number, page = 1, signal?: AbortSignal): Promise<{ data: Comment[]; meta: PageMeta & { can_comment: boolean } }> {
  return call(
    () => apiClient.get(`${BASE}/pieces/${pieceId}/comments`, { params: { order: 'desc', ...(page > 1 ? { page } : {}) }, signal, ...silent }),
    (body) => ({ data: arr(body.data).map(normalizeComment), meta: { ...normalizePageMeta(body.meta), can_comment: bool(obj(body.meta).can_comment) } }),
  )
}

export function fetchActivity(pieceId: number, page = 1, signal?: AbortSignal): Promise<{ data: ActivityEntry[]; meta: PageMeta }> {
  return call(
    () => apiClient.get(`${BASE}/pieces/${pieceId}/activity`, { params: page > 1 ? { page } : {}, signal, ...silent }),
    (body) => ({ data: arr(body.data).map(normalizeActivity), meta: normalizePageMeta(body.meta) }),
  )
}

export function fetchPlatformOwners(signal?: AbortSignal): Promise<{ data: PlatformOwnerRow[]; canManage: boolean }> {
  return call(
    () => apiClient.get(`${BASE}/platform-owners`, { signal, ...silent }),
    (body) => ({
      data: arr(body.data).map(normalizePlatformOwner).filter((x): x is PlatformOwnerRow => x !== null),
      canManage: bool(obj(body.meta).can_manage),
    }),
  )
}

/** Active members of the marketing department (the pickers for owners, designers and platform owners). */
export function fetchMembers(search?: string, signal?: AbortSignal): Promise<Member[]> {
  return call(
    () => apiClient.get(`${BASE}/members`, { params: search?.trim() ? { search: search.trim() } : {}, signal, ...silent }),
    (body) => arr(body.data).map(normalizeMember).filter((x): x is Member => x !== null),
  )
}

// ── writes ────────────────────────────────────────────────────────────────────

export interface NewCampaignInput {
  title: string
}

export function createCampaign(input: NewCampaignInput): Promise<Campaign> {
  return call(() => apiClient.post(`${BASE}/campaigns`, input, silent), (body) => normalizeCampaign(body.data))
}

export interface NewPieceInput {
  campaign_id: number
  title: string
  type?: PieceType | null
  requires_design?: boolean
  platforms?: Platform[]
}

export function createPiece(input: NewPieceInput): Promise<Piece> {
  return call(() => apiClient.post(`${BASE}/pieces`, input, silent), readPiece)
}

export interface PiecePatch {
  title?: string
  audience?: string | null
  message?: string | null
  caption?: string | null
  cta?: string | null
  design_text?: string | null
  type?: PieceType
  requires_design?: boolean
  content_due_at?: string | null
  design_due_at?: string | null
  platforms?: Platform[]
}

export function updatePiece(id: number, patch: PiecePatch, lockVersion: number): Promise<Piece> {
  return call(() => apiClient.patch(`${BASE}/pieces/${id}`, { ...patch, lock_version: lockVersion }, silent), readPiece)
}

export function transitionPiece(id: number, to: ManualStage, lockVersion: number): Promise<Piece> {
  return call(() => apiClient.post(`${BASE}/pieces/${id}/transition`, { to, lock_version: lockVersion }, silent), readPiece)
}

export function cancelPiece(id: number, reason: string, lockVersion: number): Promise<Piece> {
  return call(() => apiClient.post(`${BASE}/pieces/${id}/cancel`, { reason, lock_version: lockVersion }, silent), readPiece)
}

export function assignPiece(id: number, people: { content_owner_id?: number | null; designer_id?: number | null }, lockVersion: number): Promise<Piece> {
  return call(() => apiClient.patch(`${BASE}/pieces/${id}/assignees`, { ...people, lock_version: lockVersion }, silent), readPiece)
}

export function approveReady(id: number, lockVersion: number): Promise<{ piece: Piece; summary: ApproveReadySummary }> {
  return call(
    () => apiClient.post(`${BASE}/pieces/${id}/approve-ready`, { lock_version: lockVersion }, silent),
    (body) => ({ piece: normalizePiece(body.data), summary: normalizeSummary(body.meta) }),
  )
}

export function addComment(pieceId: number, text: string): Promise<Comment> {
  return call(() => apiClient.post(`${BASE}/pieces/${pieceId}/comments`, { body: text }, silent), (body) => normalizeComment(body.data))
}

export interface VersionPatch {
  text?: string | null
  format?: VersionFormat | null
  is_active?: boolean
  /** Save and send for review in one write. */
  submit?: boolean
}

export function updateVersion(versionId: number, patch: VersionPatch, lockVersion: number): Promise<Piece> {
  return call(() => apiClient.patch(`${BASE}/versions/${versionId}`, { ...patch, lock_version: lockVersion }, silent), readPiece)
}

export function submitVersion(versionId: number, lockVersion: number): Promise<Piece> {
  return call(() => apiClient.post(`${BASE}/versions/${versionId}/submit`, { lock_version: lockVersion }, silent), readPiece)
}

/** `plannedPublishAt` is an ISO instant in UTC (see toUtcIso). */
export function scheduleVersion(versionId: number, plannedPublishAt: string, lockVersion: number): Promise<Piece> {
  return call(
    () => apiClient.post(`${BASE}/versions/${versionId}/schedule`, { planned_publish_at: plannedPublishAt, lock_version: lockVersion }, silent),
    readPiece,
  )
}

export interface PublicationInput {
  post_url: string
  /** ISO instant in UTC. */
  published_at: string
  revision_id?: number | null
}

export function logPublication(versionId: number, input: PublicationInput, lockVersion: number): Promise<Piece> {
  return call(() => apiClient.post(`${BASE}/versions/${versionId}/publications`, { ...input, lock_version: lockVersion }, silent), readPiece)
}

export function requestVersionChanges(versionId: number, note: string, lockVersion: number): Promise<Piece> {
  return call(() => apiClient.post(`${BASE}/versions/${versionId}/request-changes`, { note, lock_version: lockVersion }, silent), readPiece)
}

/** A revision of a PUBLISHED version; `lockVersion` is the version's. */
export function createRevision(versionId: number, text: string, submit: boolean, lockVersion: number): Promise<Piece> {
  return call(() => apiClient.post(`${BASE}/versions/${versionId}/revisions`, { text, submit, lock_version: lockVersion }, silent), readPiece)
}

export function updateRevision(revisionId: number, text: string, submit: boolean, lockVersion: number): Promise<Piece> {
  return call(() => apiClient.patch(`${BASE}/revisions/${revisionId}`, { text, submit, lock_version: lockVersion }, silent), readPiece)
}

export function revisionAction(revisionId: number, action: RevisionAction, lockVersion: number, note?: string): Promise<Piece> {
  const payload: Record<string, unknown> = { lock_version: lockVersion }
  if (note !== undefined && note !== '') payload.note = note

  return call(() => apiClient.post(`${BASE}/revisions/${revisionId}/${action}`, payload, silent), readPiece)
}

export interface PlatformOwnerInput {
  owner_id: number | null
  backup_id: number | null
  delegation_starts_at: string | null
  delegation_ends_at: string | null
  is_enabled: boolean
}

export function updatePlatformOwner(platform: Platform, input: PlatformOwnerInput): Promise<{ data: PlatformOwnerRow[]; canManage: boolean }> {
  return call(
    () => apiClient.put(`${BASE}/platform-owners/${platform}`, input, silent),
    (body) => ({
      data: arr(body.data).map(normalizePlatformOwner).filter((x): x is PlatformOwnerRow => x !== null),
      canManage: bool(obj(body.meta).can_manage),
    }),
  )
}

// ── pure helpers shared by the screens ────────────────────────────────────────

/** The one legal forward manual target from the piece's stage, or null (approved onward follows the versions). */
export function nextManualStage(piece: Pick<Piece, 'stage' | 'requires_design'>): ManualStage | null {
  switch (piece.stage) {
    case 'idea':
      return 'writing'
    case 'writing':
      return piece.requires_design ? 'design' : 'review'
    case 'design':
      return 'review'
    default:
      return null
  }
}

const ORDER: Record<FlowStage, number> = { idea: 0, writing: 1, design: 2, review: 3, approved: 4, scheduled: 5, published: 6 }

/** Earlier manual stages the server lets this viewer move the piece back to (from `can.move`). */
export function backTargets(piece: Pick<Piece, 'stage' | 'can'>): ManualStage[] {
  if (piece.stage === 'cancelled') return []
  const current = ORDER[piece.stage]

  return MANUAL_STAGES.filter((s) => ORDER[s] < current && piece.can.move[s] === true)
}

/** The stages this viewer may drop the piece on (manual stages the server allows, never the current one). */
export function droppableStages(piece: Pick<Piece, 'stage' | 'can'>): ManualStage[] {
  return MANUAL_STAGES.filter((s) => s !== piece.stage && piece.can.move[s] === true)
}

/** The steps a piece walks; a text-only piece skips «تصميم». */
export function flowFor(piece: Pick<Piece, 'requires_design'>): FlowStage[] {
  return FLOW_STAGES.filter((s) => s !== 'design' || piece.requires_design)
}

/** Client-side hint only (the server decides): does the URL look like a post of this platform? */
export function postUrlHint(url: string, platform: Platform): 'empty' | 'not_https' | 'invalid' | 'wrong_platform' | 'ok' {
  const raw = url.trim()
  if (raw === '') return 'empty'
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    return /^https:\/\//i.test(raw) ? 'invalid' : 'not_https'
  }
  if (parsed.protocol !== 'https:') return 'not_https'
  if (parsed.username || parsed.password || !parsed.hostname) return 'invalid'
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '')

  return POST_URL_HOSTS[platform].some((h) => host === h || host.endsWith(`.${h}`)) ? 'ok' : 'wrong_platform'
}

/** A local `YYYY-MM-DDTHH:mm` (the viewer's zone) → ISO UTC (`…Z`), or null when it is not a real date-time. */
export function localInputToUtcIso(local: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local.trim())
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), 0, 0)
  if (Number.isNaN(d.getTime()) || d.getMonth() !== Number(m[2]) - 1) return null

  return d.toISOString()
}

/** An ISO instant → the viewer's local `YYYY-MM-DDTHH:mm` (to seed a picker), or ''. */
export function utcIsoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const p = (n: number) => String(n).padStart(2, '0')

  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

/** «الآن» as the server expects it: the current instant, ISO UTC. */
export function nowUtcIso(now: () => Date = () => new Date()): string {
  return now().toISOString()
}
