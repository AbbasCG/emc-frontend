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

/**
 * The one label of every register / enrol / checkout button of an ENDED program (cards, detail pages, enrolment cards, checkout):
 * the server refuses any new registration once the program is over (422 `program_ended`), whatever registration_open says. The
 * status badge («منتهية» / «الورشة منتهية») stays where it is; only the button says this and is disabled. Pages translated with
 * i18n read `programRegistration.endedClosed` (the same Arabic text in ar.json).
 */
export const PROGRAM_ENDED_REGISTRATION_LABEL_AR = 'التسجيل مغلق — انتهى البرنامج'

/** The server's code when a registration / checkout is refused because the program has ended. */
export const PROGRAM_ENDED_ERROR_CODE = 'program_ended'

type ErrorWithResponse = { response?: { status?: number; data?: unknown } }

/**
 * The server refused the registration because the program has ended (422 `program_ended`, e.g. the page stayed open across the
 * end time): its Arabic message (message_ar, then message), or the closed label; null for any other error.
 */
export function programEndedErrorMessage(err: unknown): string | null {
  if (!err || typeof err !== 'object') return null
  const res = (err as ErrorWithResponse).response
  if (!res || res.status !== 422) return null
  const data = res.data
  if (!data || typeof data !== 'object') return null
  const body = data as { code?: unknown; error_code?: unknown; message?: unknown; message_ar?: unknown }
  if (body.code !== PROGRAM_ENDED_ERROR_CODE && body.error_code !== PROGRAM_ENDED_ERROR_CODE) return null
  for (const m of [body.message_ar, body.message]) {
    if (typeof m === 'string' && m.trim() !== '') return m.trim()
  }
  return PROGRAM_ENDED_REGISTRATION_LABEL_AR
}

/** What a program is, for the words that name it ended: a workshop, a course, or a learning path. */
export type ProgramEndedKind = 'workshop' | 'course' | 'path'

/**
 * «انتهت الورشة» / «انتهت الدورة» / «انتهى المسار»: the ended wording shown to an enrolled learner and on ended status chips. A visitor's
 * register button keeps PROGRAM_ENDED_REGISTRATION_LABEL_AR. Pages translated with i18n read `programRegistration.ended.{kind}`.
 */
export const PROGRAM_ENDED_LABEL_AR: Readonly<Record<ProgramEndedKind, string>> = {
  workshop: 'انتهت الورشة',
  course: 'انتهت الدورة',
  path: 'انتهى المسار',
}
