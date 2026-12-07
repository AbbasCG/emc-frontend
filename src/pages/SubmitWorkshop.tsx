
import axios from 'axios'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  Copy,
  Headphones,
  Home,
  Loader2,
  RotateCcw,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import PublicSeo from '@/components/public/PublicSeo'
import { submitWorkshopRequest } from '../api/workshopRequestsApi'
import AppAlert from '../components/ui/AppAlert'
import AppBadge from '../components/ui/AppBadge'
import AppButton from '../components/ui/AppButton'
import AppCheckboxGroup from '../components/ui/AppCheckboxGroup'
import AppFileUpload from '../components/ui/AppFileUpload'
import AppInput from '../components/ui/AppInput'
import AppRadioGroup from '../components/ui/AppRadioGroup'
import AppTextarea from '../components/ui/AppTextarea'
import EmcDatePicker from '../components/ui/EmcDatePicker'
import EmcTimePicker from '../components/ui/EmcTimePicker'

type ValidationErrors = Record<string, string[]>

type WorkshopFormValues = {
  requester_name: string
  requester_email: string
  requester_phone: string
  requester_department: string
  program_name: string
  speaker_name: string
  speaker_job_title: string
  topics: string
  target_audience: string
  proposed_date_1: string
  proposed_start_time_1: string
  proposed_end_time_1: string
  proposed_date_2: string
  proposed_start_time_2: string
  proposed_end_time_2: string
  proposed_date_3: string
  proposed_start_time_3: string
  proposed_end_time_3: string
  price_type: 'free' | 'paid'
  price_amount: string
}

const categories = [
  { id: 'academic', value: 'المسارات الأكاديمية والمهنية' },
  { id: 'international', value: 'التعلم الدولي والتبادل' },
  { id: 'language', value: 'معهد اللغة والتواصل' },
  { id: 'ai', value: 'الذكاء الاصطناعي والتمكين الرقمي' },
  { id: 'career', value: 'تطوير المهارات والمسار المهني' },
  { id: 'leadership', value: 'القيادة وريادة الأعمال' },
  { id: 'knowledge', value: 'مساحات الوعي والمعرفة' },
  { id: 'wellbeing', value: 'الصحة النفسية ونمط الحياة' },
  { id: 'finance', value: 'الوعي المالي' },
  { id: 'experiential', value: 'التعلم التجريبي والأنشطة الميدانية' },
  { id: 'futureMinds', value: 'تطوير الأطفال والناشئة Future Minds' },
  { id: 'partnerships', value: 'الشراكات والتعاون الاستراتيجي' },
] as const

const locationTypes = [
  { id: 'center', value: 'مقر المركز' },
  { id: 'googleMeet', value: 'Google Meet' },
  { id: 'zoom', value: 'Zoom' },
  { id: 'other', value: 'أخرى' },
] as const

const STEP_IDS = ['requester', 'workshop', 'execution', 'review'] as const

const initialForm: WorkshopFormValues = {
  requester_name: '',
  requester_email: '',
  requester_phone: '',
  requester_department: '',
  program_name: '',
  speaker_name: '',
  speaker_job_title: '',
  topics: '',
  target_audience: '',
  proposed_date_1: '',
  proposed_start_time_1: '',
  proposed_end_time_1: '',
  proposed_date_2: '',
  proposed_start_time_2: '',
  proposed_end_time_2: '',
  proposed_date_3: '',
  proposed_start_time_3: '',
  proposed_end_time_3: '',
  price_type: 'free',
  price_amount: '',
}

const stepAnimation = {
  initial: { opacity: 0, x: -18 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: 18 },
  transition: { duration: 0.26, ease: [0.22, 0.61, 0.36, 1] as const },
}

const glassCard = 'emc-glass-premium rounded-3xl'
const helpCardHoverShadow = 'hover:shadow-[0_24px_56px_-14px_rgba(12,42,75,0.22)]'
const GENERAL_CONTACT_PATH = '/contact#general-contact-form'

/** Ring length for r=54 in viewBox 0 0 120 120 */
const RING_LEN = 2 * Math.PI * 54

function WorkshopSuccessCelebration({
  open,
  onReset,
}: {
  open: boolean
  onReset: () => void
}) {
  const { t, i18n } = useTranslation()
  const isRTL = i18n.language.startsWith('ar')

  const particles = Array.from({ length: 18 }, (_, i) => ({
    id: i,
    left: `${12 + (i * 41) % 76}%`,
    top: `${8 + (i * 29) % 72}%`,
    delay: i * 0.035,
    wide: i % 3 === 0,
    tone: i % 2 === 0 ? '#0077B6' : '#F28C00',
  }))

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="success-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="workshop-success-title"
          aria-describedby="workshop-success-desc"
          dir={isRTL ? 'rtl' : 'ltr'}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.28 }}
          className="fixed inset-0 z-[200] flex items-center justify-center bg-[#0F172A]/55 px-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 10 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="relative w-full max-w-md overflow-hidden rounded-3xl border border-white/70 bg-white/95 shadow-[0_28px_80px_-16px_rgba(12,42,75,0.35)] ring-1 ring-[#0077B6]/15 backdrop-blur-xl"
          >
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_80%_0%,rgba(0,119,182,0.14),transparent_50%),radial-gradient(ellipse_at_10%_90%,rgba(242,140,0,0.12),transparent_48%)]" />

            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {particles.map((p) => (
                <motion.span
                  key={p.id}
                  className="absolute rounded-full opacity-0 shadow-sm"
                  style={{
                    left: p.left,
                    top: p.top,
                    width: p.wide ? 10 : 6,
                    height: p.wide ? 10 : 6,
                    background: p.tone,
                  }}
                  initial={{ opacity: 0, scale: 0, y: 12 }}
                  animate={{
                    opacity: [0, 0.85, 0.35],
                    scale: [0, 1, 0.85],
                    y: [12, -28, -12],
                  }}
                  transition={{
                    duration: 1.15,
                    delay: 0.25 + p.delay,
                    ease: [0.22, 0.61, 0.36, 1],
                  }}
                />
              ))}
            </div>

            <div className="relative px-8 pb-9 pt-10 text-center">
              <div className="relative mx-auto mb-8 flex h-[120px] w-[120px] items-center justify-center">
                <svg
                  width={120}
                  height={120}
                  viewBox="0 0 120 120"
                  className="-rotate-90 shrink-0 overflow-visible"
                  aria-hidden
                >
                  <defs>
                    <linearGradient id="workshopSuccessRing" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#0077B6" />
                      <stop offset="100%" stopColor="#F28C00" />
                    </linearGradient>
                  </defs>
                  <circle cx="60" cy="60" r="54" fill="none" stroke="#e2e8f0" strokeWidth="5" />
                  <motion.circle
                    cx="60"
                    cy="60"
                    r="54"
                    fill="none"
                    stroke="url(#workshopSuccessRing)"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={RING_LEN}
                    initial={{ strokeDashoffset: RING_LEN }}
                    animate={{ strokeDashoffset: 0 }}
                    transition={{ duration: 0.72, ease: [0.22, 0.61, 0.36, 1], delay: 0.08 }}
                  />
                </svg>

                <motion.div
                  className="absolute inset-0 m-auto grid h-[72px] w-[72px] place-items-center rounded-full bg-gradient-to-br from-emerald-400 via-emerald-500 to-emerald-700 shadow-[0_14px_36px_rgba(16,185,129,0.45)] ring-4 ring-white"
                  initial={{ scale: 0, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 22, delay: 0.58 }}
                >
                  <motion.div
                    initial={{ scale: 0, rotate: -45 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 20, delay: 0.72 }}
                  >
                    <Check className="h-10 w-10 text-white" strokeWidth={3} aria-hidden />
                  </motion.div>
                </motion.div>
              </div>

              <h2 id="workshop-success-title" className="text-xl font-black leading-snug text-[#0C2A4B] sm:text-2xl">
                {t('workshopSubmit.success.title')}
              </h2>
              <p id="workshop-success-desc" className="mx-auto mt-4 max-w-sm text-[14px] font-semibold leading-relaxed text-muted-600">
                {t('workshopSubmit.success.description')}
              </p>

              <div className="mt-9 flex flex-col gap-3 sm:flex-row-reverse sm:justify-center">
                <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }}>
                  <Link
                    to="/"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-slate-200 bg-white px-6 py-3 text-[13px] font-black text-[#0C2A4B] shadow-sm transition hover:border-[#0077B6]/35 hover:bg-slate-50 sm:w-auto"
                  >
                    <Home className="h-4 w-4 text-[#0077B6]" aria-hidden />
                    {t('workshopSubmit.success.home')}
                  </Link>
                </motion.div>
                <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }}>
                  <button
                    type="button"
                    onClick={onReset}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-[#0077B6] to-[#1e7aad] px-6 py-3 text-[13px] font-black text-white shadow-[0_14px_32px_rgba(0,119,182,0.38)] transition hover:brightness-[1.05] sm:w-auto"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden />
                    {t('workshopSubmit.success.newRequest')}
                  </button>
                </motion.div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}

export default function SubmitWorkshop() {
  const { t, i18n } = useTranslation()
  const language = i18n.language
  const isRTL = language.startsWith('ar')
  const textAlign = isRTL ? 'text-right' : 'text-left'

  const stepMeta = STEP_IDS.map((id) => ({
    id: STEP_IDS.indexOf(id) + 1,
    title: t(`workshopSubmit.steps.${id}.title`),
    hint: t(`workshopSubmit.steps.${id}.hint`),
  }))

  const [step, setStep] = useState(1)
  const formTopRef = useRef<HTMLDivElement>(null)
  const [form, setForm] = useState<WorkshopFormValues>(initialForm)
  const [selectedCategories, setSelectedCategories] = useState<string[]>([])
  const [selectedLocations, setSelectedLocations] = useState<string[]>([])
  const [speakerPhoto, setSpeakerPhoto] = useState<File | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [validationErrors, setValidationErrors] = useState<ValidationErrors>({})
  const [apiError, setApiError] = useState('')
  const [submissionSuccess, setSubmissionSuccess] = useState(false)

  useEffect(() => {
    formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [step])

  useEffect(() => {
    if (!submissionSuccess) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [submissionSuccess])

  function resetWizard() {
    setSubmissionSuccess(false)
    setForm(initialForm)
    setSelectedCategories([])
    setSelectedLocations([])
    setSpeakerPhoto(null)
    setStep(1)
    setValidationErrors({})
    setApiError('')
  }

  const updateField = (name: keyof WorkshopFormValues, value: string) => {
    setForm((previous) => {
      const next = { ...previous, [name]: value }
      if (name === 'price_type' && value === 'free') next.price_amount = ''
      return next
    })
    setApiError('')
  }

  const getError = (...keys: string[]) => keys.map((key) => validationErrors[key]?.[0]).find(Boolean)

  const validateStep = (targetStep = step) => {
    const errors: ValidationErrors = {}
    const required = (key: keyof WorkshopFormValues, message: string) => {
      if (!form[key].trim()) errors[key] = [message]
    }

    if (targetStep === 1) {
      required('requester_name', t('workshopSubmit.validation.requesterName'))
      required('requester_email', t('workshopSubmit.validation.requesterEmail'))
      required('requester_phone', t('workshopSubmit.validation.requesterPhone'))
      required('requester_department', t('workshopSubmit.validation.requesterDepartment'))
    }

    if (targetStep === 2) {
      required('program_name', t('workshopSubmit.validation.programName'))
      required('speaker_name', t('workshopSubmit.validation.speakerName'))
      required('speaker_job_title', t('workshopSubmit.validation.speakerJobTitle'))
      if (selectedCategories.length === 0) {
        errors.categories = [t('workshopSubmit.validation.categories')]
      }
    }

    if (targetStep === 3) {
      required('topics', t('workshopSubmit.validation.topics'))
      required('target_audience', t('workshopSubmit.validation.targetAudience'))
      required('proposed_date_1', t('workshopSubmit.validation.date1'))
      required('proposed_start_time_1', t('workshopSubmit.validation.startTime1'))
      required('proposed_end_time_1', t('workshopSubmit.validation.endTime1'))

      if (selectedLocations.length === 0) {
        errors.location_types = [t('workshopSubmit.validation.locationTypes')]
      }

      ;([1, 2, 3] as const).forEach((n) => {
        const startKey = `proposed_start_time_${n}` as keyof WorkshopFormValues
        const endKey = `proposed_end_time_${n}` as keyof WorkshopFormValues
        const s = form[startKey]
        const e = form[endKey]
        if (s && e && e <= s) {
          errors[endKey] = [t('workshopSubmit.validation.endAfterStart')]
        }
      })
    }

    if (targetStep === 4 && form.price_type === 'paid') {
      required('price_amount', t('workshopSubmit.validation.priceAmount'))
    }

    return errors
  }

  const goToNextStep = () => {
    const errors = validateStep()
    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors)
      setApiError(t('workshopSubmit.validation.completeStep'))
      return
    }

    setValidationErrors({})
    setApiError('')
    setStep((current) => Math.min(current + 1, 4))
  }

  const goToPreviousStep = () => {
    setValidationErrors({})
    setApiError('')
    setStep((current) => Math.max(current - 1, 1))
  }

  function copySlot1ToAll() {
    setForm((prev) => ({
      ...prev,
      proposed_date_2: prev.proposed_date_1,
      proposed_start_time_2: prev.proposed_start_time_1,
      proposed_end_time_2: prev.proposed_end_time_1,
      proposed_date_3: prev.proposed_date_1,
      proposed_start_time_3: prev.proposed_start_time_1,
      proposed_end_time_3: prev.proposed_end_time_1,
    }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setApiError('')
    setSubmissionSuccess(false)

    const allErrors = [1, 2, 3, 4].reduce<ValidationErrors>(
      (errors, currentStep) => ({ ...errors, ...validateStep(currentStep) }),
      {},
    )

    if (Object.keys(allErrors).length > 0) {
      setValidationErrors(allErrors)
      setApiError(t('workshopSubmit.validation.reviewBeforeSubmit'))
      const firstBroken = ([1, 2, 3, 4] as const).find((s) => Object.keys(validateStep(s)).length > 0)
      setStep(firstBroken ?? step)
      return
    }

    const payload = new FormData()
    const skipKeys = new Set([
      'proposed_start_time_1',
      'proposed_end_time_1',
      'proposed_start_time_2',
      'proposed_end_time_2',
      'proposed_start_time_3',
      'proposed_end_time_3',
    ])

    Object.entries(form).forEach(([key, value]) => {
      if (!skipKeys.has(key)) payload.append(key, value)
    })

    ;([1, 2, 3] as const).forEach((n) => {
      const s = form[`proposed_start_time_${n}` as keyof WorkshopFormValues]
      const e = form[`proposed_end_time_${n}` as keyof WorkshopFormValues]
      if (s && e) payload.set(`proposed_time_${n}`, `${s} - ${e}`)
      else if (s) payload.set(`proposed_time_${n}`, s)
    })

    // Keep the original Arabic values sent to the backend.
    selectedCategories.forEach((category) => payload.append('categories[]', category))
    selectedLocations.forEach((locationType) => payload.append('location_types[]', locationType))
    if (speakerPhoto) payload.append('speaker_photo', speakerPhoto)

    try {
      setIsSubmitting(true)
      await submitWorkshopRequest(payload)
      setValidationErrors({})
      setSubmissionSuccess(true)
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 422) {
        const backendErrors = error.response.data?.errors ?? {}
        setValidationErrors(backendErrors)
        setApiError(error.response.data?.message ?? t('workshopSubmit.errors.invalidData'))
        return
      }

      setApiError(t('workshopSubmit.errors.submitFailed'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const progressPct = Math.round((step / 4) * 100)

  const getCategoryLabel = (value: string) => {
    const category = categories.find((item) => item.value === value)
    return category ? t(`workshopSubmit.categories.${category.id}`) : value
  }

  const getLocationLabel = (value: string) => {
    const location = locationTypes.find((item) => item.value === value)
    return location ? t(`workshopSubmit.locations.${location.id}`) : value
  }

  const previewRows = [
    { label: t('workshopSubmit.preview.name'), value: form.requester_name },
    { label: t('workshopSubmit.preview.email'), value: form.requester_email },
    { label: t('workshopSubmit.preview.phone'), value: form.requester_phone },
    { label: t('workshopSubmit.preview.program'), value: form.program_name },
    {
      label: t('workshopSubmit.preview.category'),
      value: selectedCategories.length
        ? selectedCategories.slice(0, 2).map(getCategoryLabel).join(t('workshopSubmit.common.listSeparator')) +
          (selectedCategories.length > 2 ? '…' : '')
        : '',
    },
    {
      label: t('workshopSubmit.preview.location'),
      value: selectedLocations.length
        ? selectedLocations.map(getLocationLabel).join(t('workshopSubmit.common.listSeparator'))
        : '',
    },
    {
      label: t('workshopSubmit.preview.firstDate'),
      value: form.proposed_date_1
        ? [
            form.proposed_date_1,
            form.proposed_start_time_1 && form.proposed_end_time_1
              ? `${form.proposed_start_time_1} - ${form.proposed_end_time_1}`
              : form.proposed_start_time_1,
          ]
            .filter(Boolean)
            .join(' · ')
        : '',
    },
  ]

  const previewHasData =
    previewRows.some((r) => r.value.trim()) ||
    selectedCategories.length > 0 ||
    selectedLocations.length > 0 ||
    form.requester_department.trim().length > 0

  const categoryOptions = categories.map((category) => ({
    label: t(`workshopSubmit.categories.${category.id}`),
    value: category.value,
  }))

  const locationOptions = locationTypes.map((locationType) => ({
    label: t(`workshopSubmit.locations.${locationType.id}`),
    value: locationType.value,
  }))

  return (
    <main dir={isRTL ? 'rtl' : 'ltr'} className="min-h-screen bg-paper pb-24 pt-[5.25rem]">
      <PublicSeo
        title={t('workshopSubmit.seo.title')}
        description={t('workshopSubmit.seo.description')}
        path="/submit-workshop"
      />

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="emc-dawn relative overflow-hidden rounded-3xl border border-white/10 px-6 py-8 text-white shadow-emc-lg sm:px-9 sm:py-9"
        >
          <div className={cn('relative', textAlign)}>
            <nav
              aria-label={t('workshopSubmit.breadcrumb.ariaLabel')}
              className="flex flex-wrap items-center gap-2 text-[13px] font-bold text-ice/85"
            >
              <Link to="/" className="transition hover:text-white">
                {t('workshopSubmit.breadcrumb.home')}
              </Link>
              <ChevronLeft
                className={cn('h-4 w-4 shrink-0 text-amber', isRTL ? 'rotate-180' : '')}
                aria-hidden
              />
              <span className="text-white">{t('workshopSubmit.breadcrumb.current')}</span>
            </nav>

            <h1 className="mt-4 font-display text-2xl font-black leading-tight tracking-tight sm:text-3xl">
              {t('workshopSubmit.hero.title')}
            </h1>
            <p className="mt-4 max-w-2xl text-[14px] font-semibold leading-relaxed text-ice/85">
              {t('workshopSubmit.hero.description')}
            </p>
          </div>
        </motion.div>

        <div className="mt-8 space-y-5" aria-live="polite">
          {submissionSuccess ? (
            <span className="sr-only">
              {`${t('workshopSubmit.success.title')}. ${t('workshopSubmit.success.description')}`}
            </span>
          ) : null}

          {apiError && (
            <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
              <AppAlert
                type="error"
                title={t('workshopSubmit.errors.alertTitle')}
                message={apiError}
                dismissible
                onDismiss={() => setApiError('')}
              />
            </motion.div>
          )}
        </div>

        <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <div ref={formTopRef} />

            <motion.div
              layout
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
              className={cn(glassCard, 'overflow-hidden')}
            >
              <div className="border-b border-slate-200/70 bg-gradient-to-l from-white via-slate-50/80 to-white px-6 py-6 sm:px-8">
                <div className="hidden lg:block">
                  <div className="relative mb-8">
                    <div
                      className="absolute end-[12%] start-[12%] top-[22px] z-0 h-[5px] rounded-full bg-gradient-to-l from-slate-200 via-[#0077B6]/25 to-slate-200"
                      aria-hidden
                    />
                    <div className="relative z-[1] grid grid-cols-4 gap-2">
                      {stepMeta.map((meta) => {
                        const done = step > meta.id
                        const active = step === meta.id

                        return (
                          <div key={meta.id} className="flex flex-col items-center text-center">
                            <motion.span
                              layout
                              className={cn(
                                'grid h-11 w-11 place-items-center rounded-2xl text-[13px] font-black shadow-md ring-2 ring-white transition',
                                done && 'bg-gradient-to-br from-emerald-500 to-emerald-600 text-white',
                                active &&
                                  !done &&
                                  'bg-gradient-to-br from-[#F28C00] to-amber-600 text-white shadow-[0_12px_28px_rgba(242,140,0,0.35)]',
                                !done && !active && 'border border-slate-200 bg-white text-slate-500',
                              )}
                            >
                              {done ? <Check className="h-5 w-5" aria-hidden /> : meta.id}
                            </motion.span>
                            <p className="mt-3 hidden text-[11px] font-black leading-snug text-[#0C2A4B] lg:block">
                              {meta.title}
                            </p>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#0077B6]/20 bg-[#0077B6]/[0.07] px-4 py-3">
                    <span className="text-[12px] font-black text-[#0C2A4B]">
                      {t('workshopSubmit.progress.label')}
                    </span>
                    <span className="text-sm font-black text-[#0077B6]">{progressPct}%</span>
                  </div>

                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200/90">
                    <motion.div
                      className="emc-daylight h-full rounded-full"
                      initial={false}
                      animate={{ width: `${progressPct}%` }}
                      transition={{ type: 'spring', stiffness: 320, damping: 34 }}
                    />
                  </div>
                </div>

                <div className="lg:hidden">
                  <div className="space-y-3">
                    {stepMeta.map((meta) => {
                      const done = step > meta.id
                      const active = step === meta.id

                      return (
                        <div
                          key={meta.id}
                          className={cn(
                            'flex items-center gap-3 rounded-2xl border px-4 py-3 transition',
                            active && 'border-[#0077B6]/45 bg-[#0077B6]/[0.06] shadow-sm',
                            done && !active && 'border-emerald-200/80 bg-emerald-50/50',
                            !done && !active && 'border-slate-200/80 bg-white/90',
                          )}
                        >
                          <span
                            className={cn(
                              'grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[12px] font-black',
                              done && 'bg-emerald-600 text-white',
                              active && !done && 'bg-[#F28C00] text-white',
                              !done && !active && 'bg-slate-100 text-slate-600',
                            )}
                          >
                            {done ? <Check className="h-4 w-4" aria-hidden /> : meta.id}
                          </span>

                          <div className={cn('min-w-0 flex-1', textAlign)}>
                            <p className="text-[13px] font-black text-[#0C2A4B]">{meta.title}</p>
                            <p className="text-[11px] font-semibold text-muted-600">{meta.hint}</p>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  <div className="mt-4 flex items-center justify-between rounded-2xl bg-slate-100/90 px-4 py-2.5">
                    <span className="text-[11px] font-black text-slate-700">
                      {t('workshopSubmit.progress.label')}
                    </span>
                    <span className="text-[13px] font-black text-[#0077B6]">{progressPct}%</span>
                  </div>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-8 px-6 py-8 sm:px-8">
                <AnimatePresence mode="wait">
                  {step === 1 && (
                    <motion.div key="requester" {...stepAnimation} className="space-y-6">
                      <header className={textAlign}>
                        <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#0077B6]">
                          {t('workshopSubmit.stepCounter', { current: 1 })}
                        </p>
                        <h2 className="mt-2 text-xl font-black text-[#0C2A4B]">
                          {t('workshopSubmit.steps.requester.title')}
                        </h2>
                        <p className="mt-2 text-[13px] font-semibold text-muted-600">
                          {t('workshopSubmit.sections.requesterDescription')}
                        </p>
                      </header>

                      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                        <AppInput
                          variant="emc"
                          label={t('workshopSubmit.fields.requesterName')}
                          name="requester_name"
                          value={form.requester_name}
                          onChange={(value) => updateField('requester_name', value)}
                          placeholder={t('workshopSubmit.placeholders.requesterName')}
                          error={getError('requester_name')}
                          required
                          icon="user"
                        />
                        <AppInput
                          variant="emc"
                          label={t('workshopSubmit.fields.email')}
                          name="requester_email"
                          type="email"
                          value={form.requester_email}
                          onChange={(value) => updateField('requester_email', value)}
                          placeholder="name@example.com"
                          error={getError('requester_email')}
                          required
                          icon="mail"
                        />
                        <AppInput
                          variant="emc"
                          label={t('workshopSubmit.fields.phone')}
                          name="requester_phone"
                          type="tel"
                          value={form.requester_phone}
                          onChange={(value) => updateField('requester_phone', value)}
                          placeholder={t('workshopSubmit.placeholders.phone')}
                          error={getError('requester_phone')}
                          required
                          icon="phone"
                        />
                        <AppInput
                          variant="emc"
                          label={t('workshopSubmit.fields.department')}
                          name="requester_department"
                          value={form.requester_department}
                          onChange={(value) => updateField('requester_department', value)}
                          placeholder={t('workshopSubmit.placeholders.department')}
                          error={getError('requester_department')}
                          required
                          icon="text"
                        />
                      </div>
                    </motion.div>
                  )}

                  {step === 2 && (
                    <motion.div key="program" {...stepAnimation} className="space-y-6">
                      <header className={textAlign}>
                        <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#0077B6]">
                          {t('workshopSubmit.stepCounter', { current: 2 })}
                        </p>
                        <h2 className="mt-2 text-xl font-black text-[#0C2A4B]">
                          {t('workshopSubmit.steps.workshop.title')}
                        </h2>
                        <p className="mt-2 text-[13px] font-semibold text-muted-600">
                          {t('workshopSubmit.sections.workshopDescription')}
                        </p>
                      </header>

                      <AppInput
                        variant="emc"
                        label={t('workshopSubmit.fields.programName')}
                        name="program_name"
                        value={form.program_name}
                        onChange={(value) => updateField('program_name', value)}
                        placeholder={t('workshopSubmit.placeholders.programName')}
                        error={getError('program_name')}
                        required
                        icon="text"
                      />

                      <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4">
                        <AppCheckboxGroup
                          label={t('workshopSubmit.fields.categories')}
                          name="categories"
                          options={categoryOptions}
                          selected={selectedCategories}
                          onChange={setSelectedCategories}
                          error={getError('categories', 'categories[]')}
                          required
                          columns={2}
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                        <AppInput
                          variant="emc"
                          label={t('workshopSubmit.fields.speakerName')}
                          name="speaker_name"
                          value={form.speaker_name}
                          onChange={(value) => updateField('speaker_name', value)}
                          placeholder={t('workshopSubmit.placeholders.speakerName')}
                          error={getError('speaker_name')}
                          required
                          icon="user"
                        />
                        <AppInput
                          variant="emc"
                          label={t('workshopSubmit.fields.speakerJobTitle')}
                          name="speaker_job_title"
                          value={form.speaker_job_title}
                          onChange={(value) => updateField('speaker_job_title', value)}
                          placeholder={t('workshopSubmit.placeholders.speakerJobTitle')}
                          error={getError('speaker_job_title')}
                          required
                          icon="text"
                        />
                      </div>

                      <AppFileUpload
                        label={t('workshopSubmit.fields.speakerPhoto')}
                        name="speaker_photo"
                        file={speakerPhoto}
                        onChange={setSpeakerPhoto}
                        accept="image/*"
                        hint={t('workshopSubmit.hints.speakerPhoto')}
                        error={getError('speaker_photo')}
                      />
                    </motion.div>
                  )}

                  {step === 3 && (
                    <motion.div key="details" {...stepAnimation} className="space-y-6">
                      <header className={textAlign}>
                        <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#0077B6]">
                          {t('workshopSubmit.stepCounter', { current: 3 })}
                        </p>
                        <h2 className="mt-2 text-xl font-black text-[#0C2A4B]">
                          {t('workshopSubmit.steps.execution.title')}
                        </h2>
                        <p className="mt-2 text-[13px] font-semibold text-muted-600">
                          {t('workshopSubmit.sections.executionDescription')}
                        </p>
                      </header>

                      <AppTextarea
                        variant="emc"
                        label={t('workshopSubmit.fields.topics')}
                        name="topics"
                        value={form.topics}
                        onChange={(value) => updateField('topics', value)}
                        placeholder={t('workshopSubmit.placeholders.topics')}
                        error={getError('topics')}
                        required
                        rows={5}
                        maxLength={1000}
                      />

                      <AppTextarea
                        variant="emc"
                        label={t('workshopSubmit.fields.targetAudience')}
                        name="target_audience"
                        value={form.target_audience}
                        onChange={(value) => updateField('target_audience', value)}
                        placeholder={t('workshopSubmit.placeholders.targetAudience')}
                        error={getError('target_audience')}
                        required
                        rows={3}
                        maxLength={500}
                      />

                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#0077B6]/20 bg-[#0077B6]/[0.04] px-4 py-3">
                          <p className="text-[12px] font-black uppercase tracking-[0.14em] text-[#0077B6]">
                            {t('workshopSubmit.schedule.heading')}
                          </p>

                          {(form.proposed_date_1 || form.proposed_start_time_1) && (
                            <button
                              type="button"
                              onClick={copySlot1ToAll}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[#0077B6]/30 bg-white px-3 py-1.5 text-[11px] font-black text-[#0077B6] transition hover:bg-[#0077B6] hover:text-white"
                            >
                              <Copy className="h-3 w-3" aria-hidden />
                              {t('workshopSubmit.schedule.copyToAll')}
                            </button>
                          )}
                        </div>

                        {([1, 2, 3] as const).map((n) => {
                          const startTime = form[`proposed_start_time_${n}` as keyof WorkshopFormValues]
                          const endTime = form[`proposed_end_time_${n}` as keyof WorkshopFormValues]
                          const endTimeErr = getError(`proposed_end_time_${n}`)
                          const timingInvalid = startTime && endTime && endTime <= startTime && !endTimeErr

                          return (
                            <div key={n} className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4">
                              <p className={cn('mb-3 text-[12px] font-black text-[#0C2A4B]', textAlign)}>
                                {t(`workshopSubmit.schedule.options.${n}`)}
                                {n !== 1 && (
                                  <span className={cn('font-semibold text-muted-500', isRTL ? 'mr-1.5' : 'ml-1.5')}>
                                    ({t('workshopSubmit.common.optional')})
                                  </span>
                                )}
                              </p>

                              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                <EmcDatePicker
                                  label={t('workshopSubmit.fields.date')}
                                  layout="stacked"
                                  value={form[`proposed_date_${n}` as keyof WorkshopFormValues]}
                                  onChange={(v) =>
                                    updateField(`proposed_date_${n}` as keyof WorkshopFormValues, v)
                                  }
                                  error={getError(`proposed_date_${n}`)}
                                  required={n === 1}
                                />
                                <EmcTimePicker
                                  label={t('workshopSubmit.fields.startTime')}
                                  value={startTime}
                                  onChange={(v) =>
                                    updateField(`proposed_start_time_${n}` as keyof WorkshopFormValues, v)
                                  }
                                  error={getError(`proposed_start_time_${n}`)}
                                  required={n === 1}
                                />
                                <EmcTimePicker
                                  label={t('workshopSubmit.fields.endTime')}
                                  value={endTime}
                                  onChange={(v) =>
                                    updateField(`proposed_end_time_${n}` as keyof WorkshopFormValues, v)
                                  }
                                  error={
                                    endTimeErr ||
                                    (timingInvalid ? t('workshopSubmit.validation.endAfterStart') : undefined)
                                  }
                                  durationFrom={startTime || undefined}
                                  required={n === 1}
                                />
                              </div>
                            </div>
                          )
                        })}
                      </div>

                      <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4">
                        <AppCheckboxGroup
                          label={t('workshopSubmit.fields.locationTypes')}
                          name="location_types"
                          options={locationOptions}
                          selected={selectedLocations}
                          onChange={setSelectedLocations}
                          error={getError('location_types', 'location_types[]')}
                          required
                          columns={2}
                        />
                      </div>
                    </motion.div>
                  )}

                  {step === 4 && (
                    <motion.div key="pricing" {...stepAnimation} className="space-y-6">
                      <header className={textAlign}>
                        <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#0077B6]">
                          {t('workshopSubmit.stepCounter', { current: 4 })}
                        </p>
                        <h2 className="mt-2 text-xl font-black text-[#0C2A4B]">
                          {t('workshopSubmit.steps.review.title')}
                        </h2>
                        <p className="mt-2 text-[13px] font-semibold text-muted-600">
                          {t('workshopSubmit.sections.reviewDescription')}
                        </p>
                      </header>

                      <div className="rounded-2xl border border-slate-200/70 bg-white p-4 shadow-inner">
                        <AppRadioGroup
                          label={t('workshopSubmit.fields.priceType')}
                          name="price_type"
                          options={[
                            { label: t('workshopSubmit.price.free'), value: 'free' },
                            { label: t('workshopSubmit.price.paid'), value: 'paid' },
                          ]}
                          selected={form.price_type}
                          onChange={(value) => updateField('price_type', value)}
                          error={getError('price_type')}
                          required
                          columns={2}
                        />
                      </div>

                      {form.price_type === 'paid' && (
                        <AppInput
                          variant="emc"
                          label={t('workshopSubmit.fields.priceAmount')}
                          name="price_amount"
                          type="number"
                          value={form.price_amount}
                          onChange={(value) => updateField('price_amount', value)}
                          placeholder={t('workshopSubmit.placeholders.priceAmount')}
                          error={getError('price_amount')}
                          required
                        />
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#0077B6]/25 bg-[#0077B6]/[0.06] px-4 py-4">
                        <div className={textAlign}>
                          <p className="text-[13px] font-black text-[#0C2A4B]">
                            {t('workshopSubmit.review.readyTitle')}
                          </p>
                          <p className="mt-1 text-[12px] font-semibold text-muted-600">
                            {t('workshopSubmit.review.readyDescription')}
                          </p>
                        </div>

                        <AppBadge
                          label={t(`workshopSubmit.price.${form.price_type}`)}
                          variant="secondary"
                          size="sm"
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="flex flex-col-reverse gap-3 border-t border-slate-200/80 pt-6 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:justify-end">
                    {step > 1 && (
                      <motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.99 }} className="sm:min-w-[8rem]">
                        <AppButton
                          type="button"
                          variant="outline"
                          onClick={goToPreviousStep}
                          fullWidth
                          className="rounded-2xl border-2 border-slate-200 bg-white font-black text-[#0C2A4B] hover:border-[#0077B6]/35 hover:bg-slate-50"
                        >
                          {isRTL ? <ArrowRight size={18} aria-hidden /> : <ArrowLeft size={18} aria-hidden />}
                          {t('workshopSubmit.actions.previous')}
                        </AppButton>
                      </motion.div>
                    )}

                    {step < 4 ? (
                      <motion.div
                        whileHover={{ y: -2 }}
                        whileTap={{ scale: 0.99 }}
                        className="flex-1 sm:max-w-xs sm:flex-none"
                      >
                        <AppButton
                          type="button"
                          variant="secondary"
                          onClick={goToNextStep}
                          fullWidth
                          className="rounded-2xl border-0 bg-gradient-to-l from-[#0077B6] to-[#1e7aad] font-black shadow-[0_14px_32px_rgba(0,119,182,0.35)] hover:brightness-[1.05]"
                        >
                          {t('workshopSubmit.actions.next')}
                          {isRTL ? <ArrowLeft size={18} aria-hidden /> : <ArrowRight size={18} aria-hidden />}
                        </AppButton>
                      </motion.div>
                    ) : (
                      <motion.button
                        type="submit"
                        disabled={isSubmitting}
                        whileHover={!isSubmitting ? { y: -2 } : undefined}
                        whileTap={!isSubmitting ? { scale: 0.99 } : undefined}
                        className={cn(
                          'inline-flex flex-1 items-center justify-center gap-2 rounded-2xl px-6 py-3 text-[14px] font-black text-white shadow-[0_14px_36px_rgba(242,140,0,0.38)] transition disabled:cursor-not-allowed disabled:opacity-55 sm:flex-none sm:px-10',
                          'bg-gradient-to-l from-[#F28C00] to-amber-600 hover:brightness-[1.03]',
                        )}
                      >
                        {isSubmitting ? (
                          <>
                            <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                            {t('workshopSubmit.actions.submitting')}
                          </>
                        ) : (
                          <>
                            <CheckCircle2 size={20} aria-hidden />
                            {t('workshopSubmit.actions.submit')}
                          </>
                        )}
                      </motion.button>
                    )}
                  </div>
                </div>
              </form>
            </motion.div>
          </div>

          <aside className="space-y-6 lg:col-span-4 lg:sticky lg:top-28 lg:self-start">
            <motion.div
              layout
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.05 }}
              className={cn(glassCard, 'p-6')}
            >
              <div className={cn('flex items-start justify-between gap-3 border-b border-slate-200/70 pb-4', textAlign)}>
                <div>
                  <h3 className="text-lg font-black text-[#0C2A4B]">
                    {t('workshopSubmit.preview.title')}
                  </h3>
                  <p className="mt-1 text-[12px] font-semibold text-muted-600">
                    {t('workshopSubmit.preview.description')}
                  </p>
                </div>
                <span className="rounded-xl bg-[#0077B6]/10 px-2.5 py-1 text-[11px] font-black text-[#0077B6] ring-1 ring-[#0077B6]/25">
                  {t('workshopSubmit.preview.live')}
                </span>
              </div>

              {!previewHasData ? (
                <p className="mt-6 rounded-2xl border border-dashed border-slate-300/90 bg-slate-50/90 px-4 py-10 text-center text-[13px] font-bold text-muted-600">
                  {t('workshopSubmit.preview.empty')}
                </p>
              ) : (
                <motion.dl layout className={cn('mt-6 space-y-4', textAlign)}>
                  {previewRows.map((row) => (
                    <motion.div
                      key={row.label}
                      layout
                      initial={{ opacity: 0.85 }}
                      animate={{ opacity: 1 }}
                      className="border-b border-slate-100 pb-3 last:border-0"
                    >
                      <dt className="text-[11px] font-black uppercase tracking-wide text-muted-500">
                        {row.label}
                      </dt>
                      <dd className="mt-1 text-[13px] font-bold text-[#0C2A4B]">
                        {row.value.trim() || '—'}
                      </dd>
                    </motion.div>
                  ))}

                  {form.requester_department.trim() ? (
                    <motion.div layout className="border-b border-slate-100 pb-3">
                      <dt className="text-[11px] font-black uppercase tracking-wide text-muted-500">
                        {t('workshopSubmit.fields.department')}
                      </dt>
                      <dd className="mt-1 text-[13px] font-bold text-[#0C2A4B]">
                        {form.requester_department}
                      </dd>
                    </motion.div>
                  ) : null}
                </motion.dl>
              )}
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.1 }}
            >
              <Link
                to={GENERAL_CONTACT_PATH}
                aria-label={t('workshopSubmit.help.ariaLabel')}
                className={cn(
                  glassCard,
                  'block cursor-pointer overflow-hidden transition-shadow duration-[250ms]',
                  helpCardHoverShadow,
                )}
              >
                <motion.div
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.99 }}
                  transition={{ duration: 0.2 }}
                  className={cn(
                    'flex items-start gap-4 bg-gradient-to-l from-[#F28C00]/15 via-white to-white p-6',
                    textAlign,
                  )}
                >
                  <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#0077B6]/15 text-[#0077B6] ring-1 ring-[#0077B6]/25">
                    <Headphones className="h-6 w-6" aria-hidden />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-[#0C2A4B]">
                      {t('workshopSubmit.help.title')}
                    </h3>
                    <p className="mt-2 text-[13px] font-semibold leading-relaxed text-muted-700">
                      {t('workshopSubmit.help.description')}
                    </p>
                  </div>
                </motion.div>
              </Link>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.14 }}
              className={cn(glassCard, 'p-6')}
            >
              <h3 className={cn('text-[13px] font-black text-[#0C2A4B]', textAlign)}>
                {t('workshopSubmit.checklist.title')}
              </h3>

              <ul className={cn('mt-4 space-y-3', textAlign)}>
                {stepMeta.map((meta) => {
                  const done = step > meta.id
                  const active = step === meta.id

                  return (
                    <li key={meta.id} className="flex items-center gap-3">
                      <span
                        className={cn(
                          'grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[12px] font-black shadow-sm ring-2 ring-white',
                          done && 'bg-emerald-500 text-white',
                          active && !done && 'bg-[#0077B6] text-white shadow-[0_8px_20px_rgba(0,119,182,0.35)]',
                          !done && !active && 'border border-slate-200 bg-slate-50 text-slate-500',
                        )}
                      >
                        {done ? <Check className="h-4 w-4" aria-hidden /> : meta.id}
                      </span>

                      <span className={cn('text-[13px] font-bold', active ? 'text-[#0C2A4B]' : 'text-muted-600')}>
                        {meta.title}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </motion.div>
          </aside>
        </div>
      </div>

      <WorkshopSuccessCelebration open={submissionSuccess} onReset={resetWizard} />
    </main>
  )
}
