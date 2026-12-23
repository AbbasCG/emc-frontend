import { useMemo, type ReactNode } from 'react'
import { MusaedAdapterContext } from './adapterContext'
import { MUSAED_TYPING_DELAY_MS } from './musaedConfig'
import type { MusaedAdapter } from './types'

/** Swaps the adapter «مساعد» talks to (tests: a mock with no delay; phase 2: the real one). */
export function MusaedAdapterProvider({
  adapter,
  typingDelayMs = MUSAED_TYPING_DELAY_MS,
  children,
}: {
  adapter: MusaedAdapter
  typingDelayMs?: number
  children: ReactNode
}) {
  const value = useMemo(() => ({ adapter, typingDelayMs }), [adapter, typingDelayMs])
  return <MusaedAdapterContext.Provider value={value}>{children}</MusaedAdapterContext.Provider>
}
