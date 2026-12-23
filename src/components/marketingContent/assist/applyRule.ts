import { MASKED_CONTACT_AR } from '@/components/aiDraft/privateData'
import type { AssistApply, AssistApplyPath, ContentApiError, Piece, Revision, Stage, Version } from '@/api/marketingContentApi'

/**
 * «استخدام الاقتراح» is a draft-only action (contract batch 1 §1, owner decision 2026-12-23). Asking for and previewing a suggestion
 * never touches a version that is pending, approved or scheduled; SAVING one is allowed only where the text is still a draft:
 *
 *   base field / title   stage idea · writing · design, or review with no approved / published version and one in «changes»
 *   version              status draft · changes
 *   published text       the open revision while draft · changes (revision_edit), or a NEW draft revision (revision_new)
 *
 * The server decides (`can.assist.apply`, the suggestion's `apply`, and a 409 ASSIST_APPLY_NOT_DRAFT on the save). This module
 * reads the server's word and, for an older answer that does not carry it, applies the same rule from what the card already knows,
 * so the window never offers a save the server would refuse.
 */

export const APPLY_REASONS = {
  pending: 'النسخة بانتظار المراجعة؛ تطبيق الاقتراح يسحبها من المراجعة. يُطبَّق الاقتراح على المسودات فقط.',
  approved: 'النسخة معتمدة أو مجدولة؛ تطبيق الاقتراح يلغي اعتمادها وموعد نشرها، ولا يوجد مسار لنسخة تعديل قبل النشر. يُطبَّق الاقتراح على المسودات فقط.',
  revisionPending: 'للنص المنشور مراجعة بانتظار الاعتماد؛ لا يُطبَّق الاقتراح عليها.',
} as const

const PIECE_STAGE_WORDS: Partial<Record<Stage, string>> = {
  review: 'في المراجعة',
  approved: 'معتمدة',
  scheduled: 'مجدولة',
  published: 'منشورة',
  cancelled: 'ملغاة',
}

export function pieceStageReason(stage: Stage): string {
  if (stage === 'cancelled') return 'القطعة ملغاة؛ لا يُطبَّق الاقتراح عليها.'

  return `القطعة ${PIECE_STAGE_WORDS[stage] ?? stage}؛ يُطبَّق الاقتراح على النص الأساسي في مراحل الفكرة والكتابة والتصميم فقط.`
}

const allowed = (path: AssistApplyPath): AssistApply => ({ allowed: true, code: null, reason: null, path })
const blocked = (path: AssistApplyPath, reason: string): AssistApply => ({ allowed: false, code: 'ASSIST_APPLY_NOT_DRAFT', reason, path })

/** The server's decision for this place, with the path of the place the button sits in (the place decides which save runs). */
function merge(server: AssistApply | null | undefined, local: AssistApply): AssistApply {
  if (!server) return local

  return { ...server, path: local.path, reason: server.allowed ? null : (server.reason ?? local.reason ?? APPLY_REASONS.approved) }
}

/** A base field, the title (`base`) or the design text. */
export function pieceApply(piece: Piece, field: 'base' | 'design_text'): AssistApply {
  const server = field === 'design_text' ? piece.can.assist.apply.designText : piece.can.assist.apply.base
  const stage = piece.stage
  const draftStage = stage === 'idea' || stage === 'writing' || stage === 'design'
  const reviewBackToWriting =
    stage === 'review'
    && !piece.versions.some((v) => v.status === 'approved' || v.status === 'published')
    && piece.versions.some((v) => v.status === 'changes')
  const local = draftStage || reviewBackToWriting ? allowed('piece') : blocked('piece', pieceStageReason(stage))

  return merge(server, local)
}

/** A version that is not published (its own draft). */
export function versionApply(piece: Piece, version: Version): AssistApply {
  const s = version.status
  const local =
    s === 'draft' || s === 'changes' ? allowed('version')
    : s === 'pending' ? blocked('version', APPLY_REASONS.pending)
    : blocked('version', APPLY_REASONS.approved)

  return merge(piece.can.assist.apply.versions[version.platform], local)
}

/** A published text: its open revision (`revision`) or a new draft revision (`null`). */
export function revisionApply(piece: Piece, version: Version, revision: Revision | null): AssistApply {
  const local =
    revision === null ? allowed('revision_new')
    : revision.status === 'draft' || revision.status === 'changes' ? allowed('revision_edit')
    : blocked('revision_edit', APPLY_REASONS.revisionPending)

  return merge(piece.can.assist.apply.versions[version.platform], local)
}

/** What the window hears back from a save: success, a refusal to show in the window, or nothing to show (already handled). */
export type AssistUseResult = boolean | { error: string; code: string }

type Run = (key: string, write: () => Promise<Piece>, success: string, opts?: { onError?: (err: ContentApiError) => void }) => Promise<Piece | null>

/**
 * Runs the save through the card's single write path, but hands a refusal to the assistant window (shown there, never a silent
 * close) instead of a toast behind it. A stale write still raises the card's «حدّث القطعة» as well.
 */
export async function assistSave(run: Run, key: string, write: () => Promise<Piece>, success: string): Promise<{ fresh: Piece | null; result: AssistUseResult }> {
  const box: { err: ContentApiError | null } = { err: null }
  const fresh = await run(key, write, success, {
    onError: (e) => {
      box.err = e
    },
  })
  const err = box.err

  return { fresh, result: fresh !== null ? true : err ? { error: err.message, code: err.code } : false }
}

/** The suggestion still holds «[بريد محذوف]» / «[هاتف محذوف]» (client or server masking): saving it would store the placeholders. */
export function hasMaskedContact(text: string): boolean {
  return Object.values(MASKED_CONTACT_AR).some((m) => text.includes(m))
}

export const MASKED_CONTACT_REASON = 'الاقتراح يحتوي بيانات تواصل مخفية؛ اختر «تعديل» وأعد كتابتها قبل الحفظ.'
