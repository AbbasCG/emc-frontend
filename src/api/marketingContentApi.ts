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
  /** May upload an Excel plan (preview → confirm). */
  import: boolean
  /** May download the plan as Excel. */
  export: boolean
  /** May set a new piece's slot, proposed publish time and starting stage (marketing manager). */
  planPieces: boolean
  /** The text assistant is on for this viewer (switch on and manager / active member). */
  assist: boolean
  /** May open «نظرة عامة». */
  overview: boolean
  /** Sees the team blocks of «نظرة عامة» (unassigned, workload): the marketing manager or an assign holder. */
  overviewTeam: boolean
  /** May create a program's platform link (the materials «روابط المنصات» rule). */
  manageLinks: boolean
  /** May activate / deactivate a platform link: the marketing manager only. */
  activateLinks: boolean
  /** May open «نتائج الحملة» (every module viewer). */
  viewResults: boolean
  /** May open «نتائج الحملات» (period results of every campaign): the manager, assign holders and support viewers. */
  resultsPage: boolean
  readOnly: boolean
}

export const NO_MODULE_CAN: ModuleCan = {
  createCampaign: false,
  createPiece: false,
  assign: false,
  review: false,
  managePlatformOwners: false,
  import: false,
  export: false,
  planPieces: false,
  assist: false,
  overview: false,
  overviewTeam: false,
  manageLinks: false,
  activateLinks: false,
  viewResults: false,
  resultsPage: false,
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
  /** The text assistant: «تحسين النص» on the base fields / the design text, «تكييف النص للمنصة» per version (switch on + edit rights). */
  assist: AssistCan
}

export interface AssistCan {
  base: boolean
  designText: boolean
  versions: PlatformFlags
  /**
   * May a suggestion be SAVED there (contract batch 1 §2, `can.assist.apply`): drafts only. `null` = the server did not say (an
   * older answer); the card then applies the same rule from the stage / status it already knows.
   */
  apply: AssistApplyFlags
}

/** Where an AI-assisted save lands: a base field, a version draft, the open revision of a published text, or a new revision. */
export type AssistApplyPath = 'piece' | 'version' | 'revision_edit' | 'revision_new'
export const ASSIST_APPLY_PATHS: readonly AssistApplyPath[] = ['piece', 'version', 'revision_edit', 'revision_new']

/** One apply decision: allowed or not, the server's Arabic reason when not, and the path a save takes. */
export interface AssistApply {
  allowed: boolean
  code: string | null
  reason: string | null
  path: AssistApplyPath | null
}

export interface AssistApplyFlags {
  /** Base fields and the title. */
  base: AssistApply | null
  designText: AssistApply | null
  versions: Partial<Record<Platform, AssistApply>>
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
  /** The ACTIVE platform link of (campaign program, this platform), read live; null when there is none. */
  platform_link_id: number | null
  /**
   * The link to publish with this version (contract §5): that platform's `?via=` link (`kind: platform`), else the plain public page
   * (`kind: public`); null when there is no public page or no program.
   */
  link: VersionLink | null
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

export interface VersionLink {
  url: string
  kind: 'platform' | 'public'
  code: string | null
}

export function normalizeVersionLink(v: unknown): VersionLink | null {
  const r = obj(v)
  const url = strOrNull(r.url)
  const kind = oneOf(['platform', 'public'] as const, r.kind)
  if (!url || !kind || !/^https?:\/\//i.test(url)) return null

  return { url, kind, code: kind === 'platform' ? strOrNull(r.code) : null }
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
  /** «إضافة محتوى» / workshop plan: the slot and the publish time proposed at creation. */
  slot: PlanSlot | null
  proposed_publish_at: string | null
  /** Notes kept from the Excel import (detail only), one entry per labelled note; formats flattened into one entry. */
  import_notes: ImportNote[]
}

export interface ImportNote {
  key: string
  label: string
  value: string
}

/** Labels of the notes an import keeps on a piece (the server's PlanRows::NOTE_LABELS, without the «(ملاحظة)» suffix). */
export const IMPORT_NOTE_LABELS: Record<string, string> = {
  session: 'الجلسة',
  content_owner: 'مسؤول المحتوى',
  designer: 'مسؤول التصميم',
  draft_status: 'حالة المسودة',
  source: 'المصدر/ملاحظات التحقق',
  formats: 'المقاسات المقترحة',
}

const noteText = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')

/**
 * `import_notes` is an object ({session, content_owner, designer, draft_status, source, formats: {platform: hint}}); an older
 * list of strings is still read. Empty entries are dropped; `formats` becomes one «المقاسات المقترحة» line.
 */
export function normalizeImportNotes(v: unknown): ImportNote[] {
  if (Array.isArray(v)) return v.map(noteText).filter((t) => t !== '').map((value, i) => ({ key: `note-${i}`, label: '', value }))
  if (!isObj(v)) return []
  const out: ImportNote[] = []
  for (const [key, raw] of Object.entries(v)) {
    let value = noteText(raw)
    if (key === 'formats' && (isObj(raw) || Array.isArray(raw))) {
      value = Object.entries(raw)
        .map(([k, hint]) => {
          const text = noteText(hint)
          const platform = oneOf(PLATFORMS, k)
          if (!text) return ''

          return platform ? `${PLATFORM_LABELS[platform]}: ${text}` : text
        })
        .filter((t) => t !== '')
        .join('، ')
    }
    if (value !== '') out.push({ key, label: IMPORT_NOTE_LABELS[key] ?? key, value })
  }

  return out
}

export interface CampaignItem {
  type: string
  id: number
  title: string | null
  kind: string | null
}

/** Where a program content field was read from: the program record first, else the linked (not rejected) workshop request. */
export type ProgramContentSource = 'program' | 'workshop_request'
export type ProgramContentKey = 'description' | 'axes' | 'audience'

export interface ProgramContentField<T> {
  value: T
  /** null when neither record has the field. */
  source: ProgramContentSource | null
}

/** The program's description, axes and audience, each with its source; `missing` names the fields neither record has. */
export interface ProgramContent {
  description: ProgramContentField<string | null>
  axes: ProgramContentField<string[]>
  audience: ProgramContentField<string | null>
  missing: ProgramContentKey[]
}

/** The EMC program a campaign is tied to, read-only (dates, price and link always come from the program record). */
export interface ProgramBlock {
  title: string
  /** ISO instant (UTC); null while the program has no start time. */
  starts_at: string | null
  /** YYYY-MM-DD, set even when the time is not (campaign detail only). */
  start_date: string | null
  /** The start is confirmed in the program record (the workshop plan needs it). */
  start_confirmed: boolean
  duration_minutes: number | null
  is_free: boolean
  price: string | null
  currency: string | null
  trainer: string | null
  link_available: boolean
  /** null from a server that does not send it yet (the card and the plan dialog then show nothing for it). */
  content: ProgramContent | null
}

export interface CampaignCan {
  createPieces: boolean
  workshopPlan: boolean
  /** May open «نتائج الحملة» (the viewer sees the campaign; a campaign without a program answers `available: false`). */
  viewResults?: boolean
  /** Links of the campaign's program: create (`manageLinks`) and activate / deactivate (`activateLinks`, marketing manager only). */
  manageLinks?: boolean
  activateLinks?: boolean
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
  /** Read-only program block (detail read, and list rows when the server sends it). */
  program: ProgramBlock | null
  can: CampaignCan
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
  /** The person is still set but the appointment no longer holds (the membership changed after it). An older server: false. */
  owner_lapsed: boolean
  backup_lapsed: boolean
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
    import: bool(r.import),
    export: bool(r.export),
    // Until the server sends `planPieces`, the manager-only `import` flag stands for it (both are «مدير الإعلام والتسويق»).
    planPieces: r.planPieces === undefined ? bool(r.import) : bool(r.planPieces),
    assist: bool(r.assist),
    overview: bool(r.overview),
    overviewTeam: bool(r.overviewTeam),
    manageLinks: bool(r.manageLinks),
    activateLinks: bool(r.activateLinks),
    viewResults: bool(r.viewResults),
    resultsPage: bool(r.resultsPage),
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
    assist: normalizeAssistCan(r.assist),
  }
}

/** `{ base, design_text, versions }`; a bare boolean (older answer) counts for every place, a missing value for none. */
export function normalizeAssistCan(v: unknown): AssistCan {
  if (!isObj(v)) {
    const all = bool(v)

    return { base: all, designText: all, versions: all ? Object.fromEntries(PLATFORMS.map((p) => [p, true])) : {}, apply: normalizeAssistApplyFlags(undefined) }
  }

  return { base: bool(v.base), designText: bool(v.design_text ?? v.designText), versions: flags(v.versions), apply: normalizeAssistApplyFlags(v.apply) }
}

/** `{allowed, code?, reason, path?}`; anything else (missing, a bare value) = not said (null). */
export function normalizeAssistApply(v: unknown): AssistApply | null {
  if (!isObj(v) || !('allowed' in v)) return null
  const allowed = bool(v.allowed)

  return {
    allowed,
    code: strOrNull(v.code) ?? (allowed ? null : 'ASSIST_APPLY_NOT_DRAFT'),
    reason: allowed ? null : strOrNull(v.reason),
    path: oneOf(ASSIST_APPLY_PATHS, v.path),
  }
}

export function normalizeAssistApplyFlags(v: unknown): AssistApplyFlags {
  const r = obj(v)
  const versions: Partial<Record<Platform, AssistApply>> = {}
  for (const [k, val] of Object.entries(obj(r.versions))) {
    const p = oneOf(PLATFORMS, k)
    const a = normalizeAssistApply(val)
    if (p && a) versions[p] = a
  }

  return { base: normalizeAssistApply(r.base), designText: normalizeAssistApply(r.design_text ?? r.designText), versions }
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
    link: normalizeVersionLink(r.link),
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
    slot: oneOf(PLAN_SLOTS, r.slot),
    proposed_publish_at: strOrNull(r.proposed_publish_at),
    import_notes: normalizeImportNotes(r.import_notes),
  }
}

export function normalizeProgram(v: unknown): ProgramBlock | null {
  if (!isObj(v)) return null
  const minutes = intOrNull(v.duration_minutes)

  return {
    title: str(v.title),
    starts_at: strOrNull(v.starts_at),
    start_date: strOrNull(v.start_date),
    start_confirmed: bool(v.start_confirmed),
    duration_minutes: minutes !== null && minutes > 0 ? minutes : null,
    is_free: bool(v.is_free),
    price: strOrNull(v.price),
    currency: strOrNull(v.currency),
    trainer: strOrNull(v.trainer),
    link_available: bool(v.link_available),
    content: normalizeProgramContent(v.content),
  }
}

const CONTENT_KEYS: readonly ProgramContentKey[] = ['description', 'axes', 'audience']

function contentSource(v: unknown): ProgramContentSource | null {
  return v === 'program' || v === 'workshop_request' ? v : null
}

function normalizeProgramContent(v: unknown): ProgramContent | null {
  if (!isObj(v)) return null
  const field = (k: ProgramContentKey) => (isObj(v[k]) ? v[k] : {})
  const text = (k: 'description' | 'audience'): ProgramContentField<string | null> => {
    const f = field(k)
    const value = typeof f.value === 'string' && f.value.trim() !== '' ? f.value.trim() : null

    return { value, source: value === null ? null : contentSource(f.source) }
  }
  const rawAxes = field('axes').value
  const axes = Array.isArray(rawAxes) ? rawAxes.filter((a): a is string => typeof a === 'string' && a.trim() !== '').map((a) => a.trim()) : []
  const listed = Array.isArray(v.missing) ? v.missing.filter((k): k is ProgramContentKey => (CONTENT_KEYS as readonly unknown[]).includes(k)) : []
  const description = text('description')
  const audience = text('audience')
  // A field the server lists as missing, or that arrived empty, is missing.
  const missing = CONTENT_KEYS.filter(
    (k) => listed.includes(k) || (k === 'axes' ? axes.length === 0 : (k === 'description' ? description : audience).value === null),
  )

  return { description, axes: { value: axes, source: axes.length ? contentSource(field('axes').source) : null }, audience, missing }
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
    program: normalizeProgram(r.program),
    can: {
      createPieces: bool(obj(r.can).createPieces),
      workshopPlan: bool(obj(r.can).workshopPlan),
      viewResults: bool(obj(r.can).viewResults),
      manageLinks: bool(obj(r.can).manageLinks),
      activateLinks: bool(obj(r.can).activateLinks),
    },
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
    owner_lapsed: bool(r.owner_lapsed),
    backup_lapsed: bool(r.backup_lapsed),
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
  410: 'انتهت صلاحية هذه المعاينة؛ ارفع الملف مرة أخرى.',
  422: 'البيانات المرسلة غير صالحة.',
  429: 'طلبات كثيرة في وقت قصير؛ انتظر قليلًا ثم أعد المحاولة.',
}

/** Arabic wording per server code, used only when the server sent no message of its own. */
const CODE_FALLBACK: Record<string, string> = {
  IMPORT_FORMULAS: 'الملف يحتوي صيغًا؛ احفظ القيم فقط ثم أعد الرفع.',
  IMPORT_HEADERS_MISSING: 'أعمدة خطة المحتوى المطلوبة غير موجودة في الملف.',
  IMPORT_TOO_MANY_ROWS: 'عدد الصفوف أكبر من المسموح في ملف واحد.',
  IMPORT_EMPTY: 'الملف لا يحتوي صفوفًا.',
  IMPORT_UNREADABLE: 'تعذّرت قراءة الملف؛ تأكد أنه ملف Excel سليم.',
  IMPORT_CELL_TOO_LONG: 'في الملف خلية أطول من المسموح.',
  IMPORT_PREVIEW_TOO_LARGE: 'المعاينة أكبر من المسموح؛ قسّم الملف إلى أجزاء.',
  IMPORT_DISCARDED: 'أُلغيت هذه المعاينة؛ ارفع الملف مرة أخرى.',
  IMPORT_EXPIRED: 'انتهت صلاحية هذه المعاينة؛ ارفع الملف مرة أخرى.',
  PLANNING_FIELDS_FORBIDDEN: 'تحديد موعد النشر والمرحلة لمدير الإعلام والتسويق.',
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
  /** Cells the server pointed at (IMPORT_FORMULAS / IMPORT_CELL_TOO_LONG), e.g. «C7». */
  readonly cells: string[]

  constructor(init: {
    status: number | null
    code: string
    message: string
    fieldErrors?: Record<string, string>
    currentLockVersion?: number | null
    allowedHosts?: string[]
    cells?: string[]
  }) {
    super(init.message)
    this.name = 'ContentApiError'
    this.status = init.status
    this.code = init.code
    this.fieldErrors = init.fieldErrors ?? {}
    this.currentLockVersion = init.currentLockVersion ?? null
    this.allowedHosts = init.allowedHosts ?? []
    this.cells = init.cells ?? []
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
    status === 422 && data.code === 'VALIDATION_FAILED' && firstField ?
      firstField
    // The throttle answers with the platform's generic English body (no `code`): the module's own Arabic sentence instead.
    : status === 429 && typeof data.code !== 'string' ? STATUS_FALLBACK[429]
    : (serverMessage ?? (typeof data.code === 'string' ? CODE_FALLBACK[data.code] : undefined) ?? STATUS_FALLBACK[status] ?? UNKNOWN_MESSAGE)

  return new ContentApiError({
    status,
    code: typeof data.code === 'string' && data.code ? data.code : `HTTP_${status}`,
    message,
    fieldErrors,
    currentLockVersion: intOrNull(data.current_lock_version),
    allowedHosts: arr(data.allowed_hosts).filter((h): h is string => typeof h === 'string'),
    cells: arr(data.cells).filter((c): c is string => typeof c === 'string' && c !== ''),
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
  /** Overview indicators («نظرة عامة»): each indicator's `filter` opens exactly the pieces it counted. */
  /** `all` → 1; `mine` → only what the viewer may review. */
  reviewer_queue?: 'all' | 'mine' | null
  overdue?: boolean | null
  unassigned?: UnassignedFilter | null
  assignee_id?: number | null
  /** One late reason (the overview's per-reason counts and attention kinds). */
  late_reason?: LateReason | null
  piece_ids?: number[]
  page?: number
  per_page?: number
}

export const UNASSIGNED_FILTERS = ['content_owner', 'designer', 'platform_owner', 'any'] as const

/** `late_reason` of GET /pieces: exactly the overview's `indicators.overdue.by_reason.*`. */
export const LATE_REASONS = ['content_due', 'design_due', 'publish_due', 'proposed_due'] as const
export type LateReason = (typeof LATE_REASONS)[number]
export type UnassignedFilter = (typeof UNASSIGNED_FILTERS)[number]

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
  if (f.reviewer_queue) q.reviewer_queue = f.reviewer_queue === 'mine' ? 'mine' : 1
  if (typeof f.overdue === 'boolean') q.overdue = f.overdue ? 1 : 0
  if (f.unassigned) q.unassigned = f.unassigned
  if (f.assignee_id) q.assignee_id = f.assignee_id
  if (f.late_reason) q.late_reason = f.late_reason
  if (f.piece_ids && f.piece_ids.length > 0) q.piece_ids = f.piece_ids.slice(0, 200).join(',')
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

/** One campaign with its program block and `can` (GET /campaigns/{id}; the pieces it also sends are not used here). */
export function fetchCampaign(id: number, signal?: AbortSignal): Promise<{ campaign: Campaign; can: ModuleCan }> {
  return call(
    () => apiClient.get(`${BASE}/campaigns/${id}`, { signal, ...silent }),
    (body) => ({ campaign: normalizeCampaign(body.data), can: normalizeModuleCan(obj(body.meta).can) }),
  )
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
  /** «إضافة محتوى»: which piece of the workshop sequence this is. */
  slot?: PlanSlot
  /** ISO instant (UTC), applied to every platform version created. */
  planned_publish_at?: string | null
  /** The stage the card starts in (فكرة by default). */
  stage?: 'idea' | 'writing'
  audience?: string | null
  message?: string | null
  caption?: string | null
  cta?: string | null
  design_text?: string | null
  content_due_at?: string | null
  design_due_at?: string | null
  content_owner_id?: number | null
  designer_id?: number | null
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
  /** The text came from the assistant («استخدام الاقتراح»); logged in the activity. */
  ai_assisted?: boolean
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
  /** The text came from the assistant («استخدام الاقتراح»); logged in the activity. */
  ai_assisted?: boolean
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
/** `aiAssisted`: the text came from the assistant («استخدام الاقتراح»); sent only then. */
export function createRevision(versionId: number, text: string, submit: boolean, lockVersion: number, aiAssisted = false): Promise<Piece> {
  return call(() => apiClient.post(`${BASE}/versions/${versionId}/revisions`, { text, submit, lock_version: lockVersion, ...(aiAssisted ? { ai_assisted: true } : {}) }, silent), readPiece)
}

export function updateRevision(revisionId: number, text: string, submit: boolean, lockVersion: number, aiAssisted = false): Promise<Piece> {
  return call(() => apiClient.patch(`${BASE}/revisions/${revisionId}`, { text, submit, lock_version: lockVersion, ...(aiAssisted ? { ai_assisted: true } : {}) }, silent), readPiece)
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

// ── workshop plan + «إضافة محتوى» slots ───────────────────────────────────────

/** A cancelled piece is never brought back by the plan or by an import. */
export const CANCELLED_NOTE = 'القطعة ملغاة — لن تُعاد'

/** The five pieces of a workshop's sequence, plus a free one. */
export const PLAN_SLOTS = ['announcement', 'carousel', 'morning_reminder', 'reminder_30m', 'live_now', 'other'] as const
export type PlanSlot = (typeof PLAN_SLOTS)[number]

export const PLAN_SLOT_LABELS: Record<PlanSlot, string> = {
  announcement: 'الإعلان الرئيسي',
  carousel: 'كاروسيل تعليمي',
  morning_reminder: 'تذكير يوم الورشة صباحًا',
  reminder_30m: 'تنبيه قبل البدء بـ30 دقيقة',
  live_now: 'بدأت الآن',
  other: 'قطعة أخرى',
}

/** One proposed draft of the workshop plan; times are computed by the server from the program's confirmed start. */
export interface PlanItem {
  slot: PlanSlot
  label: string
  type: PieceType | null
  title: string
  platforms: Platform[]
  planned_publish_at: string | null
  content_due_at: string | null
  design_due_at: string | null
  preview_text: string | null
  /** A piece of this slot already exists in the campaign. */
  exists: boolean
  existing_piece_id: number | null
  /** The slot's piece was cancelled: it is not created again. */
  cancelled: boolean
  /** The server's note on this slot (e.g. «القطعة ملغاة — لن تُعاد»). */
  note: string | null
  /** The program fields THIS draft lacks, when the server names them per proposal; null: not sent (the dialog maps it per slot). */
  missing: ProgramContentKey[] | null
}

export interface WorkshopPlan {
  program: ProgramBlock | null
  items: PlanItem[]
}

const platformList = (v: unknown): Platform[] => {
  const out: Platform[] = []
  for (const x of arr(v)) {
    const p = oneOf(PLATFORMS, x)
    if (p && !out.includes(p)) out.push(p)
  }

  return out
}

export function normalizePlanItem(v: unknown): PlanItem | null {
  const r = obj(v)
  const slot = oneOf(PLAN_SLOTS, r.slot)
  if (!slot) return null

  return {
    slot,
    label: str(r.label, PLAN_SLOT_LABELS[slot]),
    type: oneOf(PIECE_TYPES, r.type),
    title: str(r.title, PLAN_SLOT_LABELS[slot]),
    platforms: platformList(r.platforms),
    planned_publish_at: strOrNull(r.planned_publish_at),
    content_due_at: strOrNull(r.content_due_at),
    design_due_at: strOrNull(r.design_due_at),
    preview_text: strOrNull(r.preview_text),
    exists: bool(r.exists),
    existing_piece_id: intOrNull(r.existing_piece_id),
    cancelled: bool(r.cancelled),
    note: strOrNull(r.note) ?? (bool(r.cancelled) ? CANCELLED_NOTE : null),
    missing: Array.isArray(r.missing) ? r.missing.filter((k): k is ProgramContentKey => (CONTENT_KEYS as readonly unknown[]).includes(k)) : null,
  }
}

export function fetchWorkshopPlan(campaignId: number, signal?: AbortSignal): Promise<WorkshopPlan> {
  return call(
    () => apiClient.get(`${BASE}/campaigns/${campaignId}/workshop-plan`, { signal, ...silent }),
    (body) => {
      const data = obj(body.data)

      return {
        program: normalizeProgram(data.program),
        items: arr(data.items).map(normalizePlanItem).filter((x): x is PlanItem => x !== null),
      }
    },
  )
}

export interface PlanItemInput {
  slot: PlanSlot
  title: string
  platforms: Platform[]
  /** ISO instant (UTC). */
  planned_publish_at: string | null
  content_due_at?: string | null
  design_due_at?: string | null
}

export interface WorkshopPlanResult {
  created: Piece[]
  skipped: { slot: PlanSlot | null; message: string; existing_piece_id: number | null }[]
}

/** Creates the checked drafts (stage «فكرة»). 422 PROGRAM_START_UNCONFIRMED when the program has no confirmed start. */
export function createWorkshopPlan(campaignId: number, items: PlanItemInput[]): Promise<WorkshopPlanResult> {
  return call(
    () => apiClient.post(`${BASE}/campaigns/${campaignId}/workshop-plan`, { items }, silent),
    (body) => {
      const data = obj(body.data)

      return {
        created: arr(data.created).map(normalizePiece),
        skipped: arr(data.skipped).filter(isObj).map((x) => ({ slot: oneOf(PLAN_SLOTS, x.slot), message: str(x.message), existing_piece_id: intOrNull(x.existing_piece_id) })),
      }
    },
  )
}

// ── Excel import (preview → decisions → confirm) and export ───────────────────

export const IMPORT_GROUPS = ['new', 'update', 'unchanged', 'conflict', 'skipped'] as const
export type ImportGroup = (typeof IMPORT_GROUPS)[number]

export const IMPORT_GROUP_LABELS: Record<ImportGroup, string> = {
  new: 'قطع جديدة',
  update: 'قطع ستُحدَّث',
  unchanged: 'بلا تغيير',
  conflict: 'تحتاج قرارًا',
  skipped: 'لن تُستورد',
}

/** Fallback wording per conflict code (the server's own message wins). */
export const IMPORT_CONFLICT_LABELS: Record<string, string> = {
  duplicate_in_file: 'المعرّف مكرر في الملف',
  ref_other_campaign: 'المعرّف يخص قطعة في حملة أخرى',
  missing_workshop_id: 'لا معرّف ورشة في الصف',
  piece_cancelled: 'القطعة ملغاة',
  campaign_closed: 'الحملة مؤرشفة',
  edited_in_app: 'عُدّل الحقل في التطبيق وفي الملف معًا',
  unknown_ref: 'المعرّف غير معروف',
  other_without_ref: '«قطعة أخرى» بلا معرّف',
  campaign_unresolved: 'لم تُعرف الحملة',
  campaign_multiple: 'تطابق أكثر من حملة',
}

/** A diff side as the server sends it: text, a list (platforms) or nothing. Times stay ISO; the UI formats them. */
export type ImportDiffValue = string | string[] | null

export interface ImportDiff {
  field: string
  label: string
  from: ImportDiffValue
  to: ImportDiffValue
  /** This field was also changed in the app since the last import (the file would overwrite that edit). */
  edited_in_app: boolean
}

function diffValue(v: unknown): ImportDiffValue {
  if (Array.isArray(v)) return v.map(noteText).filter((t) => t !== '')
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)

  return strOrNull(v)
}

export interface ImportConflict {
  code: string
  message: string
  campaign_options: { id: number; title: string }[]
  can_create_campaign: boolean
}

export interface ImportRow {
  row: number
  group: ImportGroup
  piece_id: number | null
  piece_ref: string | null
  title: string
  type: PieceType | null
  platforms: Platform[]
  campaign: { id: number; title: string } | null
  diffs: ImportDiff[]
  conflict: ImportConflict | null
  notes: string[]
  /** An approved / published / pending piece, or an edit made in both places: applied only when the user confirms it (confirm_pieces). */
  needs_confirmation: boolean
  /** Why it needs confirmation (decides the note shown). */
  confirmation_reason: ConfirmationReason | null
  /** Informational skip (a cancelled piece): no decision. */
  skip_message: string | null
  piece_stage: Stage | null
  published: boolean
  /** The workshop the row belongs to, as named in the file. */
  workshop_name: string | null
  /** The row has no publish date (its workshop is not dated yet). */
  undated: boolean
  /** Platforms the piece has but the file left out: an import never removes a platform, so they stay. */
  platforms_not_removed: Platform[]
}

export type ConfirmationReason = 'published' | 'approved' | 'pending' | 'edited_in_app'

export interface ImportSummary {
  rows: number
  new: number
  updates: number
  unchanged: number
  conflicts: number
  skipped: number
  not_in_file: number
}

export interface ImportBatch {
  id: number
  status: 'preview' | 'applied' | 'discarded' | 'expired' | 'failed'
  file_name: string
  /** The file changes nothing (every row is unchanged). */
  identical: boolean
  summary: ImportSummary
  rows: ImportRow[]
  not_in_file: { piece_id: number; public_ref: string | null; title: string; campaign_title: string | null; stage: Stage | null }[]
}

export interface ImportDecision {
  row: number
  action: 'apply' | 'skip'
  campaign_id?: number
  create_campaign?: boolean
}

export interface ImportResultRow {
  row: number
  piece_id: number | null
  /** created | updated | skipped | unchanged | stale (changed since the preview) | failed */
  result: string
  message: string | null
}

export interface ImportResult {
  created: number
  updated: number
  skipped: number
  revisions: number
  unchanged: number
  campaigns_created: number
  rows: ImportResultRow[]
}

const idTitle = (v: unknown): { id: number; title: string } | null => (isObj(v) && int(v.id) > 0 ? { id: int(v.id), title: str(v.title) } : null)

function confirmationReason(r: Raw, code: string, needs: boolean): ConfirmationReason | null {
  const given = oneOf(['published', 'approved', 'pending', 'edited_in_app'] as const, r.confirmation_reason)
  if (given) return given
  if (code === 'edited_in_app') return 'edited_in_app'
  if (!needs) return null
  if (bool(r.published)) return 'published'
  const stage = oneOf(STAGES, r.piece_stage)

  return stage === 'approved' || stage === 'scheduled' ? 'approved' : 'pending'
}

export function normalizeImportRow(v: unknown): ImportRow {
  const r = obj(v)
  const rawConflict = isObj(r.conflict) ? r.conflict : null
  const code = rawConflict ? str(rawConflict.code, 'unknown') : ''
  // A cancelled piece is an informational skip, never a decision.
  const cancelled = code === 'piece_cancelled'
  const c = cancelled ? null : rawConflict
  const group = cancelled ? 'skipped' : (oneOf(IMPORT_GROUPS, r.group) ?? (c ? 'conflict' : 'unchanged'))
  const needs = bool(r.needs_confirmation) || code === 'edited_in_app'

  return {
    row: int(r.row),
    group,
    piece_id: intOrNull(r.piece_id),
    piece_ref: strOrNull(r.piece_ref),
    title: str(r.title),
    type: oneOf(PIECE_TYPES, r.type),
    platforms: platformList(r.platforms),
    campaign: idTitle(r.campaign),
    diffs: arr(r.diffs)
      .filter(isObj)
      .map((d) => ({ field: str(d.field), label: str(d.label, str(d.field)), from: diffValue(d.from), to: diffValue(d.to), edited_in_app: bool(d.edited_in_app) })),
    conflict: c
      ? {
          code,
          message: str(c.message, IMPORT_CONFLICT_LABELS[code] ?? 'يحتاج هذا الصف قرارًا.'),
          campaign_options: arr(c.campaign_options).map(idTitle).filter((x): x is { id: number; title: string } => x !== null),
          can_create_campaign: bool(c.can_create_campaign),
        }
      : null,
    // The kept-platforms note is rendered from platforms_not_removed, so the
    // server's copy of the same sentence is dropped to avoid showing it twice.
    notes: arr(r.notes).filter(
      (n): n is string =>
        typeof n === 'string' && n.trim() !== '' && !n.startsWith('حذف منصة من ملف Excel'),
    ),
    needs_confirmation: needs,
    confirmation_reason: confirmationReason(r, code, needs),
    skip_message: group === 'skipped' ? (strOrNull(r.skip_message) ?? strOrNull(rawConflict?.message) ?? CANCELLED_NOTE) : null,
    piece_stage: oneOf(STAGES, r.piece_stage),
    published: bool(r.published),
    workshop_name: strOrNull(r.workshop_name),
    undated: bool(r.undated),
    platforms_not_removed: platformList(r.platforms_not_removed),
  }
}

export function normalizeImportBatch(v: unknown): ImportBatch {
  const r = obj(v)
  const rows = arr(r.rows).map(normalizeImportRow)
  const s = obj(r.summary)
  const count = (g: ImportGroup) => rows.filter((x) => x.group === g).length
  const notInFile = arr(r.not_in_file)
    .filter(isObj)
    .map((x) => ({ piece_id: int(x.piece_id), public_ref: strOrNull(x.public_ref), title: str(x.title), campaign_title: strOrNull(x.campaign_title), stage: oneOf(STAGES, x.stage) }))
    .filter((x) => x.piece_id > 0)
  const summary: ImportSummary = {
    rows: int(s.rows, rows.length),
    new: int(s.new, count('new')),
    updates: int(s.updates, count('update')),
    unchanged: int(s.unchanged, count('unchanged')),
    conflicts: int(s.conflicts, count('conflict')),
    skipped: int(s.skipped, count('skipped')),
    not_in_file: int(s.not_in_file, notInFile.length),
  }

  return {
    id: int(r.id),
    status: oneOf(['preview', 'applied', 'discarded', 'expired', 'failed'] as const, r.status) ?? 'preview',
    file_name: str(r.file_name),
    identical: r.identical === undefined ? summary.new + summary.updates + summary.conflicts === 0 : bool(r.identical),
    summary,
    rows,
    not_in_file: notInFile,
  }
}

const readBatch = (body: Raw): ImportBatch => normalizeImportBatch(body.data)

/** Upload the sheet (multipart `file`); the answer is the preview batch. Nothing is written before confirm. */
export function uploadImport(file: File, onProgress?: (percent: number) => void): Promise<ImportBatch> {
  const form = new FormData()
  form.append('file', file)

  return call(
    () =>
      apiClient.post(`${BASE}/imports`, form, {
        ...silent,
        onUploadProgress: onProgress ? (e: { loaded: number; total?: number }) => e.total && onProgress(Math.round((e.loaded / e.total) * 100)) : undefined,
      }),
    readBatch,
  )
}

export function fetchImport(id: number, signal?: AbortSignal): Promise<ImportBatch> {
  return call(() => apiClient.get(`${BASE}/imports/${id}`, { signal, ...silent }), readBatch)
}

export function confirmImport(id: number, decisions: ImportDecision[], confirmPieces: number[]): Promise<ImportResult> {
  return call(
    () => apiClient.post(`${BASE}/imports/${id}/confirm`, { decisions, confirm_pieces: confirmPieces }, silent),
    (body) => {
      const d = obj(body.data)

      return {
        created: int(d.created),
        updated: int(d.updated),
        skipped: int(d.skipped),
        revisions: int(d.revisions),
        unchanged: int(d.unchanged),
        campaigns_created: int(d.campaigns_created),
        rows: arr(d.rows)
          .filter(isObj)
          .map((x) => ({ row: int(x.row), piece_id: intOrNull(x.piece_id), result: str(x.result), message: strOrNull(x.message) })),
      }
    },
  )
}

export function discardImport(id: number): Promise<void> {
  return call(() => apiClient.post(`${BASE}/imports/${id}/discard`, {}, silent), () => undefined)
}

export interface ExportFilters {
  campaign_id?: number | null
  /** YYYY-MM-DD */
  from?: string | null
  to?: string | null
}

export function exportQuery(f: ExportFilters): Record<string, string | number> {
  const q: Record<string, string | number> = {}
  if (f.campaign_id) q.campaign_id = f.campaign_id
  if (f.from) q.from = f.from
  if (f.to) q.to = f.to

  return q
}

/** `filename="…"` / `filename*=UTF-8''…` of a Content-Disposition header, or the fallback. */
export function dispositionFilename(header: unknown, fallback: string): string {
  if (typeof header !== 'string') return fallback
  const star = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(header)
  if (star) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ''))
    } catch {
      /* fall through to the plain name */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header)

  return plain ? plain[1].trim() : fallback
}

/** A failed blob download read as the module's error (the JSON body arrives as a Blob). */
export async function blobErrorOf(e: unknown): Promise<ContentApiError> {
  if (axios.isAxiosError(e) && e.response && typeof Blob !== 'undefined' && e.response.data instanceof Blob) {
    try {
      e.response.data = JSON.parse(await e.response.data.text())
    } catch {
      e.response.data = {}
    }
  }

  return toContentError(e)
}

/** The plan as an Excel file (authenticated download). */
export async function exportPlan(filters: ExportFilters): Promise<{ blob: Blob; filename: string }> {
  try {
    const res = await apiClient.get(`${BASE}/export.xlsx`, { params: exportQuery(filters), responseType: 'blob', ...silent })

    return { blob: res.data as Blob, filename: dispositionFilename(res.headers?.['content-disposition'], `content-plan-${new Date().toISOString().slice(0, 10)}.xlsx`) }
  } catch (e) {
    throw await blobErrorOf(e)
  }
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
