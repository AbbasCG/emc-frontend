import { beforeEach, describe, expect, it, vi } from 'vitest'
import { countWorkspace, buildWorkspaceRows, isTaskClosed, taskAwaitsAcceptance } from '@/lib/workspaceRows'
import type { OpsTask } from '@/types/operations'
import type { Ticket } from '@/types/ticket'

const http = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))

import { fetchMyWorkspace } from '@/api/myWorkspaceApi'

const taskRow = { id: 4, title: 'مهمة', status: 'planning', acceptance_status: 'pending', priority: 'medium', department: { id: 9, name: 'الإعلام' }, assigned_to: { id: 7, name: 'سلمى' } }
const ticketRow = { id: 42, ticket_number: 'EMC-TCK-42', title: 'عطل', status: 'ASSIGNED', priority: 'HIGH' }

beforeEach(() => vi.clearAllMocks())

describe('fetchMyWorkspace: one own-only read, the server decides who sees tickets', () => {
  it('reads /my-work/workspace once and keeps tasks and tickets for a technology member', async () => {
    http.get.mockResolvedValue({
      data: { success: true, data: { scope: 'tasks_and_tickets', includes_tickets: true, tasks: [taskRow], tickets: [ticketRow] }, meta: { tasks_total: 1, tickets_total: 1, truncated: false } },
    })

    const ws = await fetchMyWorkspace()

    expect(http.get).toHaveBeenCalledTimes(1)
    expect(http.get.mock.calls[0][0]).toBe('/my-work/workspace')
    expect(ws).toMatchObject({ includesTickets: true, tasksTotal: 1, ticketsTotal: 1, truncated: false, tasksTruncated: false, ticketsTruncated: false })
    expect(ws.tasks[0]).toMatchObject({ id: 4, department_name: 'الإعلام', assignee_name: 'سلمى', acceptance_status: 'pending' })
    expect(ws.tickets[0]).toMatchObject({ id: 42, ticket_number: 'EMC-TCK-42' })
  })

  it('never lets a ticket through unless the server said `tasks_and_tickets` with `includes_tickets`', async () => {
    http.get.mockResolvedValue({ data: { data: { scope: 'tasks', includes_tickets: false, tasks: [taskRow], tickets: [ticketRow] }, meta: {} } })
    const ws = await fetchMyWorkspace()
    expect(ws).toMatchObject({ includesTickets: false, tickets: [] })

    http.get.mockResolvedValue({ data: { data: { scope: 'tasks_and_tickets', tasks: [], tickets: [ticketRow] } } })
    expect((await fetchMyWorkspace()).tickets).toEqual([])
  })

  it('tolerates a thin payload and sends no query parameter that could widen the result', async () => {
    http.get.mockResolvedValue({ data: {} })
    const ws = await fetchMyWorkspace()

    expect(ws).toMatchObject({ includesTickets: false, tasks: [], tickets: [], tasksTotal: 0, truncated: false, tasksTruncated: false, ticketsTruncated: false })
    expect(http.get.mock.calls[0][1]).not.toHaveProperty('params')
  })

  it('reads which list the server cut, defaulting to false, and never reports a cut ticket list for a non-technology scope', async () => {
    http.get.mockResolvedValue({
      data: { data: { scope: 'tasks_and_tickets', includes_tickets: true, tasks: [], tickets: [] }, meta: { truncated: true, tasks_truncated: false, tickets_truncated: true, tasks_total: 3, tickets_total: 80 } },
    })
    expect(await fetchMyWorkspace()).toMatchObject({ truncated: true, tasksTruncated: false, ticketsTruncated: true, tasksTotal: 3, ticketsTotal: 80 })

    http.get.mockResolvedValue({ data: { data: { scope: 'tasks', includes_tickets: false, tasks: [], tickets: [] }, meta: { truncated: true, tasks_truncated: true, tickets_truncated: true } } })
    expect(await fetchMyWorkspace()).toMatchObject({ truncated: true, tasksTruncated: true, ticketsTruncated: false })
  })

  it('a failure is thrown, never shown as an empty workspace', async () => {
    http.get.mockRejectedValue(new Error('403'))
    await expect(fetchMyWorkspace()).rejects.toThrow()
  })
})

describe('workspace rows: active / closed and counters', () => {
  const task = (over: Partial<OpsTask>): OpsTask => ({ id: 1, title: 't', department_id: '1', status: 'planning', priority: 'medium', acceptance_status: 'accepted', ...over })
  const ticket = (over: Partial<Ticket>): Ticket => ({ id: 1, ticket_number: 'EMC-1', title: 'x', description: '', ticket_category: 'OLD_ISSUE', priority: 'LOW', department_id: 1, created_by_name: 'م', status: 'ASSIGNED', created_at: '', updated_at: '', ...over })

  it('a task awaiting acceptance is ACTIVE; completed, declined and cancelled tasks are closed; postponed stays active', () => {
    expect(taskAwaitsAcceptance(task({ status: 'idea', acceptance_status: 'pending' }))).toBe(true)
    expect(isTaskClosed(task({ status: 'idea', acceptance_status: 'pending' }))).toBe(false)
    expect(isTaskClosed(task({ status: 'completed' }))).toBe(true)
    expect(isTaskClosed(task({ acceptance_status: 'rejected' }))).toBe(true)
    expect(isTaskClosed(task({ status: 'cancelled' }))).toBe(true)
    expect(isTaskClosed(task({ status: 'postponed' }))).toBe(false)
    for (const s of ['in_progress', 'needs_evaluation', 'waiting_approval', 'planning'] as const) expect(isTaskClosed(task({ status: s })), s).toBe(false)
  })

  it('tickets: the five working states are active, the three finished ones closed (as the page always had it)', () => {
    const rows = buildWorkspaceRows([], (['ASSIGNED', 'IN_PROGRESS', 'PENDING_REVIEW', 'APPROVED_FOR_DEPLOY', 'PENDING_VERIFICATION', 'RESOLVED', 'UNRESOLVED', 'REJECTED_BY_ASSIGNEE'] as const).map((status, i) => ticket({ id: i + 1, status })))
    expect(rows.filter((r) => !r.closed)).toHaveLength(5)
    expect(rows.filter((r) => r.closed)).toHaveLength(3)
  })

  it('counts everything from the rows given and nothing else; a lone pending task is one active item', () => {
    const lone = countWorkspace(buildWorkspaceRows([task({ id: 9, status: 'idea', acceptance_status: 'pending' })], []))
    expect(lone).toEqual({ active: 1, closed: 0, total: 1, pendingAccept: 1, inProgress: 0, resolved: 0, unresolved: 0 })

    const none = countWorkspace([])
    expect(none).toEqual({ active: 0, closed: 0, total: 0, pendingAccept: 0, inProgress: 0, resolved: 0, unresolved: 0 })
  })

  it('keeps the server order (tasks, then tickets) and never re-sorts a row that awaits acceptance', () => {
    const rows = buildWorkspaceRows(
      [task({ id: 1, status: 'in_progress' }), task({ id: 2, status: 'idea', acceptance_status: 'pending' })],
      [ticket({ id: 3, status: 'IN_PROGRESS' }), ticket({ id: 4, status: 'ASSIGNED' })],
    )
    expect(rows.map((r) => r.key)).toEqual(['task:1', 'task:2', 'ticket:3', 'ticket:4'])
  })

  it('an accepted task in planning counts as in progress, so awaiting + in progress = the active count', () => {
    const c = countWorkspace(buildWorkspaceRows([task({ id: 1, status: 'planning' }), task({ id: 2, status: 'idea', acceptance_status: 'pending' }), task({ id: 3, status: 'postponed' }), task({ id: 4, status: 'completed' })], []))
    expect(c).toMatchObject({ active: 3, closed: 1, pendingAccept: 1, inProgress: 2, resolved: 1, unresolved: 0 })
    expect(c.pendingAccept + c.inProgress).toBe(c.active)
  })

  it('hides a collective-task parent the member also owns a copy of, so it is not counted twice', () => {
    const rows = buildWorkspaceRows([task({ id: 1, assignee_id: 7 }), task({ id: 2, assignee_id: 7, parent_task_id: 1 })], [])
    expect(rows.map((r) => r.id)).toEqual([2])
  })
})
