import type { KeyboardEvent, ReactNode } from 'react'
import { Link } from 'react-router'
import { ArrowLeft, CalendarDays, Loader2 } from 'lucide-react'
import { PIECE_TYPE_LABELS, STAGE_LABELS, nextManualStage, type ManualStage, type Piece } from '@/api/marketingContentApi'
import { cn } from '@/lib/utils'
import { PersonName, PieceFlags, PlatformMark, ProgressLabel, StageChip } from '../ContentBits'
import { formatDay, PLATFORM_ORDER } from '../contentDisplay'
import { cardAssigneeParts } from '../card/assignModel'
import { cardDate, pieceHref } from './plannerHelpers'

/** Space on a link does nothing by default; on the card it opens it, like Enter. */
function openOnSpace(e: KeyboardEvent<HTMLAnchorElement>) {
  if (e.key === ' ') {
    e.preventDefault()
    e.currentTarget.click()
  }
}

/**
 * One piece in the planner (kanban column, list row, calendar «غير مجدولة»). The WHOLE card opens the piece: the title link is
 * stretched over the card (one link, one tab stop, Enter or Space opens it); the drag handle and «الخطوة التالية» sit above that
 * layer, so they keep their own click and keyboard. The «الخطوة التالية» button is shown only when the server allows that move for
 * this viewer (`can.move`).
 *
 * The date shown is `cardDate` (plannerHelpers); a piece with no date shows none. The responsible people: «المسؤول: X», or
 * «المحتوى: X · التصميم: Y» when the piece needs design (read from the piece, which the planner replaces after a save).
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
  const date = cardDate(piece)
  const day = date ? formatDay(date.iso) : ''

  return (
    <article
      aria-busy={moving || undefined}
      className={cn(
        'relative cursor-pointer rounded-2xl bg-white p-3 text-right shadow-emc-xs ring-1 ring-ink-100 transition hover:ring-brand-200 has-[a[data-piece-link]:focus-visible]:ring-2 has-[a[data-piece-link]:focus-visible]:ring-brand-600',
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
              data-card-link=""
              onKeyDown={openOnSpace}
              // The whole card is a click target; a native link drag would fight the board's own drag (the handle).
              draggable={false}
              className="rounded-md outline-none after:absolute after:inset-0 after:rounded-2xl after:content-[''] hover:underline"
            >
              {piece.title || 'قطعة بلا عنوان'}
            </Link>
          </h3>
          {piece.campaign && <p className="mt-0.5 truncate text-[12px] font-bold text-ink-400">{piece.campaign.title}</p>}
        </div>
        {dragHandle && <div className="relative z-10">{dragHandle}</div>}
      </div>

      {/* Above the card-wide link: the flags' and badges' tooltips stay reachable by the pointer. */}
      <div className="relative z-10 mt-2 flex w-fit max-w-full flex-wrap items-center gap-1.5">
        {showStage && <StageChip stage={piece.stage} label={piece.stage_label} />}
        <PieceFlags onHold={piece.on_hold} holdReasons={piece.on_hold_reasons} late={piece.late} lateReasons={piece.late_reasons} compact />
      </div>

      {versions.length > 0 && (
        <div className="relative z-10 mt-2 flex w-fit max-w-full flex-wrap gap-1" role="group" aria-label="المنصات">
          {versions.map((v) => (
            <PlatformMark key={v.id} platform={v.platform} muted={!v.is_active} />
          ))}
        </div>
      )}

      {date && day && (
        <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-ink-500" data-testid="piece-card-date">
          <CalendarDays size={13} aria-hidden="true" className="text-ink-400" />
          {date.label}: {day}
        </p>
      )}

      {/* The responsible people on their own lines (a narrow board column would squeeze them beside the progress). */}
      <ul className="mt-2 space-y-0.5 text-[12px] text-ink-500" data-testid="piece-card-assignees">
        {cardAssigneeParts(piece).map((part) => (
          <li key={part.label} className="min-w-0 break-words">
            {part.label}: <PersonName person={part.person} />
          </li>
        ))}
      </ul>
      <div className="mt-2">
        <ProgressLabel {...piece.progress} />
      </div>

      {canNext && onMove && next && (
        <button
          type="button"
          onClick={() => onMove(piece, next)}
          disabled={moving}
          aria-label={`الخطوة التالية: نقل «${piece.title}» إلى ${STAGE_LABELS[next]}`}
          className="relative z-10 mt-3 inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl bg-ink-50 px-3 text-[12px] font-black text-navy ring-1 ring-ink-200 transition hover:bg-brand-50 disabled:opacity-60 emc-focus-ring"
        >
          {moving ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
          الخطوة التالية: {STAGE_LABELS[next]}
          <ArrowLeft size={14} aria-hidden="true" />
        </button>
      )}
    </article>
  )
}
