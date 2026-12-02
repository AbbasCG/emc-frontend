import apiClient from './axios'
import { normalizeOpsTask } from './normalizers/opsTask'
import type { OpsTask } from '@/types/operations'
import type { Ticket } from '@/types/ticket'

/**
 * `GET /my-work/workspace`: everything «مساحة العمل المكلّف بها» lists, in ONE own-only read.
 *
 * The SERVER decides who sees tickets: `scope` is `tasks_and_tickets` (and `includes_tickets` true) only for a member of the
 * technology department; for everybody else `scope` is `tasks` and `tickets` is always empty. This module never decides
 * that and never lets a ticket through when the server did not say so.
 */
export interface MyWorkspace {
  /** True only when the server sent `scope: tasks_and_tickets` with `includes_tickets`: the page then shows both kinds, each with its own badge. */
  includesTickets: boolean
  tasks: OpsTask[]
  tickets: Ticket[]
  /** The server's totals (before any cap); the page counts what it actually lists. */
  tasksTotal: number
  ticketsTotal: number
  /** More items exist than the server sent (either list). */
  truncated: boolean
  /** Which list was cut: the tasks, the tickets. Both default to false when the server does not say. */
  tasksTruncated: boolean
  ticketsTruncated: boolean
}

interface WorkspaceBody {
  data?: { scope?: unknown; includes_tickets?: unknown; tasks?: unknown; tickets?: unknown }
  meta?: { tasks_total?: unknown; tickets_total?: unknown; truncated?: unknown; tasks_truncated?: unknown; tickets_truncated?: unknown }
}

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const count = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)

export async function fetchMyWorkspace(signal?: AbortSignal): Promise<MyWorkspace> {
  const res = await apiClient.get<WorkspaceBody>('/my-work/workspace', { signal, skipErrorToast: true })
  const body = res.data ?? {}
  const data = body.data ?? {}
  const includesTickets = data.scope === 'tasks_and_tickets' && data.includes_tickets === true
  const tasks = list(data.tasks).map(normalizeOpsTask)
  // a ticket the server was not meant to send is dropped here as well: the page can never show one without the server's word
  const tickets = includesTickets ? (list(data.tickets) as Ticket[]) : []

  return {
    includesTickets,
    tasks,
    tickets,
    tasksTotal: count(body.meta?.tasks_total, tasks.length),
    ticketsTotal: count(body.meta?.tickets_total, tickets.length),
    truncated: body.meta?.truncated === true,
    tasksTruncated: body.meta?.tasks_truncated === true,
    // a ticket list the server was not meant to send is never reported as cut
    ticketsTruncated: includesTickets && body.meta?.tickets_truncated === true,
  }
}
