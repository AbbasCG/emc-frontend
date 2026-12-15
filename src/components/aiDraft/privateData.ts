/**
 * Local detection of likely private data. Pure functions, no network, no storage.
 *
 * What leaves this module is only a CATEGORY and a BOX: the matched text is used inside one call to find which
 * words it spans and is never returned, stored, logged or put into a message. That is deliberate: the alerts the
 * user reads say «رصدنا بريدًا إلكترونيًا» and point at a region; they never repeat the value.
 *
 * These are heuristics for a safety net, not a guarantee: the user is always told to review the image herself.
 */

export type PrivateCategory = 'email' | 'phone' | 'national_id' | 'card' | 'iban'

export type Box = { x0: number; y0: number; x1: number; y1: number }

/** A word the OCR engine read, with where it sits in the image (natural pixels). */
export type OcrWord = { text: string; bbox: Box }
export type OcrLine = { words: OcrWord[] }

/** A region that likely holds private data. No value, ever. */
export type PrivateFinding = { category: PrivateCategory; box: Box }

export const PRIVATE_CATEGORIES: readonly PrivateCategory[] = ['email', 'phone', 'national_id', 'card', 'iban']

/** Arabic-Indic (٠-٩) and Eastern Arabic-Indic (۰-۹) digits to ASCII; one char in, one char out so offsets survive. */
export function normalizeDigits(input: string): string {
  return input.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
}

/** No-break / figure / narrow no-break spaces to a plain space, en / em dashes to «-»; one char in, one char out. */
export function normalizeSpacing(input: string): string {
  return input.replace(/[\u00A0\u2007\u202F]/g, ' ').replace(/[\u2013\u2014]/g, '-')
}

/** What every matcher reads: ASCII digits, plain spaces and dashes (offsets unchanged). */
const forMatching = (input: string): string => normalizeDigits(normalizeSpacing(input))

/** Luhn checksum over a digit string (payment cards). */
export function luhnValid(digits: string): boolean {
  if (!/^\d{12,19}$/.test(digits)) return false
  let sum = 0
  let double = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48
    if (double) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
    double = !double
  }

  return sum % 10 === 0
}

type Hit = { category: PrivateCategory; start: number; end: number }

// start only at the beginning of a token, so a long run without "@" is scanned once (linear) instead of once per position
const EMAIL = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+[ \t]?@[ \t]?[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g
const IBAN = /(?<![A-Za-z0-9])[A-Z]{2}\d{2}(?: ?[A-Z0-9]{3,4}){3,8}(?![A-Za-z0-9])/g
const EMIRATES_ID = /(?<!\d)784[- ]?\d{4}[- ]?\d{7}[- ]?\d(?!\d)/g
const CARD = /(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)/g
// 10 digits starting 1/2 (Saudi national ID / iqama) and 14 digits starting 2/3 (Egyptian national ID).
const NATIONAL_ID = /(?<!\d)(?:[12]\d{9}|[23]\d{13})(?!\d)/g
// Phone shapes, the same rules (and order) as the server. Matching runs on ASCII digits (normalizeDigits), so `\d` here
// stands for the server's [0-9٠-٩۰-۹]. «notAfterDigit» = (?<![\d+]); «notAfterTime» = (?<!\d[:.,]): a number right after
// «18:» / «150.» / «1,» is the tail of a time or an amount («18:00 12345678», «150.00 500 600 700»), never a phone.
// 2. international: + / 00 prefix (a «00» right after «:», «.» or «,» is not a prefix); 8–15 digits.
const PHONE_INTL = /(?<![\d+])(?:\+|(?<![:.,])00)[ ]?\(?\d{1,3}\)?(?:[ .-]?\d{1,4}){2,5}(?!\d)/g
// 3. a bracketed area code, «(050) 123 4567»; 9–11 digits.
const PHONE_BRACKETED = /(?<![\d+])\(0\d{1,3}\)[ .-]?\d{3}[ .-]?\d{3,4}(?!\d)/g
// 4. local Saudi shapes, «05xxxxxxxx», «050 123 4567», «5xxxxxxxx» (also «020 123 4567»); 9–11 digits.
const PHONE_LOCAL = /(?<![\d+])(?<!\d[:.,])(?:0\d{1,2}[ .-]?\d{3}[ .-]?\d{3,4}|5\d[ .-]?\d{3}[ .-]?\d{4})(?!\d)/g
// 5. local Dutch shapes, «06 12345678», «06-12345678», «0612345678», «010-1234567»; exactly 10 digits.
const PHONE_LOCAL_NL = /(?<![\d+])(?<!\d[:.,])0\d{1,3}[ .-]?\d{6,8}(?!\d)/g

const digitCount = (s: string): number => (s.match(/\d/g) ?? []).length

function overlaps(hits: readonly Hit[], start: number, end: number): boolean {
  return hits.some((h) => start < h.end && end > h.start)
}

function collect(re: RegExp, text: string, category: PrivateCategory, taken: Hit[], accept: (m: string) => boolean): void {
  re.lastIndex = 0
  for (const m of text.matchAll(re)) {
    const start = m.index ?? 0
    const end = start + m[0].length
    if (overlaps(taken, start, end)) continue
    if (!accept(m[0])) continue
    taken.push({ category, start, end })
  }
}

/** Every private-looking span of ONE line of text (offsets into the digit-normalised text). */
function findHits(normalized: string, categories: readonly PrivateCategory[]): Hit[] {
  const taken: Hit[] = []
  const want = new Set(categories)

  // The most specific shapes first, so a card number is never also reported as a phone number.
  if (want.has('email')) collect(EMAIL, normalized, 'email', taken, () => true)
  if (want.has('iban')) collect(IBAN, normalized, 'iban', taken, (m) => m.replace(/ /g, '').length >= 15)
  if (want.has('card')) collect(CARD, normalized, 'card', taken, (m) => luhnValid(m.replace(/\D/g, '')))
  // A number with an explicit + / 00 prefix is a phone number before it is anything else.
  if (want.has('phone')) {
    collect(PHONE_INTL, normalized, 'phone', taken, (m) => digitCount(m) >= 8 && digitCount(m) <= 15)
    collect(PHONE_BRACKETED, normalized, 'phone', taken, (m) => digitCount(m) >= 9 && digitCount(m) <= 11)
  }
  if (want.has('national_id')) {
    collect(EMIRATES_ID, normalized, 'national_id', taken, () => true)
    collect(NATIONAL_ID, normalized, 'national_id', taken, () => true)
  }
  if (want.has('phone')) {
    collect(PHONE_LOCAL, normalized, 'phone', taken, (m) => digitCount(m) >= 9 && digitCount(m) <= 11)
    collect(PHONE_LOCAL_NL, normalized, 'phone', taken, (m) => digitCount(m) === 10)
  }

  return taken
}

/**
 * Which categories a piece of text contains (no values). Used for the written description: email and phone only,
 * the two a person types without thinking while describing a problem.
 */
export function detectInText(text: string, categories: readonly PrivateCategory[] = ['email', 'phone']): PrivateCategory[] {
  const found = new Set<PrivateCategory>()
  for (const line of forMatching(text.replace(BIDI_MARKS, '')).split(/\r?\n/)) {
    for (const hit of findHits(line, categories)) found.add(hit.category)
  }

  return categories.filter((c) => found.has(c))
}

/** What replaces a masked value in the copy that is sent (the user's own field is never changed). */
export const MASKED_CONTACT_AR: Record<'email' | 'phone', string> = {
  email: '[بريد محذوف]',
  phone: '[هاتف محذوف]',
}

/**
 * A copy of `text` with every likely email address / phone number replaced by {@link MASKED_CONTACT_AR}. Same rules as
 * {@link detectInText} (so whatever triggers the alert is exactly what is masked); every other character, Arabic digits
 * included, is kept as written, except that no-break spaces and en / em dashes become a plain space / «-».
 */
export function maskContactData(text: string): string {
  return text
    .split(/(\r?\n)/)
    .map((raw) => {
      if (raw === '\n' || raw === '\r\n' || raw === '') return raw
      // the copy that is sent reads like what was matched: odd spaces / dashes become plain ones (one char each)
      const line = normalizeSpacing(raw)
      // drop the direction marks for matching, remembering where each kept character sits in the original line
      const kept: number[] = []
      let plain = ''
      for (let i = 0; i < line.length; i++) {
        const c = line[i]!
        if (BIDI_MARKS_ONE.test(c)) continue
        kept.push(i)
        plain += c
      }
      const hits = findHits(forMatching(plain), ['email', 'phone']).sort((a, b) => b.start - a.start)
      let out = line
      for (const h of hits) {
        const from = kept[h.start]!
        const to = kept[h.end - 1]! + 1
        out = out.slice(0, from) + MASKED_CONTACT_AR[h.category as 'email' | 'phone'] + out.slice(to)
      }
      return out
    })
    .join('')
}

/** Direction marks the OCR engine wraps around mixed-direction words (LRM, RLM, embeddings, isolates). */
const BIDI_MARKS = /[‎‏‪-‮⁦-⁩]/g
const BIDI_MARKS_ONE = /[‎‏‪-‮⁦-⁩]/

/** One OCR word as plain text for matching: no direction marks, ASCII digits, trimmed. */
const cleanWord = (text: string): string => forMatching(text.replace(BIDI_MARKS, '')).trim()

/** «316+» (a «+316» read right to left) becomes «+316». */
const moveTrailingPlus = (word: string): string => (/^\d+\+$/.test(word) ? `+${word.slice(0, -1)}` : word)

const ARABIC = /[؀-ۿ]/

const unionBox = (boxes: readonly Box[]): Box => ({
  x0: Math.min(...boxes.map((b) => b.x0)),
  y0: Math.min(...boxes.map((b) => b.y0)),
  x1: Math.max(...boxes.map((b) => b.x1)),
  y1: Math.max(...boxes.map((b) => b.y1)),
})

/**
 * Regions of an OCR result that likely hold private data. Each line is joined with single spaces so a value split
 * over several words («+31 6 12345678», a card in groups of four) is still one match; every word the match touches
 * contributes to the region's box.
 */
export function detectInLines(lines: readonly OcrLine[], categories: readonly PrivateCategory[] = PRIVATE_CATEGORIES): PrivateFinding[] {
  const findings: PrivateFinding[] = []
  let seen = new Set<string>()

  const scan = (words: readonly OcrWord[]) => {
    let joined = ''
    const spans: Array<{ start: number; end: number; box: Box }> = []
    for (const w of words) {
      if (joined !== '') joined += ' '
      const start = joined.length
      joined += cleanWord(w.text)
      spans.push({ start, end: joined.length, box: w.bbox })
    }

    for (const hit of findHits(joined, categories)) {
      const touched = spans.filter((s) => s.start < hit.end && s.end > hit.start).map((s) => s.box)
      if (touched.length === 0) continue
      const box = unionBox(touched)
      const key = `${hit.category}:${box.x0},${box.y0},${box.x1},${box.y1}`
      if (seen.has(key)) continue
      seen.add(key)
      findings.push({ category: hit.category, box })
    }
  }

  for (const line of lines) {
    seen = new Set<string>() // the same region is reported once per LINE (two lines may share a box in synthetic data)
    const words = line.words.filter((w) => cleanWord(w.text) !== '')
    if (words.length === 0) continue

    scan(words)
    // A line with Arabic words is read right to left, so a Latin run inside it (a phone number, a card) can come out of
    // the OCR engine in reverse word order, with a leading «+» left at the end of its word. Read it that way as well (only
    // lines that hold Arabic: a purely Latin line is already in reading order).
    if (words.length > 1 && words.some((w) => ARABIC.test(w.text))) scan([...words].reverse().map((w) => ({ ...w, text: moveTrailingPlus(cleanWord(w.text)) })))
  }

  return findings
}

/** How many regions per category, for the alerts. */
export function countByCategory(findings: readonly PrivateFinding[]): Array<{ category: PrivateCategory; count: number }> {
  return PRIVATE_CATEGORIES.map((category) => ({ category, count: findings.filter((f) => f.category === category).length })).filter((row) => row.count > 0)
}

/** The alert next to the preview; names the kind of data, never the data. */
export const IMAGE_ALERT_AR: Record<PrivateCategory, string> = {
  email: 'رصدنا بريدًا إلكترونيًا في الصورة. اطمسه قبل إرسالها للذكاء الاصطناعي',
  phone: 'رصدنا رقم هاتف في الصورة. اطمسه قبل إرسالها للذكاء الاصطناعي',
  national_id: 'رصدنا رقم هوية أو رقمًا وطنيًا في الصورة. اطمسه قبل إرسالها للذكاء الاصطناعي',
  card: 'رصدنا رقم بطاقة دفع في الصورة. اطمسه قبل إرسالها للذكاء الاصطناعي',
  iban: 'رصدنا رقم حساب مصرفي (IBAN) في الصورة. اطمسه قبل إرسالها للذكاء الاصطناعي',
}

/** The notice under the written description (email / phone only). */
export const TEXT_NOTICE_AR: Partial<Record<PrivateCategory, string>> = {
  email: 'رصدنا بريدًا إلكترونيًا في النص. احذفه أو عدّله قبل الإرسال للذكاء الاصطناعي إن كان خاصًا.',
  phone: 'رصدنا رقم هاتف في النص. احذفه أو عدّله قبل الإرسال للذكاء الاصطناعي إن كان خاصًا.',
}

// ── Coverage ────────────────────────────────────────────────────────────────

export const normalizeBox = (b: Box): Box => ({ x0: Math.min(b.x0, b.x1), y0: Math.min(b.y0, b.y1), x1: Math.max(b.x0, b.x1), y1: Math.max(b.y0, b.y1) })

export const padBox = (b: Box, pad: number, maxW: number, maxH: number): Box => ({
  x0: Math.max(0, b.x0 - pad),
  y0: Math.max(0, b.y0 - pad),
  x1: Math.min(maxW, b.x1 + pad),
  y1: Math.min(maxH, b.y1 + pad),
})

/** Fraction (0..1) of `target` that the UNION of `covers` blacks out (overlapping rectangles are not counted twice). */
export function coveredFraction(target: Box, covers: readonly Box[]): number {
  const t = normalizeBox(target)
  const area = (t.x1 - t.x0) * (t.y1 - t.y0)
  if (area <= 0) return 1

  const clipped = covers
    .map(normalizeBox)
    .map((c) => ({ x0: Math.max(c.x0, t.x0), y0: Math.max(c.y0, t.y0), x1: Math.min(c.x1, t.x1), y1: Math.min(c.y1, t.y1) }))
    .filter((c) => c.x1 > c.x0 && c.y1 > c.y0)
  if (clipped.length === 0) return 0

  const xs = [...new Set([t.x0, t.x1, ...clipped.flatMap((c) => [c.x0, c.x1])])].sort((a, b) => a - b)
  const ys = [...new Set([t.y0, t.y1, ...clipped.flatMap((c) => [c.y0, c.y1])])].sort((a, b) => a - b)
  let covered = 0
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < ys.length - 1; j++) {
      const mx = (xs[i] + xs[i + 1]) / 2
      const my = (ys[j] + ys[j + 1]) / 2
      if (clipped.some((c) => mx > c.x0 && mx < c.x1 && my > c.y0 && my < c.y1)) covered += (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j])
    }
  }

  return covered / area
}

/** A region counts as covered only once the black boxes hide (almost) all of it: a sliver left showing can still be readable. */
export const COVERED_THRESHOLD = 0.98

export const isCovered = (finding: PrivateFinding, covers: readonly Box[]): boolean => coveredFraction(finding.box, covers) >= COVERED_THRESHOLD
