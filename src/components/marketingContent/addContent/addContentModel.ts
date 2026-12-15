import {
  localInputToUtcIso,
  PLAN_SLOT_LABELS,
  utcIsoToLocalInput,
  type NewPieceInput,
  type PieceType,
  type PlanItem,
  type PlanSlot,
  type Platform,
} from '@/api/marketingContentApi'

/** «إضافة محتوى»: the form state, the server's suggestion for a slot, validation and the POST /pieces body (pure). */

export interface AddDraft {
  campaignId: number | ''
  title: string
  slot: PlanSlot
  platforms: Platform[]
  audience: string
  message: string
  caption: string
  cta: string
  designText: string
  /** Times typed by hand (otherwise they follow the server's suggestion for the slot). */
  manualTimes: boolean
  publishAt: string
  contentDueAt: string
  designDueAt: string
  ownerId: number | ''
  designerId: number | ''
  stage: 'idea' | 'writing'
}

export function emptyAdd(campaignId: number | null): AddDraft {
  return {
    campaignId: campaignId ?? '',
    title: '',
    slot: 'announcement',
    platforms: [],
    audience: '',
    message: '',
    caption: '',
    cta: '',
    designText: '',
    manualTimes: false,
    publishAt: '',
    contentDueAt: '',
    designDueAt: '',
    ownerId: '',
    designerId: '',
    stage: 'idea',
  }
}

/** The piece type each slot is created with. */
export const SLOT_TYPE: Record<PlanSlot, PieceType> = {
  announcement: 'announcement',
  carousel: 'carousel',
  morning_reminder: 'post',
  reminder_30m: 'story',
  live_now: 'story',
  other: 'post',
}

/** Suggested sizes per slot (display copy). */
export const FORMAT_HINTS: Record<PlanSlot, string> = {
  announcement: 'بوست 4:5 · منشور لينكدإن · بطاقة واتساب',
  carousel: 'كاروسيل 4:5 · وثيقة PDF للينكدإن',
  morning_reminder: 'بوست + ستوري · تكييف واتساب',
  reminder_30m: 'ستوري 9:16 + بطاقة واتساب',
  live_now: 'ستوري 9:16 + بطاقة واتساب',
  other: 'حسب القطعة',
}

/** Takes the server's proposal for the draft's slot: platforms always (a new slot = its usual platforms), times unless typed by hand. */
export function withSuggestion(draft: AddDraft, items: PlanItem[]): AddDraft {
  const item = items.find((i) => i.slot === draft.slot)
  if (!item) return draft.manualTimes ? draft : { ...draft, publishAt: '', contentDueAt: '', designDueAt: '' }
  const next = { ...draft, platforms: item.platforms.length > 0 ? [...item.platforms] : draft.platforms }
  if (draft.manualTimes) return next

  return {
    ...next,
    publishAt: utcIsoToLocalInput(item.planned_publish_at),
    contentDueAt: utcIsoToLocalInput(item.content_due_at),
    designDueAt: utcIsoToLocalInput(item.design_due_at ?? item.content_due_at),
  }
}

const iso = (local: string) => (local ? localInputToUtcIso(local) : null)

export function addErrors(d: AddDraft): Record<string, string> {
  const e: Record<string, string> = {}
  if (d.campaignId === '') e.campaign_id = 'اختر الحملة.'
  if (d.platforms.length === 0) e.platforms = 'اختر منصة واحدة على الأقل.'
  const publish = iso(d.publishAt)
  if (d.publishAt && !publish) e.planned_publish_at = 'موعد النشر غير صالح.'
  for (const [key, local] of [['content_due_at', d.contentDueAt], ['design_due_at', d.designDueAt]] as const) {
    const at = iso(local)
    if (local && !at) e[key] = 'الموعد غير صالح.'
    else if (at && publish && at > publish) e[key] = 'موعد التسليم يجب أن يسبق موعد النشر.'
  }

  return e
}

/** The card's title: the typed one, else «نوع القطعة — الحملة». */
export function pieceTitle(d: AddDraft, campaignTitle: string): string {
  const typed = d.title.trim()
  if (typed) return typed

  return campaignTitle ? `${PLAN_SLOT_LABELS[d.slot]} — ${campaignTitle}` : PLAN_SLOT_LABELS[d.slot]
}

const textOrNull = (v: string) => (v.trim() === '' ? null : v.trim())

export function addPayload(d: AddDraft, campaignTitle: string, stage: 'idea' | 'writing', can: { assign: boolean; planPieces: boolean }): NewPieceInput {
  const body: NewPieceInput = {
    campaign_id: Number(d.campaignId),
    title: pieceTitle(d, campaignTitle),
    type: SLOT_TYPE[d.slot],
    platforms: d.platforms,
    content_due_at: iso(d.contentDueAt),
    design_due_at: iso(d.designDueAt),
    audience: textOrNull(d.audience),
    message: textOrNull(d.message),
    caption: textOrNull(d.caption),
    cta: textOrNull(d.cta),
    design_text: textOrNull(d.designText),
  }
  // Slot, proposed publish time and starting stage are the manager's (`can.planPieces`); without it they are not sent at all
  // (the server answers 403 PLANNING_FIELDS_FORBIDDEN otherwise).
  if (can.planPieces) {
    body.slot = d.slot
    body.stage = stage
    body.planned_publish_at = iso(d.publishAt)
  }
  // Assigning is the server's `can.assign`; without it the fields are not sent at all.
  if (can.assign) {
    body.content_owner_id = d.ownerId === '' ? null : d.ownerId
    body.designer_id = d.designerId === '' ? null : d.designerId
  }

  return body
}
