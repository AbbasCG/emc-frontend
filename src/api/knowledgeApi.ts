import apiClient from './axios'
import { asList, unwrapLms } from './lmsApi'
import type {
  AdminKnowledgeArticleRow,
  AdminKnowledgeCategory,
  KnowledgeArticle,
  KnowledgeArticleForm,
  KnowledgeArticleType,
  KnowledgeCategory,
  KnowledgeStatus,
  KnowledgeVisibility,
} from '@/types/platform'

/** GET /knowledge and /knowledge/{slug}: the server says `content`, `category` and `published_at` where the pages read these names. */
type PublicArticleRow = Omit<KnowledgeArticle, 'body' | 'category_id' | 'updated_at'> & {
  content?: string | null
  category?: { id: number | null; name: string | null } | null
  published_at?: string | null
}

function toPublicArticle(row: PublicArticleRow): KnowledgeArticle {
  return { ...row, body: row.content, category_id: row.category?.name ?? '', updated_at: (row.published_at ?? '').slice(0, 10) }
}

/** KnowledgeArticleResource as the admin routes return it. It has no department_id and no updated_at. */
export type KnowledgeArticleResource = {
  id: number
  title: string
  slug: string
  excerpt?: string | null
  content?: string | null
  type?: KnowledgeArticleType | null
  visibility: KnowledgeVisibility
  status: KnowledgeStatus
  tags?: string[] | null
  published_at?: string | null
  category?: { id: number | null; name: string | null } | null
  author?: { id: number | null; name: string | null } | null
  created_at?: string | null
}

/** The body of POST / PUT /admin/knowledge/articles, field for field as KnowledgeArticleController validates it. */
export type KnowledgeArticlePayload = {
  title: string
  content: string
  slug?: string
  excerpt: string | null
  category_id: number | null
  department_id?: number | null
  type: KnowledgeArticleType
  visibility: KnowledgeVisibility
  status: KnowledgeStatus
  tags: string[]
}

export const EMPTY_ARTICLE_FORM: KnowledgeArticleForm = {
  title: '',
  slug: '',
  excerpt: '',
  body: '',
  category_id: null,
  department_id: null,
  type: 'guide',
  visibility: 'internal',
  status: 'draft',
  tags_text: '',
}

export function splitTags(text: string): string[] {
  return Array.from(new Set(text.split(/[,،]/).map((t) => t.trim()).filter(Boolean)))
}

/**
 * The editor model as the API wants it: `body` goes out as `content`, an empty slug is left out (the server makes one on create,
 * and on update `slug` is `string`, so an empty one would be refused). `department_id` is sent only for a `department` article
 * whose department is known, and cleared for every other audience; on an edit whose saved department the server did not return
 * (undefined) it is left out, so the stored one stays.
 */
export function toArticlePayload(form: KnowledgeArticleForm): KnowledgeArticlePayload {
  const payload: KnowledgeArticlePayload = {
    title: form.title.trim(),
    content: form.body,
    excerpt: form.excerpt.trim() === '' ? null : form.excerpt.trim(),
    category_id: form.category_id ?? null,
    type: form.type,
    visibility: form.visibility,
    status: form.status,
    tags: splitTags(form.tags_text),
  }
  const slug = form.slug.trim()
  if (slug !== '') payload.slug = slug
  if (form.visibility !== 'department') payload.department_id = null
  else if (form.department_id !== undefined) payload.department_id = form.department_id
  return payload
}

/**
 * The checks the server would answer with a 422, made before sending: a title and a content with text in it, a well-formed typed
 * slug, and a department for
 * a `department` article (without one only the admin tier would read it). An edit of an article already saved for a department may
 * leave the department unset: the stored one stays.
 */
export const SLUG_PATTERN = /^[a-z0-9-]+$/

export function validateArticleForm(
  form: KnowledgeArticleForm,
  saved: { visibility?: KnowledgeVisibility; slug?: string } = {},
): Record<string, string> {
  const errors: Record<string, string> = {}
  if (form.title.trim() === '') errors.title = 'العنوان: هذا الحقل مطلوب.'
  // Only a typed slug is checked: an empty one is made by the server, and an unchanged saved one is the article's current link.
  const slug = form.slug.trim()
  if (slug !== '' && slug !== saved.slug && !SLUG_PATTERN.test(slug)) {
    errors.slug = 'المعرّف (slug): استخدم أحرفًا إنجليزية صغيرة وأرقامًا وشَرطات (-) فقط، بلا مسافات.'
  }
  if (form.body.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim() === '' && !/<(img|video|iframe|table)\b/i.test(form.body)) {
    errors.body = 'المحتوى: اكتب نص المقال.'
  }
  if (form.visibility === 'department' && form.department_id == null && saved.visibility !== 'department') {
    errors.department_id = 'القسم: اختر القسم الذي يرى المقال.'
  }
  return errors
}

/** GET /admin/knowledge/articles/{id} into the editor model (`content` → `body`, `category.id` → `category_id`). */
export function fromArticleResource(row: KnowledgeArticleResource): KnowledgeArticleForm {
  return {
    title: row.title ?? '',
    slug: row.slug ?? '',
    excerpt: row.excerpt ?? '',
    body: row.content ?? '',
    category_id: row.category?.id ?? null,
    department_id: undefined,
    type: row.type ?? 'guide',
    visibility: row.visibility ?? 'internal',
    status: row.status ?? 'draft',
    tags_text: (row.tags ?? []).join('، '),
  }
}

function toAdminRow(row: KnowledgeArticleResource): AdminKnowledgeArticleRow {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    type: row.type ?? null,
    visibility: row.visibility,
    status: row.status,
    category_name: row.category?.name ?? null,
    author_name: row.author?.name ?? null,
    published_at: row.published_at ?? null,
    created_at: row.created_at ?? null,
  }
}

/* ── Errors of a save, in Arabic ───────────────────────────────────────────── */

const FIELD_LABELS: Record<string, string> = {
  title: 'العنوان',
  slug: 'المعرّف (slug)',
  excerpt: 'الملخص',
  content: 'المحتوى',
  category_id: 'الفئة',
  department_id: 'القسم',
  type: 'نوع المقال',
  visibility: 'الجمهور',
  status: 'الحالة',
  tags: 'الوسوم',
  published_at: 'تاريخ النشر',
}

/** The server answers in English (APP_LOCALE=en): read the rule from the message and say it in Arabic. */
function arabicFieldMessage(field: string, message: string): string {
  const label = FIELD_LABELS[field.split('.')[0]] ?? field
  const m = message.toLowerCase()
  if (m.includes('required')) return `${label}: هذا الحقل مطلوب.`
  if (m.includes('already been taken')) return `${label}: مستخدم لمقال آخر، اختر قيمة مختلفة.`
  if (m.includes('selected') && m.includes('invalid')) return `${label}: القيمة المختارة غير موجودة أو غير مقبولة.`
  if (m.includes('may not be greater than') || m.includes('must not be greater than')) return `${label}: النص أطول من المسموح.`
  if (m.includes('must be an array')) return `${label}: صيغة غير صحيحة.`
  if (m.includes('valid date')) return `${label}: تاريخ غير صالح.`
  return `${label}: القيمة غير صالحة.`
}

/** The editor fields a 422 can point at (the API's `content` is the editor's `body`); any other field goes into the banner. */
const FORM_FIELDS = new Set(['title', 'slug', 'excerpt', 'body', 'category_id', 'department_id', 'type', 'visibility', 'status', 'tags'])

export class KnowledgeArticleSaveError extends Error {
  readonly status: number | null
  /** Arabic message per editor field (the API's `content` is reported under `body`). */
  readonly fieldErrors: Record<string, string>

  constructor(message: string, status: number | null, fieldErrors: Record<string, string> = {}) {
    super(message)
    this.name = 'KnowledgeArticleSaveError'
    this.status = status
    this.fieldErrors = fieldErrors
  }
}

function toSaveError(err: unknown): KnowledgeArticleSaveError {
  const res = (err as { response?: { status?: number; data?: { errors?: Record<string, unknown> } } } | null)?.response
  const status = typeof res?.status === 'number' ? res.status : null
  if (status === 422) {
    const fieldErrors: Record<string, string> = {}
    const elsewhere: string[] = []
    for (const [field, messages] of Object.entries(res?.data?.errors ?? {})) {
      const first = Array.isArray(messages) ? messages[0] : messages
      const key = field === 'content' ? 'body' : field.split('.')[0]
      const text = arabicFieldMessage(field, typeof first === 'string' ? first : '')
      if (!FORM_FIELDS.has(key)) {
        if (!elsewhere.includes(text)) elsewhere.push(text)
      } else if (!fieldErrors[key]) {
        fieldErrors[key] = text
      }
    }
    const lead = Object.keys(fieldErrors).length > 0 ? 'لم يُحفظ المقال: راجع الحقول المشار إليها.' : 'لم يُحفظ المقال.'
    return new KnowledgeArticleSaveError([lead, ...elsewhere].join(' '), 422, fieldErrors)
  }
  if (status === 403) return new KnowledgeArticleSaveError('لا تملك صلاحية حفظ مقالات المعرفة.', 403)
  if (status === 404) return new KnowledgeArticleSaveError('المقال غير موجود؛ ربما حُذف.', 404)
  if (status === null) return new KnowledgeArticleSaveError('تعذر الاتصال بالخادم. تحقّق من اتصالك ثم أعد المحاولة.', null)
  return new KnowledgeArticleSaveError('تعذر حفظ المقال بسبب خطأ في الخادم. أعد المحاولة بعد قليل.', status)
}

/* ── Public reads ──────────────────────────────────────────────────────────── */

export async function fetchKnowledgeCategories(): Promise<KnowledgeCategory[]> {
  try {
    const res = await apiClient.get<unknown>('/knowledge/categories')
    return asList<KnowledgeCategory>(res.data)
  } catch {
    return []
  }
}

export async function fetchKnowledgeArticles(params?: {
  category?: string
  q?: string
}): Promise<KnowledgeArticle[]> {
  try {
    const res = await apiClient.get<unknown>('/knowledge', { params })
    return asList<PublicArticleRow>(res.data).map(toPublicArticle)
  } catch {
    return []
  }
}

export async function fetchKnowledgeArticleBySlug(slug: string): Promise<KnowledgeArticle> {
  const res = await apiClient.get<unknown>(`/knowledge/${encodeURIComponent(slug)}`)
  return toPublicArticle(unwrapLms<PublicArticleRow>(res.data))
}

/* ── Admin ─────────────────────────────────────────────────────────────────── */

export async function fetchAdminKnowledgeCategories(): Promise<AdminKnowledgeCategory[]> {
  try {
    const res = await apiClient.get<unknown>('/admin/knowledge/categories')
    return asList<AdminKnowledgeCategory>(res.data)
  } catch {
    return []
  }
}

export type KnowledgeOption = { id: number; name: string }

/** The category tree as a flat list for a select (children shown under their parent). */
export function flattenCategories(tree: AdminKnowledgeCategory[], depth = 0): KnowledgeOption[] {
  return tree.flatMap((c) => [
    { id: c.id, name: `${depth > 0 ? '— '.repeat(depth) : ''}${c.name}` },
    ...flattenCategories(c.children ?? [], depth + 1),
  ])
}

/** The category tree for the editor's select. Throws, so the editor can tell "none yet" from "failed to load". */
export async function fetchKnowledgeCategoryOptions(): Promise<KnowledgeOption[]> {
  const res = await apiClient.get<unknown>('/admin/knowledge/categories', { skipErrorToast: true })
  return flattenCategories(asList<AdminKnowledgeCategory>(res.data))
}

type DepartmentRow = { id: number; name?: string | null; name_ar?: string | null; status?: string | null; children?: DepartmentRow[] }

/**
 * DepartmentController::index returns active top-level departments with every child loaded; a child that is not active is left out
 * (with its own children): KnowledgeArticleAccess opens a department article to active departments only.
 */
function flattenDepartments(rows: DepartmentRow[], depth = 0): KnowledgeOption[] {
  return rows
    .filter((d) => (d.status ?? 'active') === 'active')
    .flatMap((d) => [
      { id: d.id, name: `${depth > 0 ? '— '.repeat(depth) : ''}${d.name_ar || d.name || `#${d.id}`}` },
      ...flattenDepartments(d.children ?? [], depth + 1),
    ])
}

/** Active departments for the `department` audience (GET /admin/departments, the same role group as the knowledge routes). Throws on failure. */
export async function fetchKnowledgeDepartments(): Promise<KnowledgeOption[]> {
  const res = await apiClient.get<unknown>('/admin/departments', { skipErrorToast: true })
  return flattenDepartments(asList<DepartmentRow>(res.data))
}

export type AdminKnowledgeArticlePage = { items: AdminKnowledgeArticleRow[]; page: number; lastPage: number; total: number }

/** GET /admin/knowledge/articles: every status and audience, 20 a page. Throws so the page can say why it is empty. */
export async function fetchAdminKnowledgeArticles(params: { page?: number; q?: string; status?: string } = {}): Promise<AdminKnowledgeArticlePage> {
  const res = await apiClient.get<unknown>('/admin/knowledge/articles', { params, skipErrorToast: true })
  const inner = unwrapLms<{ data?: unknown; meta?: { current_page?: number; last_page?: number; total?: number } }>(res.data)
  const items = asList<KnowledgeArticleResource>(inner).map(toAdminRow)
  const meta = inner && typeof inner === 'object' && !Array.isArray(inner) ? inner.meta : undefined
  return {
    items,
    page: meta?.current_page ?? 1,
    lastPage: meta?.last_page ?? 1,
    total: meta?.total ?? items.length,
  }
}

/** GET /admin/knowledge/articles/{id}, mapped into the editor model. */
export async function fetchKnowledgeArticleById(id: number): Promise<KnowledgeArticleForm> {
  const res = await apiClient.get<unknown>(`/admin/knowledge/articles/${id}`, { skipErrorToast: true })
  return fromArticleResource(unwrapLms<KnowledgeArticleResource>(res.data))
}

/** POST /admin/knowledge/articles. Rejects with a KnowledgeArticleSaveError (Arabic text, per-field 422 errors). */
export async function createKnowledgeArticle(form: KnowledgeArticleForm): Promise<KnowledgeArticleResource> {
  try {
    const res = await apiClient.post<unknown>('/admin/knowledge/articles', toArticlePayload(form), { skipErrorToast: true })
    return unwrapLms<KnowledgeArticleResource>(res.data)
  } catch (err) {
    throw toSaveError(err)
  }
}

/** PUT /admin/knowledge/articles/{id} (the route has no PATCH). Rejects like createKnowledgeArticle. */
export async function updateKnowledgeArticle(id: number, form: KnowledgeArticleForm): Promise<KnowledgeArticleResource> {
  try {
    const res = await apiClient.put<unknown>(`/admin/knowledge/articles/${id}`, toArticlePayload(form), { skipErrorToast: true })
    return unwrapLms<KnowledgeArticleResource>(res.data)
  } catch (err) {
    throw toSaveError(err)
  }
}
