import { describe, expect, it } from 'vitest'
import type { EffectivePageAccessRow, PageAccessSource } from '@/api/accessControlApi'
import { getSidebarByRole, type SidebarNavGroup } from '@/layouts/dashboardSidebar'
import { filterSidebarGroups } from '@/utils/dashboardRouteSearch'
import { findPageForPath, isPathAllowed } from '@/utils/pageAccessMatch'
import { findUnlistedAccessiblePages, resolveSidebarNavigation } from '@/utils/sidebarAccessFilter'
import { HIDDEN_FROM_SIDEBAR, STRUCTURAL_SIDEBAR_PATHS } from '@/utils/sidebarNavigationMeta'
import baseline from '@/test/fixtures/accessEffectiveBaseline.json'

/**
 * The sidebar and the route guard read ONE manifest.
 *
 * Before: the menu was a static per-role list that was only ever trimmed, so a page the
 * backend granted outside the role's usual set opened by URL but never showed in the menu
 * (the production case: programs_manager + /dashboard/hr/my-requests). The menu is now
 * resolved from the manifest — it removes what is denied AND adds what is allowed.
 */

const HR_KEY = 'hr.my_requests'
const HR_HREF = '/dashboard/hr/my-requests'

type Fixture = { key: string; primary_route: string; route_patterns: string[]; label_ar: string; category: string }

const CATEGORY_LABEL: Record<string, string> = {
  operations: 'العمليات', finance: 'المالية', hr: 'الموارد البشرية', quality: 'الجودة', lms: 'نظام إدارة التعلم',
  organizational_departments: 'الإدارات التنظيمية', administration: 'الإدارة والنظام', technical_system: 'المنصة التقنية', personal: 'شخصي',
}

function row(key: string, allowed: boolean, sources: PageAccessSource[] = ['role'], over: Partial<EffectivePageAccessRow> = {}): EffectivePageAccessRow {
  const f = (baseline.catalog as Fixture[]).find((c) => c.key === key)
  if (!f) throw new Error(`unknown fixture key ${key}`)
  return {
    key, allowed, primarySource: (allowed ? sources[0] ?? 'role' : 'none') as PageAccessSource, primarySourceLabelAr: '',
    sources: allowed ? sources : [], overrideState: null, protected: false, reason: '',
    labelAr: f.label_ar, category: f.category as never, categoryLabelAr: CATEGORY_LABEL[f.category] ?? '', riskLevel: 'SAFE_DELEGATABLE' as never,
    primaryRoute: f.primary_route, routePatterns: f.route_patterns, ...over,
  }
}

/** A manifest for the whole catalog; `deny` removes keys, `sources` sets provenance for the rest. */
function manifest(opts: { deny?: string[]; only?: string[]; sources?: PageAccessSource[] } = {}): EffectivePageAccessRow[] {
  return (baseline.catalog as Fixture[]).map((c) => {
    const allowed = opts.only ? opts.only.includes(c.key) : !(opts.deny ?? []).includes(c.key)
    return row(c.key, allowed, opts.sources ?? ['role'])
  })
}

const hrefs = (groups: readonly SidebarNavGroup[]) => groups.flatMap((g) => g.items.map((i) => i.href))
const resolve = (role: string, pages: EffectivePageAccessRow[], status: 'ready' | 'loading' | 'error' | 'idle' = 'ready', permissions: string[] = ['executive.command_center.view']) =>
  resolveSidebarNavigation({ groups: getSidebarByRole(role), pages, status, permissions })

describe('the production case: programs_manager + hr.my_requests', () => {
  it('the role\'s static menu does not list the page (the root cause)', () => {
    expect(hrefs(getSidebarByRole('programs_manager'))).not.toContain(HR_HREF)
  })

  it('direct route is allowed and the sidebar shows the page, with no role condition', () => {
    const pages = manifest({ sources: ['authenticated_baseline'] })

    expect(isPathAllowed(pages, HR_HREF)).toBe(true)
    const nav = resolve('programs_manager', pages)

    expect(nav.state).toBe('ready')
    expect(hrefs(nav.groups)).toContain(HR_HREF)
    const group = nav.groups.find((g) => g.items.some((i) => i.href === HR_HREF))
    expect(group?.title).toBe('الموارد البشرية')
    // The canonical name of hr.my_requests, whichever menu or source lists it (sidebarPageIds.CANONICAL_PAGE_LABELS).
    expect(group?.items.find((i) => i.href === HR_HREF)?.label).toBe('طلبات احتياج الكادر')
  })

  it('works identically for another role, proving nothing keys off the role', () => {
    const pages = manifest({ sources: ['authenticated_baseline'] })

    for (const role of ['programs_manager', 'operations_manager', 'quality_manager', 'support_agent', 'student', 'instructor']) {
      const present = hrefs(resolve(role, pages).groups)
      const viaOther = present.includes(HR_HREF) || present.includes('/dashboard/department/hr-requests')
      expect(viaOther, role).toBe(true)
    }
  })

  it('an explicit deny hides it and the direct route is denied by the same manifest', () => {
    const pages = manifest({ deny: [HR_KEY] })

    expect(isPathAllowed(pages, HR_HREF)).toBe(false)
    expect(hrefs(resolve('programs_manager', pages).groups)).not.toContain(HR_HREF)
  })

  it('an explicit deny also removes it from a role whose static menu DOES list it', () => {
    const pages = manifest({ deny: [HR_KEY] })

    expect(hrefs(getSidebarByRole('hr_manager'))).toContain(HR_HREF)
    expect(hrefs(resolve('hr_manager', pages).groups)).not.toContain(HR_HREF)
  })

  it('does not add a second copy when the static menu already lists the page', () => {
    const nav = resolve('hr_manager', manifest())

    expect(hrefs(nav.groups).filter((h) => h === HR_HREF)).toHaveLength(1)
  })
})

describe('grants of every kind reach the menu', () => {
  it.each<[string, PageAccessSource]>([
    ['a role default', 'role'],
    ['a department member default', 'department_member'],
    ['a department leader default', 'department_leader'],
    ['an explicit user allow', 'user_allow'],
    ['the authenticated baseline', 'authenticated_baseline'],
  ])('%s of a page the static menu lacks adds it', (_label, source) => {
    // (hr.volunteers used to be the example here; that page is retired and is never injected: see retiredVolunteerNavigation.test.tsx)
    const pages = manifest({ only: ['hr.volunteer_opportunities'], sources: [source] })

    expect(hrefs(getSidebarByRole('programs_manager'))).not.toContain('/dashboard/hr/opportunities')
    expect(hrefs(resolve('programs_manager', pages).groups)).toContain('/dashboard/hr/opportunities')
  })

  it('root authority alone does not list every catalog page', () => {
    const pages = manifest({ sources: ['root_authority'] })

    expect(findUnlistedAccessiblePages(getSidebarByRole('super_admin'), pages)).toEqual([])
  })

  it('hidden-from-sidebar pages are never injected, and each carries a reason', () => {
    const pages = manifest({ sources: ['authenticated_baseline'] })
    const injected = hrefs(resolve('programs_manager', pages).groups)

    for (const key of Object.keys(HIDDEN_FROM_SIDEBAR)) {
      const r = pages.find((p) => p.key === key)
      expect(HIDDEN_FROM_SIDEBAR[key].length).toBeGreaterThan(10)
      if (r && !hrefs(getSidebarByRole('programs_manager')).includes(r.primaryRoute)) expect(injected).not.toContain(r.primaryRoute)
    }
  })

  it('retired Path-B pages are never injected, whatever grants them', () => {
    const pages = manifest({ only: ['hr.volunteers', 'personal.volunteer_hr_profile'], sources: ['role'] })
    const shown = hrefs(resolve('programs_manager', pages).groups)

    expect(shown).not.toContain('/dashboard/hr/volunteers')
    expect(shown).not.toContain('/dashboard/volunteer/hr-profile')
  })

  it('a page that is allowed but has no usable route is not injected', () => {
    const pages = [row(HR_KEY, true, ['role'], { primaryRoute: '' }), row('hr.volunteers', true, ['role'], { primaryRoute: '/dashboard/hr/volunteers/:id' })]

    expect(findUnlistedAccessiblePages([], pages)).toEqual([])
  })
})

describe('the pages added by the workshop request flow round (catalog 146)', () => {
  const FLOW_PAGES: Record<string, string> = {
    'operations.workshop_rejection_notices': '/dashboard/admin/workshop-requests/rejection-notices',
    'organizational_departments.marketing_materials': '/dashboard/marketing/materials',
    'organizational_departments.programs_insights': '/dashboard/programs/insights',
    'quality.insights': '/dashboard/quality/insights',
    'organizational_departments.permissions_delegation': '/dashboard/department/permissions',
  }

  it('each one is a menu item once the manifest grants it, whatever the role, and is gone when it does not', () => {
    for (const [key, href] of Object.entries(FLOW_PAGES)) {
      expect(hrefs(resolve('volunteer', manifest({ only: [key] })).groups), key).toContain(href)
      expect(hrefs(resolve('volunteer', manifest({ only: [] })).groups), key).not.toContain(href)
      expect(isPathAllowed(manifest({ only: [] }), href), key).toBe(false)
    }
  })

  it('the material preview sub-route rides on the materials entry and is never a menu item of its own', () => {
    const granted = manifest({ only: ['organizational_departments.marketing_materials'] })
    expect(findPageForPath(granted, '/dashboard/marketing/materials/workshop/7/preview')?.key).toBe('organizational_departments.marketing_materials')
    expect(isPathAllowed(granted, '/dashboard/marketing/materials/workshop/7/preview')).toBe(true)
    expect(isPathAllowed(manifest({ only: [] }), '/dashboard/marketing/materials/workshop/7/preview')).toBe(false)
    expect(hrefs(resolve('volunteer', granted).groups).filter((h) => h.includes('/preview'))).toEqual([])
  })
})

describe('the retired marketing board (organizational_departments.marketing)', () => {
  const MARKETING = ['organizational_departments.marketing', 'organizational_departments.marketing_content', 'organizational_departments.marketing_materials']

  it('is never injected: /dashboard/marketing only redirects, and the menu shows ONE «التسويق» (the overview)', () => {
    expect(HIDDEN_FROM_SIDEBAR['organizational_departments.marketing']).toBeDefined()
    for (const role of ['marketing_manager', 'volunteer', 'super_admin']) {
      const items = resolve(role, manifest({ only: MARKETING })).groups.flatMap((g) => g.items)
      expect(items.map((i) => i.href), role).not.toContain('/dashboard/marketing')
      expect(items.filter((i) => i.label === 'التسويق').length, role).toBeLessThanOrEqual(1)
    }
    const mm = resolve('marketing_manager', manifest({ only: MARKETING })).groups.flatMap((g) => g.items)
    expect(mm.filter((i) => i.label === 'التسويق').map((i) => i.href)).toEqual(['/dashboard/marketing/planner/overview'])
  })
})

describe('groups', () => {
  it('a group appears only when it has a visible child, and empty groups are dropped', () => {
    const allDenied = manifest({ only: [] })
    const nav = resolve('hr_manager', allDenied)

    expect(nav.groups.every((g) => g.items.length > 0)).toBe(true)
    expect(hrefs(nav.groups).filter((h) => !STRUCTURAL_SIDEBAR_PATHS.has(h))).toEqual([])
  })

  it('a heading shows when at least one of its children is allowed', () => {
    const one = manifest({ only: ['hr.incoming_requests'] })
    const nav = resolve('hr_manager', one)

    const g = nav.groups.find((x) => x.items.some((i) => i.href === '/dashboard/hr/incoming-requests'))
    expect(g).toBeTruthy()
    expect(g!.items.every((i) => i.href === '/dashboard/hr/incoming-requests' || STRUCTURAL_SIDEBAR_PATHS.has(i.href))).toBe(true)
  })

  it('injected pages join an existing heading of the same name instead of duplicating it', () => {
    const groups: SidebarNavGroup[] = [{ title: 'الموارد البشرية', items: [{ label: 'x', href: '/dashboard/hr', icon: (() => null) as never }] }]
    const nav = resolveSidebarNavigation({ groups, pages: manifest({ only: ['hr.dashboard', HR_KEY] }), status: 'ready' })

    expect(nav.groups.filter((g) => g.title === 'الموارد البشرية')).toHaveLength(1)
    expect(hrefs(nav.groups)).toEqual(expect.arrayContaining(['/dashboard/hr', HR_HREF]))
  })

  it('new headings stay above the trailing account group', () => {
    const nav = resolve('admin', manifest({ sources: ['role'] }))

    expect(nav.groups[nav.groups.length - 1].title).toBe('الحساب')
  })
})

describe('loading, failure and unknown links', () => {
  it('shows nothing while the manifest is loading, so nothing unauthorized can flash', () => {
    for (const status of ['idle', 'loading'] as const) {
      const nav = resolve('programs_manager', [], status)
      expect(nav.state).toBe('loading')
      expect(nav.groups).toEqual([])
    }
  })

  it('fails closed when the manifest cannot be loaded: structural links only', () => {
    const nav = resolve('admin', [], 'error')

    expect(nav.state).toBe('error')
    expect(hrefs(nav.groups).every((h) => STRUCTURAL_SIDEBAR_PATHS.has(h))).toBe(true)
    expect(hrefs(nav.groups)).not.toContain('/dashboard/admin')
  })

  it('an unmapped link is dropped unless it is declared structural', () => {
    const icon = (() => null) as never
    const groups: SidebarNavGroup[] = [{ items: [
      { label: 'unknown', href: '/dashboard/not-in-catalog', icon },
      { label: 'docs', href: '/documents', icon },
    ] }]

    const nav = resolveSidebarNavigation({ groups, pages: manifest({ only: [] }), status: 'ready' })

    expect(hrefs(nav.groups)).toEqual(['/documents'])
  })

  it('a ready but empty manifest grants nothing', () => {
    expect(hrefs(resolve('admin', []).groups).every((h) => STRUCTURAL_SIDEBAR_PATHS.has(h))).toBe(true)
  })
})

describe('search', () => {
  it('searches only what is visible', () => {
    const pages = manifest({ sources: ['authenticated_baseline'] })
    const visible = resolve('programs_manager', pages).groups

    expect(hrefs(filterSidebarGroups(visible, 'طلبات احتياج'))).toContain(HR_HREF)

    const denied = resolve('programs_manager', manifest({ deny: [HR_KEY] })).groups
    expect(hrefs(filterSidebarGroups(denied, 'طلبات احتياج'))).not.toContain(HR_HREF)
  })
})

describe('menu and route guard agree for every sidebar item, for every role', () => {
  const roles = [
    'super_admin', 'tech_admin', 'admin', 'executive_admin', 'finance_manager', 'hr_manager', 'quality_manager', 'operations_manager',
    'programs_manager', 'department_manager', 'support_agent', 'instructor', 'student', 'volunteer', 'partner', 'marketing_manager',
  ]

  it('allowed → the item shows; denied → it is hidden', () => {
    const base = manifest()
    const denying = (key: string) => base.map((r) => (r.key === key ? { ...r, allowed: false, sources: [] as PageAccessSource[] } : r))

    for (const role of roles) {
      // A duplicate entry of the same page is merged into one item that keeps the other hrefs as aliases.
      const shownGroups = resolve(role, base).groups
      const shown = [...hrefs(shownGroups), ...shownGroups.flatMap((g) => g.items.flatMap((i) => i.aliases ?? []))]
      const seen = new Set<string>()

      for (const item of getSidebarByRole(role).flatMap((g) => g.items)) {
        const owner = findPageForPath(base, item.href)
        if (!owner) continue

        expect(shown, `${role} ${item.href} allowed`).toContain(item.href)
        if (seen.has(owner.key)) continue
        seen.add(owner.key)

        const denied = denying(owner.key)
        expect(isPathAllowed(denied, item.href)).toBe(false)
        expect(hrefs(resolve(role, denied).groups), `${role} ${item.href} denied`).not.toContain(item.href)
      }
    }
  }, 60_000)

  it('every allowed page appears in the menu unless it is explicitly hidden or root-only', () => {
    for (const role of roles) {
      const pages = manifest({ sources: ['role'] })
      const nav = resolve(role, pages)
      const listed = new Set(hrefs(nav.groups).map((h) => findPageForPath(pages, h)?.key).filter(Boolean))

      const missing = pages.filter((p) => p.allowed && !listed.has(p.key) && !(p.key in HIDDEN_FROM_SIDEBAR) && !p.primaryRoute.includes(':'))
      expect(missing.map((p) => p.key), role).toEqual([])
    }
  })

  it('every static sidebar link is either in the catalog or declared structural', () => {
    const pages = manifest()

    for (const role of roles) {
      for (const item of getSidebarByRole(role).flatMap((g) => g.items)) {
        const mapped = findPageForPath(pages, item.href) !== null
        expect(mapped || STRUCTURAL_SIDEBAR_PATHS.has(item.href), `${role} ${item.href}`).toBe(true)
      }
    }
  })
})

describe('«الرفض بانتظار الإبلاغ» in the menu equals the server rule (operations.workshop_rejection_notices), whatever the role', () => {
  const KEY = 'operations.workshop_rejection_notices'
  const HREF = '/dashboard/admin/workshop-requests/rejection-notices'
  const ROLES = ['quality_manager', 'department_member', 'programs_manager', 'operations_manager'] as const
  const SOURCES: PageAccessSource[] = ['role', 'department_member', 'department_leader', 'user_allow']

  it('the route belongs to that key alone: the workshop requests page never carries it', () => {
    expect(findPageForPath(manifest(), HREF)?.key).toBe(KEY)
    // every other page granted, this one not → the route is denied, not «nested under» the requests list
    expect(isPathAllowed(manifest({ deny: [KEY] }), HREF)).toBe(false)
    expect(isPathAllowed(manifest({ only: ['operations.workshop_requests'] }), HREF)).toBe(false)
  })

  it.each(ROLES)('%s: present iff the manifest grants the key, from any source', (role) => {
    for (const source of SOURCES) {
      // the key alone, or the whole catalog: the item is shown either way
      expect(hrefs(resolve(role, manifest({ only: [KEY], sources: [source] })).groups), `${role} only/${source}`).toContain(HREF)
      expect(hrefs(resolve(role, manifest({ sources: [source] })).groups), `${role} all/${source}`).toContain(HREF)
    }
    // the whole catalog but the key (the requests list included), or nothing: never shown, even for a role whose static menu lists it
    expect(hrefs(resolve(role, manifest({ deny: [KEY] })).groups), `${role} deny`).not.toContain(HREF)
    expect(hrefs(resolve(role, manifest({ only: ['operations.workshop_requests'] })).groups), `${role} list only`).not.toContain(HREF)
    expect(hrefs(resolve(role, manifest({ only: [] })).groups), `${role} none`).not.toContain(HREF)
  })

  it('listed once, never twice, for a role whose static menu already has it', () => {
    for (const role of ROLES) {
      expect(hrefs(resolve(role, manifest()).groups).filter((h) => h === HREF), role).toHaveLength(1)
    }
  })

  it.each(ROLES)('%s: absent while the manifest is loading or has failed, even with a granting manifest in hand', (role) => {
    const granting = manifest({ only: [KEY] })
    for (const status of ['idle', 'loading', 'error'] as const) {
      expect(hrefs(resolve(role, granting, status).groups), `${role} ${status}`).not.toContain(HREF)
      expect(hrefs(resolve(role, [], status).groups), `${role} ${status} empty`).not.toContain(HREF)
    }
  })
})

describe('«مخطط المحتوى» is found from the manifest, not from a marketing role', () => {
  const KEY = 'organizational_departments.marketing_content'
  const HREF = '/dashboard/marketing/planner'

  it('a platform owner / member / partner outside the marketing role gets the planner in the menu', () => {
    for (const role of ['volunteer', 'programs_manager', 'quality_manager', 'hr_manager']) {
      const pages = manifest({ only: [KEY], sources: ['department_member'] })
      expect(hrefs(resolve(role, pages).groups), role).toContain(HREF)
    }
  })

  it('nobody sees it when the manifest refuses it, the marketing manager included', () => {
    for (const role of ['marketing_manager', 'volunteer', 'super_admin']) {
      expect(hrefs(resolve(role, manifest({ deny: [KEY] })).groups), role).not.toContain(HREF)
    }
  })

  it('the card URL resolves to the planner page, not to «التسويق»', () => {
    const pages = manifest({ only: [KEY] })
    expect(findPageForPath(pages, '/dashboard/marketing/planner/pieces/12')?.key).toBe(KEY)
    expect(isPathAllowed(pages, '/dashboard/marketing/planner/pieces/12')).toBe(true)
  })
})
