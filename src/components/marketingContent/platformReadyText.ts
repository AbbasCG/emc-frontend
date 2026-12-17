import { copyReadyText } from './internalNotesText'

/**
 * «نسخ النص» of a platform version: the text as it should be published on THAT platform, carrying the platform's own registration
 * link (its `?via=` link from «مواد النشر والروابط»), so registrations from the post count for the platform. Only the copy changes;
 * the stored text never does.
 *
 * - Every link to the program in the text is replaced by the platform link: its public page (`/workshops/{slug}`, `/courses/{slug}`
 *   or `/learning-paths/{slug}`), its joining page (`/programs/{slug}`, with or without `/sessions/{code}`), under the slug or any
 *   of its aliases; http or https, with or without `www.`, a trailing slash, a query string or a fragment. The unattributed link is
 *   never kept next to an appended one.
 * - An address ends at the first character that cannot be part of it, Arabic letters included (`…/ai-basicsسجل` stops before «سجل»):
 *   the platform pages' addresses are percent-encoded.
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
  /** Older slugs of the same program, when the API names them: their links are the program's too. */
  aliases?: readonly string[] | null
}

export interface PlatformReadyResult {
  text: string
  /** Which link the copy carries: the platform's, the public page's, or none (no program page at all). */
  used: 'platform' | 'public' | null
  url: string | null
}

// An address in running text: it stops at a space, a quote or bracket, or the first Arabic letter (an address written right before
// Arabic text is not swallowed into it); trailing punctuation (Latin or Arabic) is not part of it.
const URL_IN_TEXT = /https?:\/\/[^\s<>"'«»()[\]\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+/gi
const TRAILING = /[.,;:!?،؛…]+$/
// The program's addresses: its public page under any public kind, or its joining page (optionally one meeting of it).
const PROGRAM_PATH = /^\/(workshops|courses|learning-paths|programs)\/([^/]+)(?:\/sessions\/[^/]+)?$/

interface ProgramAddress {
  host: string
  kind: string
  slug: string
}

function decoded(part: string): string {
  try {
    return decodeURIComponent(part)
  } catch {
    return part
  }
}

function programAddress(url: string): ProgramAddress | null {
  try {
    const u = new URL(url)
    const m = PROGRAM_PATH.exec(u.pathname.replace(/\/+$/, ''))
    if (!m) return null

    return { host: u.hostname.replace(/^www\./i, '').toLowerCase(), kind: m[1], slug: decoded(m[2]).toLowerCase() }
  } catch {
    return null
  }
}

/** Whether `url` points at the program (same site, one of its slugs, its public kind or its joining page). */
function programMatcher(publicUrl: string, aliases: readonly string[] | null | undefined): (url: string) => boolean {
  const own = programAddress(publicUrl)
  if (!own) {
    // not a known program address: only the very same page counts
    const key = publicPageOf(publicUrl)

    return (url) => key !== null && publicPageOf(url)?.replace(/\/+$/, '').toLowerCase() === key.replace(/\/+$/, '').toLowerCase()
  }
  const slugs = new Set([own.slug, ...(aliases ?? []).map((a) => decoded(a.trim()).toLowerCase()).filter(Boolean)])
  // a workshop and a course page lead to each other; a learning path has its own kind
  const kinds = own.kind === 'learning-paths' ? ['learning-paths', 'programs'] : ['workshops', 'courses', 'programs']

  return (url) => {
    const a = programAddress(url)

    return a !== null && a.host === own.host && kinds.includes(a.kind) && slugs.has(a.slug)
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

export function platformReadyText(text: string, { publicUrl, platformUrl, aliases }: PlatformReadyLinks): PlatformReadyResult {
  const clean = copyReadyText(text)
  const target = platformUrl ?? publicUrl
  if (!target) return { text: clean, used: null, url: null }
  const used = platformUrl ? 'platform' : 'public'
  const isProgram = programMatcher(publicUrl ?? publicPageOf(target) ?? target, aliases)
  let found = false

  const replaced = clean.replace(URL_IN_TEXT, (match) => {
    const tail = TRAILING.exec(match)?.[0] ?? ''
    const url = tail ? match.slice(0, -tail.length) : match
    if (!isProgram(url)) return match
    found = true

    // Without a platform link the program's links stay as written.
    return platformUrl ? `${platformUrl}${tail}` : match
  })

  if (found) return { text: replaced, used, url: target }

  return { text: replaced.trim() ? `${replaced.replace(/\s+$/, '')}\n${target}` : target, used, url: target }
}
