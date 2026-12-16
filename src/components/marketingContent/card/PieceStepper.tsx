import { Check, ChevronLeft } from 'lucide-react'
import { FLOW_STAGES, type FlowStage, type Piece } from '@/api/marketingContentApi'
import { cn } from '@/lib/utils'
import { STEP_LABELS } from './cardModel'

/**
 * The seven steps of a piece, read right to left: فكرة → كتابة → تصميم → مراجعة → معتمد → مجدول → منشور, with an arrow between
 * steps. A text-only piece shows «تصميم» as skipped. Done / current / ahead are said in words for screen readers (aria-current on
 * the current step), never by colour alone. The arrows are decoration (hidden). The «معلّق» / «متأخر» flags sit beside the stage
 * chip above the strip.
 */
export default function PieceStepper({ piece }: { piece: Pick<Piece, 'stage' | 'requires_design'> }) {
  const cancelled = piece.stage === 'cancelled'
  const currentIndex = cancelled ? -1 : FLOW_STAGES.indexOf(piece.stage as FlowStage)

  return (
    <ol aria-label="مراحل البطاقة" className="relative flex w-full items-center gap-0.5 overflow-x-auto pb-0.5 sm:pb-1" data-testid="piece-stepper">
      {FLOW_STAGES.map((s, i) => {
        const skipped = s === 'design' && !piece.requires_design
        const done = !cancelled && i < currentIndex && !skipped
        const current = i === currentIndex
        const state = skipped ? 'لا تحتاج تصميمًا' : done ? 'مكتملة' : current ? 'المرحلة الحالية' : 'لاحقة'

        return (
          <li key={s} aria-current={current ? 'step' : undefined} className="flex shrink-0 items-center gap-0.5">
            {i > 0 && <ChevronLeft size={14} aria-hidden="true" className="shrink-0 text-ink-300" />}
            <span
              className={cn(
                'inline-flex min-h-[24px] items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11px] font-black ring-1 sm:min-h-[28px] sm:px-2.5 sm:text-[12px]',
                current ? 'bg-navy text-white ring-navy' : done ? 'bg-success/10 text-success ring-success/30' : 'bg-white text-ink-400 ring-ink-100',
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
