import { describe, expect, it } from 'vitest'
import { defaultAmbassadorForm, type AmbassadorApplicationFormData } from '@/api/ambassadorApplicationApi'
import { FIELD_STEP, stepOfField, stepsWithErrors, fieldLabel, UNKNOWN_FIELD_LABEL } from '@/lib/ambassadorApply/formModel'
import { normalizeAmbassadorForm } from '@/lib/ambassadorApply/normalize'
import {
  MESSAGES,
  serverTextLength,
  validateAmbassadorForm,
  validateAmbassadorStep,
} from '@/lib/ambassadorApply/validation'

const NOW = new Date(2026, 11, 20, 12, 0, 0)
const LONG = 'أرغب في الانضمام إلى برنامج السفراء لأنني أؤمن بأهمية التحول الرقمي في جامعتي ومجتمعي.'

function validForm(over: Partial<AmbassadorApplicationFormData> = {}): AmbassadorApplicationFormData {
  return {
    ...defaultAmbassadorForm,
    full_name: 'سارة محمد',
    email: 'sara@example.com',
    mobile_phone: '+967781681290',
    nationality: 'يمنية',
    gender: 'female',
    country: 'اليمن',
    city: 'صنعاء',
    university_name: 'جامعة صنعاء',
    faculty: 'الحاسب',
    major: 'علوم الحاسب',
    study_year: 'السنة الثالثة',
    motivation_why: LONG,
    contribution_what: LONG,
    expected_gain: 'مهارات وخبرات وعلاقات جديدة',
    interests: ['الذكاء الاصطناعي'],
    skills: ['Python'],
    weekly_hours_available: '5',
    cv_file: new File(['%PDF-1.4'], 'cv.pdf', { type: 'application/pdf' }),
    agree_terms: true,
    ...over,
  }
}

function sized(name: string, bytes: number, type = ''): File {
  const file = new File(['x'], name, { type })
  Object.defineProperty(file, 'size', { value: bytes })
  return file
}

describe('the field → step map', () => {
  it('covers every key the form sends and every step 1..11', () => {
    for (const key of Object.keys(defaultAmbassadorForm)) {
      expect(FIELD_STEP[key as keyof AmbassadorApplicationFormData], key).toBeGreaterThanOrEqual(1)
    }
    expect(new Set(Object.values(FIELD_STEP))).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]))
  })

  it('maps server keys, dotted keys and unknown keys to a step', () => {
    expect(stepOfField('mobile_phone')).toBe(1)
    expect(stepOfField('expected_graduation_date')).toBe(2)
    expect(stepOfField('social_linkedin')).toBe(3)
    expect(stepOfField('website_url')).toBe(3)
    expect(stepOfField('interests.0')).toBe(4)
    expect(stepOfField('events_attendees_count')).toBe(6)
    expect(stepOfField('certificate_files.3')).toBe(9)
    expect(stepOfField('cv_file')).toBe(10)
    expect(stepOfField('student_id_file')).toBe(10)
    expect(stepOfField('photo_file')).toBe(10)
    expect(stepOfField('agree_terms')).toBe(11)
    expect(stepOfField('something_new')).toBe(11)
    expect(fieldLabel('something_new')).toBe(UNKNOWN_FIELD_LABEL)
    expect(fieldLabel('certificate_files.3')).toBe('ملفات الشهادات')
    expect(stepsWithErrors({ cv_file: 'x', full_name: 'y', interests: undefined })).toEqual([1, 10])
  })
})

describe('validateAmbassadorStep mirrors the server rules', () => {
  it('a complete form passes every step', () => {
    expect(validateAmbassadorForm(validForm(), NOW)).toEqual({})
  })

  it('step 1: phone with spaces is refused before normalising and accepted after', () => {
    const raw = validForm({ mobile_phone: '+967 781681290' })
    expect(validateAmbassadorStep(1, raw, NOW).mobile_phone).toBe(MESSAGES.phone_invalid)
    expect(validateAmbassadorStep(1, normalizeAmbassadorForm(raw), NOW).mobile_phone).toBeUndefined()
    expect(validateAmbassadorStep(1, validForm({ mobile_phone: '+12345' }), NOW).mobile_phone).toBe(MESSAGES.phone_invalid)
  })

  it('step 1: name letters and marks only (any alphabet), at least 2', () => {
    expect(validateAmbassadorStep(1, validForm({ full_name: "O'Neil-Smith Jr." }), NOW).full_name).toBeUndefined()
    expect(validateAmbassadorStep(1, validForm({ full_name: 'سارة 2' }), NOW).full_name).toBe(MESSAGES.full_name_format)
    // Arabic marks (shadda, harakat) are accepted, as on the server
    expect(validateAmbassadorStep(1, validForm({ full_name: 'محمّد عليّ' }), NOW).full_name).toBeUndefined()
    expect(validateAmbassadorStep(1, validForm({ full_name: 'مُحَمَّد' }), NOW).full_name).toBeUndefined()
    expect(validateAmbassadorStep(1, validForm({ full_name: 'سارة@' }), NOW).full_name).toBe(MESSAGES.full_name_format)
    expect(validateAmbassadorStep(1, validForm({ full_name: 'س' }), NOW).full_name).toBe(MESSAGES.full_name_short)
  })

  it('step 1: e-mail shape and birth date range', () => {
    expect(validateAmbassadorStep(1, validForm({ email: 'sara@example' }), NOW).email).toBe(MESSAGES.email_invalid)
    expect(validateAmbassadorStep(1, validForm({ date_of_birth: '1949-05-01' }), NOW).date_of_birth).toBe(MESSAGES.date_of_birth)
    expect(validateAmbassadorStep(1, validForm({ date_of_birth: '2026-12-20' }), NOW).date_of_birth).toBe(MESSAGES.date_of_birth)
    expect(validateAmbassadorStep(1, validForm({ date_of_birth: '2004-02-29' }), NOW).date_of_birth).toBeUndefined()
  })

  it('step 2: graduation within ten years', () => {
    expect(validateAmbassadorStep(2, validForm({ expected_graduation_date: '2036-12-20' }), NOW).expected_graduation_date)
      .toBe(MESSAGES.expected_graduation_date)
    expect(validateAmbassadorStep(2, validForm({ expected_graduation_date: '2028-06-30' }), NOW).expected_graduation_date)
      .toBeUndefined()
  })

  it('step 3: lengths counted the way the server counts (spaces folded)', () => {
    const padded = `${'كلمة '.repeat(5)}${'\n'.repeat(40)}`
    expect(padded.length).toBeGreaterThanOrEqual(50)
    expect(serverTextLength(padded)).toBeLessThan(50)
    expect(validateAmbassadorStep(3, validForm({ motivation_why: padded }), NOW).motivation_why).toContain('50')
  })

  it('step 3: social accounts must be full addresses once normalised', () => {
    const raw = validForm({ social_instagram: '@sara', social_linkedin: 'linkedin.com/in/sara', social_tiktok: 'سارة' })
    const errs = validateAmbassadorStep(3, normalizeAmbassadorForm(raw), NOW)
    expect(errs.social_instagram).toBeUndefined()
    expect(errs.social_linkedin).toBeUndefined()
    expect(errs.social_tiktok).toBe(MESSAGES.url_invalid)
    expect(validateAmbassadorStep(3, raw, NOW).social_instagram).toBe(MESSAGES.url_invalid)
  })

  it('step 6 and 7: numbers', () => {
    expect(validateAmbassadorStep(6, validForm({ has_organized_events: true }), NOW).events_attendees_count)
      .toBe(MESSAGES.events_attendees_required)
    expect(validateAmbassadorStep(6, validForm({ has_organized_events: true, events_attendees_count: '1.5' }), NOW).events_attendees_count)
      .toBe(MESSAGES.whole_number)
    expect(validateAmbassadorStep(7, validForm({ weekly_hours_available: '169' }), NOW).weekly_hours_available)
      .toBe(MESSAGES.weekly_hours_range)
  })

  it('step 9: certification lines and files', () => {
    expect(validateAmbassadorStep(9, validForm({ certifications: ['x'.repeat(81)] }), NOW).certifications).toContain('80')
    const tooMany = Array.from({ length: 11 }, (_, i) => sized(`c${i}.pdf`, 10))
    expect(validateAmbassadorStep(9, validForm({ certificate_files: tooMany }), NOW).certificate_files).toBe(MESSAGES.certificate_files_count)
    expect(validateAmbassadorStep(9, validForm({ certificate_files: [sized('c.heic', 10)] }), NOW).certificate_files).toContain(MESSAGES.document_type)
    expect(validateAmbassadorStep(9, validForm({ certificate_files: [sized('c.pdf', 6 * 1024 * 1024)] }), NOW).certificate_files).toContain(MESSAGES.document_size)
  })

  it('step 10: files by type and size', () => {
    expect(validateAmbassadorStep(10, validForm({ cv_file: null }), NOW).cv_file).toBe(MESSAGES.cv_required)
    expect(validateAmbassadorStep(10, validForm({ cv_file: sized('cv.docx', 10) }), NOW).cv_file).toBe(MESSAGES.cv_type)
    expect(validateAmbassadorStep(10, validForm({ student_id_file: sized('id.webp', 10) }), NOW).student_id_file).toBe(MESSAGES.document_type)
    expect(validateAmbassadorStep(10, validForm({ photo_file: sized('me.png', 3 * 1024 * 1024) }), NOW).photo_file).toBe(MESSAGES.photo_size)
  })

  it('step 11: consent', () => {
    expect(validateAmbassadorStep(11, validForm({ agree_terms: false }), NOW).agree_terms).toBe(MESSAGES.agree_terms)
  })
})
