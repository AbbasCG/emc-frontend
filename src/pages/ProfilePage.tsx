import { useEffect, useMemo, useState } from 'react'
import axios from 'axios'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BadgeCheck,
  BookOpen,
  Camera,
  Download,
  Loader2,
  Lock,
  Shield,
  Trash2,
  UserRound,
  XCircle,
} from 'lucide-react'
import toast, { loadingToast, successToast, errorToast } from '@/lib/toast'
import {
  deleteOwnProfile,
  downloadOwnData,
  deleteProfileAvatar,
  fetchProfileUser,
  saveProfileTimezone,
  updateProfile,
  uploadProfileAvatar,
} from '@/api/profileApi'
import { getApiErrorMessage } from '@/api/apiErrors'
import { useAuth } from '@/contexts/AuthContext'
import { UserAvatar } from '@/components/UserAvatar'
import type { User } from '@/types'
import { AR_UNSPECIFIED, dispAr } from '@/utils/dispAr'
import { normalizeRole } from '@/utils/dashboardAccess'
import TimezoneSelect from '@/components/profile/TimezoneSelect'
import { detectBrowserTimezone, SCHEDULE_TIMEZONE, timezoneLabelAr } from '@/utils/userTimezone'
import { getUserDisplayEmail, getUserDisplayName, getUserInitials } from '@/utils/userIdentity'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const ROLE_LABELS: Record<string, string> = {
  student: 'طالب',
  teacher: 'مدرب',
  instructor: 'مدرب',
  admin: 'مشرف',
  super_admin: 'مشرف أعلى',
  partner: 'شريك',
  volunteer: 'متطوع',
}

function mergeFromSession(apiU: User | null, authU: User | null): User {
  const idFromApi = apiU && apiU.id > 0 ? apiU.id : null
  const idFromAuth = authU && authU.id > 0 ? authU.id : null
  const resolvedIdRaw = idFromApi ?? idFromAuth ?? 0
  const resolvedId = Number.isFinite(Number(resolvedIdRaw)) ? Math.trunc(Number(resolvedIdRaw)) : 0

  const pickName = apiU && apiU.name && apiU.name !== '—' ? apiU.name : authU?.name
  const pickEmail = apiU && apiU.email && apiU.email !== '—' ? apiU.email : authU?.email

  const mergedRole =
    [apiU?.role, authU?.role].map((r) => (r == null ? '' : String(r).trim())).find((s) => s !== '') ??
    undefined

  return {
    id: resolvedId > 0 ? resolvedId : 0,
    name: pickName ?? '—',
    email: pickEmail ?? '—',
    phone: apiU?.phone ?? authU?.phone,
    city: apiU?.city ?? authU?.city,
    country: apiU?.country ?? authU?.country,
    gender: apiU?.gender ?? authU?.gender,
    department: apiU?.department ?? authU?.department,
    how_did_you_hear_about_us: apiU?.how_did_you_hear_about_us ?? authU?.how_did_you_hear_about_us,
    instructor_bio: apiU?.instructor_bio ?? authU?.instructor_bio,
    avatar_url: apiU?.avatar_url ?? authU?.avatar_url,
    email_verified_at: apiU?.email_verified_at ?? authU?.email_verified_at,
    role: mergedRole,
    // the freshest answer wins: the profile response first, then the session user
    profile_locked: apiU?.profile_locked ?? authU?.profile_locked,
    timezone: apiU?.timezone ?? authU?.timezone,
    timezone_confirmed_at: apiU?.timezone_confirmed_at ?? authU?.timezone_confirmed_at,
  }
}

function isInstructor(role: string | null | undefined): boolean {
  return role === 'teacher' || role === 'instructor'
}

function isVolunteer(role: string | null | undefined): boolean {
  return String(role ?? '').trim().toLowerCase() === 'volunteer'
}

/** Editable form values derived from the merged profile — used both to seed the fields on
 *  mount and to re-sync them when the merged profile changes. */
function formValuesFrom(merged: User) {
  return {
    name: (merged.name && merged.name !== '—' ? merged.name : '').trim(),
    email: getUserDisplayEmail(merged) || '',
    phone: (merged.phone ?? '').toString(),
    city: (merged.city ?? '').toString(),
    country: (merged.country ?? '').toString(),
    instructorBio: (merged.instructor_bio ?? '').toString(),
  }
}

export default function ProfilePage() {
  const { user: authUser, refreshUser, logout } = useAuth()
  const [profile, setProfile] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const merged = useMemo(() => mergeFromSession(profile, authUser ?? null), [profile, authUser])

  // Seeded from the session exactly as the old hydration effect left the fields on mount,
  // then re-synced during render further below.
  const [name, setName] = useState(() => formValuesFrom(merged).name)
  const [email, setEmail] = useState(() => formValuesFrom(merged).email)
  const [emailTouched, setEmailTouched] = useState(false)
  const [phone, setPhone] = useState(() => formValuesFrom(merged).phone)
  const [city, setCity] = useState(() => formValuesFrom(merged).city)
  const [country, setCountry] = useState(() => formValuesFrom(merged).country)
  const [instructorBio, setInstructorBio] = useState(() => formValuesFrom(merged).instructorBio)

  const [saving, setSaving] = useState(false)
  const [avatarBusy, setAvatarBusy] = useState(false)

  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deletePhrase, setDeletePhrase] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [exportBusy, setExportBusy] = useState(false)
  const [exportPassword, setExportPassword] = useState('')

  useEffect(() => {
    let alive = true
    fetchProfileUser()
      .then((u) => {
        if (!alive) return
        setProfile(u)
        setError(false)
      })
      .catch(() => {
        if (!alive) return
        setProfile(null)
        setError(true)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [])

  // Re-sync the form during render when the merged profile changes — react.dev "adjusting
  // state when a prop changes". Same trigger set as the old effect's dependency list.
  const [seenProfile, setSeenProfile] = useState({
    id: merged.id,
    name: merged.name,
    email: merged.email,
    phone: merged.phone,
    city: merged.city,
    country: merged.country,
    instructor_bio: merged.instructor_bio,
  })
  if (
    seenProfile.id !== merged.id ||
    seenProfile.name !== merged.name ||
    seenProfile.email !== merged.email ||
    seenProfile.phone !== merged.phone ||
    seenProfile.city !== merged.city ||
    seenProfile.country !== merged.country ||
    seenProfile.instructor_bio !== merged.instructor_bio
  ) {
    setSeenProfile({
      id: merged.id,
      name: merged.name,
      email: merged.email,
      phone: merged.phone,
      city: merged.city,
      country: merged.country,
      instructor_bio: merged.instructor_bio,
    })
    const next = formValuesFrom(merged)
    setName(next.name)
    setEmail(next.email)
    setEmailTouched(false)
    setPhone(next.phone)
    setCity(next.city)
    setCountry(next.country)
    setInstructorBio(next.instructorBio)
  }

  const roleSlug = normalizeRole(authUser?.role ?? null)
  const isInstructorUser = isInstructor(authUser?.role ?? merged.role)
  // only a plain student account can erase itself; every other role asks the administration (the export stays open to everyone)
  const hideSelfDelete = roleSlug !== 'student'
  // EMC-TCK-2026-081: a volunteer's profile data is kept by HR (the API refuses these fields too); only the avatar stays editable
  // The server decides (profile_locked also covers a volunteer converted to a department member); the role check only stays as the
  // fallback for an older backend that does not send the flag, and for a plain volunteer account even if the flag says otherwise.
  const isVolunteerLocked =
    merged.profile_locked === true || isVolunteer(authUser?.role ?? merged.role) || roleSlug === 'volunteer'
  const displayTitle = getUserDisplayName(merged)
  const emailValid = emailPattern.test(email.trim())
  const initials = getUserInitials(merged)
  const roleLabel = ROLE_LABELS[String(merged.role ?? '')] ?? String(merged.role ?? '')

  async function onSaveProfile() {
    if (isVolunteerLocked) {
      toast.warning('حقول الملف الشخصي مقفلة للمتطوعين؛ يمكنك تحديث الصورة الشخصية فقط.')
      return
    }

    const mail = email.trim()
    if (!mail) {
      toast.warning('البريد الإلكتروني مطلوب.')
      return
    }
    if (!emailPattern.test(mail)) {
      toast.warning('صيغة البريد الإلكتروني غير صحيحة.')
      return
    }

    setSaving(true)
    const tid = loadingToast('جاري حفظ الملف الشخصي...')
    try {
      const payload: Parameters<typeof updateProfile>[0] = {
        name: name.trim() || undefined,
        email: mail,
        phone: phone.trim() || undefined,
        city: city.trim() || undefined,
        country: country.trim() || undefined,
      }
      if (isInstructorUser) {
        payload.instructor_bio = instructorBio.trim() || null
      }
      const next = await updateProfile(payload)
      setProfile(next)
      successToast('تم حفظ الملف الشخصي', tid)
      // Sync auth context but don't let a transient refresh failure mask a successful save
      void refreshUser().catch(() => undefined)
      if (emailTouched) {
        toast.message('سيتم طلب تأكيد البريد الإلكتروني الجديد إذا لزم الأمر')
      }
    } catch (e) {
      errorToast(getApiErrorMessage(e), tid)
    } finally {
      setSaving(false)
    }
  }

  // Avatar upload stays unlocked even when isVolunteerLocked is true
  async function onPickAvatar(file: File | undefined) {
    if (!file) return
    setAvatarBusy(true)
    const tid = loadingToast('جاري رفع الصورة...')
    try {
      const next = await uploadProfileAvatar(file)
      setProfile(next)
      await refreshUser()
      successToast('تم تحديث صورة الملف', tid)
    } catch (e) {
      errorToast(getApiErrorMessage(e), tid)
    } finally {
      setAvatarBusy(false)
    }
  }

  async function onRemoveAvatar() {
    setAvatarBusy(true)
    const tid = loadingToast('جاري إزالة الصورة...')
    try {
      const next = await deleteProfileAvatar()
      setProfile(next)
      await refreshUser()
      successToast('تمت إزالة الصورة', tid)
    } catch {
      toast.warning('لم يعرّف الخادم مسارًا لإزالة الصورة، أو لا تتوفر هذه الميزة.')
      toast.dismiss(tid)
    } finally {
      setAvatarBusy(false)
    }
  }

  async function onExportData() {
    if (!exportPassword) {
      toast.warning('أدخل كلمة المرور الحالية للتنزيل')
      return
    }
    setExportBusy(true)
    try {
      await downloadOwnData(exportPassword)
      setExportPassword('')
      toast.success('تم تنزيل نسخة من بياناتك')
    } catch (e) {
      toast.error(getApiErrorMessage(e))
    } finally {
      setExportBusy(false)
    }
  }

  async function onConfirmDelete() {
    if (deletePhrase.trim() !== 'تأكيد الحذف') {
      toast.warning('اكتب عبارة التأكيد بالضبط')
      return
    }
    if (!deletePassword) {
      toast.warning('أدخل كلمة المرور الحالية للتأكيد')
      return
    }
    setDeleteBusy(true)
    try {
      await deleteOwnProfile(deletePassword)
      toast.success('تم حذف الحساب')
      setDeleteOpen(false)
      setDeletePassword('')
      logout()
    } catch (e) {
      if (axios.isAxiosError(e) && e.response?.status === 422) {
        // wrong current password: the dialog stays open and nothing was changed
        toast.error(getApiErrorMessage(e))
      } else if (axios.isAxiosError(e) && (e.response?.status === 403 || e.response?.status === 405)) {
        toast.error(
          typeof e.response?.data === 'object' &&
          e.response.data &&
          'message' in e.response.data &&
          typeof (e.response.data as { message: unknown }).message === 'string' ?
            (e.response.data as { message: string }).message
          : 'لا يمكن حذف هذا الحساب من الواجهة الحالية وفق سياسة الخادم.',
        )
      } else toast.error(getApiErrorMessage(e))
    } finally {
      setDeleteBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[20rem] items-center justify-center" dir="rtl">
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-navy/[0.06] bg-white px-12 py-14 shadow-xl">
          <div className="relative">
            <div className="h-14 w-14 rounded-full border-4 border-[#0077B6]/20 border-t-[#0077B6] animate-spin" />
          </div>
          <p className="text-sm font-bold text-navy/70">جاري تجهيز ملفّك الشخصي…</p>
        </div>
      </div>
    )
  }

  return (
    <motion.div
      layout
      className="space-y-6 text-right"
      dir="rtl"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
    >
      {error ?
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm font-semibold text-amber-900">
          تعذّر قراءة بيانات الملف الشخصي يُكمَل النموذج من الجلسة الحالية.
        </div>
      : null}

      {/* Page header */}
      <div className="border-b border-navy/[0.07] pb-5">
        <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[#0077B6]">EMC مركز التعلم</p>
        <h1 className="mt-2 text-[1.75rem] font-black leading-tight tracking-tight text-navy">
          الملف الشخصي
        </h1>
        <p className="mt-1.5 text-sm font-medium text-slate-500">
          {isVolunteerLocked
            ? 'بياناتك مقفلة لحساب المتطوع؛ يمكنك تحديث صورة الملف الشخصي في أي وقت.'
            : 'حدّث بياناتك الشخصية وإعدادات حسابك'}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[280px_1fr] xl:grid-cols-[300px_1fr]">
        {/* ── Sidebar: Avatar card (always unlocked for avatar updates) ── */}
        <aside>
          <div className="sticky top-6 overflow-hidden rounded-2xl border border-navy/[0.07] bg-white shadow-[0_8px_32px_-8px_rgba(12,42,75,0.12)]">
            {/* Header strip */}
            <div className="h-20 bg-gradient-to-l from-navy to-[#0077B6]" />

            {/* Avatar */}
            <div className="-mt-10 flex flex-col items-center px-6 pb-6">
              <div className="relative">
                <UserAvatar
                  user={merged.id > 0 ? merged : null}
                  className="relative h-20 w-20 rounded-full border-[3px] border-white bg-navy shadow-lg text-white"
                  textClassName="text-xl font-black text-white"
                />
                <label
                  title="تحديث الصورة الشخصية"
                  className="absolute -bottom-1 -left-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-white bg-[#0077B6] shadow-md transition hover:bg-navy disabled:pointer-events-none"
                >
                  <Camera className="h-3.5 w-3.5 text-white" />
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    disabled={avatarBusy}
                    onChange={(e) => void onPickAvatar(e.target.files?.[0])}
                  />
                </label>
              </div>

              <div className="mt-4 text-center">
                <p className="text-base font-black text-navy">{displayTitle}</p>
                <p className="mt-0.5 truncate text-xs font-medium text-slate-500 font-latin" dir="ltr">
                  {getUserDisplayEmail(merged) || initials}
                </p>
                {merged.role ?
                  <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-navy/[0.06] px-3 py-1 text-[11px] font-black text-navy">
                    <Shield className="h-3 w-3 text-[#F28C00]" />
                    {roleLabel || String(merged.role)}
                  </span>
                : null}
              </div>

              <div className="mt-5 w-full space-y-2">
                {merged.avatar_url && String(merged.avatar_url).trim() !== '' ?
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={() => void onRemoveAvatar()}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-bold text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:pointer-events-none disabled:opacity-40"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    إزالة الصورة
                  </button>
                : null}

                {avatarBusy ?
                  <p className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-400">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    مزامنة…
                  </p>
                : null}
              </div>

              <div className="mt-5 w-full rounded-xl border border-navy/[0.06] bg-slate-50/80 px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">معرّف الحساب</p>
                <p className="mt-0.5 font-mono text-sm font-black text-navy">
                  {merged.id > 0 ? `#${merged.id}` : AR_UNSPECIFIED}
                </p>
              </div>
            </div>
          </div>
        </aside>

        {/* ── Main content ── */}
        <div className="min-w-0 space-y-5">

          {/* البيانات الأساسية */}
          <motion.section
            layout
            className="rounded-2xl border border-navy/[0.07] bg-white shadow-[0_4px_24px_-6px_rgba(12,42,75,0.10)]"
          >
            <div className="flex items-center justify-between gap-3 border-b border-navy/[0.06] px-6 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0077B6]/10">
                  <BadgeCheck className="h-4 w-4 text-[#0077B6]" />
                </span>
                <h2 className="text-sm font-black text-navy">البيانات الأساسية</h2>
              </div>
              {isVolunteerLocked ?
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-800">
                  <Lock className="h-3 w-3" />
                  مقفل للمتطوع
                </span>
              : null}
            </div>

            <div className="p-6">
              {isVolunteerLocked ?
                <div
                  className="mb-4 flex items-center gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/90 px-4 py-3 text-xs font-semibold text-amber-900"
                  data-testid="volunteer-profile-locked-note"
                >
                  <Lock className="h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    بياناتك الأساسية مقفلة لحساب المتطوع. إن احتجت إلى تصحيح أي بيان فتواصل مع الإدارة، ويمكنك تحديث صورتك الشخصية في أي وقت.
                  </span>
                </div>
              : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <ProfileInput
                  label="الاسم الكامل"
                  value={name}
                  onChange={setName}
                  disabled={isVolunteerLocked}
                  locked={isVolunteerLocked}
                  placeholder="الاسم كما سيظهر في المنصة"
                />
                <ProfileInput
                  label="البريد الإلكتروني"
                  type="email"
                  value={email}
                  disabled={isVolunteerLocked}
                  locked={isVolunteerLocked}
                  onChange={(v) => {
                    if (isVolunteerLocked) return
                    setEmailTouched(true)
                    setEmail(v)
                  }}
                  dir="ltr"
                  placeholder="example@domain.com"
                />

                {!isVolunteerLocked && !email.trim() ?
                  <p className="text-xs font-semibold text-amber-700 sm:col-span-2">البريد الإلكتروني مطلوب.</p>
                : !isVolunteerLocked && email.trim() && !emailValid ?
                  <p className="text-xs font-semibold text-amber-700 sm:col-span-2">صيغة البريد الإلكتروني غير سليمة.</p>
                : null}

                <ProfileInput
                  label="رقم الجوال"
                  value={phone}
                  onChange={setPhone}
                  disabled={isVolunteerLocked}
                  locked={isVolunteerLocked}
                  dir="ltr"
                  placeholder="+966 5X XXX XXXX"
                />
                <ProfileInput
                  label="المدينة"
                  value={city}
                  onChange={setCity}
                  disabled={isVolunteerLocked}
                  locked={isVolunteerLocked}
                  placeholder={dispAr(merged.city) || 'الرياض'}
                />
                <ProfileInput
                  label="الدولة"
                  value={country}
                  onChange={setCountry}
                  disabled={isVolunteerLocked}
                  locked={isVolunteerLocked}
                  placeholder={dispAr(merged.country) || 'المملكة العربية السعودية'}
                  className="sm:col-span-2"
                />
              </div>

              <ProfileTimezoneRow savedTimezone={merged.timezone ?? null} onSaved={() => void refreshUser().catch(() => undefined)} />

              {!isVolunteerLocked && emailTouched ?
                <p className="mt-4 rounded-xl border border-sky-200/80 bg-sky-50 px-4 py-2.5 text-xs font-semibold text-sky-900">
                  عند تغيير البريد الإلكتروني، قد تُرسَل رسالة تأكيد إلى العنوان الجديد.
                </p>
              : null}

              {!isVolunteerLocked ?
                <div className="mt-6 flex gap-3">
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.01 }}
                    whileTap={{ scale: 0.99 }}
                    disabled={saving || !emailValid}
                    onClick={() => void onSaveProfile()}
                    className="inline-flex items-center gap-2 rounded-xl bg-navy px-6 py-2.5 text-sm font-black text-white shadow-md shadow-navy/20 transition hover:bg-[#0077B6] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {saving ?
                      <><Loader2 className="h-4 w-4 animate-spin" /> جاري الحفظ…</>
                    : 'حفظ التعديلات'}
                  </motion.button>
                </div>
              : null}
            </div>
          </motion.section>

          {/* نبذة عني for instructors only */}
          {isInstructorUser ?
            <motion.section
              layout
              className="rounded-2xl border border-navy/[0.07] bg-white shadow-[0_4px_24px_-6px_rgba(12,42,75,0.10)]"
            >
              <div className="flex items-center gap-3 border-b border-navy/[0.06] px-6 py-4">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F28C00]/10">
                  <BookOpen className="h-4 w-4 text-[#F28C00]" />
                </span>
                <div>
                  <h2 className="text-sm font-black text-navy">نبذة عني</h2>
                  <p className="text-[11px] font-medium text-slate-400">تظهر هذه النبذة للطلاب في صفحة تفاصيل الدورة.</p>
                </div>
              </div>

              <div className="p-6">
                <label className="block space-y-2">
                  <textarea
                    value={instructorBio}
                    disabled={isVolunteerLocked}
                    onChange={(e) => setInstructorBio(e.target.value)}
                    rows={5}
                    maxLength={2000}
                    placeholder="اكتب نبذة قصيرة عن خبرتك ومجالاتك التعليمية..."
                    className="w-full resize-y rounded-xl border border-navy/[0.08] bg-slate-50/80 px-4 py-3 text-sm font-semibold text-navy outline-none ring-2 ring-transparent transition placeholder:font-normal placeholder:text-slate-400 focus:border-[#0077B6]/40 focus:bg-white focus:ring-[#0077B6]/10 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 disabled:opacity-80"
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-400">
                      {instructorBio.length} / 2000 حرف
                    </span>
                    {instructorBio.trim() ?
                      <span className="text-[11px] font-semibold text-emerald-700">
                        ✓ ستظهر هذه النبذة على صفحات الدورات التي تدرّسها
                      </span>
                    : null}
                  </div>
                </label>
              </div>
            </motion.section>
          : null}

          {/* حالة الحساب والأمان */}
          <motion.section
            layout
            className="rounded-2xl border border-navy/[0.07] bg-white shadow-[0_4px_24px_-6px_rgba(12,42,75,0.10)]"
          >
            <div className="flex items-center gap-3 border-b border-navy/[0.06] px-6 py-4">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy/[0.06]">
                <Lock className="h-4 w-4 text-navy/60" />
              </span>
              <h2 className="text-sm font-black text-navy">حالة الحساب والأمان</h2>
            </div>

            <div className="p-6">
              <dl className="grid gap-3 sm:grid-cols-2">
                <InfoCell label="البريد الإلكتروني" value={getUserDisplayEmail(merged) || AR_UNSPECIFIED} mono dir="ltr" />
                <InfoCell
                  label="حالة التأكيد"
                  value={merged.email_verified_at ? 'موثّق' : 'غير موثّق'}
                  accent={merged.email_verified_at ? 'green' : 'amber'}
                />
                <InfoCell label="رقم الحساب" value={merged.id > 0 ? `#${merged.id}` : AR_UNSPECIFIED} mono />
                <InfoCell label="نوع الحساب" value={roleLabel || dispAr(merged.role as string | undefined)} />
              </dl>
            </div>
          </motion.section>

          {/* بياناتي: الوصول إلى البيانات ونقلها (AVG/GDPR) */}
          <motion.section
            layout
            data-testid="profile-data-export"
            className="rounded-2xl border border-navy/[0.08] bg-white shadow-[0_4px_24px_-6px_rgba(12,42,75,0.08)]"
          >
            <div className="flex items-center gap-3 border-b border-navy/[0.06] px-6 py-4">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-navy/10 bg-slate-50">
                <Download className="h-4 w-4 text-navy" />
              </span>
              <h2 className="text-sm font-black text-navy">بياناتي</h2>
            </div>
            <div className="p-6">
              <p className="text-sm font-medium leading-relaxed text-slate-600">
                نزّل نسخة منظّمة (ملف JSON) من بياناتك لدى EMC: بيانات الحساب، والتسجيلات، والطلبات والفواتير والمدفوعات، والشهادات، والتقييمات، والتسليمات، وتذاكر الدعم، وتفضيلات الإشعارات، وسجلّ نشاط حسابك.
              </p>
              <label className="mt-4 block max-w-sm">
                <span className="mb-1.5 block text-xs font-black text-navy">كلمة المرور الحالية</span>
                <input
                  type="password"
                  data-testid="export-password"
                  value={exportPassword}
                  onChange={(e) => setExportPassword(e.target.value)}
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-navy/[0.08] bg-slate-50 px-4 py-3 text-sm font-bold outline-none transition focus:border-customBlue"
                />
              </label>
              <button
                type="button"
                data-testid="export-my-data"
                disabled={exportBusy || !exportPassword}
                onClick={() => void onExportData()}
                className="mt-4 inline-flex items-center gap-2 rounded-xl border border-navy/15 bg-slate-50 px-5 py-2.5 text-sm font-black text-navy transition hover:bg-slate-100 disabled:opacity-50"
              >
                {exportBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                تصدير بياناتي
              </button>
            </div>
          </motion.section>

          {/* حذف الحساب */}
          <motion.section
            layout
            className="rounded-2xl border border-red-200/60 bg-white shadow-[0_4px_24px_-6px_rgba(12,42,75,0.08)]"
          >
            <div className="flex items-center gap-3 border-b border-red-100/80 px-6 py-4">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-red-100 bg-red-50">
                <Trash2 className="h-4 w-4 text-red-600" />
              </span>
              <h2 className="text-sm font-black text-red-900">حذف الحساب</h2>
            </div>

            <div className="p-6">
              <p className="text-sm font-medium leading-relaxed text-red-900/80">
                يمكنك حذف حسابك بنفسك. يُزال اسمك وبريدك وهاتفك وصورتك وتفضيلاتك ويُسجَّل خروجك من كل الأجهزة، ولا يمكن التراجع عن ذلك. السجلات المالية (الطلبات والفواتير والمدفوعات) يُلزمنا القانون الهولندي بحفظها سبع سنوات، فيبقى فيها اسم المشتري وبريده كما في الفاتورة فقط؛ أما حسابك فيصير مجهول الهوية. الشهادات الصادرة تبقى قابلة للتحقق منها باسم المتخرّج دون بريده. وما سوى ذلك (مثل طلبات الانضمام المرسلة بالبريد) يُحذف بطلب إلى info@edumc.nl.
              </p>

              {hideSelfDelete ?
                <p className="mt-4 rounded-xl border border-red-100 bg-red-50/80 px-4 py-3 text-xs font-semibold text-red-900">
                  حسابات المدربين والفريق والشركاء والمتطوعين والسفراء والإدارة تُحذف بطلب إلى الإدارة على info@edumc.nl، لنسلّم أولًا ما يرتبط بالحساب من مسؤوليات. يمكنك تنزيل نسخة من بياناتك من القسم أعلاه في أي وقت.
                </p>
              :
                <button
                  type="button"
                  onClick={() => {
                    setDeletePhrase('')
                    setDeletePassword('')
                    setDeleteOpen(true)
                  }}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-5 py-2.5 text-sm font-black text-red-800 transition hover:bg-red-100"
                >
                  <Trash2 className="h-4 w-4" />
                  حذف حسابي
                </button>
              }
            </div>
          </motion.section>
        </div>
      </div>

      {/* Delete confirmation dialog */}
      <AnimatePresence>
        {deleteOpen ?
          <motion.div
            role="presentation"
            className="fixed inset-0 z-50 grid place-items-center bg-[#0F172A]/60 p-4 backdrop-blur-sm"
            dir="rtl"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setDeleteOpen(false)
            }}
          >
            <motion.div
              layout
              initial={{ opacity: 0, scale: 0.97, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.22 }}
              className="w-full max-w-md overflow-hidden rounded-2xl border border-navy/[0.08] bg-white shadow-2xl"
            >
              <div className="border-b border-navy/[0.06] px-6 py-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-red-100 bg-red-50">
                  <UserRound className="h-5 w-5 text-red-600" />
                </div>
                <h3 className="mt-3 text-base font-black text-navy">تأكيد حذف الحساب</h3>
                <p className="mt-2 text-sm font-medium leading-relaxed text-slate-600">
                  اكتب حرفًا بحرف للتأكيد:&nbsp;
                  <span className="font-black text-navy">تأكيد الحذف</span>
                </p>
              </div>

              <div className="space-y-4 px-6 py-5">
                <input
                  value={deletePhrase}
                  onChange={(e) => setDeletePhrase(e.target.value)}
                  placeholder="تأكيد الحذف"
                  className="w-full rounded-xl border border-navy/[0.08] bg-slate-50 px-4 py-3 text-sm font-bold outline-none transition focus:border-red-300 focus:bg-white focus:ring-2 focus:ring-red-100"
                  autoComplete="off"
                />
                <label className="block">
                  <span className="mb-1.5 block text-xs font-black text-navy">كلمة المرور الحالية</span>
                  <input
                    type="password"
                    data-testid="delete-account-password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    autoComplete="current-password"
                    className="w-full rounded-xl border border-navy/[0.08] bg-slate-50 px-4 py-3 text-sm font-bold outline-none transition focus:border-red-300"
                  />
                </label>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    className="rounded-xl border border-navy/10 bg-slate-50 px-5 py-2.5 text-sm font-black text-navy transition hover:bg-slate-100"
                    disabled={deleteBusy}
                    onClick={() => setDeleteOpen(false)}
                  >
                    تراجع
                  </button>
                  <button
                    type="button"
                    disabled={deleteBusy || deletePhrase.trim() !== 'تأكيد الحذف' || !deletePassword}
                    onClick={() => void onConfirmDelete()}
                    className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-black text-white transition hover:bg-red-700 disabled:opacity-40"
                  >
                    {deleteBusy ?
                      <><Loader2 className="h-4 w-4 animate-spin" /> جاري التنفيذ…</>
                    : 'حذف الحساب'}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        : null}
      </AnimatePresence>
    </motion.div>
  )
}

/**
 * The zone program times are shown in. Saved on its own (PUT /profile/timezone) — it is a display preference, so it stays editable even when
 * the rest of the profile is locked (volunteers). Without a saved zone the suggestion is the browser's.
 */
function ProfileTimezoneRow({ savedTimezone: loadedTimezone, onSaved }: { savedTimezone: string | null; onSaved: (timezone: string) => void }) {
  const [choice, setChoice] = useState<string | null>(null)
  // the zone just saved: the profile above was fetched before it, so its (older) zone must not be shown again as the saved one
  const [justSaved, setJustSaved] = useState<string | null>(null)
  const savedTimezone = justSaved ?? loadedTimezone
  const [saving, setSaving] = useState(false)
  const suggested = savedTimezone ? null : detectBrowserTimezone()
  const value = choice ?? savedTimezone ?? suggested
  const dirty = value !== null && value !== savedTimezone

  async function save() {
    if (!value || saving) return
    setSaving(true)
    const tid = loadingToast('جاري حفظ المنطقة الزمنية...')
    try {
      const saved = await saveProfileTimezone(value)
      setJustSaved(saved.timezone)
      setChoice(null)
      successToast('تم حفظ المنطقة الزمنية', tid)
      onSaved(saved.timezone)
    } catch (e) {
      errorToast(getApiErrorMessage(e), tid)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-6 border-t border-navy/[0.06] pt-5" data-testid="profile-timezone">
      <label htmlFor="profile-timezone-input" className="text-xs font-black text-navy">المنطقة الزمنية</label>
      <p id="profile-timezone-hint" className="mb-2 mt-1 text-[11px] font-medium text-slate-500">
        {savedTimezone ?
          <>نعرض لك مواعيد الورش والدورات بـ{timezoneLabelAr(savedTimezone)}.</>
        : <>اقترحنا منطقتك الزمنية من متصفحك، أكّدها أو غيّرها. إلى أن تؤكّدها نعرض المواعيد بتوقيت هولندا ({SCHEDULE_TIMEZONE}).</>}
      </p>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-[16rem] flex-1 sm:max-w-md">
          <TimezoneSelect value={value} onChange={setChoice} inputId="profile-timezone-input" instanceId="emc-profile-timezone" describedBy="profile-timezone-hint" compact disabled={saving} />
        </div>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || !value || (savedTimezone !== null && !dirty)}
          aria-busy={saving}
          data-testid="profile-timezone-save"
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-navy/15 bg-slate-50 px-4 text-xs font-black text-navy transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          {savedTimezone ? 'حفظ المنطقة الزمنية' : 'تأكيد المنطقة الزمنية'}
        </button>
      </div>
    </div>
  )
}

function ProfileInput({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  dir,
  className,
  disabled = false,
  locked = false,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  type?: string
  dir?: 'rtl' | 'ltr'
  className?: string
  disabled?: boolean
  locked?: boolean
}) {
  return (
    <label className={`block space-y-1.5 ${className ?? ''}`}>
      <span className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-slate-500">
        <span>{label}</span>
        {locked ? <Lock className="h-3 w-3 text-amber-600" /> : null}
      </span>
      <input
        type={type}
        dir={dir}
        value={value}
        disabled={disabled}
        readOnly={disabled}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={`h-11 w-full rounded-xl border border-navy/[0.08] bg-slate-50/80 px-4 text-sm font-semibold text-navy outline-none ring-2 ring-transparent transition placeholder:font-normal placeholder:text-slate-400 focus:border-[#0077B6]/40 focus:bg-white focus:ring-[#0077B6]/10 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 disabled:opacity-80 ${dir === 'ltr' ? 'text-right' : ''}`}
      />
    </label>
  )
}

function InfoCell({
  label,
  value,
  mono,
  dir,
  accent,
}: {
  label: string
  value: string
  mono?: boolean
  dir?: 'ltr'
  accent?: 'green' | 'amber'
}) {
  const textColor =
    accent === 'green' ? 'text-emerald-700'
    : accent === 'amber' ? 'text-amber-700'
    : 'text-navy'

  return (
    <div className="rounded-xl border border-navy/[0.05] bg-slate-50/70 px-4 py-3">
      <dt className="text-[10px] font-black uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className={`mt-1 break-all text-sm font-bold ${mono ? 'font-mono' : ''} ${textColor}`} dir={dir}>
        {value}
      </dd>
    </div>
  )
}

