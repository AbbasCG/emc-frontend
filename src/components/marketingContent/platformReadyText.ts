import { copyReadyText } from './internalNotesText'

/**
 * «نسخ النص» of a platform version: the text as it should be published on THAT platform, carrying the platform's own registration
 * link (its `?via=` link from «مواد النشر والروابط»), so registrations from the post count for the platform. Only the copy changes;
 * the stored text never does.
 *
 * - Every link to the program's public page in the text (http or https, with or without `www.`, a trailing slash, a query string
 *   or a fragment) is replaced by the platform link.
 * - A text with no link to the program gets the link appended once, on its own line.
 * - Other addresses in the text are left alone, and the link is never duplicated.
 * - Without an active platform link nothing is replaced: the public link is appended only when the text has no program link.
 * - Team notes («[… غير مسجل …]») are left out, as for every copy.
 */

export interface PlatformReadyLinks {
  /** The program's public page (no query). */
  publicUrl: string | null
  /** The platform's ACTIVE registration link; null when it is paused or was never created. */
  platformUrl: string | null
}

export interface PlatformReadyResult {
  text: string
  /** Which link the copy carries: the platform's, the public page's, or none (no program page at all). */
  used: 'platform' | 'public' | null
  url: string | null
}

// An address in running text; trailing punctuation (Latin or Arabic) is not part of it.
const URL_IN_TEXT = /https?:\/\/[^\s<>"'«»()[\]]+/gi
const TRAILING = /[.,;:!?،؛…]+$/

function pageKey(url: string): string | null {
  try {
    const u = new URL(url)

    return `${u.hostname.replace(/^www\./i, '').toLowerCase()}${u.pathname.replace(/\/+$/, '')}`
  } catch {
    return null
  }
}

/** The public page behind a link: the same address without its query and fragment (a platform link is the page plus `?via=`). */
export function publicPageOf(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url)

    return `${u.origin}${u.pathname}`
  } catch {
    return null
  }
}

export function platformReadyText(text: string, { publicUrl, platformUrl }: PlatformReadyLinks): PlatformReadyResult {
  const clean = copyReadyText(text)
  const target = platformUrl ?? publicUrl
  if (!target) return { text: clean, used: null, url: null }
  const used = platformUrl ? 'platform' : 'public'
  const programKey = pageKey(publicUrl ?? target)
  let found = false

  const replaced = clean.replace(URL_IN_TEXT, (match) => {
    const tail = TRAILING.exec(match)?.[0] ?? ''
    const url = tail ? match.slice(0, -tail.length) : match
    if (programKey === null || pageKey(url) !== programKey) return match
    found = true

    // Without a platform link the program's links stay as written.
    return platformUrl ? `${platformUrl}${tail}` : match
  })

  if (found) return { text: replaced, used, url: target }

  return { text: replaced.trim() ? `${replaced.replace(/\s+$/, '')}\n${target}` : target, used, url: target }
}
