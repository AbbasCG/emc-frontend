/**
 * A one-session workshop's meeting link is never sent to the student: the API sends `join_url` instead, the EMC program page that holds
 * the «انضم الآن» button. Returns that page as an in-app route (`/programs/:slug`), or null when the value is not a program page
 * (so an external address is never navigated to from here).
 */
export function toProgramJoinPath(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim() === '') return null
  let pathname: string
  try {
    pathname = new URL(value.trim(), 'https://emc.invalid').pathname
  } catch {
    return null
  }

  return /^\/programs\/[^/]+(?:\/sessions\/[^/]+)?\/?$/.test(pathname) ? pathname.replace(/\/$/, '') : null
}

/** The `join_url` of a 409 USE_PROGRAM_JOIN answer, as an in-app route; null for any other error. */
export function programJoinPathFromError(err: unknown): string | null {
  const response = (err as { response?: { status?: number; data?: unknown } } | null)?.response
  const body = response?.data
  if (response?.status !== 409 || !body || typeof body !== 'object') return null
  const rec = body as Record<string, unknown>
  const data = rec.data && typeof rec.data === 'object' ? (rec.data as Record<string, unknown>) : {}
  if ((rec.code ?? data.code) !== 'USE_PROGRAM_JOIN') return null

  return toProgramJoinPath(rec.join_url ?? data.join_url)
}
