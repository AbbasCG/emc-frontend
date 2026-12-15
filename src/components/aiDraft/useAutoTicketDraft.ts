import { useCallback, useEffect, useRef, useState } from 'react'
import type { AiDraftErrorCode, AiDraftTicketCategory, TicketDraft } from '@/api/aiDraftApi'
import { detectInText, maskContactData, type PrivateCategory } from './privateData'

/**
 * The automatic, TEXT-ONLY ticket suggestion inside the create form.
 *
 * Once the user has written enough of a description and stops typing (or leaves the field), ONE request is sent with
 * the description alone. It never carries an image: image analysis stays behind the explicit dialog (AiDraftButton →
 * AiDraftDialog with its preview / redaction / consent gate). The hook is driven by events (change, blur), not by
 * effects, so a programmatic change of the field (accepting a suggestion, resetting the form) never fires a request.
 *
 * Guarantees:
 *  - the same text (whitespace normalised) is never sent twice in a row;
 *  - editing while a request is on its way aborts it, and a reply for an older text is ignored;
 *  - a 429 pauses auto requests for the server's wait; a disabled / forbidden answer stops them for this form;
 *  - at most {@link AUTO_DRAFT_MAX_PER_MINUTE} auto requests a minute, leaving room under the server's 3/min limit
 *    for the manual dialog;
 *  - any failure is a quiet note: the form keeps working by hand;
 *  - a text with a likely email / phone number is NOT sent automatically: {@link contact} says so, and the user either
 *    edits the description or sends a cleaned COPY ({@link sendCleaned}); the description itself is never changed.
 */

/** Letters and digits only (spaces and punctuation do not count) before a suggestion is worth asking for. */
export const AUTO_DRAFT_MIN_CHARS = 40
/** Quiet time after the last keystroke before the request goes out. */
export const AUTO_DRAFT_DEBOUNCE_MS = 1500
/** Wait used when a 429 arrives without a `Retry-After`. */
export const AUTO_DRAFT_THROTTLE_FALLBACK_S = 60
/** Auto requests allowed in a rolling minute (the server allows 3; one is left for the manual dialog). */
export const AUTO_DRAFT_MAX_PER_MINUTE = 2

export const AUTO_DRAFT_NOTES = {
  throttled: 'توقّف الاقتراح التلقائي مؤقتًا لكثرة الطلبات، وسيعود بعد قليل. يمكنك متابعة الكتابة يدويًا.',
  unavailable: 'الاقتراح التلقائي غير متاح الآن، ويمكنك متابعة كتابة البلاغ يدويًا.',
  failed: 'تعذّر تحضير اقتراح تلقائي الآن، وما كتبته لم يتغيّر.',
} as const

/** Whitespace runs collapse to one space: re-indenting or adding a trailing newline is not a new text. */
export const normalizeDraftText = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** How many letters / digits the text holds (any script). */
export const meaningfulLength = (text: string): number => (text.match(/[\p{L}\p{N}]/gu) ?? []).length

export type AutoTicketSuggestion = {
  /** Unique per reply: the panel resets its «accepted» marks when it changes. */
  id: number
  draft: TicketDraft
  needsConfirmation: string[]
  /** Contact data was removed from what was sent (the cleaned copy here, or the server's own masking). */
  contactDataRemoved?: boolean
}

type Options = {
  /** Status says the feature is on AND this user may draft tickets. */
  enabled: boolean
  category: AiDraftTicketCategory
  /** Above the server's text limit nothing is sent automatically (the dialog explains the limit). */
  maxTextChars: number
}

type Inflight = { id: number; key: string; controller: AbortController }

const errorInfo = (err: unknown): { code: AiDraftErrorCode | string; retryAfter: number | null } => {
  const e = (typeof err === 'object' && err !== null ? err : {}) as { code?: unknown; retryAfter?: unknown }

  return {
    code: typeof e.code === 'string' ? e.code : 'unknown',
    retryAfter: typeof e.retryAfter === 'number' && e.retryAfter > 0 ? e.retryAfter : null,
  }
}

export function useAutoTicketDraft({ enabled, category, maxTextChars }: Options) {
  const [suggestion, setSuggestion] = useState<AutoTicketSuggestion | null>(null)
  const [pending, setPending] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  /** Categories (never values) of contact data found in the text that was about to be sent; null = nothing held back. */
  const [contact, setContact] = useState<PrivateCategory[] | null>(null)
  const contactRef = useRef<PrivateCategory[] | null>(null)
  const showContact = useCallback((found: PrivateCategory[] | null) => {
    contactRef.current = found
    setContact(found)
  }, [])

  const optionsRef = useRef<Options>({ enabled, category, maxTextChars })
  useEffect(() => {
    optionsRef.current = { enabled, category, maxTextChars }
  }, [enabled, category, maxTextChars])

  const textRef = useRef('')
  /** Key of the text last sent (or in flight); never re-sent while it stays the same. */
  const lastSentRef = useRef<string | null>(null)
  /** Key of the last request that actually finished (so an aborted text can be asked again). */
  const lastDoneRef = useRef<string | null>(null)
  const inflightRef = useRef<Inflight | null>(null)
  const seqRef = useRef(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pausedUntilRef = useRef(0)
  const stoppedRef = useRef(false)
  const sentAtRef = useRef<number[]>([])

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const abortInflight = useCallback(() => {
    const inflight = inflightRef.current
    if (!inflight) return
    inflight.controller.abort()
    inflightRef.current = null
    lastSentRef.current = lastDoneRef.current
    setPending(false)
  }, [])

  const send = useCallback((cleaned = false) => {
    clearTimer()
    const { enabled: on, category: cat, maxTextChars: max } = optionsRef.current
    if (!on || stoppedRef.current) return

    const raw = textRef.current
    const key = normalizeDraftText(raw)
    if (meaningfulLength(key) < AUTO_DRAFT_MIN_CHARS || raw.trim().length > max) return
    if (key === lastSentRef.current) return

    // a likely email / phone number: nothing leaves automatically; the user edits the text or sends a cleaned copy
    const found = detectInText(raw)
    if (found.length > 0 && !cleaned) {
      showContact(found)
      return
    }

    const now = Date.now()
    sentAtRef.current = sentAtRef.current.filter((t) => now - t < 60_000)
    if (now < pausedUntilRef.current || sentAtRef.current.length >= AUTO_DRAFT_MAX_PER_MINUTE) {
      // an explicit press is never dropped silently
      if (cleaned) setNote(AUTO_DRAFT_NOTES.throttled)
      return
    }
    showContact(null)
    const masked = found.length > 0
    const sentText = masked ? maskContactData(raw.trim()) : raw.trim()

    abortInflight()
    const id = ++seqRef.current
    const controller = new AbortController()
    inflightRef.current = { id, key, controller }
    lastSentRef.current = key
    sentAtRef.current.push(now)
    setPending(true)

    // Text only, by construction: the request object has no `image` key at all.
    void import('@/api/aiDraftApi')
      .then((api) => api.requestAiDraft('ticket', { text: sentText, category: cat }, controller.signal))
      .then(
        (result) => {
          if (inflightRef.current?.id !== id) return
          inflightRef.current = null
          setPending(false)
          lastDoneRef.current = key
          // A reply for a text the user has already changed is stale.
          if (normalizeDraftText(textRef.current) !== key || result.kind !== 'ticket') return
          setSuggestion({
            id,
            draft: result.draft as TicketDraft,
            needsConfirmation: result.needsConfirmation,
            ...(masked || result.contactDataRemoved ? { contactDataRemoved: true } : {}),
          })
          setNote(null)
        },
        (err: unknown) => {
          if (inflightRef.current?.id !== id) return
          inflightRef.current = null
          setPending(false)
          lastDoneRef.current = key
          const { code, retryAfter } = errorInfo(err)
          if (code === 'aborted') return
          if (code === 'ai_draft_throttled') {
            pausedUntilRef.current = Date.now() + (retryAfter ?? AUTO_DRAFT_THROTTLE_FALLBACK_S) * 1000
            setNote(AUTO_DRAFT_NOTES.throttled)
          } else if (code === 'ai_draft_disabled' || code === 'forbidden') {
            stoppedRef.current = true
            setNote(AUTO_DRAFT_NOTES.unavailable)
          } else {
            setNote(AUTO_DRAFT_NOTES.failed)
          }
        },
      )
  }, [abortInflight, clearTimer, showContact])

  /** The description field's onChange: restart the quiet timer; a different text cancels the request in flight. */
  const handleChange = useCallback(
    (text: string) => {
      textRef.current = text
      const key = normalizeDraftText(text)
      if (inflightRef.current && inflightRef.current.key !== key) abortInflight()
      clearTimer()
      if (key === '') {
        lastSentRef.current = null
        lastDoneRef.current = null
        setSuggestion(null)
        if (contactRef.current) showContact(null)
        return
      }
      // the alert follows the edits: it goes away as soon as the text no longer holds contact data
      if (contactRef.current) {
        const found = detectInText(text)
        showContact(found.length > 0 ? found : null)
      }
      if (!optionsRef.current.enabled || stoppedRef.current) return
      timerRef.current = setTimeout(() => send(), AUTO_DRAFT_DEBOUNCE_MS)
    },
    [abortInflight, clearTimer, send, showContact],
  )

  /** The description field's onBlur: ask now instead of waiting for the timer. */
  const handleBlur = useCallback(() => send(), [send])

  /** «استخدام نسخة بدون هذه البيانات»: send a copy with the matches replaced; the description stays as written. */
  const sendCleaned = useCallback(() => send(true), [send])

  /** The form wrote this text itself (an accepted suggestion): remember it so it is not sent back for a new draft. */
  const markApplied = useCallback(
    (text: string) => {
      clearTimer()
      abortInflight()
      textRef.current = text
      const key = normalizeDraftText(text)
      lastSentRef.current = key
      lastDoneRef.current = key
      if (contactRef.current) showContact(null)
    },
    [abortInflight, clearTimer, showContact],
  )

  const dismiss = useCallback(() => setSuggestion(null), [])

  /** The form was cleared (after a successful submit or «إعادة تعيين»). */
  const reset = useCallback(() => {
    clearTimer()
    abortInflight()
    textRef.current = ''
    lastSentRef.current = null
    lastDoneRef.current = null
    setSuggestion(null)
    setNote(null)
    showContact(null)
  }, [abortInflight, clearTimer, showContact])

  useEffect(
    () => () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current)
      inflightRef.current?.controller.abort()
    },
    [],
  )

  return { suggestion, pending, note, contact, handleChange, handleBlur, sendCleaned, markApplied, dismiss, reset }
}
