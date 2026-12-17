/**
 * Old workshop-plan drafts may still hold bracket placeholders such as «[المحاور غير مسجلة … — أضفها]»: notes for the team, not
 * marketing text. The stored text is never changed here; they are only left out of what is copied and flagged in the editor.
 * (The shadda in «مسجّل» is optional, so both spellings match.)
 */
const PLACEHOLDER = /\[[^\]]*غير مسجّ?ل[^\]]*\]/g

export function hasInternalNote(text: string | null | undefined): boolean {
  return Boolean(text) && new RegExp(PLACEHOLDER.source).test(text as string)
}

/** The text as it may be copied for publishing: placeholders removed, and the blank lines or double spaces they left tidied. */
export function copyReadyText(text: string): string {
  if (!hasInternalNote(text)) return text

  return text
    .replace(PLACEHOLDER, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
