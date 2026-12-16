import apiClient from './axios'
import { USER_KEY } from '@/lib/impersonationSession'
import {
  allViaCandidates,
  dropViaCandidates,
  rememberViaFromVisit,
  setViaClaimWindowDays,
  setViaStoreOwner,
  viaCandidates,
  viaCodeFromSearch,
  viaStoreOwnerId,
  type ClaimItemType,
  type ViaClaim,
  type ViaItemKind,
} from '@/utils/registrationSource'

/**
 * POST /marketing/source-claims — the visitor's stored platform link claims (`emc.via.v1`) handed to the server once the person is
 * signed in, so first-touch survives a NEW browser or device (the verification link opened elsewhere, Stripe on another device).
 *
 * Sent right after login and sign-up (every stored candidate, whole programs, the most recent first, at most 20), after a successful
 * e-mail verification once the session is known, and on a page view with `?via=` by a signed-in person (that program's candidates).
 * Contract v3: several candidates per program; the server keeps the earliest VALID one and lists the others in `ignored` by request
 * index — `invalid` / `expired` ones are dropped from the store (the next earliest becomes the claim), `not_earliest` ones stay. The
 * answer's `meta.attribution_window_days` updates the stored window.
 *
 * Never blocks the UI and never ends the visit: the call is marked `skipAuthRedirect` (a 401 clears nothing and leaves the page alone)
 * and every failure (401, 403 while impersonating, 429, network) resolves to null. A candidate already sent in this page's life is not
 * sent again (effects that rerun, StrictMode).
 *
 * Owner: a successful answer binds the store to the signed-in account (`owner_id`). Login and sign-up clear a store bound to ANOTHER
 * account before sharing (`claimsBelongToAnotherAccount`), so a session that ended without `logout()` passes nothing on. Candidates
 * made while anonymous have no owner and go to the first account that signs in.
 */

const MAX_CLAIMS = 20

export interface SourceClaimKept {
  /** The request index of the chosen candidate. */
  index: number | null
  itemType: ClaimItemType
  itemId: number
  claimedAt: string | null
  result: 'recorded' | 'existing_kept' | null
}

export interface SourceClaimIgnored {
  index: number
  reason: 'invalid' | 'expired' | 'not_earliest' | null
}

export interface SourceClaimsResult {
  kept: SourceClaimKept[]
  ignored: SourceClaimIgnored[]
  windowDays: number | null
}

type Raw = Record<string, unknown>
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)

const indexOrNull = (v: unknown): number | null => {
  const n = Number(v)

  return v !== null && v !== '' && Number.isInteger(n) && n >= 0 ? n : null
}

export function normalizeSourceClaimsResult(body: unknown): SourceClaimsResult {
  const d = obj(obj(body).data)
  const days = Number(obj(obj(body).meta).attribution_window_days)

  return {
    kept: arr(d.kept)
      .map((x): SourceClaimKept | null => {
        const r = obj(x)
        const itemType = r.item_type === 'course' || r.item_type === 'learning_path' ? r.item_type : null
        const itemId = Number(r.item_id)
        if (!itemType || !Number.isInteger(itemId) || itemId <= 0) return null

        return {
          index: indexOrNull(r.index),
          itemType,
          itemId,
          claimedAt: strOrNull(r.claimed_at),
          result: r.result === 'recorded' || r.result === 'existing_kept' ? r.result : null,
        }
      })
      .filter((x): x is SourceClaimKept => x !== null),
    ignored: arr(d.ignored)
      .map((x): SourceClaimIgnored | null => {
        const r = obj(x)
        const index = indexOrNull(r.index)
        if (index === null) return null

        return { index, reason: r.reason === 'invalid' || r.reason === 'expired' || r.reason === 'not_earliest' ? r.reason : null }
      })
      .filter((x): x is SourceClaimIgnored => x !== null),
    windowDays: Number.isInteger(days) && days >= 1 && days <= 365 ? days : null,
  }
}

/** The signed-in account as stored by the auth context (`emc_user`), or null. */
function storedUserId(): number | null {
  try {
    const raw = localStorage.getItem(USER_KEY)
    const id = raw ? Number((JSON.parse(raw) as { id?: unknown } | null)?.id) : Number.NaN

    return Number.isInteger(id) && id > 0 ? id : null
  } catch {
    return null
  }
}

/** True when the stored candidates were handed to an account other than `userId` (anonymous candidates belong to nobody). */
export function claimsBelongToAnotherAccount(userId: number | null | undefined): boolean {
  const owner = viaStoreOwnerId()

  return owner !== null && owner !== userId
}

/** `type:id|code` of every claim sent (or being sent) in this page's life. */
const sent = new Set<string>()
const sentKey = (c: ViaClaim) => `${c.itemType}:${c.itemId}|${c.code}`

/** Signing out: the next account starts with nothing marked as sent. */
export function resetSentSourceClaims(): void {
  sent.clear()
}

/**
 * The request list: candidates not sent yet, grouped by program (a program's candidates always travel together, earliest first, so
 * the server can pick the earliest valid one), the programs seen most recently first, whole programs only, at most 20.
 */
function requestList(claims: ViaClaim[]): ViaClaim[] {
  const groups = new Map<string, ViaClaim[]>()
  for (const c of claims) {
    if (sent.has(sentKey(c))) continue
    const k = `${c.itemType}:${c.itemId}`
    groups.set(k, [...(groups.get(k) ?? []), c])
  }
  const ordered = [...groups.values()]
    .map((g) => g.sort((a, b) => Date.parse(a.seenAt) - Date.parse(b.seenAt)))
    .sort((a, b) => Date.parse(b[0].seenAt) - Date.parse(a[0].seenAt))
  const list: ViaClaim[] = []
  for (const g of ordered) if (list.length + g.length <= MAX_CLAIMS) list.push(...g)

  return list
}

/**
 * Sends the given candidates not sent yet (see `requestList`). Nothing left → no request. Never throws. A failed call un-marks its
 * candidates so a later moment (another login, another visit) may try again. Candidates the server rejected for good are dropped.
 */
export async function sendSourceClaims(claims: ViaClaim[], ownerId: number | null = storedUserId()): Promise<SourceClaimsResult | null> {
  // another account's candidates are never sent for this one (login / sign-up clear them; this covers every other caller)
  if (claimsBelongToAnotherAccount(ownerId)) return null
  const list = requestList(claims)
  if (list.length === 0) return null
  list.forEach((c) => sent.add(sentKey(c)))
  try {
    const res = await apiClient.post(
      '/marketing/source-claims',
      { claims: list.map((c) => ({ item_type: c.itemType, item_id: c.itemId, code: c.code, seen_at: c.seenAt })) },
      { skipErrorToast: true, skipAuthRedirect: true },
    )

    const result = normalizeSourceClaimsResult(res.data)
    if (result.windowDays !== null) setViaClaimWindowDays(result.windowDays)
    if (ownerId !== null) setViaStoreOwner(ownerId)
    dropViaCandidates(
      result.ignored
        .filter((x) => (x.reason === 'invalid' || x.reason === 'expired') && list[x.index])
        .map((x) => list[x.index]),
    )

    return result
  } catch {
    list.forEach((c) => sent.delete(sentKey(c)))

    return null
  }
}

/** After login, sign-up or a successful e-mail verification: the stored candidates (see `requestList`). */
export function shareStoredSourceClaims(ownerId: number | null = storedUserId()): Promise<SourceClaimsResult | null> {
  return sendSourceClaims(allViaCandidates(), ownerId)
}

/**
 * A visit to a program's public page: a `?via=` there may become the stored claim (first-touch). When the visitor is signed in (the
 * auth context has finished loading and holds a user: `signedIn`) and the address carries a `?via=`, the program's stored candidates
 * (the earliest first, which may be an older link than this) are sent too. The window itself comes from the page payload (the
 * public fetchers store `attribution_window_days`).
 */
export function captureViaVisit(kind: ViaItemKind, id: number, search: string, signedIn: boolean): void {
  rememberViaFromVisit(kind, id, search)
  if (!signedIn || !viaCodeFromSearch(search)) return
  const candidates = viaCandidates(kind, id)
  if (candidates.length > 0) void sendSourceClaims(candidates)
}
