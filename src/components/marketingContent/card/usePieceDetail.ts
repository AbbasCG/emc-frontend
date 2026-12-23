import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchPiece, toContentError, type ContentApiError, type Piece } from '@/api/marketingContentApi'
import { errorToast, successToast } from '@/lib/toast'

export type DetailStatus = 'loading' | 'ready' | 'error'

/**
 * One piece in its detail shape, and the single way the card writes: `run(write, successMessage)`.
 *
 * Every write answers the whole piece with a fresh `can`, which replaces the shown one (and is passed to `onChange` so the planner
 * behind stays in step). A refusal shows the server's Arabic message; a 409 STALE_WRITE keeps the user's input and raises
 * `stale`, which the card shows as «حدّث القطعة» (re-read, then try again).
 */
export function usePieceDetail(id: number, onChange?: (piece: Piece) => void) {
  const [piece, setPiece] = useState<Piece | null>(null)
  const [status, setStatus] = useState<DetailStatus>('loading')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [stale, setStale] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  })

  // A different id is a different piece: reset during render, never in the effect.
  const [seenId, setSeenId] = useState(id)
  if (seenId !== id) {
    setSeenId(id)
    setPiece(null)
    setStatus('loading')
    setStale(null)
  }

  useEffect(() => {
    const ctrl = new AbortController()
    fetchPiece(id, ctrl.signal).then(
      (p) => {
        setPiece(p)
        setStatus('ready')
        setLoadError(null)
      },
      (e) => {
        if (ctrl.signal.aborted) return
        setLoadError(toContentError(e).message)
        setStatus('error')
      },
    )

    return () => ctrl.abort()
  }, [id, attempt])

  const reload = useCallback(() => {
    setStale(null)
    setAttempt((n) => n + 1)
  }, [])

  /**
   * Runs one write. Resolves to the fresh piece, or to null after a refusal (already shown). `onError`: the caller shows the refusal
   * itself (the assistant window, which sits above the card's toasts), so no toast; a stale write still raises «حدّث القطعة».
   */
  const run = useCallback(
    async (
      key: string,
      write: () => Promise<Piece>,
      success: string | ((p: Piece) => string),
      opts?: { onError?: (err: ContentApiError) => void },
    ): Promise<Piece | null> => {
      setBusy(key)
      try {
        const fresh = await write()
        setPiece(fresh)
        setStale(null)
        onChangeRef.current?.(fresh)
        successToast(typeof success === 'function' ? success(fresh) : success)

        return fresh
      } catch (e) {
        const err: ContentApiError = toContentError(e)
        if (err.isStale) setStale(err.message)
        else if (!opts?.onError) errorToast(err.message)
        opts?.onError?.(err)

        return null
      } finally {
        setBusy(null)
      }
    },
    [],
  )

  /** Replace the shown piece with one already read elsewhere (e.g. the approve-ready answer). */
  const accept = useCallback((fresh: Piece) => {
    setPiece(fresh)
    setStale(null)
    onChangeRef.current?.(fresh)
  }, [])

  const markStale = useCallback((message: string) => setStale(message), [])

  return { piece, status, loadError, busy, stale, reload, run, accept, markStale }
}

export type PieceDetail = ReturnType<typeof usePieceDetail>
