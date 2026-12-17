/**
 * Image upload guidance — what each kind of image should look like before it is chosen, and the same checks the server applies.
 *
 * The server publishes the live numbers at `GET /api/image-upload-specs`; this file is the static fallback with the SAME numbers
 * (used until that answer arrives, and whenever it fails). Keep it in step with the backend:
 *  - program_cover / marketing_material — CompressedUploadService::IMAGE_MAX (5 MB), recommended 1600×900 (16:9).
 *  - avatar / trainer_photo — AvatarService::RULES (jpg/jpeg/png/webp, 3 MB), square. Endpoints with a lower limit pass `maxKb`.
 *  - logo — CertificateTemplateController upload (jpeg/jpg/png/svg/webp, 2 MB); transparent PNG / WEBP / SVG preferred.
 */

export type ImageUploadKind = 'program_cover' | 'avatar' | 'trainer_photo' | 'logo' | 'banner' | 'marketing_material'

export type ImageUploadSpec = {
  kind: ImageUploadKind
  label_ar: string
  recommended_width: number
  recommended_height: number
  /** width / height; null = any shape (no ratio hint). */
  ratio: number | null
  /** Lower-case file extensions without the dot (jpg, png, …). */
  extensions: string[]
  max_kb: number
}

const RASTER = ['jpg', 'jpeg', 'png', 'webp']

export const STATIC_IMAGE_UPLOAD_SPECS: Record<ImageUploadKind, ImageUploadSpec> = {
  program_cover: {
    kind: 'program_cover',
    label_ar: 'صورة غلاف البرنامج',
    recommended_width: 1600,
    recommended_height: 900,
    ratio: 16 / 9,
    extensions: RASTER,
    max_kb: 5120,
  },
  avatar: {
    kind: 'avatar',
    label_ar: 'الصورة الشخصية',
    recommended_width: 800,
    recommended_height: 800,
    ratio: 1,
    extensions: RASTER,
    max_kb: 3072,
  },
  trainer_photo: {
    kind: 'trainer_photo',
    label_ar: 'صورة المدرب أو المتحدث',
    recommended_width: 800,
    recommended_height: 800,
    ratio: 1,
    extensions: RASTER,
    max_kb: 3072,
  },
  logo: {
    kind: 'logo',
    label_ar: 'الشعار',
    recommended_width: 600,
    recommended_height: 200,
    ratio: null,
    extensions: ['png', 'svg', 'webp', 'jpg', 'jpeg'],
    max_kb: 2048,
  },
  banner: {
    kind: 'banner',
    label_ar: 'صورة البانر',
    recommended_width: 1920,
    recommended_height: 1080,
    ratio: 16 / 9,
    extensions: RASTER,
    max_kb: 5120,
  },
  marketing_material: {
    kind: 'marketing_material',
    label_ar: 'صورة مادة النشر',
    recommended_width: 1600,
    recommended_height: 900,
    ratio: 16 / 9,
    extensions: [...RASTER, 'gif'],
    max_kb: 5120,
  },
}

export const IMAGE_UPLOAD_KINDS = Object.keys(STATIC_IMAGE_UPLOAD_SPECS) as ImageUploadKind[]

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
}

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/pjpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/x-ms-bmp': 'bmp',
}

function isKind(raw: unknown): raw is ImageUploadKind {
  return typeof raw === 'string' && (IMAGE_UPLOAD_KINDS as string[]).includes(raw)
}

/** «16:9», «16/9», 1.777…, or width/height → a positive ratio, else null. */
export function parseRatio(raw: unknown, width?: number, height?: number): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw
  if (typeof raw === 'string') {
    const m = /^\s*(\d+(?:\.\d+)?)\s*[:/x×]\s*(\d+(?:\.\d+)?)\s*$/i.exec(raw)
    if (m) {
      const a = Number(m[1])
      const b = Number(m[2])
      if (a > 0 && b > 0) return a / b
    }
    const n = Number(raw)
    if (Number.isFinite(n) && n > 0) return n
  }
  if (raw === undefined && width && height) return width / height
  return null
}

function normalizeExtensions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out = new Set<string>()
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const v = item.trim().toLowerCase().replace(/^\./, '')
    if (!v) continue
    const fromMime = EXT_BY_MIME[v]
    if (fromMime) {
      out.add(fromMime)
      if (fromMime === 'jpg') out.add('jpeg')
    } else if (/^[a-z0-9]+$/.test(v)) out.add(v)
  }
  if (out.has('jpg') || out.has('jpeg')) {
    out.add('jpg')
    out.add('jpeg')
  }
  return [...out]
}

function positive(raw: unknown): number | null {
  const n = typeof raw === 'number' ? raw : Number(raw)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** One server row → a spec; missing / malformed fields keep the static value of that kind. */
export function normalizeImageUploadSpec(raw: unknown): ImageUploadSpec | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!isKind(r.kind)) return null
  const base = STATIC_IMAGE_UPLOAD_SPECS[r.kind]
  const width = positive(r.recommended_width) ?? base.recommended_width
  const height = positive(r.recommended_height) ?? base.recommended_height
  const extensions = normalizeExtensions(r.accept)
  const ratio = 'ratio' in r ? parseRatio(r.ratio) : base.ratio
  return {
    kind: r.kind,
    label_ar: typeof r.label_ar === 'string' && r.label_ar.trim() ? r.label_ar.trim() : base.label_ar,
    recommended_width: width,
    recommended_height: height,
    ratio: r.ratio === null ? null : ratio ?? base.ratio,
    extensions: extensions.length ? extensions : base.extensions,
    max_kb: positive(r.max_kb) ?? base.max_kb,
  }
}

/** `{data: [...]}`, `{data: {specs: [...]}}`, a bare array, or an object keyed by kind → specs merged over the static table. */
export function normalizeImageUploadSpecs(payload: unknown): Record<ImageUploadKind, ImageUploadSpec> {
  const out: Record<ImageUploadKind, ImageUploadSpec> = { ...STATIC_IMAGE_UPLOAD_SPECS }
  let rows: unknown = payload
  for (let i = 0; i < 3 && rows && typeof rows === 'object' && !Array.isArray(rows); i++) {
    const o = rows as Record<string, unknown>
    if ('data' in o) rows = o.data
    else if ('specs' in o) rows = o.specs
    else break
  }
  const list: unknown[] = Array.isArray(rows)
    ? rows
    : rows && typeof rows === 'object'
      ? Object.entries(rows as Record<string, unknown>).map(([k, v]) => (v && typeof v === 'object' ? { kind: k, ...(v as object) } : null))
      : []
  for (const row of list) {
    const spec = normalizeImageUploadSpec(row)
    if (spec) out[spec.kind] = spec
  }
  return out
}

/** `accept` attribute: extensions and their mime types. */
export function imageAcceptAttribute(extensions: string[]): string {
  const parts = new Set<string>()
  for (const ext of extensions) {
    parts.add(`.${ext}`)
    const mime = MIME_BY_EXT[ext]
    if (mime) parts.add(mime)
  }
  return [...parts].join(',')
}

/** «JPG أو PNG أو WEBP» — jpeg folds into JPG. */
export function formatImageExtensions(extensions: string[]): string {
  const labels = [...new Set(extensions.map((e) => (e === 'jpeg' ? 'JPG' : e.toUpperCase())))]
  return labels.join(' أو ')
}

/** 5120 → «5 ميجابايت», 500 → «500 كيلوبايت». */
export function formatMaxKb(maxKb: number): string {
  if (maxKb >= 1024) {
    const mb = maxKb / 1024
    return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} ميجابايت`
  }
  return `${Math.round(maxKb)} كيلوبايت`
}

/** «16:9» for display. */
export function formatRatio(spec: Pick<ImageUploadSpec, 'ratio' | 'recommended_width' | 'recommended_height'>): string | null {
  if (spec.ratio == null) return null
  const known: Array<[number, string]> = [
    [16 / 9, '16:9'],
    [1, '1:1'],
    [4 / 3, '4:3'],
    [3, '3:1'],
    [16 / 10, '16:10'],
    [3 / 2, '3:2'],
  ]
  const hit = known.find(([r]) => Math.abs(r - spec.ratio!) < 0.01)
  if (hit) return hit[1]
  return `${spec.recommended_width}:${spec.recommended_height}`
}

function fileExtension(file: File): string {
  const m = /\.([a-z0-9]+)$/i.exec(file.name ?? '')
  return m ? m[1].toLowerCase() : ''
}

/** The same rule as the server: an allowed type and at most `max_kb`. Null = fine. */
export function imageFileProblem(file: File, spec: Pick<ImageUploadSpec, 'extensions' | 'max_kb'>): string | null {
  const allowed = spec.extensions
  const mimeExt = file.type ? EXT_BY_MIME[file.type.toLowerCase()] : undefined
  const ext = fileExtension(file)
  const typeOk = mimeExt ? allowed.includes(mimeExt) : allowed.includes(ext)
  if (!typeOk) return `صيغة الصورة غير مدعومة. الصيغ المقبولة: ${formatImageExtensions(allowed)}.`
  if (file.size <= 0) return 'الملف المختار فارغ. اختر صورة أخرى.'
  if (file.size > spec.max_kb * 1024) {
    return `حجم الصورة أكبر من الحد المسموح (${formatMaxKb(spec.max_kb)}). اختر صورة أصغر.`
  }
  return null
}

export const RATIO_MISMATCH_HINT = 'نسبة الصورة تختلف عن المقاس الموصى به؛ ستظهر كاملة مع مساحة فارغة حولها.'

/** True when the picked image's shape differs noticeably (> 8%) from the recommended ratio. */
export function ratioDiffersNoticeably(width: number, height: number, ratio: number | null): boolean {
  if (ratio == null || !(width > 0) || !(height > 0)) return false
  return Math.abs(width / height / ratio - 1) > 0.08
}

/** Arabic message for a failed save — the previous image stays. */
export function imageUploadErrorMessage(error: unknown): string {
  const e = error as { response?: { status?: number; data?: unknown }; code?: string; message?: string } | null
  const status = e?.response?.status
  const data = e?.response?.data as { message?: unknown; errors?: Record<string, unknown> } | undefined
  const firstFieldError = (() => {
    const errors = data?.errors
    if (!errors || typeof errors !== 'object') return null
    for (const v of Object.values(errors)) {
      const msg = Array.isArray(v) ? v[0] : v
      if (typeof msg === 'string' && /[؀-ۿ]/.test(msg)) return msg
    }
    return null
  })()
  const serverMessage = typeof data?.message === 'string' && /[؀-ۿ]/.test(data.message) ? data.message : null
  const rawMessage = typeof e?.message === 'string' ? e.message : ''
  const englishTooLarge = /failed to upload|too large|exceeds|limit/i.test(
    `${typeof data?.message === 'string' ? data.message : ''} ${firstFieldError ?? ''} ${rawMessage}`,
  )
  if (status === 413 || (englishTooLarge && !serverMessage)) return 'تعذّر رفع الصورة: حجمها أكبر مما يقبله الخادم. اختر صورة أصغر؛ بقيت الصورة السابقة كما هي.'
  if (status === 422) return firstFieldError ?? serverMessage ?? 'لم يقبل الخادم هذه الصورة. تحقّق من الصيغة والحجم؛ بقيت الصورة السابقة كما هي.'
  if (status && status >= 500) {
    return serverMessage ?? firstFieldError ?? 'تعذّر حفظ الصورة بسبب خطأ في الخادم. حاول مرة أخرى؛ بقيت الصورة السابقة كما هي.'
  }
  if (status === 403) return serverMessage ?? 'ليست لديك صلاحية تغيير هذه الصورة.'
  // a thrown Error that already carries an Arabic sentence (an API helper that normalised the failure) is shown as it is
  if (!e?.response && /[\u0600-\u06FF]/.test(rawMessage)) return rawMessage
  if (!status && e && (e.code === 'ERR_NETWORK' || e.message === 'Network Error' || e.code === 'ECONNABORTED' || e.response === undefined)) {
    return 'تعذّر الاتصال بالخادم. تحقّق من الاتصال وحاول مرة أخرى؛ بقيت الصورة السابقة كما هي.'
  }
  return serverMessage ?? firstFieldError ?? 'تعذّر حفظ الصورة. حاول مرة أخرى؛ بقيت الصورة السابقة كما هي.'
}
