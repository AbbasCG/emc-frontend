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
