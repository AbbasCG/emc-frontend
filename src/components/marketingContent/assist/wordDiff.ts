/**
 * Word-level difference between the editor's text and the assistant's suggestion, for the «الفرق» preview.
 *
 * Pure and local: no network, no storage. Text is cut into tokens (a run of letters / marks / digits, a run of whitespace, or one
 * punctuation or symbol character), so Arabic words keep their diacritics and «،» «؛» «؟» count as their own tokens. The shared start
 * and end are kept as they are; the middle goes through Myers' O((n+m)·D) shortest edit script, so a long text with a few edits
 * (a proofread 6000-character caption) stays a small, exact diff. Parts are in logical (reading) order, so they render correctly
 * inside a right-to-left paragraph.
 *
 * Only when the two texts differ in more than {@link MAX_EDIT_DISTANCE} tokens does it fall back to a line-level pass (changed lines
 * are then diffed word by word, each within the same bound; a pair still over it is one deletion and one insertion). The result says
 * so (`coarse`), and the window tells the user.
 */

export type DiffPart = { type: 'equal' | 'delete' | 'insert'; text: string }
export type DiffResult = { parts: DiffPart[]; coarse: boolean }

/** Letters (Arabic included), combining marks (harakat, shadda), digits and «_» stay together; whitespace runs stay together. */
const TOKEN = /\s+|[\p{L}\p{M}\p{N}_]+|[^\s\p{L}\p{M}\p{N}_]/gu

export function tokenize(text: string): string[] {
  return text.match(TOKEN) ?? []
}

/** The most edits (token insertions + deletions) a word-level diff searches for before the line-level pass takes over. */
export const MAX_EDIT_DISTANCE = 1500

function push(out: DiffPart[], type: DiffPart['type'], text: string) {
  if (!text) return
  const last = out[out.length - 1]
  if (last && last.type === type) last.text += text
  else out.push({ type, text })
}

/** Tokens → small integers, shared by both sides, so the inner loop compares numbers. */
function ids(a: string[], b: string[]): [Int32Array, Int32Array] {
  const map = new Map<string, number>()
  const id = (t: string) => {
    let v = map.get(t)
    if (v === undefined) {
      v = map.size
      map.set(t, v)
    }

    return v
  }

  return [Int32Array.from(a, id), Int32Array.from(b, id)]
}

/**
 * Myers' shortest edit script of two token lists, as parts (null when it needs more than `maxD` edits). Each round keeps a copy of
 * the furthest-reaching paths it started from, so the walk back is exact; memory grows with D², never with n·m.
 */
function myers(a: string[], b: string[], maxD: number): DiffPart[] | null {
  const n = a.length
  const m = b.length
  const out: DiffPart[] = []
  if (n === 0 || m === 0) {
    push(out, 'delete', a.join(''))
    push(out, 'insert', b.join(''))

    return out
  }
  const [x0, y0] = ids(a, b)
  const limit = Math.min(maxD, n + m)
  const off = limit + 1
  const v = new Int32Array(2 * limit + 3)
  const trace: Int32Array[] = []
  for (let d = 0; d <= limit; d++) {
    // trace[d][k + d + 1] = v[k] as it stood before round d.
    trace.push(v.slice(off - d - 1, off + d + 2))
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1
      let y = x - k
      while (x < n && y < m && x0[x] === y0[y]) {
        x++
        y++
      }
      v[off + k] = x
      if (x >= n && y >= m) return walkBack(a, b, trace, d)
    }
  }

  return null
}

function walkBack(a: string[], b: string[], trace: Int32Array[], last: number): DiffPart[] {
  const rev: DiffPart[] = []
  let x = a.length
  let y = b.length
  for (let d = last; d >= 0; d--) {
    const t = trace[d]
    const at = (k: number) => t[k + d + 1]
    const k = x - y
    const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1
    const prevX = at(prevK)
    const prevY = prevX - prevK
    while (x > prevX && y > prevY) {
      rev.push({ type: 'equal', text: a[x - 1] })
      x--
      y--
    }
    if (d > 0) {
      if (x === prevX) rev.push({ type: 'insert', text: b[y - 1] })
      else rev.push({ type: 'delete', text: a[x - 1] })
    }
    x = prevX
    y = prevY
  }
  const out: DiffPart[] = []
  for (let i = rev.length - 1; i >= 0; i--) {
    // Within one change run the deletion is read first.
    push(out, rev[i].type, rev[i].text)
  }

  return out
}

/** Lines with their line break kept at the end, so joining them gives the text back. */
const linesOf = (text: string): string[] => text.match(/[^\n]*\n|[^\n]+$/g) ?? []

/** The fallback for texts too different word by word: match lines first, then words inside each changed run of lines. */
function byLines(before: string, after: string): DiffPart[] {
  const la = linesOf(before)
  const lb = linesOf(after)
  const lines = myers(la, lb, MAX_EDIT_DISTANCE)
  const out: DiffPart[] = []
  if (!lines) {
    push(out, 'delete', before)
    push(out, 'insert', after)

    return out
  }
  let del = ''
  let ins = ''
  const flush = () => {
    if (del === '' && ins === '') return
    const words = myers(tokenize(del), tokenize(ins), MAX_EDIT_DISTANCE)
    if (words) for (const p of words) push(out, p.type, p.text)
    else {
      push(out, 'delete', del)
      push(out, 'insert', ins)
    }
    del = ''
    ins = ''
  }
  for (const p of lines) {
    if (p.type === 'delete') del += p.text
    else if (p.type === 'insert') ins += p.text
    else {
      flush()
      push(out, 'equal', p.text)
    }
  }
  flush()

  return out
}

/**
 * Readability: a run of changes is shown as «what went» then «what came». A whitespace-only kept part between two changes is folded
 * into both sides, so «أ ب» → «ج د» reads as one deletion and one insertion instead of four fragments around a lone space.
 */
function tidy(parts: DiffPart[]): DiffPart[] {
  const out: DiffPart[] = []
  let del = ''
  let ins = ''
  const flush = () => {
    push(out, 'delete', del)
    push(out, 'insert', ins)
    del = ''
    ins = ''
  }
  parts.forEach((p, k) => {
    if (p.type === 'delete') del += p.text
    else if (p.type === 'insert') ins += p.text
    else {
      const between = (del !== '' || ins !== '') && k + 1 < parts.length && /^\s+$/.test(p.text)
      if (between) {
        del += p.text
        ins += p.text
      } else {
        flush()
        push(out, 'equal', p.text)
      }
    }
  })
  flush()

  return out
}

/** The parts that turn `before` into `after`, and whether the line-level fallback was needed. */
export function diffText(before: string, after: string): DiffResult {
  if (before === after) return { parts: before ? [{ type: 'equal', text: before }] : [], coarse: false }
  const a = tokenize(before)
  const b = tokenize(after)
  // The shared start and end are kept as they are; only the middle is searched.
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }
  const midA = a.slice(start, endA)
  const midB = b.slice(start, endB)
  let middle = myers(midA, midB, MAX_EDIT_DISTANCE)
  const coarse = middle === null
  if (middle === null) middle = byLines(midA.join(''), midB.join(''))
  const parts: DiffPart[] = []
  push(parts, 'equal', a.slice(0, start).join(''))
  for (const p of middle) push(parts, p.type, p.text)
  push(parts, 'equal', a.slice(endA).join(''))

  return { parts: tidy(parts), coarse }
}

/** The parts only (see {@link diffText}). Joining the equal + delete parts gives `before`; equal + insert gives `after`. */
export function diffWords(before: string, after: string): DiffPart[] {
  return diffText(before, after).parts
}

/** How much changed, for the short summary above the preview (whitespace-only changes are not counted). */
export function diffCounts(parts: DiffPart[]): { deleted: number; inserted: number } {
  const words = (s: string) => tokenize(s).filter((t) => !/^\s+$/.test(t)).length

  return {
    deleted: parts.filter((p) => p.type === 'delete').reduce((n, p) => n + words(p.text), 0),
    inserted: parts.filter((p) => p.type === 'insert').reduce((n, p) => n + words(p.text), 0),
  }
}

/** Rebuild one side (a check used by the tests). */
export function sideOf(parts: DiffPart[], side: 'before' | 'after'): string {
  return parts.filter((p) => p.type === 'equal' || p.type === (side === 'before' ? 'delete' : 'insert')).map((p) => p.text).join('')
}
