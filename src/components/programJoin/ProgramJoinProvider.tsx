import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { STUDENT_SCOPE_REFRESH_EVENT } from '@/api/studentApi'
import { PROGRAM_JOIN_REFRESH_EVENT, fetchProgramJoinCards, type JoinCards } from '@/api/studentProgramJoinApi'
import { useAuth } from '@/contexts/AuthContext'
import ProgramJoinCenterCard from './ProgramJoinCenterCard'
import { JOIN_CARDS_REFRESH_MS } from './joinClock'
import { usePolledLoad } from './usePolledLoad'
import { ProgramJoinContext, type ProgramJoinContextValue } from './programJoinContext'

const REFRESH_EVENTS = [PROGRAM_JOIN_REFRESH_EVENT, STUDENT_SCOPE_REFRESH_EVENT] as const

/**
 * The dashboard shell's one source of «meetings you can join»: fetched for the signed-in account, kept fresh, and shared by the center
 * card (mounted here) and the sticky card on the learner pages. A failed refresh keeps the last good answer.
 */
export default function ProgramJoinProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const [state, setState] = useState<{ userId: number | string; cards: JoinCards; offsetMs: number } | null>(null)
  /** Request numbers: the latest started, and the latest whose answer is on screen. Only an answer older than that one is dropped. */
  const started = useRef(0)
  const applied = useRef(0)

  const load = useCallback(async () => {
    if (userId === null) return
    const mine = ++started.current
    try {
      const cards = await fetchProgramJoinCards()
      if (mine < applied.current) return
      applied.current = mine
      const serverMs = cards.serverNow ? Date.parse(cards.serverNow) : Number.NaN
      setState({ userId, cards, offsetMs: Number.isFinite(serverMs) ? serverMs - Date.now() : 0 })
    } catch (e) {
      // a newer answer is already shown: nothing to retry. Otherwise the last good answer stays and the poller retries.
      if (mine < applied.current) return
      throw e
    }
  }, [userId])

  usePolledLoad(load, { enabled: userId !== null, intervalMs: JOIN_CARDS_REFRESH_MS, events: REFRESH_EVENTS })
  const refresh = useCallback(() => {
    load().catch(() => {
      /* the poller tries again */
    })
  }, [load])

  // another account (sign-out/in, impersonation) never sees the previous one's cards
  const current = state !== null && state.userId === userId ? state : null
  const value = useMemo<ProgramJoinContextValue>(
    () => ({ cards: current?.cards ?? null, offsetMs: current?.offsetMs ?? 0, refresh }),
    [current, refresh],
  )

  return (
    <ProgramJoinContext.Provider value={value}>
      {children}
      {userId !== null && current ? <ProgramJoinCenterCard key={String(userId)} userId={userId} /> : null}
    </ProgramJoinContext.Provider>
  )
}
