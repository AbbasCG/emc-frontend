import type { EligiblePageEntry } from '@/api/accessControlApi'
import type { OwnerGrant } from '@/api/ownerPageGrantsApi'
import type { PageAccessCatalog } from '@/api/pageAccessCatalogApi'
import type { PageAccessSelectorRow } from '@/components/access-control/PageAccessSelector'

/**
 * Build selector rows from BACKEND METADATA ONLY.
 *
 * The full catalog is used as the row list so protected capabilities stay
 * VISIBLE BUT LOCKED (a silently missing row would leave an administrator
 * wondering whether a page exists at all). A row is locked purely because the
 * backend left it out of the `eligible` / `grantable` set it returned for this
 * context — the frontend never decides "finance pages are forbidden" or any
 * other hardcoded rule, and never re-derives eligibility.
 *
 * PAGE ACCESS != BUSINESS AUTHORIZATION — these rows describe page exposure only.
 */
export function buildSelectorRows(
  catalog: PageAccessCatalog | null,
  eligible: EligiblePageEntry[],
  lockedReasonAr: string,
  /**
   * Phase 2G.2 — when supplied, AUTHENTICATED BASELINE rows render locked with
   * this reason instead of as an editable default.
   *
   * Passed by the Role and Department editors: those pages are already granted
   * to every authenticated account by the catalog, so showing them as a
   * checkbox would falsely imply the role/department is what grants them — and
   * unchecking would look like it revokes a global baseline it cannot touch.
   * The User override editor deliberately does NOT pass it, because per-user
   * ALLOW/DENY semantics are unchanged by Phase 2G.2.
   */
  baselineLockedReasonAr?: string,
): PageAccessSelectorRow[] {
  const eligibleKeys = new Set(eligible.map((e) => e.key))

  // Preferred path: render every catalog capability, locking the ineligible ones.
  if (catalog && catalog.pages.length > 0) {
    return catalog.pages.map((p) => {
      const ineligible = !eligibleKeys.has(p.key)
      const baselineLocked = Boolean(baselineLockedReasonAr) && p.authenticatedBaseline
      const locked = ineligible || baselineLocked
      return {
        key: p.key,
        labelAr: p.labelAr,
        category: p.category,
        categoryLabelAr: p.categoryLabelAr,
        riskLevel: p.riskLevel,
        primaryRoute: p.primaryRoute,
        routePatterns: p.routePatterns,
        locked,
        lockedReasonAr:
          ineligible ? lockedReasonAr
          : baselineLocked ? baselineLockedReasonAr
          : undefined,
      }
    })
  }

  // Fallback: the catalog call is unavailable to this viewer or failed. The
  // endpoint's own eligible set is still authoritative and fully usable — the
  // UI simply cannot show the locked rows alongside it.
  return eligible.map((e) => ({
    key: e.key,
    labelAr: e.labelAr,
    category: e.category,
    categoryLabelAr: e.categoryLabelAr,
    riskLevel: e.riskLevel,
    locked: false,
  }))
}

/**
 * The locked-row text of a platform-owner grant. The reason is shown only when the server sends it (owner / super_admin
 * viewers); a grant that no longer applies says so.
 */
export function ownerGrantLockReason(grant: OwnerGrant): string {
  let text = grant.state === 'deny' ? 'منعها مالك المنصة' : 'منحها مالك المنصة'
  if (grant.reason) text += ` — ${grant.reason}`
  if (!grant.effective) text += ' — غير سارية حاليًا'
  return text
}

/**
 * Lock every row the platform owner decided for this subject (the caller passes only the grants of the audience shown).
 *
 * Such a page is never in the ordinary defaults / overrides, so it stays out of the editor's `value` and out of every ordinary
 * save; the row only SHOWS the owner's state (`lockedState`) with the owner's reason. A granted page the row list does not
 * carry (the catalog was unavailable) is appended so the grant is still visible.
 */
export function applyOwnerGrantLocks(rows: PageAccessSelectorRow[], grants: OwnerGrant[]): PageAccessSelectorRow[] {
  if (grants.length === 0) return rows
  const byKey = new Map(grants.map((g) => [g.pageKey, g]))
  const out = rows.map((row) => {
    const grant = byKey.get(row.key)
    if (!grant) return row
    return {
      ...row,
      locked: true,
      lockedReasonAr: ownerGrantLockReason(grant),
      // a grant that no longer applies is never shown as open / checked
      lockedState: grant.effective ? grant.state : undefined,
    }
  })
  const present = new Set(rows.map((r) => r.key))
  for (const grant of grants) {
    if (present.has(grant.pageKey)) continue
    present.add(grant.pageKey)
    out.push({
      key: grant.pageKey,
      labelAr: grant.labelAr,
      category: 'owner_grants',
      categoryLabelAr: 'منحها مالك المنصة',
      riskLevel: 'SYSTEM_PROTECTED',
      locked: true,
      lockedReasonAr: ownerGrantLockReason(grant),
      lockedState: grant.effective ? grant.state : undefined,
    })
  }
  return out
}

/**
 * Re-base an editor's draft on a freshly fetched saved set (after an owner grant / withdrawal): the server's set wins, and an
 * unsaved edit (a key added or removed since the old saved set) is kept only for a key the server still reports as ordinary.
 * Owner-decided keys are never part of the draft.
 */
export function rebaseKeyDraft(
  oldSaved: string[],
  oldDraft: string[],
  newSaved: string[],
  ordinaryKeys: Iterable<string>,
  ownerKeys: Iterable<string> = [],
): string[] {
  const ordinary = new Set(ordinaryKeys)
  const owner = new Set(ownerKeys)
  const was = new Set(oldSaved)
  const now = new Set(oldDraft)
  const out = new Set(newSaved)
  for (const k of now) if (!was.has(k) && ordinary.has(k)) out.add(k)
  for (const k of was) if (!now.has(k) && ordinary.has(k)) out.delete(k)
  for (const k of owner) out.delete(k)
  return [...out]
}

/** The state-map variant of rebaseKeyDraft, for the user override editor (a missing key is DEFAULT). */
export function rebaseStateDraft<S extends string>(
  oldSaved: Record<string, S>,
  oldDraft: Record<string, S>,
  newSaved: Record<string, S>,
  ordinaryKeys: Iterable<string>,
  ownerKeys: Iterable<string> = [],
): Record<string, S> {
  const ordinary = new Set(ordinaryKeys)
  const out: Record<string, S> = { ...newSaved }
  for (const k of new Set([...Object.keys(oldSaved), ...Object.keys(oldDraft)])) {
    if (oldSaved[k] === oldDraft[k] || !ordinary.has(k)) continue
    if (oldDraft[k] === undefined) delete out[k]
    else out[k] = oldDraft[k]
  }
  for (const k of ownerKeys) delete out[k]
  return out
}

/** Stable comparison for dirty tracking of an unordered key set. */
export function sameKeySet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const set = new Set(a)
  return b.every((k) => set.has(k))
}

/** Stable comparison for the user override state map. */
export function sameStateMap(a: Record<string, string>, b: Record<string, string>): boolean {
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  return ka.every((k) => a[k] === b[k])
}
