import { useCallback, useEffect, useRef, useState } from 'react'
import { useMusaedAdapter } from './adapterContext'
import { createMockAdapter } from './mockAdapter'
import { MUSAED_HISTORY_LIMIT, MUSAED_REFUSAL_TEXT } from './musaedConfig'
import type { MusaedAskRequest, MusaedHistoryTurn, MusaedReply, MusaedSectionKey } from './types'

/**
 * Conversation state of «مساعد». Memory only: nothing is written to localStorage/sessionStorage, and the conversation ends
 * with the dashboard (or «محادثة جديدة»).
 */

export type MusaedChatEntry =
  | { id: string; role: 'user'; text: string }
  | { id: string; role: 'assistant'; reply: MusaedReply; section: MusaedSectionKey }
  /**
   * The question got no outcome: a connection failure, or the user closed the panel / cancelled while waiting.
   * Only the LAST entry is retryable; «إعادة المحاولة» re-sends exactly `request`.
   */
  | { id: string; role: 'error'; reason: 'connection' | 'cancelled'; request: MusaedAskRequest }

/** idle → sending (user bubble shown, field locked) → waiting (typing indicator) → idle. */
export type MusaedChatStatus = 'idle' | 'sending' | 'waiting'

export interface MusaedChat {
  entries: MusaedChatEntry[]
  status: MusaedChatStatus
  busy: boolean
  /** Returns false when nothing was sent (empty text, or a question is already in flight). */
  send: (text: string) => boolean
  /** Re-sends the question of the LAST entry when it is an error; anything else is ignored. */
  retry: (errorId: string) => void
  /** Stops the question in flight; it stays on screen as a retryable «أُلغي الطلب». No-op when idle. */
  cancel: () => void
  reset: () => void
}

/** The text a reply contributes to the history. A refusal contributes the uniform text, never anything else. */
function replyText(reply: MusaedReply): string {
  return reply.kind === 'refused' ? MUSAED_REFUSAL_TEXT : reply.text
}

/**
 * The last ≤ MUSAED_HISTORY_LIMIT messages, text only. A question enters the history only together with its answer:
 * failed, cancelled or unanswered questions never travel.
 */
export function buildHistory(entries: readonly MusaedChatEntry[]): MusaedHistoryTurn[] {
  const turns: MusaedHistoryTurn[] = []
  entries.forEach((entry, i) => {
    if (entry.role === 'user') {
      if (entries[i + 1]?.role === 'assistant') turns.push({ role: 'user', text: entry.text })
    } else if (entry.role === 'assistant') {
      turns.push({ role: 'assistant', text: replyText(entry.reply) })
    }
  })
  return turns.slice(-MUSAED_HISTORY_LIMIT)
}

interface InFlight {
  controller: AbortController
  request: MusaedAskRequest
}

export function useMusaedChat(section: MusaedSectionKey): MusaedChat {
  const { adapter: provided, typingDelayMs } = useMusaedAdapter()
  // No provider: a local mock owned by THIS mount, so nothing (e.g. the «انقطاع» retry memory) outlives the session.
  const [ownAdapter] = useState(createMockAdapter)
  const adapter = provided ?? ownAdapter
  const [entries, setEntries] = useState<MusaedChatEntry[]>([])
  const [status, setStatus] = useState<MusaedChatStatus>('idle')
  const inFlightRef = useRef<InFlight | null>(null)
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const idRef = useRef(0)

  const nextId = useCallback((prefix: string) => {
    idRef.current += 1
    return `${prefix}-${idRef.current}`
  }, [])

  /** Aborts the question in flight (if any) and returns it. */
  const stopInFlight = useCallback((): InFlight | null => {
    const current = inFlightRef.current
    current?.controller.abort()
    inFlightRef.current = null
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current)
    typingTimerRef.current = null
    return current
  }, [])

  useEffect(() => () => void stopInFlight(), [stopInFlight])

  const dispatch = useCallback(
    (request: MusaedAskRequest) => {
      const controller = new AbortController()
      inFlightRef.current = { controller, request }
      setStatus('sending')
      typingTimerRef.current = setTimeout(() => {
        setStatus((s) => (s === 'sending' ? 'waiting' : s))
      }, typingDelayMs)

      const finish = () => {
        if (inFlightRef.current?.controller !== controller) return
        inFlightRef.current = null
        if (typingTimerRef.current) clearTimeout(typingTimerRef.current)
        typingTimerRef.current = null
        setStatus('idle')
      }

      // Promise.resolve().then(): a synchronous throw inside ask() becomes a rejection, so the in-flight slot is always freed.
      Promise.resolve()
        .then(() => adapter.ask(request, { signal: controller.signal }))
        .then((reply) => {
          if (controller.signal.aborted) return
          setEntries((prev) => [...prev, { id: nextId('a'), role: 'assistant', reply, section: request.section }])
          finish()
        })
        .catch(() => {
          // Silent only when WE aborted (cancel / reset / unmount). Anything else — MusaedConnectionError, an unexpected
          // error, even an AbortError we did not cause — is shown as a connection failure, never as raw text.
          if (controller.signal.aborted) return
          setEntries((prev) => [...prev, { id: nextId('e'), role: 'error', reason: 'connection', request }])
          finish()
        })
    },
    [adapter, nextId, typingDelayMs],
  )

  const send = useCallback(
    (text: string) => {
      const message = text.trim()
      if (!message || inFlightRef.current) return false
      const request: MusaedAskRequest = { message, section, history: buildHistory(entries) }
      setEntries((prev) => [...prev, { id: nextId('u'), role: 'user', text: message }])
      dispatch(request)
      return true
    },
    [dispatch, entries, nextId, section],
  )

  const retry = useCallback(
    (errorId: string) => {
      if (inFlightRef.current) return
      const last = entries[entries.length - 1]
      if (!last || last.role !== 'error' || last.id !== errorId) return
      setEntries((prev) => prev.filter((e) => e.id !== errorId))
      dispatch(last.request)
    },
    [dispatch, entries],
  )

  const cancel = useCallback(() => {
    const stopped = stopInFlight()
    if (!stopped) return
    setEntries((prev) => [...prev, { id: nextId('e'), role: 'error', reason: 'cancelled', request: stopped.request }])
    setStatus('idle')
  }, [nextId, stopInFlight])

  const reset = useCallback(() => {
    stopInFlight()
    setEntries([])
    setStatus('idle')
  }, [stopInFlight])

  return { entries, status, busy: status !== 'idle', send, retry, cancel, reset }
}
