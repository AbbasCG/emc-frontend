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
 * «مصدر رابط التسجيل»: the platform links (`?via=CODE`, made in «مواد النشر والروابط») a visitor opened — the CLAIM (contract v3 §2).
 *
 * Attribution is first-touch. Per program (a workshop or course by its course id, a learning path by its id) the browser keeps up to 3
 * CANDIDATES in localStorage (`emc.via.v1`): the first link opened, then later ones, each with the moment it was first seen. They
 * survive the login / sign-up detour, the verification link opened in a NEW tab, and the return from Stripe (`?payment=cancelled`).
 * Several are kept because the first may turn out unknown, another program's or deactivated; the server picks the earliest VALID one.
 *
 * - The window (30 days unless the server says otherwise) comes from the PUBLIC program payload (`attribution_window_days`) or the
 *   `/source-claims` answer, and is stored with the candidates. Expired candidates are dropped whenever the store is read.
 * - A visit without `?via=` changes nothing. The same code twice changes nothing. A 4th code for a program is not kept.
 * - Register / checkout / enroll send ONE claim (`source_code` + `source_seen_at`): the earliest candidate of THAT program. Nothing is
 *   cleared after a call; a candidate goes when it expires, when `/source-claims` rejects it (`invalid` / `expired`), or at sign-out.
 * - At most 50 programs are kept (the oldest go first). A moment in the future (a clock moved back) is stored as now.
 * - Older stores are moved in once: the v1 map `{key: {code, seen_at}}`, and codes an older build kept in sessionStorage
 *   (`emc:registration-via:{course|path}:{id}`), removed only after the store was written.
 * ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────── */

/** The query parameter a platform link carries (the server's `link_query_param`). */
export const VIA_QUERY_PARAM = 'via'

/** What a remembered code belongs to: `course` (a workshop or a course, both `courses` rows) or a learning `path`. */
export type ViaItemKind = 'course' | 'path'

/** The server's item type for a claim (`POST /marketing/source-claims`). */
export type ClaimItemType = 'course' | 'learning_path'

/** One remembered platform link for one program. `seenAt`: ISO-8601 UTC, the moment it was first opened. */
export interface ViaClaim {
  itemType: ClaimItemType
  itemId: number
  code: string
  seenAt: string
}

/**
 * The store: `{ v: 2, window_days, owner_id?, entries: { "<item_type>:<item_id>": [ { code, seen_at } … up to 3, earliest first ] } }`.
 * `owner_id` binds the candidates to the account they were handed to, so a session that ended without `logout()` (expired token, a
 * 401 elsewhere) never passes them to the next account signing in on this browser.
 */
export const VIA_STORE_KEY = 'emc.via.v1'
const STORE_VERSION = 2
/** Older builds: `emc:registration-via:{course|path}:{id}` → the bare code, in sessionStorage. */
const LEGACY_VIA_KEY_PREFIX = 'emc:registration-via:'

export const DEFAULT_VIA_CLAIM_DAYS = 30
/** Candidates kept per program. */
export const VIA_MAX_CANDIDATES = 3
/** At most this many programs are kept; the oldest claims go first. */
export const VIA_STORE_MAX_ENTRIES = 50
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_CLAIM_DAYS = 365

function windowDaysOrNull(days: unknown): number | null {
  const n = typeof days === 'number' ? days : typeof days === 'string' && days.trim() !== '' ? Number(days) : Number.NaN

  return Number.isInteger(n) && n >= 1 && n <= MAX_CLAIM_DAYS ? n : null
}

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

const ITEM_TYPE: Record<ViaItemKind, ClaimItemType> = { course: 'course', path: 'learning_path' }

function entryKey(kind: ViaItemKind, id: number | null | undefined): string | null {
  return typeof id === 'number' && Number.isInteger(id) && id > 0 ? `${ITEM_TYPE[kind]}:${id}` : null
}

function storage(kind: 'local' | 'session'): Storage | null {
  try {
    return typeof window === 'undefined' ? null : kind === 'local' ? window.localStorage : window.sessionStorage
  } catch {
    return null
  }
}

type Candidate = { code: string; seen_at: string }
/** `ownerId`: the account the candidates were last handed to (`/source-claims` answered while signed in); null = made while anonymous. */
type Store = { windowDays: number; entries: Record<string, Candidate[]>; ownerId: number | null }

const KEY_SHAPE = /^(course|learning_path):(\d{1,10})$/
const validKey = (k: string) => KEY_SHAPE.test(k) && Number(k.split(':')[1]) > 0
const seenMs = (c: Candidate) => Date.parse(c.seen_at)

/** A stored candidate still inside the window (a moment in the future is stored as now, so it ages normally). */
function validCandidate(v: unknown, now: number, windowMs: number): Candidate | null {
  if (!v || typeof v !== 'object') return null
  const code = normalizeViaCode((v as { code?: unknown }).code)
  const seen = (v as { seen_at?: unknown }).seen_at
  const at = typeof seen === 'string' ? Date.parse(seen) : Number.NaN
  if (!code || !Number.isFinite(at)) return null
  const clamped = Math.min(at, now)
  if (now - clamped > windowMs) return null

  return { code, seen_at: new Date(clamped).toISOString() }
}

/** Keeps the newest `VIA_STORE_MAX_ENTRIES` programs (by their earliest candidate); true when something was dropped. */
function capStore(store: Store, room = 0): boolean {
  const keys = Object.keys(store.entries)
  const over = keys.length + room - VIA_STORE_MAX_ENTRIES
  if (over <= 0) return false
  keys
    .sort((a, b) => seenMs(store.entries[a][0]) - seenMs(store.entries[b][0]))
    .slice(0, over)
    .forEach((k) => delete store.entries[k])

  return true
}

/** Writes the store; false when the browser refused (storage unavailable or full). */
function writeStore(store: Store): boolean {
  const local = storage('local')
  if (!local) return false
  try {
    const empty = Object.keys(store.entries).length === 0
    // nothing stored = nothing to pass on: the owner goes with the last candidate
    if (empty) store.ownerId = null
    if (empty && store.windowDays === DEFAULT_VIA_CLAIM_DAYS) local.removeItem(VIA_STORE_KEY)
    else
      local.setItem(
        VIA_STORE_KEY,
        JSON.stringify({
          v: STORE_VERSION,
          window_days: store.windowDays,
          ...(store.ownerId !== null ? { owner_id: store.ownerId } : {}),
          entries: store.entries,
        }),
      )

    return true
  } catch {
    /* storage unavailable or full: the registration is then recorded as «الرابط العام» */
    return false
  }
}

function legacyKeys(): string[] {
  const session = storage('session')
  const found: string[] = []
  if (!session) return found
  try {
    for (let i = 0; i < session.length; i++) {
      const k = session.key(i)
      if (k && k.startsWith(LEGACY_VIA_KEY_PREFIX)) found.push(k)
    }
  } catch {
    /* ignore */
  }

  return found
}

function removeLegacyKeys(keys: string[]): void {
  const session = storage('session')
  if (!session) return
  try {
    for (const k of keys) session.removeItem(k)
  } catch {
    /* ignore */
  }
}

/** Codes an older build kept in this tab's sessionStorage, moved in (a program that already has a candidate keeps it). */
function migrateLegacy(store: Store, now: number, keys: string[]): boolean {
  const session = storage('session')
  if (!session || keys.length === 0) return false
  let changed = false
  for (const k of keys) {
    let raw: string | null
    try {
      raw = session.getItem(k)
    } catch {
      return changed
    }
    const m = /^(course|path):(\d{1,10})$/.exec(k.slice(LEGACY_VIA_KEY_PREFIX.length))
    const code = normalizeViaCode(raw)
    const key = m ? entryKey(m[1] as ViaItemKind, Number(m[2])) : null
    if (!key || !code || store.entries[key]) continue
    store.entries[key] = [{ code, seen_at: new Date(now).toISOString() }]
    changed = true
  }

  return changed
}

/** The raw entries object of either shape: v2 `{v, window_days, entries}` or the v1 map `{key: {code, seen_at}}`. */
const ownerIdOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null)

function rawShape(
  parsed: unknown,
): { windowDays: number | null; ownerId: number | null; entries: Record<string, unknown>; upgraded: boolean } | null {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const p = parsed as Record<string, unknown>
  if (p.v === STORE_VERSION) {
    const entries = p.entries && typeof p.entries === 'object' && !Array.isArray(p.entries) ? (p.entries as Record<string, unknown>) : {}

    return { windowDays: windowDaysOrNull(p.window_days), ownerId: ownerIdOrNull(p.owner_id), entries, upgraded: false }
  }
  // v1: every value one candidate
  const entries: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(p)) entries[k] = [v]

  return { windowDays: null, ownerId: null, entries, upgraded: true }
}

/** The store as it is now: unreadable and expired candidates dropped (and written back), older shapes moved in. */
function readStore(now: number): Store {
  const local = storage('local')
  if (!local) return { windowDays: DEFAULT_VIA_CLAIM_DAYS, entries: {}, ownerId: null }
  let parsed: unknown
  let raw: string | null = null
  try {
    raw = local.getItem(VIA_STORE_KEY)
    parsed = raw ? JSON.parse(raw) : null
  } catch {
    parsed = null
  }
  const shape = rawShape(parsed)
  const store: Store = { windowDays: shape?.windowDays ?? DEFAULT_VIA_CLAIM_DAYS, entries: {}, ownerId: shape?.ownerId ?? null }
  const windowMs = store.windowDays * DAY_MS
  let changed = raw !== null && (!shape || shape.upgraded || (shape.windowDays === null && store.windowDays !== DEFAULT_VIA_CLAIM_DAYS))
  for (const [k, list] of Object.entries(shape?.entries ?? {})) {
    if (!validKey(k) || !Array.isArray(list)) {
      changed = true
      continue
    }
    const kept: Candidate[] = []
    for (const v of list) {
      const c = validCandidate(v, now, windowMs)
      if (!c || kept.some((x) => x.code === c.code) || kept.length >= VIA_MAX_CANDIDATES) {
        changed = true
        continue
      }
      // a future moment (or another spelling of it) is written back as stored, so it ages from now on
      if (c.seen_at !== (v as { seen_at?: unknown }).seen_at) changed = true
      kept.push(c)
    }
    kept.sort((a, b) => seenMs(a) - seenMs(b))
    if (kept.length > 0) store.entries[k] = kept
    else changed = true
  }
  const legacy = legacyKeys()
  if (migrateLegacy(store, now, legacy)) changed = true
  if (capStore(store)) changed = true
  if (store.ownerId !== null && Object.keys(store.entries).length === 0) {
    store.ownerId = null
    changed = true
  }
  const written = changed ? writeStore(store) : true
  if (written) removeLegacyKeys(legacy)

  return store
}

function claimOf(key: string, c: Candidate): ViaClaim {
  const [type, id] = key.split(':')

  return { itemType: type as ClaimItemType, itemId: Number(id), code: c.code, seenAt: c.seen_at }
}

/**
 * The window the server announces (`attribution_window_days` on the public program payload or the `/source-claims` answer), stored
 * with the candidates; anything not a whole number of days in 1..365 keeps the current one.
 */
export function setViaClaimWindowDays(days: unknown, now: number = Date.now()): void {
  const n = windowDaysOrNull(days)
  if (n === null) return
  const store = readStore(now)
  if (store.windowDays === n) return
  store.windowDays = n
  writeStore(store)
}

/** A public program payload (course, workshop, learning path, share): its top-level `attribution_window_days`, if any, is stored. */
export function rememberViaWindowFrom(body: unknown): void {
  if (body && typeof body === 'object' && !Array.isArray(body)) setViaClaimWindowDays((body as { attribution_window_days?: unknown }).attribution_window_days)
}

export function viaClaimWindowDays(now: number = Date.now()): number {
  return readStore(now).windowDays
}

/** This program's claim: its earliest candidate still inside the window, or null. */
export function rememberedViaClaim(kind: ViaItemKind, id: number | null | undefined, now: number = Date.now()): ViaClaim | null {
  const key = entryKey(kind, id)
  if (!key) return null
  const first = readStore(now).entries[key]?.[0]

  return first ? claimOf(key, first) : null
}

export function rememberedViaCode(kind: ViaItemKind, id: number | null | undefined): string | null {
  return rememberedViaClaim(kind, id)?.code ?? null
}

/** This program's candidates, earliest first. */
export function viaCandidates(kind: ViaItemKind, id: number | null | undefined, now: number = Date.now()): ViaClaim[] {
  const key = entryKey(kind, id)

  return key ? (readStore(now).entries[key] ?? []).map((c) => claimOf(key, c)) : []
}

/** Every program's claim (its earliest candidate). */
export function allViaClaims(now: number = Date.now()): ViaClaim[] {
  return Object.entries(readStore(now).entries).map(([k, list]) => claimOf(k, list[0]))
}

/** Every candidate of every program (sent after login, sign-up and e-mail verification; the server picks per program). */
export function allViaCandidates(now: number = Date.now()): ViaClaim[] {
  return Object.entries(readStore(now).entries).flatMap(([k, list]) => list.map((c) => claimOf(k, c)))
}

/** Candidates the server rejected for good (`invalid`, `expired`): removed, so the next earliest one becomes the claim. */
export function dropViaCandidates(rejected: Array<Pick<ViaClaim, 'itemType' | 'itemId' | 'code'>>, now: number = Date.now()): void {
  if (rejected.length === 0) return
  const store = readStore(now)
  let changed = false
  for (const r of rejected) {
    const key = `${r.itemType}:${r.itemId}`
    const list = store.entries[key]
    if (!list) continue
    const next = list.filter((c) => c.code !== r.code)
    if (next.length === list.length) continue
    changed = true
    if (next.length > 0) store.entries[key] = next
    else delete store.entries[key]
  }
  if (changed) writeStore(store)
}

/**
 * A platform link opened for this program. First-touch: true only when this code became the claim (no candidate yet). A later code is
 * kept as a further candidate (up to 3) in case the first is rejected; the same code again changes nothing. The store is read again
 * right before writing, so a candidate another tab made in the meantime wins.
 */
export function rememberViaCode(kind: ViaItemKind, id: number, code: string, now: number = Date.now()): boolean {
  const key = entryKey(kind, id)
  const clean = normalizeViaCode(code)
  if (!key || !clean) return false
  const store = readStore(now)
  const list = store.entries[key] ?? []
  if (list.some((c) => c.code === clean) || list.length >= VIA_MAX_CANDIDATES) return false
  if (list.length === 0) capStore(store, 1)
  store.entries[key] = [...list, { code: clean, seen_at: new Date(now).toISOString() }]

  return writeStore(store) && list.length === 0
}

/** A visit to the program's public page: a `?via=` code there may become a candidate; a visit without one changes nothing. */
export function rememberViaFromVisit(kind: ViaItemKind, id: number, search: string): void {
  const code = viaCodeFromSearch(search)
  if (code) rememberViaCode(kind, id, code)
}

/** Drops every expired candidate now (reading does it too). */
export function pruneExpiredViaClaims(now: number = Date.now()): void {
  readStore(now)
}

/** The account the stored candidates were handed to; null when they were made while anonymous (or nothing is stored). */
export function viaStoreOwnerId(now: number = Date.now()): number | null {
  return readStore(now).ownerId
}

/** After `/source-claims` answered for a signed-in account: the stored candidates now belong to it (see `viaStoreOwnerId`). */
export function setViaStoreOwner(userId: unknown, now: number = Date.now()): void {
  const id = ownerIdOrNull(userId)
  if (id === null) return
  const store = readStore(now)
  if (store.ownerId === id || Object.keys(store.entries).length === 0) return
  store.ownerId = id
  writeStore(store)
}

/** Signing out: this device's claims belong to the person who opened the links, never to the next account. */
export function clearViaClaims(): void {
  try {
    storage('local')?.removeItem(VIA_STORE_KEY)
  } catch {
    /* ignore */
  }
  removeLegacyKeys(legacyKeys())
}

/** `body` plus THIS program's claim (`source_code`, `source_seen_at`: its earliest candidate) unless the caller already named a code. */
export function withViaSourceCode<T extends object>(
  kind: ViaItemKind,
  id: number | null | undefined,
  body: T,
): T & { source_code?: string; source_seen_at?: string } {
  if ((body as { source_code?: unknown }).source_code) return body as T & { source_code?: string }
  const claim = rememberedViaClaim(kind, id)

  return claim ? { ...body, source_code: claim.code, source_seen_at: claim.seenAt } : body
}
