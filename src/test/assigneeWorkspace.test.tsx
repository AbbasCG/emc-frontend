import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import type { OpsTask } from '@/types/operations'
import { canAccessDashboardPath, EMC_DASHBOARD_ROLES } from '@/utils/dashboardAccess'
import { getSidebarByRole } from '@/layouts/dashboardSidebar'
import { ASSIGNEE_WORKSPACE_PATH, LEGACY_ASSIGNEE_WORKSPACE_PATH } from '@/utils/assigneeWorkspace'

/**
 * «مساحة العمل المكلّف بها»: the member's own tasks next to their tickets, open to every account except learners and teaching
 * staff, sitting in the same menu section as the operations board, at an address that no longer says «tickets».
 */
const mocks = vi.hoisted(() => ({
  fetchMyTasks: vi.fn(),
  acceptTask: vi.fn(),
  rejectTask: vi.fn(),
  canAccess: vi.fn(),
}))
vi.mock('@/api/tasksApi', () => ({
  fetchMyTasks: mocks.fetchMyTasks,
  acceptMyTask: mocks.acceptTask,
  rejectMyTask: mocks.rejectTask,
  fetchTasks: vi.fn(),
  fetchTask: vi.fn(),
  updateTask: vi.fn(),
  addTaskComment: vi.fn(),
}))
vi.mock('@/contexts/PageAccessContext', () => ({ usePageAccess: () => ({ canAccessPath: mocks.canAccess }) }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 7, name: 'سلمى' }, isLoading: false }) }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn() } }))

import toast from 'react-hot-toast'
import AssignedTasksSection from '@/components/tickets/AssignedTasksSection'
import LegacyWorkspaceRedirect from '@/components/routing/LegacyWorkspaceRedirect'
import workspacePageSource from '@/components/tickets/AssigneeWorkspacePage.tsx?raw'

const task = (over: Partial<OpsTask> = {}): OpsTask => ({
  id: 12, title: 'تصميم منشور', department_id: '3', department_name: 'الإعلام', assignee_id: 7, assignee_name: 'سلمى',
  status: 'planning', priority: 'medium', acceptance_status: 'accepted', due_at: '2099-01-01', ...over,
})
const tasks = (rows: OpsTask[], over = {}) => ({ tasks: rows, total: rows.length, truncated: false, ...over })

const mount = () => render(<MemoryRouter><AssignedTasksSection /></MemoryRouter>)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.canAccess.mockReturnValue(true)
  mocks.fetchMyTasks.mockResolvedValue(tasks([task()]))
})

describe('the member\'s tasks inside the assignee workspace', () => {
  it('lists the tasks assigned to the member, like the tickets next to them', async () => {
    mocks.fetchMyTasks.mockResolvedValue(tasks([task(), task({ id: 13, title: 'مراجعة المحتوى', acceptance_status: 'pending', status: 'idea' })]))
    mount()

    expect(await screen.findByText('تصميم منشور')).toBeInTheDocument()
    expect(screen.getByText('مراجعة المحتوى')).toBeInTheDocument()
    expect(screen.getByTestId('assigned-tasks-count')).toHaveTextContent('2')
  })

  it('shows only OPEN work here: a finished task is left to «مهامي ومسؤولياتي»', async () => {
    mocks.fetchMyTasks.mockResolvedValue(tasks([task(), task({ id: 14, title: 'مهمة منتهية', status: 'completed' })]))
    mount()

    await screen.findByText('تصميم منشور')
    expect(screen.queryByText('مهمة منتهية')).not.toBeInTheDocument()
  })

  it('accepts a task that waits for the member and says so', async () => {
    mocks.fetchMyTasks.mockResolvedValue(tasks([task({ id: 13, title: 'مراجعة المحتوى', acceptance_status: 'pending', status: 'idea' })]))
    mocks.acceptTask.mockResolvedValue(undefined)
    const user = userEvent.setup()
    mount()

    const card = (await screen.findByText('مراجعة المحتوى')).closest('[data-testid="work-item"]') as HTMLElement
    await user.click(within(card).getByRole('button', { name: /قبول/ }))

    await waitFor(() => expect(mocks.acceptTask).toHaveBeenCalledWith(13))
    expect(toast.success).toHaveBeenCalled()
  })

  it('never shows a blank area: an empty list and a failed load each say what is going on', async () => {
    mocks.fetchMyTasks.mockResolvedValueOnce(tasks([]))
    const first = mount()
    expect(await screen.findByTestId('assigned-tasks-empty')).toBeInTheDocument()
    first.unmount()

    mocks.fetchMyTasks.mockRejectedValue(new Error('network'))
    mount()
    expect(await screen.findByTestId('assigned-tasks-error')).toBeInTheDocument()
  })

  it('a failed quiet refresh keeps the tasks on screen and says so, instead of blanking the list', async () => {
    const user = userEvent.setup()
    mount()
    await screen.findByText('تصميم منشور')

    mocks.fetchMyTasks.mockRejectedValue(new Error('network'))
    await user.click(screen.getByRole('button', { name: 'تحديث المهام' }))

    expect(await screen.findByTestId('assigned-tasks-error')).toHaveTextContent('تعذّر تحديث المهام')
    expect(screen.getByText('تصميم منشور')).toBeInTheDocument()
  })

  it('links to the operations board only for someone who may open it', async () => {
    mount()
    expect(await screen.findByTestId('workspace-board-link')).toHaveAttribute('href', '/dashboard/operations/board')
  })

  it('has no board link without page access to it', async () => {
    mocks.canAccess.mockReturnValue(false)
    mount()
    await screen.findByText('تصميم منشور')

    expect(screen.queryByTestId('workspace-board-link')).not.toBeInTheDocument()
  })
})

describe('who can open the workspace, and where it sits in the menu', () => {
  it('is open to every account except a student and an instructor (volunteers and all administration roles included)', () => {
    for (const role of EMC_DASHBOARD_ROLES) {
      const expected = role !== 'student' && role !== 'instructor'
      expect(canAccessDashboardPath(role, ASSIGNEE_WORKSPACE_PATH), role).toBe(expected)
      expect(canAccessDashboardPath(role, LEGACY_ASSIGNEE_WORKSPACE_PATH), `${role} (old address)`).toBe(expected)
    }
    expect(canAccessDashboardPath('teacher', ASSIGNEE_WORKSPACE_PATH)).toBe(false)
  })

  it('no longer says «tickets» in its address, and the old address is kept only as a redirect', () => {
    expect(ASSIGNEE_WORKSPACE_PATH).not.toContain('tickets')
    expect(LEGACY_ASSIGNEE_WORKSPACE_PATH).toBe('/dashboard/tickets/workspace')
  })

  it('sits right under the operations board in the same section, for a volunteer and for a manager', () => {
    for (const role of ['volunteer', 'operations_manager', 'hr_manager', 'super_admin']) {
      const groups = getSidebarByRole(role)
      const group = groups.find((g) => g.items.some((i) => i.href === '/dashboard/operations/board'))
      expect(group, role).toBeDefined()
      const hrefs = group!.items.map((i) => i.href)
      expect(hrefs.indexOf(ASSIGNEE_WORKSPACE_PATH), role).toBe(hrefs.indexOf('/dashboard/operations/board') + 1)
    }
  })

  it('is in every non-learner menu exactly once, never under the old address', () => {
    for (const role of EMC_DASHBOARD_ROLES.filter((r) => r !== 'student' && r !== 'instructor')) {
      const all = getSidebarByRole(role).flatMap((g) => g.items.map((i) => i.href))
      expect(all.filter((h) => h === ASSIGNEE_WORKSPACE_PATH).length, role).toBe(1)
      expect(all, role).not.toContain(LEGACY_ASSIGNEE_WORKSPACE_PATH)
    }
    // the roles that already had the entry in the tickets group keep it
    for (const role of ['support_agent', 'tech_admin', 'admin']) {
      expect(getSidebarByRole(role).flatMap((g) => g.items.map((i) => i.href)), role).toContain(ASSIGNEE_WORKSPACE_PATH)
    }
  })

  it('is not in a student\'s or an instructor\'s menu', () => {
    for (const role of ['student', 'instructor']) {
      expect(getSidebarByRole(role).flatMap((g) => g.items).map((i) => i.href), role).not.toContain(ASSIGNEE_WORKSPACE_PATH)
    }
  })
})

describe('the page and the old address', () => {
  it('the workspace page renders the tasks section next to the tickets', () => {
    expect(workspacePageSource).toContain('<AssignedTasksSection />')
  })

  it('the old tickets-only address lands on the new one and keeps the query string and hash', async () => {
    function Probe() {
      const loc = useLocation()

      return <p data-testid="where">{loc.pathname}{loc.search}{loc.hash}</p>
    }
    render(
      <MemoryRouter initialEntries={['/dashboard/tickets/workspace?from=mail#top']}>
        <Routes>
          <Route path="/dashboard/tickets/workspace" element={<LegacyWorkspaceRedirect />} />
          <Route path="/dashboard/workspace" element={<Probe />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByTestId('where')).toHaveTextContent('/dashboard/workspace?from=mail#top')
  })
})
