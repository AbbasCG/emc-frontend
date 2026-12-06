import { useCallback, useEffect, useRef, useState } from 'react'
import { getApiErrorMessage } from '@/api/apiErrors'
import { JOIN_ERROR_AR, ProgramJoinError, joinProgram } from '@/api/programJourneyApi'
import { markCenterCardShown } from '@/components/programJoin/joinCardShownStore'
import { useAuth } from '@/contexts/AuthContext'

export function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value)

    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

/** A tab opened synchronously inside the click, so the browser does not treat it as a popup. null when the browser refused. */
export function openBlankTab(): Window | null {
  const tab = window.open('about:blank', '_blank')
  try {
    if (tab) tab.opener = null
  } catch {
    /* cross-origin hardening is best-effort */
  }

  return tab
}

export function closeTab(tab: Window | null): void {
  try {
    tab?.close()
  } catch {
    /* already closed */
  }
}

export type JoinTarget = {
  slug: string
  /** The meeting in the address (`/sessions/:code/join`); null = the program-level join. */
  pathCode?: string | null
  /** The meeting the server named, sent in the body of a program-level join. */
  targetCode?: string | null
  /** The meeting being joined, when known: once joined, the dashboard's center card never pops up for it in this session. */
  occurrenceId?: number | null
}

/**
 * «انضم الآن», the one way every surface joins: the existing join POST, the meeting opened in a tab that was opened inside the click and
 * pointed at the meeting only once the server agreed. Repeat clicks while a join is in flight do nothing (the server also counts one row
 * per meeting). `before` lets a caller do its own step (e.g. register) inside the same click, between opening the tab and joining; it
 * returns false to stop (the tab is closed) and may throw.
 */
export function useProgramJoin(onJoined?: (openedInTab: boolean) => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ProgramJoinError | null>(null)
  /** Set only AFTER a join was granted and the browser refused to open the tab; never before a click. */
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null)
  const busyRef = useRef(false)
  const userId = useAuth().user?.id ?? null
  const onJoinedRef = useRef(onJoined)
  useEffect(() => {
    onJoinedRef.current = onJoined
  })

  const join = useCallback(async (target: JoinTarget, before?: (tab: Window | null) => Promise<boolean>): Promise<boolean> => {
    if (busyRef.current) return false
    busyRef.current = true
    setBusy(true)
    setError(null)
    setFallbackUrl(null)
    const tab = openBlankTab()
    try {
      if (before && !(await before(tab))) {
        closeTab(tab)
        return false
      }
      const url = await joinProgram(target.slug, target.pathCode ?? null, target.targetCode ?? null)
      if (!isHttpUrl(url)) throw new ProgramJoinError(JOIN_ERROR_AR.NO_LINK, { code: 'NO_LINK' })
      if (userId !== null && target.occurrenceId) markCenterCardShown(userId, [target.occurrenceId])
      const opened = Boolean(tab && !tab.closed)
      if (tab && opened) tab.location.href = url
      else setFallbackUrl(url)
      onJoinedRef.current?.(opened)

      return true
    } catch (e) {
      closeTab(tab)
      setError(e instanceof ProgramJoinError ? e : new ProgramJoinError(getApiErrorMessage(e)))

      return false
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [userId])

  return { busy, error, fallbackUrl, join, setError }
}
