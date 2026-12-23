import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { AnimatePresence } from 'framer-motion'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { MusaedLauncher } from './MusaedLauncher'
import { MusaedPanel } from './MusaedPanel'
import { sectionForPath } from './sections'
import { useMusaedChat } from './useMusaedChat'

/** Same breakpoint as Tailwind `lg`: from here the panel is a non-modal card beside the page. */
const DESKTOP_QUERY = '(min-width: 1024px)'

/**
 * «مساعد»: the launcher + its panel. Rendered by DashboardLayout only for an eligible session (useMusaedEligibility).
 * The panel starts closed; the conversation lives in memory for as long as the dashboard is mounted.
 */
export function MusaedAssistant() {
  const location = useLocation()
  const section = sectionForPath(location.pathname)
  const chat = useMusaedChat(section)
  const isDesktop = useMediaQuery(DESKTOP_QUERY, true)
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const launcherRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)

  // closing returns focus to the launcher (it is interactive again by the time this runs)
  useEffect(() => {
    if (wasOpen.current && !open) launcherRef.current?.focus({ preventScroll: true })
    wasOpen.current = open
  }, [open])

  const { cancel } = chat
  // closing while waiting cancels the question: it stays on screen as a retryable «أُلغي الطلب», never half-answered
  const close = useCallback(() => {
    cancel()
    setOpen(false)
  }, [cancel])

  return (
    <>
      <MusaedLauncher ref={launcherRef} expanded={open} controlsId={panelId} onActivate={() => setOpen(true)} />
      <AnimatePresence>
        {open && <MusaedPanel key="musaed-panel" id={panelId} isDesktop={isDesktop} chat={chat} section={section} onClose={close} />}
      </AnimatePresence>
    </>
  )
}
