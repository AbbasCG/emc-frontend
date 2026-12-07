/**
 * The ONE builder of program (course/workshop) page links: `/programs/{slug}` and `/programs/{slug}/sessions/{code}`.
 *
 * Slugs are name-based and may be Arabic (`/programs/التسويق-الرقمي`). Two forms of the same address exist:
 *  - the REAL address: percent-encoded, what a browser address bar copies and what is shared/copied everywhere;
 *  - the READABLE form (`displayProgramUrl`): decoded for people, never copied.
 */

export type ProgramLinkSource = 'wa' | 'dashboard'

/** `/programs/{slug}[/sessions/{code}]`, slug and code percent-encoded. */
export function programPath(slug: string, code?: string | null): string {
  const base = `/programs/${encodeURIComponent(slug)}`

  return code ? `${base}/sessions/${encodeURIComponent(code)}` : base
}

/**
 * The detail page a WORKSHOP card opens. The program form saves a workshop as a one-session program (`program_type: 'one_session'`):
 * it opens its full program page `/courses/{slug}` (schedule, calendar, joining), exactly what it opened when it was listed in the
 * courses catalog. Only a legacy `program_type: 'workshop'` row, or a row whose type is unknown, keeps the separate `/workshops/{slug}` page.
 */
export function workshopDetailPath(workshop: { slug: string; program_type?: string | null }): string {
  const slug = encodeURIComponent(workshop.slug)
  const type = (workshop.program_type ?? '').trim().toLowerCase()

  return type !== '' && type !== 'workshop' ? `/courses/${slug}` : `/workshops/${slug}`
}

function currentOrigin(): string {
  return typeof window !== 'undefined' ? window.location.origin : ''
}

/** The absolute (real, percent-encoded) address of a program or of one of its meetings, on this site's origin. */
export function programUrl(slug: string, code?: string | null, opts?: { src?: ProgramLinkSource }): string {
  const url = `${currentOrigin()}${programPath(slug, code)}`

  return opts?.src ? withSource(url, opts.src) : url
}

/**
 * The real address from an absolute program address the API returned (it may arrive encoded or not): a meeting's address is the program
 * address + `/sessions/{code}`. Returns the input untouched when it is not a parseable absolute URL.
 */
export function programUrlFromBase(absProgramUrl: string, code?: string | null): string {
  const base = absProgramUrl.trim().replace(/\/+$/, '')
  const joined = code ? `${base}/sessions/${encodeURIComponent(code)}` : base
  try {
    // re-serialised: an unencoded Arabic path becomes the percent-encoded one; an encoded one stays as it is
    return new URL(joined).href
  } catch {
    return joined
  }
}

/** Adds (or replaces) the `src` query parameter, keeping every other part of the address. Works on absolute and relative addresses. */
export function withSource(url: string, src: ProgramLinkSource): string {
  const absolute = /^[a-z][a-z0-9+.-]*:\/\//i.test(url)
  try {
    const u = new URL(url, 'https://emc.invalid')
    u.searchParams.set('src', src)

    return absolute ? u.href : `${u.pathname}${u.search}${u.hash}`
  } catch {
    const [beforeHash, hash = ''] = url.split('#', 2)
    const sep = beforeHash.includes('?') ? '&' : '?'

    return `${beforeHash}${sep}src=${encodeURIComponent(src)}${hash ? `#${hash}` : ''}`
  }
}

/** The readable form of an address for display only (Arabic letters instead of %D8%..). Never throws: a malformed address is shown as is. */
export function displayProgramUrl(url: string): string {
  try {
    return decodeURI(url)
  } catch {
    return url
  }
}

/** True when two slugs name the same address (the router hands over decoded params; the API sends raw slugs). */
export function sameSlug(a: string, b: string): boolean {
  return a.normalize('NFC') === b.normalize('NFC')
}

/** «مشاركة عبر واتساب»: the program title and its real address marked `?src=wa` (so a registration from it is counted as WhatsApp). */
export function whatsAppShareUrl(title: string, url: string): string {
  const text = title.trim() ? `${title.trim()}\n${withSource(url, 'wa')}` : withSource(url, 'wa')

  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

/**
 * The readable PATH of an address for a narrow field (`/programs/التسويق-الرقمي`): the origin is left out so the program name is what
 * shows. Display only: copying always gives the real absolute URL. A relative or unparseable address is just decoded.
 */
export function displayProgramPath(url: string): string {
  try {
    const u = new URL(url)

    return displayProgramUrl(`${u.pathname}${u.search}${u.hash}`)
  } catch {
    return displayProgramUrl(url)
  }
}
