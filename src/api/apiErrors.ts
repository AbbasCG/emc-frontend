import axios from 'axios'

/** Laravel-style `errors` object: `{ field: ["msg"] }` → first message per field */
export function getLaravelFieldErrors(error: unknown): Record<string, string> {
  if (!axios.isAxiosError(error)) return {}
  const data = error.response?.data as { errors?: Record<string, string[] | string> } | undefined
  const errors = data?.errors
  if (!errors || typeof errors !== 'object') return {}
  const out: Record<string, string> = {}
  for (const [key, val] of Object.entries(errors)) {
    if (Array.isArray(val) && val[0]) out[key] = String(val[0])
    else if (typeof val === 'string' && val) out[key] = val
  }

  // Copy dotted errors (e.g. learning_outcomes.0) onto the base key for form display
  for (const [key, msg] of Object.entries(out)) {
    const base = key.split('.')[0]
    if (base && out[base] === undefined) out[base] = msg
  }
  return out
}

/** UI copy for common English / default Laravel validation messages */
export function translateLaravelFieldMessage(msg: string): string {
  const t = msg.trim()
  const lower = t.toLowerCase()
  if (!t) return t
  if (lower.includes('must be a string')) return 'نوع البيانات غير صحيح.'
  if (lower.includes('must be an array')) return 'نوع البيانات غير صحيح.'
  if (lower.includes('must be an image')) return 'الصورة غير صالحة.'
  if (lower.includes('image could not')) return 'الصورة غير صالحة.'
  if (lower.includes('field is required') || lower === 'the given data was invalid.') return 'الحقل مطلوب.'
  if (lower.includes('selected') && lower.includes('invalid')) return 'القيمة المختارة غير مقبولة من الخادم.'
  if (lower.includes('validation') && lower.includes('selected')) return 'القيمة المحدّدة غير صالحة.'
  if (lower.includes('status') && lower.includes('invalid')) return 'حالة النشر غير صحيحة.'
  if (lower.includes('learning_outcomes') && lower.includes('500')) {
    return 'كل مخرج تعليمي يجب ألا يتجاوز 500 حرف'
  }
  if (lower.includes('requirements') && lower.includes('500')) {
    return 'كل متطلب يجب ألا يتجاوز 500 حرف'
  }
  if (lower.includes('curriculum_topics') && lower.includes('500')) {
    return 'كل محور يجب ألا يتجاوز 500 حرف'
  }
  if (lower.includes('features') && lower.includes('255')) {
    return 'كل نقطة يجب ألا تتجاوز 255 حرفاً'
  }
  if (lower.includes('must not be greater than') || lower.includes('may not be greater than')) {
    const maxMatch = t.match(/(\d+)\s*characters?/i)
    const max = maxMatch ? maxMatch[1] : null
    if (max === '500') return 'كل عنصر يجب ألا يتجاوز 500 حرف'
    if (max === '255') return 'كل نقطة يجب ألا تتجاوز 255 حرفاً'
    if (max === '100') return 'كل كلمة مفتاحية يجب ألا تتجاوز 100 حرف'
    return 'النص أطول من الحد المسموح'
  }
  return t
}

export function withArabicValidationMessages(errors: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(errors)) {
    out[k] = translateLaravelFieldMessage(v)
  }
  return out
}

const STATUS_MESSAGES: Record<number, string> = {
  400: 'تعذّر تنفيذ الطلب. يرجى التحقق من البيانات.',
  401: 'يجب تسجيل الدخول أولًا.',
  403: 'لا تملك صلاحية الوصول.',
  404: 'لم يتم العثور على البيانات.',
  422: 'يرجى مراجعة الحقول المطلوبة.',
  429: 'تم إرسال عدد كبير من الطلبات. حاول بعد قليل.',
  500: 'حدث خطأ غير متوقع في الخادم.',
  502: 'الخادم غير متاح مؤقتًا.',
  503: 'الخدمة غير متاحة حاليًا.',
}

const FALLBACK = 'حدث خطأ غير متوقع. حاول مرة أخرى.'

function firstValidationMessage(errors: unknown): string | null {
  if (!errors || typeof errors !== 'object') return null
  const record = errors as Record<string, string[] | string>
  for (const val of Object.values(record)) {
    if (Array.isArray(val) && val[0]) return String(val[0])
    if (typeof val === 'string' && val) return val
  }
  return null
}

/** Parses Laravel / common JSON error bodies into a single Arabic-oriented message. */
/** The code the server answers with when an instructor tries to enroll in a course, workshop or path they teach. */
export const INSTRUCTOR_CONFLICT_CODE = 'instructor_teaches_program'

/** The server's Arabic explanation when the account teaches the program it tried to join; null for any other failure. */
export function getInstructorConflictMessage(error: unknown): string | null {
  if (!axios.isAxiosError(error) || error.response?.status !== 403) return null
  const data = error.response.data as Record<string, unknown> | undefined
  if (data?.code !== INSTRUCTOR_CONFLICT_CODE) return null

  return typeof data.message_ar === 'string' && data.message_ar.trim() ? data.message_ar.trim() : getApiErrorMessage(error)
}

/** The server's own `message` when it sent one, otherwise the caller's fallback (for toasts that must keep the exact server text). */
export function getApiMessageOr(error: unknown, fallback: string): string {
  if (!axios.isAxiosError(error)) return fallback
  const message = (error.response?.data as { message?: unknown } | undefined)?.message
  return typeof message === 'string' && message.trim() ? message : fallback
}

/**
 * For a page that shows its own single failure toast (`skipErrorToast`): the server's Arabic reason when it refused the
 * request, otherwise the page's text, which says more than «Server Error» or a generic network message.
 */
export function getServerReasonOr(error: unknown, pageText: string): string {
  if (!axios.isAxiosError(error)) return pageText
  const status = error.response?.status ?? 0
  if (status < 400 || status >= 500) return pageText
  const reason = getApiErrorMessage(error)
  if (/[\u0600-\u06FF]/.test(reason)) return reason
  return status === 403 || status === 429 ? STATUS_MESSAGES[status] : pageText
}

export function getApiErrorMessage(error: unknown): string {
  if (!axios.isAxiosError(error)) {
    if (error instanceof Error && error.message) return error.message
    return FALLBACK
  }

  const status = error.response?.status
  const data = error.response?.data as Record<string, unknown> | undefined

  // For 422: prefer specific field-level errors over the generic "The given data was invalid."
  if (status === 422 && data?.errors) {
    const first = firstValidationMessage(data.errors)
    if (first) return translateLaravelFieldMessage(String(first))
    return STATUS_MESSAGES[422] ?? FALLBACK
  }

  const requestUrl = axios.isAxiosError(error) ? String(error.config?.url ?? '') : ''
  if (status === 404) {
    if (requestUrl.includes('/admin/certificates/templates')) {
      return 'تعذر تحميل بيانات الشهادات. تحقق من الاتصال وأعد المحاولة.'
    }
    if (requestUrl.includes('/admin/certificates/eligibility')) {
      return 'تعذر تحميل بيانات الأهلية. تحقق من الاتصال وأعد المحاولة.'
    }
  }

  if (data && typeof data.message === 'string' && data.message.trim()) {
    const msg = data.message.trim()
    if (msg === 'The requested endpoint does not exist.') {
      return STATUS_MESSAGES[404] ?? FALLBACK
    }
    return msg
  }

  if (status && STATUS_MESSAGES[status]) {
    return STATUS_MESSAGES[status]
  }

  return FALLBACK
}
