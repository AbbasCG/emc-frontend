import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RedactedFile } from '@/api/aiDraftApi'
import { burnRedactions, imageSize } from './imageCanvas'
import { scanImageForPrivateData } from './ocr'
import { isCovered, padBox, type Box, type PrivateFinding } from './privateData'

/**
 * The privacy gate for ONE screenshot, as a state machine.
 *
 *   choose image -> local OCR -> (user covers flagged regions) -> prepare the final copy -> user confirms -> send
 *
 * Invariants this hook owns:
 *  - The only file that can ever be handed out for sending is `sendable`: the NEW file burned from the reviewed
 *    pixels, and only while it is confirmed AND still matches the CURRENT image and the CURRENT black boxes. The
 *    original attachment is read, never modified or returned.
 *  - ANY change of image or of the black boxes drops the prepared copy and the confirmation (the user reviewed a
 *    different picture), so a stale approval can never be sent. A copy that finishes burning after such a change
 *    (the async gap) is thrown away, and a copy is only usable if it was made for exactly this image and these boxes.
 *  - OCR output is reduced to categories and boxes before it reaches state; no text value is kept.
 */

export type ScanState = { state: 'idle' } | { state: 'scanning' } | { state: 'done'; findings: PrivateFinding[] } | { state: 'failed' }

/** The burned copy, tagged with what it was made FROM. */
export type FinalCopy = { file: RedactedFile; url: string; fileId: string; rectsKey: string }

export type GateImage = { id: string; file: File }

type Limits = { acceptedMimes: readonly string[]; maxImageBytes: number }

const PAD = 6

const makeUrl = (blob: Blob): string => (typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : '')
const revoke = (url: string | undefined): void => {
  if (url && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url)
}

/** Identity of a set of black boxes: any change (a box added, removed or redrawn) is a different key. */
export const rectsKeyOf = (rects: readonly Box[]): string => rects.map((r) => `${r.x0},${r.y0},${r.x1},${r.y1}`).join('|')

export function useImageGate(images: readonly GateImage[], limits: Limits) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [scan, setScan] = useState<ScanState>({ state: 'idle' })
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const [unreadable, setUnreadable] = useState(false)
  const [rects, setRectsState] = useState<Box[]>([])
  const [rawCopy, setCopy] = useState<FinalCopy | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [prepareError, setPrepareError] = useState<string | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [originalUrl, setOriginalUrl] = useState('')

  const selectedFile = useMemo(() => images.find((i) => i.id === selectedId)?.file ?? null, [images, selectedId])
  const rectsKey = useMemo(() => rectsKeyOf(rects), [rects])

  /** Bumped on every change of image or boxes: an async `prepare` that started under an older value is stale. */
  const versionRef = useRef(0)
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
    }
  }, [])

  // A copy's object URL is revoked when the copy is replaced or dropped, and on unmount (the cleanup of this effect).
  useEffect(() => {
    const url = rawCopy?.url

    return () => revoke(url)
  }, [rawCopy])

  const dropCopy = useCallback(() => {
    versionRef.current += 1
    setCopy(null)
    setConfirmed(false)
    setPrepareError(null)
  }, [])

  /** Pick an image (or `null` to go back to the picker). Everything about the previous image is forgotten. */
  const choose = useCallback(
    (id: string | null) => {
      // The same image again: nothing changed, so nothing is reset (the effects would not re-run either).
      if (id === selectedId) return
      setSelectedId(id)
      setRectsState([])
      setSize(null)
      setUnreadable(false)
      setScan(id ? { state: 'scanning' } : { state: 'idle' })
      dropCopy()
    },
    [dropCopy, selectedId],
  )

  // The original, displayed (read-only) in the review surface.
  useEffect(() => {
    if (!selectedFile) return
    const url = makeUrl(selectedFile)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- an object URL is a resource tied to the selected file, created and revoked with it
    setOriginalUrl(url)

    return () => {
      revoke(url)
      setOriginalUrl('')
    }
  }, [selectedFile])

  // Natural size + local OCR for the selected image. Stale answers (the user chose another image) are ignored, and the
  // scan itself is aborted (image switch or the dialog closing), so no OCR engine keeps running for nothing.
  useEffect(() => {
    if (!selectedFile) return
    let live = true
    const controller = new AbortController()

    imageSize(selectedFile)
      .then((s) => {
        if (live) setSize(s)
      })
      .catch(() => {
        if (live) setUnreadable(true)
      })

    scanImageForPrivateData(selectedFile, controller.signal)
      .then((r) => {
        if (live) setScan(r.status === 'ok' ? { state: 'done', findings: r.findings } : { state: 'failed' })
      })
      .catch(() => {
        if (live) setScan({ state: 'failed' })
      })

    return () => {
      live = false
      controller.abort()
    }
  }, [selectedFile])

  const findings = useMemo<PrivateFinding[]>(() => (scan.state === 'done' ? scan.findings : []), [scan])
  const uncovered = useMemo(() => findings.filter((f) => !isCovered(f, rects)), [findings, rects])

  const setRects = useCallback(
    (next: Box[]) => {
      setRectsState(next)
      dropCopy()
    },
    [dropCopy],
  )

  /** Black out every flagged region that is not yet covered (a convenience; the user can still draw her own). */
  const coverFlagged = useCallback(() => {
    if (!size) return
    const add = uncovered.map((f) => padBox(f.box, PAD, size.width, size.height))
    if (add.length > 0) setRects([...rects, ...add])
  }, [rects, setRects, size, uncovered])

  /** Burn the boxes into a NEW canvas and show the result. Nothing is sent. */
  const prepare = useCallback(async () => {
    if (!selectedFile || !selectedId || preparing) return
    const startedWith = { version: versionRef.current, fileId: selectedId, rectsKey, rects }
    setPreparing(true)
    setPrepareError(null)
    try {
      const file = await burnRedactions(selectedFile, startedWith.rects, { acceptedMimes: limits.acceptedMimes, maxBytes: limits.maxImageBytes })
      // The image or the boxes changed while the copy was being burned (or the dialog is gone): it shows something the
      // user did not review, so it is discarded.
      if (!mountedRef.current || versionRef.current !== startedWith.version) return
      // The URL is made here, once, outside any state updater (an updater may run twice); the effect above revokes it.
      setCopy({ file, url: makeUrl(file), fileId: startedWith.fileId, rectsKey: startedWith.rectsKey })
      setConfirmed(false)
    } catch {
      if (mountedRef.current && versionRef.current === startedWith.version) {
        setPrepareError('تعذّر تجهيز النسخة النهائية من الصورة. جرّب صورة أخرى أو اختر تحسين النص فقط.')
      }
    } finally {
      if (mountedRef.current) setPreparing(false)
    }
  }, [limits.acceptedMimes, limits.maxImageBytes, preparing, rects, rectsKey, selectedFile, selectedId])

  // A copy only counts while it was made for exactly the current image and the current boxes.
  const copy = rawCopy && rawCopy.fileId === selectedId && rawCopy.rectsKey === rectsKey ? rawCopy : null

  /** What may be uploaded: the reviewed copy, and only once it is confirmed. */
  const sendable: RedactedFile | null = copy && confirmed ? copy.file : null

  return {
    selectedId,
    selectedFile,
    originalUrl,
    scan,
    size,
    unreadable,
    findings,
    uncovered,
    rects,
    copy,
    preparing,
    prepareError,
    confirmed,
    sendable,
    choose,
    setRects,
    coverFlagged,
    clearRects: () => setRects([]),
    prepare,
    setConfirmed,
  }
}

export type ImageGate = ReturnType<typeof useImageGate>
