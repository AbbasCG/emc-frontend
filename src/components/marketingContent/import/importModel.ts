import { PLATFORM_LABELS, PLATFORMS, type ConfirmationReason, type ImportBatch, type ImportDecision, type ImportDiffValue, type ImportResultRow, type ImportRow } from '@/api/marketingContentApi'
import { countLabel, meccaNlAt, NOUNS } from '../contentDisplay'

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

/** Rows the confirm body speaks about (unchanged and informational skips need no decision). */
export const decidable = (r: ImportRow) => r.group === 'new' || r.group === 'update' || r.group === 'conflict'

/**
 * The confirm body: an explicit decision for EVERY decidable row — 'apply' for the ticked ones (with the campaign choice of a
 * conflict), 'skip' for the rest (the server applies only rows with action 'apply'; a row without a decision comes back
 * «لم يُختر للتطبيق») — and the approved / published / pending / edited-in-app pieces the user confirmed.
 */
export function confirmPayload(batch: ImportBatch, choices: Choices): { decisions: ImportDecision[]; confirmPieces: number[] } {
  const decisions: ImportDecision[] = []
  const confirmPieces: number[] = []
  for (const r of batch.rows) {
    if (!decidable(r)) continue
    const choice = choices[r.row]
    if (!isApplied(r, choice)) {
      decisions.push({ row: r.row, action: 'skip' })
      continue
    }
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
    if (!decidable(r)) continue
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

/** Short chip of why a row needs confirmation (the same wording as the confirmation note). */
export const CONFIRMATION_CHIPS: Record<ConfirmationReason, string> = {
  published: 'القطعة منشورة',
  approved: 'القطعة معتمدة',
  pending: 'بانتظار الموافقة أو التعديل',
  edited_in_app: 'عُدّلت في التطبيق والملف',
}

/** Results the user must look at, with how each is named in the result step. */
export const ATTENTION_RESULTS: Record<string, string> = {
  stale: 'تغيّرت القطعة منذ المعاينة',
  failed: 'تعذّر التطبيق',
  needs_confirmation: 'يحتاج تأكيد القطعة',
  conflict: 'يحتاج قرارًا',
}

export function attentionList(result: { rows: ImportResultRow[] }): ImportResultRow[] {
  return result.rows.filter((r) => r.result in ATTENTION_RESULTS)
}

/** How many result rows were not applied and need a new preview (stale, failed, unconfirmed, undecided). */
export function attentionRows(result: { rows: { result: string }[] }): number {
  return result.rows.filter((r) => r.result in ATTENTION_RESULTS).length
}

/**
 * One side of a diff as text: platform lists with their Arabic names, times (`*_at`) in Mecca | Netherlands, the rest as is;
 * '—' for nothing.
 */
export function diffText(field: string, value: ImportDiffValue): string {
  if (value === null || (Array.isArray(value) && value.length === 0) || value === '') return '—'
  if (Array.isArray(value)) {
    return value.map((v) => ((PLATFORMS as readonly string[]).includes(v) ? PLATFORM_LABELS[v as keyof typeof PLATFORM_LABELS] : v)).join('، ')
  }
  if (field.endsWith('_at')) return meccaNlAt(value) || value

  return value
}

/** A preview with at least one row that could be applied (new, update — confirmations included — or a conflict). */
export function hasApplicableRows(batch: ImportBatch): boolean {
  return batch.rows.some(decidable)
}

/**
 * The result in one sentence, each clause only when it counts something: «أُنشئت قطعتان، وحُدِّثت 3 قطع، وتُخطّي صف واحد.»
 * Nothing created or updated: «لم تُطبَّق أي قطعة».
 */
export function resultSentence(r: { created: number; updated: number; revisions: number; campaigns_created: number; skipped: number }): string {
  const clauses: string[] = []
  if (r.created > 0) clauses.push(`أُنشئت ${countLabel(r.created, NOUNS.piece)}`)
  if (r.updated > 0) clauses.push(`حُدِّثت ${countLabel(r.updated, NOUNS.piece)}`)
  if (r.revisions > 0) clauses.push(`أُنشئت ${countLabel(r.revisions, NOUNS.revision)} لقطع منشورة`)
  if (r.campaigns_created > 0) clauses.push(`أُنشئت ${countLabel(r.campaigns_created, NOUNS.campaign)} من أسماء الورش في الملف`)
  if (r.skipped > 0) clauses.push(`تُخطّي ${countLabel(r.skipped, NOUNS.row)}`)
  if (r.created + r.updated + r.revisions === 0) clauses.unshift('لم تُطبَّق أي قطعة')
  const sentence = clauses.join('، و')

  return r.created + r.updated + r.revisions > 0 ? `${sentence}. كل ما استُورد محفوظ كمسودات.` : `${sentence}.`
}
