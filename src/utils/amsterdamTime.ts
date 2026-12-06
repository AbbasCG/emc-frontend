// ── Shared Amsterdam timezone formatter ──────────────────────────────────────
// Canonical low-level formatter for any screen that must render the EXACT same
// wall-clock time regardless of viewer role (student/instructor/admin) — e.g.
// placement-test oral interview bookings. Backend always returns UTC-offset
// ISO 8601 strings; this module is the single place that converts them to
// Europe/Amsterdam local time for display. Do not slice ISO strings by hand
// (e.g. `iso.slice(11, 16)`) — that reads raw UTC digits and reintroduces the
// exact timezone-mismatch bug this file exists to prevent.

export const AMSTERDAM_TIME_ZONE = 'Europe/Amsterdam'

const dmyFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: AMSTERDAM_TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric',
})
const hm24Fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: AMSTERDAM_TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false,
})
const arLongFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
  timeZone: AMSTERDAM_TIME_ZONE, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
})

function parse(value: string | Date | null | undefined): Date | null {
  if (!value) return null
  const d = value instanceof Date ? value : new Date(value)
  return isNaN(d.getTime()) ? null : d
}

/** ISO datetime → "الخميس، 16 يوليو 2026 — 14:30" (Amsterdam local, 24h). */
export function formatAmsterdamDateTime(value: string | Date | null | undefined, locale: 'ar' | 'en' = 'ar'): string {
  const d = parse(value)
  if (!d) return '—'
  if (locale === 'ar') return `${arLongFmt.format(d)} — ${hm24Fmt.format(d)}`
  return `${dmyFmt.format(d)} ${hm24Fmt.format(d)}`
}

/** ISO datetime → "الخميس، 16 يوليو 2026" (Amsterdam local date only). */
export function formatAmsterdamDate(value: string | Date | null | undefined): string {
  const d = parse(value)
  return d ? arLongFmt.format(d) : '—'
}

/** ISO datetime → "21/07/2026" (Amsterdam local, DD/MM/YYYY — matches admin/instructor date convention). */
export function formatAmsterdamDMY(value: string | Date | null | undefined): string {
  const d = parse(value)
  return d ? dmyFmt.format(d) : '—'
}

/** ISO datetime → "14:30" (Amsterdam local, 24h). */
export function formatAmsterdamTime24(value: string | Date | null | undefined): string {
  const d = parse(value)
  return d ? hm24Fmt.format(d) : ''
}

/** Two ISO datetimes → "14:30–15:00" (Amsterdam local, 24h). */
export function formatAmsterdamTimeRange(
  startValue: string | Date | null | undefined,
  endValue: string | Date | null | undefined,
): string {
  const start = formatAmsterdamTime24(startValue)
  if (!start) return '—'
  const end = formatAmsterdamTime24(endValue)
  return end ? `${start}–${end}` : start
}

/**
 * Formats an already-wall-clock "YYYY-MM-DD" date string as "DD/MM/YYYY" via
 * pure string splitting — no `Date` object, no timezone conversion.
 *
 * Use this (not `formatAmsterdamDMY`) for values like `LmsSession.date` that
 * the backend already returns as Europe/Amsterdam wall-clock values with no
 * UTC offset. Feeding a naive "2026-08-05T10:00:00" string into `new Date()`
 * has the runtime parse it as local time in whatever timezone the browser/
 * test environment happens to be in, then `Intl`'s `timeZone: 'Europe/
 * Amsterdam'` option re-converts it — a double conversion that silently
 * drifts the displayed time whenever the runtime's local zone isn't
 * Amsterdam. `formatAmsterdamDMY`/`formatAmsterdamTime24` remain correct for
 * genuine UTC-offset ISO instants (e.g. oral-assessment booking times) —
 * this pair is only for the session wall-clock fields.
 */
export function formatWallClockDMY(value: string | null | undefined): string {
  if (!value) return '—'
  const datePart = value.slice(0, 10)
  const m = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '—'
}

/**
 * Wall-clock time string → "HH:MM" — no Date parsing, no timezone
 * conversion. The backend already returns 24-hour wall-clock values.
 * Accepts a bare time ("20:00", "20:00:00") or a naive datetime with the
 * time embedded ("2026-07-23 20:00:00", "2026-07-23T20:00:00") — the time
 * portion is extracted by string matching only, never passed through
 * `new Date(...)`.
 */
export function formatWallClockTime24(value: string | null | undefined): string {
  if (!value) return '—'
  const embedded = value.match(/(?:T|\s)(\d{2}):(\d{2})(?::\d{2})?$/)
  if (embedded) return `${embedded[1]}:${embedded[2]}`
  const bare = value.match(/^(\d{2}):(\d{2})/)
  return bare ? `${bare[1]}:${bare[2]}` : value
}

// ── Amsterdam wall clock ⇄ UTC instant (for inputs that ask for a Dutch date and time) ──────────────────────────────────────────

const wallPartsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: AMSTERDAM_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

function wallParts(d: Date): { y: number; mo: number; d: number; h: number; mi: number; s: number } {
  const parts = wallPartsFmt.formatToParts(d)
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0')

  return { y: get('year'), mo: get('month'), d: get('day'), h: get('hour') % 24, mi: get('minute'), s: get('second') }
}

/** Milliseconds Amsterdam is ahead of UTC at that instant (+3600000 in winter, +7200000 in summer). */
function amsterdamOffsetMs(at: Date): number {
  const p = wallParts(at)

  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - Math.floor(at.getTime() / 1000) * 1000
}

/** ISO instant → its Amsterdam wall clock `{ date: 'YYYY-MM-DD', time: 'HH:mm' }`, for prefilling a date + time input. Null when unreadable. */
export function amsterdamWallClockParts(value: string | Date | null | undefined): { date: string; time: string } | null {
  const d = parse(value)
  if (!d) return null
  const p = wallParts(d)
  const two = (n: number) => String(n).padStart(2, '0')

  return { date: `${p.y}-${two(p.mo)}-${two(p.d)}`, time: `${two(p.h)}:${two(p.mi)}` }
}

/**
 * Amsterdam wall time `'YYYY-MM-DDTHH:mm'` → the UTC instant it names. Null when malformed or when the time does not exist that day
 * (the hour skipped when the clocks go forward). An hour that happens twice (clocks go back) resolves to its first occurrence.
 */
export function amsterdamWallClockToUtc(local: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local ?? '')
  if (!m) return null
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number]
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null
  const asUtc = Date.UTC(y, mo - 1, d, h, mi)
  // try the earlier offset first so a repeated hour resolves to its first occurrence
  for (const offset of [amsterdamOffsetMs(new Date(asUtc - 2 * 3600000)), amsterdamOffsetMs(new Date(asUtc + 2 * 3600000))].sort((a, b) => b - a)) {
    const candidate = new Date(asUtc - offset)
    const back = amsterdamWallClockParts(candidate)
    if (back && `${back.date}T${back.time}` === local) return candidate
  }

  return null
}
