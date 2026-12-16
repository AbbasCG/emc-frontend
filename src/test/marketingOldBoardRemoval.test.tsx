import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import appSource from '../App.tsx?raw'
import OperationsDashboard from '@/components/operations/OperationsDashboard'
import type { OperationsDashboardData } from '@/types/operations'
import { MARKETING_TABS } from '@/components/marketingContent/marketingTabsConfig'
import { exactMatchSidebarRoutes, getSidebarByRole } from '@/layouts/dashboardSidebar'

/**
 * «اللوحة السابقة» is removed: no tab, no sidebar entry, the old addresses redirect (replace) to «نظرة عامة», and the operations
 * dashboard's «محتوى قيد المراجعة» opens the planner's review queue. The backend API (/operations/marketing) and the page-access
 * manifest key (organizational_departments.marketing) are untouched, so the access baseline does not change.
 */

const OVERVIEW = '/dashboard/marketing/planner/overview'

describe('old marketing board removed', () => {
  it('the two old addresses redirect to «نظرة عامة» with replace; the old page is gone from the router', () => {
    expect(appSource).toContain(`const MARKETING_OVERVIEW_PATH = '${OVERVIEW}'`)
    expect(appSource).toContain('<Route path="/dashboard/marketing" element={<Navigate to={MARKETING_OVERVIEW_PATH} replace />} />')
    expect(appSource).toContain('<Route path="/dashboard/admin/marketing" element={<Navigate to={MARKETING_OVERVIEW_PATH} replace />} />')
    expect(appSource).not.toContain('OpsMarketingPage')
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
