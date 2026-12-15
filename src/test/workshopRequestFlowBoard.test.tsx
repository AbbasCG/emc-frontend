import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AxiosError } from 'axios'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { MY_WORK_COLUMNS } from '@/lib/myWorkColumns'

/**
 * «فتح مهمة التسويق» lands on `/dashboard/operations/board?task={id}`: the board opens that task's drawer on load (and on a reload,
 * which is the same direct open), through the read the viewer's role is allowed (management for the roles that may open any task,
 * own-only otherwise); a refusal is explained on the page; closing the drawer removes the parameter.
 */
const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  fetchMyTask: vi.fn(),
  fetchTask: vi.fn(),
  role: { current: 'operations_manager' as string },
}))
vi.mock('@/api/axios', () => ({ default: { get: mocks.get, post: vi.fn(), patch: vi.fn(), put: vi.fn() } }))
vi.mock('@/services/ticketService', () => ({ ticketService: { acceptTask: vi.fn(), rejectTask: vi.fn() } }))
vi.mock('@/api/tasksApi', () => ({
  acceptMyTask: vi.fn(),
  rejectMyTask: vi.fn(),
  fetchMyTask: mocks.fetchMyTask,
  fetchTask: mocks.fetchTask,
  fetchMyTasks: vi.fn(),
  fetchTasks: vi.fn(),
  updateTask: vi.fn(),
  addTaskComment: vi.fn(),
  commentOnMyTask: vi.fn(),
  setMyTaskStatus: vi.fn(),
  toggleMyChecklist: vi.fn(),
}))
vi.mock('@/api/jobTitlesApi', () => ({ fetchDepartmentOptions: vi.fn(async () => []) }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 7, name: 'سلمى', role: mocks.role.current } }) }))
vi.mock('@/contexts/PageAccessContext', () => ({ usePageAccess: () => ({ canAccessPath: () => true }) }))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn() } }))

import OperationsBoardPage from '@/pages/operations/OperationsBoardPage'

const TASK = { id: 88, title: 'تصميم إعلان الورشة', department_id: '3', department_name: 'الإعلام', status: 'in_progress', priority: 'medium', comments: [], checklist: [] }

const emptyBoard = {
  data: {
    success: true,
    data: { columns: MY_WORK_COLUMNS.map((c) => ({ key: c.key, label: c.label, count: 0, counts: { tasks: 0, tickets: 0 }, has_more: false, items: [] })) },
    meta: { scope: 'all', kind: 'all', per_column: 30, column: null, page: 1, counts: { all: 0, tasks: 0, tickets: 0 }, task_actions: { can_create: false, can_assign: false, can_update: false, manageable_department_ids: [] }, generated_at: '2026-12-14T10:00:00Z' },
  },
}

const httpError = (status: number) =>
  new AxiosError('x', String(status), undefined, undefined, { status, statusText: '', headers: {}, config: {} as never, data: { success: false, message: 'Forbidden' } })

function LocationProbe() {
  const loc = useLocation()
  return <p data-testid="loc">{loc.pathname + loc.search}</p>
}

function mount(entry = '/dashboard/operations/board?task=88') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/dashboard/operations/board" element={<><OperationsBoardPage /><LocationProbe /></>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.role.current = 'operations_manager'
  window.matchMedia = ((query: string) => ({
    matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
})

describe('board deep link ?task={id}', () => {
  it('opens the task drawer on load for a role that may open any task (quiet management read), and closing drops the parameter', async () => {
    mocks.get.mockImplementation(async (url: string) => (url === '/operations/tasks/88' ? { data: { success: true, data: TASK } } : emptyBoard))
    mount()

    expect(await screen.findByRole('heading', { level: 2, name: 'تصميم إعلان الورشة' })).toBeInTheDocument()
    expect(mocks.get).toHaveBeenCalledWith('/operations/tasks/88', { skipErrorToast: true })
    expect(mocks.fetchMyTask).not.toHaveBeenCalled()
    expect(screen.getByTestId('loc')).toHaveTextContent('/dashboard/operations/board?task=88')

    fireEvent.click(screen.getAllByRole('button', { name: 'إغلاق' })[0])
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent(/^\/dashboard\/operations\/board$/))
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'تصميم إعلان الورشة' })).toBeNull())
  })

  it('opens the assignee’s own task through the own-only read for any other role', async () => {
    mocks.role.current = 'marketing'
    mocks.get.mockResolvedValue(emptyBoard)
    mocks.fetchMyTask.mockResolvedValue(TASK)
    mount()

    expect(await screen.findByRole('heading', { level: 2, name: 'تصميم إعلان الورشة' })).toBeInTheDocument()
    expect(mocks.fetchMyTask).toHaveBeenCalledWith(88)
    expect(mocks.get).not.toHaveBeenCalledWith('/operations/tasks/88', expect.anything())
  })

  it('explains a task the viewer may not open, and drops the parameter so a reload does not retry it', async () => {
    mocks.role.current = 'marketing'
    mocks.get.mockResolvedValue(emptyBoard)
    mocks.fetchMyTask.mockRejectedValue(httpError(403))
    mount()

    expect(await screen.findByTestId('deep-link-error')).toHaveTextContent('لا يمكنك فتح هذه المهمة')
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent(/^\/dashboard\/operations\/board$/))
    expect(screen.queryByRole('complementary')).toBeNull()
  })

  it('says so when the task does not exist', async () => {
    mocks.get.mockImplementation(async (url: string) => {
      if (url === '/operations/tasks/88') throw httpError(404)
      return emptyBoard
    })
    mount()
    expect(await screen.findByTestId('deep-link-error')).toHaveTextContent('المهمة المطلوبة غير موجودة')
  })

  it('ignores a malformed parameter', async () => {
    mocks.get.mockResolvedValue(emptyBoard)
    mount('/dashboard/operations/board?task=abc')
    await screen.findByTestId('operations-board')
    expect(mocks.fetchMyTask).not.toHaveBeenCalled()
    expect(mocks.get).not.toHaveBeenCalledWith(expect.stringMatching(/^\/operations\/tasks\//), expect.anything())
    expect(screen.queryByTestId('deep-link-error')).toBeNull()
  })
})
