import { useEffect, useState, useSyncExternalStore } from 'react'
import { fetchCampaign, type Campaign, type CampaignItem, type ProgramBlock } from '@/api/marketingContentApi'
import { fetchMaterialLinks, type MaterialType } from '@/api/marketingMaterialsApi'
import { useOptionalPageAccess } from '@/contexts/PageAccessContext'

/**
 * «إدارة روابط الورشة»: from a content card to the SAME program in «مواد النشر والروابط» (`?item=<type:id>` opens its window there).
 * The piece answer names its campaign only, so the campaign's program (`item`, with the materials type in `kind`) is read once per
 * campaign from GET /marketing/content/campaigns/{id} and kept for the session. The same read gives the card its program block
 * (description, axes and audience with their sources: `useCampaignProgram`).
 *
 * The reads are kept only while the tab stays in view: «إدارة الروابط» opens the materials page in a new tab, so when this tab
 * becomes visible or takes the focus again both caches are dropped and every mounted card reads its campaign and links afresh
 * (at most once per second; what the card showed stays until the new answer arrives).
 */

export const MATERIALS_PATH = '/dashboard/marketing/materials'
const MATERIAL_KINDS = ['workshop', 'course', 'path'] as const

/** The link's name by the program's kind (a workshop, a course or a learning path). */
export const PROGRAM_LINKS_LABELS: Record<(typeof MATERIAL_KINDS)[number], string> = {
  workshop: 'إدارة روابط الورشة',
  course: 'إدارة روابط الدورة',
  path: 'إدارة روابط المسار',
}

export interface ProgramLinks {
  href: string
  label: string
}

/** The materials page of a campaign's program, or null (no program, or a kind the materials page does not list). */
export function workshopLinksHref(item: CampaignItem | null | undefined): string | null {
  if (!item || !item.kind || !(MATERIAL_KINDS as readonly string[]).includes(item.kind) || !(item.id > 0)) return null

  return `${MATERIALS_PATH}?item=${item.kind}:${item.id}`
}

const cache = new Map<number, Promise<Campaign | null>>()

/** Test seam: forget what was read. */
export function resetWorkshopLinksCache() {
  cache.clear()
  linkStates.clear()
}

// Bumped each time the caches are dropped on coming back to the tab; the hooks read it so their effects run again.
let generation = 0
let lastRefresh = 0
const listeners = new Set<() => void>()
const REFRESH_GAP_MS = 1000

/** Drops both caches and asks every mounted card to read again (focus and visibility fire together: once per second at most). */
export function refreshWorkshopLinks(now = Date.now()) {
  if (now - lastRefresh < REFRESH_GAP_MS) return
  lastRefresh = now
  resetWorkshopLinksCache()
  generation += 1
  listeners.forEach((l) => l())
}

function onBack() {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
  refreshWorkshopLinks()
}

function subscribe(listener: () => void) {
  if (listeners.size === 0 && typeof window !== 'undefined') {
    window.addEventListener('focus', onBack)
    document.addEventListener('visibilitychange', onBack)
  }
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && typeof window !== 'undefined') {
      window.removeEventListener('focus', onBack)
      document.removeEventListener('visibilitychange', onBack)
    }
  }
}

function useReadGeneration(): number {
  return useSyncExternalStore(subscribe, () => generation, () => generation)
}

function campaignRead(id: number): Promise<Campaign | null> {
  let p = cache.get(id)
  if (!p) {
    p = fetchCampaign(id).then(
      (r) => r.campaign,
      () => {
        cache.delete(id)

        return null
      },
    )
    cache.set(id, p)
  }

  return p
}

/**
 * The «إدارة روابط الورشة» address for a card, or null: only for a campaign tied to a program, and only when the viewer may open
 * «مواد النشر والروابط» (page access; without a manifest opinion the link shows and the page itself authorizes).
 */
export function useWorkshopLinksHref(campaign: { id: number; linked_to_program: boolean } | null | undefined): ProgramLinks | null {
  const access = useOptionalPageAccess()
  const allowed = !access || access.canAccessPath(MATERIALS_PATH) !== false
  const id = campaign && campaign.linked_to_program && allowed ? campaign.id : null
  const [found, setFound] = useState<{ id: number; links: ProgramLinks | null } | null>(null)
  const gen = useReadGeneration()

  useEffect(() => {
    if (id === null) return
    let live = true
    void campaignRead(id).then((campaign) => {
      const item = campaign?.item ?? null
      const href = workshopLinksHref(item)
      if (live) setFound({ id, links: href && item?.kind ? { href, label: PROGRAM_LINKS_LABELS[item.kind as keyof typeof PROGRAM_LINKS_LABELS] } : null })
    })

    return () => {
      live = false
    }
  }, [id, gen])

  return id !== null && found?.id === id ? found.links : null
}

/** The program block of a campaign and the program's kind (workshop / course / path, from the campaign's `item`). */
export interface CampaignProgram {
  program: ProgramBlock
  kind: string | null
}

/**
 * The program block of the card's campaign with its kind (one shared read per campaign), or null: no program, not read yet, or the
 * read failed.
 */
export function useCampaignProgramInfo(campaign: { id: number; linked_to_program: boolean } | null | undefined): CampaignProgram | null {
  const id = campaign && campaign.linked_to_program ? campaign.id : null
  const [found, setFound] = useState<{ id: number; info: CampaignProgram | null } | null>(null)
  const gen = useReadGeneration()

  useEffect(() => {
    if (id === null) return
    let live = true
    void campaignRead(id).then((c) => {
      if (live) setFound({ id, info: c?.program ? { program: c.program, kind: c.item?.kind ?? null } : null })
    })

    return () => {
      live = false
    }
  }, [id, gen])

  return id !== null && found?.id === id ? found.info : null
}

/** The program block of the card's campaign (one shared read per campaign), or null. */
export function useCampaignProgram(campaign: { id: number; linked_to_program: boolean } | null | undefined): ProgramBlock | null {
  return useCampaignProgramInfo(campaign)?.program ?? null
}

/** How the program's own start is named, by its kind: never to be confused with a piece's publish date. */
export function programDateLabel(kind: string | null | undefined): string {
  return kind === 'workshop' ? 'موعد الورشة' : kind === 'course' ? 'موعد بدء الدورة' : kind === 'path' ? 'موعد بدء المسار' : 'موعد البرنامج'
}

/** A platform's registration link for the program, as «مواد النشر والروابط» keeps it. */
export type PlatformLinkState = 'active' | 'paused' | 'missing'

const linkStates = new Map<number, Promise<Record<string, PlatformLinkState> | null>>()

function programLinkStates(campaignId: number): Promise<Record<string, PlatformLinkState> | null> {
  let p = linkStates.get(campaignId)
  if (!p) {
    p = campaignRead(campaignId)
      .then((c) => {
        const item = c?.item
        if (!item || !item.kind || !(MATERIAL_KINDS as readonly string[]).includes(item.kind) || !(item.id > 0)) return null

        return fetchMaterialLinks(item.kind as MaterialType, item.id).then((r) => {
          const out: Record<string, PlatformLinkState> = {}
          for (const l of r.links) {
            const exists = (l.exists ?? Boolean(l.code)) && Boolean(l.url)
            out[l.platform] = !exists ? 'missing' : l.active === false ? 'paused' : 'active'
          }

          return out
        })
      })
      .catch(() => {
        // Not allowed to read «مواد النشر والروابط», or it failed: the card then says «غير مفعّل» without telling which.
        linkStates.delete(campaignId)

        return null
      })
    linkStates.set(campaignId, p)
  }

  return p
}

/**
 * Whether each platform's link is paused or was never created (one read of the program's links per campaign, only when `enabled`:
 * a version without an active platform link needs to say which). null while unknown or unreadable.
 */
export function usePlatformLinkStates(campaign: { id: number; linked_to_program: boolean } | null | undefined, enabled: boolean): Record<string, PlatformLinkState> | null {
  const id = enabled && campaign && campaign.linked_to_program ? campaign.id : null
  const [found, setFound] = useState<{ id: number; states: Record<string, PlatformLinkState> | null } | null>(null)
  const gen = useReadGeneration()

  useEffect(() => {
    if (id === null) return
    let live = true
    void programLinkStates(id).then((states) => {
      if (live) setFound({ id, states })
    })

    return () => {
      live = false
    }
  }, [id, gen])

  return id !== null && found?.id === id ? found.states : null
}
