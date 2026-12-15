import apiClient from './axios'
import type { MyWorkColumnKey } from '@/lib/myWorkColumns'
import { MY_WORK_COLUMNS } from '@/lib/myWorkColumns'
import type { TaskPriority, TaskScope } from '@/types/operations'
import { normalizeAvailableActions, type TaskAvailableAction } from './taskActionsApi'

/**
 * GET /operations/work-board: the GLOBAL board. Every operational task and every assigned ticket of every assignee, in the
 * SAME eight columns as «مهامي ومسؤولياتي» (the server decides the column; the client never re-derives it).
 *
 * A card is a public-safe whitelist: seeing one grants nothing. `capabilities` is the viewer's REAL access:
 * `can_open` says whether the item's own page may be opened; accept / reject / complete exist only for the real assignee.
 * A ticket card the viewer cannot open arrives MASKED (`masked: true`, a generic title, no reference).
 * The old GET /operations/board is untouched and still feeds the task-management screens.
 */

export type WorkBoardKindFilter = 'all' | 'tasks' | 'tickets'
export type WorkBoardScope = 'all' | 'mine'

export interface WorkBoardParams {
  scope?: WorkBoardScope
  kind?: WorkBoardKindFilter
  /**
   * `default` = the viewer's own default department, resolved by the server in the same request (meta.default_department_id);
   * a positive id = that department (403 DEPARTMENT_NOT_ALLOWED when it is not one the viewer may view); absent = no filter.
   */
  department_id?: number | 'default'
  /** At most 100 characters; matches the title (and a ticket's number) of the items the viewer may open. */
  search?: string
  per_column?: number
  /** «Load more» of ONE column: `column` + `page` go together (a page without a column is a 422). */
  column?: MyWorkColumnKey
  page?: number
}

export interface WorkBoardCardCapabilities {
  can_open: boolean
  can_accept: boolean
  can_reject: boolean
  can_complete: boolean
  /**
   * TASK cards only (a ticket never carries them): the viewer holds tasks.update, the task is inside their scope and it is not
   * locked. The server computes it; the UI never infers it from a role.
   */
  can_edit: boolean
  /** TASK cards only: the viewer holds tasks.assign, the task is inside their scope and it is not locked. */
  can_reassign: boolean
}

export interface WorkBoardCard {
  key: string
  kind: 'task' | 'ticket'
  id: number
  reference: string | null
  title: string
  /** True: the viewer may not open this ticket, so title and reference are placeholders. Read-only, nothing else shown. */
  masked: boolean
  column: MyWorkColumnKey
  status: string
  acceptance: string | null
  stage: string | null
  stage_badge: string | null
  next_step: string | null
  priority: TaskPriority
  due_at: string | null
  is_overdue: boolean
  /** Null for an unassigned task, and for a viewer who is only the reporter of a ticket. */
  assignee: { id: number; name: string } | null
  department: { id: number; name: string } | null
  scope: TaskScope | null
  points: number | null
  hours: number | null
  estimate_hidden: boolean
  is_locked: boolean
  group_id: number | null
  is_mine: boolean
  updated_at: string | null
  capabilities: WorkBoardCardCapabilities
  /** TASK cards: what the viewer may do NOW (the «الإجراء التالي» actions). Always empty on a ticket card. */
  available_actions: TaskAvailableAction[]
}

export interface WorkBoardColumnData {
  key: MyWorkColumnKey
  label: string
  /** The column's TOTAL under the current filters (not the number of cards loaded). */
  count: number
  counts: { tasks: number; tickets: number }
  has_more: boolean
  items: WorkBoardCard[]
}

/**
 * What THIS viewer may do to tasks (`meta.task_actions`): create / assign / update, three independent permissions, and where.
 * `manageable_department_ids`: null = every department, a list = only those, an empty list = nowhere.
 */
export interface WorkBoardTaskActions {
  can_create: boolean
  can_assign: boolean
  can_update: boolean
  manageable_department_ids: number[] | null
}

/** No permission at all: what an answer without `task_actions` (or no answer yet) means. */
export const NO_TASK_ACTIONS: WorkBoardTaskActions = { can_create: false, can_assign: false, can_update: false, manageable_department_ids: [] }

/** How the server picked the viewer's default department (BoardTaskVisibility::defaultDepartment). */
export type DefaultDepartmentSource = 'primary' | 'single' | 'first_sorted' | 'none'

export interface WorkBoardMeta {
  scope: WorkBoardScope
  kind: WorkBoardKindFilter
  per_column: number
  column: MyWorkColumnKey | null
  page: number
  /** Totals of the WHOLE board under the filters; always present, also on a «load more» answer. Never recompute them from loaded cards. */
  counts: { all: number; tasks: number; tickets: number }
  task_actions: WorkBoardTaskActions
  generated_at: string | null
  /** The department filter the server APPLIED (null = every department within the viewer's scope). */
  applied_department_id: number | null
  default_department_id: number | null
  default_department_source: DefaultDepartmentSource
  /** The departments the viewer may pick, in the server's order. */
  departments: Array<{ id: number; name: string }>
  /** Whether «كل الإدارات» may be offered. */
  all_allowed: boolean
  visibility: 'all' | 'all_departments' | 'departments'
}

export interface WorkBoardResult {
  columns: WorkBoardColumnData[]
  meta: WorkBoardMeta
}

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const num = (v: unknown, d = 0): number => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d)
const numOrNull = (v: unknown): number | null => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)

const COLUMN_KEYS = MY_WORK_COLUMNS.map((c) => c.key)
const PRIORITIES: TaskPriority[] = ['low', 'medium', 'high', 'critical']

const person = (v: unknown): { id: number; name: string } | null => {
  const o = rec(v)

  return o.name == null ? null : { id: num(o.id), name: String(o.name) }
}

/** One card from whatever the server sent; a missing field becomes its safe empty value, never a crash. */
export function normalizeWorkBoardCard(raw: unknown): WorkBoardCard | null {
  const c = rec(raw)
  const kind = c.kind === 'ticket' ? 'ticket' : c.kind === 'task' ? 'task' : null
  const id = num(c.id)
  const column = COLUMN_KEYS.find((k) => k === c.column)
  if (!kind || id <= 0 || !column) return null
  const caps = rec(c.capabilities)
  const priority = PRIORITIES.find((p) => p === c.priority) ?? 'medium'

  return {
    key: typeof c.key === 'string' && c.key !== '' ? c.key : `${kind}:${id}`,
    kind,
    id,
    reference: strOrNull(c.reference),
    title: typeof c.title === 'string' ? c.title : '',
    masked: c.masked === true,
    column,
    status: typeof c.status === 'string' ? c.status : '',
    acceptance: strOrNull(c.acceptance),
    stage: strOrNull(c.stage),
    stage_badge: strOrNull(c.stage_badge),
    next_step: strOrNull(c.next_step),
    priority,
    due_at: strOrNull(c.due_at),
    is_overdue: c.is_overdue === true,
    assignee: person(c.assignee),
    department: person(c.department),
    scope: (strOrNull(c.scope) as TaskScope | null) ?? null,
    points: numOrNull(c.points),
    hours: numOrNull(c.hours),
    estimate_hidden: c.estimate_hidden === true,
    is_locked: c.is_locked === true,
    group_id: numOrNull(c.group_id),
    is_mine: c.is_mine === true,
    updated_at: strOrNull(c.updated_at),
    // A missing flag is «no»: nothing is offered on a guess.
    capabilities: {
      can_open: caps.can_open === true,
      can_accept: caps.can_accept === true,
      can_reject: caps.can_reject === true,
      can_complete: caps.can_complete === true,
      can_edit: caps.can_edit === true,
      can_reassign: caps.can_reassign === true,
    },
    available_actions: kind === 'task' ? normalizeAvailableActions(c.available_actions) : [],
  }
}

/** `meta.task_actions` from whatever the server sent: a missing or malformed block is «no permission», never a guess. */
export function normalizeTaskActions(raw: unknown): WorkBoardTaskActions {
  const a = rec(raw)
  const ids = a.manageable_department_ids
  const manageable = ids === null ? null : Array.isArray(ids) ? ids.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0) : []

  return {
    can_create: a.can_create === true,
    can_assign: a.can_assign === true,
    can_update: a.can_update === true,
    manageable_department_ids: manageable,
  }
}

const SOURCES: readonly DefaultDepartmentSource[] = ['primary', 'single', 'first_sorted', 'none']
const positiveOrNull = (v: unknown): number | null => {
  const n = numOrNull(v)

  return n !== null && n > 0 ? n : null
}

/** The department part of `meta`: a missing block is «no filter, nothing to pick», never a guess. */
export function normalizeDepartmentMeta(meta: Record<string, unknown>): Pick<WorkBoardMeta, 'applied_department_id' | 'default_department_id' | 'default_department_source' | 'departments' | 'all_allowed' | 'visibility'> {
  return {
    applied_department_id: positiveOrNull(meta.applied_department_id),
    default_department_id: positiveOrNull(meta.default_department_id),
    default_department_source: SOURCES.find((x) => x === meta.default_department_source) ?? 'none',
    departments: arr(meta.departments)
      .map((d) => {
        const o = rec(d)
        const id = positiveOrNull(o.id)

        return id === null ? null : { id, name: typeof o.name === 'string' && o.name !== '' ? o.name : String(id) }
      })
      .filter((d): d is { id: number; name: string } => d !== null),
    all_allowed: meta.all_allowed === true,
    visibility: meta.visibility === 'all' || meta.visibility === 'all_departments' ? meta.visibility : 'departments',
  }
}

export async function fetchWorkBoard(params: WorkBoardParams = {}, { signal }: { signal?: AbortSignal } = {}): Promise<WorkBoardResult> {
  const query: Record<string, string | number> = {}
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') query[k] = v as string | number

  const res = await apiClient.get<unknown>('/operations/work-board', { params: query, signal, skipErrorToast: true })
  const body = rec(res.data)
  const meta = rec(body.meta)
  const counts = rec(meta.counts)

  return {
    columns: arr(rec(body.data).columns)
      .map((x) => {
        const c = rec(x)
        const key = COLUMN_KEYS.find((k) => k === c.key)
        if (!key) return null
        const cc = rec(c.counts)

        return {
          key,
          label: typeof c.label === 'string' ? c.label : '',
          count: num(c.count),
          counts: { tasks: num(cc.tasks), tickets: num(cc.tickets) },
          has_more: c.has_more === true,
          items: arr(c.items).map(normalizeWorkBoardCard).filter((i): i is WorkBoardCard => i !== null),
        } satisfies WorkBoardColumnData
      })
      .filter((c): c is WorkBoardColumnData => c !== null),
    meta: {
      scope: meta.scope === 'mine' ? 'mine' : 'all',
      kind: meta.kind === 'tasks' || meta.kind === 'tickets' ? meta.kind : 'all',
      per_column: num(meta.per_column, 30),
      column: COLUMN_KEYS.find((k) => k === meta.column) ?? null,
      page: num(meta.page, 1),
      counts: { all: num(counts.all), tasks: num(counts.tasks), tickets: num(counts.tickets) },
      task_actions: normalizeTaskActions(meta.task_actions),
      generated_at: strOrNull(meta.generated_at),
      ...normalizeDepartmentMeta(meta),
    },
  }
}
