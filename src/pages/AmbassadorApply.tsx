import ImageUploadField from '@/components/ui/ImageUploadField'
import { CvFileField } from '@/components/ui/CvFileField'
import { useState, useRef, useCallback, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Link, useNavigate } from 'react-router'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Upload,
  User,
  GraduationCap,
  Star,
  Heart,
  Wrench,
  Crown,
  Clock,
  Handshake,
  Award,
  FolderUp,
  ClipboardCheck,
  Check,
  AlertCircle,
  Info,
} from 'lucide-react'
import PageHeader from '@/components/PageHeader'
import PublicSeo from '@/components/public/PublicSeo'
import CountrySelector, { type Country, COUNTRIES } from '@/components/ui/CountrySelector'
import EmcDatePicker from '@/components/ui/EmcDatePicker'
import {
  submitAmbassadorApplication,
  defaultAmbassadorForm,
  type AmbassadorApplicationFormData,
} from '@/api/ambassadorApplicationApi'
import toast from '@/lib/toast'
import {
  FILES_TOTAL_KEY,
  REVIEW_STEP,
  STEP_LABEL,
  errorKeysOnStep,
  fieldLabel,
  stepOfField,
  stepsWithErrors,
} from '@/lib/ambassadorApply/formModel'
import { normalizePhone, normalizeSocial, normalizeAmbassadorForm, type SocialField } from '@/lib/ambassadorApply/normalize'
import {
  DOCUMENT_ACCEPT,
  PHOTO_EXTENSIONS,
  attachedBytes,
  serverTextLength,
  validateAmbassadorForm,
  validateAmbassadorStep,
  type AmbassadorFieldErrors,
} from '@/lib/ambassadorApply/validation'
import {
  classifyAmbassadorSubmitError,
  describeFieldErrors,
  formatWait,
  type AmbassadorSubmitFailure,
} from '@/lib/ambassadorApply/submitErrors'
import { focusFieldWhenReady } from '@/lib/ambassadorApply/focusField'

/** StoreAmbassadorApplicationRequest: photo_file jpg/jpeg/png/webp, at most 2 MB. */
const AMBASSADOR_PHOTO_MAX_KB = 2048

/* ── Enum Option Maps (machine value → Arabic label) ────────────────────── */

const GENDER_OPTIONS = [
  { value: 'male',   label: 'ذكر'  },
  { value: 'female', label: 'أنثى' },
]

const UNIVERSITY_TYPE_OPTIONS = [
  { value: 'public',        label: 'حكومية'  },
  { value: 'private',       label: 'خاصة'    },
  { value: 'international', label: 'دولية'   },
  { value: 'other',         label: 'أخرى'    },
]

const STUDENT_STATUS_OPTIONS = [
  { value: 'student',  label: 'طالب' },
  { value: 'graduate', label: 'خريج' },
];

const STUDY_YEARS = [
  'السنة الأولى',
  'السنة الثانية',
  'السنة الثالثة',
  'السنة الرابعة',
  'السنة الخامسة',
  'السنة السادسة',
  'دراسات عليا',
]

const ALL_INTERESTS = [
  'الذكاء الاصطناعي',
  'تطوير التطبيقات',
  'الأمن السيبراني',
  'تحليل البيانات',
  'التصميم الرقمي',
  'ريادة الأعمال التقنية',
  'التعليم الإلكتروني',
  'إنترنت الأشياء',
  'البلوك تشين',
  'التسويق الرقمي',
  'إدارة المشاريع',
  'العلوم السحابية',
]

const ALL_SKILLS = [
  'Python',
  'JavaScript',
  'التصميم بالـ Figma',
  'Excel / Google Sheets',
  'PowerPoint / Canva',
  'إدارة وسائل التواصل الاجتماعي',
  'كتابة المحتوى',
  'الإلقاء والتقديم',
  'اللغة الإنجليزية',
  'تحليل البيانات',
  'إدارة الفريق',
  'التفاوض والتسويق',
]

const VOLUNTEER_TYPES = [
  'تنظيم فعاليات',
  'تدريس / إرشاد أكاديمي',
  'تقديم دعم تقني',
  'العمل الخيري والمجتمعي',
  'التطوع في ناشئات وشركات',
  'تطوع في جمعيات وأندية طلابية',
]

// Labels come from the shared form model, so a server error names the same step the stepper shows.
const STEPS = [
  { id: 1,  label: STEP_LABEL[1],  icon: User           },
  { id: 2,  label: STEP_LABEL[2],  icon: GraduationCap  },
  { id: 3,  label: STEP_LABEL[3],  icon: Star           },
  { id: 4,  label: STEP_LABEL[4],  icon: Heart          },
  { id: 5,  label: STEP_LABEL[5],  icon: Wrench         },
  { id: 6,  label: STEP_LABEL[6],  icon: Crown          },
  { id: 7,  label: STEP_LABEL[7],  icon: Clock          },
  { id: 8,  label: STEP_LABEL[8],  icon: Handshake      },
  { id: 9,  label: STEP_LABEL[9],  icon: Award          },
  { id: 10, label: STEP_LABEL[10], icon: FolderUp       },
  { id: 11, label: STEP_LABEL[11], icon: ClipboardCheck },
]

const SOCIAL_INPUTS: { key: SocialField; label: string; placeholder: string }[] = [
  { key: 'social_instagram', label: 'إنستغرام', placeholder: '@username' },
  { key: 'social_linkedin',  label: 'لينكد إن', placeholder: 'linkedin.com/in/username' },
  { key: 'social_facebook',  label: 'فيسبوك',   placeholder: 'facebook.com/username' },
  { key: 'social_tiktok',    label: 'تيك توك',  placeholder: '@username' },
  { key: 'social_github',    label: 'غيت هاب',  placeholder: 'username' },
]

function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function shiftDays(d: Date, days: number): Date {
  const next = new Date(d)
  next.setDate(next.getDate() + days)
  return next
}

/* ── Sub-components ─────────────────────────────────────────────────────── */

function OptionalBadge() {
  return (
    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
      اختياري
    </span>
  )
}

/**
 * One field: label, hint, control and its error. `name` is the form key: the wrapper carries `data-field={name}` (so an
 * error from the server can scroll to and focus it), the label points at the control `id={name}`, and the error is
 * `{name}-error`, which the control lists in `aria-describedby`.
 */
function Field({
  name, label, error, required, optional, hint, children,
}: {
  name: string
  label: string
  error?: string
  required?: boolean
  optional?: boolean
  hint?: string
  children: React.ReactNode
}) {
  return (
    <div className="block scroll-mt-28 text-right" data-field={name}>
      <div className="mb-1.5 flex flex-row-reverse items-center justify-end gap-1.5">
        <label htmlFor={name} className="text-sm font-black text-deepBlue">
          {label}
          {required && (
            <span className="mr-1 text-red-500" aria-hidden="true">*</span>
          )}
        </label>
        {optional && <OptionalBadge />}
      </div>
      {hint && <span id={`${name}-hint`} className="mb-1.5 block text-xs text-slate-500">{hint}</span>}
      {children}
      {error && (
        <p id={`${name}-error`} className="mt-1.5 flex items-start gap-1 text-right text-[12px] font-bold text-red-600">
          <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden />
          <span>{error}</span>
        </p>
      )}
    </div>
  )
}

function describedBy(id: string | undefined, hasError: boolean | undefined, hasHint?: boolean): string | undefined {
  if (!id) return undefined
  const ids = [hasHint ? `${id}-hint` : '', hasError ? `${id}-error` : ''].filter(Boolean)
  return ids.length > 0 ? ids.join(' ') : undefined
}

function Input({
  id, value, onChange, onBlur, placeholder, type = 'text', hasError, hasHint, dir, required, min, max, inputMode, autoComplete,
}: {
  id?: string
  value: string
  onChange: (v: string) => void
  onBlur?: () => void
  placeholder?: string
  type?: string
  hasError?: boolean
  hasHint?: boolean
  dir?: string
  required?: boolean
  min?: number
  max?: number
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode']
  autoComplete?: string
}) {
  return (
    <input
      id={id}
      name={id}
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      placeholder={placeholder}
      dir={dir}
      required={required}
      min={min}
      max={max}
      inputMode={inputMode}
      autoComplete={autoComplete}
      aria-required={required ? 'true' : undefined}
      aria-invalid={hasError ? 'true' : undefined}
      aria-describedby={describedBy(id, hasError, hasHint)}
      className={`h-14 w-full rounded-xl border bg-slate-50 px-4 text-right font-semibold text-deepBlue outline-none transition placeholder:text-slate-400 focus:bg-white focus:ring-4 focus:ring-sky-100 ${
        hasError ? 'border-red-400 focus:border-red-400' : 'border-slate-200 focus:border-customBlue'
      }`}
    />
  )
}

function TextareaWithCounter({
  id, value, onChange, placeholder, rows = 4, hasError, minLength, maxLength,
}: {
  id?: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  rows?: number
  hasError?: boolean
  minLength?: number
  maxLength?: number
}) {
  // Counted the way the server counts (tags removed, runs of spaces and new lines as one), so the counter never says
  // «enough» for a text the server then refuses.
  const len = serverTextLength(value)
  const tooShort = minLength !== undefined && len > 0 && len < minLength
  const atMax    = maxLength !== undefined && len >= maxLength

  return (
    <div>
      <textarea
        id={id}
        value={value}
        rows={rows}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        dir="rtl"
        maxLength={maxLength}
        aria-invalid={hasError ? 'true' : undefined}
        aria-describedby={describedBy(id, hasError)}
        className={`w-full rounded-xl border bg-slate-50 px-4 py-3 text-right font-semibold text-deepBlue outline-none transition placeholder:text-slate-400 focus:bg-white focus:ring-4 focus:ring-sky-100 ${
          hasError ? 'border-red-400 focus:border-red-400' : 'border-slate-200 focus:border-customBlue'
        }`}
      />
      <div className="mt-1 flex items-center justify-between">
        <span
          className={`text-[11px] font-semibold ${
            tooShort ? 'text-amber-600' : atMax ? 'text-red-500' : 'text-slate-400'
          }`}
        >
          {len}{maxLength !== undefined ? ` / ${maxLength}` : ''}
        </span>
        {minLength !== undefined && len < minLength && (
          <span className="text-[11px] text-slate-400">الحد الأدنى {minLength} حرف</span>
        )}
      </div>
    </div>
  )
}

function Select({
  id, value, onChange, options, placeholder, hasError,
}: {
  id?: string
  value: string
  onChange: (v: string) => void
  options: string[]
  placeholder?: string
  hasError?: boolean
}) {
  return (
    <div className="relative">
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={hasError ? 'true' : undefined}
        aria-describedby={describedBy(id, hasError)}
        className={`h-14 w-full cursor-pointer appearance-none rounded-xl border bg-slate-50 px-4 text-right font-semibold text-deepBlue outline-none transition focus:bg-white focus:ring-4 focus:ring-sky-100 ${
          hasError ? 'border-red-400 focus:border-red-400' : 'border-slate-200 focus:border-customBlue'
        } ${!value ? 'text-slate-400' : ''}`}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o} value={o}>{o}</option>
        ))}
      </select>
    </div>
  )
}

/** Select that stores machine values but displays Arabic labels */
function LabeledSelect({
  id, value, onChange, options, placeholder, hasError,
}: {
  id?: string
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
  placeholder?: string
  hasError?: boolean
}) {
  return (
    <div className="relative">
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={hasError ? 'true' : undefined}
        aria-describedby={describedBy(id, hasError)}
        className={`h-14 w-full cursor-pointer appearance-none rounded-xl border bg-slate-50 px-4 text-right font-semibold text-deepBlue outline-none transition focus:bg-white focus:ring-4 focus:ring-sky-100 ${
          hasError ? 'border-red-400 focus:border-red-400' : 'border-slate-200 focus:border-customBlue'
        } ${!value ? 'text-slate-400' : ''}`}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  )
}

function Toggle({
  checked, onChange, label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-right transition hover:border-customBlue/30 hover:bg-white"
    >
      <span className="text-sm font-semibold text-deepBlue">{label}</span>
      <div
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-customBlue' : 'bg-slate-200'
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all ${
            checked ? 'right-0.5' : 'left-0.5'
          }`}
        />
      </div>
    </button>
  )
}

function TagPicker({
  id, options, selected, onChange, hasError,
}: {
  id?: string
  options: string[]
  selected: string[]
  onChange: (v: string[]) => void
  hasError?: boolean
}) {
  const toggle = (opt: string) => {
    onChange(selected.includes(opt) ? selected.filter((s) => s !== opt) : [...selected, opt])
  }
  return (
    <div
      id={id}
      role="group"
      aria-invalid={hasError ? 'true' : undefined}
      aria-describedby={describedBy(id, hasError)}
      className={`rounded-xl border p-4 ${hasError ? 'border-red-400' : 'border-slate-200'} bg-slate-50`}
    >
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => {
          const active = selected.includes(opt)
          return (
            <button
              key={opt}
              type="button"
              aria-pressed={active}
              onClick={() => toggle(opt)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                active
                  ? 'bg-customBlue text-white shadow-sm'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-customBlue/40'
              }`}
            >
              {active && <Check size={11} />}
              {opt}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function FileUploadZone({
  name, label, file, onFile, accept, error, hint,
}: {
  name: string
  label: string
  file: File | null
  onFile: (f: File | null) => void
  accept?: string
  error?: string
  hint?: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  const hasError = !!error
  return (
    <div data-field={name} className="scroll-mt-28">
      <span id={`${name}-label`} className="mb-1.5 block text-sm font-black text-deepBlue">{label}</span>
      {hint && <span id={`${name}-hint`} className="mb-2 block text-xs text-slate-500">{hint}</span>}
      <div
        role="button"
        tabIndex={0}
        aria-labelledby={`${name}-label`}
        aria-describedby={[hint ? `${name}-hint` : '', hasError ? `${name}-error` : ''].filter(Boolean).join(' ') || undefined}
        aria-invalid={hasError ? 'true' : undefined}
        onClick={() => ref.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            ref.current?.click()
          }
        }}
        className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition hover:border-customBlue/50 hover:bg-customBlue/[0.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40 ${
          hasError
            ? 'border-red-400 bg-red-50/30'
            : file
            ? 'border-customBlue/40 bg-customBlue/[0.03]'
            : 'border-slate-200 bg-slate-50'
        }`}
      >
        <input
          ref={ref}
          type="file"
          accept={accept}
          className="hidden"
          tabIndex={-1}
          onChange={(e) => {
            onFile(e.target.files?.[0] ?? null)
            e.target.value = ''
          }}
        />
        {file ? (
          <div className="flex flex-col items-center gap-2">
            <CheckCircle2 className="text-customBlue" size={28} />
            <p className="max-w-full truncate text-sm font-bold text-customBlue" dir="ltr">{file.name}</p>
            <p className="text-xs text-slate-500">{formatBytes(file.size)}</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <Upload className="text-slate-400" size={28} />
            <p className="text-sm font-semibold text-slate-500">اضغط لرفع الملف</p>
          </div>
        )}
      </div>
      {file && (
        <button
          type="button"
          onClick={() => onFile(null)}
          className="mt-2 min-h-[44px] text-xs font-bold text-slate-500 underline underline-offset-2 hover:text-red-600"
        >
          إزالة الملف
        </button>
      )}
      {error && (
        <p id={`${name}-error`} className="mt-1.5 flex items-start gap-1 text-right text-[12px] font-bold text-red-600">
          <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden />
          <span>{error}</span>
        </p>
      )}
    </div>
  )
}

function formatBytes(bytes: number): string {
  const mb = bytes / 1024 / 1024
  return mb >= 1 ? `${mb.toFixed(1)} ميغابايت` : `${Math.max(1, Math.round(bytes / 1024))} كيلوبايت`
}

/* ── Error Summary ───────────────────────────────────────────────────────── */

/**
 * The errors of the step on screen, each as «الحقل: الرسالة» and a button that moves to the field. Errors the form has
 * no field for (an unknown server key) are listed on the review step, never dropped.
 */
function ErrorSummary({
  errors, step, onPick,
}: {
  errors: AmbassadorFieldErrors
  step: number
  onPick: (key: string) => void
}) {
  const keys = errorKeysOnStep(errors, step)
  // The errors of the other steps are listed too (after the ones here), each a button that opens its step.
  const otherKeys = Object.keys(errors)
    .filter((key) => errors[key] && stepOfField(key) !== step)
    .sort((a, b) => stepOfField(a) - stepOfField(b))
  if (keys.length === 0 && otherKeys.length === 0) return null

  const title = keys.length === 0
    ? 'يرجى تصحيح أخطاء في خطوات أخرى قبل الإرسال:'
    : keys.length === 1 ? 'يرجى تصحيح الخطأ التالي:' : `يرجى تصحيح الأخطاء التالية (${keys.length}):`
  const entry = (key: string, withStep: boolean) => (
    <li key={key}>
      <button
        type="button"
        onClick={() => onPick(key)}
        className="flex min-h-[32px] w-full items-start gap-2 rounded-md py-1 text-right text-[13px] font-semibold leading-relaxed text-red-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
      >
        <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-red-400" aria-hidden />
        <span>
          {withStep && <span className="font-bold text-red-600">الخطوة {stepOfField(key)} «{STEP_LABEL[stepOfField(key)]}» — </span>}
          <span className="font-black">{fieldLabel(key)}:</span> {errors[key]}
        </span>
      </button>
    </li>
  )

  return (
    <div
      role="alert"
      aria-labelledby="ambassador-error-summary-title"
      tabIndex={-1}
      data-summary-keys={[...keys, ...otherKeys].join(' ')}
      className="mb-4 scroll-mt-28 rounded-xl border border-red-200 bg-red-50 p-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
    >
      <div className="mb-2 flex items-center gap-2">
        <AlertCircle size={16} className="shrink-0 text-red-500" aria-hidden />
        <span id="ambassador-error-summary-title" className="text-sm font-black text-red-700">{title}</span>
      </div>
      {keys.length > 0 && <ul className="space-y-1.5 text-right">{keys.map((key) => entry(key, false))}</ul>}
      {otherKeys.length > 0 && (
        <>
          {keys.length > 0 && <p className="mb-1 mt-3 text-xs font-black text-red-700">وفي خطوات أخرى:</p>}
          <ul className="space-y-1.5 text-right">{otherKeys.map((key) => entry(key, true))}</ul>
        </>
      )}
    </div>
  )
}

/** Toasts that come with an inline summary or banner: shorter, and at the bottom on a phone so they do not cover it. */
function inlineToastOptions(): { duration: number; position?: 'bottom-center' } {
  const narrow = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 639px)').matches
  return narrow ? { duration: 4000, position: 'bottom-center' } : { duration: 4000 }
}

/** Errors without the ones shown on `step`. */
function withoutStep(errors: AmbassadorFieldErrors, step: number): AmbassadorFieldErrors {
  return Object.fromEntries(Object.entries(errors).filter(([key, msg]) => msg && stepOfField(key) !== step))
}

/* ── Main Component ──────────────────────────────────────────────────────── */

export default function AmbassadorApply() {
  const navigate = useNavigate()

  const [currentStep, setCurrentStep]       = useState(1)
  const [form, setForm]                     = useState<AmbassadorApplicationFormData>(defaultAmbassadorForm)
  // Every error, of every step: the step on screen shows its own; the others mark their step in the stepper.
  const [errors, setErrors]                 = useState<AmbassadorFieldErrors>({})
  const [submitting, setSubmitting]         = useState(false)
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(new Set())
  // After a failed send took the person back to fix a step, «التالي» leads to the next step with an error, then to review.
  const [returnToReview, setReturnToReview] = useState(false)
  // A failure with no field to show (server down, network, duplicate): stays on the review step, not only in a toast.
  const [submitFailure, setSubmitFailure]   = useState<AmbassadorSubmitFailure | null>(null)
  const [cooldownUntil, setCooldownUntil]   = useState<number | null>(null)
  const [now, setNow]                       = useState(() => Date.now())

  const topRef          = useRef<HTMLDivElement>(null)
  const errorSummaryRef = useRef<HTMLDivElement>(null)
  const cancelFocus     = useRef<(() => void) | null>(null)

  useEffect(() => () => cancelFocus.current?.(), [])

  // 429: the send button waits out the server's Retry-After (the form is kept as it is).
  useEffect(() => {
    if (cooldownUntil === null) return
    const tick = setInterval(() => {
      const t = Date.now()
      setNow(t)
      if (t >= cooldownUntil) {
        setCooldownUntil(null)
        clearInterval(tick)
      }
    }, 1000)
    return () => clearInterval(tick)
  }, [cooldownUntil])

  const cooldownSeconds = cooldownUntil !== null ? Math.max(0, Math.ceil((cooldownUntil - now) / 1000)) : 0

  const set = useCallback(<K extends keyof AmbassadorApplicationFormData>(
    key: K,
    val: AmbassadorApplicationFormData[K],
  ) => {
    setForm((prev) => {
      const next = { ...prev, [key]: val }
      if (key === 'has_organized_events' && !val) {
        next.events_attendees_count = ''
      }
      return next
    })
    setErrors((prev) => {
      const next: AmbassadorFieldErrors = {}
      for (const [k, msg] of Object.entries(prev)) {
        const sameField = k === key || k.startsWith(`${String(key)}.`)
        const dependent = key === 'has_organized_events' && k === 'events_attendees_count'
        const upload = k === FILES_TOTAL_KEY && (key === 'cv_file' || key === 'student_id_file' || key === 'photo_file' || key === 'certificate_files')
        if (!sameField && !dependent && !upload) next[k] = msg
      }
      return next
    })
  }, [])

  const setCountry = useCallback((c: Country) => {
    setForm((prev) => ({ ...prev, country: c.name }))
    setErrors((prev) => ({ ...prev, country: undefined }))
  }, [])

  /** Normalises a field when the person leaves it (phone, social accounts), without clearing its error unless it changed. */
  const normalizeOnBlur = useCallback((key: 'mobile_phone' | SocialField) => {
    setForm((prev) => {
      const value = key === 'mobile_phone' ? normalizePhone(prev[key]) : normalizeSocial(key, prev[key])
      return value === prev[key] ? prev : { ...prev, [key]: value }
    })
  }, [])

  /** Focus the field once its step is on screen; without one (or if it never shows), bring the error summary into view. */
  const focusAfterRender = useCallback((key: string | undefined) => {
    cancelFocus.current?.()
    const showSummary = () => {
      const box = errorSummaryRef.current
      if (!box) return
      box.focus({ preventScroll: true })
      box.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    }
    if (key) {
      cancelFocus.current = focusFieldWhenReady(key, showSummary)
      return
    }
    const timer = setTimeout(showSummary, 300)
    cancelFocus.current = () => clearTimeout(timer)
  }, [])

  /** Shows `allErrors`, opens `step` (the earliest with an error) and marks every step with an error as not done. */
  const openStepWithErrors = useCallback((allErrors: AmbassadorFieldErrors, step: number) => {
    setErrors(allErrors)
    const errorSteps = stepsWithErrors(allErrors)
    setCompletedSteps((prev) => {
      const next = new Set(prev)
      errorSteps.forEach((s) => next.delete(s))
      return next
    })
    setCurrentStep(step)
    focusAfterRender(errorKeysOnStep(allErrors, step)[0])
  }, [focusAfterRender])

  const goToStep = (step: number) => {
    setCurrentStep(step)
    const firstKey = errorKeysOnStep(errors, step)[0]
    if (firstKey) focusAfterRender(firstKey)
    else topRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  const goNext = () => {
    const normalized = normalizeAmbassadorForm(form)
    setForm(normalized)
    const stepErrors = validateAmbassadorStep(currentStep, normalized)
    const merged = { ...withoutStep(errors, currentStep), ...stepErrors }
    if (Object.keys(stepErrors).length > 0) {
      openStepWithErrors(merged, currentStep)
      return
    }
    setErrors(merged)
    setCompletedSteps((prev) => new Set([...prev, currentStep]))

    let next = Math.min(currentStep + 1, STEPS.length)
    if (returnToReview) {
      const pending = stepsWithErrors(merged).filter((s) => s !== REVIEW_STEP && s !== currentStep)
      next = pending.find((s) => s > currentStep) ?? pending[0] ?? REVIEW_STEP
    }
    setCurrentStep(next)
    const firstKey = errorKeysOnStep(merged, next)[0]
    if (firstKey) focusAfterRender(firstKey)
    else topRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  const goPrev = () => {
    setCurrentStep((s) => Math.max(s - 1, 1))
    topRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  const handleSubmit = async () => {
    if (submitting || cooldownSeconds > 0) return

    // Last check of every step, on the values that will be sent.
    const normalized = normalizeAmbassadorForm(form)
    setForm(normalized)
    setSubmitFailure(null)
    const clientErrors = validateAmbassadorForm(normalized)
    if (Object.keys(clientErrors).length > 0) {
      const first = stepsWithErrors(clientErrors)[0] ?? REVIEW_STEP
      if (first !== REVIEW_STEP) setReturnToReview(true)
      openStepWithErrors(clientErrors, first)
      toast.error(describeFieldErrors(clientErrors), inlineToastOptions())
      return
    }

    setErrors({})
    setSubmitting(true)

    try {
      const result = await submitAmbassadorApplication(normalized)
      toast.success('تم إرسال طلبك بنجاح.')
      navigate('/ambassador/application-success', { state: result, replace: true })
    } catch (err: unknown) {
      // The form is never cleared and the page never changes on a failure: the person fixes and sends again.
      const failure = classifyAmbassadorSubmitError(err, { attachedBytes: attachedBytes(normalized) })
      if (import.meta.env.DEV) console.error('[ambassador-apply] submit failed', failure.kind, failure.status)

      if (failure.kind === 'rate_limit' && failure.retryAfterSeconds) {
        const until = Date.now() + failure.retryAfterSeconds * 1000
        setNow(Date.now())
        setCooldownUntil(until)
      }

      if (failure.goToStep !== null) {
        if (failure.goToStep !== REVIEW_STEP) setReturnToReview(true)
        openStepWithErrors(failure.fieldErrors, failure.goToStep)
      } else {
        setSubmitFailure(failure)
        focusAfterRender('submit_failure')
      }
      // The banner or the summary carries the details; the toast only points at them.
      if (failure.delivery === 'received') toast.message(failure.message, inlineToastOptions())
      else toast.error(failure.message, inlineToastOptions())
    } finally {
      setSubmitting(false)
    }
  }

  const pickCertificateFiles = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.accept = DOCUMENT_ACCEPT
    input.onchange = (e) => {
      const files = Array.from((e.target as HTMLInputElement).files ?? [])
      set('certificate_files', files)
    }
    input.click()
  }

  const errorStepSet = new Set(stepsWithErrors(errors))
  const otherErrorSteps = [...errorStepSet].filter((s) => s !== currentStep)

  /* ── Derived values ──────────────────────────────────────────────────── */
  const progress = (completedSteps.size / STEPS.length) * 100

  // Resolve the full Country object from the stored Arabic name so CountrySelect renders correctly
  const countryValue: Country | null = form.country
    ? (COUNTRIES.find((c) => c.name === form.country) ?? null)
    : null

  // The server accepts a birth date after 1950-01-01 and before today, and a graduation date within ten years.
  const today = new Date()
  const birthMax = isoDate(shiftDays(today, -1))
  const graduationMax = isoDate(shiftDays(new Date(today.getFullYear() + 10, today.getMonth(), today.getDate()), -1))

  /* ── Main render ─────────────────────────────────────────────────────── */
  return (
    <main className="bg-[#f4f7fb] pt-20" ref={topRef}>
      <PublicSeo
        title="طلب الانضمام لبرنامج السفراء"
        description="نموذج التقديم لبرنامج سفراء التحول الرقمي: بياناتك الشخصية والجامعية، اهتماماتك ومهاراتك التقنية، ودوافعك للانضمام يراجع الفريق طلبك ثم يتواصل معك."
        path="/ambassador/apply"
      />
      <PageHeader
        title="طلب الانضمام لبرنامج السفراء"
        breadcrumbs={[
          { label: 'الرئيسية', href: '/' },
          { label: 'سفراء التحول الرقمي', href: '/ambassador' },
          { label: 'تقديم الطلب' },
        ]}
      />

      <section className="px-4 py-12 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl">

          {/* ── Progress bar ─────────────────────────────────────────── */}
          <div className="mb-8">
            <div className="mb-3 flex items-center justify-between text-xs font-bold text-slate-500">
              <span>الخطوة {currentStep} من {STEPS.length}</span>
              <span>{Math.round(progress)}% مكتمل</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-200">
              <motion.div
                className="h-full rounded-full bg-gradient-to-l from-customBlue to-customBlue/70"
                initial={false}
                animate={{ width: `${progress}%` }}
                transition={{ duration: 0.35, ease: 'easeInOut' }}
              />
            </div>
          </div>

          {/* ── Step navigation mobile compact ─────────────────────── */}
          <div className="mb-8 flex items-center gap-3 sm:hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-deepBlue text-xs font-black text-white">
              {currentStep}
            </div>
            <div>
              <p className="text-sm font-black text-deepBlue">{STEPS[currentStep - 1].label}</p>
              <p className="text-xs text-slate-500">الخطوة {currentStep} من {STEPS.length}</p>
            </div>
          </div>

          {/* ── Steps that still need a fix (all screen sizes: the phone has no stepper) ── */}
          {otherErrorSteps.length > 0 && (
            <nav aria-label="خطوات تحتاج إلى تصحيح" className="mb-6 rounded-xl border border-red-200 bg-red-50 p-3 text-right">
              <p className="flex items-center gap-1.5 text-xs font-black text-red-700">
                <AlertCircle size={14} className="shrink-0" aria-hidden />
                خطوات تحتاج إلى تصحيح قبل الإرسال:
              </p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {otherErrorSteps.map((s) => {
                  const count = errorKeysOnStep(errors, s).length
                  return (
                    <li key={s}>
                      <button
                        type="button"
                        onClick={() => goToStep(s)}
                        className="min-h-[44px] rounded-lg bg-white px-3 py-2 text-right text-xs font-bold text-red-700 ring-1 ring-red-200 transition hover:bg-red-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                      >
                        الخطوة {s}: {STEP_LABEL[s]} ({count === 1 ? 'خطأ واحد' : `${count} أخطاء`})
                      </button>
                    </li>
                  )
                })}
              </ul>
            </nav>
          )}

          {/* ── Step navigation desktop flex-wrap (no scroll) ──────── */}
          <div className="mb-8 hidden sm:flex sm:flex-wrap sm:gap-2">
            {STEPS.map((s) => {
              const Icon   = s.icon
              const done     = completedSteps.has(s.id)
              const active   = s.id === currentStep
              const hasError = errorStepSet.has(s.id)
              // A future step is accessible only if all preceding steps are completed
              const locked = s.id > currentStep && !completedSteps.has(s.id) && !hasError

              const handleStepClick = () => {
                if (active) return

                if (locked) {
                  // Check every unfinished step before this one; stop at the first that still has a problem.
                  const normalized = normalizeAmbassadorForm(form)
                  setForm(normalized)
                  const passed: number[] = []
                  for (let i = 1; i < s.id; i++) {
                    if (completedSteps.has(i)) continue
                    const stepErrs = validateAmbassadorStep(i, normalized)
                    if (Object.keys(stepErrs).length > 0) {
                      setCompletedSteps((prev) => new Set([...prev, ...passed]))
                      openStepWithErrors({ ...withoutStep(errors, i), ...stepErrs }, i)
                      toast.error(`يرجى إكمال خطوة «${STEP_LABEL[i]}» بشكل صحيح قبل الانتقال إلى هذه الخطوة.`, inlineToastOptions())
                      return
                    }
                    passed.push(i)
                  }
                  setCompletedSteps((prev) => new Set([...prev, ...passed]))
                }

                goToStep(s.id)
              }

              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={handleStepClick}
                  aria-current={active ? 'step' : undefined}
                  aria-disabled={locked ? 'true' : undefined}
                  aria-label={`${s.label}${hasError ? ' (يحتاج إلى تصحيح)' : done ? ' (مكتمل)' : locked ? ' (مقفل)' : ''}`}
                  className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue focus-visible:ring-offset-2 ${
                    active
                      ? `bg-deepBlue text-white shadow-md ${hasError ? 'ring-2 ring-red-400' : ''}`
                      : hasError
                      ? 'cursor-pointer bg-red-50 text-red-700 ring-1 ring-red-200 hover:bg-red-100'
                      : done
                      ? 'cursor-pointer bg-customBlue/[0.08] text-customBlue hover:bg-customBlue/[0.14]'
                      : locked
                      ? 'cursor-not-allowed bg-white text-slate-300 ring-1 ring-slate-100'
                      : 'cursor-pointer bg-white text-slate-400 ring-1 ring-slate-100 hover:bg-slate-50 hover:text-slate-600'
                  }`}
                >
                  {hasError ? <AlertCircle size={12} aria-hidden /> : done && !active ? <Check size={12} /> : <Icon size={12} />}
                  {s.label}
                </button>
              )
            })}
          </div>

          {/* ── Step navigation hint ─────────────────────────────────── */}
          <div className="mb-8 flex items-start gap-2 rounded-xl border border-[#0077B6]/20 bg-[#0077B6]/[0.06] px-3.5 py-2.5 text-[11px] font-bold text-[#0077B6]">
            <Info size={14} className="mt-0.5 shrink-0" aria-hidden />
            <span>يمكنك التنقل بين الخطوات المكتملة بالنقر على اسم الخطوة.</span>
          </div>

          {/* ── Step card ────────────────────────────────────────────── */}
          <AnimatePresence mode="wait">
            <motion.div
              key={currentStep}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.25 }}
              className="rounded-3xl bg-white p-6 shadow-md ring-1 ring-slate-100 sm:p-8"
            >
              {/* Step header */}
              <div className="mb-6 border-b border-slate-100 pb-5">
                {(() => {
                  const step = STEPS[currentStep - 1]
                  const Icon = step.icon
                  return (
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-deepBlue/[0.07]">
                        <Icon className="text-deepBlue" size={20} />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-400">الخطوة {step.id}</p>
                        <h3 className="text-lg font-black text-deepBlue">{step.label}</h3>
                      </div>
                    </div>
                  )
                })()}
              </div>

              {/* Error summary of this step: appears when Next fails or the server refused a field shown here */}
              <div ref={errorSummaryRef} tabIndex={-1} className="scroll-mt-28 focus:outline-none">
                <ErrorSummary
                  errors={errors}
                  step={currentStep}
                  onPick={(key) => {
                    if (stepOfField(key) !== currentStep) setCurrentStep(stepOfField(key))
                    focusAfterRender(key)
                  }}
                />
              </div>

              {/* ── STEP CONTENT ── */}
              <div className="grid gap-5">

                {/* ── Step 1: Personal data ──────────────────────────── */}
                {currentStep === 1 && (
                  <>
                    <div className="grid gap-5 sm:grid-cols-2">
                      <Field name="full_name" label="الاسم الكامل" error={errors.full_name} required>
                        <Input
                          id="full_name"
                          value={form.full_name}
                          onChange={(v) => set('full_name', v)}
                          placeholder="الاسم بالكامل"
                          autoComplete="name"
                          hasError={!!errors.full_name}
                          required
                        />
                      </Field>
                      <Field name="email" label="البريد الإلكتروني" error={errors.email} required>
                        <Input
                          id="email"
                          value={form.email}
                          onChange={(v) => set('email', v)}
                          type="email"
                          placeholder="example@email.com"
                          dir="ltr"
                          inputMode="email"
                          autoComplete="email"
                          hasError={!!errors.email}
                          required
                        />
                      </Field>
                    </div>

                    <div className="grid gap-5 sm:grid-cols-2">
                      <Field
                        name="mobile_phone"
                        label="رقم الهاتف"
                        error={errors.mobile_phone}
                        required
                        hint="مع مفتاح الدولة، أرقام فقط. تُحذف المسافات والشرطات تلقائياً."
                      >
                        <Input
                          id="mobile_phone"
                          value={form.mobile_phone}
                          onChange={(v) => set('mobile_phone', v)}
                          onBlur={() => normalizeOnBlur('mobile_phone')}
                          placeholder="+967781681290"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                          dir="ltr"
                          hasHint
                          hasError={!!errors.mobile_phone}
                          required
                        />
                      </Field>
                      <Field name="nationality" label="الجنسية" error={errors.nationality} required>
                        <Input
                          id="nationality"
                          value={form.nationality}
                          onChange={(v) => set('nationality', v)}
                          placeholder="مثال: سعودي، يمني…"
                          hasError={!!errors.nationality}
                          required
                        />
                      </Field>
                    </div>

                    <div className="grid gap-5 sm:grid-cols-2">
                      <Field name="gender" label="الجنس" error={errors.gender} required>
                        <div id="gender" role="radiogroup" aria-required="true" aria-label="الجنس" aria-invalid={errors.gender ? 'true' : undefined} aria-describedby={errors.gender ? 'gender-error' : undefined} className="flex gap-3">
                          {GENDER_OPTIONS.map((g) => (
                            <button
                              key={g.value}
                              type="button"
                              role="radio"
                              aria-checked={form.gender === g.value}
                              onClick={() => set('gender', g.value)}
                              className={`h-14 flex-1 rounded-xl border font-bold text-sm transition ${
                                form.gender === g.value
                                  ? 'border-customBlue bg-customBlue text-white'
                                  : 'border-slate-200 bg-slate-50 text-deepBlue hover:border-customBlue/40'
                              }`}
                            >
                              {g.label}
                            </button>
                          ))}
                        </div>
                      </Field>

                      <div data-field="date_of_birth" className="scroll-mt-28">
                        <EmcDatePicker
                          label="تاريخ الميلاد"
                          value={form.date_of_birth}
                          onChange={(v) => set('date_of_birth', v)}
                          error={errors.date_of_birth}
                          layout="stacked"
                          minDate="1950-01-02"
                          maxDate={birthMax}
                          showPresets={false}
                        />
                      </div>
                    </div>

                    <div className="grid gap-5 sm:grid-cols-2">
                      <Field name="country" label="الدولة" error={errors.country} required>
                        <div className={errors.country ? 'rounded-xl ring-2 ring-red-300' : undefined}>
                          <CountrySelector value={countryValue} onChange={setCountry} />
                        </div>
                      </Field>
                      <Field name="city" label="المدينة" error={errors.city} required>
                        <Input
                          id="city"
                          value={form.city}
                          onChange={(v) => set('city', v)}
                          placeholder="المدينة"
                          hasError={!!errors.city}
                          required
                        />
                      </Field>
                    </div>
                  </>
                )}

                {/* ── Step 2: University ────────────────────────────── */}
                {currentStep === 2 && (
                  <>
                    <div className="grid gap-5 sm:grid-cols-2">
                      <Field name="university_name" label="اسم الجامعة" error={errors.university_name} required>
                        <Input
                          id="university_name"
                          value={form.university_name}
                          onChange={(v) => set('university_name', v)}
                          placeholder="اسم الجامعة"
                          hasError={!!errors.university_name}
                          required
                        />
                      </Field>
                      <Field name="university_type" label="نوع الجامعة" error={errors.university_type} optional>
                        <LabeledSelect
                          id="university_type"
                          value={form.university_type}
                          onChange={(v) => set('university_type', v)}
                          options={UNIVERSITY_TYPE_OPTIONS}
                          placeholder="اختر النوع"
                          hasError={!!errors.university_type}
                        />
                      </Field>
                    </div>

                    <div className="grid gap-5 sm:grid-cols-2">
                      <Field name="faculty" label="الكلية" error={errors.faculty} required>
                        <Input
                          id="faculty"
                          value={form.faculty}
                          onChange={(v) => set('faculty', v)}
                          placeholder="كلية الحاسب / الاقتصاد..."
                          hasError={!!errors.faculty}
                          required
                        />
                      </Field>
                      <Field name="major" label="التخصص" error={errors.major} required>
                        <Input
                          id="major"
                          value={form.major}
                          onChange={(v) => set('major', v)}
                          placeholder="علوم الحاسب / الهندسة..."
                          hasError={!!errors.major}
                          required
                        />
                      </Field>
                    </div>

                    <div className="grid gap-5 sm:grid-cols-2">
                      <Field name="study_year" label="السنة الدراسية" error={errors.study_year} required>
                        <Select
                          id="study_year"
                          value={form.study_year}
                          onChange={(v) => set('study_year', v)}
                          options={STUDY_YEARS}
                          placeholder="اختر السنة"
                          hasError={!!errors.study_year}
                        />
                      </Field>
                      <Field name="student_status" label="حالة الطالب" error={errors.student_status} optional>
                        <LabeledSelect
                          id="student_status"
                          value={form.student_status}
                          onChange={(v) => set('student_status', v)}
                          options={STUDENT_STATUS_OPTIONS}
                          placeholder="اختر الحالة"
                          hasError={!!errors.student_status}
                        />
                      </Field>
                    </div>

                    <div className="grid gap-5 sm:grid-cols-2">
                      <Field name="student_number" label="الرقم الجامعي" error={errors.student_number} optional>
                        <Input
                          id="student_number"
                          value={form.student_number}
                          onChange={(v) => set('student_number', v)}
                          placeholder="الرقم الجامعي"
                          dir="ltr"
                          hasError={!!errors.student_number}
                        />
                      </Field>
                      <div data-field="expected_graduation_date" className="scroll-mt-28">
                        <EmcDatePicker
                          label="التخرج المتوقع"
                          value={form.expected_graduation_date}
                          onChange={(v) => set('expected_graduation_date', v)}
                          error={errors.expected_graduation_date}
                          layout="stacked"
                          minDate={isoDate(today)}
                          maxDate={graduationMax}
                          showPresets={false}
                        />
                      </div>
                    </div>
                  </>
                )}

                {/* ── Step 3: Motivation ────────────────────────────── */}
                {currentStep === 3 && (
                  <>
                    <Field
                      name="motivation_why"
                      label="لماذا تريد أن تكون سفيراً للتحول الرقمي؟"
                      error={errors.motivation_why}
                      required
                      hint="50 حرف على الأقل"
                    >
                      <TextareaWithCounter
                        id="motivation_why"
                        value={form.motivation_why}
                        onChange={(v) => set('motivation_why', v)}
                        placeholder="شارك دوافعك وأسبابك..."
                        rows={5}
                        hasError={!!errors.motivation_why}
                        minLength={50}
                        maxLength={2000}
                      />
                    </Field>

                    <Field
                      name="contribution_what"
                      label="ما الذي ستضيفه لمجتمعك الجامعي كسفير؟"
                      error={errors.contribution_what}
                      required
                      hint="50 حرف على الأقل"
                    >
                      <TextareaWithCounter
                        id="contribution_what"
                        value={form.contribution_what}
                        onChange={(v) => set('contribution_what', v)}
                        placeholder="وصف تصورك لدورك ومساهمتك..."
                        rows={5}
                        hasError={!!errors.contribution_what}
                        minLength={50}
                        maxLength={2000}
                      />
                    </Field>

                    <Field
                      name="expected_gain"
                      label="ما الذي تتوقع اكتسابه من البرنامج؟"
                      error={errors.expected_gain}
                      required
                      hint="20 حرف على الأقل"
                    >
                      <TextareaWithCounter
                        id="expected_gain"
                        value={form.expected_gain}
                        onChange={(v) => set('expected_gain', v)}
                        placeholder="مهارات، شبكة علاقات، خبرات..."
                        rows={4}
                        hasError={!!errors.expected_gain}
                        minLength={20}
                        maxLength={2000}
                      />
                    </Field>

                    <Field name="biggest_achievement" label="أكبر إنجاز حققته" error={errors.biggest_achievement} optional>
                      <TextareaWithCounter
                        id="biggest_achievement"
                        value={form.biggest_achievement}
                        onChange={(v) => set('biggest_achievement', v)}
                        placeholder="إنجاز تفخر به..."
                        rows={3}
                        hasError={!!errors.biggest_achievement}
                        maxLength={2000}
                      />
                    </Field>

                    <Field name="biggest_challenge" label="أكبر تحدٍّ واجهته وكيف تغلبت عليه" error={errors.biggest_challenge} optional>
                      <TextareaWithCounter
                        id="biggest_challenge"
                        value={form.biggest_challenge}
                        onChange={(v) => set('biggest_challenge', v)}
                        placeholder="قصة تحدٍّ حقيقية..."
                        rows={3}
                        hasError={!!errors.biggest_challenge}
                        maxLength={2000}
                      />
                    </Field>

                    <div className="space-y-3 pt-2">
                      <p className="text-sm font-black text-deepBlue">الخبرات السابقة (اختر ما ينطبق)</p>
                      <Toggle checked={form.has_volunteer_experience}          onChange={(v) => set('has_volunteer_experience', v)}          label="سبق لي العمل التطوعي" />
                      <Toggle checked={form.has_event_organization_experience} onChange={(v) => set('has_event_organization_experience', v)} label="سبق لي تنظيم فعاليات" />
                      <Toggle checked={form.has_teaching_experience}           onChange={(v) => set('has_teaching_experience', v)}           label="سبق لي التدريس أو الإرشاد" />
                      <Toggle checked={form.has_student_club_involvement}      onChange={(v) => set('has_student_club_involvement', v)}      label="أنا عضو أو قيادي في نادٍ طلابي" />
                    </div>

                    <div className="border-t border-slate-100 pt-4">
                      <p className="text-sm font-black text-deepBlue">حساباتك على مواقع التواصل <OptionalBadge /></p>
                      <p className="mt-1 text-xs text-slate-500">
                        اكتب اسم المستخدم (مثل <span dir="ltr">@username</span>) أو رابط الحساب، وسنحوّله تلقائياً إلى رابط كامل.
                      </p>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {SOCIAL_INPUTS.map(({ key, label, placeholder }) => (
                        <Field key={key} name={key} label={label} error={errors[key]} optional>
                          <Input
                            id={key}
                            value={form[key]}
                            onChange={(v) => set(key, v)}
                            onBlur={() => normalizeOnBlur(key)}
                            placeholder={placeholder}
                            dir="ltr"
                            inputMode="url"
                            autoComplete="off"
                            hasError={!!errors[key]}
                          />
                        </Field>
                      ))}
                      <Field name="followers_count" label="عدد المتابعين (تقريباً)" error={errors.followers_count} optional>
                        <Input id="followers_count"  value={form.followers_count}  onChange={(v) => set('followers_count', v)}  placeholder="1000" type="number" inputMode="numeric" dir="ltr" hasError={!!errors.followers_count}  min={0} />
                      </Field>
                    </div>
                  </>
                )}

                {/* ── Step 4: Interests ─────────────────────────────── */}
                {currentStep === 4 && (
                  <Field name="interests" label="اختر مجالات اهتمامك (واحد على الأقل)" error={errors.interests} required>
                    <TagPicker id="interests" options={ALL_INTERESTS} selected={form.interests} onChange={(v) => set('interests', v)} hasError={!!errors.interests} />
                  </Field>
                )}

                {/* ── Step 5: Skills ────────────────────────────────── */}
                {currentStep === 5 && (
                  <Field name="skills" label="اختر مهاراتك الرئيسية (واحدة على الأقل)" error={errors.skills} required>
                    <TagPicker id="skills" options={ALL_SKILLS} selected={form.skills} onChange={(v) => set('skills', v)} hasError={!!errors.skills} />
                  </Field>
                )}

                {/* ── Step 6: Leadership ────────────────────────────── */}
                {currentStep === 6 && (
                  <>
                    <div className="space-y-3">
                      <p className="text-sm font-black text-deepBlue">الخبرة القيادية</p>
                      <Toggle checked={form.has_led_team}               onChange={(v) => set('has_led_team', v)}               label="قدت فريقاً من قبل" />
                      <Toggle checked={form.has_organized_events}       onChange={(v) => set('has_organized_events', v)}       label="نظمت فعاليات جماهيرية" />
                      <Toggle checked={form.has_represented_university} onChange={(v) => set('has_represented_university', v)} label="مثّلت جامعتك في فعاليات خارجية" />
                    </div>

                    {form.has_organized_events && (
                      <Field
                        name="events_attendees_count"
                        label="تقريباً كم عدد الحضور في أكبر فعالية نظمتها؟"
                        error={errors.events_attendees_count}
                        required
                      >
                        <Input
                          id="events_attendees_count"
                          value={form.events_attendees_count}
                          onChange={(v) => set('events_attendees_count', v)}
                          placeholder="مثال: 100"
                          type="number"
                          inputMode="numeric"
                          dir="ltr"
                          hasError={!!errors.events_attendees_count}
                          min={0}
                          required
                        />
                      </Field>
                    )}
                  </>
                )}

                {/* ── Step 7: Availability ──────────────────────────── */}
                {currentStep === 7 && (
                  <>
                    <Field
                      name="weekly_hours_available"
                      label="كم ساعة أسبوعياً يمكنك تخصيصها للبرنامج؟"
                      error={errors.weekly_hours_available}
                      required
                      hint="رقم صحيح بين 1 و 168"
                    >
                      <Input
                        hasHint
                        id="weekly_hours_available"
                        value={form.weekly_hours_available}
                        onChange={(v) => set('weekly_hours_available', v)}
                        type="number"
                        inputMode="numeric"
                        placeholder="مثال: 5"
                        dir="ltr"
                        hasError={!!errors.weekly_hours_available}
                        min={1}
                        max={168}
                        required
                      />
                    </Field>

                    <div className="space-y-3 pt-2">
                      <p className="text-sm font-black text-deepBlue">الإمكانات المتاحة</p>
                      <Toggle checked={form.can_attend_university_events} onChange={(v) => set('can_attend_university_events', v)} label="يمكنني حضور فعاليات داخل الجامعة" />
                      <Toggle checked={form.can_represent_emc_outside}    onChange={(v) => set('can_represent_emc_outside', v)}    label="يمكنني تمثيل EMC في فعاليات خارجية" />
                      <Toggle checked={form.can_travel}                   onChange={(v) => set('can_travel', v)}                   label="يمكنني السفر إذا تطلب البرنامج ذلك" />
                      <Toggle checked={form.owns_laptop}                  onChange={(v) => set('owns_laptop', v)}                  label="أمتلك حاسباً محمولاً" />
                      <Toggle checked={form.has_stable_internet}          onChange={(v) => set('has_stable_internet', v)}          label="أمتلك اتصالاً مستقراً بالإنترنت" />
                      <Toggle checked={form.can_attend_weekly_meetings}   onChange={(v) => set('can_attend_weekly_meetings', v)}   label="يمكنني حضور اجتماعات أسبوعية دورية" />
                    </div>
                  </>
                )}

                {/* ── Step 8: Volunteer experience ──────────────────── */}
                {currentStep === 8 && (
                  <Field name="volunteer_experience_types" label="أنواع الخبرة التطوعية التي لديك" error={errors.volunteer_experience_types} optional>
                    <TagPicker id="volunteer_experience_types" options={VOLUNTEER_TYPES} selected={form.volunteer_experience_types} onChange={(v) => set('volunteer_experience_types', v)} hasError={!!errors.volunteer_experience_types} />
                  </Field>
                )}

                {/* ── Step 9: Certifications ────────────────────────── */}
                {currentStep === 9 && (
                  <>
                    <Field
                      name="certifications"
                      label="الشهادات والدورات (اكتب كل شهادة في سطر)"
                      error={errors.certifications}
                      optional
                      hint="حتى 20 شهادة، وكل سطر 80 حرفاً كحد أقصى."
                    >
                      <TextareaWithCounter
                        id="certifications"
                        value={form.certifications.join('\n')}
                        onChange={(v) => set('certifications', v.split('\n'))}
                        placeholder={'Google Data Analytics Certificate\nAWS Cloud Practitioner\nScrum Fundamentals'}
                        rows={5}
                        hasError={!!errors.certifications}
                        maxLength={2000}
                      />
                    </Field>

                    <div data-field="certificate_files" className="scroll-mt-28">
                      <p id="certificate_files-label" className="mb-1 flex items-center gap-2 text-sm font-black text-deepBlue">
                        ملفات الشهادات <OptionalBadge />
                      </p>
                      <p id="certificate_files-hint" className="mb-2 text-xs text-slate-500">
                        PDF أو JPG أو PNG، حتى 10 ملفات، وكل ملف 5 ميغابايت كحد أقصى.
                      </p>
                      <div
                        role="button"
                        tabIndex={0}
                        aria-labelledby="certificate_files-label"
                        aria-describedby={errors.certificate_files ? 'certificate_files-hint certificate_files-error' : 'certificate_files-hint'}
                        aria-invalid={errors.certificate_files ? 'true' : undefined}
                        onClick={pickCertificateFiles}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            pickCertificateFiles()
                          }
                        }}
                        className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition hover:border-customBlue/50 hover:bg-customBlue/[0.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40 ${
                          errors.certificate_files ? 'border-red-400 bg-red-50/30' : 'border-slate-200 bg-slate-50'
                        }`}
                      >
                        <Upload className="mx-auto mb-2 text-slate-400" size={28} aria-hidden />
                        <p className="text-sm font-semibold text-slate-500">رفع ملفات الشهادات (يمكن اختيار أكثر من ملف)</p>
                        {form.certificate_files.length > 0 && (
                          <p className="mt-2 text-xs font-bold text-customBlue">{form.certificate_files.length} ملفات مختارة</p>
                        )}
                      </div>
                      {form.certificate_files.length > 0 && (
                        <div className="mt-2">
                          <ul className="space-y-1 text-right text-xs text-slate-600">
                            {form.certificate_files.map((f, i) => (
                              <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2">
                                <span className="min-w-0 truncate" dir="ltr">{f.name}</span>
                                <span className="shrink-0 text-slate-400">{formatBytes(f.size)}</span>
                              </li>
                            ))}
                          </ul>
                          <button
                            type="button"
                            onClick={() => set('certificate_files', [])}
                            className="mt-1 min-h-[44px] text-xs font-bold text-slate-500 underline underline-offset-2 hover:text-red-600"
                          >
                            إزالة الملفات
                          </button>
                        </div>
                      )}
                      {errors.certificate_files && (
                        <p id="certificate_files-error" className="mt-1.5 flex items-start gap-1 text-right text-[12px] font-bold text-red-600">
                          <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden />
                          <span>{errors.certificate_files}</span>
                        </p>
                      )}
                    </div>
                  </>
                )}

                {/* ── Step 10: Documents ────────────────────────────── */}
                {currentStep === 10 && (
                  <>
                    <div data-field="cv_file" className="scroll-mt-28">
                      <CvFileField required file={form.cv_file} onChange={(f) => set('cv_file', f)} error={errors.cv_file} />
                    </div>
                    <FileUploadZone
                      name="student_id_file"
                      label="بطاقة الطالب الجامعي (اختياري)"
                      file={form.student_id_file}
                      onFile={(f) => set('student_id_file', f)}
                      accept={DOCUMENT_ACCEPT}
                      error={errors.student_id_file}
                      hint="صورة واضحة (JPG أو PNG) أو ملف PDF، 5 ميغابايت كحد أقصى."
                    />
                    <div data-field="photo_file" className="scroll-mt-28">
                      <ImageUploadField
                        kind="avatar"
                        label="صورة شخصية رسمية (اختياري)"
                        name="photo_file"
                        file={form.photo_file}
                        onFileChange={(f) => set('photo_file', f)}
                        maxKb={AMBASSADOR_PHOTO_MAX_KB}
                        extensions={[...PHOTO_EXTENSIONS]}
                        error={errors.photo_file}
                        previewClassName="max-w-[12rem]"
                      />
                    </div>
                  </>
                )}

                {/* ── Step 11: Review & Submit ──────────────────────── */}
                {currentStep === 11 && (
                  <>
                    <div className="space-y-4 rounded-2xl bg-slate-50 p-5 text-sm">
                      <SummaryRow label="الاسم"             value={form.full_name} />
                      <SummaryRow label="البريد الإلكتروني" value={form.email} />
                      <SummaryRow label="الهاتف"            value={form.mobile_phone} />
                      <SummaryRow label="الجامعة"           value={form.university_name} />
                      <SummaryRow label="التخصص"            value={form.major} />
                      <SummaryRow label="السنة"             value={form.study_year} />
                      <SummaryRow label="الاهتمامات"        value={form.interests.join('، ')} />
                      <SummaryRow label="المهارات"          value={form.skills.join('، ')} />
                      <SummaryRow label="السيرة الذاتية"    value={form.cv_file?.name ?? '—'} />
                    </div>

                    <div data-field="agree_terms" className="scroll-mt-28">
                    <div
                      role="checkbox"
                      aria-checked={form.agree_terms}
                      aria-invalid={errors.agree_terms ? 'true' : undefined}
                      aria-describedby={errors.agree_terms ? 'agree_terms-error' : undefined}
                      tabIndex={0}
                      onClick={() => set('agree_terms', !form.agree_terms)}
                      onKeyDown={(e) => {
                        if (e.key === ' ' || e.key === 'Enter') {
                          e.preventDefault()
                          set('agree_terms', !form.agree_terms)
                        }
                      }}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border bg-slate-50 px-4 py-4 focus:outline-none focus:ring-2 focus:ring-customBlue/30 ${
                        errors.agree_terms ? 'border-red-400' : 'border-slate-200'
                      }`}
                    >
                      <div
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition ${
                          form.agree_terms ? 'border-customBlue bg-customBlue' : 'border-slate-300 bg-white'
                        }`}
                      >
                        {form.agree_terms && <Check size={12} className="text-white" />}
                      </div>
                      <p className="text-sm font-semibold text-slate-700">
                        أوافق على أن المعلومات المقدمة صحيحة، وأسمح لمنصة EMC باستخدام بياناتي لأغراض البرنامج.
                      </p>
                    </div>
                    {errors.agree_terms && (
                      <p id="agree_terms-error" className="mt-1.5 text-[12px] font-bold text-red-600">{errors.agree_terms}</p>
                    )}
                    </div>

                    {submitFailure && (
                      <div
                        data-field="submit_failure"
                        role={submitFailure.delivery === 'received' ? 'status' : 'alert'}
                        tabIndex={-1}
                        className={`scroll-mt-28 rounded-xl border p-4 text-right focus:outline-none focus-visible:ring-2 ${
                          submitFailure.delivery === 'received'
                            ? 'border-sky-200 bg-sky-50 text-sky-900 focus-visible:ring-sky-300'
                            : submitFailure.delivery === 'unknown'
                            ? 'border-amber-200 bg-amber-50 text-amber-900 focus-visible:ring-amber-300'
                            : 'border-red-200 bg-red-50 text-red-700 focus-visible:ring-red-300'
                        }`}
                      >
                        <p className="flex items-center gap-1.5 text-sm font-black">
                          {submitFailure.delivery === 'received'
                            ? <CheckCircle2 size={16} className="shrink-0" aria-hidden />
                            : <AlertCircle size={16} className="shrink-0" aria-hidden />}
                          {submitFailure.delivery === 'received'
                            ? 'طلبك وصلنا سابقًا'
                            : submitFailure.delivery === 'unknown' ? 'لم يكتمل الإرسال' : 'لم يُرسل الطلب'}
                        </p>
                        <p className="mt-1 text-[13px] font-semibold leading-relaxed">{submitFailure.message}</p>
                        {cooldownSeconds > 0 && (
                          <p className="mt-1 text-xs font-bold text-red-600" aria-live="polite">
                            يمكنك الإرسال مجدداً بعد {formatWait(cooldownSeconds)}.
                          </p>
                        )}
                      </div>
                    )}
                  </>
                )}

              </div>
            </motion.div>
          </AnimatePresence>

          {returnToReview && currentStep !== REVIEW_STEP && (
            <p className="mt-4 rounded-xl bg-slate-100 px-3.5 py-2.5 text-right text-xs font-bold text-slate-600">
              بعد التصحيح اضغط «التالي»: ننتقل بك إلى الخطأ التالي إن وُجد، ثم إلى «المراجعة والإرسال».
            </p>
          )}

          {/* ── Navigation buttons ──────────────────────────────────── */}
          <div className="mt-6 flex items-center justify-between gap-3">
            {currentStep > 1 ? (
              <button
                type="button"
                onClick={goPrev}
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-6 py-3.5 text-sm font-extrabold text-deepBlue transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50"
              >
                <ArrowRight size={16} />
                السابق
              </button>
            ) : (
              <Link
                to="/ambassador"
                className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-6 py-3.5 text-sm font-extrabold text-deepBlue transition hover:bg-slate-50"
              >
                <ArrowRight size={16} />
                رجوع
              </Link>
            )}

            {currentStep < STEPS.length ? (
              <button
                type="button"
                onClick={goNext}
                className="inline-flex items-center gap-2 rounded-2xl bg-customOrange px-8 py-3.5 text-sm font-extrabold text-white shadow-md transition hover:brightness-110"
              >
                التالي
                <ArrowLeft size={16} />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting || cooldownSeconds > 0}
                aria-busy={submitting || undefined}
                className="inline-flex items-center gap-2 rounded-2xl bg-customOrange px-8 py-3.5 text-sm font-extrabold text-white shadow-md transition hover:brightness-110 disabled:opacity-60"
              >
                {submitting ? 'جارٍ الإرسال...' : cooldownSeconds > 0 ? `أعد المحاولة بعد ${cooldownSeconds} ث` : 'إرسال الطلب'}
                {!submitting && cooldownSeconds === 0 && <ArrowLeft size={16} />}
              </button>
            )}
          </div>

        </div>
      </section>
    </main>
  )
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3 last:border-0 last:pb-0">
      <span className="font-bold text-slate-500">{label}</span>
      <span className="text-right font-semibold text-deepBlue">{value || '—'}</span>
    </div>
  )
}
