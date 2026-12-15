import { normalizeDigits, normalizeSpacing } from '@/components/aiDraft/privateData'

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

/**
 * A morning / evening marker, only as a word of its own: «ص», «صباحًا», «الصباح», am / «م», «مساءً», «المساء», pm. The
 * guard after it means «من», «مع», «مساحة»… never read as «م» (PM), nor «صف» as «ص».
 */
const AM_WORD = String.raw`(?:الصباح|صباحًا|صباحاً|صباحا|صباح|ص|a\.?\s?m\.?)`
const PM_WORD = String.raw`(?:المساء|مساءً|مساءا|مساء|م|p\.?\s?m\.?)`
const NO_LETTER_AFTER = String.raw`(?![\p{L}\p{M}])`
const MARKER = String.raw`(?:\s*(?:(${AM_WORD})|(${PM_WORD}))${NO_LETTER_AFTER})?`
/** `H`, `H:mm` or `H.mm`, never a piece of a longer number, a date or a version (a start may be followed by «-»). */
const START_CLOCK = String.raw`(\d{1,2})(?:[:.](\d{2}))?(?!\d|[:.]\d)`
const END_CLOCK = String.raw`(\d{1,2})(?:[:.](\d{2}))?(?!\d|[:./-]\d)`
const RANGE_JOIN = String.raw`\s*(?:-|إلى|الى|حتى|لغاية|to|till|until)\s*`

/** «7 - 9 م», «من 7 إلى 9 مساءً», «10:00 - 12:00»: a start and an end (each may carry its own marker). */
const RANGE = new RegExp(String.raw`(?<![\d:./-])${START_CLOCK}${MARKER}${RANGE_JOIN}${END_CLOCK}${MARKER}`, 'iu')
/** A single clock time: `H:mm` (marker optional) or a bare hour WITH a marker («7 مساءً»). */
const SINGLE = new RegExp(String.raw`(?<![\d:./-])(?:(\d{1,2})[:.](\d{2})(?!\d|[:./-]\d)${MARKER}|(\d{1,2})(?!\d|[:./-]\d)\s*(?:(${AM_WORD})|(${PM_WORD}))${NO_LETTER_AFTER})`, 'giu')

type Meridiem = 'am' | 'pm' | null
type Clock = { h: number; min: number; mer: Meridiem }

const merOf = (am: string | undefined, pm: string | undefined): Meridiem => (am ? 'am' : pm ? 'pm' : null)

/** Minutes after midnight, or null when it is not a time of day. */
function minutesOf(c: Clock, mer: Meridiem = c.mer): number | null {
  if (c.min > 59) return null
  let h = c.h
  if (mer === 'pm' && h < 12) h += 12
  if (mer === 'am' && h === 12) h = 0
  if (h > 23) return null
  return h * 60 + c.min
}

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/**
 * Start and end from two clocks: a start without a marker takes the end's («7:00 - 9:00 م» = 19:00–21:00) when that
 * keeps it before the end («10:00 - 1:00 م» stays 10:00–13:00); an end that is still not after the start is dropped.
 */
function rangeOf(a: Clock, b: Clock | null): { start: string | null; end: string | null } {
  const end = b ? minutesOf(b) : null
  let start = minutesOf(a)
  if (start === null) return { start: null, end: null }
  if (a.mer === null && b?.mer && end !== null) {
    const carried = minutesOf(a, b.mer)
    if (carried !== null && carried < end) start = carried
  }
  return { start: hhmm(start), end: end !== null && end > start ? hhmm(end) : null }
}

/**
 * The start (and end, when given) of a request's free-text time as `HH:mm`: «10:00 - 12:00», «10:00», «7:30 PM»,
 * «٧:٠٠ م», «من 7 إلى 9 مساءً»… A value that holds no clock time gives `{ start: null, end: null }` (the date alone is
 * used); an end that is not after the start is left out (the start alone is filled).
 */
export function parseProposedTimeRange(raw: string | null): { start: string | null; end: string | null } {
  const text = normalizeSpacing(normalizeDigits(String(raw ?? '')))
  const r = RANGE.exec(text)
  if (r) {
    const a: Clock = { h: Number(r[1]), min: r[2] ? Number(r[2]) : 0, mer: merOf(r[3], r[4]) }
    const b: Clock = { h: Number(r[5]), min: r[6] ? Number(r[6]) : 0, mer: merOf(r[7], r[8]) }
    // both ends must be times of day (a bare «10 - 12» is read as hours)
    if (minutesOf(a) !== null && minutesOf(b) !== null) return rangeOf(a, b)
  }
  const clocks: Clock[] = []
  for (const m of text.matchAll(SINGLE)) {
    const c: Clock = m[1] !== undefined ? { h: Number(m[1]), min: Number(m[2]), mer: merOf(m[3], m[4]) } : { h: Number(m[5]), min: 0, mer: merOf(m[6], m[7]) }
    if (minutesOf(c) === null) continue
    clocks.push(c)
    if (clocks.length === 2) break
  }
  if (clocks.length === 0) return { start: null, end: null }
  return rangeOf(clocks[0]!, clocks[1] ?? null)
}
