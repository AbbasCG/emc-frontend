import { useId, useLayoutEffect, useRef, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { FileInput, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import { FOCUS_RING } from '@/components/aiDraft/styles'
import { LOCATION_LABEL, type AssistField, type ProgramAiAssist } from './useProgramAiAssist'

type Props = {
  assist: ProgramAiAssist
  /** null = no helper for this field in the current form (the children render as they are). */
  field: AssistField | null
  /** The current value of the field (decides between the ghost text, the card beside it, and whether Tab may accept). */
  value: string
  className?: string
  children: ReactNode
}

/** «من طلب الورشة» — a value copied from the request. */
export function FromRequestBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn('inline-flex items-center gap-1 rounded-full border border-customBlue/30 bg-customBlue/10 px-2 py-0.5 text-[10px] font-black text-customBlue', className)}
    >
      <FileInput size={11} aria-hidden="true" />
      من طلب الورشة
    </span>
  )
}

/** «اقتراح الذكاء الاصطناعي» — dashed and navy, so it never reads as the request's own data. */
export function AiSuggestionBadge({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border border-dashed border-deepBlue/40 bg-white px-2 py-0.5 text-[10px] font-black text-deepBlue', className)}>
      <Sparkles size={11} aria-hidden="true" />
      اقتراح الذكاء الاصطناعي
    </span>
  )
}

const BTN_ACCEPT = cn(
  'inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-deepBlue/30 bg-white px-3 text-xs font-black text-deepBlue transition-colors hover:bg-slate-50 motion-reduce:transition-none sm:min-h-9',
  FOCUS_RING,
)
const BTN_HIDE = cn('inline-flex min-h-11 items-center rounded-xl px-3 text-xs font-bold text-slate-600 hover:bg-slate-100 sm:min-h-9', FOCUS_RING)

const isEditable = (el: EventTarget | null): el is HTMLElement =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement

/** The text control a wrapper is about (the first text input / textarea inside it). */
const findTextField = (root: HTMLElement | null): HTMLInputElement | HTMLTextAreaElement | null =>
  root?.querySelector<HTMLInputElement | HTMLTextAreaElement>('textarea, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"])') ?? null

/** Typography and box properties the ghost copies from the real field, so the text sits exactly where typing would. */
const COPIED_STYLE = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'letterSpacing',
  'wordSpacing',
  'textTransform',
  'textIndent',
  'textAlign',
  'direction',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'boxSizing',
  'tabSize',
] as const

/**
 * Lays the ghost (an aria-hidden overlay, never the field's value) over the real field: same box, same font, same padding,
 * same direction / wrapping. Writes styles straight on the overlay node (no state), re-measured when the field resizes.
 * While it shows, the field's own placeholder is blanked (so the two never overlap) and the field is described by the
 * screen-reader text of the suggestion.
 */
function useGhostOverlay(active: boolean, text: string | null, wrapRef: RefObject<HTMLDivElement | null>, ghostRef: RefObject<HTMLDivElement | null>, describedById: string) {
  useLayoutEffect(() => {
    const wrap = wrapRef.current
    const ghost = ghostRef.current
    const el = findTextField(wrap)
    if (!active || !wrap || !ghost || !el) return

    const multiline = el instanceof HTMLTextAreaElement
    const place = () => {
      const cs = window.getComputedStyle(el)
      const er = el.getBoundingClientRect()
      const wr = wrap.getBoundingClientRect()
      const s = ghost.style
      for (const k of COPIED_STYLE) s[k] = cs[k]
      s.borderStyle = 'solid'
      s.borderColor = 'transparent'
      s.top = `${er.top - wr.top}px`
      s.left = `${er.left - wr.left}px`
      s.width = `${er.width}px`
      s.height = `${er.height}px`
      if (multiline) {
        s.lineHeight = cs.lineHeight
        s.whiteSpace = 'pre-wrap'
        s.overflowWrap = 'break-word'
      } else {
        // one line, vertically centred like the text of an <input>
        const inner = er.height - parseFloat(cs.paddingTop || '0') - parseFloat(cs.paddingBottom || '0') - parseFloat(cs.borderTopWidth || '0') - parseFloat(cs.borderBottomWidth || '0')
        s.lineHeight = inner > 0 ? `${inner}px` : cs.lineHeight
        s.whiteSpace = 'pre'
        s.textOverflow = 'ellipsis'
      }
    }
    place()

    const placeholder = el.getAttribute('placeholder')
    if (placeholder !== null) el.setAttribute('placeholder', '')
    const before = el.getAttribute('aria-describedby')
    el.setAttribute('aria-describedby', [before, describedById].filter(Boolean).join(' '))

    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null
    ro?.observe(el)
    ro?.observe(wrap)
    window.addEventListener('resize', place)

    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', place)
      if (placeholder !== null) el.setAttribute('placeholder', placeholder)
      if (before === null) el.removeAttribute('aria-describedby')
      else el.setAttribute('aria-describedby', before)
    }
  }, [active, text, wrapRef, ghostRef, describedById])
}

/**
 * Wraps ONE existing field of the program form: the field itself is untouched (same label, same value, same onChange).
 *  - «من طلب الورشة» while the field holds the request's value;
 *  - an EMPTY text field with a suggestion: the suggestion is faint ghost text inside the field (never its value). Tab
 *    takes it, Esc hides it, typing any character drops it (it was a suggestion for an empty field); «استخدام الاقتراح»
 *    under the field does the same on touch screens; screen readers get it through aria-describedby;
 *  - a field that already holds the manager's text: the proposed wording in a compact card under it, used only by its
 *    button (Tab never replaces the manager's text);
 *  - the select: the suggested option next to it, with its own button.
 * After a use (or when nothing is suggested) Tab / Shift+Tab / Enter behave normally. Nothing here saves anything.
 */
export function ProgramFieldAssist({ assist, field, value, className, children }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const srId = useId()

  const suggestion = field ? assist.visibleSuggestion(field) : null
  const isSelect = field === 'location_type'
  const empty = value.trim() === ''
  const ghost = suggestion !== null && !isSelect && empty

  useGhostOverlay(ghost, suggestion, wrapRef, ghostRef, srId)

  if (!field) return <>{children}</>

  const fromRequest = assist.isFromRequest(field)

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (suggestion === null || !isEditable(e.target) || boxRef.current?.contains(e.target)) return
    if (e.key === 'Tab' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && ghost) {
      e.preventDefault()
      assist.accept(field)
      return
    }
    if (e.key === 'Escape') {
      // hide the suggestion only: the dialog around the form must not close on this key
      e.preventDefault()
      e.stopPropagation()
      assist.dismiss(field)
    }
  }

  const onInput = (e: FormEvent<HTMLDivElement>) => {
    if (ghost && isEditable(e.target) && !boxRef.current?.contains(e.target)) assist.dismissOnTyping(field)
  }

  const shown = suggestion !== null && isSelect ? (LOCATION_LABEL[suggestion] ?? suggestion) : suggestion

  return (
    <div ref={wrapRef} className={cn('relative', className)} onKeyDown={onKeyDown} onInput={onInput} data-assist-field={field}>
      {fromRequest ? <FromRequestBadge className="absolute end-0 top-0" /> : null}
      {children}
      {ghost ?
        <>
          <div
            ref={ghostRef}
            aria-hidden="true"
            data-testid={`ai-ghost-${field}`}
            className="pointer-events-none absolute z-[1] select-none overflow-hidden text-slate-400"
          >
            {suggestion}
          </div>
          <span id={srId} className="sr-only">
            {`اقتراح الذكاء الاصطناعي لهذا الحقل: ${suggestion}. اضغط Tab لاستخدامه أو Escape لإخفائه.`}
          </span>
        </>
      : null}
      {/* always mounted, so a suggestion that appears later is announced */}
      <div aria-live="polite">
        {suggestion === null ? null
        : ghost ?
          <div ref={boxRef} data-testid={`ai-suggestion-${field}`} className="mt-1.5 flex flex-wrap items-center gap-2">
            <AiSuggestionBadge />
            <button type="button" onClick={() => assist.accept(field)} className={BTN_ACCEPT}>
              استخدام الاقتراح
            </button>
            <button type="button" onClick={() => assist.dismiss(field)} className={BTN_HIDE}>
              إخفاء
            </button>
            <span className="hidden text-[10px] font-bold text-slate-500 md:inline">Tab للقبول · Esc للإخفاء</span>
          </div>
        : isSelect ?
          <div ref={boxRef} data-testid={`ai-suggestion-${field}`} className="mt-1.5 flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-deepBlue/30 bg-slate-50 px-3 py-2">
            <AiSuggestionBadge />
            <span className="text-xs font-black text-navy">{shown}</span>
            <button type="button" onClick={() => assist.accept(field)} className={BTN_ACCEPT}>
              استخدام الاقتراح
            </button>
            <button type="button" onClick={() => assist.dismiss(field)} className={BTN_HIDE}>
              إخفاء
            </button>
          </div>
        : <div ref={boxRef} data-testid={`ai-suggestion-${field}`} className="mt-2 rounded-xl border border-dashed border-deepBlue/30 bg-slate-50 p-3">
            <AiSuggestionBadge />
            <p className="mt-2 whitespace-pre-wrap text-xs font-semibold leading-relaxed text-slate-800">{shown}</p>
            <p className="mt-1 text-[10px] font-bold text-slate-500">نصّك الحالي باقٍ كما هو حتى تختار «استخدام الاقتراح».</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => assist.accept(field)} className={BTN_ACCEPT}>
                استخدام الاقتراح
              </button>
              <button type="button" onClick={() => assist.dismiss(field)} className={BTN_HIDE}>
                إخفاء
              </button>
            </div>
          </div>
        }
      </div>
    </div>
  )
}
