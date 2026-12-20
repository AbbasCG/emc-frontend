import type { AmbassadorApplicationFormData } from '@/api/ambassadorApplicationApi'
import { toHttpUrl } from '@/utils/safeUrl'
import { REVIEW_STEP, type AmbassadorFieldKey } from './formModel'
import { SOCIAL_FIELDS } from './normalize'

/**
 * The checks of each step, mirroring the server's rules (StoreAmbassadorApplicationRequest) so that a mistake is
 * caught on the step that shows the field, in Arabic, before anything is sent. The server checks again and has the
 * last word (e.g. that the e-mail domain really exists).
 *
 * The form is expected to be normalised first (normalizeAmbassadorForm).
 */

export type AmbassadorFieldErrors = Partial<Record<string, string>>

export const KB = 1024
export const MB = 1024 * KB

export const LIMITS = {
  fullNameMin: 2,
  fullNameMax: 100,
  shortTextMax: 100,
  universityNameMax: 150,
  studyYearMax: 30,
  studentNumberMax: 60,
  longTextMax: 2000,
  motivationMin: 50,
  contributionMin: 50,
  expectedGainMin: 20,
  urlMax: 255,
  followersMax: 100_000_000,
  attendeesMax: 1_000_000,
  weeklyHoursMin: 1,
  weeklyHoursMax: 168,
  listItemMax: 80,
  certificationsCount: 20,
  certificateFilesCount: 10,
  documentMaxBytes: 5 * MB,
  photoMaxBytes: 2 * MB,
} as const

export const DOCUMENT_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png'] as const
export const PHOTO_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'] as const
export const DOCUMENT_ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png'

const PHONE_PATTERN = /^\+?[0-9]{7,15}$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/
// The server's `regex:/^[\p{L}\p{M}\s\-\.\']+$/u`: letters (any alphabet), marks (Arabic shadda and harakat, as in
// «محمّد»), spaces, hyphen, dot, apostrophe.
const NAME_PATTERN = /^[\p{L}\p{M}\s\-.']+$/u
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const DIGITS_ONLY = /^\d+$/

export const MESSAGES = {
  required: 'هذا الحقل مطلوب.',
  full_name_required: 'الاسم الكامل مطلوب.',
  full_name_short: 'الاسم قصير جداً (حرفان على الأقل).',
  full_name_long: `الاسم أطول من المسموح (${LIMITS.fullNameMax} حرف كحد أقصى).`,
  full_name_format: 'الاسم يقبل الحروف والمسافات فقط، بدون أرقام أو رموز.',
  email_required: 'البريد الإلكتروني مطلوب.',
  email_invalid: 'البريد الإلكتروني غير صحيح. اكتبه بالشكل name@example.com.',
  phone_required: 'رقم الهاتف مطلوب.',
  phone_invalid: 'رقم الهاتف غير صالح: اكتب من 7 إلى 15 رقماً مع مفتاح الدولة، مثل +967781681290.',
  nationality: 'الجنسية مطلوبة.',
  gender: 'الجنس مطلوب.',
  country: 'الدولة مطلوبة.',
  city: 'المدينة مطلوبة.',
  date_of_birth: 'تاريخ الميلاد يجب أن يكون بعد 1950/01/01 وقبل اليوم.',
  university_name: 'اسم الجامعة مطلوب.',
  faculty: 'الكلية مطلوبة.',
  major: 'التخصص مطلوب.',
  study_year: 'السنة الدراسية مطلوبة.',
  expected_graduation_date: 'تاريخ التخرج المتوقع يجب أن يكون خلال السنوات العشر القادمة.',
  url_invalid: 'اكتب رابط الحساب كاملاً (يبدأ بـ https://) أو اسم المستخدم بالأحرف الإنجليزية فقط.',
  url_long: `الرابط أطول من المسموح (${LIMITS.urlMax} حرفاً كحد أقصى).`,
  whole_number: 'اكتب رقماً صحيحاً بدون فواصل أو كسور.',
  interests: 'اختر اهتماماً واحداً على الأقل.',
  skills: 'اختر مهارة واحدة على الأقل.',
  events_attendees_required: 'عدد الحضور مطلوب عند تنظيم فعاليات.',
  weekly_hours_required: 'الساعات الأسبوعية المتاحة مطلوبة.',
  weekly_hours_range: `أدخل رقماً صحيحاً بين ${LIMITS.weeklyHoursMin} و${LIMITS.weeklyHoursMax}.`,
  cv_required: 'السيرة الذاتية مطلوبة (ملف PDF).',
  cv_type: 'يُقبل ملف PDF فقط للسيرة الذاتية.',
  cv_size: 'حجم السيرة الذاتية يجب ألا يتجاوز 5 ميغابايت.',
  document_type: 'الصيغ المقبولة: PDF أو JPG أو PNG.',
  document_size: 'حجم الملف يجب ألا يتجاوز 5 ميغابايت.',
  photo_type: 'الصيغ المقبولة للصورة: JPG أو PNG أو WEBP.',
  photo_size: 'حجم الصورة الشخصية يجب ألا يتجاوز 2 ميغابايت.',
  certificate_files_count: `يمكن رفع ${LIMITS.certificateFilesCount} ملفات شهادات كحد أقصى.`,
  agree_terms: 'يجب الموافقة على الشروط للمتابعة.',
} as const

/**
 * The length the server measures: it strips HTML tags and folds every run of spaces/new lines into one space before
 * counting characters (not UTF-16 units), so the counter and the check agree with it.
 */
export function serverTextLength(value: string): number {
  return Array.from(value.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()).length
}

function charCount(value: string): number {
  return Array.from(value).length
}

function minText(value: string, min: number, requiredMessage: string): string | null {
  if (!value.trim()) return requiredMessage
  const length = serverTextLength(value)
  if (length < min) return `الرجاء الكتابة بتفصيل أكثر (${min} حرفاً على الأقل؛ كتبت ${length}).`
  if (length > LIMITS.longTextMax) return `النص أطول من المسموح (${LIMITS.longTextMax} حرف كحد أقصى).`

  return null
}

function maxText(value: string, max: number): string | null {
  return charCount(value.trim()) > max ? `النص أطول من المسموح (${max} حرفاً كحد أقصى).` : null
}

function wholeNumber(value: string, min: number, max: number): string | null {
  if (!DIGITS_ONLY.test(value)) return MESSAGES.whole_number
  const n = Number(value)
  if (n < min || n > max) return `أدخل رقماً بين ${min} و${max.toLocaleString('en-US')}.`

  return null
}

function isoToday(now: Date): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')

  return `${y}-${m}-${d}`
}

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf('.')

  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : ''
}

function documentProblem(file: File, extensions: readonly string[], maxBytes: number, typeMessage: string, sizeMessage: string): string | null {
  if (!extensions.includes(fileExtension(file.name))) return typeMessage
  if (file.size > maxBytes) return sizeMessage

  return null
}

function setIf(errors: AmbassadorFieldErrors, key: AmbassadorFieldKey, message: string | null): void {
  if (message) errors[key] = message
}

export function validateAmbassadorStep(
  step: number,
  form: AmbassadorApplicationFormData,
  now: Date = new Date(),
): AmbassadorFieldErrors {
  const err: AmbassadorFieldErrors = {}

  if (step === 1) {
    const name = form.full_name.trim()
    if (!name) err.full_name = MESSAGES.full_name_required
    else if (charCount(name) < LIMITS.fullNameMin) err.full_name = MESSAGES.full_name_short
    else if (charCount(name) > LIMITS.fullNameMax) err.full_name = MESSAGES.full_name_long
    else if (!NAME_PATTERN.test(name)) err.full_name = MESSAGES.full_name_format

    const email = form.email.trim()
    if (!email) err.email = MESSAGES.email_required
    else if (!EMAIL_PATTERN.test(email) || email.length > 255) err.email = MESSAGES.email_invalid

    const phone = form.mobile_phone.trim()
    if (!phone) err.mobile_phone = MESSAGES.phone_required
    else if (!PHONE_PATTERN.test(phone)) err.mobile_phone = MESSAGES.phone_invalid

    if (!form.nationality.trim()) err.nationality = MESSAGES.nationality
    else setIf(err, 'nationality', maxText(form.nationality, LIMITS.shortTextMax))
    if (!form.gender) err.gender = MESSAGES.gender
    if (!form.country.trim()) err.country = MESSAGES.country
    if (!form.city.trim()) err.city = MESSAGES.city
    else setIf(err, 'city', maxText(form.city, LIMITS.shortTextMax))

    const dob = form.date_of_birth.trim()
    if (dob && (!DATE_PATTERN.test(dob) || dob <= '1950-01-01' || dob >= isoToday(now))) {
      err.date_of_birth = MESSAGES.date_of_birth
    }
  }

  if (step === 2) {
    if (!form.university_name.trim()) err.university_name = MESSAGES.university_name
    else setIf(err, 'university_name', maxText(form.university_name, LIMITS.universityNameMax))
    if (!form.faculty.trim()) err.faculty = MESSAGES.faculty
    else setIf(err, 'faculty', maxText(form.faculty, LIMITS.shortTextMax))
    if (!form.major.trim()) err.major = MESSAGES.major
    else setIf(err, 'major', maxText(form.major, LIMITS.shortTextMax))
    if (!form.study_year) err.study_year = MESSAGES.study_year
    setIf(err, 'student_number', maxText(form.student_number, LIMITS.studentNumberMax))

    const grad = form.expected_graduation_date.trim()
    if (grad) {
      const limit = new Date(now)
      limit.setFullYear(limit.getFullYear() + 10)
      if (!DATE_PATTERN.test(grad) || grad >= isoToday(limit)) err.expected_graduation_date = MESSAGES.expected_graduation_date
    }
  }

  if (step === 3) {
    setIf(err, 'motivation_why', minText(form.motivation_why, LIMITS.motivationMin, MESSAGES.required))
    setIf(err, 'contribution_what', minText(form.contribution_what, LIMITS.contributionMin, MESSAGES.required))
    setIf(err, 'expected_gain', minText(form.expected_gain, LIMITS.expectedGainMin, MESSAGES.required))
    for (const key of ['biggest_achievement', 'biggest_challenge'] as const) {
      if (serverTextLength(form[key]) > LIMITS.longTextMax) err[key] = `النص أطول من المسموح (${LIMITS.longTextMax} حرف كحد أقصى).`
    }

    for (const key of [...SOCIAL_FIELDS, 'website_url'] as const) {
      const value = form[key].trim()
      if (!value) continue
      if (value.length > LIMITS.urlMax) err[key] = MESSAGES.url_long
      else if (!/^https?:\/\//i.test(value) || toHttpUrl(value) === null) err[key] = MESSAGES.url_invalid
    }

    const followers = form.followers_count.trim()
    if (followers) setIf(err, 'followers_count', wholeNumber(followers, 0, LIMITS.followersMax))
  }

  if (step === 4 && form.interests.length === 0) err.interests = MESSAGES.interests

  if (step === 5 && form.skills.length === 0) err.skills = MESSAGES.skills

  if (step === 6) {
    const attendees = form.events_attendees_count.trim()
    if (form.has_organized_events && !attendees) err.events_attendees_count = MESSAGES.events_attendees_required
    else if (attendees) setIf(err, 'events_attendees_count', wholeNumber(attendees, 0, LIMITS.attendeesMax))
  }

  if (step === 7) {
    const hours = form.weekly_hours_available.trim()
    if (!hours) err.weekly_hours_available = MESSAGES.weekly_hours_required
    else if (!DIGITS_ONLY.test(hours) || Number(hours) < LIMITS.weeklyHoursMin || Number(hours) > LIMITS.weeklyHoursMax) {
      err.weekly_hours_available = MESSAGES.weekly_hours_range
    }
  }

  if (step === 9) {
    const lines = form.certifications.map((c) => c.trim()).filter(Boolean)
    if (lines.length > LIMITS.certificationsCount) {
      err.certifications = `يمكن إضافة ${LIMITS.certificationsCount} شهادة كحد أقصى (أضفت ${lines.length}).`
    } else {
      const longLine = lines.findIndex((line) => charCount(line) > LIMITS.listItemMax)
      if (longLine >= 0) err.certifications = `السطر ${longLine + 1} أطول من المسموح (${LIMITS.listItemMax} حرفاً كحد أقصى لكل شهادة).`
    }

    if (form.certificate_files.length > LIMITS.certificateFilesCount) {
      err.certificate_files = MESSAGES.certificate_files_count
    } else {
      for (const file of form.certificate_files) {
        const problem = documentProblem(file, DOCUMENT_EXTENSIONS, LIMITS.documentMaxBytes, MESSAGES.document_type, MESSAGES.document_size)
        if (problem) {
          err.certificate_files = `الملف «${file.name}»: ${problem}`
          break
        }
      }
    }
  }

  if (step === 10) {
    if (!form.cv_file) err.cv_file = MESSAGES.cv_required
    else setIf(err, 'cv_file', documentProblem(form.cv_file, ['pdf'], LIMITS.documentMaxBytes, MESSAGES.cv_type, MESSAGES.cv_size))
    if (form.student_id_file) {
      setIf(err, 'student_id_file', documentProblem(form.student_id_file, DOCUMENT_EXTENSIONS, LIMITS.documentMaxBytes, MESSAGES.document_type, MESSAGES.document_size))
    }
    if (form.photo_file) {
      setIf(err, 'photo_file', documentProblem(form.photo_file, PHOTO_EXTENSIONS, LIMITS.photoMaxBytes, MESSAGES.photo_type, MESSAGES.photo_size))
    }
  }

  if (step === REVIEW_STEP && !form.agree_terms) err.agree_terms = MESSAGES.agree_terms

  return err
}

/** Every step at once, for the last check before sending. */
export function validateAmbassadorForm(form: AmbassadorApplicationFormData, now: Date = new Date()): AmbassadorFieldErrors {
  const all: AmbassadorFieldErrors = {}
  for (let step = 1; step <= REVIEW_STEP; step++) Object.assign(all, validateAmbassadorStep(step, form, now))

  return all
}

/** The total size of everything attached, to explain a refused upload. */
export function attachedBytes(form: AmbassadorApplicationFormData): number {
  const files = [form.cv_file, form.student_id_file, form.photo_file, ...form.certificate_files]

  return files.reduce((sum, f) => sum + (f?.size ?? 0), 0)
}
