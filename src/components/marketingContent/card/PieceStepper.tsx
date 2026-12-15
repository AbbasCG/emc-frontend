import { Check } from 'lucide-react'
import { FLOW_STAGES, STAGE_LABELS, type Piece } from '@/api/marketingContentApi'
import { cn } from '@/lib/utils'

/**
 * The seven steps of a piece (idea → published). A text-only piece shows «تصميم» as skipped. Done / current / ahead are said in
 * words for screen readers (aria-current on the current step), never by colour alone.
 */
export default function PieceStepper({ piece }: { piece: Pick<Piece, 'stage' | 'requires_design'> }) {
  const cancelled = piece.stage === 'cancelled'
  const currentIndex = cancelled ? -1 : FLOW_STAGES.indexOf(piece.stage as (typeof FLOW_STAGES)[number])

  return (
    <ol aria-label="مراحل القطعة" className="flex w-full items-center gap-1 overflow-x-auto pb-1">
      {FLOW_STAGES.map((s, i) => {
        const skipped = s === 'design' && !piece.requires_design
        const done = !cancelled && i < currentIndex && !skipped
        const current = i === currentIndex
        const state = skipped ? 'لا تحتاج تصميمًا' : done ? 'مكتملة' : current ? 'المرحلة الحالية' : 'لاحقة'

        return (
          <li key={s} aria-current={current ? 'step' : undefined} className="flex min-w-0 flex-1 items-center gap-1">
            <span
              className={cn(
                'inline-flex min-h-[28px] w-full items-center justify-center gap-1 whitespace-nowrap rounded-full px-2 text-[11px] font-black ring-1',
                current ? 'bg-navy text-white ring-navy' : done ? 'bg-success/10 text-success ring-success/30' : 'bg-white text-ink-400 ring-ink-100',
                skipped && 'bg-ink-50 text-ink-300 line-through ring-ink-100',
              )}
            >
              {done && <Check size={12} aria-hidden="true" />}
              {STAGE_LABELS[s]}
              <span className="sr-only"> ({state})</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}
