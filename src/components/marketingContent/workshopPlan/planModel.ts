import { countLabel, NOUNS } from '../contentDisplay'
import { localInputToUtcIso, utcIsoToLocalInput, type PlanItem, type PlanItemInput, type PlanSlot, type Platform, type ProgramContentKey } from '@/api/marketingContentApi'

/** Editable state of the workshop plan window (pure: seeded from the server's proposal, turned back into the POST body). */

export interface PlanDraft {
  slot: PlanItem['slot']
  checked: boolean
  title: string
  platforms: Platform[]
  /** Local `YYYY-MM-DDTHH:mm` (the viewer's zone) for the pickers. */
  publishAt: string
  /** One hand-in date for text and design. */
  dueAt: string
}

/** Every proposed draft is checked, except a slot the campaign already has or whose piece was cancelled. */
export function draftsOf(items: PlanItem[]): PlanDraft[] {
  return items.map((i) => ({
    slot: i.slot,
    checked: !i.exists && !i.cancelled,
    title: i.title,
    platforms: [...i.platforms],
    publishAt: utcIsoToLocalInput(i.planned_publish_at),
    dueAt: utcIsoToLocalInput(i.content_due_at ?? i.design_due_at),
  }))
}

export function plansDiffer(a: PlanDraft[], b: PlanDraft[]): boolean {
  return JSON.stringify(a) !== JSON.stringify(b)
}

/** Per-slot problems of the CHECKED drafts ('' when fine). */
export function planErrors(drafts: PlanDraft[]): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const d of drafts) {
    if (!d.checked) continue
    const publish = d.publishAt ? localInputToUtcIso(d.publishAt) : null
    const due = d.dueAt ? localInputToUtcIso(d.dueAt) : null
    if (d.title.trim() === '') errors[d.slot] = 'اكتب عنوان المسودة.'
    else if (d.platforms.length === 0) errors[d.slot] = 'اختر منصة واحدة على الأقل.'
    else if (d.publishAt && !publish) errors[d.slot] = 'موعد النشر غير صالح.'
    else if (d.dueAt && !due) errors[d.slot] = 'موعد التسليم غير صالح.'
    else if (publish && due && due > publish) errors[d.slot] = 'موعد التسليم يجب أن يسبق موعد النشر.'
  }

  return errors
}

/** The POST body: only the checked drafts, times as ISO UTC. */
export function planPayload(drafts: PlanDraft[]): PlanItemInput[] {
  return drafts
    .filter((d) => d.checked)
    .map((d) => {
      const due = d.dueAt ? localInputToUtcIso(d.dueAt) : null

      return {
        slot: d.slot,
        title: d.title.trim(),
        platforms: d.platforms,
        planned_publish_at: d.publishAt ? localInputToUtcIso(d.publishAt) : null,
        content_due_at: due,
        design_due_at: due,
      }
    })
}

/** «إنشاء مسودة واحدة» / «إنشاء مسودتين» / «إنشاء 5 مسودات» / «إنشاء 12 مسودة» (accusative after the verb noun). */
export function createDraftsLabel(n: number): string {
  return n > 0 ? `إنشاء ${countLabel(n, NOUNS.draft, 'acc')}` : 'إنشاء المسودات'
}

/** The same count after creation: «أُنشئت مسودة واحدة» / «أُنشئت مسودتان» / «أُنشئت 5 مسودات» (nominative). */
export function createdDraftsLabel(n: number): string {
  return n > 0 ? `أُنشئت ${countLabel(n, NOUNS.draft)}` : 'لم تُنشأ مسودات'
}

/**
 * A 422 on the plan names items by their index in the SENT list (`items.2.planned_publish_at`): map them back to slots so each
 * message shows under its own draft. Keys that are not per item are left out (the window shows the general message).
 */
export function itemErrorsBySlot(fieldErrors: Record<string, string>, sent: PlanItemInput[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, message] of Object.entries(fieldErrors)) {
    const m = /^items\.(\d+)(?:\.|$)/.exec(key)
    const slot = m ? sent[Number(m[1])]?.slot : undefined
    if (slot && !out[slot]) out[slot] = message
  }

  return out
}

/** Which program fields each draft is built on: the axes feed the carousel, the description the announcement, the audience every draft. */
const SLOT_NEEDS: Record<PlanSlot, readonly ProgramContentKey[]> = {
  announcement: ['description', 'audience'],
  carousel: ['axes', 'audience'],
  morning_reminder: ['audience'],
  reminder_30m: ['audience'],
  live_now: ['audience'],
  other: ['audience'],
}

const MISSING_CHIP: Record<ProgramContentKey, string> = {
  description: 'الوصف ناقص',
  axes: 'المحاور ناقصة',
  audience: 'الفئة المستهدفة ناقصة',
}

/**
 * The «ناقص» chips of one proposed draft: the server's own list for that proposal when it sends one, otherwise the program's missing
 * fields this slot is built on (`SLOT_NEEDS`).
 */
export function missingChipsFor(item: Pick<PlanItem, 'slot' | 'missing'>, programMissing: readonly ProgramContentKey[]): string[] {
  const keys = item.missing ?? programMissing.filter((k) => SLOT_NEEDS[item.slot].includes(k))

  return (['description', 'axes', 'audience'] as const).filter((k) => keys.includes(k)).map((k) => MISSING_CHIP[k])
}
