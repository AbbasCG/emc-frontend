import type { Member, Person, Piece } from '@/api/marketingContentApi'
import type { FilterOption } from '../planner/FilterSelect'

/**
 * Pure rules for assigning a piece (content owner, designer). The server decides: `piece.can.assign` is true only for a holder of
 * the assign key (marketing manager, or a live delegation) AND while the piece is not closed (published / cancelled). These helpers
 * only word that decision and build the request; the server still refuses yourself, a non-member, or a stale lock.
 */

export type AssignPiece = Pick<Piece, 'stage' | 'requires_design' | 'content_owner' | 'designer' | 'can'>

export const ASSIGN_REASON_CLOSED = 'القطعة منشورة أو ملغاة؛ لا يتغير الإسناد.'
export const ASSIGN_REASON_FORBIDDEN = 'الإسناد لمدير الإعلام والتسويق أو لمن فوّضه بالإسناد.'
export const SELF_ASSIGN_NOTE = '(أنت) — لا يمكن الإسناد لنفسك'
export const UNASSIGNED = 'غير مُسنَد'

/** The id the header button points at (`aria-controls`), for the panel rendered with the same piece. */
export const assignPanelId = (pieceId: number): string => `piece-${pieceId}-assign-panel`

export const isPieceClosed = (piece: Pick<Piece, 'stage'>): boolean => piece.stage === 'published' || piece.stage === 'cancelled'

/** Why this viewer cannot assign, or null when they can. */
export function assignBlockReason(piece: AssignPiece): string | null {
  if (piece.can.assign) return null

  return isPieceClosed(piece) ? ASSIGN_REASON_CLOSED : ASSIGN_REASON_FORBIDDEN
}

/**
 * The designer is shown when the piece needs design, and also when one is still set after «تحتاج تصميمًا» was turned off: that
 * person keeps edit rights on the design text on the server, so the team must see them and be able to clear them.
 */
export function showsDesigner(piece: Pick<AssignPiece, 'requires_design' | 'designer'>): boolean {
  return piece.requires_design || piece.designer !== null
}

/** Someone relevant is assigned (the designer counts only when shown). */
export function hasAssignee(piece: AssignPiece): boolean {
  return piece.content_owner !== null || (showsDesigner(piece) && piece.designer !== null)
}

export function assignButtonLabel(piece: AssignPiece): 'إسناد' | 'تغيير الإسناد' {
  return hasAssignee(piece) ? 'تغيير الإسناد' : 'إسناد'
}

export interface AssigneeLine {
  role: 'content_owner' | 'designer'
  label: string
  person: Person | null
}

/** «مسؤول المحتوى» always; «المصمم» when the piece needs design or still has one. */
export function assigneeLines(piece: AssignPiece): AssigneeLine[] {
  const lines: AssigneeLine[] = [{ role: 'content_owner', label: 'مسؤول المحتوى', person: piece.content_owner }]
  if (showsDesigner(piece)) lines.push({ role: 'designer', label: 'المصمم', person: piece.designer })

  return lines
}

export type AssignChoice = number | null
export type AssignPayload = { content_owner_id?: number | null; designer_id?: number | null }

/** Only the fields that changed (the designer only when shown). Empty object = nothing to save. */
export function assignPayload(piece: AssignPiece, owner: AssignChoice, designer: AssignChoice): AssignPayload {
  const out: AssignPayload = {}
  if (owner !== (piece.content_owner?.id ?? null)) out.content_owner_id = owner
  if (showsDesigner(piece) && designer !== (piece.designer?.id ?? null)) out.designer_id = designer

  return out
}

/**
 * Picker options: the members, plus the current assignee when no longer a member (so the picker still names them). The signed-in
 * user is listed but disabled (the server refuses self-assignment).
 */
export function memberOptions(members: Member[], current: Person | null, selfId: number | null): FilterOption[] {
  const list: Person[] = current && !members.some((m) => m.id === current.id) ? [...members, current] : members

  return list.map((m) =>
    m.id === selfId ? { value: String(m.id), label: m.name, sub: SELF_ASSIGN_NOTE, disabled: true } : { value: String(m.id), label: m.name },
  )
}

/** The planner card's compact line: «المحتوى: X · التصميم: Y» when the piece needs design, «المسؤول: X» otherwise. */
export function cardAssigneeParts(piece: AssignPiece): { label: string; person: Person | null }[] {
  return showsDesigner(piece) ?
      [
        { label: 'المحتوى', person: piece.content_owner },
        { label: 'التصميم', person: piece.designer },
      ]
    : [{ label: 'المسؤول', person: piece.content_owner }]
}
