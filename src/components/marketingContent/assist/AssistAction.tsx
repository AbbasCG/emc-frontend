import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Copy, ShieldAlert, Sparkles } from 'lucide-react'
import EmcButton from '@/components/ui/EmcButton'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import {
  LINK_KIND_LABELS,
  PIECE_ASSIST_MODES,
  requestAssist,
  SHORTEN_MAX_CHARS,
  SHORTEN_MIN_CHARS,
  VERSION_ASSIST_MODES,
  type AssistApply,
  type AssistMode,
  type AssistRequest,
  type AssistSuggestion,
} from '@/api/marketingAssistApi'
import { toContentError } from '@/api/marketingContentApi'
import { detectInText, normalizeDigits } from '@/components/aiDraft/privateData'
import { cn } from '@/lib/utils'
import { useAssistOff } from './assistState'
import { hasMaskedContact, MASKED_CONTACT_REASON, type AssistUseResult } from './applyRule'
import { diffCounts, diffText } from './wordDiff'

/**
 * The text assistant of the card: a small button («تحسين النص» next to a base field, «تحسين العنوان» next to the title, «تكييف النص
 * للمنصة» in a platform version) and its window. The window asks the server for a suggestion from the text the user has NOW (saved or
 * not) in the chosen mode (improve / adapt, «تدقيق لغوي», «اختصار»), then shows the word-level difference (or both texts in full), the
 * facts it used (date and time Mecca | Netherlands, price, link from the EMC record), the length against its limit and any notes.
 *
 * Asking and previewing never write anything. Saving is a DRAFT-ONLY action (`apply`, contract batch 1 §1):
 *
 *   allowed      «استخدام الاقتراح» (or «حفظ كمراجعة مسودة» for a new revision of a published text) → `onUse(text)`: the caller saves
 *                through the place's EXISTING save path with `ai_assisted`; the window closes only when that save succeeded, and a
 *                refusal (409 ASSIST_APPLY_NOT_DRAFT / ASSIST_APPLY_NO_SUBMIT, a stale write…) is shown in the window.
 *                «تعديل» → `onEdit(text)`: the suggestion goes into the editor, unsaved; the editor's own unsaved-input guard applies.
 *   not allowed  both are disabled, the server's reason is shown, and «نسخ الاقتراح» copies it instead.
 *   «تجاهل»      nothing is sent.
 *
 * A likely email / phone number in the text is announced before anything is sent (it is replaced in the copy that is sent; the
 * request is never blocked). Rendered only when the caller decided `can.assist` and the field / version is editable. Plain text only.
 */

export interface AssistActionProps {
  /** «تحسين النص», «تحسين العنوان» or «تكييف النص للمنصة». */
  label: string
  /** What the button and the window are about, e.g. «الكابشن» or «نسخة لينكدإن». */
  subject: string
  /** Built when the button is pressed, so the request carries the text in the editor at that moment (the mode is the window's). */
  request: () => AssistRequest
  /** May a suggestion be saved here, and through which path (the card's rule; the suggestion's own `apply` wins when sent). */
  apply: AssistApply
  onUse: (text: string) => Promise<AssistUseResult>
  onEdit: (text: string) => void
  /** Another write on the same field is running. */
  disabled?: boolean
}

type Load = { state: 'loading' } | { state: 'error'; message: string; code: string } | { state: 'ready'; data: AssistSuggestion }

const NOTE_TONE = {
  check: 'bg-danger/10 text-danger',
  warn: 'bg-accent-50 text-accent-900',
  info: 'bg-ink-50 text-ink-600',
} as const

const MODE_LABELS: Record<AssistMode, string> = {
  improve: 'تحسين الصياغة',
  adapt: 'تكييف للمنصة',
  proofread: 'تدقيق لغوي',
  shorten: 'اختصار',
}

function modeHint(mode: AssistMode, title: boolean): string {
  switch (mode) {
    case 'improve':
      return title ? 'عنوان إعلاني من سطر واحد، حتى 80 حرفًا، بلا وسوم ولا روابط.' : 'صياغة أوضح بالمعنى نفسه، بالطول نفسه أو أقصر.'
    case 'adapt':
      return 'يكيّف النص لأسلوب المنصة وحدودها (الأحرف والوسوم).'
    case 'proofread':
      return 'يصحّح الإملاء (الهمزات، التاء المربوطة، الألف المقصورة) والنحو وعلامات الترقيم والمسافات فقط؛ لا يغيّر الصياغة ولا يضيف أو يحذف شيئًا، والروابط والوسوم تبقى في مواضعها.'
    case 'shorten':
      return 'يختصر النص إلى الحد المطلوب، ويُبقي رابط التسجيل والموعد والدعوة إلى الإجراء إن وُجدت.'
  }
}

function shortenDefault(req: AssistRequest | null): string {
  if (req?.kind === 'adapt') return 'حد المنصة إن كان النص أطول منه، وإلا 70% من طول النص'
  if (req?.kind === 'improve' && req.field === 'title') return '60 حرفًا'

  return '70% من طول النص'
}

const PATH_NOTES: Record<NonNullable<AssistApply['path']>, string> = {
  piece: 'يُحفظ هذا الحقل وحده؛ تعديلاتك الأخرى غير المحفوظة تبقى كما هي.',
  version: 'يُحفظ نص النسخة كمسودة، ولا يُرسل للمراجعة؛ ترسله أنت حين يجهز.',
  revision_edit: 'يُحفظ في المراجعة المفتوحة كمسودة؛ النص المنشور يبقى كما هو.',
  revision_new: 'تُنشأ مراجعة مسودة بهذا النص؛ النص المنشور يبقى كما هو حتى تُعتمد المراجعة ويُسجَّل نشرها.',
}

function TextBlock({ title, text, tone }: { title: string; text: string; tone: 'current' | 'suggestion' }) {
  return (
    <section aria-label={title} className={cn('min-w-0 rounded-2xl p-3 ring-1', tone === 'suggestion' ? 'bg-brand-50 ring-brand-200' : 'bg-ink-50 ring-ink-100')}>
      <h4 className={cn('text-[12px] font-black', tone === 'suggestion' ? 'text-brand-700' : 'text-ink-500')}>{title}</h4>
      <p dir="auto" className="mt-1.5 whitespace-pre-wrap break-words text-sm font-semibold leading-relaxed text-navy">
        {text.trim() ? text : <span className="text-ink-300">فارغ</span>}
      </p>
    </section>
  )
}

/** The suggestion as edits of the current text: deletions struck through, insertions underlined, each named for a screen reader. */
function DiffBlock({ current, suggestion }: { current: string; suggestion: string }) {
  const { parts, coarse } = useMemo(() => diffText(current, suggestion), [current, suggestion])
  const counts = diffCounts(parts)

  return (
    <section aria-label="الفرق بين النص الحالي والاقتراح" className="min-w-0 rounded-2xl bg-white p-3 ring-1 ring-ink-100" data-testid="assist-diff">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-[12px] font-black text-ink-500">التغييرات على النص الحالي</h4>
        <p className="text-[11px] font-bold text-ink-500">
          <span className="text-danger line-through">محذوف</span>: {counts.deleted} · <span className="text-success underline">مضاف</span>: {counts.inserted}
        </p>
      </div>
      {coarse && (
        <p className="mt-1 text-[11px] font-bold text-ink-500" data-testid="assist-diff-coarse">
          النص طويل والتغييرات كثيرة؛ يُعرض الفرق بالأسطر، والأسطر المتغيّرة كلمةً كلمة. «النص الكامل» يعرض النصين كما هما.
        </p>
      )}
      <p dir="auto" className="mt-1.5 whitespace-pre-wrap break-words text-sm font-semibold leading-[1.9] text-navy">
        {parts.map((p, i) =>
          p.type === 'equal' ? <span key={i}>{p.text}</span>
          // A whitespace-only change is not marked (the counts above ignore it too): a removed space is simply not shown, an added
          // one reads as plain text of the suggestion.
          : /^\s+$/.test(p.text) ? p.type === 'insert' ? <span key={i}>{p.text}</span> : null
          : p.type === 'delete' ?
            <del key={i} className="rounded bg-danger/10 px-0.5 text-danger decoration-danger/70">
              <span className="sr-only">محذوف: </span>
              {p.text}
            </del>
          : <ins key={i} className="rounded bg-success/10 px-0.5 text-success underline decoration-success/70 underline-offset-4">
              <span className="sr-only">مضاف: </span>
              {p.text}
            </ins>,
        )}
      </p>
    </section>
  )
}

function SuggestionBody({ data, view, limitLabel, overLimitNote }: { data: AssistSuggestion; view: 'diff' | 'full'; limitLabel: string; overLimitNote: string }) {
  const same = data.suggestion.trim() === data.current.trim()
  const overLimit = data.limits?.maxChars != null && data.suggestion.length > data.limits.maxChars

  return (
    <div className="space-y-4">
      {same ?
        <p className="rounded-xl bg-ink-50 px-3 py-2 text-[13px] font-bold text-ink-500">الاقتراح مطابق للنص الحالي.</p>
      : view === 'diff' && data.current.trim() !== '' ?
        <DiffBlock current={data.current} suggestion={data.suggestion} />
      : <div className="grid gap-3 md:grid-cols-2">
          <TextBlock title="النص الحالي" text={data.current} tone="current" />
          <TextBlock title="الاقتراح" text={data.suggestion} tone="suggestion" />
        </div>
      }
      {data.facts.length > 0 && (
        <section aria-label="الحقائق المستخدمة" className="rounded-2xl bg-white p-3 ring-1 ring-ink-100">
          <h4 className="text-[12px] font-black text-ink-500">الحقائق المستخدمة (من سجل EMC)</h4>
          <dl className="mt-2 grid gap-x-4 gap-y-1.5 text-[13px] sm:grid-cols-[auto_1fr]">
            {data.facts.map((f) => (
              <div key={f.key} className="contents">
                <dt className="font-black text-ink-500">{f.label}</dt>
                <dd className="min-w-0 break-words font-bold text-navy">
                  <span dir="auto">{f.value}</span>
                  {f.key === 'link' && f.linkKind && (
                    <span className="ms-2 inline-flex rounded-full bg-ink-50 px-2 py-0.5 align-middle text-[11px] font-black text-ink-600 ring-1 ring-ink-100" data-testid="assist-link-kind">
                      {LINK_KIND_LABELS[f.linkKind]}
                    </span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <p className={cn('text-[12px] font-bold', overLimit ? 'text-danger' : 'text-ink-500')} data-testid="assist-counter">
        {data.limits && (data.limits.maxChars !== null || data.limits.hashtags !== null) ?
          <>
            {limitLabel}
            {data.limits.maxChars !== null && ` · الأحرف: ${data.suggestion.length} من ${data.limits.maxChars}`}
            {data.limits.hashtags !== null && (data.limits.hashtags === 0 ? ' · بلا وسوم' : ` · الوسوم: حتى ${data.limits.hashtags}`)}
            {overLimit && ` · ${overLimitNote}`}
          </>
        : `الأحرف: ${data.suggestion.length}`}
        {` · النص الحالي: ${data.current.length}`}
      </p>
      {data.notes.length > 0 && (
        <ul aria-label="ملاحظات على الاقتراح" className="space-y-1.5">
          {data.notes.map((n, i) => (
            <li key={`${i}-${n.message}`} className={cn('rounded-xl px-3 py-2 text-[13px] font-bold', NOTE_TONE[n.tone])}>
              {n.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** The target length belongs to «اختصار» only: the other modes are one answer each. */
const cacheKey = (mode: AssistMode, maxChars: number | null) => `${mode}|${mode === 'shorten' ? (maxChars ?? '') : ''}`

export default function AssistAction({ label, subject, request, apply, onUse, onEdit, disabled }: AssistActionProps) {
  const uid = useId()
  const off = useAssistOff()
  const [open, setOpen] = useState(false)
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [saving, setSaving] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [mode, setMode] = useState<AssistMode>('improve')
  /** The «اختصار» target the request carries (null = the server's default) and the box the user types it in. */
  const [maxChars, setMaxChars] = useState<number | null>(null)
  const [maxInput, setMaxInput] = useState('')
  const [maxError, setMaxError] = useState<string | null>(null)
  const [view, setView] = useState<'diff' | 'full'>('diff')
  const [contact, setContact] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  /** A save refused as «not a draft» (409): the window treats the place as blocked from then on. */
  const [refused, setRefused] = useState<string | null>(null)
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null)
  /** The request built when the button was pressed (the text at that moment); the mode and the target length are added per ask. */
  const [asked, setAsked] = useState<AssistRequest | null>(null)
  // One window, one set of answers: switching back to a mode already asked shows its answer again without a new request.
  const answers = useRef(new Map<string, AssistSuggestion>())

  useEffect(() => {
    if (!open || !asked) return
    const key = cacheKey(mode, maxChars)
    const cached = answers.current.get(key)
    if (cached) {
      setLoad({ state: 'ready', data: cached })

      return
    }
    setLoad({ state: 'loading' })
    const base = asked
    const ask: AssistRequest =
      base.kind === 'improve' ?
        { ...base, mode: mode === 'adapt' ? 'improve' : mode, maxChars: mode === 'shorten' ? maxChars : null }
      : { ...base, mode: mode === 'improve' ? 'adapt' : mode, maxChars: mode === 'shorten' ? maxChars : null }
    const ctrl = new AbortController()
    requestAssist(ask, ctrl.signal)
      .then((data) => {
        if (ctrl.signal.aborted) return
        answers.current.set(key, data)
        setLoad({ state: 'ready', data })
      })
      .catch((e: unknown) => {
        if (!ctrl.signal.aborted) {
          const err = toContentError(e)
          setLoad({ state: 'error', message: err.message, code: err.code })
        }
      })

    return () => ctrl.abort()
  }, [open, attempt, mode, maxChars, asked])

  const start = () => {
    const r = request()
    setAsked(r)
    answers.current = new Map()
    // Checked here, before anything is sent: the user reads the warning while the request runs (never blocked).
    setContact(detectInText(r.text).length > 0)
    setMode(r.kind === 'improve' ? 'improve' : 'adapt')
    setMaxChars(null)
    setMaxInput('')
    setMaxError(null)
    setView('diff')
    setSaveError(null)
    setRefused(null)
    setCopied(null)
    setLoad({ state: 'loading' })
    setOpen(true)
  }
  const close = () => {
    if (!saving) setOpen(false)
  }
  const retry = () => {
    answers.current.delete(cacheKey(mode, maxChars))
    setAttempt((n) => n + 1)
  }
  const chooseMode = (m: AssistMode) => {
    setSaveError(null)
    setCopied(null)
    setMode(m)
  }
  const applyMax = () => {
    // «٥٠» / «۵۰» count as 50: the box is text, so Arabic-Indic and Persian digits are read too.
    const raw = normalizeDigits(maxInput).replace(/\s+/g, '')
    if (raw === '') {
      setMaxError(null)
      setMaxChars(null)

      return
    }
    const n = /^\d+$/.test(raw) ? Number(raw) : NaN
    if (!Number.isInteger(n) || n < SHORTEN_MIN_CHARS || n > SHORTEN_MAX_CHARS) {
      setMaxError(`اكتب عددًا صحيحًا من ${SHORTEN_MIN_CHARS} إلى ${SHORTEN_MAX_CHARS}.`)

      return
    }
    setMaxError(null)
    setSaveError(null)
    setMaxChars(n)
  }

  const ready = load.state === 'ready' ? load.data : null
  // The suggestion's own answer wins over the card's rule; a refused save wins over both. The place keeps its own path.
  const fromServer = ready?.apply ?? null
  const effective: AssistApply =
    refused !== null ? { ...apply, allowed: false, code: 'ASSIST_APPLY_NOT_DRAFT', reason: refused }
    : fromServer ? { ...fromServer, path: apply.path ?? fromServer.path, reason: fromServer.allowed ? null : (fromServer.reason ?? apply.reason) }
    : apply
  const blocked = !effective.allowed
  const primaryLabel = effective.path === 'revision_new' ? 'حفظ كمراجعة مسودة' : 'استخدام الاقتراح'

  // A second click (or Enter) while the save runs is ignored: one suggestion, one write.
  const using = useRef(false)
  const use = async (text: string) => {
    if (using.current || blocked || hasMaskedContact(text)) return
    using.current = true
    setSaving(true)
    setSaveError(null)
    try {
      const result = await onUse(text)
      if (result === true) setOpen(false)
      else if (typeof result === 'object') {
        setSaveError(result.error)
        if (result.code === 'ASSIST_APPLY_NOT_DRAFT') setRefused(result.error)
      }
    } finally {
      using.current = false
      setSaving(false)
    }
  }
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied('ok')
    } catch {
      setCopied('fail')
      setView('full')
    }
  }
  // Placeholders of masked contact data are never saved in place of the real values: the user rewrites them with «تعديل».
  const masked = ready !== null && hasMaskedContact(ready.suggestion)
  const usable = ready !== null && !blocked && !masked && ready.suggestion.trim() !== '' && ready.suggestion.trim() !== ready.current.trim()
  const modes: readonly AssistMode[] = asked?.kind === 'adapt' ? VERSION_ASSIST_MODES : PIECE_ASSIST_MODES
  const isTitle = asked?.kind === 'improve' && asked.field === 'title'
  const limitLabel = mode === 'shorten' ? 'حد الاختصار' : asked?.kind === 'adapt' ? 'حدود المنصة' : isTitle ? 'حد العنوان' : 'الحد'
  const overLimitNote = mode === 'shorten' ? 'الاقتراح أطول من الحد المطلوب؛ يمكنك استخدامه كما هو أو اختصاره بنفسك.' : asked?.kind === 'adapt' ? 'الاقتراح أطول من حد المنصة؛ اختصره قبل النشر.' : 'الاقتراح أطول من الحد.'
  const reasonId = `${uid}-why`

  return (
    <>
      {off && !open ?
        // The server switched the assistant off: a quiet, inert line instead of a button that would only fail.
        <span className="inline-flex min-h-[32px] items-center gap-1 px-2 text-[12px] font-bold text-ink-400">
          <Sparkles size={14} aria-hidden="true" />
          المساعد غير مفعّل
        </span>
      : <button
          type="button"
          onClick={start}
          disabled={disabled}
          aria-label={`${label}: ${subject}`}
          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-[12px] font-black text-brand-600 hover:bg-brand-50 disabled:opacity-50 emc-focus-ring"
        >
          <Sparkles size={14} aria-hidden="true" />
          {label}
        </button>
      }
      <CenteredDialog
        open={open}
        onClose={close}
        title={label.includes(subject) ? label : `${label}: ${subject}`}
        eyebrow="مساعد المحتوى"
        subtitle={blocked ? 'معاينة فقط: لا يُحفظ شيء من هذه النافذة.' : `لا يُحفظ شيء حتى تختار «${primaryLabel}».`}
        size="lg"
        busy={saving}
        testId="mkt-assist-dialog"
        describedBy={`${uid}-d`}
        footer={(requestClose) =>
          ready ?
            <div className="flex flex-wrap justify-end gap-2">
              <EmcButton variant="ghost" disabled={saving} onClick={requestClose}>تجاهل</EmcButton>
              {(blocked || masked) && (
                <EmcButton variant="secondary" disabled={ready.suggestion.trim() === ''} onClick={() => void copy(ready.suggestion)} leadingIcon={<Copy size={14} aria-hidden="true" />}>
                  نسخ الاقتراح
                </EmcButton>
              )}
              <EmcButton
                variant="secondary"
                disabled={saving || blocked || ready.suggestion.trim() === ''}
                aria-describedby={blocked ? reasonId : undefined}
                onClick={() => {
                  onEdit(ready.suggestion)
                  setOpen(false)
                }}
              >
                تعديل
              </EmcButton>
              <EmcButton
                variant="dark"
                loading={saving}
                disabled={!usable}
                aria-describedby={blocked ? reasonId : masked ? `${uid}-masked` : undefined}
                onClick={() => void use(ready.suggestion)}
              >
                {primaryLabel}
              </EmcButton>
            </div>
          : <div className="flex justify-end">
              <EmcButton variant="ghost" onClick={requestClose}>إغلاق</EmcButton>
            </div>
        }
      >
        <div id={`${uid}-d`} className="space-y-4">
          {contact && (
            <div role="note" data-testid="assist-contact-warning" className="flex items-start gap-1.5 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-[13px] font-bold text-amber-900">
              <ShieldAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
              <span>
                في النص بريد إلكتروني أو رقم هاتف محتمل؛ يُستبدل في النسخة المرسلة إلى المساعد بعلامة «[بريد محذوف]» أو «[هاتف محذوف]»، وتظهر العلامة نفسها في الاقتراح.
                <span className="mt-0.5 block font-semibold text-amber-900/80">نصّك في المحرّر لا يتغيّر. لا يُحفظ اقتراح فيه هذه العلامات: اختر «تعديل» وأعد كتابة بيانات التواصل.</span>
              </span>
            </div>
          )}
          {blocked && (
            <div className="rounded-2xl bg-accent-50 p-3 ring-1 ring-accent-200" data-testid="assist-apply-blocked">
              <p className="text-[13px] font-black text-accent-900">لا يُطبَّق الاقتراح هنا</p>
              <p id={reasonId} className="mt-1 text-[13px] font-bold leading-relaxed text-accent-900">{effective.reason ?? 'يُطبَّق الاقتراح على المسودات فقط.'}</p>
              <p className="mt-1 text-[12px] font-bold text-accent-900/80">يمكنك معاينته ونسخه؛ النسخة الحالية تبقى كما هي.</p>
            </div>
          )}
          {modes.length > 1 && (
            <fieldset className="space-y-2" disabled={saving}>
              <legend className="text-[12px] font-black text-ink-500">نوع المساعدة</legend>
              <div className="flex flex-wrap gap-2">
                {modes.map((m) => (
                  <label
                    key={m}
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-xl bg-ink-50 px-3 text-[13px] font-bold text-navy ring-1 ring-ink-100 has-[:checked]:bg-brand-50 has-[:checked]:text-brand-700 has-[:checked]:ring-brand-600 has-[:focus-visible]:ring-2"
                  >
                    <input type="radio" name={`${uid}-mode`} value={m} checked={mode === m} onChange={() => chooseMode(m)} className="h-4 w-4 accent-navy" />
                    {m === 'improve' && isTitle ? 'تحسين العنوان' : MODE_LABELS[m]}
                  </label>
                ))}
              </div>
              <p className="text-[12px] font-bold leading-relaxed text-ink-500">{modeHint(mode, isTitle)}</p>
              {mode === 'shorten' && (
                <div className="flex flex-wrap items-end gap-2">
                  <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-max`}>
                    الحد الأقصى للأحرف (اختياري)
                    <input
                      id={`${uid}-max`}
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={maxInput}
                      placeholder={shortenDefault(asked)}
                      aria-invalid={maxError !== null}
                      aria-describedby={maxError ? `${uid}-max-e` : `${uid}-max-h`}
                      onChange={(e) => setMaxInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          applyMax()
                        }
                      }}
                      className="min-h-[40px] w-56 rounded-xl border border-ink-200 bg-white px-3 text-[13px] font-bold text-navy placeholder:text-ink-400"
                    />
                  </label>
                  <EmcButton size="sm" variant="secondary" onClick={applyMax}>اختصار بهذا الحد</EmcButton>
                  <p id={`${uid}-max-h`} className="w-full text-[11px] font-bold text-ink-500">
                    {`فارغ = ${shortenDefault(asked)}. المسموح من ${SHORTEN_MIN_CHARS} إلى ${SHORTEN_MAX_CHARS}.`}
                    {maxChars !== null && ` الحد الحالي: ${maxChars}.`}
                  </p>
                  {maxError && <p id={`${uid}-max-e`} role="alert" className="w-full text-[12px] font-bold text-danger">{maxError}</p>}
                </div>
              )}
            </fieldset>
          )}
          {load.state === 'loading' && (
            <p role="status" className="py-10 text-center text-sm font-bold text-ink-500">يُجهَّز الاقتراح…</p>
          )}
          {load.state === 'error' && load.code === 'feature_disabled' && (
            <p role="status" className="py-8 text-center text-sm font-bold text-ink-500">{load.message}</p>
          )}
          {load.state === 'error' && load.code !== 'feature_disabled' && (
            <div role="alert" className="space-y-3 py-6 text-center">
              <p className="text-sm font-bold text-danger">{load.message}</p>
              {/* A too-long text fails the same way again: the user shortens it first. */}
              {load.code !== 'ASSIST_TEXT_TOO_LONG' && <EmcButton size="sm" variant="secondary" onClick={retry}>إعادة المحاولة</EmcButton>}
            </div>
          )}
          {ready && (
            <>
              {ready.suggestion.trim() !== ready.current.trim() && ready.current.trim() !== '' && (
                <div role="group" aria-label="طريقة العرض" className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    aria-pressed={view === 'diff'}
                    onClick={() => setView('diff')}
                    className="min-h-[32px] rounded-lg px-3 text-[12px] font-black text-ink-600 ring-1 ring-ink-200 aria-pressed:bg-navy aria-pressed:text-white aria-pressed:ring-navy emc-focus-ring"
                  >
                    الفرق
                  </button>
                  <button
                    type="button"
                    aria-pressed={view === 'full'}
                    onClick={() => setView('full')}
                    className="min-h-[32px] rounded-lg px-3 text-[12px] font-black text-ink-600 ring-1 ring-ink-200 aria-pressed:bg-navy aria-pressed:text-white aria-pressed:ring-navy emc-focus-ring"
                  >
                    النص الكامل
                  </button>
                </div>
              )}
              <SuggestionBody data={ready} view={view} limitLabel={limitLabel} overLimitNote={overLimitNote} />
              {masked && (
                <p id={`${uid}-masked`} role="note" className="rounded-xl bg-amber-50 px-3 py-2 text-[13px] font-bold text-amber-900 ring-1 ring-amber-300" data-testid="assist-masked-contact">
                  {MASKED_CONTACT_REASON}
                </p>
              )}
              {!blocked && !masked && effective.path && <p className="text-[12px] font-bold text-ink-500" data-testid="assist-path-note">{PATH_NOTES[effective.path]}</p>}
            </>
          )}
          <div aria-live="polite">
            {copied === 'ok' && <p className="text-[12px] font-bold text-success">نُسخ الاقتراح.</p>}
            {copied === 'fail' && <p className="text-[12px] font-bold text-danger">تعذّر النسخ؛ حدّد نص الاقتراح وانسخه يدويًا.</p>}
          </div>
          {saveError && (
            <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-[13px] font-bold text-danger" data-testid="assist-save-error">
              لم يُحفظ الاقتراح: {saveError}
            </p>
          )}
        </div>
      </CenteredDialog>
    </>
  )
}
