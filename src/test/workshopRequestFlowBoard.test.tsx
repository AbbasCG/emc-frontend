import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AxiosError } from 'axios'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { MY_WORK_COLUMNS } from '@/lib/myWorkColumns'
import { boardTaskPath } from '@/components/workshopRequests/flowFormat'

/**
 * «فتح مهمة التسويق» lands on `/dashboard/operations/board?task={id}`: the board opens that task's drawer on load (and on a reload,
 * which is the same direct open) through ONE read for every role, GET /operations/work-board/tasks/{id} (the server's visibility:
 * the media & marketing members see their department's marketing task without any per-member grant). The card opens even outside the
 * department the board shows, and the department filter follows the task. A refusal (403 TASK_NOT_VISIBLE / 404) falls back to the
 * read-only marketing read; when that read refuses too, the board's own Arabic reason is shown on the page and the parameter dropped.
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

const TASK = { id: 88, title: 'تصميم إعلان الورشة', department_id: '3', department_name: 'الإعلام', status: 'idea', priority: 'medium', comments: [], checklist: [] }

const BOARD_TASK_URL = '/operations/work-board/tasks/88'

const boardTask = (over: Record<string, unknown> = {}, departmentId: number | null = 3) => ({
  data: {
    success: true,
    data: { ...TASK, department_id: departmentId, available_actions: [{ key: 'assign', label: 'إسناد المهمة', target_status: 'idea', requires_reason: false, requires_assignee: true, requires_evaluation: false }], capabilities: { is_mine: false, can_edit: false, can_reassign: true }, ...over },
    meta: { department_id: departmentId },
  },
})

const boardWith = (metaOver: Record<string, unknown> = {}) => ({
  data: {
    success: true,
    data: { columns: MY_WORK_COLUMNS.map((c) => ({ key: c.key, label: c.label, count: 0, counts: { tasks: 0, tickets: 0 }, has_more: false, items: [] })) },
    meta: {
      scope: 'all', kind: 'all', per_column: 30, column: null, page: 1, counts: { all: 0, tasks: 0, tickets: 0 }, task_actions: { can_create: false, can_assign: false, can_update: false, manageable_department_ids: [] }, generated_at: '2026-12-14T10:00:00Z',
      applied_department_id: 5, default_department_id: 5, default_department_source: 'single', departments: [{ id: 3, name: 'الإعلام' }, { id: 5, name: 'البرامج' }], all_allowed: true, visibility: 'departments',
      ...metaOver,
    },
  },
})
const emptyBoard = boardWith()

const httpError = (status: number, data: Record<string, unknown> = { success: false, message: 'Forbidden' }) =>
  new AxiosError('x', String(status), undefined, undefined, { status, statusText: '', headers: {}, config: {} as never, data })
const NOT_VISIBLE = { success: false, code: 'TASK_NOT_VISIBLE', message: 'هذه المهمة خارج الإدارات التي تتابعها، فلا يمكنك فتحها.' }
const NOT_FOUND = { success: false, code: 'TASK_NOT_FOUND', message: 'المهمة غير موجودة.' }

/** The board reads in order (their `department_id`). */
const boardReads = () =>
  mocks.get.mock.calls.filter((c) => c[0] === '/operations/work-board').map((c) => (c[1] as { params: Record<string, unknown> }).params.department_id)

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
  it('«فتح مهمة التسويق» → board → card: the saved marketing task opens through the board read for a media & marketing member, with no extra grant and no legacy read', async () => {
    mocks.role.current = 'marketing'
    mocks.get.mockImplementation(async (url: string) => (url === BOARD_TASK_URL ? boardTask() : emptyBoard))
    mount(boardTaskPath(88))

    expect(await screen.findByRole('heading', { level: 2, name: 'تصميم إعلان الورشة' })).toBeInTheDocument()
    expect(mocks.get).toHaveBeenCalledWith(BOARD_TASK_URL, { skipErrorToast: true })
    expect(mocks.get).not.toHaveBeenCalledWith('/marketing/tasks/88', expect.anything())
    expect(mocks.fetchMyTask).not.toHaveBeenCalled()
    expect(mocks.fetchTask).not.toHaveBeenCalled()
    // the card is the full one (the actions the server offers this viewer), not the read-only marketing view
    expect(screen.getByTestId('next-action-card')).toHaveTextContent('إسناد المهمة')
    expect(screen.queryByTestId('marketing-task-readonly')).toBeNull()
  })

  it('a card outside the current department still opens, and the department filter switches to the task\'s department (kept in the URL); closing drops only the task', async () => {
    mocks.get.mockImplementation(async (url: string) => (url === BOARD_TASK_URL ? boardTask() : emptyBoard))
    mount()

    expect(await screen.findByRole('heading', { level: 2, name: 'تصميم إعلان الورشة' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent('/dashboard/operations/board?task=88&department=3'))
    expect(boardReads()[0]).toBe('default')
    await waitFor(() => expect(boardReads().at(-1)).toBe(3))

    fireEvent.click(screen.getAllByRole('button', { name: 'إغلاق' })[0])
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent(/^\/dashboard\/operations\/board\?department=3$/))
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'تصميم إعلان الورشة' })).toBeNull())
  })

  it('does not switch to a department the viewer may not pick (their own task elsewhere): the card opens, the filter stays', async () => {
    mocks.get.mockImplementation(async (url: string) => (url === BOARD_TASK_URL ? boardTask({}, 9) : emptyBoard))
    mount()

    expect(await screen.findByRole('heading', { level: 2, name: 'تصميم إعلان الورشة' })).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 30))
    expect(screen.getByTestId('loc')).toHaveTextContent(/^\/dashboard\/operations\/board\?task=88$/)
    expect(boardReads()).toEqual(['default'])
  })

  it('explains a task the viewer may not see (403 TASK_NOT_VISIBLE and the marketing read refuses): the Arabic reason, no blank drawer, and the parameter is dropped', async () => {
    mocks.get.mockImplementation(async (url: string) => {
      if (url === BOARD_TASK_URL) throw httpError(403, NOT_VISIBLE)
      if (url === '/marketing/tasks/88') throw httpError(403)
      return emptyBoard
    })
    mount()

    expect(await screen.findByTestId('deep-link-error')).toHaveTextContent('هذه المهمة خارج الإدارات التي تتابعها، فلا يمكنك فتحها.')
    expect(mocks.get).toHaveBeenCalledWith('/marketing/tasks/88', { skipErrorToast: true })
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent(/^\/dashboard\/operations\/board$/))
    expect(screen.queryByTestId('task-detail-panel')).toBeNull()
  })

  it('reports a failed marketing read as a failure, not as «not yours»', async () => {
    mocks.get.mockImplementation(async (url: string) => {
      if (url === BOARD_TASK_URL) throw httpError(404, NOT_FOUND)
      if (url === '/marketing/tasks/88') throw httpError(500)
      return emptyBoard
    })
    mount()

    const err = await screen.findByTestId('deep-link-error')
    expect(err).not.toHaveTextContent('خارج الإدارات')
    expect(err).not.toHaveTextContent('غير موجودة')
  })

  it('says so when the task does not exist (404 TASK_NOT_FOUND)', async () => {
    mocks.get.mockImplementation(async (url: string) => {
      if (url === BOARD_TASK_URL) throw httpError(404, NOT_FOUND)
      if (url === '/marketing/tasks/88') throw httpError(404)
      return emptyBoard
    })
    mount()
    expect(await screen.findByTestId('deep-link-error')).toHaveTextContent('المهمة غير موجودة.')
    expect(screen.queryByTestId('task-detail-panel')).toBeNull()
  })

  it('opens a marketing task read-only for a viewer the board refuses (403 → the marketing read)', async () => {
    mocks.role.current = 'marketing'
    mocks.get.mockImplementation(async (url: string) => {
      if (url === BOARD_TASK_URL) throw httpError(403, NOT_VISIBLE)
      if (url === '/marketing/tasks/88') return { data: { success: true, data: { ...TASK, assignee_name: null, checklist: [{ id: 1, label: 'المقاسات', done: false }] }, meta: { read_only: true, workshop_request_id: 41 } } }
      return emptyBoard
    })
    mount()

    const drawer = await screen.findByTestId('marketing-task-readonly')
    expect(screen.getByRole('heading', { level: 2, name: 'تصميم إعلان الورشة' })).toBeInTheDocument()
    expect(screen.getByTestId('marketing-readonly-note')).toHaveTextContent('للعرض فقط — يُسند لاحقًا من اللوحة')
    // nothing to act with: no status/priority select, no comment box, no action card, the checklist is shown but disabled
    expect(drawer.querySelector('select')).toBeNull()
    expect(drawer.querySelector('textarea, input[type="text"]')).toBeNull()
    expect(screen.queryByTestId('next-action-card')).toBeNull()
    expect(screen.getByRole('checkbox', { name: 'المقاسات' })).toBeDisabled()
    expect(Array.from(drawer.querySelectorAll('button')).map((b) => b.getAttribute('aria-label'))).toEqual(['إغلاق'])
    expect(screen.queryByTestId('deep-link-error')).toBeNull()
    // a read-only view never moves the department filter
    expect(screen.getByTestId('loc')).toHaveTextContent(/^\/dashboard\/operations\/board\?task=88$/)

    fireEvent.click(screen.getAllByRole('button', { name: 'إغلاق' })[0])
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent(/^\/dashboard\/operations\/board$/))
    await waitFor(() => expect(screen.queryByTestId('marketing-task-readonly')).toBeNull())
  })

  it('falls back to the marketing read when the board read answers 404', async () => {
    mocks.get.mockImplementation(async (url: string) => {
      if (url === BOARD_TASK_URL) throw httpError(404, NOT_FOUND)
      if (url === '/marketing/tasks/88') return { data: { success: true, data: TASK, meta: { read_only: true, workshop_request_id: 41 } } }
      return emptyBoard
    })
    mount()
    expect(await screen.findByTestId('marketing-readonly-note')).toBeInTheDocument()
    expect(screen.queryByTestId('deep-link-error')).toBeNull()
  })

  it('ignores a malformed parameter', async () => {
    mocks.get.mockResolvedValue(emptyBoard)
    mount('/dashboard/operations/board?task=abc')
    await screen.findByTestId('operations-board')
    expect(mocks.get).not.toHaveBeenCalledWith(expect.stringMatching(/^\/operations\/(work-board\/)?tasks\//), expect.anything())
    expect(screen.queryByTestId('deep-link-error')).toBeNull()
  })
})
