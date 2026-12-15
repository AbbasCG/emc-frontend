import { useEffect, useState } from 'react'
import { fetchMembers, toContentError, type Member } from '@/api/marketingContentApi'
import { useOptionalAuth } from '@/contexts/AuthContext'

/**
 * Active members of the marketing department, for the pickers (content owner, designer, platform owner / backup, the owner
 * filter). Read once per signed-in identity and shared by every picker; the server still validates each choice. A change of
 * user (logout, login, impersonation) drops the list.
 */

let cache: { owner: number | null; list: Promise<Member[]> } | null = null

/** Test hook: forget the cached list. */
export function resetMembersCache(): void {
  cache = null
}

export function useMarketingMembers(enabled = true): { members: Member[]; loading: boolean; error: string | null } {
  const owner = useOptionalAuth()?.user?.id ?? null
  const [state, setState] = useState<{ members: Member[]; loading: boolean; error: string | null }>({ members: [], loading: enabled, error: null })

  useEffect(() => {
    if (!enabled) return
    let alive = true
    if (!cache || cache.owner !== owner) {
      const entry = {
        owner,
        list: fetchMembers().catch((e) => {
          if (cache === entry) cache = null
          throw e
        }),
      }
      cache = entry
    }
    cache.list.then(
      (members) => alive && setState({ members, loading: false, error: null }),
      (e) => alive && setState({ members: [], loading: false, error: toContentError(e).message }),
    )

    return () => {
      alive = false
    }
  }, [enabled, owner])

  return state
}
