import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { canAccessDashboardPath, EMC_DASHBOARD_ROLES } from '@/utils/dashboardAccess'
import { getSidebarByRole } from '@/layouts/dashboardSidebar'
import { ASSIGNEE_WORKSPACE_PATH, LEGACY_ASSIGNEE_WORKSPACE_PATH } from '@/utils/assigneeWorkspace'
import LegacyWorkspaceRedirect from '@/components/routing/LegacyWorkspaceRedirect'

/**
 * «مساحة العمل المكلّف بها»: the member's own tasks and (technology members only) tickets in ONE list, open to every account
 * except learners and teaching staff, sitting in the same menu section as the operations board, at an address that no longer
 * says «tickets». The list itself is covered by workspaceUnifiedList.test.tsx (tasks) and ticketWorkspace.test.tsx (tickets).
 */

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
