import type { OpsTask } from '@/types/operations'
import type { Ticket, TicketStatus } from '@/types/ticket'
import { hideOwnedParents } from './myWork'
import { columnForTask, type MyWorkColumnKey } from './myWorkColumns'

/**
 * «مساحة العمل المكلّف بها»: one list for the member's tasks AND (for a technology member, the server's word) tickets.
 * A row is a discriminated union so a task can never be rendered, opened or accepted as a ticket (or the other way round):
 * every branch that touches them switches on `kind`.
 */
export type WorkspaceRow =
  | { kind: 'task'; key: string; id: number; task: OpsTask; closed: boolean }
  | { kind: 'ticket'; key: string; id: number; ticket: Ticket; closed: boolean }

/** Tickets: active = still being worked (accepted or waiting for the review / deployment / live test); closed = finished or declined. */
const CLOSED_TICKET_STATUSES: readonly TicketStatus[] = ['RESOLVED', 'UNRESOLVED', 'REJECTED_BY_ASSIGNEE']

/** The columns of `lib/myWork` whose tasks are finished or declined by the member. Everything else (pending acceptance included) is active. */
const CLOSED_TASK_COLUMNS: readonly MyWorkColumnKey[] = ['completed', 'closed']

const taskColumn = (t: OpsTask): MyWorkColumnKey => columnForTask(t.status, t.acceptance_status)

/** A cancelled task is over, whoever cancelled it; a postponed one is still the member's to resume. */
export const isTaskClosed = (t: OpsTask): boolean => CLOSED_TASK_COLUMNS.includes(taskColumn(t)) || t.status === 'cancelled'

/** A task that waits for the member's own «قبول» / «اعتذار»: the same rule the cards of «مهامي ومسؤولياتي» use. */
export const taskAwaitsAcceptance = (t: OpsTask): boolean => taskColumn(t) === 'pending' && t.acceptance_status === 'pending'

export const isTicketClosed = (t: Ticket): boolean => CLOSED_TICKET_STATUSES.includes(t.status)

/**
 * The rows of the page, in the server's order: tasks first, then tickets. A collective-task parent the member also owns a copy
 * of is hidden, exactly as on «مهامي ومسؤولياتي». Nothing is re-sorted, so a card never jumps when its state changes.
 */
export function buildWorkspaceRows(tasks: OpsTask[], tickets: Ticket[]): WorkspaceRow[] {
  const taskRows: WorkspaceRow[] = hideOwnedParents(tasks).map((task) => ({ kind: 'task', key: `task:${task.id}`, id: task.id, task, closed: isTaskClosed(task) }))
  const ticketRows: WorkspaceRow[] = tickets.map((ticket) => ({ kind: 'ticket', key: `ticket:${ticket.id}`, id: ticket.id, ticket, closed: isTicketClosed(ticket) }))

  return [...taskRows, ...ticketRows]
}

export interface WorkspaceCounts {
  /** Rows in the «active» tab. */
  active: number
  /** Rows in the «closed» tab. */
  closed: number
  /** The header total: every row the page lists. */
  total: number
  /** The four summary cards. `inProgress`: every ACTIVE task that is not waiting for the member's answer, plus the tickets IN_PROGRESS. */
  pendingAccept: number
  inProgress: number
  resolved: number
  /** Tickets that could not be solved + tasks the member declined. */
  unresolved: number
}

/** Every counter of the page, computed from the rows the member can see and from nothing else. */
export function countWorkspace(rows: WorkspaceRow[]): WorkspaceCounts {
  const counts: WorkspaceCounts = { active: 0, closed: 0, total: rows.length, pendingAccept: 0, inProgress: 0, resolved: 0, unresolved: 0 }

  for (const row of rows) {
    if (row.closed) counts.closed += 1
    else counts.active += 1

    if (row.kind === 'ticket') {
      if (row.ticket.status === 'ASSIGNED') counts.pendingAccept += 1
      else if (row.ticket.status === 'IN_PROGRESS') counts.inProgress += 1
      else if (row.ticket.status === 'RESOLVED') counts.resolved += 1
      else if (row.ticket.status === 'UNRESOLVED') counts.unresolved += 1
      continue
    }

    const column = taskColumn(row.task)
    if (taskAwaitsAcceptance(row.task)) counts.pendingAccept += 1
    else if (!row.closed) counts.inProgress += 1
    else if (column === 'completed') counts.resolved += 1
    else if (column === 'closed') counts.unresolved += 1
  }

  return counts
}
