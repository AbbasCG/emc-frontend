/**
 * Where a course/workshop registration came from (`registrations.acquisition_source`). The server keeps an allowlist and sets it ONCE,
 * when the registration is created; anything else it receives is stored as unknown. The client only says where the visitor came in.
 *
 * - `dashboard_suggestion`: «ورش يمكنك الانضمام إليها» on the student dashboard (registered there, or via its link to the program page).
 * - `whatsapp`: a share link carrying `?src=wa` or `utm_source=whatsapp`.
 * - `share_link`: any other visit to the join page `/programs/{slug}`, or a tab OPENED on a program's public page (`/workshops/{slug}`,
 *   `/courses/{slug}`: the link that is copied and shared). Browsing to that page from the catalog says nothing.
 *
 * The program page and the course page where the registration is finally submitted are different routes, so the source seen on the
 * program page is remembered for that program (per course id, this browser tab only) and attached by the registration call itself.
 */

import { programPath, sameSlug } from './programLinks'

export type RegistrationSource = 'dashboard_suggestion' | 'whatsapp' | 'share_link' | 'other'

const SOURCES: readonly RegistrationSource[] = ['dashboard_suggestion', 'whatsapp', 'share_link', 'other']

/** The query value the dashboard adds to a program page link (`/programs/:slug?src=dashboard`). */
export const DASHBOARD_SOURCE_PARAM_VALUE = 'dashboard'

const KEY_PREFIX = 'emc:registration-source:'

export function isRegistrationSource(v: unknown): v is RegistrationSource {
  return typeof v === 'string' && (SOURCES as readonly string[]).includes(v)
}

/** The source a visit to the public program page stands for, read from its query string. */
export function sourceFromProgramPageSearch(search: string): RegistrationSource {
  let params: URLSearchParams
  try {
    params = new URLSearchParams(search)
  } catch {
    return 'share_link'
  }
  const src = (params.get('src') ?? '').trim().toLowerCase()
  const utm = (params.get('utm_source') ?? '').trim().toLowerCase()
  if (src === DASHBOARD_SOURCE_PARAM_VALUE) return 'dashboard_suggestion'
  if (src === 'wa' || src === 'whatsapp' || utm === 'whatsapp') return 'whatsapp'

  return 'share_link'
}

/** `/programs/:slug?src=dashboard`: the program page link a dashboard suggestion opens. */
/** The address this browser tab first loaded (the link someone opened), from the navigation timing entry; null when unknown. */
function entryUrl(): URL | null {
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    const href = nav?.name ?? ''

    return href ? new URL(href) : null
  } catch {
    return null
  }
}

/**
 * Whether this tab was opened directly on the public page of this program (`/workshops/{slug}`, `/courses/{slug}` or `/programs/{slug}`:
 * a link someone shared), not reached by browsing the site. `slugs`: the slug of the address and the program's current one (an old
 * slug moves to the current one).
 */
export function enteredOnProgramPage(slugs: ReadonlyArray<string | null | undefined>): boolean {
  const u = entryUrl()
  const m = u ? /^\/(?:workshops|courses|programs)\/([^/]+)\/?$/.exec(u.pathname) : null
  if (!m) return false
  let entered: string
  try {
    entered = decodeURIComponent(m[1])
  } catch {
    return false
  }

  return slugs.some((s) => typeof s === 'string' && s !== '' && sameSlug(s, entered))
}

/**
 * The source a visit to a program's public page stands for: an explicit `?src=` / `utm_source` always counts; a plain visit only when
 * the tab was opened on this page (`share_link`, the copied link carries no marker so it stays clean); browsing from the catalog: null.
 */
export function sourceFromPublicPageVisit(search: string, enteredDirectly: boolean): RegistrationSource | null {
  let params: URLSearchParams
  try {
    params = new URLSearchParams(search)
  } catch {
    return enteredDirectly ? 'share_link' : null
  }
  if ((params.get('src') ?? '').trim() !== '' || (params.get('utm_source') ?? '').trim() !== '') return sourceFromProgramPageSearch(search)

  return enteredDirectly ? 'share_link' : null
}

export function programPageHrefFromSuggestion(slug: string): string {
  return `${programPath(slug)}?src=${DASHBOARD_SOURCE_PARAM_VALUE}`
}

export function rememberRegistrationSource(courseId: number, source: RegistrationSource): void {
  if (!Number.isFinite(courseId) || courseId <= 0) return
  try {
    sessionStorage.setItem(`${KEY_PREFIX}${courseId}`, source)
  } catch {
    /* storage unavailable: the registration is then recorded without a source */
  }
}

export function rememberedRegistrationSource(courseId: number): RegistrationSource | null {
  if (!Number.isFinite(courseId) || courseId <= 0) return null
  try {
    const v = sessionStorage.getItem(`${KEY_PREFIX}${courseId}`)

    return isRegistrationSource(v) ? v : null
  } catch {
    return null
  }
}

/**
 * A visit to the program page. A plain visit (`share_link`) never replaces a source that says more (`dashboard_suggestion`, `whatsapp`)
 * remembered earlier in this session; an explicit `?src=wa` / `?src=dashboard` always does.
 */
export function rememberRegistrationSourceFromVisit(courseId: number, source: RegistrationSource): void {
  if (source === 'share_link') {
    const current = rememberedRegistrationSource(courseId)
    if (current === 'dashboard_suggestion' || current === 'whatsapp') return
  }
  rememberRegistrationSource(courseId, source)
}

/** The registration exists now (the server kept its source): nothing left to carry. */
export function forgetRegistrationSource(courseId: number): void {
  if (!Number.isFinite(courseId) || courseId <= 0) return
  try {
    sessionStorage.removeItem(`${KEY_PREFIX}${courseId}`)
  } catch {
    /* storage unavailable */
  }
}

/* ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
 * «مصدر رابط التسجيل»: the platform link (`?via=CODE`, made in «مواد النشر والروابط») a visitor opened.
 *
 * The code is remembered per ITEM (a course/workshop by its course id, a learning path by its id) in this browser tab only, so it survives
 * the login / sign-up detour and the return from Stripe (`?payment=cancelled`), and is sent as `source_code` by that item's own
 * register / checkout / enroll call. A code is never sent for another item: the key names the item, and the server ignores a code that
 * is not this item's anyway. It is forgotten once the registration is active (a free registration, a free checkout, a path enrolment,
 * «already registered», or the page saying the visitor is enrolled); a paid checkout keeps it until then, so a retried payment still
 * carries it.
 * ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────── */

/** The query parameter a platform link carries (the server's `link_query_param`). */
export const VIA_QUERY_PARAM = 'via'

/** What a remembered code belongs to: `course` (a workshop or a course, both `courses` rows) or a learning `path`. */
export type ViaItemKind = 'course' | 'path'

const VIA_KEY_PREFIX = 'emc:registration-via:'

/** The server's code shape (`PlatformLinkService::normalizeCode`): 4–16 lowercase letters or digits; anything else is no code. */
export function normalizeViaCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const code = raw.trim().toLowerCase()

  return /^[a-z0-9]{4,16}$/.test(code) ? code : null
}

/** The platform link code in a page's query string (`?via=`), or null. */
export function viaCodeFromSearch(search: string): string | null {
  try {
    return normalizeViaCode(new URLSearchParams(search).get(VIA_QUERY_PARAM))
  } catch {
    return null
  }
}

function viaKey(kind: ViaItemKind, id: number): string | null {
  return Number.isInteger(id) && id > 0 ? `${VIA_KEY_PREFIX}${kind}:${id}` : null
}

export function rememberViaCode(kind: ViaItemKind, id: number, code: string): void {
  const key = viaKey(kind, id)
  const clean = normalizeViaCode(code)
  if (!key || !clean) return
  try {
    sessionStorage.setItem(key, clean)
  } catch {
    /* storage unavailable: the registration is then recorded as «الرابط العام» */
  }
}

/** A visit to the item's public page: a `?via=` code there (the latest link opened wins); a visit without one changes nothing. */
export function rememberViaFromVisit(kind: ViaItemKind, id: number, search: string): void {
  const code = viaCodeFromSearch(search)
  if (code) rememberViaCode(kind, id, code)
}

export function rememberedViaCode(kind: ViaItemKind, id: number | null | undefined): string | null {
  const key = typeof id === 'number' ? viaKey(kind, id) : null
  if (!key) return null
  try {
    return normalizeViaCode(sessionStorage.getItem(key))
  } catch {
    return null
  }
}

export function forgetViaCode(kind: ViaItemKind, id: number | null | undefined): void {
  const key = typeof id === 'number' ? viaKey(kind, id) : null
  if (!key) return
  try {
    sessionStorage.removeItem(key)
  } catch {
    /* storage unavailable */
  }
}

/** `body` plus `source_code` when a code is remembered for THIS item (unless the caller already named one). */
export function withViaSourceCode<T extends object>(kind: ViaItemKind, id: number | null | undefined, body: T): T & { source_code?: string } {
  if ((body as { source_code?: unknown }).source_code) return body as T & { source_code?: string }
  const code = rememberedViaCode(kind, id)

  return code ? { ...body, source_code: code } : body
}
