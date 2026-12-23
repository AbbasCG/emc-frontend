/**
 * «مساعد» — the adapter contract.
 *
 * Phase 1 ships a local mock adapter only (mockAdapter.ts). Phase 2's real adapter implements this exact interface, and the
 * backend design note is written against these names: change them only together with that note.
 */

/** Derived from the current dashboard route (sections.ts), e.g. 'marketing' | 'tasks' | 'finance' | 'hr' | 'general'. */
export type MusaedSectionKey = string

export interface MusaedHistoryTurn {
  role: 'user' | 'assistant'
  text: string
}

export interface MusaedAskRequest {
  message: string
  section: MusaedSectionKey
  /** The last ≤ MUSAED_HISTORY_LIMIT turns, text only, oldest first. Nothing else about the page or the user travels. */
  history: MusaedHistoryTurn[]
}

export interface MusaedSource {
  id: string
  title: string
  section?: string
  /** Built server-side in phase 2. Always null in phase 1: sources render as non-navigating example chips. */
  href?: string | null
}

export type MusaedReply =
  | { kind: 'answer'; text: string; sources: MusaedSource[]; synthetic: boolean; requestId: string }
  | { kind: 'no_answer'; text: string; synthetic: boolean; requestId: string }
  /** No text on purpose: the UI always renders the uniform refusal from musaedConfig, whatever a server would send. */
  | { kind: 'refused'; synthetic: boolean; requestId: string }

export interface MusaedAdapter {
  /** Throws MusaedConnectionError on a network failure; rejects with an AbortError when `signal` aborts. */
  ask(req: MusaedAskRequest, opts: { signal: AbortSignal }): Promise<MusaedReply>
}

/** The one error an adapter throws for "could not reach the assistant": the UI offers «إعادة المحاولة» for it. */
export class MusaedConnectionError extends Error {
  constructor(message = 'Musaed connection failed') {
    super(message)
    this.name = 'MusaedConnectionError'
  }
}

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException ? err.name === 'AbortError' : err instanceof Error && err.name === 'AbortError'
}
