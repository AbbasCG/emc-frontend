import type { ImportBatch, ImportDecision, ImportRow } from '@/api/marketingContentApi'

/**
 * Decisions of the import preview (pure). A row's choice:
 *  - new / update rows: 'apply' (default) or 'skip'; an approved / published piece (needs_confirmation) starts at 'skip' and is
 *    applied only when the user confirms it (its piece id then goes in confirm_pieces);
 *  - conflict rows: undecided until the user picks 'skip', an existing campaign (`campaign:<id>`) or 'create' (a new campaign
 *    named by the server from the file); an `edited_in_app` conflict (the field changed in the app AND in the file) is a
 *    confirmation instead: 'skip' until the user confirms that piece;
 *  - unchanged and skipped (cancelled piece) rows: nothing to decide.
 */

export type RowChoice = 'apply' | 'skip' | 'create' | `campaign:${number}`
export type Choices = Record<number, RowChoice | undefined>

/** A conflict settled by confirming the piece, not by choosing a campaign. */
export const isEditConflict = (row: ImportRow) => row.group === 'conflict' && row.conflict?.code === 'edited_in_app'

export function initialChoices(batch: ImportBatch): Choices {
  const out: Choices = {}
  for (const r of batch.rows) {
    if (r.group === 'new') out[r.row] = 'apply'
    else if (r.group === 'update') out[r.row] = r.needs_confirmation ? 'skip' : 'apply'
    else if (isEditConflict(r)) out[r.row] = 'skip'
  }

  return out
}

/** Conflict rows without a decision yet (the import cannot go on while there are any). */
export function undecidedRows(batch: ImportBatch, choices: Choices): ImportRow[] {
  return batch.rows.filter((r) => r.group === 'conflict' && choices[r.row] === undefined)
}

/** Choices that can be taken for a conflict row (from what the server offers). */
export function conflictOptions(row: ImportRow): { value: RowChoice; label: string }[] {
  const opts: { value: RowChoice; label: string }[] = (row.conflict?.campaign_options ?? []).map((c) => ({ value: `campaign:${c.id}` as RowChoice, label: `ربط بحملة «${c.title}»` }))
  if (row.conflict?.can_create_campaign) opts.push({ value: 'create', label: 'إنشاء حملة جديدة من الملف' })
  opts.push({ value: 'skip', label: 'تخطّي هذا الصف' })

  return opts
}

export function isApplied(row: ImportRow, choice: RowChoice | undefined): boolean {
  if (row.group === 'unchanged' || row.group === 'skipped' || choice === undefined || choice === 'skip') return false
  if (isEditConflict(row)) return choice === 'apply'

  return row.group === 'conflict' ? choice === 'create' || choice.startsWith('campaign:') : choice === 'apply'
}

/** The confirm body: ONLY the rows being applied, and the approved / published pieces the user confirmed. */
export function confirmPayload(batch: ImportBatch, choices: Choices): { decisions: ImportDecision[]; confirmPieces: number[] } {
  const decisions: ImportDecision[] = []
  const confirmPieces: number[] = []
  for (const r of batch.rows) {
    const choice = choices[r.row]
    if (!isApplied(r, choice)) continue
    const d: ImportDecision = { row: r.row, action: 'apply' }
    if (choice === 'create') d.create_campaign = true
    else if (choice?.startsWith('campaign:')) d.campaign_id = Number(choice.slice('campaign:'.length))
    decisions.push(d)
    if (r.needs_confirmation && r.piece_id !== null && !confirmPieces.includes(r.piece_id)) confirmPieces.push(r.piece_id)
  }

  return { decisions, confirmPieces }
}

/** What step 3 says will happen. */
export function confirmCounts(batch: ImportBatch, choices: Choices): { create: number; update: number; confirmed: number; skipped: number } {
  let create = 0
  let update = 0
  let confirmed = 0
  let skipped = 0
  for (const r of batch.rows) {
    if (r.group === 'unchanged') continue
    const choice = choices[r.row]
    if (!isApplied(r, choice)) {
      skipped++
      continue
    }
    if (r.group === 'update' || isEditConflict(r)) {
      update++
      if (r.needs_confirmation) confirmed++
    } else create++
  }

  return { create, update, confirmed, skipped }
}

/** What confirming this piece does, by why it needs a confirmation. */
export function confirmationText(row: ImportRow): string {
  switch (row.confirmation_reason) {
    case 'published':
      return 'القطعة منشورة: سيُنشأ مسودة تعديل ويبقى سجل النشر الأصلي.'
    case 'approved':
      return 'القطعة معتمدة: سيعود النص إلى مسودة ويُبلَّغ المعنيون، ثم تعود إلى المراجعة.'
    case 'edited_in_app':
      return 'عُدّلت هذه الحقول في التطبيق وفي الملف معًا: التأكيد يستبدل قيم التطبيق بقيم الملف، ويُبلَّغ المعنيون.'
    default:
      return 'نص بانتظار الموافقة أو مطلوب تعديله: سيعود النص إلى مسودة ويُبلَّغ المعنيون.'
  }
}

export function confirmationLabel(row: ImportRow): string {
  return row.confirmation_reason === 'edited_in_app' ? 'أؤكد استبدال قيم التطبيق بقيم الملف' : 'أؤكد تحديث هذه القطعة'
}

/** Result rows the user must look at: changed since the preview (stale) or failed. */
export function attentionRows(result: { rows: { result: string }[] }): number {
  return result.rows.filter((r) => r.result === 'stale' || r.result === 'failed').length
}
