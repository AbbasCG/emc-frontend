import { createContext, useContext } from 'react'
import { MUSAED_TYPING_DELAY_MS } from './musaedConfig'
import type { MusaedAdapter } from './types'

export interface MusaedAdapterContextValue {
  /** null = no provider: useMusaedChat then uses a local mock adapter owned by its own mount. */
  adapter: MusaedAdapter | null
  /** How long a question stays "sending" before the typing indicator shows. */
  typingDelayMs: number
}

/**
 * Phase 1 default: no adapter here, so every «مساعد» mount creates its own local mock (no network, no state shared across
 * sessions). Tests and phase 2 swap it with <MusaedAdapterProvider adapter={…}>.
 */
export const MusaedAdapterContext = createContext<MusaedAdapterContextValue>({
  adapter: null,
  typingDelayMs: MUSAED_TYPING_DELAY_MS,
})

export function useMusaedAdapter(): MusaedAdapterContextValue {
  return useContext(MusaedAdapterContext)
}
