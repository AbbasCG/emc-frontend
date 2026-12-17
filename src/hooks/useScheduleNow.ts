import { useNow } from '@/hooks/useNow'
import { SCHEDULE_CLOCK_TICK_MS } from '@/utils/programSchedule'

/**
 * The clock program statuses are evaluated against (resolveProgramSchedule): re-read every 30 s, so a page left open turns a
 * workshop live at its start and ended at its end without a reload.
 */
export function useScheduleNow(): number {
  return useNow(SCHEDULE_CLOCK_TICK_MS)
}
