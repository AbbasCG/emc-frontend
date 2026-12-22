import ImageUploadField from '@/components/ui/ImageUploadField'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link } from 'react-router'
import { motion } from 'framer-motion'
import { AlertCircle, Ban, CheckCircle2, Clock, Eye, EyeOff, GraduationCap, Loader2, LockKeyhole, MailWarning, ShieldAlert } from 'lucide-react'
import PublicSeo from '@/components/public/PublicSeo'
import RegistrationConsent, { type RegistrationConsentValue } from '@/components/auth/RegistrationConsent'
import CountrySelect from '@/components/forms/CountrySelect'
import TimezoneSelect from '@/components/profile/TimezoneSelect'
import type { Country } from '@/lib/countries'
import { detectBrowserTimezone, isValidTimezone } from '@/utils/userTimezone'
import { getApiErrorMessage } from '@/api/apiErrors'
import {
  InstructorAcceptError,
  acceptInstructorInvitation,
  inspectInstructorInvitation,
  safeLoginTarget,
  type PublicInvitationInspection,
  type UnusableInvitationState,
} from '@/api/instructorInvitationApi'

const MIN_LENGTH = 8
/** The fields the page always asks for; anything else the server lists in `required_fields` is rendered after them. */
const BASE_FIELDS = new Set(['name', 'title', 'bio', 'image', 'password', 'password_confirmation', 'email', 'terms_accepted', 'age_confirmed', 'country_code', 'city', 'timezone'])

const EXTRA_FIELD_LABEL: Record<string, { label: string; type: 'text' | 'tel'; ltr: boolean }> = {
  phone: { label: 'رقم الجوال', type: 'tel', ltr: true },
  department: { label: 'القسم أو الجهة', type: 'text', ltr: false },
  // always asked by the page itself (see BASE_FIELDS); listed here for the labels of the missing-items summary
  country_code: { label: 'الدولة', type: 'text', ltr: false },
  city: { label: 'المدينة', type: 'text', ltr: false },
  timezone: { label: 'المنطقة الزمنية', type: 'text', ltr: true },
}

/**
 * The invitation token lives in the URL FRAGMENT (`#t=…`): a fragment is never sent to a server, a proxy log or a referrer. It is read once
 * and removed from the address bar; it is kept in module memory (not storage) so React's development remount does not lose it.
 */
let remembered = ''
function readInvitationToken(): string {
  if (typeof window === 'undefined') return remembered
  const match = /(?:^|[#&])t=([A-Za-z0-9]+)/.exec(window.location.hash)
  if (match) {
    remembered = match[1]
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }

  return remembered
}

/** The link is spent (or replaced): nothing of it stays in module memory. */
function forgetInvitationToken() {
  remembered = ''
}

/** The time zone hint; `what` is «الدورة» for a course invitation and «برامجك» for one with no course. */
function timezoneHint(timezone: string | null | undefined, what: string): string {
  return timezone && timezone === detectBrowserTimezone()
    ? `اقترحنا منطقتك الزمنية من متصفحك، أكّدها أو غيّرها. نعرض لك مواعيد ${what} بها.`
    : `نعرض لك مواعيد ${what} بهذه المنطقة الزمنية.`
}

type View =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'unusable'; state: UnusableInvitationState }
  | { kind: 'form'; info: PublicInvitationInspection }
  | { kind: 'done'; courseTitle: string | null; loginTo: string }

const UNUSABLE_COPY: Record<UnusableInvitationState, { title: string; body: string; tone: string; Icon: typeof Clock }> = {
  expired: {
    title: 'انتهت صلاحية رابط الدعوة',
    body: 'الرابط صالح لمدة 72 ساعة فقط. تواصل مع فريق البرامج في EMC ليرسلوا لك دعوة جديدة.',
    tone: 'bg-amber-50 text-amber-600 ring-amber-100',
    Icon: Clock,
  },
  used: {
    title: 'استُخدم هذا الرابط من قبل',
    body: 'يعمل رابط الدعوة مرة واحدة فقط. إذا أكملتَ ملفك سابقًا فسجّل الدخول بكلمة المرور التي اخترتها، وإن لم تكن أنت من أكملها فتواصل مع فريق البرامج.',
    tone: 'bg-slate-50 text-slate-500 ring-slate-200',
    Icon: MailWarning,
  },
  cancelled: {
    title: 'أُلغيت هذه الدعوة',
    body: 'ألغى فريق البرامج هذه الدعوة أو استُبدلت بدعوة أحدث. افتح الرابط الوارد في أحدث رسالة وصلتك، أو تواصل مع الفريق.',
    tone: 'bg-slate-50 text-slate-500 ring-slate-200',
    Icon: Ban,
  },
  unavailable: {
    title: 'الدعوة غير متاحة',
    body: 'الرابط غير صحيح أو لم تعد هذه الدعوة متاحة. افتح الرابط الوارد في أحدث رسالة وصلتك، أو تواصل مع فريق البرامج.',
    tone: 'bg-red-50 text-red-500 ring-red-100',
    Icon: AlertCircle,
  },
  needs_review: {
    title: 'دعوتك قيد المراجعة',
    body: 'يحتاج بريدك إلى مراجعة من فريق EMC قبل أن نتمكن من إكمال الدعوة. لم يتغيّر أي شيء في حسابك. سنتواصل معك، أو تواصل مع فريق البرامج.',
    tone: 'bg-orange-50 text-orange-600 ring-orange-100',
    Icon: ShieldAlert,
  },
}

const inputBase = 'w-full rounded-xl border bg-slate-50 px-4 text-right font-semibold text-deepBlue outline-none transition focus:bg-white focus:ring-4'
const okBorder = 'border-slate-200 focus:border-customBlue focus:ring-sky-100'
const badBorder = 'border-red-300 focus:border-red-400 focus:ring-red-100'

type FieldA11y = { id: string; 'aria-invalid': boolean; 'aria-describedby': string | undefined }

/**
 * A labelled field. The label wraps only its own text (`htmlFor`); the hint and the error sit OUTSIDE it and are tied to the control with
 * aria-describedby (+ aria-invalid), so a screen reader reads the label once and the message as a description.
 */
function Field({ name, label, error, hint, hintInvalid, children }: { name: string; label: string; error?: string; hint?: string; hintInvalid?: boolean; children: (a: FieldA11y) => ReactNode }) {
  const id = `invitation-field-${name}`
  const describedBy = error || hint ? `${id}-msg` : undefined

  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-sm font-black text-deepBlue">
        {label}
      </label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': describedBy })}
      {error ?
        <span id={`${id}-msg`} className="text-[11px] font-bold text-red-600" role="alert">{error}</span>
      : hint ?
        <span id={`${id}-msg`} className={`text-[11px] font-bold ${hintInvalid ? 'text-red-600' : 'text-slate-500'}`}>{hint}</span>
      : null}
    </div>
  )
}

/** /instructor-invitation — a new instructor completes their profile and chooses a password; that verifies the email and creates the account. */
export default function InstructorInvitation() {
  const tokenRef = useRef<string>('')
  const [view, setView] = useState<View>({ kind: 'loading' })
  const [name, setName] = useState('')
  const [title, setTitle] = useState('')
  const [bio, setBio] = useState('')
  const [image, setImage] = useState<File | null>(null)
  const [extra, setExtra] = useState<Record<string, string>>({})
  const [country, setCountry] = useState<Country | null>(null)
  const [city, setCity] = useState('')
  // suggested from the browser; the instructor confirms it by sending the form, or picks another
  const [timezone, setTimezone] = useState<string>(() => detectBrowserTimezone() ?? '')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [reveal, setReveal] = useState(false)
  const [touched, setTouched] = useState(false)
  // set by the first press on the submit button: from then on every missing item is listed (and kept up to date as it is fixed)
  const [attempted, setAttempted] = useState(false)
  const [consent, setConsent] = useState<RegistrationConsentValue>({ acceptTerms: false, ageConfirmed: false })
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  // a synchronous guard: two quick presses in the same tick must still send ONE request
  const busy = useRef(false)

  function clearForm() {
    setName('')
    setTitle('')
    setBio('')
    setImage(null)
    setExtra({})
    setCountry(null)
    setCity('')
    setTimezone(detectBrowserTimezone() ?? '')
    setPassword('')
    setConfirmation('')
    setConsent({ acceptTerms: false, ageConfirmed: false })
    setError('')
    setFieldErrors({})
    setTouched(false)
    setAttempted(false)
  }

  useEffect(() => {
    let alive = true
    // every inspection takes a number: a slower, older answer must never overwrite the result of a newer link
    let loadId = 0
    const load = () => {
      const id = ++loadId
      tokenRef.current = readInvitationToken()
      void (async () => {
        try {
          const info = await inspectInstructorInvitation(tokenRef.current)
          if (!alive || id !== loadId) return
          setView(info.state === 'valid' ? { kind: 'form', info } : { kind: 'unusable', state: info.state })
        } catch (e) {
          if (alive && id === loadId) setView({ kind: 'error', message: getApiErrorMessage(e) })
        }
      })()
    }
    load()

    // a second link opened in the SAME page (a hash-only navigation does not remount the component) must start over, not show the last result
    const onHash = () => {
      if (!/(?:^|[#&])t=[A-Za-z0-9]+/.test(window.location.hash)) return
      setView({ kind: 'loading' })
      clearForm()
      load()
    }
    window.addEventListener('hashchange', onHash)

    return () => {
      alive = false
      window.removeEventListener('hashchange', onHash)
    }
  }, [])

  const info = view.kind === 'form' ? view.info : null
  const extraFields = (info?.requiredFields ?? []).filter((f) => !BASE_FIELDS.has(f))
  const imageRequired = info?.requiredFields.includes('image') ?? false

  const tooShort = password.length > 0 && password.length < MIN_LENGTH
  const mismatch = touched && confirmation.length > 0 && password !== confirmation
  const longEnough = (v: string) => v.trim().length >= 2
  const limit = (k: string, fallback: number) => info?.limits[k] ?? fallback

  /** Everything still missing, in page order: `label` + `short` form the summary line, `short` alone sits under the field; `target` finds the control to focus. */
  const problems: { key: string; label: string | null; short: string; target: string }[] = []
  if (!longEnough(name)) problems.push({ key: 'name', label: 'الاسم الكامل', short: 'أدخل اسمك (حرفان على الأقل).', target: '#invitation-field-name' })
  if (!longEnough(title)) problems.push({ key: 'title', label: 'التخصص', short: 'أدخل تخصصك (حرفان على الأقل).', target: '#invitation-field-title' })
  if (!longEnough(bio)) problems.push({ key: 'bio', label: 'نبذة عنك', short: 'اكتب نبذة عنك (حرفان على الأقل).', target: '#invitation-field-bio' })
  for (const f of extraFields) {
    if ((extra[f] ?? '').trim() === '') problems.push({ key: `extra-${f}`, label: (EXTRA_FIELD_LABEL[f] ?? { label: f }).label, short: 'هذا الحقل مطلوب.', target: `#invitation-field-extra-${f}` })
  }
  if (country === null) problems.push({ key: 'country', label: EXTRA_FIELD_LABEL.country_code.label, short: 'اختر دولتك.', target: '[data-testid="invitation-country"] input' })
  if (!longEnough(city)) problems.push({ key: 'city', label: EXTRA_FIELD_LABEL.city.label, short: 'أدخل مدينتك.', target: '#invitation-field-city' })
  if (!isValidTimezone(timezone)) problems.push({ key: 'timezone', label: EXTRA_FIELD_LABEL.timezone.label, short: 'اختر منطقتك الزمنية.', target: '#invitation-field-timezone' })
  if (imageRequired && image === null) problems.push({ key: 'image', label: 'صورتك الشخصية', short: 'أضف صورتك.', target: '[data-testid="invitation-image"] input, [data-testid="invitation-image"] button' })
  if (password.length < MIN_LENGTH) problems.push({ key: 'password', label: 'كلمة المرور', short: `${MIN_LENGTH} أحرف على الأقل.`, target: '#invitation-field-password' })
  if (password !== confirmation || confirmation === '') problems.push({ key: 'confirmation', label: 'تأكيد كلمة المرور', short: 'يجب أن يطابق كلمة المرور.', target: '#invitation-field-confirmation' })
  if (!consent.acceptTerms) problems.push({ key: 'terms', label: null, short: 'يجب الموافقة على الشروط وسياسة الخصوصية.', target: '[data-testid="consent-accept-terms"]' })
  if (!consent.ageConfirmed) problems.push({ key: 'age', label: null, short: 'يجب تأكيد العمر (16 سنة فأكثر) أو أنك وليّ الأمر.', target: '[data-testid="consent-age-confirmed"]' })
  const missing = new Map(problems.map((p) => [p.key, p.short]))
  /** The server's rejection of a field wins; otherwise, after a press on the button, what is still missing. */
  const fieldError = (key: string, serverKey = key) => fieldErrors[serverKey] ?? (attempted ? missing.get(key) : undefined)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setTouched(true)
    setAttempted(true)
    if (busy.current) return
    if (problems.length > 0) {
      // the button is never silently dead: the summary says what is missing and the first such control takes focus
      const first = document.querySelector<HTMLElement>(problems[0].target)
      first?.focus()

      return
    }
    const courseTitle = view.kind === 'form' ? view.info.courseTitle : null
    busy.current = true
    setSaving(true)
    setError('')
    setFieldErrors({})
    try {
      const result = await acceptInstructorInvitation({
        token: tokenRef.current,
        name: name.trim(),
        title: title.trim(),
        bio: bio.trim(),
        password,
        passwordConfirmation: confirmation,
        image,
        termsAccepted: consent.acceptTerms,
        ageConfirmed: consent.ageConfirmed,
        extra: Object.fromEntries(extraFields.map((f) => [f, (extra[f] ?? '').trim()])),
        countryCode: country?.code ?? '',
        city: city.trim(),
        timezone,
      })
      // the link is spent: nothing of it (or of the password) stays in memory or on the page
      tokenRef.current = ''
      forgetInvitationToken()
      clearForm()
      setView({ kind: 'done', courseTitle, loginTo: safeLoginTarget(result.loginUrl) })
    } catch (err) {
      if (err instanceof InstructorAcceptError && err.kind === 'link' && err.state) {
        setView({ kind: 'unusable', state: err.state })
      } else if (err instanceof InstructorAcceptError) {
        setFieldErrors(err.fieldErrors)
        setError(err.message)
      } else {
        setError(getApiErrorMessage(err))
      }
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  const card = 'mx-auto w-full max-w-lg rounded-3xl bg-white p-6 text-right shadow-emc-lg ring-1 ring-line sm:p-10'

  return (
    <div className="bg-paper pt-20" dir="rtl" lang="ar">
      <PublicSeo title="إكمال ملف المدرب" description="أكمل ملفك التدريبي في منصة EMC وعيّن كلمة مرورك." path="/instructor-invitation" noIndex />
      <section className="px-4 py-12 sm:px-6 sm:py-20 lg:px-8">
        {view.kind === 'loading' ?
          <div className={`${card} text-center`} role="status" data-testid="invitation-loading">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-customBlue" aria-hidden />
            <p className="mt-4 text-sm font-bold text-slate-500">جارٍ التحقق من الرابط…</p>
          </div>
        : view.kind === 'error' ?
          <div className={`${card} text-center`} role="alert" data-testid="invitation-error">
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-red-50 text-red-500 ring-1 ring-red-100">
              <AlertCircle size={34} />
            </span>
            <p className="mt-6 text-lg font-black text-deepBlue">تعذّر التحقق من الرابط الآن</p>
            <p className="mt-2 text-sm font-semibold leading-7 text-slate-500">{view.message}</p>
          </div>
        : view.kind === 'unusable' ?
          (() => {
            const copy = UNUSABLE_COPY[view.state]

            return (
              <div className={`${card} text-center`} role="status" data-testid="invitation-unusable" data-status={view.state}>
                <span className={`mx-auto grid h-16 w-16 place-items-center rounded-full ring-1 ${copy.tone}`}>
                  <copy.Icon size={34} />
                </span>
                <h1 className="mt-6 text-lg font-black text-deepBlue">{copy.title}</h1>
                <p className="mt-2 text-sm font-semibold leading-7 text-slate-500">{copy.body}</p>
                <Link to="/login" className="mt-6 inline-flex rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-black text-deepBlue transition hover:bg-slate-50">
                  تسجيل الدخول
                </Link>
              </div>
            )
          })()
        : view.kind === 'done' ?
          <div className={`${card} text-center`} role="status" aria-live="polite" data-testid="invitation-done">
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
              <CheckCircle2 size={34} />
            </span>
            <h1 className="mt-6 text-balance text-lg font-black text-deepBlue">اكتمل ملفك التدريبي</h1>
            <p className="mt-2 text-pretty text-sm font-semibold leading-7 text-slate-500">
              حفظنا بياناتك ووثّقنا بريدك وأنشأنا حسابك مدربًا{view.courseTitle ? <> لدورة «<strong className="text-deepBlue">{view.courseTitle}</strong>»</> : null}.
              {/* an invitation with no course (sent from the instructors list) says nothing about a course */}
              {view.courseTitle ? ' تبقى الدورة مسودة حتى يعتمد فريق البرامج نشرها.' : ' يستطيع فريق البرامج الآن إسنادك إلى البرامج.'}
              {' '}سجّل الدخول الآن ببريدك وكلمة المرور التي اخترتها.
            </p>
            <Link
              to={view.loginTo}
              data-testid="invitation-login"
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-customOrange px-6 py-3 font-extrabold text-white shadow-emc-md transition hover:brightness-[1.03]"
            >
              تسجيل الدخول
            </Link>
          </div>
        : (
          <motion.div className={card} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }} data-testid="invitation-form">
            <span className="emc-eyebrow-accent mb-4">
              <GraduationCap size={15} />
              دعوة مدرب EMC
            </span>
            <h1 className="emc-title-arc font-display text-2xl font-black tracking-tight text-deepBlue">أكمل ملفك التدريبي</h1>
            <p className="mt-3 text-sm font-semibold leading-7 text-slate-600">
              ندعوك للانضمام إلى منصة EMC مدربًا
              {view.info.courseTitle ? <> لدورة «<strong className="text-deepBlue" data-testid="invitation-course">{view.info.courseTitle}</strong>»</> : null}.
              {view.info.emailMasked ? <> أُرسلت الدعوة إلى <bdi dir="ltr" className="font-black text-deepBlue" data-testid="invitation-email">{view.info.emailMasked}</bdi>.</> : null}
              {' '}أضف بياناتك وصورتك واختر كلمة مرورك لتكتمل الدعوة.
            </p>

            {error ?
              <div role="alert" className="mt-5 flex items-start gap-3 rounded-xl bg-red-50 p-4 text-red-700 ring-1 ring-red-100" data-testid="invitation-submit-error">
                <AlertCircle size={20} className="mt-0.5 shrink-0" />
                <p className="text-sm font-bold">{error}</p>
              </div>
            : null}

            <form onSubmit={(e) => void submit(e)} className="mt-7 grid gap-5" noValidate>
              {attempted && problems.length > 0 ?
                <div role="alert" className="rounded-xl bg-red-50 p-4 text-red-700 ring-1 ring-red-100" data-testid="invitation-summary">
                  <p className="text-sm font-black">أكمل ما يلي قبل المتابعة:</p>
                  <ul className="mt-2 list-disc space-y-1 ps-5 text-[13px] font-bold leading-6">
                    {problems.map((p) => (
                      <li key={p.key}>{p.label ? `${p.label}: ${p.short}` : p.short}</li>
                    ))}
                  </ul>
                </div>
              : null}

              <Field name="name" label="الاسم الكامل" error={fieldError('name')}>
                {(a) => (
                  <input
                    {...a}
                    type="text"
                    required
                    autoComplete="name"
                    maxLength={limit('name', 255)}
                    data-testid="invitation-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={saving}
                    className={`${inputBase} h-14 ${fieldError('name') ? badBorder : okBorder}`}
                  />
                )}
              </Field>

              <Field name="title" label="التخصص" error={fieldError('title')} hint="مثال: التسويق الرقمي، تحليل البيانات…">
                {(a) => (
                  <input
                    {...a}
                    type="text"
                    required
                    maxLength={limit('title', 255)}
                    data-testid="invitation-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    disabled={saving}
                    className={`${inputBase} h-14 ${fieldError('title') ? badBorder : okBorder}`}
                  />
                )}
              </Field>

              <Field name="bio" label="نبذة عنك" error={fieldError('bio')} hint="تظهر في صفحتك التعريفية أمام المتعلمين.">
                {(a) => (
                  <textarea
                    {...a}
                    required
                    rows={5}
                    maxLength={limit('bio', 2000)}
                    data-testid="invitation-bio"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    disabled={saving}
                    className={`${inputBase} py-3 leading-7 ${fieldError('bio') ? badBorder : okBorder}`}
                  />
                )}
              </Field>

              {extraFields.map((f) => {
                const meta = EXTRA_FIELD_LABEL[f] ?? { label: f, type: 'text' as const, ltr: false }

                return (
                  <Field key={f} name={`extra-${f}`} label={meta.label} error={fieldError(`extra-${f}`, f)}>
                    {(a) => (
                      <input
                        {...a}
                        type={meta.type}
                        required
                        dir={meta.ltr ? 'ltr' : undefined}
                        data-testid={`invitation-extra-${f}`}
                        value={extra[f] ?? ''}
                        onChange={(e) => setExtra((prev) => ({ ...prev, [f]: e.target.value }))}
                        disabled={saving}
                        className={`${inputBase} h-14 ${meta.ltr ? 'text-left' : ''} ${fieldError(`extra-${f}`, f) ? badBorder : okBorder}`}
                      />
                    )}
                  </Field>
                )
              })}

              <div className="grid gap-2" data-testid="invitation-country">
                <span id="invitation-country-label" className="text-sm font-black text-deepBlue">{EXTRA_FIELD_LABEL.country_code.label}</span>
                <CountrySelect
                  value={country}
                  onChange={(c) => {
                    setCountry(c)
                    setFieldErrors((prev) => {
                      const { country_code: _c, ...rest } = prev

                      return rest
                    })
                  }}
                  instanceId="invitation-country-select"
                  error={fieldError('country', 'country_code')}
                  strong
                />
              </div>

              <Field name="city" label={EXTRA_FIELD_LABEL.city.label} error={fieldError('city')}>
                {(a) => (
                  <input
                    {...a}
                    type="text"
                    required
                    autoComplete="address-level2"
                    maxLength={limit('city', 120)}
                    data-testid="invitation-city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    disabled={saving}
                    className={`${inputBase} h-14 ${fieldError('city') ? badBorder : okBorder}`}
                  />
                )}
              </Field>

              <Field
                name="timezone"
                label={EXTRA_FIELD_LABEL.timezone.label}
                error={fieldError('timezone')}
                hint={timezoneHint(timezone, view.info.courseTitle ? 'الدورة' : 'برامجك')}
              >
                {(a) => (
                  <div data-testid="invitation-timezone">
                    <TimezoneSelect
                      value={timezone || null}
                      onChange={setTimezone}
                      inputId={a.id}
                      instanceId="invitation-timezone-select"
                      invalid={a['aria-invalid']}
                      describedBy={a['aria-describedby']}
                      disabled={saving}
                    />
                  </div>
                )}
              </Field>

              <div data-testid="invitation-image">
                <ImageUploadField
                  kind="trainer_photo"
                  label="صورتك الشخصية"
                  name="image"
                  file={image}
                  onFileChange={setImage}
                  required={imageRequired}
                  compress="instructor"
                  hint="تُضغط تلقائيًا قبل الإرسال."
                  error={fieldError('image')}
                  previewClassName="max-w-[12rem]"
                />
              </div>

              <Field
                name="password"
                label="كلمة المرور"
                error={fieldError('password')}
                hint={`${MIN_LENGTH} أحرف على الأقل.`}
                hintInvalid={tooShort}
              >
                {(a) => (
                  <span className="relative block">
                    <LockKeyhole size={20} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
                    <input
                      {...a}
                      type={reveal ? 'text' : 'password'}
                      dir="ltr"
                      required
                      autoComplete="new-password"
                      data-testid="invitation-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={saving}
                      className={`${inputBase} h-14 pr-12 pl-12 ${tooShort || fieldErrors.password ? badBorder : okBorder}`}
                    />
                    <button
                      type="button"
                      onClick={() => setReveal((v) => !v)}
                      aria-label={reveal ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      aria-pressed={reveal}
                      className="absolute left-3 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 transition hover:text-customBlue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40"
                    >
                      {reveal ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </span>
                )}
              </Field>

              <Field
                name="confirmation"
                label="تأكيد كلمة المرور"
                error={mismatch ? 'كلمتا المرور غير متطابقتين.' : (attempted ? missing.get('confirmation') : undefined)}
              >
                {(a) => (
                  <span className="relative block">
                    <LockKeyhole size={20} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
                    <input
                      {...a}
                      type={reveal ? 'text' : 'password'}
                      dir="ltr"
                      required
                      autoComplete="new-password"
                      data-testid="invitation-confirmation"
                      value={confirmation}
                      onChange={(e) => setConfirmation(e.target.value)}
                      onBlur={() => setTouched(true)}
                      disabled={saving}
                      className={`${inputBase} h-14 pr-12 pl-12 ${mismatch ? badBorder : okBorder}`}
                    />
                  </span>
                )}
              </Field>

              <p className="rounded-xl bg-slate-50 p-3 text-[12px] font-bold leading-6 text-slate-600 ring-1 ring-slate-200" data-testid="invitation-public-notice">
                يظهر اسمك وتخصصك ونبذتك وصورتك علنًا في صفحة المدربين على المنصة.
              </p>

              {/* the page is Arabic whatever the app language is: the consent wording is forced to Arabic too, and its own RTL box keeps the full stop at the visual end */}
              <div dir="rtl" lang="ar">
              <RegistrationConsent
                lng="ar"
                value={consent}
                onChange={(next) => {
                  setConsent(next)
                  setFieldErrors((prev) => {
                    const { terms_accepted: _t, age_confirmed: _a, ...rest } = prev

                    return rest
                  })
                }}
                errors={{ accept_terms: fieldError('terms', 'terms_accepted'), age_confirmed: fieldError('age', 'age_confirmed') }}
              />
              </div>

              <button
                type="submit"
                disabled={saving}
                aria-busy={saving}
                data-testid="invitation-submit"
                className="inline-flex h-14 items-center justify-center gap-2 rounded-xl bg-customOrange font-extrabold text-white shadow-lg shadow-orange-100 transition disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ?
                  <>
                    <span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    جارٍ حفظ ملفك…
                  </>
                : 'إكمال ملف المدرب'}
              </button>
              <p className="text-center text-[11px] font-semibold leading-6 text-slate-500">لا نرسل كلمة المرور بالبريد أبدًا، وهذا الرابط يعمل مرة واحدة فقط خلال 72 ساعة.</p>
            </form>
          </motion.div>
        )}
      </section>
    </div>
  )
}
