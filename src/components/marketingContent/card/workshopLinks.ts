import { useEffect, useState } from 'react'
import { fetchCampaign, type CampaignItem } from '@/api/marketingContentApi'
import { useOptionalPageAccess } from '@/contexts/PageAccessContext'

/**
 * «إدارة روابط الورشة»: from a content card to the SAME program in «مواد النشر والروابط» (`?item=<type:id>` opens its window there).
 * The piece answer names its campaign only, so the campaign's program (`item`, with the materials type in `kind`) is read once per
 * campaign from GET /marketing/content/campaigns/{id} and kept for the session.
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

const cache = new Map<number, Promise<CampaignItem | null>>()

/** Test seam: forget what was read. */
export function resetWorkshopLinksCache() {
  cache.clear()
}

function campaignItem(id: number): Promise<CampaignItem | null> {
  let p = cache.get(id)
  if (!p) {
    p = fetchCampaign(id).then(
      (r) => r.campaign.item,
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

  useEffect(() => {
    if (id === null) return
    let live = true
    void campaignItem(id).then((item) => {
      const href = workshopLinksHref(item)
      if (live) setFound({ id, links: href && item?.kind ? { href, label: PROGRAM_LINKS_LABELS[item.kind as keyof typeof PROGRAM_LINKS_LABELS] } : null })
    })

    return () => {
      live = false
    }
  }, [id])

  return id !== null && found?.id === id ? found.links : null
}
