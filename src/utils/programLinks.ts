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

/** A slug that names a program page: trimmed, not empty and not a dot path (`.`/`..` would resolve to another address). */
export function usableSlug(slug: string | null | undefined): string | null {
  const s = (slug ?? '').trim()

  return s && s !== '.' && s !== '..' ? s : null
}

/**
 * The joining page `/programs/{slug}` on the host of a server link (http/https only; its path, query and hash are dropped). Null
 * without a usable slug or a readable server link. Used wherever the server names the public page but the joining page is handed out.
 */
export function joinPageUrlOn(serverUrl: string | null | undefined, slug: string | null | undefined): string | null {
  const s = usableSlug(slug)
  if (!serverUrl || s === null) return null
  try {
    const base = new URL(serverUrl)
    if (base.protocol !== 'https:' && base.protocol !== 'http:') return null

    return new URL(programPath(s), base).href
  } catch {
    return null
  }
}

/** The public section a program is listed in: a workshop (one-session program, or a legacy `workshop` row) under `/workshops`, a course under `/courses`. */
export type PublicSection = 'workshops' | 'courses'

/**
 * The section of a loaded program, the same rule as the server's `ProgramLinks::publicSection` (a one-session program, i.e. how the
 * program form saves a workshop, or a legacy `program_type: 'workshop'` row, is a workshop).
 */
export function publicSectionOf(program: { program_type?: string | null; session_format?: string | null }): PublicSection {
  const type = (program.program_type ?? '').trim().toLowerCase()
  const format = (program.session_format ?? '').trim().toLowerCase()
  if (type === 'workshop' || type === 'one_session' || type === 'workshop_one_session') return 'workshops'
  if (format === 'workshop_single_session' || format === 'workshop_one_session' || format.includes('one_session') || format.includes('لقاء واحد')) {
    return 'workshops'
  }

  return 'courses'
}

/** The public page of a program: `/workshops/{slug}` or `/courses/{slug}`, the slug percent-encoded. */
export function publicProgramPath(section: PublicSection | 'learning-paths', slug: string): string {
  return `/${section}/${encodeURIComponent(slug)}`
}

/** Whatever the API sends about a program that is enough to build its public address. */
export type ProgramLinkSubject = {
  slug?: string | null
  /** The server's answer (`ProgramLinks::sectionOf`): wins over everything else. */
  public_section?: string | null
  program_type?: string | null
  session_format?: string | null
  is_workshop?: boolean | null
}

/** The section of a program from an API row: the server's `public_section` first, else the same rule on its type columns. */
export function sectionOfProgram(program: ProgramLinkSubject): PublicSection {
  const sent = (program.public_section ?? '').trim().toLowerCase()
  if (sent === 'workshops' || sent === 'courses') return sent
  if (program.is_workshop === true) return 'workshops'

  return publicSectionOf(program)
}

/** The public sections of the catalog: the two program sections and the learning paths (`/learning-paths/{slug}`, the path page route). */
export type PublicPageSection = PublicSection | 'learning-paths'

function pageSectionOf(program: ProgramLinkSubject): PublicPageSection {
  const sent = (program.public_section ?? '').trim().toLowerCase().replace(/_/g, '-')

  return sent === 'learning-paths' ? 'learning-paths' : sectionOfProgram(program)
}

/**
 * THE public address of a program, built from its stored slug: `/workshops/{slug}` for a workshop, `/courses/{slug}` for a course and
 * `/learning-paths/{slug}` for a learning path (`public_section: 'learning-paths'`, see `learningPathPublicPath`). It is the same link
 * that is copied and shared, so a click inside the site opens it directly. `hash`: e.g. `enroll`. Without a slug: the section's catalog.
 */
export function programPublicPath(program: ProgramLinkSubject, opts: { hash?: string; query?: string } = {}): string {
  const section = pageSectionOf(program)
  const slug = (program.slug ?? '').trim()
  const base = slug ? publicProgramPath(section, slug) : `/${section}`
  const query = opts.query ? (opts.query.startsWith('?') ? opts.query : `?${opts.query}`) : ''

  return `${base}${query}${opts.hash ? `#${opts.hash}` : ''}`
}

/** The public page of a learning path, `/learning-paths/{slug}`: the same builder as a program's, so a path link is never hand-made. */
export function learningPathPublicPath(path: { slug?: string | null }, opts: { hash?: string; query?: string } = {}): string {
  return programPublicPath({ slug: path.slug, public_section: 'learning-paths' }, opts)
}

/** The absolute public address of a program or a path on this site's origin (what «نسخ الرابط» and «مشاركة» put on the clipboard). */
export function absolutePublicUrl(path: string): string {
  return `${currentOrigin()}${path}`
}

/** The page a WORKSHOP card opens: always `/workshops/{slug}`, the address that is copied and shared for a workshop. */
export function workshopDetailPath(workshop: { slug: string }): string {
  return publicProgramPath('workshops', workshop.slug)
}

/**
 * Whether `/workshops/{slug}` shows the full program page (schedule, calendar, registration) for this row: every workshop the program
 * form made (a one-session program). Only a legacy `program_type: 'workshop'` row, or a row whose type is unknown, keeps the older
 * workshop page.
 */
export function workshopOpensProgramPage(workshop: { program_type?: string | null }): boolean {
  const type = (workshop.program_type ?? '').trim().toLowerCase()

  return type !== '' && type !== 'workshop'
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
