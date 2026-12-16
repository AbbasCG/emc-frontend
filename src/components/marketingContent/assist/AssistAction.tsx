import { useEffect, useId, useRef, useState } from 'react'
import { Sparkles } from 'lucide-react'
import EmcButton from '@/components/ui/EmcButton'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import { LINK_KIND_LABELS, requestAssist, type AssistRequest, type AssistSuggestion } from '@/api/marketingAssistApi'
import { toContentError } from '@/api/marketingContentApi'
import { cn } from '@/lib/utils'
import { useAssistOff } from './assistState'

/**
 * The text assistant of the card: a small button («تحسين النص» next to a base field, «تكييف النص للمنصة» in a platform version)
 * and its window. The window asks the server for a suggestion from the text the user has NOW (saved or not), then shows the
 * current text against the suggestion, the facts it used (date and time Mecca | Netherlands, price, link from the EMC record) and
 * any notes («صُحّح السعر من سجل EMC»). Three ways out:
 *
 *   «استخدام الاقتراح»  `onUse(text)`: the caller saves it through the field's or version's EXISTING save path (draft / review
 *                        rules / revision); the window closes only when that save succeeded.
 *   «تعديل»             `onEdit(text)`: the suggestion goes into the editor, unsaved; the editor's own unsaved-input guard applies.
 *   «تجاهل»             nothing is sent.
 *
 * Rendered only when the caller decided `can.assist` and the field / version is editable by the user. Plain text only.
 */

export interface AssistActionProps {
  /** «تحسين النص» or «تكييف النص للمنصة». */
  label: string
  /** What the button and the window are about, e.g. «الكابشن» or «نسخة لينكدإن». */
  subject: string
  /** Built when the button is pressed, so the request carries the text in the editor at that moment. */
  request: () => AssistRequest
  onUse: (text: string) => Promise<boolean>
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

function TextBlock({ title, text, tone }: { title: string; text: string; tone: 'current' | 'suggestion' }) {
  return (
    <section aria-label={title} className={cn('min-w-0 rounded-2xl p-3 ring-1', tone === 'suggestion' ? 'bg-brand-50 ring-brand-200' : 'bg-ink-50 ring-ink-100')}>
      <h4 className={cn('text-[12px] font-black', tone === 'suggestion' ? 'text-brand-700' : 'text-ink-500')}>{title}</h4>
      <p className="mt-1.5 whitespace-pre-wrap break-words text-sm font-semibold leading-relaxed text-navy">
        {text.trim() ? text : <span className="text-ink-300">فارغ</span>}
      </p>
    </section>
  )
}

function SuggestionBody({ data }: { data: AssistSuggestion }) {
  const same = data.suggestion.trim() === data.current.trim()
  const overLimit = data.limits?.maxChars != null && data.suggestion.length > data.limits.maxChars

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        <TextBlock title="النص الحالي" text={data.current} tone="current" />
        <TextBlock title="الاقتراح" text={data.suggestion} tone="suggestion" />
      </div>
      {same && <p className="rounded-xl bg-ink-50 px-3 py-2 text-[13px] font-bold text-ink-500">الاقتراح مطابق للنص الحالي.</p>}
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
      {data.limits && (data.limits.maxChars !== null || data.limits.hashtags !== null) && (
        <p className={cn('text-[12px] font-bold', overLimit ? 'text-danger' : 'text-ink-500')}>
          حدود المنصة
          {data.limits.maxChars !== null && ` · الأحرف: ${data.suggestion.length} من ${data.limits.maxChars}`}
          {data.limits.hashtags !== null && ` · الوسوم: حتى ${data.limits.hashtags}`}
          {overLimit && ' · الاقتراح أطول من حد المنصة؛ اختصره قبل النشر.'}
        </p>
      )}
      {data.notes.length > 0 && (
        <ul aria-label="ملاحظات على الاقتراح" className="space-y-1.5">
          {data.notes.map((n, i) => (
            <li
              key={`${i}-${n.message}`}
              className={cn('rounded-xl px-3 py-2 text-[13px] font-bold', NOTE_TONE[n.tone])}
            >
              {n.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function AssistAction({ label, subject, request, onUse, onEdit, disabled }: AssistActionProps) {
  const uid = useId()
  const off = useAssistOff()
  const [open, setOpen] = useState(false)
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [saving, setSaving] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const req = useRef<AssistRequest | null>(null)

  useEffect(() => {
    if (!open || !req.current) return
    const ctrl = new AbortController()
    requestAssist(req.current, ctrl.signal)
      .then((data) => {
        if (!ctrl.signal.aborted) setLoad({ state: 'ready', data })
      })
      .catch((e: unknown) => {
        if (!ctrl.signal.aborted) {
          const err = toContentError(e)
          setLoad({ state: 'error', message: err.message, code: err.code })
        }
      })

    return () => ctrl.abort()
  }, [open, attempt])

  const start = () => {
    req.current = request()
    setLoad({ state: 'loading' })
    setOpen(true)
  }
  const close = () => {
    if (!saving) setOpen(false)
  }
  const retry = () => {
    setLoad({ state: 'loading' })
    setAttempt((n) => n + 1)
  }
  // A second click (or Enter) while the save runs is ignored: one suggestion, one write.
  const using = useRef(false)
  const use = async (text: string) => {
    if (using.current) return
    using.current = true
    setSaving(true)
    try {
      if (await onUse(text)) setOpen(false)
    } finally {
      using.current = false
      setSaving(false)
    }
  }
  const ready = load.state === 'ready' ? load.data : null
  const usable = ready !== null && ready.suggestion.trim() !== '' && ready.suggestion.trim() !== ready.current.trim()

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
        title={`${label}: ${subject}`}
        eyebrow="مساعد المحتوى"
        subtitle="الاقتراح لا يُحفظ حتى تختار «استخدام الاقتراح»."
        size="lg"
        busy={saving}
        testId="mkt-assist-dialog"
        describedBy={`${uid}-d`}
        footer={(requestClose) =>
          ready ?
            <div className="flex flex-wrap justify-end gap-2">
              <EmcButton variant="ghost" disabled={saving} onClick={requestClose}>تجاهل</EmcButton>
              <EmcButton variant="secondary" disabled={saving || ready.suggestion.trim() === ''} onClick={() => { onEdit(ready.suggestion); setOpen(false) }}>
                تعديل
              </EmcButton>
              <EmcButton variant="dark" loading={saving} disabled={!usable} onClick={() => void use(ready.suggestion)}>
                استخدام الاقتراح
              </EmcButton>
            </div>
          : <div className="flex justify-end">
              <EmcButton variant="ghost" onClick={requestClose}>إغلاق</EmcButton>
            </div>
        }
      >
        <div id={`${uid}-d`}>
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
          {ready && <SuggestionBody data={ready} />}
        </div>
      </CenteredDialog>
    </>
  )
}
