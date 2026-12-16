import { LATE_REASONS, PLATFORMS, STAGES, UNASSIGNED_FILTERS, type LateReason, type PieceFilters, type Platform, type Stage, type UnassignedFilter } from '@/api/marketingContentApi'

/**
 * The planner's filters live in the URL (shareable, kept when the card window opens and closes, restored by Back).
 *
 *   view       kanban (default) | list | calendar
 *   campaign   campaign id
 *   platform   instagram | facebook | …
 *   stage      idea | … | cancelled
 *   owner      content owner's user id
 *   on_hold    1 | 0
 *   late       1 | 0
 *   cancelled  1 = include cancelled pieces (hidden by default)
 *   month      YYYY-MM of the calendar view (default: the current month)
 *
 * Opened from an indicator of «نظرة عامة» (the server's `filter` of that indicator, same names as the API):
 *   reviewer_queue  1 = waiting for review (pending versions / revisions) | mine = only what this viewer may review
 *   overdue         1 | 0 (late, or a proposed publish time passed without a planned time)
 *   unassigned      content_owner | designer | platform_owner | any
 *   assignee_id     user id (content owner, designer or platform owner of the piece)
 *   late_reason     content_due | design_due | publish_due | proposed_due (one reason; «يحتاج تدخلك» → «عرض الكل» per kind)
 *   piece_ids       1,2,3 (at most 200)
 */

export type PlannerView = 'kanban' | 'list' | 'calendar'

export const PLANNER_VIEWS: { id: PlannerView; label: string }[] = [
  { id: 'kanban', label: 'لوحة المراحل' },
  { id: 'list', label: 'قائمة' },
  { id: 'calendar', label: 'تقويم' },
]

export interface PlannerState {
  view: PlannerView
  campaign: number | null
  platform: Platform | null
  stage: Stage | null
  owner: number | null
  onHold: boolean | null
  late: boolean | null
  showCancelled: boolean
  month: string | null
  reviewerQueue: ReviewerQueue | null
  overdue: boolean | null
  unassigned: UnassignedFilter | null
  assignee: number | null
  lateReason: LateReason | null
  pieceIds: number[]
}

export const DEFAULT_PLANNER_STATE: PlannerState = {
  view: 'kanban',
  campaign: null,
  platform: null,
  stage: null,
  owner: null,
  onHold: null,
  late: null,
  showCancelled: false,
  month: null,
  reviewerQueue: null,
  overdue: null,
  unassigned: null,
  assignee: null,
  lateReason: null,
  pieceIds: [],
}

/** `all` = everything waiting for review; `mine` = only what this viewer may review. */
export type ReviewerQueue = 'all' | 'mine'

const reviewerQueueOf = (raw: string | null): ReviewerQueue | null => (raw === '1' || raw === 'true' ? 'all' : raw === 'mine' ? 'mine' : null)

const MAX_PIECE_IDS = 200

function pieceIdsOf(raw: string | null): number[] {
  if (!raw) return []
  const ids = raw
    .split(',')
    .map((x) => positiveInt(x.trim()))
    .filter((n): n is number => n !== null)

  return [...new Set(ids)].slice(0, MAX_PIECE_IDS)
}

function positiveInt(raw: string | null): number | null {
  if (raw === null || !/^\d{1,10}$/.test(raw)) return null
  const n = Number(raw)

  return n > 0 ? n : null
}

const tri = (raw: string | null): boolean | null => (raw === '1' ? true : raw === '0' ? false : null)

export function parsePlannerParams(params: URLSearchParams): PlannerState {
  const view = params.get('view')
  const platform = params.get('platform')
  const stage = params.get('stage')
  const month = params.get('month')
  const unassigned = params.get('unassigned')
  const lateReason = params.get('late_reason')

  return {
    view: view === 'list' || view === 'calendar' ? view : 'kanban',
    campaign: positiveInt(params.get('campaign')),
    platform: platform && (PLATFORMS as readonly string[]).includes(platform) ? (platform as Platform) : null,
    stage: stage && (STAGES as readonly string[]).includes(stage) ? (stage as Stage) : null,
    owner: positiveInt(params.get('owner')),
    onHold: tri(params.get('on_hold')),
    late: tri(params.get('late')),
    showCancelled: params.get('cancelled') === '1',
    month: month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : null,
    reviewerQueue: reviewerQueueOf(params.get('reviewer_queue')),
    overdue: tri(params.get('overdue')),
    unassigned: unassigned && (UNASSIGNED_FILTERS as readonly string[]).includes(unassigned) ? (unassigned as UnassignedFilter) : null,
    assignee: positiveInt(params.get('assignee_id')),
    lateReason: lateReason && (LATE_REASONS as readonly string[]).includes(lateReason) ? (lateReason as LateReason) : null,
    // Both `piece_ids=1,2` and repeated `piece_ids[]=1&piece_ids[]=2` are understood.
    pieceIds: pieceIdsOf([params.get('piece_ids'), ...params.getAll('piece_ids[]')].filter((x): x is string => !!x).join(',')),
  }
}

/** The URL of a state: defaults are left out so a clean planner has a clean URL. */
export function plannerSearch(state: PlannerState): string {
  const p = new URLSearchParams()
  if (state.view !== 'kanban') p.set('view', state.view)
  if (state.campaign) p.set('campaign', String(state.campaign))
  if (state.platform) p.set('platform', state.platform)
  if (state.stage) p.set('stage', state.stage)
  if (state.owner) p.set('owner', String(state.owner))
  if (state.onHold !== null) p.set('on_hold', state.onHold ? '1' : '0')
  if (state.late !== null) p.set('late', state.late ? '1' : '0')
  if (state.showCancelled) p.set('cancelled', '1')
  if (state.month && state.view === 'calendar') p.set('month', state.month)
  if (state.reviewerQueue) p.set('reviewer_queue', state.reviewerQueue === 'mine' ? 'mine' : '1')
  if (state.overdue !== null) p.set('overdue', state.overdue ? '1' : '0')
  if (state.unassigned) p.set('unassigned', state.unassigned)
  if (state.assignee) p.set('assignee_id', String(state.assignee))
  if (state.lateReason) p.set('late_reason', state.lateReason)
  if (state.pieceIds.length > 0) p.set('piece_ids', state.pieceIds.join(','))
  const s = p.toString()

  return s ? `?${s}` : ''
}

/** The API filters of a state. A `stage=cancelled` filter shows cancelled pieces whatever the toggle says. */
export function toPieceFilters(state: PlannerState, page = 1, perPage = 50): PieceFilters {
  return {
    campaign: state.campaign,
    platform: state.platform,
    stage: state.stage,
    owner: state.owner,
    on_hold: state.onHold,
    late: state.late,
    include_cancelled: state.showCancelled || state.stage === 'cancelled',
    reviewer_queue: state.reviewerQueue,
    overdue: state.overdue,
    unassigned: state.unassigned,
    assignee_id: state.assignee,
    late_reason: state.lateReason,
    piece_ids: state.pieceIds,
    page,
    per_page: perPage,
  }
}

/** How many filters (besides the view) are on: drives «إعادة الضبط» and the empty-state copy. */
export function activeFilterCount(state: PlannerState): number {
  return [state.campaign, state.platform, state.stage, state.owner, state.onHold, state.late].filter((v) => v !== null).length + (state.showCancelled ? 1 : 0) + overviewFilterCount(state)
}

/** The filters that come from an overview indicator (shown as removable chips above the planner). */
export function overviewFilterCount(state: PlannerState): number {
  return (state.reviewerQueue !== null ? 1 : 0) + [state.overdue, state.unassigned, state.assignee, state.lateReason].filter((v) => v !== null).length + (state.pieceIds.length > 0 ? 1 : 0)
}

/** The keys an overview indicator's `filter` may carry; anything else the server sends is ignored. */
const OVERVIEW_FILTER_KEYS = ['campaign', 'platform', 'stage', 'owner', 'on_hold', 'late', 'reviewer_queue', 'overdue', 'unassigned', 'assignee_id', 'late_reason', 'piece_ids'] as const

/**
 * The planner's URL for an overview indicator: the overview's own narrowing (campaign / platform) plus the indicator's server
 * `filter` (the filter wins on a clash), read through the planner's own parser so only valid values reach the URL.
 */
export function plannerFilterSearch(filter: Record<string, unknown>, base: { campaign?: number | null; platform?: Platform | null } = {}): string {
  const p = new URLSearchParams()
  if (base.campaign) p.set('campaign', String(base.campaign))
  if (base.platform) p.set('platform', base.platform)
  for (const key of OVERVIEW_FILTER_KEYS) {
    const v = filter[key]
    if (v === null || v === undefined || v === '') continue
    if (Array.isArray(v)) p.set(key, v.map(String).join(','))
    else if (typeof v === 'boolean') p.set(key, v ? '1' : '0')
    else if (typeof v === 'string' || typeof v === 'number') p.set(key, String(v))
  }
  // The list view shows every counted piece at once (the board hides nothing either, but the list reads as «these N pieces»).
  return plannerSearch({ ...parsePlannerParams(p), view: 'list' })
}

/** `YYYY-MM` of a date in the viewer's own zone. */
export function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)

  return monthKey(d)
}

/** The month's window as ISO instants ([first day 00:00 local, next month's first day 00:00 local)), for planned_from / planned_to. */
export function monthWindow(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number)

  return { from: new Date(y, m - 1, 1).toISOString(), to: new Date(y, m, 1).toISOString() }
}
