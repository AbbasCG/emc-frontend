import { useEffect, useMemo, useRef, useState, type ClipboardEvent } from 'react'
import { AlertTriangle, Loader2, Sparkles } from 'lucide-react'
import { CenteredModal } from '@/components/ui/CenteredModal'
import {
  AiDraftError,
  requestAiDraft,
  type AiDraftKind,
  type AiDraftLimits,
  type AiDraftResult,
  type AiDraftTicketCategory,
  type TaskDraft,
  type TicketDraft,
} from '@/api/aiDraftApi'
import { buildApplied, taskSections, ticketSections, type AppliedDraft, type DraftSection } from './compose'
import ImageGatePanel from './ImageGatePanel'
import { detectInText, TEXT_NOTICE_AR } from './privateData'
import { useImageGate } from './useImageGate'

export type AiDraftImage = { id: string; file: File }

type Props = {
  kind: AiDraftKind
  /** The form's description when the dialog opened: it becomes the editable text that is sent. */
  text: string
  category?: AiDraftTicketCategory
  /** The image attachments of the form (the dialog picks ONE of them; it never modifies them). */
  images: readonly AiDraftImage[]
  limits: AiDraftLimits
  onClose: () => void
  onApply: (applied: AppliedDraft) => void
}

type Mode = 'text' | 'image'

type Editable = { title: string; includeTitle: boolean; sections: DraftSection[]; needsConfirmation: string[] }

const TEXT_SENTENCE_AR = 'سيُرسل الوصف فقط إلى Claude لتحسين الصياغة'

/**
 * The dialog is a portal, but React still bubbles its events to the form that opened it: a paste inside the dialog
 * must never reach the form's own «paste an image as an attachment» handler.
 */
const keepPasteInside = (e: ClipboardEvent<HTMLElement>) => e.stopPropagation()

function toEditable(result: AiDraftResult): Editable {
  const sections = result.kind === 'ticket' ? ticketSections(result.draft as TicketDraft) : taskSections(result.draft as TaskDraft)

  return { title: result.draft.title, includeTitle: result.draft.title.trim() !== '', sections, needsConfirmation: result.needsConfirmation }
}

export default function AiDraftDialog({ kind, text: initialText, category, images, limits, onClose, onApply }: Props) {
  const [text, setText] = useState(initialText)
  const [mode, setMode] = useState<Mode>('text')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editable, setEditable] = useState<Editable | null>(null)

  // Images the server would accept (type); whether the ORIGINAL is too big does not matter: the copy is re-encoded.
  const eligible = useMemo(() => images.filter((i) => limits.acceptedMimes.includes(i.file.type === 'image/jpg' ? 'image/jpeg' : i.file.type)), [images, limits.acceptedMimes])
  const gate = useImageGate(eligible, { acceptedMimes: limits.acceptedMimes, maxImageBytes: limits.maxImageBytes })

  // Thumbnails for the picker only.
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const eligibleKey = eligible.map((i) => i.id).join('|')
  useEffect(() => {
    if (typeof URL.createObjectURL !== 'function') return
    const made = Object.fromEntries(eligible.map((i) => [i.id, URL.createObjectURL(i.file)]))
    // eslint-disable-next-line react-hooks/set-state-in-effect -- thumbnails are object URLs owned by this effect, revoked below
    setThumbs(made)

    return () => Object.values(made).forEach((u) => URL.revokeObjectURL(u))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by the ids; the File objects of an id never change
  }, [eligibleKey])

  const sendingRef = useRef(false)
  const abortRef = useRef<AbortController | null>(null)
  useEffect(() => () => abortRef.current?.abort(), [])

  const textNotices = useMemo(() => detectInText(text), [text])
  const trimmed = text.trim()
  const hasImageOption = eligible.length > 0

  const switchMode = (next: Mode) => {
    setMode(next)
    setError(null)
    // Entering the image option with exactly one candidate selects it (and starts the local scan).
    if (next === 'image' && eligible.length === 1 && gate.selectedId === null) gate.choose(eligible[0].id)
  }

  /** Why the send button is disabled, most important first; `null` when sending is allowed. */
  const blockReason = ((): string | null => {
    if (trimmed === '') return 'اكتب الوصف أولًا لتتم صياغته.'
    if (text.length > limits.maxTextChars) return `الوصف أطول من الحد المسموح (${limits.maxTextChars} حرفًا).`
    if (mode === 'text') return null
    if (gate.selectedId === null) return 'اختر صورة، أو اختر تحسين النص فقط.'
    if (gate.unreadable) return 'تعذّرت قراءة الصورة. اختر صورة أخرى أو حسّن النص فقط.'
    if (gate.scan.state === 'scanning') return 'جارٍ فحص الصورة محليًا…'
    if (gate.uncovered.length > 0) return `غطِّ المناطق المرصودة (${gate.uncovered.length}) بمربع أسود، أو اختر صورة أخرى، أو حسّن النص فقط.`
    if (!gate.copy) return 'جهّز النسخة النهائية وراجعها قبل الإرسال.'
    if (!gate.confirmed) return 'أكّد مراجعة النسخة النهائية لتفعيل الإرسال.'

    return null
  })()

  const send = async () => {
    // One request at a time: a second click (or Enter) while one is in flight does nothing.
    if (sendingRef.current || blockReason !== null) return
    // The ONLY image that can leave the page is the reviewed, confirmed copy, never the attachment itself.
    const image = mode === 'image' ? gate.sendable : null
    if (mode === 'image' && !image) return

    sendingRef.current = true
    setSending(true)
    setError(null)
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const result = await requestAiDraft(kind, { text: trimmed, category: kind === 'ticket' ? category : undefined, image }, controller.signal)
      setEditable(toEditable(result))
    } catch (err) {
      const e = err instanceof AiDraftError ? err : new AiDraftError('unknown')
      // Everything the user typed and attached stays exactly as it was; only the reason is shown.
      if (e.code !== 'aborted') setError(e.message)
    } finally {
      sendingRef.current = false
      abortRef.current = null
      setSending(false)
    }
  }

  const applied = editable ? buildApplied(editable.title, editable.includeTitle, editable.sections) : null
  const nothingToApply = !applied || (applied.title === null && applied.description === null)
  const apply = () => {
    if (applied && !nothingToApply) onApply(applied)
  }

  const busy = sending || gate.preparing

  return (
    <CenteredModal
      open
      onClose={onClose}
      size="lg"
      testId="ai-draft-dialog"
      title={
        <span className="block">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-customBlue/10 px-2.5 py-1 text-[11px] font-black text-customBlue">
            <Sparkles size={13} aria-hidden="true" />
            مسودة مقترحة
          </span>
          <span className="mt-1.5 block text-lg font-black text-deepBlue">صياغة بالذكاء الاصطناعي</span>
        </span>
      }
      subtitle="المسودة اقتراح فقط: لا يتغيّر شيء في النموذج حتى تضغط «استخدام الصياغة»، ولا يُحفظ شيء إلا بزر الحفظ."
      footer={(requestClose) =>
        editable ? (
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button type="button" onClick={requestClose} className="rounded-xl px-4 py-2.5 text-xs font-bold text-slate-500 hover:bg-slate-100">
              إلغاء
            </button>
            <button type="button" onClick={() => setEditable(null)} className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50">
              رجوع وتعديل الوصف
            </button>
            <button
              type="button"
              onClick={apply}
              disabled={nothingToApply}
              className="rounded-xl bg-deepBlue px-6 py-2.5 text-xs font-black text-white shadow-md transition hover:bg-deepBlue/90 disabled:opacity-50"
            >
              استخدام الصياغة
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-3">
            {blockReason && !sending ? (
              <p data-testid="send-block-reason" role="status" className="me-auto text-[11px] font-bold text-slate-500">
                {blockReason}
              </p>
            ) : null}
            <button type="button" onClick={requestClose} className="rounded-xl px-4 py-2.5 text-xs font-bold text-slate-500 hover:bg-slate-100">
              إلغاء
            </button>
            <button
              type="button"
              onClick={() => void send()}
              disabled={blockReason !== null || busy}
              data-testid="ai-send"
              className="flex items-center gap-2 rounded-xl bg-deepBlue px-6 py-2.5 text-xs font-black text-white shadow-md transition hover:bg-deepBlue/90 disabled:opacity-50"
            >
              {sending ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Sparkles size={14} aria-hidden="true" />}
              <span>{sending ? 'جارٍ الصياغة…' : mode === 'image' ? 'تأكيد وإرسال الصورة والوصف إلى Claude' : 'إرسال الوصف إلى Claude'}</span>
            </button>
          </div>
        )
      }
    >
      {editable ? (
        <div className="space-y-4 text-right" data-testid="ai-draft-result" onPaste={keepPasteInside}>
          {editable.needsConfirmation.length > 0 ? (
            <div role="note" data-testid="needs-confirmation" className="rounded-xl border border-amber-300 bg-amber-50 p-3">
              <p className="mb-1 flex items-center gap-1.5 text-xs font-black text-amber-900">
                <AlertTriangle size={14} aria-hidden="true" />
                نقاط تحتاج إلى تأكيدك قبل الاعتماد
              </p>
              <ul className="list-disc space-y-0.5 pe-5 text-[12px] font-bold text-amber-900">
                {editable.needsConfirmation.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <label className="flex items-center gap-2 text-xs font-black text-deepBlue">
              <input type="checkbox" checked={editable.includeTitle} onChange={(e) => setEditable({ ...editable, includeTitle: e.target.checked })} className="h-4 w-4 accent-customBlue" />
              استخدام العنوان
            </label>
            <input
              aria-label="العنوان المقترح"
              value={editable.title}
              onChange={(e) => setEditable({ ...editable, title: e.target.value })}
              className="mt-2 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-deepBlue focus:border-customBlue focus:ring-1 focus:ring-customBlue"
            />
          </div>

          {editable.sections.map((s, idx) => (
            <div key={s.key} className="rounded-xl border border-slate-200 bg-white p-3">
              <label className="flex items-center gap-2 text-xs font-black text-deepBlue">
                <input
                  type="checkbox"
                  checked={s.include}
                  onChange={(e) => setEditable({ ...editable, sections: editable.sections.map((x, j) => (j === idx ? { ...x, include: e.target.checked } : x)) })}
                  className="h-4 w-4 accent-customBlue"
                />
                {s.heading}
                {s.kind === 'list' ? <span className="text-[10px] font-bold text-slate-400">(بند في كل سطر)</span> : null}
              </label>
              <textarea
                aria-label={s.heading}
                rows={s.kind === 'list' ? 4 : 3}
                value={s.body}
                onChange={(e) => setEditable({ ...editable, sections: editable.sections.map((x, j) => (j === idx ? { ...x, body: e.target.value } : x)) })}
                className="mt-2 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-deepBlue focus:border-customBlue focus:ring-1 focus:ring-customBlue"
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4 text-right" data-testid="ai-draft-compose" onPaste={keepPasteInside}>
          {error ? (
            <p role="alert" data-testid="ai-draft-error" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-black text-rose-800">
              {error}
            </p>
          ) : null}

          <fieldset disabled={busy} className="space-y-2">
            <legend className="mb-1 text-xs font-black text-deepBlue">ماذا تريد أن يُرسل؟</legend>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs font-bold text-slate-800">
              <input type="radio" name="ai-draft-mode" checked={mode === 'text'} onChange={() => switchMode('text')} className="accent-customBlue" />
              تحسين النص فقط
            </label>
            {hasImageOption ? (
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs font-bold text-slate-800">
                <input type="radio" name="ai-draft-mode" checked={mode === 'image'} onChange={() => switchMode('image')} className="accent-customBlue" />
                تحليل الصورة وتحسين النص
              </label>
            ) : (
              <p className="text-[11px] text-slate-500">لتحليل صورة مع النص، أضف صورة (JPG أو PNG أو WebP) إلى المرفقات ثم افتح هذه النافذة من جديد.</p>
            )}
          </fieldset>

          <div>
            <label htmlFor="ai-draft-text" className="mb-1.5 block text-xs font-black text-deepBlue">
              النص الذي سيُرسل (يمكنك تعديله هنا قبل الإرسال)
            </label>
            <textarea
              id="ai-draft-text"
              rows={5}
              value={text}
              disabled={sending}
              onChange={(e) => setText(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-deepBlue focus:border-customBlue focus:ring-1 focus:ring-customBlue"
            />
            <p className={`mt-1 text-[11px] ${text.length > limits.maxTextChars ? 'font-black text-rose-700' : 'text-slate-400'}`}>
              {text.length} / {limits.maxTextChars}
            </p>
            {textNotices.map((c) => (
              <p key={c} role="alert" data-testid={`text-notice-${c}`} className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-[12px] font-black text-amber-900">
                {TEXT_NOTICE_AR[c]}
              </p>
            ))}
          </div>

          {mode === 'text' ? (
            <p className="text-[12px] font-bold text-deepBlue" data-testid="ai-send-sentence-text">
              {TEXT_SENTENCE_AR}
            </p>
          ) : (
            <ImageGatePanel gate={gate} choices={eligible.map((i) => ({ id: i.id, name: i.file.name, thumb: thumbs[i.id] ?? '' }))} disabled={busy} onTextOnly={() => switchMode('text')} />
          )}
        </div>
      )}
    </CenteredModal>
  )
}
