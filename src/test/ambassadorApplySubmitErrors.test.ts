import { AxiosError, AxiosHeaders, type AxiosResponseHeaders } from 'axios'
import { describe, expect, it } from 'vitest'
import { FILES_TOTAL_KEY } from '@/lib/ambassadorApply/formModel'
import {
  classifyAmbassadorSubmitError,
  countFields,
  describeFieldErrors,
  formatWait,
  retryAfterSeconds,
  translateServerMessage,
} from '@/lib/ambassadorApply/submitErrors'
import { MESSAGES } from '@/lib/ambassadorApply/validation'

function response(status: number, data: unknown, headers: Record<string, string> = {}): AxiosError {
  return new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    status,
    statusText: '',
    data,
    headers: headers as unknown as AxiosResponseHeaders,
    config: {} as never,
  })
}

const HAS_LATIN_SENTENCE = /[A-Za-z]{3,} [A-Za-z]{3,}/

describe('a 422 from the server', () => {
  const error = response(422, {
    success: false,
    message: 'Validation failed.',
    errors: {
      cv_file: ['The cv file failed to upload.'],
      mobile_phone: ['رقم الهاتف غير صالح (مثال: +966501234567).'],
      social_linkedin: ['The social linkedin field must be a valid URL.'],
      'interests.0': ['The interests.0 field must be a string.'],
      'certificate_files.2': ['The certificate_files.2 field must not be greater than 5120 kilobytes.'],
      something_new: ['The something new field is invalid.'],
    },
  })
  const failure = classifyAmbassadorSubmitError(error, { online: true })

  it('opens the earliest step with an error, even when it is raised from the review step', () => {
    expect(failure.kind).toBe('validation')
    expect(failure.goToStep).toBe(1)
    expect(failure.steps).toEqual([1, 3, 4, 9, 10, 11])
  })

  it('keeps an Arabic server message and translates the English ones', () => {
    expect(failure.fieldErrors.mobile_phone).toBe('رقم الهاتف غير صالح (مثال: +966501234567).')
    expect(failure.fieldErrors.social_linkedin).toBe(MESSAGES.url_invalid)
    expect(failure.fieldErrors.cv_file).toContain('تعذّر رفع الملف')
    expect(failure.fieldErrors.certificate_files).toBe(MESSAGES.document_size)
    expect(failure.fieldErrors.interests).toBeDefined()
    for (const message of Object.values(failure.fieldErrors)) expect(message).not.toMatch(HAS_LATIN_SENTENCE)
  })

  it('keeps an unknown key (listed on the review step) instead of dropping it', () => {
    expect(failure.fieldErrors.something_new).toBeDefined()
  })

  it('says how many fields and which step', () => {
    expect(failure.message).toBe('يوجد خطأ في حقل واحد في خطوة «البيانات الشخصية»، وفي 5 خطوات أخرى بعدها. صحّحه ثم أعد الإرسال.')
  })

  it('a 422 without an errors object still shows something on the review step', () => {
    const bare = classifyAmbassadorSubmitError(response(422, { message: 'Validation failed.' }), { online: true })
    expect(bare.goToStep).toBe(11)
    expect(Object.values(bare.fieldErrors)[0]).toMatch(/[\u0600-\u06FF]/)
  })
})

describe('other answers', () => {
  it('429: waits for Retry-After, keeps the data, stays on the page', () => {
    const failure = classifyAmbassadorSubmitError(response(429, { message: 'Too Many Attempts.' }, { 'retry-after': '42' }), { online: true })
    expect(failure.kind).toBe('rate_limit')
    expect(failure.retryAfterSeconds).toBe(42)
    expect(failure.goToStep).toBeNull()
    expect(failure.message).toContain('42 ثانية')
    expect(failure.message).toContain('محفوظة')
  })

  it('429 without Retry-After: about a minute', () => {
    const failure = classifyAmbassadorSubmitError(response(429, {}), { online: true })
    expect(failure.retryAfterSeconds).toBe(60)
    expect(failure.message).toContain('دقيقة')
  })

  it('reads Retry-After from AxiosHeaders and from an HTTP date', () => {
    expect(retryAfterSeconds(new AxiosHeaders({ 'Retry-After': '30' }))).toBe(30)
    const now = Date.parse('2026-12-20T10:00:00Z')
    expect(retryAfterSeconds({ 'retry-after': 'Sun, 20 Dec 2026 10:01:30 GMT' }, now)).toBe(90)
    expect(retryAfterSeconds({ 'retry-after': 'soon' })).toBeNull()
  })

  it('413: opens the documents step with a message about the attachments', () => {
    const failure = classifyAmbassadorSubmitError(response(413, '<html>413</html>'), { online: true })
    expect(failure.kind).toBe('too_large')
    expect(failure.goToStep).toBe(10)
    expect(failure.fieldErrors[FILES_TOTAL_KEY]).toContain('حجم المرفقات')
  })

  it('5xx: a server fault, data kept', () => {
    const failure = classifyAmbassadorSubmitError(response(500, { message: 'SQLSTATE[23000]: ...' }), { online: true })
    expect(failure.kind).toBe('server')
    expect(failure.message).not.toContain('SQLSTATE')
    expect(failure.message).toContain('محفوظة')
  })

  it('network error: check the connection; a heavy upload gets a size hint', () => {
    const plain = classifyAmbassadorSubmitError(new AxiosError('Network Error', 'ERR_NETWORK'), { online: true })
    expect(plain.kind).toBe('network')
    expect(plain.message).toContain('اتصالك بالإنترنت')
    expect(plain.message).not.toContain('صغّر')

    const heavy = classifyAmbassadorSubmitError(new AxiosError('Network Error', 'ERR_NETWORK'), { online: true, attachedBytes: 20 * 1024 * 1024 })
    expect(heavy.message).toContain('صغّر حجم الملفات')
  })

  it('timeout and offline', () => {
    expect(classifyAmbassadorSubmitError(new AxiosError('timeout of 120000ms exceeded', 'ECONNABORTED'), { online: true }).kind).toBe('timeout')
    expect(classifyAmbassadorSubmitError(new AxiosError('Network Error', 'ERR_NETWORK'), { online: false }).kind).toBe('offline')
  })

  it('409 means the application was received: a neutral notice with the reference number', () => {
    const failure = classifyAmbassadorSubmitError(response(409, { data: { reference_number: 'AMB-2026-0001' } }), { online: true })
    expect(failure.kind).toBe('conflict')
    expect(failure.delivery).toBe('received')
    expect(failure.message).toBe('طلبك وصلنا سابقًا بهذا البريد؛ تحقّق من بريدك. رقم الطلب: AMB-2026-0001')
    expect(classifyAmbassadorSubmitError(response(409, {}), { online: true }).message).toBe('طلبك وصلنا سابقًا بهذا البريد؛ تحقّق من بريدك.')
  })

  it('502/504, a bare 5xx and a timeout never claim the application was not saved; resending is safe', () => {
    for (const error of [
      response(502, '<html>Bad Gateway</html>'),
      response(504, { code: 'server_error', message: 'خطأ' }),
      response(500, { message: 'Server Error' }),
      new AxiosError('timeout of 120000ms exceeded', 'ECONNABORTED'),
    ]) {
      const failure = classifyAmbassadorSubmitError(error, { online: true })
      expect(failure.delivery).toBe('unknown')
      expect(failure.message).not.toContain('لم يُحفظ')
      expect(failure.message).toContain('ربما لم يصل')
      expect(failure.message).toContain('آمنة')
    }
  })

  it('a 5xx from the application itself (with a code) may say it was not saved', () => {
    const failure = classifyAmbassadorSubmitError(response(500, { code: 'server_error' }), { online: true })
    expect(failure.delivery).toBe('not_sent')
    expect(failure.message).toContain('لم يُحفظ')
  })

  it('prefers the server\'s own Arabic message (new backend) and reads retry_after from the body', () => {
    const limited = classifyAmbassadorSubmitError(
      response(429, { success: false, code: 'too_many_requests', message: 'محاولات كثيرة، انتظر 37 ثانية.', retry_after: 37 }),
      { online: true },
    )
    expect(limited.message).toContain('محاولات كثيرة، انتظر 37 ثانية.')
    expect(limited.message).toContain('محفوظة')
    expect(limited.retryAfterSeconds).toBe(37)

    const tooLarge = classifyAmbassadorSubmitError(response(413, { code: 'payload_too_large', message: 'حجم الطلب كبير جداً.' }), { online: true })
    expect(tooLarge.message).toContain('حجم الطلب كبير جداً.')
    expect(tooLarge.goToStep).toBe(10)

    const down = classifyAmbassadorSubmitError(response(503, { code: 'service_unavailable', message: 'الخدمة غير متاحة الآن، بياناتك محفوظة.' }), { online: true })
    expect(down.message).toBe('الخدمة غير متاحة الآن، بياناتك محفوظة.')
  })

  it('falls back to its own Arabic when the (old) server sends English', () => {
    expect(classifyAmbassadorSubmitError(response(500, { message: 'Server Error' }), { online: true }).message).toContain('خلل مؤقت')
  })

  it('403: the server\'s Arabic reason, finish the account step in another tab, data kept', () => {
    const gate = classifyAmbassadorSubmitError(
      response(403, { code: 'PASSWORD_CHANGE_REQUIRED', message: 'يجب تغيير كلمة المرور قبل المتابعة.' }),
      { online: true },
    )
    expect(gate.kind).toBe('forbidden')
    expect(gate.goToStep).toBeNull()
    expect(gate.message).toContain('يجب تغيير كلمة المرور قبل المتابعة.')
    expect(gate.message).toContain('تبويب')
    expect(gate.message).toContain('محفوظة')

    const other = classifyAmbassadorSubmitError(response(403, { message: 'Forbidden.' }), { online: true })
    expect(other.message).toContain('تبويب آخر')
  })

  it('403 suspended: says the account is suspended, points to support, never invites a resend', () => {
    const suspended = classifyAmbassadorSubmitError(response(403, { message: 'Account is suspended.' }), { online: true })
    expect(suspended.message).not.toContain('suspended')
    expect(suspended.message).toContain('موقوف')
    expect(suspended.message).toContain('الدعم')
    expect(suspended.message).not.toContain('أعد الإرسال')
  })

  it('419 after the automatic resend: refresh the page, with a note that refreshing clears the form', () => {
    const failure = classifyAmbassadorSubmitError(response(419, { message: 'CSRF token mismatch.' }), { online: true })
    expect(failure.kind).toBe('session')
    expect(failure.message).toContain('حدّث الصفحة')
    expect(failure.message).toContain('انسخ')
  })

  it('a non-HTTP error is still explained', () => {
    expect(classifyAmbassadorSubmitError(new Error('boom')).message).toContain('محفوظة')
  })
})

describe('wording helpers', () => {
  it('counts fields in Arabic', () => {
    expect(countFields(1)).toBe('حقل واحد')
    expect(countFields(2)).toBe('حقلين')
    expect(countFields(3)).toBe('3 حقول')
    expect(countFields(12)).toBe('12 حقلاً')
  })

  it('formats a wait', () => {
    expect(formatWait(20)).toBe('20 ثانية')
    expect(formatWait(60)).toBe('دقيقة')
    expect(formatWait(150)).toBe('3 دقائق')
  })

  it('names the step of a single-step error', () => {
    expect(describeFieldErrors({ university_name: 'x', faculty: 'y' })).toBe('يوجد خطأ في حقلين في خطوة «الجامعة والدراسة». صحّحه ثم أعد الإرسال.')
  })

  it('translates the e-mail DNS refusal', () => {
    expect(translateServerMessage('email', 'The email field must be a valid email address.')).toContain('نطاقه')
  })
})
