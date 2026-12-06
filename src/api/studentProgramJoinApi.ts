import apiClient from './axios'

/**
 * The signed-in participant's own program surfaces on the dashboard:
 * - `GET /student/program-join-cards`: the meetings this account may join now or soon (the server applies the same rules as the join
 *   itself). Never carries a meeting link: only the join POST (`joinProgram`) returns one.
 * - `GET /student/workshop-suggestions`: up to two workshops this account could still register for, with the action the SERVER chose.
 * - `POST /student/workshop-suggestions/{course}/seen`: product measurement of this account's own dashboard (no-op when not suggestable).
 * - `POST /student/workshop-suggestions/{course}/engage`: a click on a suggestion's action. The server records it and later decides
 *   on its own whether a registration counts as «اقتراح اللوحة» (the client's `source` claim alone is no longer trusted).
 * Every call is quiet (`skipErrorToast`): the dashboard hides a section it could not load instead of toasting.
 */

const QUIET = { skipErrorToast: true } as Record<string, unknown>

function rec(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v : null
}

function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : Number.NaN

  return Number.isFinite(n) ? n : null
}

function isInstant(v: string | null): v is string {
  return v !== null && Number.isFinite(Date.parse(v))
}

/** `{ data: {...} }`, `{ data: [...] , server_now }` and a bare body all lead to the same record. */
function envelope(body: unknown): Record<string, unknown> {
  const top = rec(body) ?? {}
  const inner = rec(top.data)
  if (inner && ('items' in inner || 'server_now' in inner)) return { ...top, ...inner }
  if (Array.isArray(top.data) && !Array.isArray(top.items)) return { ...top, items: top.data }

  return top
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Join cards
// ---------------------------------------------------------------------------------------------------------------------------------

export type JoinCardBlock = 'EMAIL_NOT_VERIFIED' | 'NO_LINK'

export type JoinCardItem = {
  course: { id: number; slug: string; title: string; kind: 'workshop' | 'course'; coverUrl: string | null }
  occurrence: { id: number; code: string | null; title: string | null; startsAt: string; endsAt: string; opensAt: string }
  /** The server's state when it answered; the client moves `upcoming` → `open` at `opensAt` on its own clock (offset to the server's). */
  state: 'upcoming' | 'open'
  blocked: JoinCardBlock | null
  join: { slug: string; code: string | null }
}

export type JoinCards = {
  /** The server's clock at answer time (ISO UTC); null when absent, then the browser clock is used. */
  serverNow: string | null
  /** The zone saved on the account (`users.timezone`), else null. */
  timezoneHint: string | null
  items: JoinCardItem[]
}

function normalizeJoinCard(raw: unknown): JoinCardItem | null {
  const r = rec(raw)
  if (!r) return null
  const c = rec(r.course) ?? {}
  const o = rec(r.occurrence) ?? {}
  const j = rec(r.join) ?? {}
  const courseId = num(c.id)
  const slug = str(c.slug)
  const occurrenceId = num(o.id)
  const startsAt = str(o.starts_at)
  const endsAt = str(o.ends_at)
  const opensAt = str(o.opens_at) ?? startsAt
  if (courseId === null || !slug || occurrenceId === null || !isInstant(startsAt) || !isInstant(endsAt) || !isInstant(opensAt)) return null
  const blockedRaw = str(r.blocked)

  return {
    course: { id: courseId, slug, title: str(c.title) ?? '', kind: c.kind === 'course' ? 'course' : 'workshop', coverUrl: str(c.cover_url) },
    occurrence: { id: occurrenceId, code: str(o.code), title: str(o.title), startsAt, endsAt, opensAt },
    state: r.state === 'open' ? 'open' : 'upcoming',
    blocked: blockedRaw === 'EMAIL_NOT_VERIFIED' || blockedRaw === 'NO_LINK' ? blockedRaw : null,
    join: { slug: str(j.slug) ?? slug, code: str(j.code) ?? (c.kind === 'course' ? str(o.code) : null) },
  }
}

export function normalizeJoinCards(body: unknown): JoinCards {
  const d = envelope(body)
  const items = (Array.isArray(d.items) ? d.items : [])
    .map(normalizeJoinCard)
    .filter((i): i is JoinCardItem => i !== null)
    .sort((a, b) => Date.parse(a.occurrence.opensAt) - Date.parse(b.occurrence.opensAt))
  const serverNow = str(d.server_now)

  return { serverNow: isInstant(serverNow) ? serverNow : null, timezoneHint: str(d.timezone_hint), items }
}

export async function fetchProgramJoinCards(): Promise<JoinCards> {
  const res = await apiClient.get<unknown>('/student/program-join-cards', QUIET)

  return normalizeJoinCards(res.data)
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Workshop suggestions
// ---------------------------------------------------------------------------------------------------------------------------------

/**
 * `verify_email`: an unverified account whose earlier GUEST registration (same email) for this workshop can only be linked to it
 * after verification. Not an engage action: the card offers the verification email instead.
 */
export type SuggestionCta = 'register_and_join' | 'details_and_register' | 'pay' | 'request' | 'pending' | 'verify_email'

const CTAS: readonly SuggestionCta[] = ['register_and_join', 'details_and_register', 'pay', 'request', 'pending', 'verify_email']

export type RegistrationMode = 'instant' | 'payment' | 'approval'

export type WorkshopSuggestion = {
  course: { id: number; slug: string; title: string; coverUrl: string | null; benefit: string | null }
  occurrence: { id: number; code: string | null; startsAt: string; endsAt: string; opensAt: string }
  liveNow: boolean
  joinOpen: boolean
  registration: { mode: RegistrationMode; price: number | null; currency: string | null; status: 'none' | 'pending' }
  cta: SuggestionCta
  /** The server's Arabic reason for the action (set with `verify_email`), otherwise null. */
  reasonAr: string | null
}

export type WorkshopSuggestions = { serverNow: string | null; timezoneHint: string | null; items: WorkshopSuggestion[] }

function normalizeSuggestion(raw: unknown): WorkshopSuggestion | null {
  const r = rec(raw)
  if (!r) return null
  const c = rec(r.course) ?? {}
  const o = rec(r.occurrence) ?? {}
  const g = rec(r.registration) ?? {}
  const courseId = num(c.id)
  const slug = str(c.slug)
  const startsAt = str(o.starts_at)
  const endsAt = str(o.ends_at)
  const opensAt = str(o.opens_at) ?? startsAt
  const ctaRaw = str(r.cta)
  // the action is the server's decision: an item without a known one is not shown rather than guessed
  if (courseId === null || !slug || !isInstant(startsAt) || !isInstant(endsAt) || !isInstant(opensAt) || !ctaRaw || !(CTAS as readonly string[]).includes(ctaRaw)) {
    return null
  }
  const mode: RegistrationMode = g.mode === 'payment' ? 'payment' : g.mode === 'approval' ? 'approval' : 'instant'
  const benefit = str(c.benefit)

  return {
    course: { id: courseId, slug, title: str(c.title) ?? '', coverUrl: str(c.cover_url), benefit: benefit ? benefit.slice(0, 160) : null },
    occurrence: { id: num(o.id) ?? 0, code: str(o.code), startsAt, endsAt, opensAt },
    liveNow: r.live_now === true,
    joinOpen: r.join_open === true,
    registration: { mode, price: num(g.price), currency: str(g.currency), status: g.status === 'pending' ? 'pending' : 'none' },
    cta: ctaRaw as SuggestionCta,
    reasonAr: str(r.reason_ar),
  }
}

export function normalizeWorkshopSuggestions(body: unknown): WorkshopSuggestions {
  const d = envelope(body)
  const serverNow = str(d.server_now)

  return {
    serverNow: isInstant(serverNow) ? serverNow : null,
    timezoneHint: str(d.timezone_hint),
    items: (Array.isArray(d.items) ? d.items : []).map(normalizeSuggestion).filter((i): i is WorkshopSuggestion => i !== null).slice(0, 2),
  }
}

export async function fetchWorkshopSuggestions(): Promise<WorkshopSuggestions> {
  const res = await apiClient.get<unknown>('/student/workshop-suggestions', QUIET)

  return normalizeWorkshopSuggestions(res.data)
}

/** Best effort: a failed report is never shown to the participant. */
export async function reportSuggestionSeen(courseId: number): Promise<void> {
  try {
    await apiClient.post(`/student/workshop-suggestions/${courseId}/seen`, {}, QUIET)
  } catch {
    /* measurement only */
  }
}

/** The actions the engage endpoint accepts (anything else is a 422 there, so it is not sent). */
export type EngageCta = Extract<SuggestionCta, 'register_and_join' | 'details_and_register' | 'pay' | 'pending'>

const ENGAGE_CTAS: readonly SuggestionCta[] = ['register_and_join', 'details_and_register', 'pay', 'pending']

/** How long a click waits for the engage report before the action goes ahead anyway. */
export const ENGAGE_TIMEOUT_MS = 3000

export function isEngageCta(cta: SuggestionCta): cta is EngageCta {
  return ENGAGE_CTAS.includes(cta)
}

/**
 * Records a click on a suggestion's action, BEFORE the action itself (register / navigate / checkout), so the server has the
 * engagement when the registration is created. Awaited by the caller but never longer than ENGAGE_TIMEOUT_MS: the call is raced
 * against the timer (an abort alone is not seen while the request still waits in the client's request interceptors, e.g. the
 * session gate) and aborted then. It never rejects: a failed report must not block the participant.
 */
export async function reportSuggestionEngaged(courseId: number, cta: SuggestionCta): Promise<void> {
  if (!isEngageCta(cta)) return
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      controller.abort()
      resolve()
    }, ENGAGE_TIMEOUT_MS)
  })
  const call = apiClient.post(`/student/workshop-suggestions/${courseId}/engage`, { cta }, { ...QUIET, signal: controller.signal }).then(
    () => undefined,
    () => undefined, // attribution only: the action goes ahead
  )
  try {
    await Promise.race([call, deadline])
  } finally {
    clearTimeout(timer)
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Refresh signal (the dashboard shell, the sticky card and the suggestions all listen)
// ---------------------------------------------------------------------------------------------------------------------------------

export const PROGRAM_JOIN_REFRESH_EVENT = 'emc-program-join-refresh' as const

export function notifyProgramJoinRefresh(): void {
  try {
    window.dispatchEvent(new CustomEvent(PROGRAM_JOIN_REFRESH_EVENT))
  } catch {
    /* ignore */
  }
}
