import { render, screen } from '@testing-library/react'
import { MemoryRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import appSource from '../App.tsx?raw'

const who = vi.hoisted(() => ({ role: 'admin' }))
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1, role: who.role }, isLoading: false }),
  useOptionalAuth: () => ({ user: { id: 1, role: who.role }, isLoading: false }),
}))
// The manifest still maps the old addresses to «التسويق» (organizational_departments.marketing), which this viewer lacks.
const pageAccess = vi.hoisted(() => ({
  canAccessPath: (p: string): boolean | null =>
    p.startsWith('/dashboard/marketing/planner') ? true : p === '/dashboard/marketing' || p === '/dashboard/admin/marketing' ? false : null,
}))
vi.mock('@/contexts/PageAccessContext', () => ({
  usePageAccess: () => ({ status: 'ready', canAccessPath: pageAccess.canAccessPath }),
  useOptionalPageAccess: () => ({ status: 'ready', canAccessPath: pageAccess.canAccessPath }),
}))

const { default: DashboardAccessGuard } = await import('@/components/DashboardAccessGuard')
import OperationsDashboard from '@/components/operations/OperationsDashboard'
import type { OperationsDashboardData } from '@/types/operations'
import { MARKETING_TABS } from '@/components/marketingContent/marketingTabsConfig'
import { exactMatchSidebarRoutes, getSidebarByRole, isSidebarItemActive } from '@/layouts/dashboardSidebar'

/**
 * «اللوحة السابقة» is removed: no tab, no sidebar entry, the old addresses redirect (replace) to «نظرة عامة», and the operations
 * dashboard's «محتوى قيد المراجعة» opens the planner's review queue. The backend API (/operations/marketing) and the page-access
 * manifest key (organizational_departments.marketing) are untouched, so the access baseline does not change.
 */

const OVERVIEW = '/dashboard/marketing/planner/overview'

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>
}

/** The App's shape: the two redirects BEFORE DashboardAccessGuard, the overview and the role homes behind it. */
function renderRouted(entry: string, redirectsUnderGuard = false) {
  const redirects = [
    <Route key="m" path="/dashboard/marketing" element={<Navigate to={OVERVIEW} replace />} />,
    <Route key="a" path="/dashboard/admin/marketing" element={<Navigate to={OVERVIEW} replace />} />,
  ]

  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        {!redirectsUnderGuard && redirects}
        <Route element={<DashboardAccessGuard />}>
          {redirectsUnderGuard && redirects}
          <Route path={OVERVIEW} element={<p>نظرة عامة</p>} />
          <Route path="/dashboard/admin" element={<p>الإدارة العامة</p>} />
          <Route path="/dashboard/marketing/planner" element={<p>مخطط المحتوى</p>} />
        </Route>
      </Routes>
      <Where />
    </MemoryRouter>,
  )
}

describe('old marketing board removed', () => {
  it('the two old addresses redirect to «نظرة عامة» with replace, declared before DashboardAccessGuard; the old page is gone', () => {
    expect(appSource).toContain(`const MARKETING_OVERVIEW_PATH = '${OVERVIEW}'`)
    const guardAt = appSource.indexOf('<Route element={<DashboardAccessGuard />}>')
    for (const path of ['/dashboard/marketing', '/dashboard/admin/marketing']) {
      const at = appSource.indexOf(`<Route path="${path}" element={<Navigate to={MARKETING_OVERVIEW_PATH} replace />} />`)
      expect(at, path).toBeGreaterThan(0)
      expect(at, path).toBeLessThan(guardAt)
      expect(appSource.indexOf(`<Route path="${path}"`, at + 1), `${path} declared once`).toBe(-1)
    }
    expect(appSource).not.toContain('OpsMarketingPage')
  })

  it.each([
    ['admin', '/dashboard/marketing'],
    ['admin', '/dashboard/admin/marketing'],
    ['marketing_manager', '/dashboard/marketing'],
    ['support_agent', '/dashboard/admin/marketing'],
  ])('%s opening %s lands on «نظرة عامة» (routed through DashboardAccessGuard)', (role, entry) => {
    who.role = role
    renderRouted(entry)
    expect(screen.getByTestId('where')).toHaveTextContent(OVERVIEW)
    expect(screen.getByText('نظرة عامة')).toBeInTheDocument()
  })

  it('under the guard the same redirect would never run (why it sits before it): the admin lands on their home', () => {
    who.role = 'admin'
    renderRouted('/dashboard/marketing', true)
    expect(screen.getByTestId('where')).toHaveTextContent('/dashboard/admin')
  })

  it('no «اللوحة السابقة» tab and no sidebar entry to the old board', () => {
    expect(MARKETING_TABS.map((t) => t.label)).not.toContain('اللوحة السابقة')
    expect(MARKETING_TABS.some((t) => t.href === '/dashboard/marketing')).toBe(false)
    expect(exactMatchSidebarRoutes.has('/dashboard/marketing')).toBe(false)
    for (const role of ['super_admin', 'marketing_manager']) {
      const hrefs = getSidebarByRole(role).flatMap((g) => g.items.map((i) => i.href))
      expect(hrefs, role).not.toContain('/dashboard/marketing')
      expect(hrefs, role).toContain('/dashboard/marketing/planner')
    }
    // The marketing manager's «التسويق» opens the overview.
    const mm = getSidebarByRole('marketing_manager').flatMap((g) => g.items)
    expect(mm.find((i) => i.label === 'التسويق')?.href).toBe(OVERVIEW)
    expect(isSidebarItemActive(OVERVIEW, '/dashboard/marketing/planner')).toBe(false)
    expect(isSidebarItemActive(OVERVIEW, OVERVIEW)).toBe(true)
    expect(isSidebarItemActive('/dashboard/marketing/planner/pieces/7', '/dashboard/marketing/planner')).toBe(true)
  })

  it('«محتوى قيد المراجعة» opens the planner filtered to the review queue', () => {
    render(
      <MemoryRouter>
        <OperationsDashboard data={{ marketing_in_review: 4 } as OperationsDashboardData} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: /محتوى قيد المراجعة/ })).toHaveAttribute('href', '/dashboard/marketing/planner?view=list&reviewer_queue=1')
  })
})
