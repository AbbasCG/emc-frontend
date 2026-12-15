import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError } from 'axios'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import type { WorkBoardCard } from '@/api/operationsWorkBoardApi'
import type { TaskAvailableAction } from '@/api/taskActionsApi'
import { MY_WORK_COLUMNS, type MyWorkColumnKey } from '@/lib/myWorkColumns'

/**
 * Round 2 of the global board: the department filter starts from the viewer's DEFAULT department in the very first read
 * (`department_id=default`, never «all» first), the selector is the server's list (`meta.departments`, «كل الإدارات» only with
 * `meta.all_allowed`), the choice lives in the URL; and a task's status moves only through the «الإجراء التالي» actions.
 */
const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), role: { current: 'department_member' as string } }))
vi.mock('@/api/axios', () => ({ default: { get: mocks.get, post: mocks.post, patch: vi.fn(), put: vi.fn() } }))
vi.mock('@/services/ticketService', () => ({ ticketService: { acceptTask: vi.fn(), rejectTask: vi.fn() } }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 7, name: 'سلمى', role: mocks.role.current } }) }))
vi.mock('@/contexts/PageAccessContext', () => ({ usePageAccess: () => ({ canAccessPath: () => false }) }))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn() } }))

import toast from 'react-hot-toast'
import OperationsBoardPage from '@/pages/operations/OperationsBoardPage'

const DEPARTMENTS = [{ id: 3, name: 'الإعلام' }, { id: 5, name: 'البرامج' }]
const START: TaskAvailableAction = { key: 'start_execution', label: 'بدء التنفيذ', target_status: 'in_progress', requires_reason: false, requires_assignee: false, requires_evaluation: false }

function card(over: Partial<WorkBoardCard> = {}): WorkBoardCard {
  return {
    key: 'task:12', kind: 'task', id: 12, reference: null, title: 'تصميم منشور', masked: false, column: 'planning', status: 'planning', acceptance: 'accepted',
    stage: null, stage_badge: null, next_step: null, priority: 'medium', due_at: null, is_overdue: false, assignee: { id: 7, name: 'سلمى' }, department: { id: 3, name: 'الإعلام' },
    scope: 'medium', points: 100, hours: 2, estimate_hidden: false, is_locked: false, group_id: null, is_mine: true, updated_at: '2026-12-15T10:00:00Z',
    capabilities: { can_open: true, can_accept: false, can_reject: false, can_complete: false, can_edit: false, can_reassign: false }, available_actions: [START], ...over,
  }
}

function board(byCol: Partial<Record<MyWorkColumnKey, WorkBoardCard[]>> = {}, metaOver: Record<string, unknown> = {}) {
  return {
    data: {
      success: true,
      data: { columns: MY_WORK_COLUMNS.map((c) => ({ key: c.key, label: c.label, count: (byCol[c.key] ?? []).length, counts: { tasks: (byCol[c.key] ?? []).length, tickets: 0 }, has_more: false, items: byCol[c.key] ?? [] })) },
      meta: {
        scope: 'all', kind: 'all', per_column: 30, column: null, page: 1, counts: { all: 0, tasks: 0, tickets: 0 }, task_actions: { can_create: false, can_assign: false, can_update: false, manageable_department_ids: [] }, generated_at: '2026-12-15T10:00:00Z',
        applied_department_id: 3, default_department_id: 3, default_department_source: 'single', departments: DEPARTMENTS, all_allowed: true, visibility: 'departments',
        ...metaOver,
      },
    },
  }
}

const TASK = { id: 12, title: 'تصميم منشور', status: 'planning', priority: 'medium', acceptance_status: 'accepted', department: { id: 3, name: 'الإعلام' }, assigned_to: { id: 7, name: 'سلمى' }, comments: [], checklist_items: [] }
const boardTask = (over: Record<string, unknown> = {}) => ({
  data: { success: true, data: { ...TASK, available_actions: [START], capabilities: { is_mine: true, can_edit: false, can_reassign: false }, ...over }, meta: { department_id: 3 } },
})

const httpError = (status: number, data: Record<string, unknown>) =>
  new AxiosError('x', String(status), undefined, undefined, { status, statusText: '', headers: {}, config: {} as never, data })

const boardReads = () => mocks.get.mock.calls.filter((c) => c[0] === '/operations/work-board').map((c) => (c[1] as { params: Record<string, unknown> }).params)
const deptRequested = () => boardReads().map((p) => p.department_id)

function LocationProbe() {
  const loc = useLocation()
  return <p data-testid="loc">{loc.pathname + loc.search}</p>
}

function mount(entry = '/dashboard/operations/board') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/dashboard/operations/board" element={<><OperationsBoardPage /><LocationProbe /></>} />
      </Routes>
    </MemoryRouter>,
  )
}

/** Answer the board by department: `byDept(department_id)` → the board, or throw. */
function serve(byDept: (dept: unknown) => unknown, task: () => unknown = () => boardTask()) {
  mocks.get.mockImplementation(async (url: string, cfg?: { params?: Record<string, unknown> }) => {
    if (url === '/operations/work-board') return byDept(cfg?.params?.department_id)
    if (url === '/operations/work-board/tasks/12') return task()
    throw httpError(404, { success: false })
  })
}

const select = () => screen.getByRole('combobox', { name: 'الإدارة' }) as HTMLSelectElement
const optionLabels = () => within(select()).getAllByRole('option').map((o) => o.textContent)
const column = (label: string) => screen.getByRole('region', { name: new RegExp(`^${label}:`) })

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
  Element.prototype.scrollIntoView ??= () => {}
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.role.current = 'department_member'
  window.matchMedia = ((query: string) => ({
    matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
})

describe('the department filter', () => {
  it('the FIRST read already asks for the default department; no selector (and no «كل الإدارات») before the answer', async () => {
    let answer!: (v: unknown) => void
    mocks.get.mockReturnValueOnce(new Promise((res) => { answer = res }))
    mount()
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(1))
    expect(deptRequested()).toEqual(['default'])
    expect(screen.queryByRole('combobox', { name: 'الإدارة' })).toBeNull()
    expect(screen.queryByText('كل الإدارات')).toBeNull()

    answer(board())
    expect(await screen.findByRole('combobox', { name: 'الإدارة' })).toBeInTheDocument()
    expect(select().value).toBe('3')
    expect(deptRequested()).toEqual(['default'])
  })

  it('the selector is the server\'s list; «كل الإدارات» only when all_allowed', async () => {
    serve(() => board())
    mount()
    await screen.findByRole('combobox', { name: 'الإدارة' })
    expect(optionLabels()).toEqual(['كل الإدارات', 'الإعلام', 'البرامج'])
  })

  it('a viewer with one department and no wider view gets no «كل الإدارات»', async () => {
    serve(() => board({}, { departments: [{ id: 3, name: 'الإعلام' }], all_allowed: false }))
    mount()
    await screen.findByRole('combobox', { name: 'الإدارة' })
    expect(optionLabels()).toEqual(['الإعلام'])
  })

  it('a central user with no department (source none) sees every department: «كل الإدارات» is what is applied, with no hint', async () => {
    mocks.role.current = 'admin'
    serve(() => board({}, { applied_department_id: null, default_department_id: null, default_department_source: 'none', visibility: 'all' }))
    mount()
    await screen.findByRole('combobox', { name: 'الإدارة' })
    expect(select().value).toBe('all')
    expect(screen.queryByTestId('department-hint')).toBeNull()
    expect(deptRequested()).toEqual(['default'])
  })

  it.each([
    ['primary', 'إدارتك الأساسية'],
    ['first_sorted', 'أولاها بالترتيب'],
  ])('several departments: the default\'s source (%s) is said in a small hint', async (source, text) => {
    serve(() => board({}, { default_department_source: source }))
    mount()
    expect(await screen.findByTestId('department-hint')).toHaveTextContent(text)
  })

  it('the choice goes to the URL and to the server, and survives opening and closing a card', async () => {
    serve((d) => (d === 5 ? board({ planning: [card()] }, { applied_department_id: 5 }) : board({ planning: [card()] })))
    mount()
    await screen.findByRole('combobox', { name: 'الإدارة' })

    await userEvent.selectOptions(select(), '5')
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent('/dashboard/operations/board?department=5'))
    await waitFor(() => expect(deptRequested().at(-1)).toBe(5))
    await waitFor(() => expect(select().value).toBe('5'))

    await userEvent.click(await screen.findByRole('button', { name: /تصميم منشور/ }))
    await screen.findByTestId('task-detail-panel')
    fireEvent.click(screen.getAllByRole('button', { name: 'إغلاق' })[0])
    await waitFor(() => expect(screen.queryByTestId('task-detail-panel')).toBeNull())
    expect(screen.getByTestId('loc')).toHaveTextContent(/^\/dashboard\/operations\/board\?department=5$/)
    expect(deptRequested().every((d, i) => i === 0 || d === 5)).toBe(true)

    await userEvent.selectOptions(select(), 'all')
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent('?department=all'))
    await waitFor(() => expect(boardReads().at(-1)).not.toHaveProperty('department_id'))
  })

  it('an explicit ?department=ID is sent as is; 403 DEPARTMENT_NOT_ALLOWED says why in Arabic and falls back to the default', async () => {
    serve((d) => {
      if (d === 9) throw httpError(403, { success: false, code: 'DEPARTMENT_NOT_ALLOWED', message: 'لا يمكنك عرض مهام هذه الإدارة؛ اختر إدارة من إداراتك.' })
      return board()
    })
    mount('/dashboard/operations/board?department=9')

    expect(await screen.findByTestId('department-error')).toHaveTextContent('لا يمكنك عرض مهام هذه الإدارة؛ اختر إدارة من إداراتك.')
    await waitFor(() => expect(deptRequested()).toEqual([9, 'default']))
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent(/^\/dashboard\/operations\/board$/))
    expect(screen.queryByText('لا تملك صلاحية عرض هذه اللوحة')).toBeNull()
    await waitFor(() => expect(select().value).toBe('3'))
  })

  it('«كل الإدارات» in a link for a viewer who may not have it reads the default instead', async () => {
    serve((d) => board({}, { departments: [{ id: 3, name: 'الإعلام' }], all_allowed: false, applied_department_id: d === 'default' ? 3 : null }))
    mount('/dashboard/operations/board?department=all')
    await waitFor(() => expect(deptRequested()).toEqual([undefined, 'default']))
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent(/^\/dashboard\/operations\/board$/))
  })
})

describe('status changes only through «الإجراء التالي» on the board', () => {
  it('opening a card changes nothing (one read, no write)', async () => {
    serve(() => board({ planning: [card()] }))
    mount()
    await userEvent.click(await screen.findByRole('button', { name: /تصميم منشور/ }))
    const drawer = await screen.findByTestId('task-detail-panel')
    expect(within(drawer).getByRole('button', { name: 'بدء التنفيذ' })).toBeInTheDocument()
    expect(within(drawer).queryByRole('combobox', { name: 'الحالة' })).toBeNull()
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('an action posts {action, expected_status}, the card moves to its new column at once, and the success message is shown', async () => {
    let reads = 0
    let laterRead!: (v: unknown) => void
    mocks.get.mockImplementation(async (url: string) => {
      if (url === '/operations/work-board/tasks/12') return boardTask()
      reads += 1
      // the quiet re-read after the action stays on its way: what is on screen is the immediate move
      return reads === 1 ? board({ planning: [card()] }) : new Promise((res) => { laterRead = res })
    })
    mocks.post.mockResolvedValue({
      data: { success: true, message: 'بدأ تنفيذ المهمة.', data: { ...TASK, status: 'in_progress', available_actions: [], capabilities: { is_mine: true } }, meta: { action: 'start_execution', from_status: 'planning', to_status: 'in_progress' } },
    })
    mount()
    await userEvent.click(await screen.findByRole('button', { name: /تصميم منشور/ }))
    const drawer = await screen.findByTestId('task-detail-panel')
    await userEvent.click(within(drawer).getByRole('button', { name: 'بدء التنفيذ' }))

    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/operations/tasks/12/actions', { action: 'start_execution', expected_status: 'planning' }, { skipErrorToast: true }))
    await waitFor(() => expect(within(column('قيد التنفيذ')).queryAllByTestId('work-item').map((e) => e.getAttribute('data-key'))).toEqual(['task:12']))
    expect(within(column('قيد المراجعة والتخطيط')).queryAllByTestId('work-item')).toHaveLength(0)
    expect(within(drawer).getByTestId('status-readonly')).toHaveTextContent('قيد التنفيذ')
    expect(toast.success).toHaveBeenCalledWith('بدأ تنفيذ المهمة.')
    expect(mocks.post).toHaveBeenCalledTimes(1)
    laterRead?.(board({ in_progress: [card({ column: 'in_progress', status: 'in_progress', available_actions: [] })] }))
  })

  it('409 STATUS_ALREADY_CHANGED: the message, then the task and the board are read again', async () => {
    serve(() => board({ planning: [card()] }))
    mocks.post.mockRejectedValue(httpError(409, { success: false, code: 'STATUS_ALREADY_CHANGED', message: 'تغيّرت حالة المهمة قبل تنفيذ طلبك؛ حدّث الصفحة وراجع الحالة الحالية.', current_status: 'in_progress' }))
    mount()
    await userEvent.click(await screen.findByRole('button', { name: /تصميم منشور/ }))
    const drawer = await screen.findByTestId('task-detail-panel')
    const boardBefore = boardReads().length
    const taskBefore = mocks.get.mock.calls.filter((c) => c[0] === '/operations/work-board/tasks/12').length
    await userEvent.click(within(drawer).getByRole('button', { name: 'بدء التنفيذ' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('تغيّرت حالة المهمة قبل تنفيذ طلبك؛ حدّث الصفحة وراجع الحالة الحالية.'))
    await waitFor(() => expect(boardReads().length).toBeGreaterThan(boardBefore))
    await waitFor(() => expect(mocks.get.mock.calls.filter((c) => c[0] === '/operations/work-board/tasks/12').length).toBeGreaterThan(taskBefore))
  })

  it('comments still post from the board window («إرسال»), through the own-only endpoint on the viewer\'s own task', async () => {
    serve(() => board({ planning: [card()] }))
    mocks.post.mockResolvedValue({ data: { success: true } })
    mount()
    await userEvent.click(await screen.findByRole('button', { name: /تصميم منشور/ }))
    const drawer = await screen.findByTestId('task-detail-panel')
    await userEvent.type(within(drawer).getByPlaceholderText('أضف تعليقاً...'), 'جاهز للمراجعة')
    await userEvent.click(within(drawer).getByRole('button', { name: 'إرسال' }))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/my-work/tasks/12/comments', { comment: 'جاهز للمراجعة' }, { skipErrorToast: true }))
    expect(mocks.post).not.toHaveBeenCalledWith('/operations/tasks/12/actions', expect.anything(), expect.anything())
  })
})
