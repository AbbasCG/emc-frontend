import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { PIECE_TYPE_LABELS, STAGE_LABELS, nextManualStage, type ManualStage, type Piece } from '@/api/marketingContentApi'
import { cn } from '@/lib/utils'
import { PersonName, PieceFlags, PlatformMark, ProgressLabel, StageChip } from '../ContentBits'
import { PLATFORM_ORDER } from '../contentDisplay'
import { pieceHref } from './plannerHelpers'

/**
 * One piece in the planner (kanban column, list row, calendar «غير مجدولة»). The title is the link that opens the card; the
 * «الخطوة التالية» button is shown only when the server allows that move for this viewer (`can.move`).
 */
export default function PieceCard({
  piece,
  search,
  onMove,
  moving = false,
  dragHandle,
  showStage = false,
  className,
}: {
  piece: Piece
  search: string
  onMove?: (piece: Piece, to: ManualStage) => void
  moving?: boolean
  dragHandle?: ReactNode
  showStage?: boolean
  className?: string
}) {
  const next = nextManualStage(piece)
  const canNext = next !== null && piece.can.move[next] === true
  const versions = [...piece.versions].sort((a, b) => PLATFORM_ORDER.indexOf(a.platform) - PLATFORM_ORDER.indexOf(b.platform))

  return (
    <article
      aria-busy={moving || undefined}
      className={cn(
        'rounded-2xl bg-white p-3 text-right shadow-emc-xs ring-1 ring-ink-100 transition',
        piece.stage === 'cancelled' && 'opacity-70',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-black text-ink-400">
            {piece.type ? PIECE_TYPE_LABELS[piece.type] : 'قطعة'}
          </p>
          <h3 className="mt-0.5 text-sm font-black leading-snug text-navy">
            <Link
              to={pieceHref(piece.id, search)}
              state={{ fromPlanner: true }}
              data-piece-link={piece.id}
              className="rounded-md emc-focus-ring hover:underline"
            >
              {piece.title || 'قطعة بلا عنوان'}
            </Link>
          </h3>
          {piece.campaign && <p className="mt-0.5 truncate text-[12px] font-bold text-ink-400">{piece.campaign.title}</p>}
        </div>
        {dragHandle}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {showStage && <StageChip stage={piece.stage} label={piece.stage_label} />}
        <PieceFlags onHold={piece.on_hold} holdReasons={piece.on_hold_reasons} late={piece.late} lateReasons={piece.late_reasons} compact />
      </div>

      {versions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1" aria-label="المنصات">
          {versions.map((v) => (
            <PlatformMark key={v.id} platform={v.platform} muted={!v.is_active} />
          ))}
        </div>
      )}

      <div className="mt-2 flex items-end justify-between gap-2">
        <ProgressLabel {...piece.progress} />
        <p className="text-[11px] text-ink-400">
          المسؤول: <PersonName person={piece.content_owner} />
        </p>
      </div>

      {canNext && onMove && next && (
        <button
          type="button"
          onClick={() => onMove(piece, next)}
          disabled={moving}
          aria-label={`الخطوة التالية: نقل «${piece.title}» إلى ${STAGE_LABELS[next]}`}
          className="mt-3 inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl bg-ink-50 px-3 text-[12px] font-black text-navy ring-1 ring-ink-200 transition hover:bg-brand-50 disabled:opacity-60 emc-focus-ring"
        >
          {moving ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
          الخطوة التالية: {STAGE_LABELS[next]}
          <ArrowLeft size={14} aria-hidden="true" />
        </button>
      )}
    </article>
  )
}
