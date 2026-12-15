import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { FileInput, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import { BTN_SECONDARY, FOCUS_RING } from '@/components/aiDraft/styles'
import { LOCATION_LABEL, type AssistField, type ProgramAiAssist } from './useProgramAiAssist'

type Props = {
  assist: ProgramAiAssist
  /** null = no helper for this field in the current form (the children render as they are). */
  field: AssistField | null
  /** The current value of the field (decides whether Tab may accept, and what «نصّك الحالي» means). */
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

const isEditable = (el: EventTarget | null): el is HTMLElement =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement

/**
 * Wraps ONE existing field of the program form: the field itself is untouched (same label, same value, same onChange).
 *  - the badge «من طلب الورشة» while the field holds the request's value;
 *  - the AI suggestion right under the field, with «استخدام الاقتراح» / «إخفاء» (the buttons are what accept on mobile);
 *  - keyboard on the field: Tab uses the suggestion only when one is shown AND the field is empty (a field with the
 *    manager's own text is replaced only by the button); Esc hides it; otherwise Tab / Shift+Tab / Enter behave normally.
 */
export function ProgramFieldAssist({ assist, field, value, className, children }: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const hintId = useId()
  if (!field) return <>{children}</>

  const suggestion = assist.visibleSuggestion(field)
  const fromRequest = assist.isFromRequest(field)
  const hasOwnText = value.trim() !== '' && field !== 'location_type'
  const tabAccepts = suggestion !== null && value.trim() === '' && field !== 'location_type'
  const shown = suggestion !== null && field === 'location_type' ? (LOCATION_LABEL[suggestion] ?? suggestion) : suggestion

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (suggestion === null || !isEditable(e.target) || boxRef.current?.contains(e.target)) return
    if (e.key === 'Tab' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && tabAccepts) {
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

  return (
    <div className={cn('relative', className)} onKeyDown={onKeyDown} data-assist-field={field}>
      {fromRequest ? <FromRequestBadge className="absolute end-0 top-0" /> : null}
      {children}
      {/* always mounted, so a suggestion that appears later is announced */}
      <div aria-live="polite">
        {suggestion !== null ?
          <div
            ref={boxRef}
            data-testid={`ai-suggestion-${field}`}
            className="mt-2 rounded-xl border border-dashed border-deepBlue/30 bg-slate-50 p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <AiSuggestionBadge />
              <span id={hintId} className="hidden text-[10px] font-bold text-slate-500 md:inline">
                {tabAccepts ? 'Tab للقبول · Esc للإخفاء' : 'Esc للإخفاء'}
              </span>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-xs font-semibold leading-relaxed text-slate-800">{shown}</p>
            {hasOwnText ?
              <p className="mt-1 text-[10px] font-bold text-slate-500">نصّك الحالي باقٍ كما هو حتى تختار «استخدام الاقتراح».</p>
            : null}
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => assist.accept(field)}
                aria-describedby={hintId}
                className={cn(BTN_SECONDARY, 'border-deepBlue/30 text-deepBlue')}
              >
                استخدام الاقتراح
              </button>
              <button
                type="button"
                onClick={() => assist.dismiss(field)}
                className={cn('inline-flex min-h-11 items-center rounded-xl px-3 text-xs font-bold text-slate-600 hover:bg-slate-100 sm:min-h-10', FOCUS_RING)}
              >
                إخفاء
              </button>
            </div>
          </div>
        : null}
      </div>
    </div>
  )
}
