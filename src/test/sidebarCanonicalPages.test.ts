import { describe, expect, it } from 'vitest'
import { FileText } from 'lucide-react'
import type { EffectivePageAccessRow, PageAccessSource } from '@/api/accessControlApi'
import { normalizeSidebarOrder } from '@/api/sidebarOrderApi'
import { getSidebarByRole, isSidebarItemActive, type SidebarNavGroup, type SidebarNavItem } from '@/layouts/dashboardSidebar'
import { applySidebarOrder, resolveSidebarNavigation, sidebarOrderFromGroups } from '@/utils/sidebarAccessFilter'
import { CANONICAL_PAGE_LABELS, STRUCTURAL_PAGE_IDS, UMBRELLA_PAGE_SUBS, isValidSidebarPageId, sidebarPageId, storableSidebarOrder } from '@/utils/sidebarPageIds'
import { STRUCTURAL_SIDEBAR_PATHS } from '@/utils/sidebarNavigationMeta'
import baseline from '@/test/fixtures/accessEffectiveBaseline.json'

/**
 * One canonical entry per page (stable page id, dedupe after access, canonical names, learner suffix) and the personal
 * saved order applied inside each group.
 */

type Fixture = { key: string; primary_route: string; route_patterns: string[]; label_ar: string; category: string }

function row(f: Fixture, allowed = true, sources: PageAccessSource[] = ['role']): EffectivePageAccessRow {
  return {
    key: f.key, allowed, primarySource: allowed ? sources[0] : 'none', primarySourceLabelAr: '', sources: allowed ? sources : [],
    overrideState: null, protected: false, reason: '', labelAr: f.label_ar, category: f.category as never, categoryLabelAr: 'العمليات',
    riskLevel: 'SAFE_DELEGATABLE' as never, primaryRoute: f.primary_route, routePatterns: f.route_patterns,
  }
}

const ALL = (baseline.catalog as Fixture[]).map((f) => row(f))

/** The layout's shared «التشغيل والتقارير» group, placed second like DashboardLayout does. */
function withOps(list: SidebarNavGroup[]): SidebarNavGroup[] {
  const ops: SidebarNavGroup = {
    title: 'التشغيل والتقارير',
    shared: true,
    items: [
      { label: 'لوحة التشغيل', href: '/dashboard/operations/board', icon: FileText },
      { label: 'تقارير الاجتماعات', href: '/dashboard/operations/meeting-reports', icon: FileText },
    ],
  }
  return [...list.slice(0, 1), ops, ...list.slice(1)]
}

function menu(role: string, groups = withOps(getSidebarByRole(role, { hasEnrolledCourses: true }))) {
  const nav = resolveSidebarNavigation({ groups, pages: ALL, status: 'ready', permissions: ['executive.command_center.view'] })
  expect(nav.state).toBe('ready')
  return nav.groups
}

function occurrences(groups: SidebarNavGroup[], id: string) {
  return groups.flatMap((g) => g.items.filter((i) => i.id === id).map((item) => ({ group: g.title, item })))
}

const item = (id: string | undefined, href = `/x/${id}`): SidebarNavItem => ({ label: id ?? href, href, icon: FileText, ...(id ? { id } : {}) })

describe('sidebarPageId', () => {
  it('a one-destination catalog page is its key, whichever of its routes the menu links to', () => {
    expect(sidebarPageId('/dashboard/operations/board', ALL)).toBe('operations.board')
    expect(sidebarPageId('/dashboard/finance', ALL)).toBe('finance.dashboard')
    expect(sidebarPageId('/dashboard/admin/finance', ALL)).toBe('finance.dashboard')
    expect(sidebarPageId('/dashboard/executive', ALL)).toBe('operations.dashboard_overview')
    expect(sidebarPageId('/dashboard/executive/operations/', ALL)).toBe('operations.dashboard_overview')
    expect(sidebarPageId('/dashboard/hr/my-requests', ALL)).toBe('hr.my_requests')
    expect(sidebarPageId('/dashboard/department/hr-requests', ALL)).toBe('hr.my_requests')
  })

  it('umbrella keys get key:sub from the fixed list; anything else under them gets no id', () => {
    expect(sidebarPageId('/dashboard/student', ALL)).toBe('personal.student_learning:home')
    expect(sidebarPageId('/dashboard/student/courses', ALL)).toBe('personal.student_learning:courses')
    expect(sidebarPageId('/dashboard/student/learning-paths', ALL)).toBe('personal.student_learning:learning_paths')
    expect(sidebarPageId('/dashboard/instructor/courses', ALL)).toBe('personal.instructor_workspace:courses')
    expect(sidebarPageId('/dashboard/instructor', ALL)).toBe('personal.instructor_workspace:home')
    expect(sidebarPageId('/dashboard/partner/documents', ALL)).toBe('personal.partner_portal:documents')
    expect(sidebarPageId('/dashboard/student/exams', ALL)).toBeNull()
    expect(UMBRELLA_PAGE_SUBS['personal.partner_portal']).toEqual(['home', 'programs', 'reports', 'documents'])
  })

  it('structural links have fixed nav.* ids; unknown links have none', () => {
    // /dashboard/settings only redirects to the notification preferences page, so it is that page
    expect(sidebarPageId('/dashboard/settings', ALL)).toBe('personal.notification_preferences')
    expect(sidebarPageId('/dashboard/student/calendar', ALL)).toBe('nav.calendar')
    expect(sidebarPageId('/dashboard/student/profile', ALL)).toBe('personal.profile')
    expect(sidebarPageId('/documents', ALL)).toBe('nav.documents')
    expect(sidebarPageId('/volunteer-opportunities', ALL)).toBe('nav.volunteer_opportunities')
    expect(new Set(Object.keys(STRUCTURAL_PAGE_IDS))).toEqual(STRUCTURAL_SIDEBAR_PATHS)
    expect(sidebarPageId('/nowhere', ALL)).toBeNull()
  })

  it('a redirect takes its landing page id only when that page is allowed; otherwise the link keeps its own id', () => {
    const deny = (...keys: string[]) => ALL.map((p) => (keys.includes(p.key) ? { ...p, allowed: false, sources: [] } : p))

    // allowed landing page: the two links are one page
    expect(sidebarPageId('/dashboard/student/notifications', ALL)).toBe('personal.notifications')
    // denied landing page: the server would refuse personal.notifications, so the link stays the learner sub-page
    expect(sidebarPageId('/dashboard/student/notifications', deny('personal.notifications'))).toBe('personal.student_learning:notifications')
    expect(sidebarPageId('/dashboard/student/profile', deny('personal.profile'))).toBe('personal.student_learning:profile')
    // /dashboard/settings is the notification preferences page when allowed, else the structural nav.settings
    expect(sidebarPageId('/dashboard/settings', deny('personal.notification_preferences'))).toBe('nav.settings')
    // a structural landing page needs no manifest row
    expect(sidebarPageId('/dashboard/student/calendar', deny('personal.student_learning'))).toBe('nav.calendar')
  })

  it('every canonical id has the backend format', () => {
    for (const id of [...Object.keys(CANONICAL_PAGE_LABELS), ...Object.values(STRUCTURAL_PAGE_IDS)]) expect(isValidSidebarPageId(id), id).toBe(true)
  })
})

describe('one entry per page after access', () => {
  it('operations.board shows once, as «لوحة التشغيل», in the role section — not in the shared «التشغيل والتقارير»', () => {
    const groups = menu('admin')
    const board = occurrences(groups, 'operations.board')
    expect(board).toHaveLength(1)
    expect(board[0].group).toBe('المهام والعمليات')
    expect(board[0].item.label).toBe('لوحة التشغيل')
    // the shared group still shows what the role's own sections do not list
    expect(groups.find((g) => g.title === 'التشغيل والتقارير')?.items.map((i) => i.id)).toEqual(['operations.meeting_reports'])
  })

  it('the meeting lounge shows once', () => {
    for (const role of ['executive_admin', 'finance_manager', 'partnerships_manager']) {
      const lounge = occurrences(menu(role), 'operations.meeting_lounge')
      expect(lounge, role).toHaveLength(1)
      expect(lounge[0].item.label).toBe('صالة الاجتماعات')
      expect(lounge[0].group).not.toBe('التواصل والمعرفة')
    }
  })

  it('executive: /dashboard/executive and /dashboard/executive/operations are one entry, active on both URLs', () => {
    const groups = menu('executive_admin')
    const overview = occurrences(groups, 'operations.dashboard_overview')
    expect(overview).toHaveLength(1)
    const kept = overview[0].item
    expect(kept.label).toBe('لوحة العمليات التنفيذية')
    expect([kept.href, ...(kept.aliases ?? [])].sort()).toEqual(['/dashboard/executive', '/dashboard/executive/operations'])

    const active = (path: string) => isSidebarItemActive(path, kept.href) || (kept.aliases ?? []).some((a) => isSidebarItemActive(path, a))
    expect(active('/dashboard/executive')).toBe(true)
    expect(active('/dashboard/executive/operations')).toBe(true)
    expect(active('/dashboard/executive/kpi')).toBe(false)
  })

  it('no menu has an id twice; items with no id are never merged', () => {
    for (const role of ['super_admin', 'tech_admin', 'admin', 'programs_manager', 'department_manager', 'instructor', 'student', 'partner']) {
      const ids = menu(role).flatMap((g) => g.items.flatMap((i) => (i.id ? [i.id] : [])))
      expect(new Set(ids).size, role).toBe(ids.length)
    }

    const groups: SidebarNavGroup[] = [
      { title: 'أ', items: [{ label: 'مجهول', href: '/x/a', icon: FileText }] },
      { title: 'ب', items: [{ label: 'مجهول', href: '/x/a', icon: FileText }] },
    ]
    const pages = [row({ key: 'x.a', primary_route: '/x', route_patterns: ['/x'], label_ar: 'س', category: 'operations' })]
    // '/x/a' only falls under '/x' by prefix: a different page, so it gets no id and both copies stay.
    const nav = resolveSidebarNavigation({ groups, pages, status: 'ready' })
    expect(nav.groups.flatMap((g) => g.items)).toHaveLength(2)
  })

  it('canonical names replace the per-menu labels', () => {
    const labelOf = (role: string, id: string) => occurrences(menu(role), id)[0]?.item.label
    expect(labelOf('programs_manager', 'operations.board')).toBe('لوحة التشغيل')
    expect(labelOf('admin', 'hr.my_requests')).toBe('طلبات احتياج الكادر')
    expect(labelOf('admin', 'lms.programs')).toBe('البرامج والدورات')
    expect(labelOf('super_admin', 'personal.student_learning:home')).toBe('لوحة التعلّم')
    expect(labelOf('department_member', 'personal.student_learning:learning_paths')).toBe('مساراتي التعليمية')
  })

  it('two different pages with one name: the learner page gets « كمتعلّم»', () => {
    const groups = menu('instructor', getSidebarByRole('instructor'))
    expect(occurrences(groups, 'personal.instructor_workspace:courses')[0].item.label).toBe('دوراتي')
    expect(occurrences(groups, 'personal.student_learning:courses')[0].item.label).toBe('دوراتي كمتعلّم')
    // no clash, no suffix
    expect(occurrences(menu('admin'), 'personal.student_learning:courses')[0].item.label).toBe('دوراتي')
  })
})

describe('one entry per page: pages added from the manifest', () => {
  it('a dropped copy still counts as listing its own page, so that page is not re-appended', () => {
    const fixture = (key: string) => (baseline.catalog as Fixture[]).find((f) => f.key === key)!
    const pages = [row(fixture('personal.profile')), row(fixture('personal.student_learning'))]
    const groups: SidebarNavGroup[] = [
      { title: 'حسابي', items: [{ label: 'الملف الشخصي', href: '/dashboard/profile', icon: FileText }] },
      // the learner block's profile link only redirects to /dashboard/profile: merged into the entry above
      { title: 'تعلّمي', shared: true, items: [{ label: 'ملفي', href: '/dashboard/student/profile', icon: FileText }] },
    ]
    const nav = resolveSidebarNavigation({ groups, pages, status: 'ready' })
    const items = nav.groups.flatMap((g) => g.items)
    expect(items.map((i) => i.href)).toEqual(['/dashboard/profile'])
    expect(items[0].aliases).toEqual(['/dashboard/student/profile'])
    // personal.student_learning (/dashboard/student) is listed by the dropped copy: not added as a new entry
    expect(items.some((i) => i.href === '/dashboard/student')).toBe(false)
  })
})

describe('storableSidebarOrder', () => {
  it('keeps nav.* and ids whose base key is an allowed page; drops the rest, order intact', () => {
    const pages = ALL.map((p) => (p.key === 'operations.tasks' ? { ...p, allowed: false, sources: [] } : p))
    expect(
      storableSidebarOrder(
        ['operations.board', 'nav.settings', 'operations.tasks', 'personal.student_learning:courses', 'unknown.page', 'nav.ai'],
        pages,
      ),
    ).toEqual(['operations.board', 'nav.settings', 'personal.student_learning:courses', 'nav.ai'])
    expect(storableSidebarOrder(['operations.board', 'nav.documents'], [])).toEqual(['nav.documents'])
  })
})

describe('applySidebarOrder', () => {
  const groups: SidebarNavGroup[] = [
    { title: 'أ', items: [item('a.one'), item('a.two'), item(undefined, '/plain'), item('a.three')] },
    { title: 'ب', items: [item('b.one'), item('b.two')] },
  ]

  it('permutes ranked items among their own slots; unranked and id-less items keep their place', () => {
    const out = applySidebarOrder(groups, ['b.two', 'b.one', 'a.three', 'a.one'])
    // a.two has no rank (a newly granted page): it keeps index 1; '/plain' keeps index 2
    expect(out[0].items.map((i) => i.id ?? i.href)).toEqual(['a.three', 'a.two', '/plain', 'a.one'])
    expect(out[1].items.map((i) => i.id)).toEqual(['b.two', 'b.one'])
  })

  it('a new page keeps its default place and the saved order is otherwise intact', () => {
    const granted: SidebarNavGroup[] = [{ title: 'أ', items: [item('a.one'), item('a.new'), item('a.two'), item('a.three')] }]
    expect(applySidebarOrder(granted, ['a.three', 'a.two', 'a.one'])[0].items.map((i) => i.id)).toEqual(['a.three', 'a.new', 'a.two', 'a.one'])
  })

  it('a revoked page just disappears; ids saved for other groups never move items across groups', () => {
    const revoked: SidebarNavGroup[] = [{ title: 'أ', items: [item('a.one'), item('a.three')] }]
    expect(applySidebarOrder(revoked, ['a.three', 'a.two', 'a.one'])[0].items.map((i) => i.id)).toEqual(['a.three', 'a.one'])
    const crossed = applySidebarOrder(groups, ['b.one', 'a.one'])
    expect(crossed.map((g) => g.items.map((i) => i.id ?? i.href))).toEqual(groups.map((g) => g.items.map((i) => i.id ?? i.href)))
  })

  it('an empty order is the default; the flat id list is group by group', () => {
    expect(applySidebarOrder(groups, [])).toEqual(groups)
    expect(sidebarOrderFromGroups(groups)).toEqual(['a.one', 'a.two', 'a.three', 'b.one', 'b.two'])
  })
})

describe('sidebar order payload', () => {
  it('parses tolerantly', () => {
    expect(normalizeSidebarOrder({ success: true, data: { eligible: true, order: ['a', ' a ', 3, '', 'b'], customized: true, updated_at: '2026-12-18' } })).toEqual({
      eligible: true, order: ['a', 'b'], customized: true, updatedAt: '2026-12-18',
    })
    expect(normalizeSidebarOrder(null)).toEqual({ eligible: false, order: [], customized: false, updatedAt: null })
  })
})
