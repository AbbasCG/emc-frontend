import { useEffect, useRef } from 'react'
import { Check, ChevronLeft } from 'lucide-react'
import { FLOW_STAGES, type FlowStage, type Piece } from '@/api/marketingContentApi'
import { cn } from '@/lib/utils'
import { STEP_LABELS } from './cardModel'

/**
 * The seven steps of a piece, read right to left: «فكرة» first at the right, «منشور» last at the left, with a left-pointing arrow
 * (ChevronLeft, never auto-flipped) toward the next step. Done: calm green with ✓; current: EMC navy, filled; ahead: light grey.
 * Red / orange stay for alerts (late, on hold) above the strip. On a phone the row scrolls sideways and opens with the current step
 * in view (its own scroller only, never the page or the window body). A text-only piece shows «تصميم» as skipped. Done / current /
 * ahead are said in words for screen readers (aria-current on the current step), never by colour alone; the arrows are decoration.
 */
export default function PieceStepper({ piece }: { piece: Pick<Piece, 'stage' | 'requires_design'> }) {
  const cancelled = piece.stage === 'cancelled'
  const currentIndex = cancelled ? -1 : FLOW_STAGES.indexOf(piece.stage as FlowStage)
  const listRef = useRef<HTMLOListElement>(null)

  // The current step into view inside the strip: a relative horizontal scroll (works the same in RTL), centred when it can be.
  useEffect(() => {
    const list = listRef.current
    const step = list?.querySelector<HTMLElement>('[aria-current="step"]')
    if (!list || !step || list.scrollWidth <= list.clientWidth) return
    const a = list.getBoundingClientRect()
    const b = step.getBoundingClientRect()
    list.scrollBy({ left: b.left + b.width / 2 - (a.left + a.width / 2) })
  }, [currentIndex])

  return (
    <ol ref={listRef} aria-label="مراحل البطاقة" className="relative flex w-full items-center gap-1 overflow-x-auto overscroll-x-contain pb-0.5 sm:pb-1" data-testid="piece-stepper">
      {FLOW_STAGES.map((s, i) => {
        const skipped = s === 'design' && !piece.requires_design
        const done = !cancelled && i < currentIndex && !skipped
        const current = i === currentIndex
        const state = skipped ? 'لا تحتاج تصميمًا' : done ? 'مكتملة' : current ? 'المرحلة الحالية' : 'لاحقة'

        return (
          <li key={s} aria-current={current ? 'step' : undefined} className="flex shrink-0 items-center gap-1">
            {/* `!transform-none`: index.css mirrors `.lucide-chevron-left` under dir="rtl"; here it must point left, toward the next step. */}
            {i > 0 && <ChevronLeft size={14} aria-hidden="true" className={cn('shrink-0 !transform-none', done || current ? 'text-success' : 'text-ink-300')} />}
            <span
              className={cn(
                'inline-flex min-h-[26px] items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[11px] font-black ring-1 sm:min-h-[30px] sm:px-3 sm:text-[12px]',
                current ? 'bg-navy text-white ring-navy' : done ? 'bg-success/10 text-success ring-success/30' : 'bg-ink-50 text-ink-400 ring-ink-100',
                skipped && 'bg-ink-50 text-ink-300 line-through ring-ink-100',
              )}
            >
              {done && <Check size={12} aria-hidden="true" />}
              {STEP_LABELS[s]}
              <span className="sr-only"> ({state})</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}
