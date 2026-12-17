import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import axios from 'axios'
import { useNavigate } from 'react-router'
import { motion } from 'framer-motion'
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  Tag,
  User,
  X,
} from 'lucide-react'
import toast from '@/lib/toast'
import { submitCourseRegistration } from '@/api/registrationsApi'
import { initiateCheckout, validateCoupon, type CouponPricingPreview } from '@/api/checkoutApi'
import { getApiErrorMessage } from '@/api/apiErrors'
import { fetchProfileUser, updateProfile } from '@/api/profileApi'
import { notifyStudentScopeRefresh } from '@/api/studentApi'
import { notifyNotificationsRefresh } from '@/api/notificationsApi'
import { useAuth } from '@/contexts/AuthContext'
import CountrySelector, { type Country, COUNTRIES } from '@/components/ui/CountrySelector'
import { countryFromPhone } from '@/lib/countryFromPhone'
import PaymentProviderSelector from '@/components/payments/PaymentProviderSelector'
import type { Course } from '@/types'
import type { PublicItemType } from '@/utils/publicCourseDisplay'
import { formatPrice } from '@/utils/course'
import {
  buildPublicLoginHref,
} from '@/utils/publicEnrollAuth'
import { programPublicPath } from '@/utils/programLinks'
import { resolveCourseIsEnded } from '@/utils/courseEnded'
import { PROGRAM_ENDED_REGISTRATION_LABEL_AR, programEndedErrorMessage } from '@/utils/programRegistration'

type PaymentProvider = 'stripe' | 'paypal' | 'fake'

type FieldErrors = Partial<
  Record<'full_name' | 'email' | 'phone' | 'city' | 'gender' | 'notes' | 'payment_provider' | 'country_code' | 'registration_code', string>
>

function normalizeLaravelErrors(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, string[]> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(v)) out[k] = v.map(String)
    else if (v != null && v !== '') out[k] = [String(v)]
  }
  return out
}

function registrationLooksDuplicate(
  data: { message?: string; errors?: Record<string, string | string[]> } | undefined,
): boolean {
  if (!data) return false
  const msg = String(data.message ?? '').toLowerCase()
  if (msg.includes('already') || msg.includes('duplicate') || msg.includes('registered')) return true
  if (/مسجل|مكرر|بالفعل/u.test(String(data.message ?? ''))) return true
  const errs = data.errors
  if (!errs) return false
  const flat = Object.values(errs)
    .flatMap((v) => (Array.isArray(v) ? v : [v]))
    .map((x) => String(x).toLowerCase())
    .join(' ')
  return flat.includes('already') || flat.includes('duplicate') || flat.includes('registered')
}

const inputCls = (err?: string) =>
  `h-14 w-full rounded-xl border bg-paper2 pr-12 pl-4 text-right font-semibold text-deepBlue outline-none transition focus:bg-white focus:ring-4 focus:ring-brand-100 ${err ? 'border-red-400 focus:border-red-400' : 'border-line focus:border-customBlue'}`

type Props = {
  course: Course
  itemType?: PublicItemType
  onSuccess?: () => void
}

export default function EnrollmentForm({ course, onSuccess }: Props) {
  const navigate = useNavigate()
  const { user, isAuthenticated, refreshUser } = useAuth()
  const [showWhatsappSuccess, setShowWhatsappSuccess] = useState(false)
  const whatsappUrl = course.whatsapp_community_url?.trim() || ''
  /** The server refused the registration because the program has ended (422 program_ended, the page stayed open across the end). */
  const [serverEnded, setServerEnded] = useState(false)
  // an ended program cannot be registered for, whatever registration_open says (the server refuses it too)
  const programEnded = serverEnded || resolveCourseIsEnded(course)

  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [selectedCountry, setSelectedCountry] = useState<Country | null>(null)
  const [localPhone, setLocalPhone] = useState('')
  const [city, setCity] = useState('')
  const [gender, setGender] = useState('')
  const [notes, setNotes] = useState('')
  const [registrationCode, setRegistrationCode] = useState('')
  const [paymentProvider, setPaymentProvider] = useState<PaymentProvider>('stripe')

  // Coupon (paid path parity with PublicDetailCtaButton): validateCoupon previews,
  // initiateCheckout applies — the backend re-validates everything at real checkout.
  const [couponOpen, setCouponOpen] = useState(false)
  const [couponCode, setCouponCode] = useState('')
  const [couponChecking, setCouponChecking] = useState(false)
  const [couponError, setCouponError] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<CouponPricingPreview | null>(null)
  const couponCoversAll = appliedCoupon != null && appliedCoupon.pricing.final_amount === 0

  const requiresRegistrationCode = Boolean(course.requires_registration_code)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [apiError, setApiError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})

  const isPaid = course.is_paid === true || course.type === 'paid'

  function clearField(key: keyof FieldErrors) {
    setFieldErrors((p) => ({ ...p, [key]: undefined }))
  }

  // Auto-fill the country from the phone number on blur — only when no country
  // is selected yet. Keeps the Country field fully visible/selectable.
  function autofillCountryFromPhone() {
    if (selectedCountry) return
    const raw = localPhone.trim()
    if (!raw) return
    const candidate = raw.startsWith('+') ? raw : `+${raw}`
    const iso = countryFromPhone(candidate)
    if (!iso) return
    const match = COUNTRIES.find((c) => c.code === iso)
    if (match) {
      setSelectedCountry(match)
      clearField('country_code')
    }
  }

  // Prefill from auth profile
  useEffect(() => {
    if (!isAuthenticated || user == null) return
    let cancelled = false
    void (async () => {
      let nameSrc = user.name?.trim() && user.name !== '—' ? user.name.trim() : ''
      let emailSrc = user.email?.trim() && user.email !== '—' ? user.email.trim() : ''
      let phoneSrc = user.phone?.trim() ? user.phone.trim() : ''
      let citySrc = user.city?.trim() ? user.city.trim() : ''
      let countrySrc = user.country?.trim() ? user.country.trim() : ''
      let genderSrc = user.gender?.trim() ? user.gender.trim() : ''
      try {
        const profile = await fetchProfileUser()
        if (cancelled) return
        if (profile.name && profile.name !== '—') nameSrc = profile.name.trim()
        if (profile.email && profile.email !== '—') emailSrc = profile.email.trim()
        if (profile.phone) phoneSrc = phoneSrc || String(profile.phone).trim()
        if (profile.city) citySrc = citySrc || String(profile.city).trim()
        if (profile.country) countrySrc = countrySrc || String(profile.country).trim()
        if (profile.gender) genderSrc = genderSrc || String(profile.gender).trim()
      } catch {
        /* session fallback only */
      }
      if (cancelled) return
      setFullName((c) => (c.trim() !== '' ? c : nameSrc))
      setEmail((c) => (c.trim() !== '' ? c : emailSrc))
      setCity((c) => (c.trim() !== '' ? c : citySrc))
      setGender((c) => (c !== '' ? c : genderSrc))
      // Set country if we have a code that maps to one of our countries
      setSelectedCountry((cur) => {
        if (cur) return cur
        const upper = countrySrc.toUpperCase()
        return COUNTRIES.find((co) => co.code === upper || co.name === countrySrc) ?? null
      })
      // Extract local phone (strip dial code prefix if present)
      if (phoneSrc) {
        setLocalPhone((c) => {
          if (c.trim() !== '') return c
          // Check if phone starts with a dial code we know
          for (const co of COUNTRIES) {
            if (phoneSrc.startsWith(co.dialCode)) {
              setSelectedCountry((cur) => cur ?? co)
              return phoneSrc.slice(co.dialCode.length).trim()
            }
          }
          return phoneSrc
        })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [isAuthenticated, user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function applyCoupon() {
    if (!couponCode.trim() || couponChecking) return
    setCouponChecking(true)
    setCouponError('')
    try {
      const preview = await validateCoupon(course.id, couponCode.trim())
      setAppliedCoupon(preview)
      toast.success('تم تطبيق رمز الخصم بنجاح')
    } catch (err) {
      setCouponError(getApiErrorMessage(err) || 'رمز الخصم غير صالح أو منتهي')
    } finally {
      setCouponChecking(false)
    }
  }

  function removeCoupon() {
    setAppliedCoupon(null)
    setCouponCode('')
    setCouponError('')
    setCouponOpen(false)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (programEnded) return
    setApiError('')
    setFieldErrors({})

    if (!isAuthenticated) {
      navigate(buildPublicLoginHref(programPublicPath(course)))
      return
    }

    const newErrors: FieldErrors = {}
    if (!fullName.trim()) newErrors.full_name = 'الاسم الكامل مطلوب'
    if (!email.trim()) newErrors.email = 'البريد الإلكتروني مطلوب'
    if (!selectedCountry) newErrors.country_code = 'يرجى اختيار الدولة'
    if (!localPhone.trim()) newErrors.phone = 'رقم الجوال مطلوب'
    if (!city.trim()) newErrors.city = 'المدينة مطلوبة'
    if (!gender) newErrors.gender = 'يرجى تحديد الجنس'
    if (requiresRegistrationCode && !registrationCode.trim()) {
      newErrors.registration_code = 'رمز التسجيل مطلوب لهذه الدورة'
    }
    if (Object.keys(newErrors).length > 0) {
      setFieldErrors(newErrors)
      setApiError('يرجى إكمال الحقول الإلزامية قبل الإرسال.')
      return
    }

    const phone = `${selectedCountry!.dialCode}${localPhone.trim()}`

    /** Shared enrolled-success continuation (free course, or a coupon covering all fees). */
    const completeEnrolledFlow = async (successMsg: string) => {
      if (isAuthenticated) {
        try {
          await updateProfile({
            name: fullName.trim(),
            email: email.trim(),
            phone,
            city: city.trim(),
          })
          await refreshUser()
        } catch {
          /* non-blocking */
        }
      }
      toast.success(successMsg)
      notifyStudentScopeRefresh()
      notifyNotificationsRefresh()
      if (whatsappUrl) {
        setShowWhatsappSuccess(true)
        return
      }
      if (onSuccess) {
        onSuccess()
      } else {
        navigate('/thank-you')
      }
    }

    try {
      setIsSubmitting(true)

      const result = await submitCourseRegistration({
        course_id: course.id,
        full_name: fullName.trim(),
        email: email.trim(),
        phone,
        city: city.trim(),
        gender,
        notes: notes.trim(),
        country: selectedCountry!.name,
        country_code: selectedCountry!.code,
        phone_country_code: selectedCountry!.dialCode,
        ...(requiresRegistrationCode ? { registration_code: registrationCode.trim() } : {}),
        ...(isPaid ? { payment_provider: paymentProvider } : {}),
      })

      if (result.checkout_url) {
        if (appliedCoupon) {
          // Same checkout API as the course-detail CTA: the backend re-validates the
          // coupon and returns either a discounted session or a completed free enrollment.
          try {
            const discounted = await initiateCheckout(course.id, appliedCoupon.coupon.code)
            if (discounted.free) {
              await completeEnrolledFlow('غطى رمز الخصم كامل الرسوم تم تسجيلك بنجاح')
              return
            }
            if (discounted.checkout_url) {
              notifyStudentScopeRefresh()
              notifyNotificationsRefresh()
              toast.success('تم تهيئة جلسة الدفع ستُكمَل العملية عند إتمام المعاملة.')
              window.location.assign(discounted.checkout_url)
              return
            }
          } catch (couponErr) {
            const couponEnded = programEndedErrorMessage(couponErr)
            if (couponEnded) {
              setServerEnded(true)
              setApiError(couponEnded)
              toast.error(couponEnded)
              return
            }
            // Never fall through to the full-price session silently.
            const msg =
              getApiErrorMessage(couponErr) ||
              'تعذر تطبيق رمز الخصم عند الدفع. أزل الرمز أو حاول مجدداً.'
            setApiError(msg)
            toast.error(msg)
            return
          }
        }
        notifyStudentScopeRefresh()
        notifyNotificationsRefresh()
              toast.success('تم تهيئة جلسة الدفع ستُكمَل العملية عند إتمام المعاملة.')
        window.location.assign(result.checkout_url)
        return
      }

      await completeEnrolledFlow('تم التسجيل بنجاح')
    } catch (err) {
      const endedMessage = programEndedErrorMessage(err)
      if (endedMessage) {
        setServerEnded(true)
        setFieldErrors({})
        setApiError(endedMessage)
        toast.error(endedMessage)
        return
      }
      if (axios.isAxiosError(err)) {
        const st = err.response?.status
        const raw = err.response?.data as
          | { message?: string; message_ar?: string; errors?: Record<string, string | string[]> }
          | undefined

        if (st === 409 || registrationLooksDuplicate(raw)) {
          const msg = 'أنت مسجل بالفعل في هذه الدورة'
          setApiError(msg)
          toast.error(msg)
          return
        }

        if (st === 422 && typeof raw?.message_ar === 'string' && raw.message_ar.trim() !== '') {
          setApiError(raw.message_ar)
          toast.error(raw.message_ar)
          return
        }

        if (st === 422 && raw?.errors != null) {
          const normalized = normalizeLaravelErrors(raw.errors)
          const fe: FieldErrors = {}
          for (const [k, msgs] of Object.entries(normalized)) {
            fe[k as keyof FieldErrors] = msgs[0]
          }
          setFieldErrors(fe)
          setApiError(
            typeof raw?.message === 'string' && raw.message.trim() !== '' ?
              raw.message
            : 'يرجى تصحيح الحقول أدناه.',
          )
          return
        }

        const msg =
          typeof raw?.message === 'string' && raw.message.trim() !== '' ?
            raw.message
          : 'تعذر إرسال طلب التسجيل.'
        setApiError(msg)
        return
      }
      setApiError('تعذر إرسال طلب التسجيل. يرجى المحاولة مرة أخرى.')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (showWhatsappSuccess) {
    return (
      <div className="rounded-3xl border border-emerald-200 bg-emerald-50 px-6 py-12 text-center shadow-emc" dir="rtl">
        <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" aria-hidden />
        <h3 className="mt-5 font-display text-xl font-black tracking-tight text-emerald-900">تم تسجيلك بنجاح</h3>
        <p className="mx-auto mt-3 max-w-md text-sm font-semibold leading-7 text-emerald-800">
          انضم إلى مجتمع الواتساب الخاص بالدورة لتبقى على اطلاع بجميع التحديثات والمعلومات.
        </p>
        <button
          type="button"
          onClick={() => window.open(whatsappUrl, '_blank', 'noopener,noreferrer')}
          className="mt-6 inline-flex w-full max-w-md items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 py-3 text-sm font-black text-white shadow-md sm:w-auto"
        >
          الانضمام إلى مجتمع الواتساب
        </button>
        <div className="mt-4">
          <button
            type="button"
            onClick={() => {
              setShowWhatsappSuccess(false)
              if (onSuccess) onSuccess()
              else navigate('/thank-you')
            }}
            className="text-sm font-bold text-emerald-700 underline"
          >
            متابعة
          </button>
        </div>
      </div>
    )
  }

  return (
    <div>
      {/* Logged-out hint */}
      {!isAuthenticated && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl bg-brand-50 p-4 text-sm font-bold text-customBlue ring-1 ring-brand-100">
          <Lock size={18} className="mt-0.5 shrink-0" />
          <span>سجّل الدخول لإكمال التسجيل تُعبَّأ بياناتك تلقائياً بعد الدخول.</span>
        </div>
      )}

      {/* Fees editorial block seated on a hairline (no box), with the coupon control */}
      {isPaid && (
        <div className="mb-8 border-b border-line pb-6 text-right">
          <span className="text-xs font-black text-muted-500">الرسوم</span>
          {appliedCoupon ? (
            <div className="mt-1">
              <span className="block text-sm font-bold tabular-nums text-muted-400 line-through" dir="ltr">
                {appliedCoupon.pricing.formatted_original}
              </span>
              <strong className="block font-latin text-2xl font-black tabular-nums text-accent-700" dir="ltr">
                {appliedCoupon.pricing.formatted_final}
              </strong>
              <span className="mt-1.5 flex items-center justify-end gap-1.5 text-xs font-bold text-emerald-700">
                <CheckCircle2 size={14} aria-hidden />
                خصم {appliedCoupon.pricing.formatted_discount} برمز {appliedCoupon.coupon.code}
              </span>
            </div>
          ) : (
            <strong className="mt-0.5 block font-latin text-xl font-black tabular-nums text-accent-700" dir="ltr">
              {formatPrice(course.price)}
            </strong>
          )}

          <div className="mt-4">
            {appliedCoupon ? (
              <button
                type="button"
                onClick={removeCoupon}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-500 transition-colors duration-200 hover:text-red-600"
              >
                <X size={13} aria-hidden />
                إزالة رمز الخصم
              </button>
            ) : couponOpen ? (
              <div>
                <div className="flex items-center gap-2">
                  <input
                    value={couponCode}
                    dir="ltr"
                    autoComplete="off"
                    placeholder="أدخل رمز الخصم"
                    onChange={(e) => { setCouponCode(e.target.value); setCouponError('') }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        void applyCoupon()
                      }
                    }}
                    className={`h-11 w-full max-w-[14rem] rounded-xl border bg-paper2 px-3 text-left text-sm font-bold text-deepBlue outline-none transition focus:bg-white focus:ring-4 focus:ring-brand-100 ${couponError ? 'border-red-400' : 'border-line focus:border-customBlue'}`}
                  />
                  <button
                    type="button"
                    onClick={() => void applyCoupon()}
                    disabled={couponChecking || !couponCode.trim()}
                    className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl bg-deepBlue px-4 text-xs font-black text-white transition disabled:opacity-50"
                  >
                    {couponChecking ? <Loader2 size={14} className="animate-spin" aria-hidden /> : 'تطبيق'}
                  </button>
                </div>
                {couponError && <p className="mt-1.5 text-xs font-bold text-red-600">{couponError}</p>}
              </div>
            ) : (
              <button type="button" onClick={() => setCouponOpen(true)} className="emc-cta-line text-xs">
                <Tag size={13} aria-hidden />
                هل لديك رمز خصم؟
              </button>
            )}
          </div>
        </div>
      )}

      {apiError && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl bg-accent-50 p-4 text-accent-700 ring-1 ring-accent-100">
          <AlertCircle size={20} className="mt-0.5 shrink-0" />
          <p className="whitespace-pre-line text-sm font-bold leading-7">{apiError}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid gap-6">
        {/* الاسم الكامل + البريد */}
        <div className="grid gap-6 sm:grid-cols-2">
          <label className="grid gap-2 text-sm font-black text-deepBlue">
            الاسم الكامل
            <span className="relative block">
              <User size={20} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-muted-400" />
              <input
                value={fullName}
                required
                onChange={(e) => { setFullName(e.target.value); clearField('full_name') }}
                className={inputCls(fieldErrors.full_name)}
              />
            </span>
            {fieldErrors.full_name && <span className="text-xs text-red-600">{fieldErrors.full_name}</span>}
          </label>

          <label className="grid gap-2 text-sm font-black text-deepBlue">
            البريد الإلكتروني
            <span className="relative block">
              <Mail size={20} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-muted-400" />
              <input
                type="email"
                value={email}
                required
                onChange={(e) => { setEmail(e.target.value); clearField('email') }}
                className={inputCls(fieldErrors.email)}
              />
            </span>
            {fieldErrors.email && <span className="text-xs text-red-600">{fieldErrors.email}</span>}
          </label>
        </div>

        {/* الدولة */}
        <div className="grid gap-2 text-sm font-black text-deepBlue">
          الدولة
          <CountrySelector
            value={selectedCountry}
            onChange={(c) => { setSelectedCountry(c); clearField('country_code') }}
            error={fieldErrors.country_code}
          />
          {fieldErrors.country_code && <span className="text-xs text-red-600">{fieldErrors.country_code}</span>}
        </div>

        {/* رقم الجوال */}
        <div className="grid gap-2 text-sm font-black text-deepBlue">
          رقم الجوال
          <div
            dir="ltr"
            className={`flex h-14 w-full overflow-hidden rounded-xl border bg-paper2 transition focus-within:bg-white focus-within:ring-4 focus-within:ring-brand-100 ${fieldErrors.phone ? 'border-red-400' : 'border-line focus-within:border-customBlue'}`}
          >
            <div className="flex shrink-0 items-center gap-1.5 border-r border-line bg-paper2 px-3 text-sm font-bold text-deepBlue">
              {selectedCountry ? (
                <>
                  <span className="text-base leading-none">{selectedCountry.flag}</span>
                  <span className="font-latin tabular-nums">{selectedCountry.dialCode}</span>
                </>
              ) : (
                <Phone size={18} className="text-muted-400" />
              )}
            </div>
            <input
              type="tel"
              dir="ltr"
              value={localPhone}
              onChange={(e) => { setLocalPhone(e.target.value); clearField('phone') }}
              onBlur={autofillCountryFromPhone}
              placeholder="000 000 0000"
              className="min-w-0 flex-1 bg-transparent px-4 text-left font-semibold text-deepBlue outline-none placeholder:font-normal placeholder:text-muted-400"
            />
          </div>
          {fieldErrors.phone && <span className="text-xs text-red-600">{fieldErrors.phone}</span>}
        </div>

        {/* المدينة + الجنس */}
        <div className="grid gap-6 sm:grid-cols-2">
          <label className="grid gap-2 text-sm font-black text-deepBlue">
            المدينة
            <span className="relative block">
              <MapPin size={20} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-muted-400" />
              <input
                value={city}
                required
                onChange={(e) => { setCity(e.target.value); clearField('city') }}
                className={inputCls(fieldErrors.city)}
              />
            </span>
            {fieldErrors.city && <span className="text-xs text-red-600">{fieldErrors.city}</span>}
          </label>

          <label className="grid gap-2 text-sm font-black text-deepBlue">
            الجنس
            <span className="relative block">
              <ChevronDown size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-400" />
              <select
                value={gender}
                required
                onChange={(e) => { setGender(e.target.value); clearField('gender') }}
                className={`h-14 w-full cursor-pointer appearance-none rounded-xl border bg-paper2 px-4 pl-10 text-right font-semibold outline-none transition focus:bg-white focus:ring-4 focus:ring-brand-100 ${fieldErrors.gender ? 'border-red-400 focus:border-red-400' : 'border-line focus:border-customBlue'} ${gender ? 'text-deepBlue' : 'text-muted-400'}`}
              >
                <option value="" disabled>اختر الجنس</option>
                <option value="male" className="text-deepBlue">ذكر</option>
                <option value="female" className="text-deepBlue">أنثى</option>
              </select>
            </span>
            {fieldErrors.gender && <span className="text-xs text-red-600">{fieldErrors.gender}</span>}
          </label>
        </div>

        {/* ملاحظات */}
        {requiresRegistrationCode ?
          <label className="grid gap-2 text-sm font-black text-deepBlue">
            رمز التسجيل
            <input
              value={registrationCode}
              required
              onChange={(e) => { setRegistrationCode(e.target.value); clearField('registration_code') }}
              className={inputCls(fieldErrors.registration_code)}
              placeholder="أدخل رمز التسجيل للدورة"
              autoComplete="off"
            />
            {fieldErrors.registration_code ?
              <span className="text-xs text-red-600">{fieldErrors.registration_code}</span>
            : null}
          </label>
        : null}

        <label className="grid gap-2 text-sm font-black text-deepBlue">
          ملاحظات إضافية <span className="font-semibold text-muted-400">(اختياري)</span>
          <textarea
            value={notes}
            rows={4}
            onChange={(e) => setNotes(e.target.value)}
            className="resize-none rounded-xl border border-line bg-paper2 px-4 py-3 text-right font-semibold text-deepBlue outline-none transition focus:border-customBlue focus:bg-white focus:ring-4 focus:ring-brand-100"
          />
        </label>

        {/* طريقة الدفع hidden when the coupon covers the full fee (no payment happens) */}
        {isPaid && couponCoversAll && (
          <p className="text-sm font-bold text-emerald-700">
            لن تحتاج إلى الدفع رمز الخصم يغطي كامل الرسوم.
          </p>
        )}
        {isPaid && !couponCoversAll && (
          <div>
            <h3 className="text-sm font-black text-deepBlue">طريقة الدفع</h3>
            <div className="mt-3">
              <PaymentProviderSelector
                value={paymentProvider}
                onChange={(v) => setPaymentProvider(v as PaymentProvider)}
                disabled={isSubmitting}
              />
            </div>
            {fieldErrors.payment_provider && (
              <span className="mt-2 block text-xs text-red-600">{fieldErrors.payment_provider}</span>
            )}
          </div>
        )}

        <motion.button
          type="submit"
          whileHover={!isSubmitting && !programEnded ? { scale: 1.02 } : undefined}
          disabled={isSubmitting || programEnded}
          aria-disabled={isSubmitting || programEnded || undefined}
          data-testid={programEnded ? 'enrollment-form-closed-ended' : undefined}
          className={`inline-flex h-14 w-full items-center justify-center gap-2 rounded-xl font-extrabold transition duration-250 ease-emc disabled:cursor-not-allowed ${
            programEnded ? 'bg-slate-200 text-slate-500' : 'bg-customOrange text-white shadow-emc-md hover:brightness-[1.03] disabled:opacity-70'
          }`}
        >
          {programEnded ?
            PROGRAM_ENDED_REGISTRATION_LABEL_AR
          : <>
              {isSubmitting ? <Loader2 size={20} className="animate-spin" /> : <CheckCircle2 size={20} />}
              {isSubmitting ? 'جاري الإرسال...' : 'إكمال التسجيل'}
            </>
          }
        </motion.button>
      </form>
    </div>
  )
}
