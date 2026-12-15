import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { AxiosError, type AxiosResponse } from 'axios'
import type { OpsTask } from '@/types/operations'
import type { Ticket, TicketCapabilities } from '@/types/ticket'
import type { MyWorkspace } from '@/api/myWorkspaceApi'

/**
 * «مساحة العمل المكلّف بها»: ONE list for the member's tasks and (technology members only) tickets, read from
 * `GET /my-work/workspace`. A tiny fake server below answers the workspace read, the single-object reads and the accept calls,
 * so the tests can watch the page update IN PLACE after an action. The server's `scope` decides everything; the page never
 * decides who is a technology member.
 */

interface ServerMeta {
  tasksTotal: number
  ticketsTotal: number
  truncated: boolean
  tasksTruncated: boolean
  ticketsTruncated: boolean
}

interface Server {
  scope: 'tasks' | 'tasks_and_tickets'
  tasks: OpsTask[]
  tickets: Ticket[]
  meta: Partial<ServerMeta>
}

const deferred = <T,>() => {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => { resolve = r })

  return { promise, resolve }
}

const mocks = vi.hoisted(() => ({
  server: { scope: 'tasks', tasks: [], tickets: [], meta: {} } as unknown as Server,
  fetchMyWorkspace: vi.fn(),
  acceptMyTask: vi.fn(),
  rejectMyTask: vi.fn(),
  fetchMyTask: vi.fn(),
  boardTask: vi.fn(),
  taskAction: vi.fn(),
  commentOnMyTask: vi.fn(),
  toggleMyChecklist: vi.fn(),
  getTicket: vi.fn(),
  acceptTicket: vi.fn(),
  canAccess: vi.fn(),
  toastSuccess: vi.fn(),
  toastDismiss: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('@/api/myWorkspaceApi', () => ({ fetchMyWorkspace: mocks.fetchMyWorkspace }))
vi.mock('@/api/tasksApi', () => ({
  acceptMyTask: mocks.acceptMyTask,
  rejectMyTask: mocks.rejectMyTask,
  fetchMyTask: mocks.fetchMyTask,
  commentOnMyTask: mocks.commentOnMyTask,
  toggleMyChecklist: mocks.toggleMyChecklist,
  fetchMyTasks: vi.fn(),
  fetchTasks: vi.fn(),
  fetchTask: vi.fn(),
  updateTask: vi.fn(),
  addTaskComment: vi.fn(),
}))
// The «الإجراء التالي» card: the task's actions (GET /operations/work-board/tasks/{id}) and the action itself, answered by the fake server.
vi.mock('@/api/taskActionsApi', async (orig) => ({
  ...(await orig<typeof import('@/api/taskActionsApi')>()),
  fetchBoardTask: (...a: unknown[]) => mocks.boardTask(...a),
  performTaskAction: (...a: unknown[]) => mocks.taskAction(...a),
}))
vi.mock('@/services/ticketService', () => ({
  ticketService: {
    getTicket: (...a: unknown[]) => mocks.getTicket(...a),
    acceptTask: (...a: unknown[]) => mocks.acceptTicket(...a),
    rejectTask: vi.fn(),
    completeTask: vi.fn(),
    addComment: vi.fn(),
  },
}))
vi.mock('@/api/meetingsApi', () => ({ fetchMeetings: vi.fn().mockResolvedValue({ rows: [] }) }))
vi.mock('@/contexts/PageAccessContext', () => ({ usePageAccess: () => ({ canAccessPath: mocks.canAccess }) }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 7, name: 'سلمى' }, isLoading: false }) }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/toast', () => ({ default: { success: (...a: unknown[]) => mocks.toastSuccess(...a), error: (...a: unknown[]) => mocks.toastError(...a), warning: vi.fn(), message: vi.fn(), dismiss: (...a: unknown[]) => mocks.toastDismiss(...a) } }))

import AssigneeWorkspacePage from '@/components/tickets/AssigneeWorkspacePage'

const task = (over: Partial<OpsTask> = {}): OpsTask => ({
  id: 12, title: 'تصميم منشور', description: 'منشور للحملة', department_id: '3', department_name: 'الإعلام', assignee_id: 7, assignee_name: 'سلمى',
  status: 'planning', priority: 'medium', acceptance_status: 'accepted', due_at: '2099-01-01', checklist: [], comments: [], ...over,
})
const pendingTask = (over: Partial<OpsTask> = {}): OpsTask => task({ id: 13, title: 'مراجعة المحتوى', status: 'idea', acceptance_status: 'pending', ...over })

const NO_CAPS: TicketCapabilities = {
  approve: false, reject: false, reassign: false, accept_task: false, reject_task: false, complete_task: false, add_internal_note: false, comment: true,
}
const ticket = (over: Partial<Ticket> = {}): Ticket => ({
  id: 42, ticket_number: 'EMC-TCK-42', title: 'عطل في الطابعة', description: 'الطابعة لا تعمل', ticket_category: 'OLD_ISSUE', priority: 'HIGH',
  department_id: 1, created_by_name: 'محمد', assigned_to_id: 7, status: 'ASSIGNED', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  capabilities: { ...NO_CAPS, accept_task: true, reject_task: true }, attachments: [], ...over,
})

const setServer = (scope: Server['scope'], tasks: OpsTask[], tickets: Ticket[] = [], meta: Server['meta'] = {}) => {
  mocks.server = { scope, tasks, tickets, meta }
}

const mount = () => render(<MemoryRouter><AssigneeWorkspacePage /></MemoryRouter>)
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T

const statValue = (label: string): string => {
  const summary = screen.getByRole('region', { name: 'ملخص الحالات' })

  return within(summary).getByText(label).previousElementSibling?.textContent ?? ''
}

beforeEach(() => {
  vi.clearAllMocks()
  // no queued or persistent rejection may leak from one test into the next
  mocks.fetchMyWorkspace.mockReset()
  setServer('tasks', [])
  mocks.canAccess.mockReturnValue(false)

  mocks.fetchMyWorkspace.mockImplementation(async (): Promise<MyWorkspace> => {
    const s = clone(mocks.server)
    const includesTickets = s.scope === 'tasks_and_tickets'

    const tickets = includesTickets ? s.tickets : []

    return {
      includesTickets, tasks: s.tasks, tickets,
      tasksTotal: s.meta.tasksTotal ?? s.tasks.length, ticketsTotal: s.meta.ticketsTotal ?? tickets.length,
      truncated: s.meta.truncated ?? false, tasksTruncated: s.meta.tasksTruncated ?? false, ticketsTruncated: s.meta.ticketsTruncated ?? false,
    }
  })
  // the single-object read carries the thread, which the list rows do not
  mocks.fetchMyTask.mockImplementation(async (id: number) => {
    const t = clone(mocks.server.tasks.find((x) => x.id === id)) as OpsTask

    return { ...t, comments: [...(t.comments ?? []), { id: 1000 + id, author_name: 'المدير', body: `تعليق ${id}`, created_at: '2026-12-01T09:00:00Z' }] }
  })
  mocks.getTicket.mockImplementation(async (id: number) => ({ success: true, data: clone(mocks.server.tickets.find((t) => t.id === id)) }))
  mocks.acceptMyTask.mockImplementation(async (id: number) => {
    const t = mocks.server.tasks.find((x) => x.id === id)
    if (t) {
      t.acceptance_status = 'accepted'
      if (t.status === 'idea' || t.status === 'under_review') t.status = 'planning'
    }
  })
  mocks.rejectMyTask.mockImplementation(async (id: number) => {
    const t = mocks.server.tasks.find((x) => x.id === id)
    if (t) t.acceptance_status = 'rejected'
  })
  mocks.acceptTicket.mockImplementation(async (id: number) => {
    const t = mocks.server.tickets.find((x) => x.id === id)
    if (t) {
      t.status = 'IN_PROGRESS'
      t.capabilities = { ...NO_CAPS, complete_task: true }
    }

    return { success: true }
  })
  // what the server offers the assignee: start a planned task, hand in a running one
  const ACTIONS: Partial<Record<OpsTask['status'], { key: string; label: string; target_status: OpsTask['status']; message: string }>> = {
    planning: { key: 'start_execution', label: 'بدء التنفيذ', target_status: 'in_progress', message: 'بدأ تنفيذ المهمة.' },
    in_progress: { key: 'submit_for_review', label: 'تسليم للاعتماد والتقييم', target_status: 'needs_evaluation', message: 'تم تسليم المهمة، وهي الآن بانتظار الاعتماد والتقييم.' },
  }
  const detailOf = (t: OpsTask) => {
    const a = t.acceptance_status === 'pending' ? undefined : ACTIONS[t.status]

    return {
      task: clone(t), departmentId: 3, capabilities: { is_mine: true, can_edit: false, can_reassign: false },
      actions: a ? [{ key: a.key, label: a.label, target_status: a.target_status, requires_reason: false, requires_assignee: false, requires_evaluation: false }] : [],
    }
  }
  mocks.boardTask.mockImplementation(async (id: number) => detailOf(mocks.server.tasks.find((x) => x.id === id) as OpsTask))
  mocks.taskAction.mockImplementation(async (id: number, body: { action: string; expected_status: OpsTask['status'] }) => {
    const t = mocks.server.tasks.find((x) => x.id === id) as OpsTask
    const a = ACTIONS[t.status]
    if (!a || a.key !== body.action || body.expected_status !== t.status) throw new Error('unexpected action in the test')
    const from = t.status
    t.status = a.target_status

    return { message: a.message, detail: detailOf(t), fromStatus: from, toStatus: t.status }
  })
  mocks.commentOnMyTask.mockImplementation(async (id: number, text: string) => {
    const t = mocks.server.tasks.find((x) => x.id === id)
    t?.comments?.push({ id: 900, author_name: 'سلمى', body: text, created_at: '2026-12-02T10:00:00Z' })
  })
  mocks.toggleMyChecklist.mockImplementation(async (id: number, itemId: number, done: boolean) => {
    const t = mocks.server.tasks.find((x) => x.id === id)
    const item = t?.checklist?.find((c) => c.id === itemId)
    if (t && item) {
      item.done = done
      t.checklist_done = (t.checklist ?? []).filter((c) => c.done).length
    }
  })
})

describe('a member outside technology: only tasks', () => {
  it('lists a task awaiting acceptance in the active tab with task wording, and no ticket UI at all', async () => {
    setServer('tasks', [pendingTask()])
    mount()

    expect(await screen.findByText('مراجعة المحتوى')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'المهام النشطة (1)' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'المهام المغلقة (0)' })).toBeInTheDocument()
    expect(screen.getByTestId('workspace-total')).toHaveTextContent('إجمالي المهام: 1')
    expect(screen.getByRole('button', { name: 'تحديث' })).toBeInTheDocument()
    expect(screen.getByTestId('task-status')).toHaveTextContent('بانتظار قبولك')

    // no kind badges, no ticket vocabulary anywhere on the page
    expect(screen.queryByTestId('kind-badge')).not.toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/تذكرة|تذاكر|التذاكر/)
    expect(screen.queryByRole('tab', { name: /العناصر/ })).not.toBeInTheDocument()
  })

  it('opens the task in the DETAIL COLUMN (not a slide-over, modal or page) with the details of a task', async () => {
    setServer('tasks', [task({ checklist: [{ id: 1, label: 'مسودة', done: false }], comments: [{ id: 5, author_name: 'المدير', body: 'ابدأ بالمسودة', created_at: '2026-12-01T09:00:00Z' }] })])
    const user = userEvent.setup()
    mount()

    await user.click(await screen.findByRole('button', { name: /تصميم منشور/ }))

    const detail = await screen.findByTestId('workspace-task-detail')
    expect(mocks.fetchMyTask).toHaveBeenCalledWith(12)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'إغلاق' })).not.toBeInTheDocument()
    expect(detail.closest('.fixed')).toBeNull()
    expect(within(detail).getByRole('heading', { level: 2, name: 'تصميم منشور' })).toBeInTheDocument()
    expect(within(detail).getByText('وصف المهمة')).toBeInTheDocument()
    expect(await within(detail).findByRole('checkbox', { name: 'مسودة' })).toBeInTheDocument()
    expect(await within(detail).findByText('ابدأ بالمسودة')).toBeInTheDocument()
    // tasks-only scope: no «مهمة» badge in the details either, and the status pill sits under the title, not beside it
    expect(within(detail).queryByTestId('kind-badge')).not.toBeInTheDocument()
    const title = within(detail).getByRole('heading', { level: 2, name: 'تصميم منشور' })
    expect(title.parentElement).not.toContainElement(within(detail).getByTestId('task-status'))
    // a task never carries ticket-only parts
    expect(screen.queryByText(/ملاحظات داخلية/)).not.toBeInTheDocument()
    expect(screen.queryByText('سجل الأحداث')).not.toBeInTheDocument()
    expect(screen.getByLabelText('تفاصيل المهمة')).toBeInTheDocument()
  })

  it('accepts through the TASK endpoint and updates the card, the details, the stage and the counters in place', async () => {
    setServer('tasks', [pendingTask()])
    const user = userEvent.setup()
    mount()

    const card = await screen.findByTestId('workspace-task-card')
    expect(statValue('تنتظر قبولك')).toBe('1')
    await user.click(card)
    const detail = await screen.findByTestId('workspace-task-detail')
    expect(within(detail).getByTestId('task-accept-block')).toBeInTheDocument()
    // the card of a task has no accept button of its own: the answer is given in the details, like a ticket
    expect(within(card).queryByRole('button', { name: /قبول/ })).not.toBeInTheDocument()

    await user.click(within(detail).getByRole('button', { name: 'قبول المهمة' }))

    await waitFor(() => expect(mocks.acceptMyTask).toHaveBeenCalledWith(13))
    expect(mocks.acceptTicket).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByTestId('task-accept-block')).not.toBeInTheDocument())
    // same card element (no remount / reload), now in its accepted stage
    expect(screen.getByTestId('workspace-task-card')).toBe(card)
    expect(within(card).getByTestId('task-status')).toHaveTextContent('قيد التخطيط')
    expect(within(screen.getByTestId('workspace-task-detail')).getByTestId('task-status')).toHaveTextContent('قيد التخطيط')
    expect(statValue('تنتظر قبولك')).toBe('0')
    expect(screen.queryByText('جاري تحميل مساحة العمل...')).not.toBeInTheDocument()
    // once accepted, the next step is the server's action (never a status select)
    expect(await screen.findByRole('button', { name: 'بدء التنفيذ' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    // the accept block is gone: focus moves to the details heading (not the body) and the result is announced
    expect(screen.getByRole('heading', { level: 2, name: 'مراجعة المحتوى' })).toHaveFocus()
    expect(screen.getByTestId('workspace-live')).toHaveTextContent('تم قبول المهمة')
  })

  it('declines through the TASK endpoint with a reason, and the task moves to the closed tab', async () => {
    setServer('tasks', [pendingTask()])
    const user = userEvent.setup()
    mount()

    await user.click(await screen.findByTestId('workspace-task-card'))
    const detail = await screen.findByTestId('workspace-task-detail')
    await user.click(within(detail).getByRole('button', { name: /اعتذار \/ رفض المهمة/ }))

    const modal = await screen.findByTestId('task-reject-modal')
    await user.type(within(modal).getByLabelText(/سبب الاعتذار/), 'تعارض في المواعيد')
    await user.click(within(modal).getByRole('button', { name: 'تأكيد الاعتذار' }))

    await waitFor(() => expect(mocks.rejectMyTask).toHaveBeenCalledWith(13, 'تعارض في المواعيد'))
    expect(await screen.findByRole('tab', { name: 'المهام النشطة (0)' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'المهام المغلقة (1)' })).toBeInTheDocument()
    expect(screen.getByText('لا مهام نشطة حالياً')).toBeInTheDocument()
  })

  it('moves the task through «الإجراء التالي» (the action with the status the member saw), ticks the checklist and comments through the member endpoints', async () => {
    setServer('tasks', [task({ status: 'planning', checklist: [{ id: 1, label: 'مسودة', done: false }] })])
    const user = userEvent.setup()
    mount()

    await user.click(await screen.findByTestId('workspace-task-card'))
    const detail = await screen.findByTestId('workspace-task-detail')

    expect(within(detail).queryByRole('combobox')).not.toBeInTheDocument()
    expect(within(detail).getByTestId('status-readonly')).toHaveTextContent('قيد التخطيط')
    await user.click(await within(detail).findByRole('button', { name: 'بدء التنفيذ' }))
    await waitFor(() => expect(mocks.taskAction).toHaveBeenCalledWith(12, { action: 'start_execution', expected_status: 'planning' }))
    expect(mocks.taskAction).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(within(screen.getByTestId('workspace-task-card')).getByTestId('task-status')).toHaveTextContent('قيد التنفيذ'))
    expect(within(detail).getByTestId('status-readonly')).toHaveTextContent('قيد التنفيذ')
    expect(statValue('قيد التنفيذ')).toBe('1')
    expect(screen.getByTestId('workspace-live')).toHaveTextContent('بدأ تنفيذ المهمة.')
    // the next step follows the new stage
    expect(await within(detail).findByRole('button', { name: 'تسليم للاعتماد والتقييم' })).toBeInTheDocument()

    await user.click(await within(detail).findByRole('checkbox', { name: 'مسودة' }))
    await waitFor(() => expect(mocks.toggleMyChecklist).toHaveBeenCalledWith(12, 1, true))

    await user.type(within(detail).getByPlaceholderText('أضف تعليقاً...'), 'تم البدء')
    await user.click(within(detail).getByRole('button', { name: 'إرسال' }))
    await waitFor(() => expect(mocks.commentOnMyTask).toHaveBeenCalledWith(12, 'تم البدء'))
    expect(await within(detail).findByText('تم البدء')).toBeInTheDocument()
  })

  it('a task waiting for the member\'s answer shows its stage read-only: the accept block is the next step, no action card', async () => {
    setServer('tasks', [pendingTask()])
    const user = userEvent.setup()
    mount()

    await user.click(await screen.findByTestId('workspace-task-card'))
    const detail = await screen.findByTestId('workspace-task-detail')

    expect(within(detail).getByTestId('status-hint')).toHaveTextContent('اقبل المهمة أولًا')
    expect(within(detail).queryByRole('combobox')).not.toBeInTheDocument()
    expect(within(detail).queryByTestId('next-action-card')).not.toBeInTheDocument()
    expect(mocks.taskAction).not.toHaveBeenCalled()
  })

  it('computes the tab counts, the four cards and the header total from the listed tasks only', async () => {
    setServer('tasks', [
      pendingTask({ id: 1, title: 'أ' }),
      task({ id: 2, title: 'ب', status: 'in_progress' }),
      task({ id: 3, title: 'ج', status: 'completed' }),
      task({ id: 4, title: 'د', status: 'planning', acceptance_status: 'rejected' }),
      task({ id: 5, title: 'هـ', status: 'postponed' }),
    ])
    mount()

    await screen.findByText('أ')
    // active: awaiting, in progress, postponed · closed: completed, declined
    expect(screen.getByRole('tab', { name: 'المهام النشطة (3)' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'المهام المغلقة (2)' })).toBeInTheDocument()
    expect(screen.getByTestId('workspace-total')).toHaveTextContent('إجمالي المهام: 5')
    // awaiting acceptance + «قيد التنفيذ» (every other ACTIVE task: in progress and postponed) = the active tab
    expect(statValue('تنتظر قبولك')).toBe('1')
    expect(statValue('قيد التنفيذ')).toBe('2')
    expect(statValue('مكتملة')).toBe('1')
    expect(statValue('معتذر عنها')).toBe('1')
    expect(screen.queryByText('د')).not.toBeInTheDocument()
  })

  it('says what each empty tab means, never a blank area', async () => {
    setServer('tasks', [task({ status: 'completed' })])
    const user = userEvent.setup()
    mount()

    expect(await screen.findByText('لا مهام نشطة حالياً')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'المهام المغلقة (1)' }))
    expect(screen.getByText('تصميم منشور')).toBeInTheDocument()
    expect(screen.queryByText('لا مهام مغلقة')).not.toBeInTheDocument()
  })

  it('shows the closed-tab empty state when nothing is closed', async () => {
    setServer('tasks', [task()])
    const user = userEvent.setup()
    mount()

    await screen.findByText('تصميم منشور')
    await user.click(screen.getByRole('tab', { name: 'المهام المغلقة (0)' }))
    expect(screen.getByText('لا مهام مغلقة')).toBeInTheDocument()
  })

  it('refresh reloads the list and the counters together', async () => {
    setServer('tasks', [task()])
    const user = userEvent.setup()
    mount()

    await screen.findByText('تصميم منشور')
    expect(mocks.fetchMyWorkspace).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('workspace-total')).toHaveTextContent('إجمالي المهام: 1')

    setServer('tasks', [task(), pendingTask()])
    await user.click(screen.getByRole('button', { name: 'تحديث' }))

    expect(await screen.findByText('مراجعة المحتوى')).toBeInTheDocument()
    expect(mocks.fetchMyWorkspace).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('workspace-total')).toHaveTextContent('إجمالي المهام: 2')
    expect(screen.getByRole('tab', { name: 'المهام النشطة (2)' })).toBeInTheDocument()
    expect(statValue('تنتظر قبولك')).toBe('1')
  })

  it('a failed load offers a retry; it is never shown as an empty list', async () => {
    mocks.fetchMyWorkspace.mockRejectedValueOnce(new Error('network'))
    setServer('tasks', [task()])
    const user = userEvent.setup()
    mount()

    expect(await screen.findByText('تعذر تحميل مساحة العمل')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /إعادة المحاولة/ }))
    expect(await screen.findByText('تصميم منشور')).toBeInTheDocument()
  })

  it('links to the operations board only for someone who may open it', async () => {
    setServer('tasks', [task()])
    mocks.canAccess.mockReturnValue(true)
    mount()

    expect(await screen.findByTestId('workspace-board-link')).toHaveAttribute('href', '/dashboard/operations/board')
  })

  it('has no board link without page access to it', async () => {
    setServer('tasks', [task()])
    mount()
    await screen.findByText('تصميم منشور')

    expect(screen.queryByTestId('workspace-board-link')).not.toBeInTheDocument()
  })
})

describe('a technology member: tasks and tickets in ONE list', () => {
  it('shows one task and one ticket together, each with its own badge on the card and in the detail header', async () => {
    setServer('tasks_and_tickets', [pendingTask()], [ticket()])
    const user = userEvent.setup()
    mount()

    const taskCard = await screen.findByTestId('workspace-task-card')
    const ticketCard = screen.getByRole('button', { name: /عطل في الطابعة/ })
    expect(within(taskCard).getByTestId('kind-badge')).toHaveTextContent('مهمة')
    expect(within(ticketCard).getByTestId('kind-badge')).toHaveTextContent('تذكرة')

    expect(screen.getByRole('tab', { name: 'العناصر النشطة (2)' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'العناصر المغلقة (0)' })).toBeInTheDocument()
    expect(screen.getByTestId('workspace-total')).toHaveTextContent('إجمالي العناصر: 2')
    expect(statValue('تنتظر قبولك')).toBe('2')

    await user.click(taskCard)
    const taskDetail = await screen.findByTestId('workspace-task-detail')
    expect(within(taskDetail).getByTestId('kind-badge')).toHaveTextContent('مهمة')

    await user.click(ticketCard)
    const heading = await screen.findByRole('heading', { level: 2, name: 'عطل في الطابعة' })
    expect(screen.queryByTestId('workspace-task-detail')).not.toBeInTheDocument()
    const header = heading.closest('div.bg-navy') as HTMLElement
    expect(within(header).getByTestId('kind-badge')).toHaveTextContent('تذكرة')
  })

  it('the task accepts through the TASK endpoint and the ticket through the TICKET endpoint', async () => {
    setServer('tasks_and_tickets', [pendingTask()], [ticket()])
    const user = userEvent.setup()
    mount()

    await user.click(await screen.findByTestId('workspace-task-card'))
    const detail = await screen.findByTestId('workspace-task-detail')
    await user.click(within(detail).getByRole('button', { name: 'قبول المهمة' }))
    await waitFor(() => expect(mocks.acceptMyTask).toHaveBeenCalledWith(13))
    expect(mocks.acceptTicket).not.toHaveBeenCalled()

    mocks.acceptMyTask.mockClear()
    await user.click(screen.getByRole('button', { name: /عطل في الطابعة/ }))
    await screen.findByRole('heading', { level: 2, name: 'عطل في الطابعة' })
    await user.click(await screen.findByRole('button', { name: 'قبول التكليف' }))
    await waitFor(() => expect(mocks.acceptTicket).toHaveBeenCalledWith(42))
    expect(mocks.acceptMyTask).not.toHaveBeenCalled()
  })

  it('counts tasks and tickets together across the tabs and the four cards', async () => {
    setServer('tasks_and_tickets',
      [pendingTask({ id: 1, title: 'مهمة معلقة' }), task({ id: 2, title: 'مهمة جارية', status: 'in_progress' }), task({ id: 3, title: 'مهمة منتهية', status: 'completed' })],
      [ticket({ id: 10, title: 'تذكرة جديدة', status: 'ASSIGNED' }), ticket({ id: 11, title: 'تذكرة جارية', status: 'IN_PROGRESS' }), ticket({ id: 12, title: 'تذكرة محلولة', status: 'RESOLVED' }), ticket({ id: 13, title: 'تذكرة متعذرة', status: 'UNRESOLVED' })],
    )
    const user = userEvent.setup()
    mount()

    await screen.findByText('مهمة معلقة')
    expect(screen.getByRole('tab', { name: 'العناصر النشطة (4)' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'العناصر المغلقة (3)' })).toBeInTheDocument()
    expect(screen.getByTestId('workspace-total')).toHaveTextContent('إجمالي العناصر: 7')
    expect(statValue('تنتظر قبولك')).toBe('2')
    expect(statValue('قيد التنفيذ')).toBe('2')
    expect(statValue('تم الحل')).toBe('2')
    expect(statValue('تعذر الحل')).toBe('1')

    await user.click(screen.getByRole('tab', { name: 'العناصر المغلقة (3)' }))
    expect(screen.getByText('مهمة منتهية')).toBeInTheDocument()
    expect(screen.getByText('تذكرة محلولة')).toBeInTheDocument()
    expect(screen.queryByText('مهمة معلقة')).not.toBeInTheDocument()
  })

  it('one task and ZERO tickets renders correctly: the task is active and the closed tab has its empty state', async () => {
    setServer('tasks_and_tickets', [pendingTask()], [])
    const user = userEvent.setup()
    mount()

    expect(await screen.findByText('مراجعة المحتوى')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'العناصر النشطة (1)' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'العناصر المغلقة (0)' })).toBeInTheDocument()
    expect(screen.getByTestId('workspace-total')).toHaveTextContent('إجمالي العناصر: 1')
    expect(statValue('تنتظر قبولك')).toBe('1')

    await user.click(screen.getByRole('tab', { name: 'العناصر المغلقة (0)' }))
    expect(screen.getByText('لا عناصر مغلقة')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'العناصر النشطة (1)' }))
    expect(screen.queryByText('لا عناصر نشطة حالياً')).not.toBeInTheDocument()
  })

  it('zero tasks and zero tickets: both tabs say they are empty', async () => {
    setServer('tasks_and_tickets', [], [])
    const user = userEvent.setup()
    mount()

    expect(await screen.findByText('لا عناصر نشطة حالياً')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'العناصر المغلقة (0)' }))
    expect(screen.getByText('لا عناصر مغلقة')).toBeInTheDocument()
    expect(screen.getByTestId('workspace-total')).toHaveTextContent('إجمالي العناصر: 0')
  })

  it('refresh reloads the tasks, the tickets and the counters together', async () => {
    setServer('tasks_and_tickets', [task()], [ticket()])
    const user = userEvent.setup()
    mount()

    await screen.findByText('تصميم منشور')
    expect(screen.getByTestId('workspace-total')).toHaveTextContent('إجمالي العناصر: 2')

    setServer('tasks_and_tickets', [task()], [ticket(), ticket({ id: 43, ticket_number: 'EMC-TCK-43', title: 'تذكرة ثانية' })])
    await user.click(screen.getByRole('button', { name: 'تحديث' }))

    expect(await screen.findByText('تذكرة ثانية')).toBeInTheDocument()
    expect(mocks.fetchMyWorkspace).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('workspace-total')).toHaveTextContent('إجمالي العناصر: 3')
    expect(screen.getByRole('tab', { name: 'العناصر النشطة (3)' })).toBeInTheDocument()
  })
})

describe('summary cards and result messages', () => {
  it('one accepted task still in planning: 0 awaiting, 1 in progress (the cards add up to the active tab)', async () => {
    setServer('tasks', [task({ status: 'planning', acceptance_status: 'accepted' })])
    mount()

    await screen.findByText('تصميم منشور')
    expect(screen.getByRole('tab', { name: 'المهام النشطة (1)' })).toBeInTheDocument()
    expect(screen.getByTestId('workspace-total')).toHaveTextContent('إجمالي المهام: 1')
    expect(statValue('تنتظر قبولك')).toBe('0')
    expect(statValue('قيد التنفيذ')).toBe('1')
    expect(statValue('مكتملة')).toBe('0')
    expect(statValue('معتذر عنها')).toBe('0')
  })

  it('review, evaluation and postponed tasks count as in progress; pending tasks only as awaiting', async () => {
    setServer('tasks', [
      task({ id: 1, title: 'أ', status: 'needs_evaluation' }),
      task({ id: 2, title: 'ب', status: 'postponed' }),
      pendingTask({ id: 3, title: 'ج' }),
    ])
    mount()

    await screen.findByText('أ')
    expect(statValue('تنتظر قبولك')).toBe('1')
    expect(statValue('قيد التنفيذ')).toBe('2')
  })

  it('the accept result is cleared when another item is opened or another action starts', async () => {
    setServer('tasks', [pendingTask({ id: 1, title: 'مهمة أ' }), task({ id: 2, title: 'مهمة ب' })])
    const user = userEvent.setup()
    mount()

    await user.click(await screen.findByRole('button', { name: /مهمة أ/ }))
    await user.click(within(await screen.findByTestId('workspace-task-detail')).getByRole('button', { name: 'قبول المهمة' }))
    await waitFor(() => expect(screen.getByTestId('workspace-live')).toHaveTextContent('تم قبول المهمة'))

    mocks.toastDismiss.mockClear()
    await user.click(screen.getByRole('button', { name: /مهمة ب/ }))
    expect(mocks.toastDismiss).toHaveBeenCalled()
    expect(screen.getByTestId('workspace-live')).toHaveTextContent('')

    // another action replaces what the previous one said with its own result
    await user.click(await screen.findByRole('button', { name: 'بدء التنفيذ' }))
    await waitFor(() => expect(screen.getByTestId('workspace-live')).toHaveTextContent('بدأ تنفيذ المهمة.'))
    expect(screen.getByTestId('workspace-live')).not.toHaveTextContent('تم قبول المهمة')
  })
})

describe('selection, ids and staleness', () => {
  it('a task and a ticket sharing one numeric id are selected and accepted through their own API', async () => {
    setServer('tasks_and_tickets', [pendingTask({ id: 5, title: 'مهمة خمسة' })], [ticket({ id: 5, title: 'تذكرة خمسة' })])
    const user = userEvent.setup()
    mount()

    const taskCard = await screen.findByTestId('workspace-task-card')
    const ticketCard = screen.getByRole('button', { name: /تذكرة خمسة/ })
    await user.click(taskCard)
    const detail = await screen.findByTestId('workspace-task-detail')
    expect(taskCard).toHaveAttribute('aria-pressed', 'true')
    expect(ticketCard).toHaveAttribute('aria-pressed', 'false')
    expect(mocks.fetchMyTask).toHaveBeenCalledWith(5)
    expect(mocks.getTicket).not.toHaveBeenCalled()

    await user.click(within(detail).getByRole('button', { name: 'قبول المهمة' }))
    await waitFor(() => expect(mocks.acceptMyTask).toHaveBeenCalledWith(5))
    expect(mocks.acceptTicket).not.toHaveBeenCalled()

    await user.click(ticketCard)
    await screen.findByRole('heading', { level: 2, name: 'تذكرة خمسة' })
    expect(screen.queryByTestId('workspace-task-detail')).not.toBeInTheDocument()
    expect(ticketCard).toHaveAttribute('aria-pressed', 'true')
    expect(taskCard).toHaveAttribute('aria-pressed', 'false')
    expect(mocks.getTicket).toHaveBeenCalledWith(5)

    await user.click(await screen.findByRole('button', { name: 'قبول التكليف' }))
    await waitFor(() => expect(mocks.acceptTicket).toHaveBeenCalledWith(5))
    expect(mocks.acceptMyTask).toHaveBeenCalledTimes(1)
  })

  it('a selected ticket is not kept on screen once the server stops sending tickets', async () => {
    setServer('tasks_and_tickets', [task()], [ticket()])
    const user = userEvent.setup()
    mount()

    await user.click(await screen.findByRole('button', { name: /عطل في الطابعة/ }))
    await screen.findByRole('heading', { level: 2, name: 'عطل في الطابعة' })

    // the member is no longer a technology member: the next read says tasks only
    setServer('tasks', [task()], [ticket()])
    await user.click(screen.getByRole('button', { name: 'تحديث' }))

    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'عطل في الطابعة' })).not.toBeInTheDocument())
    expect(screen.queryByText('عطل في الطابعة')).not.toBeInTheDocument()
    expect(screen.queryByTestId('kind-badge')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('تفاصيل التذكرة')).not.toBeInTheDocument()
    expect(screen.getByText('اختر مهمة من القائمة لعرض تفاصيلها والإجراءات المتاحة')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'المهام النشطة (1)' })).toBeInTheDocument()
  })

  it('a ticket that left the list is no longer shown as selected', async () => {
    setServer('tasks_and_tickets', [], [ticket()])
    const user = userEvent.setup()
    mount()

    await user.click(await screen.findByRole('button', { name: /عطل في الطابعة/ }))
    await screen.findByRole('heading', { level: 2, name: 'عطل في الطابعة' })

    setServer('tasks_and_tickets', [], [])
    await user.click(screen.getByRole('button', { name: 'تحديث' }))

    expect(await screen.findByText('لا عناصر نشطة حالياً')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: 'عطل في الطابعة' })).not.toBeInTheDocument()
  })

  it('re-reads the open ticket when its status changes in a later list read', async () => {
    setServer('tasks_and_tickets', [], [ticket()])
    const user = userEvent.setup()
    mount()

    await user.click(await screen.findByRole('button', { name: /عطل في الطابعة/ }))
    expect(await screen.findByRole('button', { name: 'قبول التكليف' })).toBeInTheDocument()
    const reads = mocks.getTicket.mock.calls.length

    setServer('tasks_and_tickets', [], [ticket({ status: 'IN_PROGRESS', capabilities: { ...NO_CAPS, complete_task: true } })])
    await user.click(screen.getByRole('button', { name: 'تحديث' }))

    await waitFor(() => expect(screen.queryByRole('button', { name: 'قبول التكليف' })).not.toBeInTheDocument())
    expect(mocks.getTicket.mock.calls.length).toBeGreaterThan(reads)
  })

  it('accepting task A and opening task B while A is still in flight does not drop B\'s details', async () => {
    setServer('tasks', [pendingTask({ id: 1, title: 'مهمة أ' }), task({ id: 2, title: 'مهمة ب' })])
    const acceptGate = deferred<void>()
    const bGate = deferred<void>()
    mocks.acceptMyTask.mockImplementationOnce(() => acceptGate.promise)
    const base = mocks.fetchMyTask.getMockImplementation()!
    mocks.fetchMyTask.mockImplementation(async (id: number) => {
      if (id === 2) await bGate.promise

      return base(id)
    })
    const user = userEvent.setup()
    mount()

    await user.click(await screen.findByRole('button', { name: /مهمة أ/ }))
    const detailA = await screen.findByTestId('workspace-task-detail')
    await user.click(within(detailA).getByRole('button', { name: 'قبول المهمة' }))
    await waitFor(() => expect(mocks.acceptMyTask).toHaveBeenCalledWith(1))

    // B is opened while A's accept is pending; its own details are still on the way
    await user.click(screen.getByRole('button', { name: /مهمة ب/ }))
    expect(await screen.findByRole('heading', { level: 2, name: 'مهمة ب' })).toBeInTheDocument()

    // A's accept finishes (its refetch must be skipped, it is not the open task) and only then B's details arrive
    const a = mocks.server.tasks.find((t) => t.id === 1)!
    a.acceptance_status = 'accepted'
    a.status = 'planning'
    acceptGate.resolve()
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled())
    bGate.resolve()

    expect(await screen.findByText('تعليق 2')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'مهمة ب' })).toBeInTheDocument()
    expect(mocks.fetchMyTask.mock.calls.filter(([id]) => id === 1)).toHaveLength(1)
    expect(statValue('تنتظر قبولك')).toBe('0')
  })

  it('keeps the server order and does not move a card when its state changes', async () => {
    setServer('tasks', [task({ id: 2, title: 'مهمة جارية', status: 'in_progress' }), pendingTask({ id: 3, title: 'مهمة معلقة' })])
    const user = userEvent.setup()
    mount()

    await screen.findByText('مهمة معلقة')
    const order = () => screen.getAllByTestId('workspace-task-card').map((c) => c.getAttribute('data-task-id'))
    expect(order()).toEqual(['2', '3'])

    await user.click(screen.getByRole('button', { name: /مهمة معلقة/ }))
    await user.click(within(await screen.findByTestId('workspace-task-detail')).getByRole('button', { name: 'قبول المهمة' }))
    await waitFor(() => expect(mocks.acceptMyTask).toHaveBeenCalled())
    await waitFor(() => expect(statValue('تنتظر قبولك')).toBe('0'))
    expect(order()).toEqual(['2', '3'])
  })

  it('ticking a checklist item refreshes the card\'s done/total from the list', async () => {
    setServer('tasks', [task({ checklist: [{ id: 1, label: 'مسودة', done: false }], checklist_done: 0, checklist_total: 1 })])
    const user = userEvent.setup()
    mount()

    const card = await screen.findByTestId('workspace-task-card')
    expect(card).toHaveTextContent('0/1')
    await user.click(card)
    await user.click(await within(await screen.findByTestId('workspace-task-detail')).findByRole('checkbox', { name: 'مسودة' }))

    await waitFor(() => expect(card).toHaveTextContent('1/1'))
    await waitFor(() => expect(mocks.fetchMyWorkspace.mock.calls.length).toBeGreaterThanOrEqual(2))
  })
})

describe('the truncation note', () => {
  it('says the tasks were cut, in a tasks-only scope, and never mentions tickets', async () => {
    setServer('tasks', [task()], [], { truncated: true, tasksTruncated: true })
    mount()

    const note = await screen.findByTestId('workspace-truncated')
    expect(note).toHaveTextContent('يوجد المزيد من المهام')
    expect(note.textContent).not.toMatch(/تذكرة|تذاكر|التذاكر|العناصر/)
  })

  it('a tasks-only scope stays task wording even when only the generic flag or the totals say more exists', async () => {
    setServer('tasks', [task()], [], { truncated: true })
    const first = mount()
    expect(await screen.findByTestId('workspace-truncated')).toHaveTextContent('يوجد المزيد من المهام')
    first.unmount()

    setServer('tasks', [task()], [], { tasksTotal: 9 })
    mount()
    const note = await screen.findByTestId('workspace-truncated')
    expect(note).toHaveTextContent('يوجد المزيد من المهام')
    expect(note.textContent).not.toMatch(/تذكرة|تذاكر|التذاكر/)
  })

  it('a technology member is told which list was cut', async () => {
    setServer('tasks_and_tickets', [task()], [ticket()], { truncated: true, ticketsTruncated: true })
    const first = mount()
    expect(await screen.findByTestId('workspace-truncated')).toHaveTextContent('يوجد المزيد من التذاكر')
    first.unmount()

    setServer('tasks_and_tickets', [task()], [ticket()], { truncated: true, tasksTruncated: true })
    const second = mount()
    expect(await screen.findByTestId('workspace-truncated')).toHaveTextContent('يوجد المزيد من المهام')
    expect(screen.getByTestId('workspace-truncated').textContent).not.toMatch(/تذكرة|التذاكر/)
    second.unmount()

    setServer('tasks_and_tickets', [task()], [ticket()], { truncated: true, tasksTruncated: true, ticketsTruncated: true })
    mount()
    expect(await screen.findByTestId('workspace-truncated')).toHaveTextContent('يوجد المزيد من العناصر')
  })

  it('shows no note when nothing was cut, and a non-technology scope ignores a ticket total', async () => {
    setServer('tasks', [task()], [], { ticketsTotal: 40, ticketsTruncated: true })
    mount()

    await screen.findByText('تصميم منشور')
    expect(screen.queryByTestId('workspace-truncated')).not.toBeInTheDocument()
  })
})

const httpFailure = (status: number, data: unknown) =>
  new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_REQUEST', undefined, undefined, { status, data, statusText: '', headers: {}, config: {} } as AxiosResponse)
const networkFailure = () => new AxiosError('Network Error', 'ERR_NETWORK')
const NOT_DEPLOYED = { success: false, message: 'The requested endpoint does not exist.' }
const noStatNumbers = () => {
  expect(screen.queryByTestId('workspace-total')).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'ملخص الحالات' })).not.toBeInTheDocument()
  // a bare number anywhere is a count, except the HTTP status in the support line
  expect(screen.queryAllByText(/^[0-9٠-٩]+$/).filter((el) => !el.closest('[data-testid="workspace-load-error-detail"]'))).toHaveLength(0)
  expect(screen.queryByText(/إجمالي/)).not.toBeInTheDocument()
}

describe('no workspace data yet: nothing is presented as a real count', () => {
  it('while the first load is in flight there is no total, no number and no scope wording', async () => {
    mocks.fetchMyWorkspace.mockReturnValueOnce(new Promise(() => {}))
    mount()

    expect(await screen.findByText('جاري تحميل مساحة العمل...')).toBeInTheDocument()
    noStatNumbers()
    expect(screen.getByTestId('workspace-stats-placeholder')).toHaveAttribute('aria-hidden', 'true')
    // the subtitle is neutral: it names neither tasks nor tickets
    expect(screen.getByText(/ما أُسند إليك في مكان واحد/)).toBeInTheDocument()
    expect(screen.queryByText(/مهامك/)).not.toBeInTheDocument()
    expect(screen.queryByText(/تذاكر/)).not.toBeInTheDocument()
  })

  it('a first load that answers 404 (endpoint not deployed) shows the honest card with its status, never a 0', async () => {
    mocks.fetchMyWorkspace.mockRejectedValueOnce(httpFailure(404, NOT_DEPLOYED))
    mount()

    expect(await screen.findByText('تعذر تحميل مساحة العمل')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByTestId('workspace-load-error-message')).toHaveTextContent('الخدمة غير متاحة الآن على الخادم. أعد المحاولة بعد قليل، وإن استمر الخطأ فأبلغ الدعم')
    expect(screen.getByTestId('workspace-load-error-detail')).toHaveTextContent('رمز الخطأ: 404')
    expect(screen.queryByText(/تحقق من الاتصال/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /إعادة المحاولة/ })).toBeInTheDocument()
    expect(screen.queryByTestId('workspace-stats-placeholder')).not.toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    noStatNumbers()
    expect(screen.getByText(/ما أُسند إليك في مكان واحد/)).toBeInTheDocument()
    // the card is the one voice: no toast repeats it
    expect(mocks.toastError).not.toHaveBeenCalled()
  })

  it('shows the server code next to the status when the server sent one', async () => {
    mocks.fetchMyWorkspace.mockRejectedValueOnce(httpFailure(503, { code: 'MAINTENANCE', message: 'down' }))
    mount()

    expect(await screen.findByTestId('workspace-load-error-detail')).toHaveTextContent('رمز الخطأ: 503 · MAINTENANCE')
  })

  it('retry that succeeds replaces the card with the real counters', async () => {
    mocks.fetchMyWorkspace.mockRejectedValueOnce(httpFailure(404, NOT_DEPLOYED))
    setServer('tasks', [pendingTask(), task({ id: 20, title: 'مهمة جارية' })])
    const user = userEvent.setup()
    mount()

    await screen.findByTestId('workspace-load-error')
    await user.click(screen.getByRole('button', { name: /إعادة المحاولة/ }))

    expect(await screen.findByText('مراجعة المحتوى')).toBeInTheDocument()
    expect(screen.queryByTestId('workspace-load-error')).not.toBeInTheDocument()
    expect(screen.getByTestId('workspace-total')).toHaveTextContent('إجمالي المهام: 2')
    expect(statValue('تنتظر قبولك')).toBe('1')
    expect(statValue('قيد التنفيذ')).toBe('1')
    expect(screen.getByText(/مهامك المسندة إليك في مكان واحد/)).toBeInTheDocument()
  })

  it('a network failure (no response) says so and offers a retry', async () => {
    mocks.fetchMyWorkspace.mockRejectedValueOnce(networkFailure())
    mount()

    // a CORS-blocked 404/502 lands here too: the wording never claims the connection is the only cause
    expect(await screen.findByTestId('workspace-load-error-message')).toHaveTextContent('تعذر الوصول إلى الخادم. تحقق من الاتصال ثم أعد المحاولة، وإن استمر فأبلغ الدعم')
    // no HTTP status, but axios's own code is there for support
    expect(screen.getByTestId('workspace-load-error-detail')).toHaveTextContent('رمز الخطأ: ERR_NETWORK')
    expect(screen.getByRole('button', { name: /إعادة المحاولة/ })).toBeInTheDocument()
    noStatNumbers()
  })

  it('a timeout is worded as a timeout and shows its code to support', async () => {
    mocks.fetchMyWorkspace.mockRejectedValueOnce(new AxiosError('timeout of 15000ms exceeded', 'ECONNABORTED'))
    mount()

    expect(await screen.findByTestId('workspace-load-error-message')).toHaveTextContent('انتهت مهلة الاتصال بالخادم، أعد المحاولة')
    expect(screen.getByTestId('workspace-load-error-detail')).toHaveTextContent('رمز الخطأ: ECONNABORTED')
    expect(screen.getByRole('button', { name: /إعادة المحاولة/ })).toBeInTheDocument()
  })

  it('a no-response error without any code has no support line', async () => {
    mocks.fetchMyWorkspace.mockRejectedValueOnce(new AxiosError('Network Error'))
    mount()

    expect(await screen.findByTestId('workspace-load-error-message')).toHaveTextContent('تعذر الوصول إلى الخادم')
    expect(screen.queryByTestId('workspace-load-error-detail')).not.toBeInTheDocument()
  })

  it('a retry keeps the error card mounted and busy, keeps focus on the button, and ignores a second press', async () => {
    mocks.fetchMyWorkspace.mockRejectedValueOnce(httpFailure(404, NOT_DEPLOYED))
    const user = userEvent.setup()
    mount()

    const card = await screen.findByTestId('workspace-load-error')
    expect(card).toHaveAttribute('aria-busy', 'false')
    const button = screen.getByRole('button', { name: /إعادة المحاولة/ })
    let fail!: (e: unknown) => void
    mocks.fetchMyWorkspace.mockReturnValueOnce(new Promise((_, reject) => { fail = reject }))
    await user.click(button)

    // the same card (never swapped for the spinner), busy, its button inert but still focused
    expect(screen.getByTestId('workspace-load-error')).toBe(card)
    expect(card).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByText('جاري تحميل مساحة العمل...')).not.toBeInTheDocument()
    const busy = screen.getByRole('button', { name: 'جاري المحاولة…' })
    expect(busy).toBe(button)
    expect(busy).toHaveAttribute('aria-disabled', 'true')
    expect(busy).toHaveFocus()
    expect(screen.queryByTestId('workspace-stats-placeholder')).not.toBeInTheDocument()
    await user.click(busy)
    expect(mocks.fetchMyWorkspace).toHaveBeenCalledTimes(2)

    // the retry fails: the same card says why, the button is back and focus never left it
    await act(async () => { fail(httpFailure(503, { code: 'MAINTENANCE' })) })
    await waitFor(() => expect(card).toHaveAttribute('aria-busy', 'false'))
    expect(screen.getByTestId('workspace-load-error')).toBe(card)
    expect(screen.getByTestId('workspace-load-error-detail')).toHaveTextContent('رمز الخطأ: 503 · MAINTENANCE')
    const again = screen.getByRole('button', { name: /إعادة المحاولة/ })
    expect(again).toHaveAttribute('aria-disabled', 'false')
    expect(again).toHaveFocus()
    noStatNumbers()
  })

  it('wraps the Latin status and code in a left-to-right isolate inside the support line', async () => {
    mocks.fetchMyWorkspace.mockRejectedValueOnce(httpFailure(503, { code: 'MAINTENANCE' }))
    mount()

    const detail = await screen.findByTestId('workspace-load-error-detail')
    const isolate = detail.querySelector('bdi')
    expect(isolate).toHaveAttribute('dir', 'ltr')
    expect(isolate).toHaveTextContent('503 · MAINTENANCE')
  })

  it('a 403 says the member has no permission to see the page', async () => {
    mocks.fetchMyWorkspace.mockRejectedValueOnce(httpFailure(403, { success: false, message: 'Forbidden' }))
    mount()

    expect(await screen.findByTestId('workspace-load-error-message')).toHaveTextContent('ليست لديك صلاحية لعرض هذه الصفحة')
    expect(screen.getByTestId('workspace-load-error-detail')).toHaveTextContent('رمز الخطأ: 403')
    expect(screen.queryByText(/تحقق من الاتصال/)).not.toBeInTheDocument()
    noStatNumbers()
  })

  it('a failed first load never shows 0 as a count, even after repeated failed retries (one toast at most per attempt)', async () => {
    mocks.fetchMyWorkspace.mockRejectedValue(httpFailure(404, NOT_DEPLOYED))
    const user = userEvent.setup()
    mount()

    await screen.findByTestId('workspace-load-error')
    await user.click(screen.getByRole('button', { name: /إعادة المحاولة/ }))
    await waitFor(() => expect(mocks.fetchMyWorkspace).toHaveBeenCalledTimes(2))
    await screen.findByTestId('workspace-load-error')
    noStatNumbers()
    // the error card is the only voice before there is data: no toast, on any failed attempt
    expect(mocks.toastError).not.toHaveBeenCalled()
  })

  it('success with an empty list shows the real zeros and the empty state (task-only scope)', async () => {
    setServer('tasks', [])
    mount()

    expect(await screen.findByTestId('workspace-empty-active')).toBeInTheDocument()
    expect(screen.getByTestId('workspace-total')).toHaveTextContent('إجمالي المهام: 0')
    expect(statValue('تنتظر قبولك')).toBe('0')
    expect(statValue('قيد التنفيذ')).toBe('0')
    expect(statValue('مكتملة')).toBe('0')
    expect(statValue('معتذر عنها')).toBe('0')
  })

  it('success with an empty list shows the real zeros and the empty state (technology scope)', async () => {
    setServer('tasks_and_tickets', [], [])
    mount()

    expect(await screen.findByTestId('workspace-empty-active')).toBeInTheDocument()
    expect(screen.getByTestId('workspace-total')).toHaveTextContent('إجمالي العناصر: 0')
    expect(statValue('تم الحل')).toBe('0')
  })
})

describe('a failed reload with data on screen', () => {
  it('keeps the list instead of replacing it with the error screen', async () => {
    setServer('tasks', [task()])
    const user = userEvent.setup()
    mount()

    await screen.findByText('تصميم منشور')
    mocks.fetchMyWorkspace.mockRejectedValueOnce(new Error('network'))
    await user.click(screen.getByRole('button', { name: 'تحديث' }))

    await waitFor(() => expect(mocks.fetchMyWorkspace).toHaveBeenCalledTimes(2))
    expect(screen.queryByText('تعذر تحميل مساحة العمل')).not.toBeInTheDocument()
    expect(screen.getByText('تصميم منشور')).toBeInTheDocument()
  })

  it('keeps the total and the cards (not zeros) when a 404 answers the reload', async () => {
    setServer('tasks', [pendingTask(), task()])
    const user = userEvent.setup()
    mount()

    await screen.findByText('تصميم منشور')
    mocks.fetchMyWorkspace.mockRejectedValueOnce(httpFailure(404, NOT_DEPLOYED))
    await user.click(screen.getByRole('button', { name: 'تحديث' }))

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('تعذر تحميل مساحة العمل'))
    expect(mocks.toastError).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('workspace-load-error')).not.toBeInTheDocument()
    expect(screen.getByTestId('workspace-total')).toHaveTextContent('إجمالي المهام: 2')
    expect(statValue('تنتظر قبولك')).toBe('1')
    expect(statValue('قيد التنفيذ')).toBe('1')
    expect(screen.getByRole('tab', { name: 'المهام النشطة (2)' })).toBeInTheDocument()
  })
})
