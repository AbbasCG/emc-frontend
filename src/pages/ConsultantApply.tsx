
import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { motion } from 'framer-motion'
import {
  BadgeCheck,
  Briefcase,
  CalendarClock,
  Compass,
  FileUp,
  MessageSquareQuote,
  Send,
  X,
} from 'lucide-react'
import axios from 'axios'
import { useTranslation } from 'react-i18next'
import PageHeader from '@/components/PageHeader'
import PublicSeo from '@/components/public/PublicSeo'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { submitConsultantApplication } from '@/api/consultantApi'
import {
  ADVISABLE_DEPARTMENTS,
  MULTI_DEPARTMENT_OPTION,
} from '@/data/departmentsGuide'

const SPECIALTIES = [
  { value: 'الذكاء الاصطناعي والبيانات', key: 'ai' },
  { value: 'التعليم والمناهج', key: 'education' },
  { value: 'ريادة الأعمال والإدارة', key: 'business' },
  { value: 'الإعلام والتسويق', key: 'media' },
  { value: 'المالية والحوكمة', key: 'finance' },
  { value: 'التقنية والمنصات', key: 'technology' },
  { value: 'الموارد البشرية والتطوير', key: 'hr' },
  { value: 'الشراكات والعلاقات', key: 'partnerships' },
  { value: 'أخرى', key: 'other' },
] as const

const DEPARTMENT_CHOICES = [
  ...ADVISABLE_DEPARTMENTS,
  MULTI_DEPARTMENT_OPTION,
]

const DEPARTMENT_KEYS: Record<string, string> = {
  'الإدارة العليا': 'executive',
  'إدارة الاستراتيجية والتخطيط المؤسسي': 'strategy',
  'إدارة البرامج والمسارات': 'programs',
  'إدارة العمليات والتشغيل': 'operations',
  'الإدارة المالية': 'finance',
  'إدارة الصحة النفسية والوعي': 'wellbeing',
  'الإدارة التقنية والفنية': 'technology',
  'إدارة الجودة والحوكمة': 'quality',
  'إدارة الشراكات والعلاقات': 'partnerships',
  'إدارة الموارد البشرية والشؤون القانونية': 'hrLegal',
  'إدارة الإعلام والتسويق': 'media',
  'إدارة الذكاء الاصطناعي والتحول الرقمي': 'ai',
  'إدارة سفراء التحول الرقمي': 'ambassadors',
  'عدة إدارات / حسب الحاجة': 'multiple',
}

const MAX_CV_MB = 5

const inputClass =
  'w-full rounded-xl border border-line bg-white px-4 py-3 text-sm font-semibold text-deepBlue outline-none transition-colors placeholder:text-ink-300 focus:border-customBlue focus:ring-2 focus:ring-customBlue/20'

const ROLE_MODEL = [
  { icon: CalendarClock, key: 'weekly' },
  { icon: MessageSquareQuote, key: 'guidance' },
  { icon: Briefcase, key: 'advisory' },
] as const

export default function ConsultantApply() {
const { t, i18n } = useTranslation()

console.log('ConsultantApply language:', i18n.language)
console.log('ConsultantApply resolvedLanguage:', i18n.resolvedLanguage)
console.log('ConsultantApply pageTitle:', t('consultantApply.pageTitle'))
console.log('ConsultantApply intro:', t('consultantApply.intro.title'))
console.log('Arabic test:', 'اختبار اللغة العربية')
console.log(
  'Raw Arabic consultantApply:',
  i18n.getResource('ar', 'translation', 'consultantApply')
)

console.log(
  'Raw Arabic pageTitle:',
  i18n.getResource('ar', 'translation', 'consultantApply.pageTitle')
)

console.log(
  'Current namespace:',
  i18n.options.defaultNS
)
  const language = (
    ['ar', 'en', 'nl'].includes(
      i18n.resolvedLanguage?.split('-')[0] ?? '',
    )
      ? i18n.resolvedLanguage?.split('-')[0]
      : 'ar'
  ) as 'ar' | 'en' | 'nl'

  const isRTL = language === 'ar'

  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    country: '',
    city: '',
    specialty: SPECIALTIES[0].value,
    desired_department: '',
    years_experience: '',
    linkedin_url: '',
    motivation: '',
    availability: '',
    agree_terms: false,
  })

  const [cvFile, setCvFile] = useState<File | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function set<K extends keyof typeof form>(
    key: K,
    value: (typeof form)[K],
  ) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  function departmentTitle(name: string) {
    const key = DEPARTMENT_KEYS[name]
    return key
      ? t(`consultantApply.departments.${key}.title`)
      : name
  }

  function departmentDescription(name: string, fallback: string) {
    const key = DEPARTMENT_KEYS[name]
    return key
      ? t(`consultantApply.departments.${key}.description`)
      : fallback
  }

  function pickCv(file: File | null) {
    if (file && file.size > MAX_CV_MB * 1024 * 1024) {
      setError(t('consultantApply.errors.fileTooLarge', { size: MAX_CV_MB }))
      return
    }

    setError(null)
    setCvFile(file)
  }

  function chooseDepartment(name: string) {
    set('desired_department', name)
    formRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)

    if (!form.agree_terms) {
      setError(t('consultantApply.errors.termsRequired'))
      return
    }

    setSubmitting(true)

    try {
      await submitConsultantApplication({
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || undefined,
        country: form.country.trim() || undefined,
        city: form.city.trim() || undefined,

        // نحافظ على القيم الرسمية الأصلية التي يتوقعها الخادم.
        specialty: form.specialty,
        desired_department: form.desired_department || undefined,

        years_experience: form.years_experience
          ? Number(form.years_experience)
          : undefined,
        linkedin_url: form.linkedin_url.trim() || undefined,
        motivation: form.motivation.trim(),
        availability: form.availability.trim() || undefined,
        cv_file: cvFile,
        agree_terms: true,
      })

      setSubmitted(true)
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 422) {
        const errors = (
          err.response.data as { errors?: Record<string, string[]> }
        ).errors

        setError(
          Object.values(errors ?? {})[0]?.[0] ??
            t('consultantApply.errors.validation'),
        )
      } else {
        setError(t('consultantApply.errors.submitFailed'))
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="bg-paper pt-20" dir={isRTL ? 'rtl' : 'ltr'}>
      <PublicSeo
        title={t('consultantApply.seo.title')}
        description={t('consultantApply.seo.description')}
        path="/consultants"
      />

      <PageHeader
        title={t('consultantApply.pageTitle')}
        breadcrumbs={[
          { label: t('nav.home'), href: '/' },
          { label: t('consultantApply.pageTitle') },
        ]}
      />

      {/* 1. ما هو المستشار؟ */}
      <section className="mx-auto max-w-5xl px-4 pt-14 sm:px-6">
        <div className="max-w-3xl">
          <h2 className="emc-title-arc font-display text-2xl font-black tracking-tight text-deepBlue sm:text-3xl">
            {t('consultantApply.intro.title')}
          </h2>

          <p className="mt-5 text-sm leading-8 text-ink-500 sm:text-base">
            {t('consultantApply.intro.description')}{' '}
            <span className="font-black text-deepBlue">
              {t('consultantApply.intro.highlight')}
            </span>
            {t('consultantApply.intro.continuation')}
          </p>
        </div>

        <div className="mt-9 grid gap-6 sm:grid-cols-3">
          {ROLE_MODEL.map(({ icon: Icon, key }) => (
            <div
              key={key}
              className="border-t-2 border-customBlue/70 pt-4"
            >
              <Icon size={20} className="text-customBlue" aria-hidden />
              <h3 className="mt-3 font-display text-base font-black text-deepBlue">
                {t(`consultantApply.roleModel.${key}.title`)}
              </h3>
              <p className="mt-2 text-[13px] leading-7 text-ink-400">
                {t(`consultantApply.roleModel.${key}.description`)}
              </p>
            </div>
          ))}
        </div>
      </section>

      <div className="emc-hairline mx-auto mt-14 max-w-5xl" aria-hidden />

      {/* 2. الإدارات */}
      <section className="mx-auto max-w-5xl px-4 pt-12 sm:px-6">
        <h2 className="emc-title-arc font-display text-2xl font-black tracking-tight text-deepBlue">
          {t('consultantApply.departments.title')}
        </h2>

        <p className="mt-4 max-w-2xl text-sm leading-7 text-ink-400">
          {t('consultantApply.departments.description')}
        </p>

        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {DEPARTMENT_CHOICES.map(({ name, desc, icon: Icon }) => {
            const selected = form.desired_department === name

            return (
              <button
                key={name}
                type="button"
                onClick={() => chooseDepartment(name)}
                aria-pressed={selected}
                className={`group rounded-2xl border p-5 text-start transition-colors duration-200 ${
                  selected
                    ? 'border-customBlue bg-sky/40'
                    : 'border-line bg-white hover:border-customBlue/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <Icon
                    size={19}
                    className={
                      selected
                        ? 'text-customBlue'
                        : 'text-ink-400 transition-colors group-hover:text-customBlue'
                    }
                    aria-hidden
                  />

                  {selected && (
                    <BadgeCheck
                      size={17}
                      className="text-customBlue"
                      aria-hidden
                    />
                  )}
                </div>

                <h3 className="mt-3 font-display text-[15px] font-black leading-snug text-deepBlue">
                  {departmentTitle(name)}
                </h3>

                <p className="mt-2 text-xs leading-6 text-ink-400">
                  {departmentDescription(name, desc)}
                </p>

                <span
                  className={`emc-cta-line mt-3 inline-flex text-[11px] ${
                    selected ? 'after:scale-x-100' : ''
                  }`}
                >
                  {selected
                    ? t('consultantApply.departments.selected')
                    : t('consultantApply.departments.choose')}
                  <ArrowLeftIcon size={12} />
                </span>
              </button>
            )
          })}
        </div>
      </section>

      <div className="emc-hairline mx-auto mt-14 max-w-5xl" aria-hidden />

      {/* 3. النموذج */}
      <section className="mx-auto max-w-5xl px-4 py-14 sm:px-6">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <h2 className="emc-title-arc font-display text-2xl font-black tracking-tight text-deepBlue">
              {t('consultantApply.formIntro.title')}
            </h2>

            <p className="mt-5 text-sm leading-7 text-ink-400">
              {t('consultantApply.formIntro.description')}
            </p>

            <ul className="mt-8 space-y-5">
              {[
                { icon: Compass, key: 'guidance' },
                { icon: CalendarClock, key: 'meeting' },
                { icon: BadgeCheck, key: 'membership' },
              ].map(({ icon: Icon, key }) => (
                <li key={key} className="flex items-start gap-3">
                  <Icon
                    size={18}
                    className="mt-0.5 shrink-0 text-customBlue"
                    aria-hidden
                  />
                  <span className="text-sm font-semibold leading-6 text-ink-600">
                    {t(`consultantApply.formIntro.benefits.${key}`)}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {submitted ? (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl border border-line bg-white p-10 text-center"
            >
              <BadgeCheck
                size={40}
                className="mx-auto text-success"
                aria-hidden
              />

              <h3 className="mt-5 font-display text-xl font-black text-deepBlue">
                {t('consultantApply.success.title')}
              </h3>

              <p className="mx-auto mt-3 max-w-sm text-sm leading-7 text-ink-400">
                {t('consultantApply.success.description')}
              </p>

              <Link to="/" className="emc-cta-line mt-7 inline-flex text-sm">
                {t('consultantApply.success.home')}
                <ArrowLeftIcon size={14} />
              </Link>
            </motion.div>
          ) : (
            <form
              ref={formRef}
              onSubmit={(e) => void handleSubmit(e)}
              className="grid scroll-mt-28 gap-4 rounded-2xl border border-line bg-white p-6 sm:p-8"
              noValidate
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-xs font-black text-ink-500">
                  {t('consultantApply.fields.fullName')}
                  <input
                    required
                    value={form.full_name}
                    onChange={(e) => set('full_name', e.target.value)}
                    className={inputClass}
                  />
                </label>

                <label className="grid gap-1.5 text-xs font-black text-ink-500">
                  {t('consultantApply.fields.email')}
                  <input
                    required
                    type="email"
                    dir="ltr"
                    value={form.email}
                    onChange={(e) => set('email', e.target.value)}
                    className={inputClass}
                  />
                </label>

                <label className="grid gap-1.5 text-xs font-black text-ink-500">
                  {t('consultantApply.fields.phone')}
                  <input
                    dir="ltr"
                    value={form.phone}
                    onChange={(e) => set('phone', e.target.value)}
                    className={inputClass}
                  />
                </label>

                <label className="grid gap-1.5 text-xs font-black text-ink-500">
                  {t('consultantApply.fields.country')}
                  <input
                    value={form.country}
                    onChange={(e) => set('country', e.target.value)}
                    className={inputClass}
                  />
                </label>

                <label className="grid gap-1.5 text-xs font-black text-ink-500">
                  {t('consultantApply.fields.specialty')}
                  <select
                    value={form.specialty}
                    onChange={(e) => set('specialty', e.target.value)}
                    className={inputClass}
                  >
                    {SPECIALTIES.map((specialty) => (
                      <option
                        key={specialty.key}
                        value={specialty.value}
                      >
                        {t(`consultantApply.specialties.${specialty.key}`)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="grid gap-1.5 text-xs font-black text-ink-500">
                  {t('consultantApply.fields.experience')}
                  <input
                    type="number"
                    min={0}
                    max={60}
                    dir="ltr"
                    value={form.years_experience}
                    onChange={(e) => set('years_experience', e.target.value)}
                    className={inputClass}
                  />
                </label>
              </div>

              <label className="grid gap-1.5 text-xs font-black text-ink-500">
                {t('consultantApply.fields.desiredDepartment')}
                <select
                  value={form.desired_department}
                  onChange={(e) => set('desired_department', e.target.value)}
                  className={inputClass}
                >
                  <option value="">
                    {t('consultantApply.fields.departmentPlaceholder')}
                  </option>

                  {DEPARTMENT_CHOICES.map((d) => (
                    <option key={d.name} value={d.name}>
                      {departmentTitle(d.name)}
                    </option>
                  ))}
                </select>
              </label>

              {/* السيرة الذاتية */}
              <div className="grid gap-1.5 text-xs font-black text-ink-500">
                {t('consultantApply.fields.cv', { size: MAX_CV_MB })}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.doc,.docx"
                  className="sr-only"
                  onChange={(e) => pickCv(e.target.files?.[0] ?? null)}
                />

                {cvFile ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-customBlue/40 bg-sky/30 px-4 py-3">
                    <span
                      className="min-w-0 truncate text-sm font-bold text-deepBlue"
                      dir="ltr"
                    >
                      {cvFile.name}
                    </span>

                    <button
                      type="button"
                      onClick={() => {
                        pickCv(null)
                        if (fileInputRef.current) {
                          fileInputRef.current.value = ''
                        }
                      }}
                      aria-label={t('consultantApply.fields.removeFile')}
                      className="shrink-0 rounded-lg p-1 text-ink-400 transition hover:text-danger"
                    >
                      <X size={15} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-line px-4 py-4 text-sm font-bold text-ink-400 transition hover:border-customBlue hover:text-customBlue"
                  >
                    <FileUp size={16} aria-hidden />
                    {t('consultantApply.fields.uploadCv')}
                  </button>
                )}
              </div>

              <label className="grid gap-1.5 text-xs font-black text-ink-500">
                {t('consultantApply.fields.linkedin')}
                <input
                  dir="ltr"
                  placeholder="https://"
                  value={form.linkedin_url}
                  onChange={(e) => set('linkedin_url', e.target.value)}
                  className={inputClass}
                />
              </label>

              <label className="grid gap-1.5 text-xs font-black text-ink-500">
                {t('consultantApply.fields.motivation')}
                <textarea
                  required
                  minLength={20}
                  rows={4}
                  value={form.motivation}
                  onChange={(e) => set('motivation', e.target.value)}
                  className={inputClass}
                />
              </label>

              <label className="grid gap-1.5 text-xs font-black text-ink-500">
                {t('consultantApply.fields.availability')}
                <input
                  placeholder={t('consultantApply.fields.availabilityPlaceholder')}
                  value={form.availability}
                  onChange={(e) => set('availability', e.target.value)}
                  className={inputClass}
                />
              </label>

              <label className="flex items-start gap-2.5 text-xs font-semibold leading-6 text-ink-500">
                <input
                  type="checkbox"
                  checked={form.agree_terms}
                  onChange={(e) => set('agree_terms', e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-line text-customBlue focus:ring-customBlue"
                />

                {t('consultantApply.fields.termsBefore')}{' '}

                <Link
                  to="/privacy"
                  className="text-customBlue underline"
                >
                  {t('consultantApply.fields.privacyPolicy')}
                </Link>

                {t('consultantApply.fields.termsAfter')}
              </label>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl bg-danger/10 px-4 py-3 text-xs font-bold text-danger"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="emc-focus-ring mt-2 inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-customOrange px-7 text-sm font-extrabold text-white transition hover:bg-ember disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Send size={15} aria-hidden />
                {submitting
                  ? t('consultantApply.form.submitting')
                  : t('consultantApply.form.submit')}
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  )
}
