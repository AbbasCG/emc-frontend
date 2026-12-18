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
  /** What follows the list (may be empty). */
  rest: string
}

// A line that is only the heading: «محاور الورشة» / «محاور البرنامج» / «المحاور» / «أبرز المحاور» …, optionally bulleted or bold,
// then nothing or a colon (anything after the colon is kept: the first axis, or a lead-in sentence).
const HEADING =
  /^[-•*#–\s]*\**\s*((?:أبرز\s+|أهم\s+)?(?:محاور\s+(?:الورشة|الورشه|البرنامج|الدورة|المسار|اللقاء|الجلسة)|المحاور))\s*\**\s*(?:[:：]\s*\**\s*(.*))?$/
const NUMBERED = /^\s*\(?[0-9\u0660-\u0669]{1,3}\s*[-.)\u066B:–]\s*/
const BULLET = /^\s*[-•*–▪◦]\s+/
// Several numbered axes typed on the heading's own line: «1- أ 2- ب».
const INLINE_SPLIT = /\s+(?=\(?[0-9\u0660-\u0669]{1,2}\s*[-.)\u066B–]\s*\S)/

const markerOf = (line: string): RegExp | null => (NUMBERED.test(line) ? NUMBERED : BULLET.test(line) ? BULLET : null)
const strip = (line: string): string => {
  const m = markerOf(line)

  return (m ? line.replace(m, '') : line).trim()
}

/** The description split around its typed-in axes list, or null when it has no such heading followed by at least one listed item. */
export function splitDescriptionAxes(text: string | null | undefined): DescriptionAxes | null {
  const lines = (text ?? '').replace(/\r\n?/g, '\n').split('\n')
  for (let h = 0; h < lines.length; h++) {
    const m = HEADING.exec(lines[h].trim())
    if (!m) continue
    const inline = (m[2] ?? '').trim()
    const axes: string[] = []
    let lead = ''
    if (inline && NUMBERED.test(inline)) axes.push(...inline.split(INLINE_SPLIT).map(strip).filter(Boolean))
    else if (inline && BULLET.test(inline)) axes.push(strip(inline))
    else lead = inline
    let end = h + 1
    for (let i = h + 1; i < lines.length; i++) {
      if (lines[i].trim() === '') continue
      if (!markerOf(lines[i])) break
      const item = strip(lines[i])
      if (item) axes.push(item)
      end = i + 1
    }
    if (axes.length === 0) continue

    return {
      intro: lines.slice(0, h).join('\n').trim(),
      heading: m[1].trim(),
      lead,
      axes,
      rest: lines.slice(end).join('\n').trim(),
    }
  }

  return null
}
