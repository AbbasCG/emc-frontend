import { useEffect, useMemo, useRef, useState, type ClipboardEvent } from 'react'
import { FileText, Image as ImageIcon, ImagePlus, Info, Loader2, Lock, Sparkles, TriangleAlert, Type, type LucideIcon } from 'lucide-react'
import { CenteredModal } from '@/components/ui/CenteredModal'
import { cn } from '@/lib/utils'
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
import { BTN_PRIMARY, BTN_QUIET, BTN_SECONDARY, CARD } from './styles'
import { ToggleRow } from './parts'
import { detectInText, maskContactData, TEXT_NOTICE_AR } from './privateData'
import { ContactRemovedNote } from './InlineDraftSuggestions'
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

type Editable = { title: string; includeTitle: boolean; sections: DraftSection[]; needsConfirmation: string[]; contactDataRemoved: boolean }

const TEXT_SENTENCE_AR = 'سيُرسل الوصف فقط للذكاء الاصطناعي لتحسين الصياغة'

/**
 * The dialog is a portal, but React still bubbles its events to the form that opened it: a paste inside the dialog
 * must never reach the form's own «paste an image as an attachment» handler.
 */
const keepPasteInside = (e: ClipboardEvent<HTMLElement>) => e.stopPropagation()

const FIELD =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium leading-relaxed text-deepBlue placeholder:text-slate-400 transition-colors focus:border-customBlue focus:outline-none focus:ring-2 focus:ring-customBlue/30 disabled:bg-slate-50 disabled:text-slate-500 motion-reduce:transition-none'

/** One choice of the «what to send» group: a real radio (keyboard + screen reader) drawn as a rounded card. */
function ModeCard({ name, checked, disabled, onSelect, icon: Icon, title, hint }: { name: string; checked: boolean; disabled: boolean; onSelect: () => void; icon: LucideIcon; title: string; hint: string }) {
  const titleId = `ai-mode-${name}-title`
  const hintId = `ai-mode-${name}-hint`

  return (
    <label
      className={cn(
        'relative flex min-h-[4.5rem] cursor-pointer items-start gap-3 rounded-2xl border-2 p-3.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-customBlue/50 has-[:focus-visible]:ring-offset-2 motion-reduce:transition-none',
        checked ? 'border-customBlue bg-customBlue/[0.06]' : 'border-slate-200 bg-white hover:border-slate-300',
        disabled && 'cursor-not-allowed opacity-60',
      )}
    >
      <input type="radio" name="ai-draft-mode" className="peer sr-only" checked={checked} disabled={disabled} onChange={onSelect} aria-labelledby={titleId} aria-describedby={hintId} />
      <span aria-hidden="true" className={cn('grid h-10 w-10 flex-none place-items-center rounded-xl', checked ? 'bg-customBlue text-white' : 'bg-slate-100 text-slate-600')}>
        <Icon size={19} />
      </span>
      <span className="min-w-0 flex-1">
        <span id={titleId} className="block text-sm font-black text-deepBlue">
          {title}
        </span>
        <span id={hintId} className="mt-0.5 block text-[11px] font-medium leading-relaxed text-slate-600">
          {hint}
        </span>
      </span>
      <span
        aria-hidden="true"
        className={cn('mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full border-2 transition-colors motion-reduce:transition-none', checked ? 'border-customBlue bg-customBlue' : 'border-slate-300 bg-white')}
      >
        {checked ? <span className="h-2 w-2 rounded-full bg-white" /> : null}
      </span>
    </label>
  )
}

function toEditable(result: AiDraftResult): Editable {
  const sections = result.kind === 'ticket' ? ticketSections(result.draft as TicketDraft) : taskSections(result.draft as TaskDraft)

  return { title: result.draft.title, includeTitle: result.draft.title.trim() !== '', sections, needsConfirmation: result.needsConfirmation, contactDataRemoved: result.contactDataRemoved === true }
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
        <span className="flex items-center gap-3">
          <span aria-hidden="true" className="grid h-10 w-10 flex-none place-items-center rounded-xl bg-customBlue/10 text-customBlue">
            <Sparkles size={20} />
          </span>
          <span className="min-w-0">صياغة بالذكاء الاصطناعي</span>
        </span>
      }
      subtitle={<span className="font-medium text-slate-600">المسودة اقتراح فقط: لا يتغيّر شيء في النموذج حتى تضغط «استخدام الصياغة»، ولا يُحفظ شيء إلا بزر الحفظ.</span>}
      footer={(requestClose) =>
        editable ? (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
            <button type="button" onClick={requestClose} className={BTN_QUIET}>
              إلغاء
            </button>
            <button type="button" onClick={() => setEditable(null)} className={BTN_SECONDARY}>
              رجوع وتعديل الوصف
            </button>
            <button type="button" onClick={apply} disabled={nothingToApply} className={BTN_PRIMARY}>
              استخدام الصياغة
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {blockReason && !sending ? (
              <p data-testid="send-block-reason" role="status" className="flex items-start gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold leading-relaxed text-slate-700">
                <Info size={15} className="mt-0.5 flex-none text-slate-500" aria-hidden="true" />
                <span className="min-w-0 flex-1">{blockReason}</span>
              </p>
            ) : null}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
              <button type="button" onClick={requestClose} className={BTN_QUIET}>
                إلغاء
              </button>
              <button type="button" onClick={() => void send()} disabled={blockReason !== null || busy} data-testid="ai-send" className={cn(BTN_PRIMARY, 'w-full sm:w-auto')}>
                {sending ? <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
                <span>{sending ? 'جارٍ الصياغة…' : mode === 'image' ? 'تأكيد وتعديل بالذكاء الاصطناعي' : 'تعديل بالذكاء الاصطناعي'}</span>
              </button>
            </div>
          </div>
        )
      }
    >
      {editable ? (
        <div className="space-y-3" data-testid="ai-draft-result" onPaste={keepPasteInside}>
          {editable.contactDataRemoved ? <ContactRemovedNote className="px-1" /> : null}
          {editable.needsConfirmation.length > 0 ? (
            <div role="note" data-testid="needs-confirmation" className="rounded-2xl border border-amber-300 bg-amber-50 p-4">
              <p className="flex items-center gap-2 text-xs font-black text-amber-900">
                <TriangleAlert size={15} className="flex-none" aria-hidden="true" />
                نقاط تحتاج إلى تأكيدك قبل الاعتماد
              </p>
              <ul className="mt-2.5 space-y-1.5">
                {editable.needsConfirmation.map((n, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs font-bold leading-relaxed text-amber-900">
                    <span aria-hidden="true" className="mt-[7px] h-1.5 w-1.5 flex-none rounded-full bg-amber-600" />
                    <span className="min-w-0 flex-1">{n}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className={cn(CARD, 'space-y-3')}>
            <ToggleRow checked={editable.includeTitle} onChange={(v) => setEditable({ ...editable, includeTitle: v })}>
              استخدام العنوان
            </ToggleRow>
            <input aria-label="العنوان المقترح" value={editable.title} onChange={(e) => setEditable({ ...editable, title: e.target.value })} className={cn(FIELD, !editable.includeTitle && 'bg-slate-50 text-slate-500')} />
          </div>

          {editable.sections.map((s, idx) => (
            <div key={s.key} className={cn(CARD, 'space-y-3')}>
              <ToggleRow checked={s.include} onChange={(v) => setEditable({ ...editable, sections: editable.sections.map((x, j) => (j === idx ? { ...x, include: v } : x)) })}>
                {s.heading}
                {s.kind === 'list' ? <span className="ms-2 text-[11px] font-medium text-slate-600">(بند في كل سطر)</span> : null}
              </ToggleRow>
              <textarea
                aria-label={s.heading}
                rows={s.kind === 'list' ? 4 : 3}
                value={s.body}
                onChange={(e) => setEditable({ ...editable, sections: editable.sections.map((x, j) => (j === idx ? { ...x, body: e.target.value } : x)) })}
                className={cn(FIELD, 'resize-y', !s.include && 'bg-slate-50 text-slate-500')}
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4" data-testid="ai-draft-compose" onPaste={keepPasteInside}>
          {error ? (
            <div role="alert" data-testid="ai-draft-error" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-black leading-relaxed text-rose-800">
              <TriangleAlert size={15} className="mt-0.5 flex-none" aria-hidden="true" />
              <span className="min-w-0 flex-1">{error}</span>
            </div>
          ) : null}

          <fieldset disabled={busy} role="radiogroup" className="min-w-0">
            <legend className="mb-2 text-xs font-black text-deepBlue">ماذا تريد أن يُرسل؟</legend>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <ModeCard name="text" checked={mode === 'text'} disabled={busy} onSelect={() => switchMode('text')} icon={FileText} title="تحسين النص فقط" hint="يُرسل الوصف وحده دون أي صورة." />
              {hasImageOption ? (
                <ModeCard name="image" checked={mode === 'image'} disabled={busy} onSelect={() => switchMode('image')} icon={ImageIcon} title="تحليل الصورة وتحسين النص" hint="تُفحص الصورة وتُطمس بياناتها الخاصة على جهازك قبل الإرسال." />
              ) : (
                <div className="flex min-h-[4.5rem] items-start gap-3 rounded-2xl border-2 border-dashed border-slate-300 bg-white/60 p-3.5">
                  <span aria-hidden="true" className="grid h-10 w-10 flex-none place-items-center rounded-xl bg-slate-100 text-slate-500">
                    <ImagePlus size={19} />
                  </span>
                  <p className="min-w-0 flex-1 self-center text-[11px] font-medium leading-relaxed text-slate-600">لتحليل صورة مع النص، أضف صورة (JPG أو PNG أو WebP) إلى المرفقات ثم افتح هذه النافذة من جديد.</p>
                </div>
              )}
            </div>
          </fieldset>

          <div className={cn(CARD, 'space-y-3')}>
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="ai-draft-text" className="flex min-w-0 items-center gap-2 text-xs font-black text-deepBlue">
                <Type size={15} className="flex-none text-customBlue" aria-hidden="true" />
                <span className="min-w-0">النص الذي سيُرسل (يمكنك تعديله هنا قبل الإرسال)</span>
              </label>
              <span dir="ltr" className={cn('flex-none rounded-lg px-2 py-0.5 text-[11px] tabular-nums', text.length > limits.maxTextChars ? 'bg-rose-50 font-black text-rose-700' : 'bg-slate-100 font-bold text-slate-600')}>
                {text.length} / {limits.maxTextChars}
              </span>
            </div>
            <textarea id="ai-draft-text" rows={5} value={text} disabled={sending} onChange={(e) => setText(e.target.value)} className={cn(FIELD, 'resize-y')} />
            {textNotices.map((c) => (
              <div key={c} role="alert" data-testid={`text-notice-${c}`} className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-black leading-relaxed text-amber-900">
                <TriangleAlert size={15} className="mt-0.5 flex-none" aria-hidden="true" />
                <span className="min-w-0 flex-1">{TEXT_NOTICE_AR[c]}</span>
              </div>
            ))}
            {textNotices.length > 0 ? (
              // edits only the copy in this dialog (what is sent), never the form's own description
              <button type="button" onClick={() => setText(maskContactData(text))} disabled={sending} className={BTN_SECONDARY} data-testid="ai-use-cleaned">
                استخدام نسخة بدون هذه البيانات
              </button>
            ) : null}
          </div>

          {mode === 'text' ? (
            <p className="flex items-center gap-2 px-1 text-xs font-bold text-deepBlue" data-testid="ai-send-sentence-text">
              <Lock size={13} className="flex-none text-customBlue" aria-hidden="true" />
              <span>{TEXT_SENTENCE_AR}</span>
            </p>
          ) : (
            <ImageGatePanel gate={gate} choices={eligible.map((i) => ({ id: i.id, name: i.file.name, thumb: thumbs[i.id] ?? '' }))} disabled={busy} onTextOnly={() => switchMode('text')} />
          )}
        </div>
      )}
    </CenteredModal>
  )
}
