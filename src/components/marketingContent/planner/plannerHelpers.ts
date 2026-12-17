import { pointerWithin, rectIntersection, type CollisionDetection, type KeyboardCoordinateGetter } from '@dnd-kit/core'
import { droppableStages, FLOW_STAGES, MANUAL_STAGES, STAGE_LABELS, type ManualStage, type Piece, type Platform, type Stage } from '@/api/marketingContentApi'
import { dayKeyIn, viewerTimezone } from '../contentDisplay'

/** Pure helpers of the planner views (kept apart from the components for fast refresh and unit tests). */

export const PLANNER_PATH = '/dashboard/marketing/planner'

/** The address of a piece's card, keeping the planner's filters so closing returns to the same view. */
export function pieceHref(id: number, search: string): string {
  return `${PLANNER_PATH}/pieces/${id}${search}`
}

/** «إضافة محتوى», «استيراد Excel» and the workshop plan are routed windows over the planner, like the card. */
export const addContentHref = (search: string) => `${PLANNER_PATH}/new${search}`
export const importHref = (search: string) => `${PLANNER_PATH}/import${search}`
export const workshopPlanHref = (campaignId: number, search: string) => `${PLANNER_PATH}/campaigns/${campaignId}/workshop-plan${search}`

export type PlannerWindow = { kind: 'piece'; id: number } | { kind: 'new' } | { kind: 'import' } | { kind: 'plan'; id: number } | { kind: 'results'; id: number }

/** Which window a planner address opens (null = the planner alone). Ids are digits only. */
export function plannerWindowOf(pathname: string): PlannerWindow | null {
  const rest = pathname.replace(/\/+$/, '').slice(PLANNER_PATH.length)
  if (!pathname.startsWith(PLANNER_PATH) || rest === '') return null
  if (rest === '/new') return { kind: 'new' }
  if (rest === '/import') return { kind: 'import' }
  let m = /^\/pieces\/(\d{1,10})$/.exec(rest)
  if (m) return { kind: 'piece', id: Number(m[1]) }
  m = /^\/campaigns\/(\d{1,10})\/workshop-plan$/.exec(rest)
  if (m) return { kind: 'plan', id: Number(m[1]) }
  m = /^\/campaigns\/(\d{1,10})\/results$/.exec(rest)
  if (m) return { kind: 'results', id: Number(m[1]) }

  return null
}

/** A stable key of a window (to keep / re-open the same one). */
export function windowKey(w: PlannerWindow | null): string | null {
  if (!w) return null

  return w.kind === 'piece' || w.kind === 'plan' || w.kind === 'results' ? `${w.kind}:${w.id}` : w.kind
}

export function parseWindowKey(key: string | null): PlannerWindow | null {
  if (!key) return null
  const [kind, id] = key.split(':')
  if (kind === 'new' || kind === 'import') return { kind }
  if ((kind === 'piece' || kind === 'plan' || kind === 'results') && /^\d+$/.test(id ?? '')) return { kind, id: Number(id) }

  return null
}

export interface CalendarEntry {
  piece: Piece
  platforms: Platform[]
}

/** day key (YYYY-MM-DD, viewer zone) → the pieces planned that day, each once, with that day's platforms. */
export function groupByPlannedDay(pieces: Piece[], timezone: string = viewerTimezone()): Map<string, CalendarEntry[]> {
  const map = new Map<string, CalendarEntry[]>()
  for (const piece of pieces) {
    const perDay = new Map<string, Platform[]>()
    for (const v of piece.versions) {
      if (!v.is_active || !v.planned_publish_at) continue
      const key = dayKeyIn(v.planned_publish_at, timezone)
      if (!key) continue
      perDay.set(key, [...(perDay.get(key) ?? []), v.platform])
    }
    for (const [key, platforms] of perDay) map.set(key, [...(map.get(key) ?? []), { piece, platforms }])
  }

  return map
}

/** Pieces none of whose active versions has a planned date. */
export function unscheduledPieces(pieces: Piece[]): Piece[] {
  return pieces.filter((p) => p.stage !== 'published' && !p.versions.some((v) => v.is_active && v.planned_publish_at))
}

export function monthTitle(month: string): string {
  const [y, m] = month.split('-').map(Number)

  return new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1))
}

/** Arrow keys jump between the enabled columns (by their centres), in the arrow's direction, nearest first. */
export const columnKeyboardCoordinates: KeyboardCoordinateGetter = (event, { context }) => {
  const dir = event.code
  if (dir !== 'ArrowLeft' && dir !== 'ArrowRight' && dir !== 'ArrowUp' && dir !== 'ArrowDown') return undefined
  event.preventDefault()
  const { collisionRect, droppableContainers, droppableRects } = context
  if (!collisionRect) return undefined
  const cx = collisionRect.left + collisionRect.width / 2
  const cy = collisionRect.top + collisionRect.height / 2
  let best: { x: number; y: number; d: number } | null = null
  for (const container of droppableContainers.getEnabled()) {
    // Only the columns that accept the dragged piece are keyboard stops.
    if ((container.data.current as { accepting?: boolean } | undefined)?.accepting !== true) continue
    const rect = droppableRects.get(container.id)
    if (!rect) continue
    const tx = rect.left + rect.width / 2
    const ty = rect.top + Math.min(rect.height / 2, 48)
    const dx = tx - cx
    const dy = ty - cy
    const ahead = dir === 'ArrowLeft' ? dx < -4 : dir === 'ArrowRight' ? dx > 4 : dir === 'ArrowUp' ? dy < -4 : dy > 4
    if (!ahead) continue
    const d = Math.hypot(dx, dy)
    if (!best || d < best.d) best = { x: tx - collisionRect.width / 2, y: ty - collisionRect.height / 2, d }
  }

  return best ? { x: best.x, y: best.y } : undefined
}

/** The earliest planned publish instant among the piece's active, unpublished versions (what «النشر القادم» shows). */
export function nextPlannedAt(piece: Piece): string | null {
  const times = piece.versions
    .filter((v) => v.is_active && v.status !== 'published' && v.planned_publish_at)
    .map((v) => v.planned_publish_at as string)
    .sort()

  return times[0] ?? null
}

/**
 * The date a planner card shows: the next planned publish time («النشر»), else the publish time proposed at creation («مقترح»),
 * else — by stage — the due date of the step it is in («تسليم»: the text's in idea / writing, the design's in design); null when the
 * piece has none, and for a cancelled piece (a published one shows only a planned publish).
 */
export function cardDate(piece: Piece): { label: string; iso: string } | null {
  if (piece.stage === 'cancelled') return null
  const planned = nextPlannedAt(piece)
  if (planned) return { label: 'النشر', iso: planned }
  if (piece.stage === 'published') return null
  if (piece.proposed_publish_at) return { label: 'مقترح', iso: piece.proposed_publish_at }
  // A due date belongs to the step it is for: the text's while it is written, the design's while it is designed; past those steps
  // (review, approved, scheduled) an old due date would only mislead.
  const due = piece.stage === 'idea' || piece.stage === 'writing' ? piece.content_due_at : piece.stage === 'design' ? piece.design_due_at : null

  return due ? { label: 'تسليم', iso: due } : null
}

/** The column under the pointer; with no pointer (keyboard) or between columns, the column the card overlaps most. */
export const plannerCollision: CollisionDetection = (args) => {
  const under = pointerWithin(args)

  return under.length > 0 ? under : rectIntersection(args)
}

const DERIVED_HINT: Partial<Record<Stage, string>> = {
  approved: 'تصبح القطعة «معتمدة» تلقائيًا عند اعتماد نصوص منصاتها.',
  scheduled: 'تصبح القطعة «مجدولة» تلقائيًا عند تحديد موعد نشر لكل منصة.',
  published: 'تصبح القطعة «منشورة» تلقائيًا بعد تسجيل نشر كل منصة.',
  cancelled: 'يُلغى المحتوى من بطاقته مع ذكر السبب.',
}

/** Why a drop on `to` is refused, in Arabic. */
export function refusedDropMessage(piece: Piece, to: Stage): string {
  return DERIVED_HINT[to] ?? `لا يمكنك نقل «${piece.title}» إلى مرحلة ${STAGE_LABELS[to]}.`
}

/** `stage:<stage>` (a board column id) → the stage, or null. */
export const stageOf = (id: string | number | undefined | null): Stage | null => {
  const s = typeof id === 'string' && id.startsWith('stage:') ? id.slice(6) : null

  return s && (FLOW_STAGES as readonly string[]).concat('cancelled').includes(s) ? (s as Stage) : null
}

export const isManual = (s: Stage | null): s is ManualStage => s !== null && (MANUAL_STAGES as readonly string[]).includes(s)

export type DropDecision = { kind: 'none' } | { kind: 'refuse'; message: string } | { kind: 'move'; to: ManualStage }

/**
 * What a drop of `piece` on the column `overId` does: nothing (no column, or its own), a local refusal with an Arabic reason (a
 * stage that follows from the versions, or one `can.move` does not allow: NO request is sent), or a move.
 */
export function dropDecision(piece: Piece, overId: string | number | undefined | null): DropDecision {
  const to = stageOf(overId)
  if (to === null || to === piece.stage) return { kind: 'none' }
  if (!isManual(to) || !droppableStages(piece).includes(to)) return { kind: 'refuse', message: refusedDropMessage(piece, to) }

  return { kind: 'move', to }
}
