import type { ProgramScheduleStatus } from '@/utils/programSchedule'

/**
 * Whether the register button of a program is open — the ONE rule of the cards and detail pages (/courses, /programs, /workshops,
 * the home page, the course and workshop pages):
 *   closed when the program has ENDED (its schedule status), when the server closed its registration, or when no seat is left.
 * The status never depends on registration (a coming program with closed registration is still «قادمة»), and the join button of an
 * enrolled learner («انضم الآن») follows the join window, not this.
 */
export type RegistrationClosedReason = 'ended' | 'closed' | 'full'

/** The server's registration word: false / 0 / '0' / 'false' = closed; anything else (true, absent) = open. */
export function isRegistrationFlagOpen(value: unknown): boolean {
  if (value === false || value === 0) return false
  if (typeof value === 'string') {
    const s = value.trim().toLowerCase()
    if (s === '0' || s === 'false') return false
  }
  return true
}

export function programRegistrationClosedReason(input: {
  /** The schedule status, or a plain «ended» answer. */
  status?: ProgramScheduleStatus | null
  ended?: boolean
  /** registration_open (programs) / enrollment_open (paths) as sent. */
  registrationOpen: unknown
  seatsFull?: boolean
}): RegistrationClosedReason | null {
  if (input.ended === true || input.status === 'ended') return 'ended'
  if (!isRegistrationFlagOpen(input.registrationOpen)) return 'closed'
  if (input.seatsFull) return 'full'
  return null
}

export function isProgramRegistrationClosed(input: Parameters<typeof programRegistrationClosedReason>[0]): boolean {
  return programRegistrationClosedReason(input) != null
}
