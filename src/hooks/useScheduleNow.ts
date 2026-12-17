import { createContext, createElement, useContext, type ReactNode } from 'react'
import { useNow } from '@/hooks/useNow'
import { SCHEDULE_CLOCK_TICK_MS } from '@/utils/programSchedule'

/** The one schedule clock of the app (ms), or null outside the provider. */
const ScheduleClockContext = createContext<number | null>(null)

/**
 * Mounted once at the app root: ONE clock (one interval, re-read every 30 s) for every badge, tab, counter and order on the page, so a
 * page left open turns a workshop live at its start and ended at its end without a reload, and its cards never disagree.
 */
export function ScheduleClockProvider({ children }: { children?: ReactNode }) {
  const now = useNow(SCHEDULE_CLOCK_TICK_MS)
  return createElement(ScheduleClockContext.Provider, { value: now }, children)
}

/**
 * The clock program statuses are evaluated against (resolveProgramSchedule): the app's shared clock; outside the provider (an isolated
 * test render) a clock of its own with the same 30 s tick.
 */
export function useScheduleNow(): number {
  const shared = useContext(ScheduleClockContext)
  const own = useNow(shared == null ? SCHEDULE_CLOCK_TICK_MS : undefined)
  return shared ?? own
}
