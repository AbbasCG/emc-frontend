import type { AmbassadorApplicationFormData } from '@/api/ambassadorApplicationApi'

/**
 * The ambassador application form as one model: which of the 11 steps shows each field, and the Arabic label a person
 * reads for it. Every key the server can answer about (StoreAmbassadorApplicationRequest) is here, so a server error is
 * never dropped: it is shown on the step that holds the field, and an unknown key lands on the review step.
 */

export type AmbassadorFieldKey = keyof AmbassadorApplicationFormData

export const REVIEW_STEP = 11

export const STEP_LABEL: Readonly<Record<number, string>> = {
  1: 'البيانات الشخصية',
  2: 'الجامعة والدراسة',
  3: 'دوافع الانضمام',
  4: 'الاهتمامات',
  5: 'المهارات',
  6: 'القيادة والمبادرة',
  7: 'التوفر والإمكانات',
  8: 'الخبرة التطوعية',
  9: 'الشهادات',
  10: 'المستندات',
  11: 'المراجعة والإرسال',
}

/** Not form fields, but keys the page or the server may report: the whole upload, the saved-draft token. */
export const FILES_TOTAL_KEY = 'files_total'

export const FIELD_STEP: Readonly<Record<AmbassadorFieldKey, number>> = {
  full_name: 1,
  email: 1,
  mobile_phone: 1,
  nationality: 1,
  gender: 1,
  date_of_birth: 1,
  country: 1,
  city: 1,

  university_name: 2,
  university_type: 2,
  faculty: 2,
  major: 2,
  study_year: 2,
  student_number: 2,
  student_status: 2,
  expected_graduation_date: 2,

  motivation_why: 3,
  contribution_what: 3,
  expected_gain: 3,
  biggest_achievement: 3,
  biggest_challenge: 3,
  has_volunteer_experience: 3,
  has_event_organization_experience: 3,
  has_teaching_experience: 3,
  has_student_club_involvement: 3,
  social_instagram: 3,
  social_linkedin: 3,
  social_facebook: 3,
  social_tiktok: 3,
  social_github: 3,
  website_url: 3,
  followers_count: 3,

  interests: 4,
  skills: 5,

  has_led_team: 6,
  has_organized_events: 6,
  events_attendees_count: 6,
  has_represented_university: 6,

  weekly_hours_available: 7,
  can_attend_university_events: 7,
  can_represent_emc_outside: 7,
  can_travel: 7,
  owns_laptop: 7,
  has_stable_internet: 7,
  can_attend_weekly_meetings: 7,

  volunteer_experience_types: 8,

  certifications: 9,
  certificate_files: 9,

  cv_file: 10,
  student_id_file: 10,
  photo_file: 10,

  agree_terms: 11,
}

const EXTRA_STEP: Readonly<Record<string, number>> = {
  [FILES_TOTAL_KEY]: 10,
  draft_token: 11,
}

export const FIELD_LABEL: Readonly<Record<string, string>> = {
  full_name: 'الاسم الكامل',
  email: 'البريد الإلكتروني',
  mobile_phone: 'رقم الهاتف',
  nationality: 'الجنسية',
  gender: 'الجنس',
  date_of_birth: 'تاريخ الميلاد',
  country: 'الدولة',
  city: 'المدينة',

  university_name: 'اسم الجامعة',
  university_type: 'نوع الجامعة',
  faculty: 'الكلية',
  major: 'التخصص',
  study_year: 'السنة الدراسية',
  student_number: 'الرقم الجامعي',
  student_status: 'حالة الطالب',
  expected_graduation_date: 'التخرج المتوقع',

  motivation_why: 'لماذا تريد أن تكون سفيراً',
  contribution_what: 'ما الذي ستضيفه كسفير',
  expected_gain: 'ما تتوقع اكتسابه',
  biggest_achievement: 'أكبر إنجاز',
  biggest_challenge: 'أكبر تحدٍّ',
  has_volunteer_experience: 'العمل التطوعي السابق',
  has_event_organization_experience: 'تنظيم الفعاليات سابقاً',
  has_teaching_experience: 'التدريس أو الإرشاد',
  has_student_club_involvement: 'الأندية الطلابية',
  social_instagram: 'إنستغرام',
  social_linkedin: 'لينكد إن',
  social_facebook: 'فيسبوك',
  social_tiktok: 'تيك توك',
  social_github: 'غيت هاب',
  website_url: 'الموقع الشخصي',
  followers_count: 'عدد المتابعين',

  interests: 'مجالات الاهتمام',
  skills: 'المهارات',

  has_led_team: 'قيادة فريق',
  has_organized_events: 'تنظيم فعاليات جماهيرية',
  events_attendees_count: 'عدد الحضور في أكبر فعالية',
  has_represented_university: 'تمثيل الجامعة',

  weekly_hours_available: 'الساعات الأسبوعية المتاحة',
  can_attend_university_events: 'حضور فعاليات الجامعة',
  can_represent_emc_outside: 'تمثيل EMC خارجياً',
  can_travel: 'السفر',
  owns_laptop: 'امتلاك حاسب محمول',
  has_stable_internet: 'الاتصال بالإنترنت',
  can_attend_weekly_meetings: 'الاجتماعات الأسبوعية',

  volunteer_experience_types: 'أنواع الخبرة التطوعية',

  certifications: 'الشهادات والدورات',
  certificate_files: 'ملفات الشهادات',

  cv_file: 'السيرة الذاتية',
  student_id_file: 'بطاقة الطالب الجامعي',
  photo_file: 'الصورة الشخصية',
  [FILES_TOTAL_KEY]: 'المرفقات',

  agree_terms: 'الموافقة على الشروط',
  draft_token: 'المسودة المحفوظة',
}

export const UNKNOWN_FIELD_LABEL = 'بيانات أخرى في الطلب'

/** `interests.0` / `certificate_files[2]` → `interests` / `certificate_files`. */
export function baseFieldKey(key: string): string {
  return key.split('.')[0].replace(/\[\d*\]$/, '')
}

export function isFormField(key: string): key is AmbassadorFieldKey {
  return Object.prototype.hasOwnProperty.call(FIELD_STEP, key)
}

/** The step that shows the field; a key the form does not know goes to the review step, where it is still listed. */
export function stepOfField(key: string): number {
  const base = baseFieldKey(key)
  if (isFormField(base)) return FIELD_STEP[base]

  return EXTRA_STEP[base] ?? REVIEW_STEP
}

export function fieldLabel(key: string): string {
  return FIELD_LABEL[baseFieldKey(key)] ?? UNKNOWN_FIELD_LABEL
}

/** The steps that hold at least one of the keys, in order. */
export function stepsWithErrors(errors: Readonly<Record<string, string | undefined>>): number[] {
  const steps = new Set<number>()
  for (const [key, message] of Object.entries(errors)) {
    if (message) steps.add(stepOfField(key))
  }

  return [...steps].sort((a, b) => a - b)
}

/** The keys (with a message) the given step shows, in the order they were reported. */
export function errorKeysOnStep(errors: Readonly<Record<string, string | undefined>>, step: number): string[] {
  return Object.keys(errors).filter((key) => errors[key] && stepOfField(key) === step)
}
