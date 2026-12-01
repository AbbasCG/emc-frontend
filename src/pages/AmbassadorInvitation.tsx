import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'
import { motion } from 'framer-motion'
import { AlertCircle, CheckCircle2, Clock, Eye, EyeOff, Loader2, LockKeyhole, MailWarning } from 'lucide-react'
import PublicSeo from '@/components/public/PublicSeo'
import { getApiErrorMessage } from '@/api/apiErrors'
import {
  InvitationError,
  acceptAmbassadorInvitation,
  inspectAmbassadorInvitation,
  type InvitationInspection,
  type InvitationStatus,
} from '@/api/ambassadorInvitationApi'

const MIN_LENGTH = 8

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

type View = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'unusable'; status: Exclude<InvitationStatus, 'valid'> } | { kind: 'form'; info: InvitationInspection } | { kind: 'done' }

const UNUSABLE_COPY: Record<Exclude<InvitationStatus, 'valid'>, { title: string; body: string; tone: string; Icon: typeof Clock }> = {
  expired: {
    title: 'انتهت صلاحية رابط الدعوة',
    body: 'الرابط صالح لمدة محدودة. تواصل مع إدارة المنصة ليرسلوا لك رابطًا جديدًا.',
    tone: 'bg-amber-50 text-amber-600 ring-amber-100',
    Icon: Clock,
  },
  used: {
    title: 'استُخدم هذا الرابط من قبل',
    body: 'يُستخدم رابط الدعوة مرة واحدة فقط. إذا أكملتَ الدعوة سابقًا فسجّل الدخول بكلمة المرور التي اخترتها، وإن لم تكن أنت من أكملها فتواصل مع الإدارة.',
    tone: 'bg-slate-50 text-slate-500 ring-slate-200',
    Icon: MailWarning,
  },
  invalid: {
    title: 'رابط الدعوة غير صالح',
    body: 'الرابط غير صحيح أو أُلغي أو حلّ محلّه رابط أحدث. افتح الرابط الوارد في أحدث رسالة وصلتك، أو تواصل مع الإدارة.',
    tone: 'bg-red-50 text-red-500 ring-red-100',
    Icon: AlertCircle,
  },
}

/** /ambassador-invitation — the person completes the invitation by choosing a password; that verifies their email and activates their profile. */
export default function AmbassadorInvitation() {
  const tokenRef = useRef<string>('')
  const [view, setView] = useState<View>({ kind: 'loading' })
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [reveal, setReveal] = useState(false)
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  // a synchronous guard: two quick presses in the same tick must still send ONE request
  const busy = useRef(false)

  useEffect(() => {
    let alive = true
    const load = () => {
      tokenRef.current = readInvitationToken()
      void (async () => {
        try {
          const info = await inspectAmbassadorInvitation(tokenRef.current)
          if (!alive) return
          setView(info.status === 'valid' ? { kind: 'form', info } : { kind: 'unusable', status: info.status })
        } catch (e) {
          if (alive) setView({ kind: 'error', message: getApiErrorMessage(e) })
        }
      })()
    }
    load()

    // a second link opened in the SAME page (a hash-only navigation does not remount the component) must start over, not show the last result
    const onHash = () => {
      if (!/(?:^|[#&])t=[A-Za-z0-9]+/.test(window.location.hash)) return
      setView({ kind: 'loading' })
      setPassword('')
      setConfirmation('')
      setError('')
      setTouched(false)
      load()
    }
    window.addEventListener('hashchange', onHash)

    return () => {
      alive = false
      window.removeEventListener('hashchange', onHash)
    }
  }, [])

  const tooShort = password.length > 0 && password.length < MIN_LENGTH
  const mismatch = touched && confirmation.length > 0 && password !== confirmation
  const valid = password.length >= MIN_LENGTH && password === confirmation

  async function submit(e: FormEvent) {
    e.preventDefault()
    setTouched(true)
    if (busy.current || !valid) return
    busy.current = true
    setSaving(true)
    setError('')
    try {
      await acceptAmbassadorInvitation(tokenRef.current, password, confirmation)
      tokenRef.current = ''
      remembered = ''
      setPassword('')
      setConfirmation('')
      setView({ kind: 'done' })
    } catch (err) {
      if (err instanceof InvitationError && err.reason !== 'validation') {
        setView({ kind: 'unusable', status: err.reason as Exclude<InvitationStatus, 'valid'> })
      } else {
        setError(err instanceof InvitationError ? err.message : getApiErrorMessage(err))
      }
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  const card = 'mx-auto max-w-md rounded-3xl bg-white p-8 text-right shadow-emc-lg ring-1 ring-line sm:p-10'
  const inputCls =
    'h-14 w-full rounded-xl border bg-slate-50 pr-12 pl-12 text-right font-semibold text-deepBlue outline-none transition focus:bg-white focus:ring-4'

  return (
    <div className="bg-paper pt-20" dir="rtl" lang="ar">
      <PublicSeo title="إكمال دعوة السفير" description="أكمل دعوتك كسفير في منصة EMC بتعيين كلمة مرور لحسابك." path="/ambassador-invitation" noIndex />
      <section className="px-4 py-20 sm:px-6 lg:px-8">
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
            const copy = UNUSABLE_COPY[view.status]

            return (
              <div className={`${card} text-center`} role="status" data-testid="invitation-unusable" data-status={view.status}>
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
            <h1 className="mt-6 text-lg font-black text-deepBlue">اكتملت الدعوة</h1>
            <p className="mt-2 text-sm font-semibold leading-7 text-slate-500">
              عيّنتَ كلمة المرور ووُثِّق بريدك وفُعِّل ملفك كسفير. سجّل الدخول الآن ببريدك وكلمة المرور التي اخترتها.
            </p>
            <Link
              to="/login"
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-customOrange px-6 py-3 font-extrabold text-white shadow-emc-md transition hover:brightness-[1.03]"
            >
              تسجيل الدخول
            </Link>
          </div>
        : (
          <motion.div className={card} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }} data-testid="invitation-form">
            <span className="emc-eyebrow-accent mb-4">
              <LockKeyhole size={15} />
              دعوة سفير EMC
            </span>
            <h1 className="emc-title-arc font-display text-2xl font-black tracking-tight text-deepBlue">أكمل حسابك كسفير</h1>
            <p className="mt-3 text-sm font-semibold leading-7 text-slate-600">
              أهلًا {view.info.name ? <strong className="text-deepBlue">{view.info.name}</strong> : null}، أنشأنا لك حسابًا على المنصة
              {view.info.emailMasked ? <> ببريدك <bdi dir="ltr" className="font-black text-deepBlue">{view.info.emailMasked}</bdi></> : null}.
              اختر كلمة مرور لتكتمل الدعوة؛ وبذلك يُوثَّق بريدك ويُفعَّل ملفك كسفير.
            </p>

            {error ?
              <div role="alert" className="mt-5 flex items-start gap-3 rounded-xl bg-red-50 p-4 text-red-700 ring-1 ring-red-100">
                <AlertCircle size={20} className="mt-0.5 shrink-0" />
                <p className="text-sm font-bold">{error}</p>
              </div>
            : null}

            <form onSubmit={(e) => void submit(e)} className="mt-7 grid gap-5" noValidate>
              <label className="grid gap-2 text-sm font-black text-deepBlue">
                كلمة المرور الجديدة
                <span className="relative block">
                  <LockKeyhole size={20} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
                  <input
                    type={reveal ? 'text' : 'password'}
                    dir="ltr"
                    required
                    autoComplete="new-password"
                    data-testid="invitation-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={saving}
                    className={`${inputCls} ${tooShort ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : 'border-slate-200 focus:border-customBlue focus:ring-sky-100'}`}
                  />
                  <button
                    type="button"
                    onClick={() => setReveal((v) => !v)}
                    aria-label={reveal ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute left-3 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 transition hover:text-customBlue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40"
                  >
                    {reveal ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </span>
                <span className={`text-[11px] font-bold ${tooShort ? 'text-red-600' : 'text-slate-500'}`}>{MIN_LENGTH} أحرف على الأقل.</span>
              </label>

              <label className="grid gap-2 text-sm font-black text-deepBlue">
                تأكيد كلمة المرور
                <span className="relative block">
                  <LockKeyhole size={20} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
                  <input
                    type={reveal ? 'text' : 'password'}
                    dir="ltr"
                    required
                    autoComplete="new-password"
                    data-testid="invitation-confirmation"
                    value={confirmation}
                    onChange={(e) => setConfirmation(e.target.value)}
                    onBlur={() => setTouched(true)}
                    disabled={saving}
                    className={`${inputCls} ${mismatch ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : 'border-slate-200 focus:border-customBlue focus:ring-sky-100'}`}
                  />
                </span>
                {mismatch ? <p className="text-[11px] font-bold text-red-600">كلمتا المرور غير متطابقتين.</p> : null}
              </label>

              <button
                type="submit"
                disabled={saving || !valid}
                aria-busy={saving}
                data-testid="invitation-submit"
                className="inline-flex h-14 items-center justify-center gap-2 rounded-xl bg-customOrange font-extrabold text-white shadow-lg shadow-orange-100 transition disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ?
                  <>
                    <span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    جارٍ إكمال الدعوة…
                  </>
                : 'إكمال الدعوة'}
              </button>
              <p className="text-center text-[11px] font-semibold leading-6 text-slate-500">لا نرسل كلمة المرور بالبريد أبدًا، وهذا الرابط يعمل مرة واحدة فقط.</p>
            </form>
          </motion.div>
        )}
      </section>
    </div>
  )
}
