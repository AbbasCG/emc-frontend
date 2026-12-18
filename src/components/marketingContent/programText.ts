/**
 * A program description sometimes carries the workshop's axes typed inside it («محاور الورشة:» then «1- …», «2- …»), while the
 * separate axes field stays empty. This finds that heading and the numbered / bulleted lines under it, so the card can show the
 * description's own introduction and those axes as a list. Pure: nothing is rewritten or invented; every part is the author's text.
 */

export interface DescriptionAxes {
  /** The description before the heading (may be empty). */
  intro: string
  /** The heading as typed, without its colon («محاور الورشة»). */
  heading: string
  /** Unnumbered text after the heading's colon, before the list (may be empty). */
  lead: string
  /** The listed axes, their numbers / bullets removed. */
  axes: string[]
  /** The number the author typed before each axis, or null for a bulleted one. */
  numbers: (number | null)[]
  /** What follows the list (may be empty). */
  rest: string
}

// A line that is only the heading: «محاور الورشة» / «محاور البرنامج» / «المحاور» / «أبرز المحاور» …, optionally bulleted or bold,
// then nothing or a colon (anything after the colon is kept: the first axis, or a lead-in sentence).
const HEADING =
  /^[-•*#–\s]*\**\s*((?:أبرز\s+|أهم\s+)?(?:محاور\s+(?:الورشة|الورشه|البرنامج|الدورة|المسار|اللقاء|الجلسة)|المحاور))\s*\**\s*(?:[:：]\s*\**\s*(.*))?$/
// The marker must not run into another digit: «2.0», «10-15» or «10:30» are text, not a new axis.
const NUMBERED = /^\s*\(?([0-9\u0660-\u0669]{1,3})\s*[-.)\u066B:–](?![0-9\u0660-\u0669])\s*/
const BULLET = /^\s*[-•*–▪◦]\s+/
// Several numbered axes typed on the heading's own line: «1- أ 2- ب».
const INLINE_SPLIT = /\s+(?=\(?[0-9\u0660-\u0669]{1,2}\s*[-.)\u066B–](?![0-9\u0660-\u0669])\s*\S)/

const markerOf = (line: string): RegExp | null => (NUMBERED.test(line) ? NUMBERED : BULLET.test(line) ? BULLET : null)
const strip = (line: string): string => {
  const m = markerOf(line)

  return (m ? line.replace(m, '') : line).trim()
}
const numberOf = (line: string): number | null => {
  const m = NUMBERED.exec(line)

  return m ? typedNumber(m[1]) : null
}

/** The description split around its typed-in axes list, or null when it has no such heading followed by at least one listed item. */
export function splitDescriptionAxes(text: string | null | undefined): DescriptionAxes | null {
  const lines = (text ?? '').replace(/\r\n?/g, '\n').split('\n')
  for (let h = 0; h < lines.length; h++) {
    const m = HEADING.exec(lines[h].trim())
    if (!m) continue
    const inline = (m[2] ?? '').trim()
    const axes: string[] = []
    const numbers: (number | null)[] = []
    const add = (raw: string) => {
      const item = strip(raw)
      if (!item) return
      axes.push(item)
      numbers.push(numberOf(raw))
    }
    let lead = ''
    if (inline && NUMBERED.test(inline)) inline.split(INLINE_SPLIT).forEach(add)
    else if (inline && BULLET.test(inline)) add(inline)
    else lead = inline
    let end = h + 1
    for (let i = h + 1; i < lines.length; i++) {
      if (lines[i].trim() === '') continue
      if (!markerOf(lines[i])) break
      add(lines[i])
      end = i + 1
    }
    if (axes.length === 0) continue

    return {
      intro: lines.slice(0, h).join('\n').trim(),
      heading: m[1].trim(),
      lead,
      axes,
      numbers,
      rest: lines.slice(end).join('\n').trim(),
    }
  }

  return null
}

// ── Reading layout of any long text (used by ReadableText) ──

const LINE_BULLET = /^\s*[-•*–]\s+/
// A typed list number («1-», «1.», «1)», «١-»). The marker must not run into another digit, so a time («10:00»), a decimal («3.5»)
// or a range («10-15») at the start of a line stays text.
const LINE_NUMBERED = /^\s*([0-9\u0660-\u0669]{1,3})\s*[-.)\u066B:](?![0-9\u0660-\u0669])\s*/

/** The value of a typed number, Arabic-Indic digits included («١٢» → 12). */
export const typedNumber = (digits: string): number => Number(digits.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)))

export type ReadingBlock = { kind: 'p'; lines: string[] } | { kind: 'ul'; items: string[] } | { kind: 'ol'; items: string[]; numbers: number[] }

/** Splits text into paragraphs and lists (pure; exported for tests). */
export function readingBlocks(text: string): ReadingBlock[] {
  const blocks: ReadingBlock[] = []
  const chunks = text.replace(/\r\n?/g, '\n').split(/\n\s*\n/)
  for (const chunk of chunks) {
    const lines = chunk.split('\n').filter((l) => l.trim() !== '')
    let para: string[] = []
    let list: ReadingBlock | null = null
    const flushPara = () => {
      if (para.length) blocks.push({ kind: 'p', lines: para })
      para = []
    }
    const flushList = () => {
      if (list) blocks.push(list)
      list = null
    }
    for (const line of lines) {
      const num = LINE_NUMBERED.exec(line)
      if (num) {
        flushPara()
        if (!list || list.kind !== 'ol') {
          flushList()
          list = { kind: 'ol', items: [], numbers: [] }
        }
        list.items.push(line.slice(num[0].length).trim())
        list.numbers.push(typedNumber(num[1]))
      } else if (LINE_BULLET.test(line)) {
        flushPara()
        if (!list || list.kind !== 'ul') {
          flushList()
          list = { kind: 'ul', items: [] }
        }
        list.items.push(line.replace(LINE_BULLET, '').trim())
      } else {
        flushList()
        para.push(line.trim())
      }
    }
    flushPara()
    flushList()
  }

  return blocks
}
