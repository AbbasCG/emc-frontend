import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertCircle, BadgeCheck, Camera, GraduationCap, IdCard, Info, Loader2, Mail, RefreshCw, Star } from 'lucide-react'
import toast from '@/lib/toast'
import { useAuth } from '@/contexts/AuthContext'
import { getApiErrorMessage } from '@/api/apiErrors'
import { fetchAmbassadorProfile, uploadAmbassadorPhoto, type AmbassadorProfile, type AmbassadorProfileStatus } from '@/api/ambassadorProfileApi'
import { AmbassadorStatusBadge } from '@/components/ambassador/AmbassadorStatusBadge'
import { AR_UNSPECIFIED, dispAr } from '@/utils/dispAr'
import { formatDate } from '@/utils/dateTime'

const CARD = 'rounded-3xl border border-detail-line bg-white p-5 shadow-[0_1px_2px_rgba(12,42,75,0.04)] sm:p-6'
const MAX_PHOTO_BYTES = 3 * 1024 * 1024
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** What each status means to the ambassador, in plain words, and what stays available. */
const STATUS_NOTE: Record<AmbassadorProfileStatus, { title: string; body: string }> = {
  unknown: {
    title: 'تعذّر تحديد حالتك',
    body: 'وصلت حالة لا يعرفها التطبيق. ملفك متاح للاطلاع فقط والإجراءات المخصصة للسفراء النشطين غير متاحة. تواصل مع إدارة السفراء.',
  },
  active: {
    title: 'أنت سفير نشط',
    body: 'ملفك مفعّل ويمكنك تحديث صورتك الشخصية. البيانات الأكاديمية تُدار من إدارة السفراء، وتواصل معها لتصحيح أي معلومة.',
  },
  paused: {
    title: 'سفيرك متوقف حاليًا',
    body: 'ما زال ملفك متاحًا لك للاطلاع على حالتك، لكن الإجراءات المخصصة للسفراء النشطين، ومنها تغيير الصورة من هذه الصفحة، غير متاحة إلى أن تعيد الإدارة تفعيلك. حسابك ودخولك كما هما.',
  },
  former: {
    title: 'لم تعد سفيرًا',
    body: 'ملفك مفتوح لك للاطلاع على حالتك فقط، والإجراءات المخصصة للسفراء النشطين غير متاحة. حسابك ودخولك كما هما. لأي استفسار تواصل مع إدارة السفراء.',
  },
}

/** The server's own English upload failure (a file over the PHP / web-server limit) becomes a plain Arabic sentence. */
function photoMessage(message: string): string {
  return /failed to upload|too large|exceeds|limit/i.test(message) ? 'تعذّر رفع الصورة: حجمها أكبر مما يقبله الخادم. جرّب صورة أصغر.' : message
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '؟'
  return parts.length === 1 ? parts[0].slice(0, 1) : `${parts[0].slice(0, 1)}${parts[parts.length - 1].slice(0, 1)}`
}

function Avatar({ url, name }: { url: string | null; name: string }) {
  // Remember WHICH url failed, so a new photo is tried again instead of staying on the initials.
  const [failed, setFailed] = useState<string | null>(null)
  const shown = url && url !== failed ? url : null

  return (
    <span className="relative grid h-28 w-28 shrink-0 place-items-center overflow-hidden rounded-full bg-deepBlue text-3xl font-black text-white shadow-lg ring-4 ring-white sm:h-32 sm:w-32">
      {shown ?
        <img src={shown} alt={`الصورة الشخصية لـ${name}`} className="h-full w-full object-cover" referrerPolicy="no-referrer" onError={() => setFailed(url)} />
      : <span aria-hidden>{initialsOf(name)}</span>}
    </span>
  )
}

/** One label / value row. `optional` rows disappear when the value is empty; the others say «غير محدد». */
function Row({ label, value, optional = false, children }: { label: string; value?: string | null; optional?: boolean; children?: ReactNode }) {
  const empty = !children && dispAr(value ?? null) === AR_UNSPECIFIED
  if (empty && optional) return null

  return (
    <div className="grid grid-cols-1 gap-1 border-b border-detail-line py-3 last:border-b-0 sm:grid-cols-[130px_minmax(0,1fr)] sm:items-center sm:gap-6">
      <dt className="text-[12px] font-semibold text-slate-500">{label}</dt>
      <dd className={`min-w-0 text-[14px] [overflow-wrap:anywhere] ${empty ? 'font-semibold text-slate-500' : 'font-black text-deepBlue'}`}>{children ?? dispAr(value ?? null)}</dd>
    </div>
  )
}

/**
 * «ملف السفير» — the signed-in account's own ambassador profile: photo, name, number, status, and the academic data.
 *
 * Read-only apart from the photo, which only an ACTIVE ambassador changes here. The server finds the record through the signed-in
 * account (no id is sent), so this page can only ever show, and only ever change, the caller's own profile.
 */
export default function AmbassadorProfilePage() {
  const { refreshUser } = useAuth()
  const [profile, setProfile] = useState<AmbassadorProfile | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'unlinked' | 'error'>('loading')
  const [uploading, setUploading] = useState(false)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    setState('loading')
    try {
      const p = await fetchAmbassadorProfile()
      setProfile(p)
      setState(p ? 'ready' : 'unlinked')
    } catch {
      setState('error')
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the request starts on mount; state is only set from its callbacks
    void load()
  }, [load])

  async function onPick(file: File | undefined) {
    if (input.current) input.current.value = ''
    if (!file || uploading) return
    setPhotoError(null)

    // Quick feedback only; the server validates the file again.
    if (!PHOTO_TYPES.includes(file.type)) {
      setPhotoError('اختر صورة بصيغة JPG أو PNG أو WEBP.')
      return
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setPhotoError('حجم الصورة أكبر من 3 ميغابايت.')
      return
    }

    setUploading(true)
    try {
      setProfile(await uploadAmbassadorPhoto(file))
      toast.success('تم تحديث صورتك الشخصية')
      void refreshUser()
    } catch (e) {
      setPhotoError(photoMessage(getApiErrorMessage(e)))
    } finally {
      setUploading(false)
    }
  }

  if (state === 'loading') {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-5" role="status" aria-busy="true">
        <span className="sr-only">جارٍ تحميل ملف السفير</span>
        <div className="h-64 animate-pulse rounded-3xl bg-slate-100" />
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="h-48 animate-pulse rounded-3xl bg-slate-100" />
          <div className="h-48 animate-pulse rounded-3xl bg-slate-100" />
        </div>
      </div>
    )
  }

  if (state === 'error') {
    return (
      <div role="alert" className="mx-auto flex w-full max-w-xl flex-col items-center gap-3 rounded-3xl border border-rose-100 bg-rose-50 px-6 py-10 text-center">
        <AlertCircle className="h-7 w-7 text-rose-600" aria-hidden />
        <p className="text-sm font-black text-rose-800">تعذّر تحميل ملف السفير.</p>
        <button type="button" onClick={() => void load()} className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-black text-rose-700 ring-1 ring-rose-200">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          إعادة المحاولة
        </button>
      </div>
    )
  }

  if (state === 'unlinked' || !profile) {
    return (
      <div className="mx-auto w-full max-w-xl rounded-3xl border border-detail-line bg-white px-6 py-10 text-center shadow-sm">
        <Star className="mx-auto h-8 w-8 text-slate-300" aria-hidden />
        <h1 className="mt-3 text-lg font-black text-deepBlue">حسابك غير مرتبط بسجل سفير</h1>
        <p className="mt-2 text-[13px] font-semibold leading-7 text-slate-500">
          يظهر ملف السفير للحساب المرتبط بسجل سفير معتمد بعد تفعيله. إن اعتُمد طلبك فتتحقق إدارة السفراء من حسابك وتربطه وتفعّله، وتصلك رسالة عند اكتمال ذلك؛ ويمكنك التواصل معها لتسريع الأمر.
        </p>
      </div>
    )
  }

  const note = STATUS_NOTE[profile.status]
  const canChangePhoto = profile.is_active

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5" dir="rtl">
      <section aria-labelledby="ambassador-name" className="overflow-hidden rounded-3xl border border-detail-line bg-white shadow-[0_1px_2px_rgba(12,42,75,0.04)]">
        <div className="h-24 bg-gradient-to-l from-deepBlue via-deepBlue to-customBlue sm:h-28" aria-hidden />

        <div className="px-5 pb-6 sm:px-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
            <div className="relative -mt-14 self-start sm:-mt-16">
              <Avatar url={profile.photo_url} name={profile.name} />
              <label
                className={`absolute -bottom-1 -start-1 grid h-10 w-10 place-items-center rounded-full border-2 border-white bg-customBlue text-white shadow-md transition focus-within:ring-2 focus-within:ring-customBlue/50 ${
                  canChangePhoto && !uploading ? 'cursor-pointer hover:bg-deepBlue' : 'cursor-not-allowed opacity-50'
                }`}
              >
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Camera className="h-4 w-4" aria-hidden />}
                <span className="sr-only">تغيير الصورة الشخصية</span>
                <input
                  ref={input}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={!canChangePhoto || uploading}
                  onChange={(e) => void onPick(e.target.files?.[0])}
                />
              </label>
            </div>

            <div className="min-w-0 flex-1 sm:pt-4">
              <h1 id="ambassador-name" className="text-2xl font-black leading-tight text-deepBlue [overflow-wrap:anywhere]">{profile.name || AR_UNSPECIFIED}</h1>
              <p className="mt-1 flex items-center gap-1.5 text-[14px] font-black text-accent-700">
                <BadgeCheck className="h-4 w-4" aria-hidden />
                {profile.title}
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <div className="inline-flex items-baseline gap-2 rounded-xl border border-dashed border-detail-line bg-paper px-3 py-1.5">
                  <span className="text-[11px] font-bold text-slate-500">رقم السفير</span>
                  <span data-testid="ambassador-number" dir="ltr" className="text-[14px] font-black tracking-[0.12em] text-deepBlue tabular-nums">
                    {profile.ambassador_number ?? AR_UNSPECIFIED}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <p className={`mt-4 text-[12px] font-semibold ${photoError ? 'text-rose-700' : 'text-slate-500'}`} role={photoError ? 'alert' : undefined}>
            {photoError ??
              (canChangePhoto ?
                'يمكنك استبدال صورتك الشخصية (JPG أو PNG أو WEBP، حتى 3 ميغابايت). تظهر الصورة الجديدة بعد الحفظ.'
              : 'تغيير الصورة متاح للسفير النشط فقط.')}
          </p>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <section aria-labelledby="ambassador-membership" className={CARD}>
            <h2 id="ambassador-membership" className="mb-2 flex items-center gap-2 text-[15px] font-black text-deepBlue">
              <IdCard className="h-[18px] w-[18px] text-customBlue" aria-hidden />
              بيانات العضوية
            </h2>
            <dl>
              <Row label="رقم السفير">
                <span dir="ltr" className="whitespace-nowrap tabular-nums tracking-wider">{profile.ambassador_number ?? AR_UNSPECIFIED}</span>
              </Row>
              <Row label="الحالة">
                <AmbassadorStatusBadge status={profile.status} label={profile.status_label} />
              </Row>
              <Row label="تاريخ الاعتماد" value={profile.approved_at ? formatDate(profile.approved_at) : null} optional />
              <Row label="تفعيل الحساب">
                <span
                  data-testid="ambassador-activation-state"
                  data-activated={profile.account_activated ? 'true' : 'false'}
                  className={`inline-flex items-center rounded-full px-3 py-1 text-[12px] font-black ring-1 ring-inset ${
                    profile.account_activated ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-amber-50 text-amber-800 ring-amber-200'
                  }`}
                >
                  {profile.account_activated ? 'مفعَّل' : profile.is_active ? 'بانتظار التفعيل' : 'غير مفعَّل'}
                </span>
              </Row>
            </dl>
            {profile.account_activated || !profile.is_active ? null : (
              <p data-testid="ambassador-activation-pending" className="mt-3 rounded-xl bg-amber-50 px-3 py-2.5 text-[12px] font-bold leading-6 text-amber-900">
                تمت الموافقة على طلبك، لكن تفعيل حسابك كسفير لم يكتمل بعد. يراجع فريق المركز حسابك ويفعّله، وتصلك رسالة «تم تفعيل ملفك» عند اكتماله.
              </p>
            )}
          </section>

          {profile.account_email ?
            <section aria-labelledby="ambassador-account" className={CARD}>
              <h2 id="ambassador-account" className="mb-2 flex items-center gap-2 text-[15px] font-black text-deepBlue">
                <Mail className="h-[18px] w-[18px] text-customBlue" aria-hidden />
                حسابك
              </h2>
              <dl>
                <Row label="بريد الحساب">
                  <span dir="ltr" data-testid="ambassador-account-email">{profile.account_email}</span>
                </Row>
              </dl>
              <p className="mt-2 text-[11px] font-semibold leading-5 text-slate-500">يظهر لك وحدك. حسابك وسجلاتك التعليمية (الدورات والشهادات والفواتير) كما هي.</p>
            </section>
          : null}
        </div>

        <div className="space-y-5">
          <section aria-labelledby="ambassador-academic" className={CARD}>
            <h2 id="ambassador-academic" className="mb-2 flex items-center gap-2 text-[15px] font-black text-deepBlue">
              <GraduationCap className="h-[18px] w-[18px] text-customBlue" aria-hidden />
              البيانات الأكاديمية
            </h2>
            <dl>
              <Row label="الجامعة" value={profile.university} />
              <Row label="الكلية" value={profile.faculty} />
              <Row label="التخصص" value={profile.major} />
              <Row label="السنة الدراسية" value={profile.study_year} optional />
              <Row label="الدولة" value={profile.country} optional />
              <Row label="المدينة" value={profile.city} optional />
            </dl>
          </section>

          <section aria-labelledby="ambassador-status-note" className={CARD}>
            <h2 id="ambassador-status-note" className="mb-2 flex items-center gap-2 text-[15px] font-black text-deepBlue">
              <Info className="h-[18px] w-[18px] text-customBlue" aria-hidden />
              حالتك كسفير
            </h2>
            <p data-testid="ambassador-status-note" className="text-[14px] font-black text-deepBlue">{note.title}</p>
            <p className="mt-2 text-[13px] font-semibold leading-7 text-slate-500">{note.body}</p>
          </section>
        </div>
      </div>
    </div>
  )
}
