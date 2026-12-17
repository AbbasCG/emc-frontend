import { useEffect, useState } from 'react'

/**
 * Asks a routed window to close (with its own busy / unsaved-input questions) each time `signal` CHANGES after mount.
 * The planner bumps the signal when browser Back left a window that still held unsaved input (see MarketingPlannerPage).
 */
export default function CloseRequest({ signal, requestClose }: { signal: number; requestClose: () => void }) {
  const [mountedWith] = useState(signal)
  useEffect(() => {
    if (signal !== mountedWith) requestClose()
    // requestClose changes with the window's state; only a new signal asks again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signal])

  return null
}
