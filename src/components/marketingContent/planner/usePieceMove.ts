import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { STAGE_LABELS, toContentError, transitionPiece, type ManualStage, type Piece } from '@/api/marketingContentApi'
import { errorToast, successToast } from '@/lib/toast'

/**
 * Moving a piece to another manual stage from the planner (drag-and-drop or «الخطوة التالية»).
 *
 * Optimistic: the card jumps to the target column at once; the server's answer (the whole piece, with a fresh `can` and possibly a
 * derived stage) replaces it. A refusal puts the card back exactly as it was and shows the server's Arabic reason; a 409
 * STALE_WRITE also re-reads the list (`onStale`) so the next attempt carries the current lock_version.
 *
 * A target that is not `true` in `can.move` is never sent (the UI does not offer it; this is the last guard).
 */
export function usePieceMove(setPieces: Dispatch<SetStateAction<Piece[]>>, onStale?: () => void) {
  const [movingId, setMovingId] = useState<number | null>(null)
  const inFlight = useRef(new Set<number>())

  const move = useCallback(
    async (piece: Piece, to: ManualStage): Promise<boolean> => {
      if (piece.stage === to || piece.can.move[to] !== true || inFlight.current.has(piece.id)) return false
      inFlight.current.add(piece.id)
      setMovingId(piece.id)
      const before = piece
      // The optimistic row is remembered by identity: if anything replaced it meanwhile (a fresher read, the card window), the
      // answer of this move no longer touches it.
      const optimistic: Piece = { ...piece, stage: to, stage_label: STAGE_LABELS[to] }
      setPieces((list) => list.map((p) => (p.id === piece.id ? optimistic : p)))
      try {
        const fresh = await transitionPiece(piece.id, to, piece.lock_version)
        setPieces((list) => list.map((p) => (p === optimistic ? fresh : p)))
        successToast(`نُقلت «${piece.title}» إلى ${fresh.stage_label || STAGE_LABELS[to]}.`)

        return true
      } catch (e) {
        const err = toContentError(e)
        setPieces((list) => list.map((p) => (p === optimistic ? before : p)))
        errorToast(err.message)
        if (err.isStale) onStale?.()

        return false
      } finally {
        inFlight.current.delete(piece.id)
        setMovingId((id) => (id === piece.id ? null : id))
      }
    },
    [onStale, setPieces],
  )

  return { move, movingId }
}
