import { normalizeDigits } from '@/components/aiDraft/privateData'

/** Reading what a workshop request proposes for its date / time (free text in the request). Pure functions. */

/** `YYYY-MM-DD` of a request date (it may carry a time part), or '' when it is not a calendar date. */
export function proposedDay(raw: string | null): string {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(normalizeDigits(String(raw ?? '').trim()))
  return m ? m[1]! : ''
}

export function formatProposedDate(raw: string | null): string {
  const day = proposedDay(raw)
  if (!day) return String(raw ?? '')
  const d = new Date(`${day}T12:00:00`)
  if (Number.isNaN(d.getTime())) return day
  return new Intl.DateTimeFormat('ar', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', numberingSystem: 'latn' }).format(d)
}

/** «م» / «مساءً» / pm, and «ص» / «صباحًا» / am (the matched marker only). */
const PM = /^(?:م|p)/i
const AM = /^(?:ص|a)/i

/**
 * The start (and end, when given) of a request's free-text time as `HH:mm`: «10:00 - 12:00», «10:00», «7:30 PM»,
 * «٧:٠٠ م»… A value that holds no clock time gives `{ start: null, end: null }` (the date alone is used).
 */
export function parseProposedTimeRange(raw: string | null): { start: string | null; end: string | null } {
  const text = normalizeDigits(String(raw ?? ''))
  const times: string[] = []
  for (const m of text.matchAll(/(\d{1,2})(?::|\.)(\d{2})\s*(م|مساءً|مساء|ص|صباحًا|صباحا|[ap]\.?m\.?)?|(\d{1,2})\s*(م|مساءً|مساء|ص|صباحًا|صباحا|[ap]\.?m\.?)(?![\p{L}])/giu)) {
    let h = Number(m[1] ?? m[4])
    const min = m[2] ? Number(m[2]) : 0
    const mer = (m[3] ?? m[5] ?? '').trim()
    if (mer && PM.test(mer) && h < 12) h += 12
    if (mer && AM.test(mer) && h === 12) h = 0
    if (h > 23 || min > 59) continue
    times.push(`${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`)
    if (times.length === 2) break
  }
  return { start: times[0] ?? null, end: times[1] ?? null }
}
