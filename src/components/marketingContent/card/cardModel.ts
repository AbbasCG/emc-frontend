import {
  localInputToUtcIso,
  utcIsoToLocalInput,
  type ApproveReadySummary,
  type Piece,
  type PiecePatch,
  type PieceType,
  type Platform,
} from '@/api/marketingContentApi'

/** Pure parts of the content card (tabs, the content form's diff, labels), apart from the components. */

export interface Draft {
  title: string
  audience: string
  message: string
  caption: string
  cta: string
  design_text: string
  type: PieceType | ''
  requires_design: boolean
  content_due: string
  design_due: string
  addPlatforms: Platform[]
}

export const draftOf = (p: Piece): Draft => ({
  title: p.title,
  audience: p.audience ?? '',
  message: p.message ?? '',
  caption: p.caption ?? '',
  cta: p.cta ?? '',
  design_text: p.design_text ?? '',
  type: p.type ?? '',
  requires_design: p.requires_design,
  content_due: utcIsoToLocalInput(p.content_due_at),
  design_due: utcIsoToLocalInput(p.design_due_at),
  addPlatforms: [],
})

const DRAFT_FIELDS = ['title', 'audience', 'message', 'caption', 'cta', 'design_text', 'type', 'requires_design', 'content_due', 'design_due'] as const

/**
 * Re-seed a draft on a fresh piece (after a write or a «تحديث القطعة» re-read), FIELD BY FIELD: a field the user has not touched
 * (still equal to the old piece) takes the fresh value, so a colleague's change is never sent back over; a field the user changed
 * keeps the user's value. Platforms the fresh piece already has are dropped from the pending additions.
 */
export function rebaseDraft(oldPiece: Piece, fresh: Piece, d: Draft): Draft {
  const before = draftOf(oldPiece)
  const after = draftOf(fresh)
  const out = { ...after } as Record<keyof Draft, unknown>
  for (const k of DRAFT_FIELDS) {
    if (d[k] !== before[k]) out[k] = d[k]
  }
  out.addPlatforms = d.addPlatforms.filter((p) => !fresh.versions.some((v) => v.platform === p))

  return out as unknown as Draft
}

/** The draft's title is required whenever the viewer may edit it. */
export function titleError(piece: Piece, d: Draft): string | null {
  return piece.can.editBase && d.title.trim() === '' ? 'العنوان مطلوب.' : null
}

/** The fields of the draft that differ from the piece, as the PATCH body. */
export function contentPatch(piece: Piece, d: Draft): PiecePatch {
  const o = draftOf(piece)
  const patch: PiecePatch = {}
  const text = (k: 'audience' | 'message' | 'caption' | 'cta' | 'design_text') => {
    if (d[k] !== o[k]) patch[k] = d[k].trim() === '' ? null : d[k]
  }
  if (piece.can.editBase) {
    if (d.title.trim() !== o.title.trim() && d.title.trim() !== '') patch.title = d.title.trim()
    text('audience')
    text('message')
    text('caption')
    text('cta')
  }
  if ((piece.can.editDesignText || piece.can.editBase) && d.design_text !== o.design_text) text('design_text')
  if (piece.can.editPlanning) {
    if (d.type !== o.type && d.type !== '') patch.type = d.type
    if (d.content_due !== o.content_due) patch.content_due_at = d.content_due ? localInputToUtcIso(d.content_due) : null
    if (d.design_due !== o.design_due) patch.design_due_at = d.design_due ? localInputToUtcIso(d.design_due) : null
  }
  if (piece.can.changeRequiresDesign && d.requires_design !== o.requires_design) patch.requires_design = d.requires_design
  if (piece.can.addPlatforms && d.addPlatforms.length > 0) patch.platforms = [...piece.versions.map((v) => v.platform), ...d.addPlatforms]

  return patch
}

export const CARD_TABS = [
  { id: 'content', label: 'المحتوى' },
  { id: 'versions', label: 'نسخ المنصات' },
  { id: 'design', label: 'التصميم والتسليم' },
  { id: 'review', label: 'المراجعة' },
] as const
export type CardTab = (typeof CARD_TABS)[number]['id']

export const isTab = (v: string | null): v is CardTab => CARD_TABS.some((t) => t.id === v)

export const ACTIVITY_LABELS: Record<string, string> = {
  'marketing_piece.created': 'أُنشئت القطعة',
  'marketing_piece.imported': 'استُوردت القطعة',
  'marketing_piece.updated': 'عُدّل محتوى القطعة',
  'marketing_piece.moved': 'نُقلت القطعة إلى مرحلة أخرى',
  'marketing_piece.stage_derived': 'تغيّرت المرحلة تلقائيًا',
  'marketing_piece.approvals_reset': 'أُلغيت الاعتمادات بعد إعادة القطعة',
  'marketing_piece.back_to_review': 'عادت القطعة إلى المراجعة',
  'marketing_piece.approved_ready': 'اعتُمدت النسخ الجاهزة',
  'marketing_piece.cancelled': 'أُلغيت القطعة',
  'marketing_piece.commented': 'أُضيف تعليق',
  'marketing_version.updated': 'عُدّل نص منصة',
  'marketing_version.submitted': 'أُرسل نص منصة للمراجعة',
  'marketing_version.changes_requested': 'طُلب تعديل نص منصة',
  'marketing_version.scheduled': 'حُدّد موعد نشر',
  'marketing_version.published': 'سُجّل نشر',
  'marketing_revision.created': 'أُنشئت مراجعة لنص منشور',
  'marketing_revision.updated': 'عُدّلت مراجعة نص منشور',
  'marketing_revision.approved': 'اعتُمدت مراجعة نص منشور',
  'marketing_revision.changes_requested': 'طُلب تعديل مراجعة نص منشور',
}

/** «اعتُمد 2 · بقي 1 · تُرك 1 لمراجع آخر لأنك شاركت في كتابته». */
export function approveSummaryText(s: ApproveReadySummary): string {
  const parts = [`اعتُمد ${s.approved_count}`, `بقي ${s.remaining_count} غير معتمد`]
  if (s.skipped_own_count > 0) parts.push(`تُرك ${s.skipped_own_count} لمراجع آخر لأنك شاركت في كتابته`)

  return parts.join(' · ')
}
