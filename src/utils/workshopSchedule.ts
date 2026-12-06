/**
 * Pure wall-clock time math for one-session programs (workshops).
 *
 * Everything here works on `HH:mm` strings (24h) and whole minutes since midnight: no Date objects, no
 * timezone conversion. A workshop ends the same day it starts, so an end that would reach 24:00 or later
 * is reported as an overflow and is never wrapped to the next day.
 */

export const MINUTES_PER_DAY = 24 * 60

export const WORKSHOP_SAME_DAY_HINT = 'ورشة اليوم الواحد: تنتهي في اليوم نفسه'
export const WORKSHOP_END_SAME_DAY_MESSAGE = 'وقت انتهاء الورشة يجب أن يكون في نفس يوم البداية'
export const WORKSHOP_END_AFTER_START_MESSAGE = 'وقت انتهاء الورشة يجب أن يكون بعد وقت البداية'

/** `HH:mm` (or `HH:mm:ss`) to minutes since midnight; null for empty / malformed / out-of-range values. */
export function parseTimeToMinutes(raw: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(raw ?? '').trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return h * 60 + min
}

/** Minutes since midnight to `HH:mm`; null outside 00:00–23:59 (never wraps). */
export function formatMinutesAsTime(total: number): string | null {
  if (!Number.isInteger(total) || total < 0 || total >= MINUTES_PER_DAY) return null
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

export type AddMinutesResult = { time: string; overflow: false } | { time: null; overflow: true }

/**
 * `start + minutes` as `HH:mm`. When the result would be 24:00 or later the end is on another day:
 * `{ time: null, overflow: true }` is returned instead of a wrapped value. null when either input is unusable.
 */
export function addMinutesToTime(start: string, minutes: number | null | undefined): AddMinutesResult | null {
  const from = parseTimeToMinutes(start)
  if (from == null || minutes == null || !Number.isInteger(minutes) || minutes <= 0) return null
  const end = from + minutes
  if (end >= MINUTES_PER_DAY) return { time: null, overflow: true }
  return { time: formatMinutesAsTime(end) as string, overflow: false }
}

/** Whole minutes from `start` to `end` on the same day; null when either is missing or end is not after start. */
export function durationBetween(start: string | null | undefined, end: string | null | undefined): number | null {
  const a = parseTimeToMinutes(start)
  const b = parseTimeToMinutes(end)
  if (a == null || b == null || b <= a) return null
  return b - a
}

export function splitDuration(total: number | null | undefined): { hours: number; minutes: number } {
  const t = total != null && Number.isFinite(total) && total > 0 ? Math.floor(total) : 0
  return { hours: Math.floor(t / 60), minutes: t % 60 }
}

export function joinDuration(hours: number, minutes: number): number | null {
  const total = Math.max(0, Math.floor(hours) || 0) * 60 + Math.max(0, Math.floor(minutes) || 0)
  return total > 0 ? total : null
}

/**
 * The inline message for the end-time field of a workshop, or null when the times are fine:
 * start + duration reaching 24:00 wins over the plain «end is not after start» check.
 */
export function workshopEndTimeError(
  start: string | null | undefined,
  end: string | null | undefined,
  durationMinutes: number | null | undefined,
): string | null {
  const from = parseTimeToMinutes(start)
  // an end time with no start time cannot be placed after anything
  if (from == null) return parseTimeToMinutes(end) != null ? WORKSHOP_END_AFTER_START_MESSAGE : null
  if (durationMinutes != null && durationMinutes > 0 && from + durationMinutes >= MINUTES_PER_DAY) {
    return WORKSHOP_END_SAME_DAY_MESSAGE
  }
  const to = parseTimeToMinutes(end)
  if (to != null && to <= from) return WORKSHOP_END_AFTER_START_MESSAGE
  return null
}
