import axios from 'axios'
import { PASSWORD_CHANGE_REQUIRED_CODE } from '@/lib/passwordChangeGate'
import {
  FILES_TOTAL_KEY,
  STEP_LABEL,
  baseFieldKey,
  stepOfField,
  stepsWithErrors,
} from './formModel'
import { MESSAGES, type AmbassadorFieldErrors } from './validation'

/**
 * Turns whatever came back from sending the application into what the page shows: which fields and steps to mark,
 * the step to open, and one Arabic sentence. Nothing from the server is shown as it came unless the server wrote it
 * in Arabic for a person; English validation text, stack traces and SQL never reach the screen. On every failure the
 * form keeps everything the person entered.
 */

export type AmbassadorSubmitFailureKind =
  | 'validation'
  | 'conflict'
  | 'rate_limit'
  | 'too_large'
  | 'server'
  | 'timeout'
  | 'offline'
  | 'network'
  | 'session'
  | 'forbidden'
  | 'unknown'

/**
 * What is known about the application itself: refused before it was saved (`not_sent`), maybe saved (`unknown`: a
 * timeout, a dropped connection or a gateway error; resending is safe because the server detects a duplicate), or
 * already received (`received`: the 409 that usually follows such a resend).
 */
export type AmbassadorDelivery = 'not_sent' | 'unknown' | 'received'

export interface AmbassadorSubmitFailure {
  kind: AmbassadorSubmitFailureKind
  delivery: AmbassadorDelivery
  /** HTTP status, or null when no answer came back. */
  status: number | null
  /** One sentence for the person: what happened and what to do next. */
  message: string
  /** Field messages, by form field (or by the server's key when the form has no such field). */
  fieldErrors: AmbassadorFieldErrors
  /** The step to open (the earliest one with an error), or null to stay where the person is. */
  goToStep: number | null
  /** Every step that has an error, in order. */
  steps: number[]
  /** For a 429: how long to wait before sending again, in seconds. */
  retryAfterSeconds: number | null
  /** For a 409: the reference of the application already sent. */
  referenceNumber: string | null
}

const HAS_ARABIC = /[\u0600-\u06FF]/
const URL_FIELDS = new Set(['social_instagram', 'social_linkedin', 'social_facebook', 'social_tiktok', 'social_github', 'website_url'])
const DOCUMENT_FIELDS = new Set(['student_id_file', 'certificate_files'])

function numberAfter(text: string, phrase: string): string | null {
  const at = text.toLowerCase().indexOf(phrase)
  if (at < 0) return null

  return text.slice(at).match(/(\d+)/)?.[1] ?? null
}

/** An Arabic sentence for one server validation message about one field. */
export function translateServerMessage(serverKey: string, message: string): string {
  const text = message.trim()
  if (HAS_ARABIC.test(text)) return text

  const field = baseFieldKey(serverKey)
  const lower = text.toLowerCase()

  if (field === 'agree_terms' || lower.includes('must be accepted')) return MESSAGES.agree_terms
  if (lower.includes('failed to upload')) return 'تعذّر رفع الملف، غالباً لأن حجمه كبير. اختر ملفاً أصغر ثم أعد الإرسال.'

  if (field === 'mobile_phone') return lower.includes('required') ? MESSAGES.phone_required : MESSAGES.phone_invalid
  if (field === 'email') {
    return lower.includes('required') ? MESSAGES.email_required : 'البريد الإلكتروني غير صالح أو أن نطاقه غير موجود. تحقّق من كتابته (مثل name@gmail.com).'
  }
  if (field === 'full_name' && (lower.includes('format') || lower.includes('invalid'))) return MESSAGES.full_name_format
  if (URL_FIELDS.has(field) && (lower.includes('url') || lower.includes('format') || lower.includes('valid'))) return MESSAGES.url_invalid

  if (lower.includes('field is required') || lower.includes('is required')) return MESSAGES.required

  if (field === 'cv_file') {
    if (lower.includes('kilobytes') || lower.includes('greater than')) return MESSAGES.cv_size
    return MESSAGES.cv_type
  }
  if (field === 'photo_file') {
    if (lower.includes('kilobytes') || lower.includes('greater than')) return MESSAGES.photo_size
    return MESSAGES.photo_type
  }
  if (DOCUMENT_FIELDS.has(field)) {
    if (field === 'certificate_files' && lower.includes('items')) return MESSAGES.certificate_files_count
    if (lower.includes('kilobytes') || lower.includes('greater than')) return MESSAGES.document_size
    if (lower.includes('type') || lower.includes('mimes') || lower.includes('file')) return MESSAGES.document_type
  }

  if (lower.includes('must be an integer') || lower.includes('must be a number')) return MESSAGES.whole_number
  if (lower.includes('items')) {
    const max = numberAfter(text, 'more than')
    return max ? `عدد العناصر أكثر من المسموح (${max} كحد أقصى).` : 'عدد العناصر أكثر من المسموح.'
  }
  if (lower.includes('at least') && lower.includes('characters')) {
    const min = numberAfter(text, 'at least')
    return min ? `النص أقصر من المطلوب (${min} حرفاً على الأقل).` : 'النص أقصر من المطلوب.'
  }
  if ((lower.includes('greater than') || lower.includes('may not be')) && lower.includes('characters')) {
    const max = numberAfter(text, 'greater than')
    return max ? `النص أطول من المسموح (${max} حرفاً كحد أقصى).` : 'النص أطول من المسموح.'
  }
  if (field === 'date_of_birth') return MESSAGES.date_of_birth
  if (field === 'expected_graduation_date') return MESSAGES.expected_graduation_date
  if (lower.includes('date')) return 'التاريخ غير صالح. اختر تاريخاً صحيحاً.'
  if (lower.includes('at least') || lower.includes('greater than') || lower.includes('between')) return 'الرقم خارج النطاق المسموح.'
  if (lower.includes('selected') && lower.includes('invalid')) return 'القيمة المختارة غير مقبولة. اختر قيمة أخرى.'

  return 'القيمة المدخلة غير مقبولة. راجع هذا الحقل.'
}

/** The server's `errors` object → one Arabic message per field (dotted keys such as `interests.0` go on `interests`). */
export function mapServerFieldErrors(errors: unknown): AmbassadorFieldErrors {
  const out: AmbassadorFieldErrors = {}
  if (!errors || typeof errors !== 'object') return out

  for (const [serverKey, value] of Object.entries(errors as Record<string, unknown>)) {
    const first = Array.isArray(value) ? value.find((v) => typeof v === 'string' && v.trim()) : value
    const raw = typeof first === 'string' && first.trim() ? first : 'Invalid value.'
    // A known field shows the message under itself; any other key keeps its name and is listed on the review step.
    const key = baseFieldKey(serverKey) || serverKey
    if (!out[key]) out[key] = translateServerMessage(serverKey, raw)
  }

  return out
}

function isTimeout(error: { code?: string; message?: string }): boolean {
  return error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT' || /timeout/i.test(error.message ?? '')
}

/** `Retry-After` in seconds (or an HTTP date), kept within a sane range. */
export function retryAfterSeconds(headers: unknown, now: number = Date.now()): number | null {
  const bag = headers as { get?: (name: string) => unknown } & Record<string, unknown> | undefined
  const raw = bag?.['retry-after'] ?? bag?.['Retry-After'] ?? (typeof bag?.get === 'function' ? bag.get('retry-after') : undefined)
  if (raw === undefined || raw === null || raw === '') return null

  const text = String(raw).trim()
  let seconds = /^\d+$/.test(text) ? Number(text) : Number.NaN
  if (Number.isNaN(seconds)) {
    const at = Date.parse(text)
    if (!Number.isNaN(at)) seconds = Math.ceil((at - now) / 1000)
  }

  return Number.isFinite(seconds) && seconds > 0 && seconds <= 3600 ? seconds : null
}

/** "45 ثانية" / "دقيقة" / "3 دقائق". */
export function formatWait(seconds: number): string {
  if (seconds < 60) return `${seconds} ثانية`
  const minutes = Math.ceil(seconds / 60)
  if (minutes === 1) return 'دقيقة'
  if (minutes === 2) return 'دقيقتين'

  return minutes <= 10 ? `${minutes} دقائق` : `${minutes} دقيقة`
}

/** "حقل واحد" / "حقلين" / "3 حقول" / "12 حقلاً". */
export function countFields(n: number): string {
  if (n === 1) return 'حقل واحد'
  if (n === 2) return 'حقلين'

  return n <= 10 ? `${n} حقول` : `${n} حقلاً`
}

/** The sentence for a set of field errors: how many fields, which step to open first, how many other steps. */
export function describeFieldErrors(errors: AmbassadorFieldErrors): string {
  const keys = Object.keys(errors).filter((k) => errors[k])
  const steps = stepsWithErrors(errors)
  if (keys.length === 0 || steps.length === 0) return 'راجع بيانات الطلب ثم أعد الإرسال.'

  const first = steps[0]
  const onFirst = keys.filter((k) => stepOfField(k) === first).length
  const others = steps.length - 1
  const more = others === 0 ? '' : others === 1 ? '، وفي خطوة أخرى بعدها' : `، وفي ${others} خطوات أخرى بعدها`

  return `يوجد خطأ في ${countFields(onFirst)} في خطوة «${STEP_LABEL[first]}»${more}. صحّحه ثم أعد الإرسال.`
}

function failure(
  kind: AmbassadorSubmitFailureKind,
  status: number | null,
  message: string,
  extra: Partial<AmbassadorSubmitFailure> = {},
): AmbassadorSubmitFailure {
  return {
    kind,
    delivery: 'not_sent',
    status,
    message,
    fieldErrors: {},
    goToStep: null,
    steps: [],
    retryAfterSeconds: null,
    referenceNumber: null,
    ...extra,
  }
}

const KEPT = 'بياناتك ما زالت محفوظة في الصفحة.'
const SAFE_RESEND = 'إعادة الإرسال آمنة: إن كان طلبك قد وصل فسنخبرك بذلك ولن يُكرَّر.'

/** The server's own Arabic sentence (newer backends send one for 429/413/5xx), or null for English, HTML or nothing. */
function serverArabic(data: unknown): string | null {
  const message = (data as { message?: unknown } | undefined)?.message
  if (typeof message !== 'string') return null
  const text = message.trim()

  return text.length > 0 && text.length <= 300 && HAS_ARABIC.test(text) ? text : null
}

/** The server's sentence with the reassurance that nothing was lost, unless it already says so. */
function withKept(text: string): string {
  return text.includes('محفوظ') ? text : `${text} ${KEPT}`
}

export function classifyAmbassadorSubmitError(
  error: unknown,
  options: { attachedBytes?: number; online?: boolean; now?: number } = {},
): AmbassadorSubmitFailure {
  const online = options.online ?? (typeof navigator === 'undefined' ? true : navigator.onLine)
  const heavyUpload = (options.attachedBytes ?? 0) > 8 * 1024 * 1024

  if (!axios.isAxiosError(error)) {
    return failure('unknown', null, `تعذّر إرسال الطلب. ${KEPT} أعد المحاولة.`)
  }

  const response = error.response

  if (!response) {
    if (!online) {
      return failure('offline', null, `لا يوجد اتصال بالإنترنت. ${KEPT} أعد الإرسال عند عودة الاتصال.`)
    }
    if (isTimeout(error)) {
      const hint = heavyUpload ? ' إن كانت المرفقات كبيرة فصغّر حجمها.' : ''
      return failure(
        'timeout',
        null,
        `استغرق الإرسال وقتاً أطول من المعتاد، وربما لم يصل طلبك. تحقّق من الاتصال ثم أعد الإرسال؛ ${SAFE_RESEND} ${KEPT}${hint}`,
        { delivery: 'unknown' },
      )
    }
    const hint = heavyUpload ? ' إن تكرر ذلك فصغّر حجم الملفات المرفقة (قد يرفض الخادم الطلبات الكبيرة جداً).' : ''

    return failure('network', null, `تعذّر الوصول إلى الخادم. تحقّق من اتصالك بالإنترنت ثم أعد الإرسال؛ ${SAFE_RESEND} ${KEPT}${hint}`, {
      delivery: 'unknown',
    })
  }

  const status = response.status
  const data = response.data as { message?: unknown; errors?: unknown; data?: { reference_number?: unknown } } | undefined

  if (status === 422) {
    const fieldErrors = mapServerFieldErrors(data?.errors)
    if (Object.keys(fieldErrors).length === 0) {
      const serverText = typeof data?.message === 'string' && HAS_ARABIC.test(data.message) ? data.message.trim() : null
      fieldErrors.server = serverText ?? 'لم يقبل الخادم بعض البيانات. راجع الطلب ثم أعد الإرسال.'
    }
    const steps = stepsWithErrors(fieldErrors)

    return failure('validation', status, describeFieldErrors(fieldErrors), { fieldErrors, steps, goToStep: steps[0] ?? null })
  }

  if (status === 409) {
    const ref = data?.data?.reference_number
    const referenceNumber = typeof ref === 'string' && ref.trim() ? ref.trim() : null

    // Usually the answer to a resend after a timeout or a gateway error: the application WAS received. Not an error.
    return failure(
      'conflict',
      status,
      referenceNumber
        ? `طلبك وصلنا سابقًا بهذا البريد؛ تحقّق من بريدك. رقم الطلب: ${referenceNumber}`
        : 'طلبك وصلنا سابقًا بهذا البريد؛ تحقّق من بريدك.',
      { referenceNumber, delivery: 'received' },
    )
  }

  if (status === 429) {
    const bodyWait = (data as { retry_after?: unknown } | undefined)?.retry_after
    const wait = retryAfterSeconds(response.headers, options.now) ?? retryAfterSeconds({ 'retry-after': bodyWait }, options.now)
    const own = serverArabic(data)

    return failure(
      'rate_limit',
      status,
      own ? withKept(own) : `تم تجاوز عدد محاولات الإرسال المسموح بها مؤقتاً. انتظر ${formatWait(wait ?? 60)} ثم أعد الإرسال؛ ${KEPT}`,
      { retryAfterSeconds: wait ?? 60 },
    )
  }

  if (status === 413) {
    const fieldErrors: AmbassadorFieldErrors = {
      [FILES_TOTAL_KEY]: 'حجم المرفقات معاً أكبر مما يقبله الخادم. صغّر حجم الملفات هنا (وملفات الشهادات في خطوة «الشهادات») ثم أعد الإرسال.',
    }

    const own = serverArabic(data)

    return failure('too_large', status, own ? withKept(own) : `حجم الملفات المرفقة أكبر من المسموح. صغّر حجمها ثم أعد الإرسال؛ ${KEPT}`, {
      fieldErrors,
      steps: [10],
      goToStep: 10,
    })
  }

  if (status === 419) {
    // Already re-primed and resent once (submitAmbassadorApplication / the interceptor): a further «resend» would loop.
    return failure(
      'session',
      status,
      'انتهت صلاحية جلسة المتصفح ولم يُرسل الطلب. حدّث الصفحة ثم أعد الإرسال. تنبيه: التحديث يمسح ما كتبته في هذه الصفحة، فانسخ النصوص الطويلة قبله.',
    )
  }
  if (status === 401) {
    return failure('session', status, `انتهت جلسة حسابك. سجّل الدخول في تبويب آخر ثم أعد الإرسال من هنا؛ ${KEPT}`)
  }
  if (status === 403) {
    // The page no longer leaves for the password-change or sign-in page (stayOnPage): it says what to do, and the
    // person finishes that step in another tab, then sends again from here with nothing lost.
    const code = (data as { code?: unknown } | undefined)?.code
    const own = serverArabic(data)
    const rawMessage = (data as { message?: unknown } | undefined)?.message
    const suspended = (typeof code === 'string' && /suspend/i.test(code))
      || (typeof rawMessage === 'string' && rawMessage.toLowerCase().includes('suspended'))
    if (suspended) {
      // The session was cleared (but the page still shows the account): a resend from here would go out as an unlinked
      // guest. No invitation to resend; support decides.
      return failure(
        'forbidden',
        status,
        `${own ?? 'حسابك موقوف، لذلك لا يمكن إرسال الطلب منه.'} تواصل مع فريق الدعم لمراجعة حالة الحساب؛ بياناتك ما زالت ظاهرة في هذه الصفحة إن احتجت نسخها.`,
      )
    }
    if (code === PASSWORD_CHANGE_REQUIRED_CODE) {
      return failure(
        'forbidden',
        status,
        `${own ?? 'يجب تغيير كلمة المرور المؤقتة لحسابك أولاً.'} غيّرها في تبويب آخر (افتح المنصة في تبويب جديد)، ثم عد إلى هذه الصفحة وأعد الإرسال؛ ${KEPT}`,
      )
    }

    return failure(
      'forbidden',
      status,
      `${own ?? 'لا يمكن إرسال هذا الطلب من هذا الحساب الآن.'} إن كان المطلوب خطوة في حسابك فأكملها في تبويب آخر ثم أعد الإرسال من هنا؛ ${KEPT}`,
    )
  }
  if (status >= 500) {
    const own = serverArabic(data)
    const code = (data as { code?: unknown } | undefined)?.code
    // Only the application server itself (a JSON body with a `code`) can say the request was not saved. A 502/504 or a
    // bare 5xx comes from a proxy in front of it: the application may well have been saved.
    const uncertain = status === 502 || status === 504 || typeof code !== 'string'
    if (uncertain) {
      return failure('server', status, `حدث خلل مؤقت في الاتصال بالخادم، وربما لم يصل طلبك. أعد الإرسال بعد قليل؛ ${SAFE_RESEND} ${KEPT}`, {
        delivery: 'unknown',
      })
    }

    return failure('server', status, own ? withKept(own) : `حدث خلل مؤقت في الخادم ولم يُحفظ طلبك. ${KEPT} أعد الإرسال بعد قليل.`)
  }

  return failure('unknown', status, serverArabic(data) ?? `تعذّر قبول الطلب (رمز ${status}). ${KEPT} راجع بياناتك وأعد المحاولة.`)
}
