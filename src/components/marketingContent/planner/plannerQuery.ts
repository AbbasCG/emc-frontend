import { PLATFORMS, STAGES, type PieceFilters, type Platform, type Stage } from '@/api/marketingContentApi'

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
}

const positiveInt = (raw: string | null): number | null => {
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
    page,
    per_page: perPage,
  }
}

/** How many filters (besides the view) are on: drives «إعادة الضبط» and the empty-state copy. */
export function activeFilterCount(state: PlannerState): number {
  return [state.campaign, state.platform, state.stage, state.owner, state.onHold, state.late].filter((v) => v !== null).length + (state.showCancelled ? 1 : 0)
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
