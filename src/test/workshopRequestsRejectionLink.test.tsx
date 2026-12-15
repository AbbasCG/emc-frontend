import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { EffectivePageAccessRow, PageAccessSource } from '@/api/accessControlApi'
import type { PageAccessCategoryKey, PageAccessRiskLevel } from '@/api/pageAccessCatalogApi'
import baseline from '@/test/fixtures/accessEffectiveBaseline.json'

/**
 * The in-page «الرفض بانتظار الإبلاغ» link on «طلبات البرامج التدريبية» equals the server rule: it shows iff the page manifest grants
 * operations.workshop_rejection_notices, whatever the role, and never while the manifest is loading or has failed. The REAL
 * PageAccessProvider is used (only the manifest request is mocked), so the link reads exactly what the route guard reads.
 */

const access = vi.hoisted(() => ({ fetch: vi.fn() }))
vi.mock('@/api/accessControlApi', () => ({ fetchMyPageAccess: (...a: unknown[]) => access.fetch(...a) }))

const auth = vi.hoisted(() => ({ current: { isAuthenticated: true, user: { id: 1, name: 'x', role: 'quality_manager', department: '' } } }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth.current }))

vi.mock('@/api/workshopRequestsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/workshopRequestsApi')>()),
  fetchAdminWorkshopRequests: vi.fn().mockResolvedValue({ data: [], current_page: 1, last_page: 1, total: 0 }),
}))

import { PageAccessProvider } from '@/contexts/PageAccessContext'
import WorkshopRequestsPage from '@/pages/WorkshopRequestsPage'

const KEY = 'operations.workshop_rejection_notices'
const HREF = '/dashboard/admin/workshop-requests/rejection-notices'
const LINK_NAME = 'الرفض بانتظار الإبلاغ'
const ROLES = ['quality_manager', 'department_member', 'programs_manager', 'operations_manager'] as const

type Fixture = { key: string; primary_route: string; route_patterns: string[]; label_ar: string; category: string }

const CATEGORIES: readonly PageAccessCategoryKey[] = [
  'operations', 'finance', 'hr', 'quality', 'lms', 'organizational_departments', 'administration', 'technical_system', 'personal',
]
const RISK: PageAccessRiskLevel = 'SAFE_DELEGATABLE'

/** The fixture's category, typed: an unknown one fails the test rather than being cast through. */
function categoryOf(raw: string): PageAccessCategoryKey {
  const found = CATEGORIES.find((c) => c === raw)
  if (!found) throw new Error(`unknown category ${raw}`)
  return found
}

/** The whole catalog (real route patterns); `only` lists the allowed keys, the rest are denied. */
function manifest(only: string[] | 'all-but-key', source: PageAccessSource = 'role') {
  const pages = (baseline.catalog as Fixture[]).map((c): EffectivePageAccessRow => {
    const allowed = only === 'all-but-key' ? c.key !== KEY : only.includes(c.key)
    return {
      key: c.key, allowed, primarySource: allowed ? source : 'none', primarySourceLabelAr: '', sources: allowed ? [source] : [],
      overrideState: null, protected: false, reason: '', labelAr: c.label_ar, category: categoryOf(c.category), categoryLabelAr: '',
      riskLevel: RISK, primaryRoute: c.primary_route, routePatterns: c.route_patterns,
    }
  })
  return { user: { id: auth.current.user.id, name: '', email: '', role: auth.current.user.role }, allowedKeys: [], pages, actionPermissions: [] }
}

function mount() {
  return render(
    <MemoryRouter initialEntries={['/dashboard/admin/workshop-requests']}>
      <PageAccessProvider>
        <WorkshopRequestsPage />
      </PageAccessProvider>
    </MemoryRouter>,
  )
}

/** The page has finished its own load (so an absent link is not just «not rendered yet»). */
const pageSettled = () => screen.findByText('0 طلب')

const asRole = (role: string, id = 1) => {
  auth.current = { isAuthenticated: true, user: { id, name: 'x', role, department: '' } }
}

beforeEach(() => {
  access.fetch.mockReset()
  asRole('quality_manager')
})

describe('«الرفض بانتظار الإبلاغ» on the requests page equals the server rule', () => {
  it.each(ROLES)('%s: shown when the manifest grants the key, linking to the queue', async (role) => {
    asRole(role)
    access.fetch.mockResolvedValue(manifest(['operations.workshop_requests', KEY], role === 'department_member' ? 'department_member' : 'role'))
    mount()
    const link = await screen.findByRole('link', { name: LINK_NAME })
    expect(link).toHaveAttribute('href', HREF)
  })

  it.each(ROLES)('%s: hidden when every other page is granted but not the key', async (role) => {
    asRole(role)
    access.fetch.mockResolvedValue(manifest('all-but-key'))
    mount()
    await pageSettled()
    await waitFor(() => expect(access.fetch).toHaveBeenCalled())
    await act(async () => {})
    expect(screen.queryByRole('link', { name: LINK_NAME })).toBeNull()
  })

  it('the same manifest gives the same answer for every role (nothing keys off the role)', async () => {
    for (const grant of [[KEY], []] as string[][]) {
      const seen: boolean[] = []
      for (const role of ROLES) {
        asRole(role)
        access.fetch.mockResolvedValue(manifest(['operations.workshop_requests', ...grant]))
        const { unmount } = mount()
        await pageSettled()
        if (grant.length) await screen.findByRole('link', { name: LINK_NAME })
        else await act(async () => {})
        seen.push(screen.queryByRole('link', { name: LINK_NAME }) !== null)
        unmount()
      }
      expect(seen).toEqual(ROLES.map(() => grant.length > 0))
    }
  })

  /** Account 1 holds the key and sees the link; then account 2 signs in, its manifest answered by `next`. */
  async function switchFromGrantingAccount(next: () => Promise<unknown>) {
    access.fetch.mockResolvedValueOnce(manifest([KEY]))
    const view = mount()
    await screen.findByRole('link', { name: LINK_NAME })

    access.fetch.mockImplementationOnce(next)
    asRole('department_member', 2)
    view.rerender(
      <MemoryRouter initialEntries={['/dashboard/admin/workshop-requests']}>
        <PageAccessProvider>
          <WorkshopRequestsPage />
        </PageAccessProvider>
      </MemoryRouter>,
    )
    await waitFor(() => expect(access.fetch).toHaveBeenCalledTimes(2))
  }

  it('hidden while the next account\'s manifest is loading, though the provider still holds the previous account\'s granting pages', async () => {
    await switchFromGrantingAccount(() => new Promise(() => {}))
    expect(screen.queryByRole('link', { name: LINK_NAME })).toBeNull()
  })

  it('hidden when the next account\'s manifest fails, after an account that had the key', async () => {
    await switchFromGrantingAccount(() => Promise.reject(new Error('network')))
    await act(async () => {})
    expect(screen.queryByRole('link', { name: LINK_NAME })).toBeNull()
  })
})
