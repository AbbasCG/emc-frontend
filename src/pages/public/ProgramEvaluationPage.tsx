import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'
import { motion } from 'framer-motion'
import { AlertCircle, Ban, CheckCircle2, Clock, Loader2, MailWarning, Star, UserX } from 'lucide-react'
import PublicSeo from '@/components/public/PublicSeo'
import { useOptionalAuth } from '@/contexts/AuthContext'
import { getApiErrorMessage } from '@/api/apiErrors'
import {
  EvaluationSubmitError,
  inspectProgramEvaluation,
  submitProgramEvaluation,
  type EvaluationAnswer,
  type EvaluationAnswers,
  type EvaluationInspection,
  type EvaluationQuestion,
  type EvaluationState,
} from '@/api/programJourneyApi'

/**
 * The evaluation link lives in the URL FRAGMENT (`#t=…`), exactly like the instructor invitation: a fragment is never sent to a
 * server, a proxy log or a referrer. It is read once and removed from the address bar, then kept in sessionStorage (this tab only,
 * never localStorage) so a reload or a retry after a transient error still works. It is forgotten when the page is left, when the
 * signed-in account changes and once the evaluation is sent. It is never logged and never put in a URL.
 */
const TOKEN_STORAGE_KEY = 'emc:program-evaluation-token'
const TOKEN_SHAPE = /^[A-Za-z0-9_-]+$/

/** Used only when sessionStorage is unavailable (private mode). */
let remembered = ''

function storeEvaluationToken(token: string) {
  remembered = token
  try {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token)
  } catch {
    /* storage unavailable: the in-memory copy still covers this page */
  }
}

function readEvaluationToken(): string {
  if (typeof window === 'undefined') return remembered
  const match = /(?:^|[#&])t=([A-Za-z0-9_-]+)/.exec(window.location.hash)
  if (match) {
    storeEvaluationToken(match[1])
    window.history.replaceState(null, '', window.location.pathname + window.location.search)

    return match[1]
  }
  try {
    const stored = sessionStorage.getItem(TOKEN_STORAGE_KEY)
    if (stored && TOKEN_SHAPE.test(stored)) return stored
  } catch {
    /* storage unavailable */
  }

  return remembered
}

function forgetEvaluationToken() {
  remembered = ''
  try {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY)
  } catch {
    /* storage unavailable */
  }
}

type Unusable = Exclude<EvaluationState, 'open'>

type View =
  | { kind: 'loading' }
  | { kind: 'error'; message: string; retry: boolean }
  | { kind: 'unusable'; state: Unusable }
  | { kind: 'form'; info: EvaluationInspection }
  | { kind: 'done' }

const UNUSABLE_COPY: Record<Unusable, { title: string; body: string; tone: string; Icon: typeof Clock }> = {
  answered: {
    title: 'وصلنا تقييمك من قبل',
    body: 'يُقبل تقييم واحد فقط لكل مشارك في كل برنامج. شكرًا لوقتك.',
    tone: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
    Icon: CheckCircle2,
  },
  expired: {
    title: 'انتهت صلاحية رابط التقييم',
    body: 'لم يعد هذا الرابط يستقبل التقييم. إن أردت المشاركة برأيك فتواصل مع فريق EMC.',
    tone: 'bg-amber-50 text-amber-600 ring-amber-100',
    Icon: Clock,
  },
  unavailable: {
    title: 'هذا التقييم لم يعد متاحًا',
    body: 'هذا التقييم لم يعد متاحًا لأن البرنامج أُلغي أو لم يعد منشورًا. شكرًا لاهتمامك.',
    tone: 'bg-slate-100 text-slate-500 ring-slate-200',
    Icon: Ban,
  },
  not_eligible: {
    title: 'هذا التقييم متاح لمن حضر البرنامج فقط.',
    body: 'لم يُسجَّل حضورك في هذا البرنامج، لذلك لا يُتاح لك إرسال تقييم من هذا الرابط. إن كنت ترى أن هذا خطأ فتواصل مع فريق EMC.',
    tone: 'bg-slate-100 text-slate-500 ring-slate-200',
    Icon: UserX,
  },
  invalid: {
    title: 'رابط التقييم غير صحيح',
    body: 'تأكد من أنك فتحت الرابط كاملًا كما وصلك في الرسالة، أو تواصل مع فريق EMC.',
    tone: 'bg-red-50 text-red-500 ring-red-100',
    Icon: MailWarning,
  },
}

const RATING_LABELS = ['ضعيف', 'مقبول', 'جيد', 'جيد جداً', 'ممتاز'] as const

const inputBase = 'w-full rounded-xl border bg-slate-50 px-4 text-right font-semibold text-deepBlue outline-none transition focus:bg-white focus:ring-4'
const okBorder = 'border-slate-200 focus:border-customBlue focus:ring-sky-100'
const badBorder = 'border-red-300 focus:border-red-400 focus:ring-red-100'

function missingFor(q: EvaluationQuestion, value: EvaluationAnswer | undefined): boolean {
  if (!q.required) return false
  if (value === undefined) return true
  if (q.type === 'text') return String(value).trim() === ''

  return false
}

function QuestionBlock({
  q,
  value,
  error,
  disabled,
  onChange,
}: {
  q: EvaluationQuestion
  value: EvaluationAnswer | undefined
  error: string | undefined
  disabled: boolean
  onChange: (v: EvaluationAnswer | undefined) => void
}) {
  const id = `evaluation-q-${q.key}`
  const labelId = `${id}-label`
  const label = (
    <span id={labelId} className="text-sm font-black text-deepBlue">
      {q.label}
      {q.required ? <span className="ms-1 text-red-500" aria-hidden>*</span> : <span className="ms-2 text-[11px] font-semibold text-slate-400">(اختياري)</span>}
    </span>
  )
  const err = error ? <p className="text-[11px] font-bold text-red-600" role="alert" id={`${id}-msg`}>{error}</p> : null

  if (q.type === 'rating') {
    const current = typeof value === 'number' ? value : 0

    return (
      <div className="grid gap-2" data-testid={id} data-invalid={error ? 'true' : undefined}>
        {label}
        <div role="radiogroup" aria-labelledby={labelId} aria-describedby={error ? `${id}-msg` : undefined} className="flex flex-wrap items-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={current === n}
              aria-label={`${n} من 5: ${RATING_LABELS[n - 1]}`}
              disabled={disabled}
              onClick={() => onChange(n)}
              data-testid={`${id}-${n}`}
              className={`grid h-10 w-10 place-items-center rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/50 ${n <= current ? 'bg-customOrange text-white shadow-sm' : 'bg-slate-100 text-slate-400 hover:bg-slate-200'}`}
            >
              <Star size={20} className={n <= current ? 'fill-white' : ''} aria-hidden />
            </button>
          ))}
          <span className="ms-3 text-xs font-black text-slate-500" data-testid={`${id}-text`}>{current ? RATING_LABELS[current - 1] : 'اختر تقييمك'}</span>
        </div>
        {err}
      </div>
    )
  }

  if (q.type === 'choice') {
    return (
      <div className="grid gap-2" data-testid={id} data-invalid={error ? 'true' : undefined}>
        {label}
        <div role="radiogroup" aria-labelledby={labelId} aria-describedby={error ? `${id}-msg` : undefined} className="flex flex-wrap gap-2">
          {q.options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={value === o.value}
              disabled={disabled}
              onClick={() => onChange(o.value)}
              data-testid={`${id}-${o.value}`}
              className={`rounded-xl px-5 py-2.5 text-sm font-black ring-1 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/50 ${value === o.value ? 'bg-deepBlue text-white ring-deepBlue' : 'bg-white text-deepBlue ring-slate-200 hover:bg-slate-50'}`}
            >
              {o.label}
            </button>
          ))}
        </div>
        {err}
      </div>
    )
  }

  if (q.type === 'boolean') {
    return (
      <div className="grid gap-2" data-testid={id} data-invalid={error ? 'true' : undefined}>
        {label}
        <div role="radiogroup" aria-labelledby={labelId} aria-describedby={error ? `${id}-msg` : undefined} className="flex gap-2">
          {([true, false] as const).map((b) => (
            <button
              key={String(b)}
              type="button"
              role="radio"
              aria-checked={value === b}
              disabled={disabled}
              onClick={() => onChange(b)}
              data-testid={`${id}-${b ? 'yes' : 'no'}`}
              className={`min-w-24 rounded-xl px-5 py-2.5 text-sm font-black ring-1 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/50 ${value === b ? (b ? 'bg-emerald-600 text-white ring-emerald-600' : 'bg-deepBlue text-white ring-deepBlue') : 'bg-white text-deepBlue ring-slate-200 hover:bg-slate-50'}`}
            >
              {b ? 'نعم' : 'لا'}
            </button>
          ))}
        </div>
        {err}
      </div>
    )
  }

  return (
    <div className="grid gap-2" data-testid={`${id}-wrap`}>
      <label htmlFor={id} className="text-sm font-black text-deepBlue">
        {q.label}
        {q.required ? <span className="ms-1 text-red-500" aria-hidden>*</span> : <span className="ms-2 text-[11px] font-semibold text-slate-400">(اختياري)</span>}
      </label>
      <textarea
        id={id}
        rows={4}
        maxLength={4000}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-msg` : undefined}
        data-testid={id}
        value={typeof value === 'string' ? value : ''}
        onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
        className={`${inputBase} py-3 leading-7 ${error ? badBorder : okBorder}`}
      />
      {err}
    </div>
  )
}

/** /evaluate#t=… — one participant's anonymous-to-the-reader evaluation of a finished program. No name or email is asked: the link already says who. */
export default function ProgramEvaluationPage() {
  const tokenRef = useRef('')
  const busy = useRef(false)
  /** Every load takes a number; only the newest one may change the page (a slower, older response is dropped). */
  const loadSeq = useRef(0)
  const accountRef = useRef<string | undefined>(undefined)
  const auth = useOptionalAuth()
  const [view, setView] = useState<View>({ kind: 'loading' })
  const [answers, setAnswers] = useState<EvaluationAnswers>({})
  const [attempted, setAttempted] = useState(false)
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  // who is signed in; undefined until the session is known (and always when there is no auth provider)
  const account = !auth || auth.isLoading ? undefined : auth.user ? String(auth.user.id) : 'guest'

  const load = useCallback(() => {
    const id = ++loadSeq.current
    // the fragment wins (a new link), then the stored copy; the ref also survives React's development remount
    const token = readEvaluationToken() || tokenRef.current
    tokenRef.current = token
    if (token) storeEvaluationToken(token)
    void (async () => {
      try {
        const info = await inspectProgramEvaluation(token)
        if (id !== loadSeq.current) return
        setView(info.state === 'open' ? { kind: 'form', info } : { kind: 'unusable', state: info.state })
      } catch (e) {
        if (id !== loadSeq.current) return
        setView({ kind: 'error', message: getApiErrorMessage(e), retry: true })
      }
    })()
  }, [])

  useEffect(() => {
    load()

    // a second link opened in the SAME page (a hash-only navigation does not remount) must start over
    const onHash = () => {
      if (!/(?:^|[#&])t=[A-Za-z0-9_-]+/.test(window.location.hash)) return
      setView({ kind: 'loading' })
      setAnswers({})
      setAttempted(false)
      setServerErrors({})
      setError('')
      load()
    }
    window.addEventListener('hashchange', onHash)

    return () => {
      loadSeq.current += 1
      window.removeEventListener('hashchange', onHash)
      // leaving the page ends the link's life in this browser
      forgetEvaluationToken()
    }
  }, [load])

  // another account signed in (or this one signed out) while the page is open: the link no longer belongs to this session
  useEffect(() => {
    if (account === undefined) return
    if (accountRef.current === undefined) {
      accountRef.current = account

      return
    }
    if (accountRef.current === account) return
    accountRef.current = account
    loadSeq.current += 1
    tokenRef.current = ''
    forgetEvaluationToken()
    setAnswers({})
    setView({ kind: 'error', message: 'تغيّر الحساب المسجَّل في هذا المتصفح، فأغلقنا رابط التقييم حمايةً لخصوصيتك. افتح الرابط من رسالتك مرة أخرى.', retry: false })
  }, [account])

  const info = view.kind === 'form' ? view.info : null
  const questions = info?.questions ?? []
  const missing = new Map<string, string>()
  for (const q of questions) {
    if (missingFor(q, answers[q.key])) missing.set(q.key, q.type === 'text' ? 'هذا الحقل مطلوب.' : 'اختر إجابة.')
  }
  const errorFor = (key: string) => serverErrors[key] ?? (attempted ? missing.get(key) : undefined)

  function setAnswer(key: string, v: EvaluationAnswer | undefined) {
    setAnswers((prev) => {
      const next = { ...prev }
      if (v === undefined) delete next[key]
      else next[key] = v

      return next
    })
    setServerErrors((prev) => {
      if (!prev[key]) return prev
      const { [key]: _drop, ...rest } = prev

      return rest
    })
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setAttempted(true)
    if (busy.current) return
    if (missing.size > 0) {
      const firstKey = questions.find((q) => missing.has(q.key))?.key
      const first = firstKey ? document.querySelector<HTMLElement>(`[data-testid="evaluation-q-${firstKey}"] button, textarea[data-testid="evaluation-q-${firstKey}"]`) : null
      first?.focus()

      return
    }
    busy.current = true
    setSaving(true)
    setError('')
    setServerErrors({})
    const id = loadSeq.current
    try {
      await submitProgramEvaluation(tokenRef.current, answers)
      if (id !== loadSeq.current) return
      // the link is spent: nothing of it stays in memory or on the page
      tokenRef.current = ''
      forgetEvaluationToken()
      setAnswers({})
      setView({ kind: 'done' })
    } catch (err) {
      if (id !== loadSeq.current) return
      if (err instanceof EvaluationSubmitError && err.state) {
        setView({ kind: 'unusable', state: err.state })
      } else if (err instanceof EvaluationSubmitError) {
        setServerErrors(err.fieldErrors)
        setError(err.message)
      } else {
        setError(getApiErrorMessage(err))
      }
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  const card = 'mx-auto w-full max-w-2xl rounded-3xl bg-white p-6 text-right shadow-emc-lg ring-1 ring-line sm:p-10'
  const kindWord = info?.program?.kind === 'course' ? 'الدورة' : 'الورشة'

  return (
    <div className="bg-paper pt-20" dir="rtl" lang="ar">
      <PublicSeo title="تقييم البرنامج" description="شاركنا رأيك في البرنامج الذي حضرته في منصة EMC." path="/evaluate" noIndex />
      <section className="px-4 py-12 sm:px-6 sm:py-20 lg:px-8">
        {view.kind === 'loading' ?
          <div className={`${card} text-center`} role="status" data-testid="evaluation-loading">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-customBlue" aria-hidden />
            <p className="mt-4 text-sm font-bold text-slate-500">جارٍ التحقق من الرابط…</p>
          </div>
        : view.kind === 'error' ?
          <div className={`${card} text-center`} role="alert" data-testid="evaluation-error">
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-red-50 text-red-500 ring-1 ring-red-100">
              <AlertCircle size={34} />
            </span>
            <p className="mt-6 text-lg font-black text-deepBlue">تعذّر التحقق من الرابط الآن</p>
            <p className="mt-2 text-sm font-semibold leading-7 text-slate-500">{view.message}</p>
            {view.retry ?
              <button
                type="button"
                onClick={() => {
                  setView({ kind: 'loading' })
                  load()
                }}
                data-testid="evaluation-retry"
                className="mt-6 inline-flex rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-black text-deepBlue transition hover:bg-slate-50"
              >
                إعادة المحاولة
              </button>
            : null}
          </div>
        : view.kind === 'unusable' ?
          (() => {
            const copy = UNUSABLE_COPY[view.state]

            return (
              <div className={`${card} text-center`} role="status" data-testid="evaluation-unusable" data-status={view.state}>
                <span className={`mx-auto grid h-16 w-16 place-items-center rounded-full ring-1 ${copy.tone}`}>
                  <copy.Icon size={34} />
                </span>
                <h1 className="mt-6 text-lg font-black text-deepBlue">{copy.title}</h1>
                <p className="mt-2 text-sm font-semibold leading-7 text-slate-500">{copy.body}</p>
                <Link to="/" className="mt-6 inline-flex rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-black text-deepBlue transition hover:bg-slate-50">
                  العودة إلى الرئيسية
                </Link>
              </div>
            )
          })()
        : view.kind === 'done' ?
          <div className={`${card} text-center`} role="status" aria-live="polite" data-testid="evaluation-done">
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
              <CheckCircle2 size={34} />
            </span>
            <h1 className="mt-6 text-lg font-black text-deepBlue">شكرًا لك، وصلنا تقييمك</h1>
            <p className="mt-2 text-sm font-semibold leading-7 text-slate-500">رأيك يساعدنا على تحسين برامجنا القادمة.</p>
            <Link to="/" className="mt-6 inline-flex rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-black text-deepBlue transition hover:bg-slate-50">
              العودة إلى الرئيسية
            </Link>
          </div>
        : (
          <motion.div className={card} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }} data-testid="evaluation-form">
            <span className="emc-eyebrow-accent mb-4">
              <Star size={15} />
              تقييم {kindWord}
            </span>
            <h1 className="emc-title-arc font-display text-2xl font-black tracking-tight text-deepBlue">شاركنا رأيك</h1>
            {view.info.program ?
              <p className="mt-3 text-sm font-semibold leading-7 text-slate-600">
                نشكرك على حضورك {kindWord} «<strong className="text-deepBlue" data-testid="evaluation-program">{view.info.program.title}</strong>». يستغرق التقييم دقيقتين، ولا نطلب منك اسمك ولا بريدك.
              </p>
            : null}

            {error ?
              <div role="alert" className="mt-5 flex items-start gap-3 rounded-xl bg-red-50 p-4 text-red-700 ring-1 ring-red-100" data-testid="evaluation-submit-error">
                <AlertCircle size={20} className="mt-0.5 shrink-0" />
                <p className="text-sm font-bold">{error}</p>
              </div>
            : null}

            <form onSubmit={(e) => void submit(e)} className="mt-7 grid gap-6" noValidate>
              {attempted && missing.size > 0 ?
                <div role="alert" className="rounded-xl bg-red-50 p-4 text-red-700 ring-1 ring-red-100" data-testid="evaluation-summary">
                  <p className="text-sm font-black">أكمل ما يلي قبل الإرسال:</p>
                  <ul className="mt-2 list-disc space-y-1 ps-5 text-[13px] font-bold leading-6">
                    {questions.filter((q) => missing.has(q.key)).map((q) => (
                      <li key={q.key}>{q.label}</li>
                    ))}
                  </ul>
                </div>
              : null}

              {questions.map((q) => (
                <QuestionBlock key={q.key} q={q} value={answers[q.key]} error={errorFor(q.key)} disabled={saving} onChange={(v) => setAnswer(q.key, v)} />
              ))}

              <button
                type="submit"
                disabled={saving}
                aria-busy={saving}
                data-testid="evaluation-submit"
                className="inline-flex h-14 items-center justify-center gap-2 rounded-xl bg-customOrange font-extrabold text-white shadow-lg shadow-orange-100 transition disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ?
                  <>
                    <span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    جارٍ الإرسال…
                  </>
                : 'إرسال التقييم'}
              </button>
              <p className="text-center text-[11px] font-semibold leading-6 text-slate-500">يُقبل تقييم واحد فقط عبر هذا الرابط.</p>
            </form>
          </motion.div>
        )}
      </section>
    </div>
  )
}
