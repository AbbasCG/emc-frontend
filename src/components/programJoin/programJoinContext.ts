import { createContext, useContext } from 'react'
import type { JoinCards } from '@/api/studentProgramJoinApi'

export type ProgramJoinContextValue = {
  /** null until the first answer (or when there is no signed-in user / no provider). */
  cards: JoinCards | null
  /** Server clock minus browser clock at the last answer, in ms. */
  offsetMs: number
  /** Fetch the cards again now (after a registration, a refused join…). */
  refresh: () => void
}

const NOOP = () => {}

export const ProgramJoinContext = createContext<ProgramJoinContextValue>({ cards: null, offsetMs: 0, refresh: NOOP })

/** Outside the dashboard shell (no provider) this is an empty, inert value: the join surfaces then render nothing. */
export function useProgramJoinCards(): ProgramJoinContextValue {
  return useContext(ProgramJoinContext)
}

/** sessionStorage key: this account has already been shown the center card for this meeting in this browser session. */
export function centerCardShownKey(userId: number | string, occurrenceId: number): string {
  return `emc:join-card-shown:${userId}:${occurrenceId}`
}

/** sessionStorage key: this account's view of this suggestion was already reported in this browser session. */
export function suggestionSeenKey(userId: number | string, courseId: number): string {
  return `emc:suggestion-seen:${userId}:${courseId}`
}

export function sessionFlag(key: string): boolean {
  try {
    return sessionStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

export function setSessionFlag(key: string): void {
  try {
    sessionStorage.setItem(key, '1')
  } catch {
    /* storage unavailable: at worst the card shows again */
  }
}
