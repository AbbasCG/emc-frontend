/**
 * Central EMC dashboard authorization: namespace rules, redirects, helpers.
 * Compare using normalized role strings from the backend (see normalizeRole aliases).
 */

import { ASSIGNEE_WORKSPACE_EXCLUDED_ROLES } from './assigneeWorkspace'

export const EMC_DASHBOARD_ROLES = [
  'student',
  'instructor',
  'admin',
  'super_admin',
  'tech_admin',
  'executive_admin',
  'finance_manager',
  'quality_manager',
  'hr_manager',
  'partner',
  'marketing_manager',
  'support_agent',
  'volunteer',
  'department_manager',
  'programs_manager',
  'operations_manager',
  'partnerships_manager',
  'community_manager',
  'section_lead',
  'ai_manager',
  'strategy_planning_manager',
  'digital_ambassadors_manager',
  'advisors_manager',
  'department_member',
  'ambassador',
] as const

export type EmcDashboardRole = (typeof EMC_DASHBOARD_ROLES)[number]

/** Legacy/API drift → canonical dashboard role slug */
const ROLE_ALIASES: Record<string, string> = {
  teacher:      'instructor',
  superadmin:   'super_admin',
  'super-admin':'super_admin',
  finance:      'finance_manager',
  hr:           'hr_manager',
  dept_manager: 'department_manager',
  'dept._manager': 'department_manager',
  departmentmanager: 'department_manager',
}

const ROLE_HOME: Record<string, string> = {
  super_admin: '/dashboard/super-admin',
  tech_admin: '/dashboard/tech-admin',
  admin: '/dashboard/admin',
  executive_admin: '/dashboard/executive',
  instructor: '/dashboard/instructor',
  student: '/dashboard/student',
  finance_manager: '/dashboard/finance',
  quality_manager: '/dashboard/quality',
  hr_manager: '/dashboard/hr',
  partner: '/dashboard/partner',
  // «نظرة عامة» of the marketing section is the manager's landing page.
  marketing_manager: '/dashboard/marketing/planner/overview',
  support_agent: '/dashboard/support',
  volunteer: '/dashboard/ops/volunteers',
  department_manager: '/dashboard/department',
  department_member: '/dashboard/department/meeting-lounge',
  programs_manager: '/dashboard/programs-manager',
  operations_manager: '/dashboard/operations-manager',
  partnerships_manager: '/dashboard/partnerships-manager',
  community_manager: '/dashboard/community-manager',
  section_lead: '/dashboard/section-lead',
  // Organizational AI Department (إدارة الذكاء الاصطناعي والتحول الرقمي) —
  // NOT the technical AI Platform (/dashboard/admin/ai). Role != department:
  // this is the manager-role landing page, distinct from the department
  // workspace itself which resolves the actual led department at runtime.
  ai_manager: '/dashboard/ai-department',
  // Newly-added official departments (strategy-planning, digital-ambassadors,
  // advisors) share ONE generic workspace route rather than three duplicated
  // pages — the page itself resolves the actual led department at runtime via
  // DepartmentAccessService (see DepartmentWorkspacePage), never from the role.
  strategy_planning_manager: '/dashboard/department-workspace',
  digital_ambassadors_manager: '/dashboard/department-workspace',
  advisors_manager: '/dashboard/department-workspace',
  // An account whose ONLY role is «سفير»: its profile is its home. A multi-role account keeps its own role's home and gets the
  // «ملف السفير» link in the menu instead (see getSidebarByRole).
  ambassador: '/dashboard/ambassador/profile',
}

/**
 * Sorted longest-prefix first — first match wins in getAllowedRolesForPath / canAccessDashboardPath.
 */
export const DASHBOARD_NAMESPACE_RULES: { prefix: string; roles: readonly string[] }[] = [
  { prefix: '/dashboard/super-admin', roles: ['super_admin'] },

  // ── Granular sub-path rules for new manager roles (longer = higher priority) ──
  // These must be defined before the generic /dashboard/admin rule so they win.
  { prefix: '/dashboard/admin/partnership-requests', roles: ['admin', 'super_admin', 'partnerships_manager'] },
  { prefix: '/dashboard/admin/volunteers',    roles: ['admin', 'super_admin', 'community_manager'] },
  { prefix: '/dashboard/admin/operations',    roles: ['admin', 'super_admin', 'operations_manager'] },
  { prefix: '/dashboard/admin/knowledge',     roles: ['admin', 'super_admin', 'programs_manager'] },
  { prefix: '/dashboard/admin/programs',      roles: ['admin', 'super_admin', 'programs_manager', 'partnerships_manager'] },
  { prefix: '/dashboard/admin/workshop-requests', roles: ['admin', 'super_admin', 'executive_admin', 'finance_manager', 'quality_manager', 'partnerships_manager', 'operations_manager', 'programs_manager'] },
  { prefix: '/dashboard/admin/partners',      roles: ['admin', 'super_admin', 'partnerships_manager'] },
  { prefix: '/dashboard/admin/meetings',      roles: ['admin', 'super_admin', 'operations_manager', 'community_manager'] },
  { prefix: '/dashboard/admin/reports',       roles: ['admin', 'super_admin', 'programs_manager', 'operations_manager', 'partnerships_manager', 'community_manager'] },
  { prefix: '/dashboard/hr/tasks',            roles: ['admin', 'super_admin', 'tech_admin', 'executive_admin', 'hr_manager', 'operations_manager', 'department_manager'] },
  { prefix: '/dashboard/admin/tasks/my',      roles: ['admin', 'super_admin', 'tech_admin', 'executive_admin', 'hr_manager', 'operations_manager', 'community_manager', 'volunteer', 'department_member', 'department_manager', 'programs_manager', 'instructor', 'finance_manager', 'marketing_manager', 'quality_manager', 'support_agent', 'partnerships_manager', 'ai_manager', 'strategy_planning_manager', 'digital_ambassadors_manager', 'advisors_manager'] },
  { prefix: '/dashboard/admin/tasks',         roles: ['admin', 'super_admin', 'operations_manager', 'community_manager', 'department_manager'] },
  { prefix: '/dashboard/admin/forms',         roles: ['admin', 'super_admin', 'operations_manager', 'community_manager'] },
  { prefix: '/dashboard/admin/departments',   roles: ['admin', 'super_admin', 'operations_manager'] },
  { prefix: '/dashboard/admin/kpi',              roles: ['admin', 'super_admin', 'programs_manager', 'operations_manager'] },
  { prefix: '/dashboard/admin/lms',              roles: ['admin', 'super_admin', 'programs_manager'] },
  { prefix: '/dashboard/admin/registrations',    roles: ['admin', 'super_admin', 'tech_admin', 'programs_manager'] },
  { prefix: '/dashboard/admin/coupons',          roles: ['admin', 'super_admin', 'finance_manager'] },
  // /dashboard/admin/ai (technical AI Platform: usage/tokens/generations/
  // automations) is intentionally NOT listed here anymore — ai_manager no
  // longer gets it automatically (see ai-department-and-ai-platform-separation).
  // It now falls through to the generic '/dashboard/admin' rule below
  // (admin/super_admin/tech_admin only), matching the backend's
  // role:admin,super_admin,tech_admin gate on /api/admin/ai/*.
  // Expert-applications (the expert/trainer recruitment intake) — ownership
  // was an open product decision and is now decided: the AI department
  // manager manages it alongside the admin tier. This is the intake ONLY —
  // the technical AI platform above stays out of ai_manager's reach. Mirrors
  // the backend role:admin,super_admin,tech_admin,ai_manager gate and the
  // organizational_departments.ai_expert_applications page capability.
  { prefix: '/dashboard/admin/ai/expert-applications', roles: ['admin', 'super_admin', 'tech_admin', 'ai_manager'] },
  { prefix: '/dashboard/admin/trainers/applications', roles: ['admin', 'super_admin', 'tech_admin', 'ai_manager'] },

  // ── Generic namespace: admin/super_admin/tech_admin ──
  { prefix: '/dashboard/admin', roles: ['admin', 'super_admin', 'tech_admin'] },

  { prefix: '/dashboard/executive', roles: ['executive_admin'] },
  { prefix: '/dashboard/instructor', roles: ['instructor'] },
  { prefix: '/dashboard/finance/program-approvals', roles: ['finance_manager', 'admin', 'super_admin', 'tech_admin'] },
  { prefix: '/dashboard/finance/chart-of-accounts', roles: ['finance_manager', 'admin', 'super_admin', 'tech_admin'] },
  { prefix: '/dashboard/finance', roles: ['finance_manager'] },
  { prefix: '/dashboard/quality', roles: ['quality_manager'] },
  { prefix: '/dashboard/hr', roles: ['hr_manager'] },
  { prefix: '/dashboard/partner', roles: ['partner'] },
  { prefix: '/dashboard/marketing', roles: ['marketing_manager'] },
  { prefix: '/dashboard/support', roles: ['support_agent'] },
  { prefix: '/dashboard/volunteer', roles: ['super_admin', 'tech_admin', 'admin', 'hr_manager'] },
  { prefix: '/dashboard/ops/volunteers', roles: ['volunteer'] },
  // Department Structure editor — available to every canonical organizational
  // manager role, not just department_manager (role only gates the sidebar
  // link/route visibility; DepartmentAccessService::canManageDepartment() on
  // the backend remains the actual authority for every read/write here).
  { prefix: '/dashboard/department/structure', roles: ['department_manager', 'ai_manager', 'strategy_planning_manager', 'digital_ambassadors_manager', 'advisors_manager'] },
  { prefix: '/dashboard/department', roles: ['department_manager'] },
  // Organizational AI Department workspace (إدارة الذكاء الاصطناعي والتحول
  // الرقمي) — generic department-leader workspace, NOT the technical AI
  // Platform. Access is granted here by role for sidebar/redirect purposes;
  // the workspace itself still resolves actual leadership server-side via
  // DepartmentAccessService, never trusting the role slug alone.
  { prefix: '/dashboard/ai-department', roles: ['ai_manager'] },
  // Shared generic workspace for the 3 new department-manager roles — same
  // pattern as ai-department above, one reusable route instead of three.
  { prefix: '/dashboard/department-workspace', roles: ['strategy_planning_manager', 'digital_ambassadors_manager', 'advisors_manager'] },
  { prefix: '/dashboard/programs-manager', roles: ['programs_manager'] },
  { prefix: '/dashboard/operations-manager', roles: ['operations_manager'] },
  { prefix: '/dashboard/partnerships-manager', roles: ['partnerships_manager'] },
  { prefix: '/dashboard/community-manager', roles: ['community_manager'] },
  { prefix: '/dashboard/section-lead', roles: ['section_lead'] },
].sort((a, b) => b.prefix.length - a.prefix.length)

/**
 * The learner space: «دوراتي», lessons, progress, attendance, assignments, certificates, orders. Learning is not a role, so every
 * authenticated account opens these (the backend manifest grants `personal.student_learning` to everyone); each page shows only
 * that account's own enrollments.
 */
const LEARNER_PREFIXES = [
  '/dashboard/student',
  '/dashboard/certificates',
  '/dashboard/learning',
  '/dashboard/courses/',
  '/dashboard/lessons/',
  '/dashboard/quizzes/',
]

/** True for a path in the learner space, whoever is looking at it. */
export function isLearnerPath(pathname: string): boolean {
  return matchesAnyPrefix(pathname, LEARNER_PREFIXES)
}

/**
 * Resource Center (مركز الموارد / مكتبة الدورات) — internal staff read/share access.
 * Single canonical list: sidebar, DashboardAccessGuard, and tests must stay aligned.
 * Volunteer kept (existing policy treats accepted volunteers as internal members).
 * Students / partners / public are intentionally excluded.
 */
export const RESOURCE_CENTER_ROLES = [
  'super_admin',
  'tech_admin',
  'executive_admin',
  'admin',
  'programs_manager',
  'instructor',
  'marketing_manager',
  'support_agent',
  'hr_manager',
  'quality_manager',
  'finance_manager',
  'operations_manager',
  'partnerships_manager',
  'community_manager',
  'volunteer',
] as const

export function canAccessResourceCenter(roleRaw: string | null | undefined): boolean {
  const role = normalizeRole(roleRaw ?? null)
  if (!role) return false
  // Mirror DashboardAccessGuard: unrestricted platform roles always pass.
  if (role === 'super_admin' || role === 'tech_admin') return true
  return (RESOURCE_CENTER_ROLES as readonly string[]).includes(role)
}

/** Admin/super_admin “wide” shortcuts (sidebar) — not under /dashboard/admin/. */
const ADMIN_WIDE_EXACT = new Set([
  '/dashboard/courses',
  '/dashboard/programs',
  '/dashboard/students',
  '/dashboard/registrations',
  '/dashboard/schedule',
  '/dashboard/assessments',
  '/dashboard/users',
  '/dashboard/reports',
])

function matchesAdminWidePath(pathname: string): boolean {
  return ADMIN_WIDE_EXACT.has(pathname)
}

/** Calendar / files / AI — any logged-in dashboard user */
const GLOBAL_APP_PREFIXES = ['/documents', '/calendar', '/ai']

function matchesAnyPrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some(
    (p) => pathname === p || pathname.startsWith(p.endsWith('/') ? p : `${p}/`),
  )
}

export function normalizeRole(role?: string | null): string | null {
  if (role == null) return null
  const t = String(role).trim().toLowerCase().replace(/\s+/g, '_')
  if (t === '') return null
  return ROLE_ALIASES[t] ?? t
}

const ADMIN_TIER: ReadonlySet<string> = new Set(['admin', 'super_admin', 'tech_admin'])

/** The admin tier, as the server's `User::isAdmin()` reads it (no executive_admin, no operations_manager). */
export function isAdminTier(role?: string | null): boolean {
  return ADMIN_TIER.has(normalizeRole(role) ?? '')
}

/** Roles that no department can confer: a specialised role reported for a department manager is never allowed to resolve to these homes. */
const PRIVILEGED_ROLES = new Set(['super_admin', 'admin', 'tech_admin', 'executive_admin'])

/**
 * Landing page for a role. `specializedRole` is the role the SERVER reports for a department manager who leads a department
 * (`specialized_role`). It is never derived from a department slug or name, and a privileged role is ignored.
 */
export function getDashboardPathByRole(role?: string | null, specializedRole?: string | null): string {
  const n = normalizeRole(role)
  if (!n) return '/dashboard/profile'
  if (n === 'department_manager' && specializedRole && !PRIVILEGED_ROLES.has(specializedRole) && ROLE_HOME[specializedRole]) {
    return ROLE_HOME[specializedRole]
  }
  return ROLE_HOME[n] ?? '/dashboard/profile'
}

/**
 * Returns which roles may access a pathname, or a sentinel for non-role-specific access.
 */
export function getAllowedRolesForPath(pathname: string): string[] | 'authenticated' {
  const path = pathname

  if (
    GLOBAL_APP_PREFIXES.some(
      (p) => path === p || path.startsWith(p.endsWith('/') ? p : `${p}/`),
    )
  )
    return 'authenticated'

  if (!(path.startsWith('/dashboard') || path === '/dashboard'))
    return 'authenticated'

  if (
    path === '/dashboard/profile' ||
    path.startsWith('/dashboard/profile/')
  )
    return 'authenticated'

  if (path === '/dashboard/notifications' || path.startsWith('/dashboard/notifications/'))
    return 'authenticated'

  if (path === '/dashboard/settings' || path.startsWith('/dashboard/settings/'))
    return 'authenticated'

  if (path === '/dashboard') return 'authenticated'

  if (path === '/dashboard/teacher' || path.startsWith('/dashboard/teacher/')) {
    return ['instructor']
  }

  /* «التشغيل والتقارير» — السطح المشترك لكل أدوار الفريق: لوحة التشغيل،
     تقارير الاجتماعات، التقارير الأسبوعية، نقاط الأثر. القائمة تطابق مجموعة
     الأدوار في خادم /api/operations؛ الطلاب والشركاء خارجها عمداً.
     (startsWith بشرطة مائلة كي لا يبتلع /dashboard/operations-manager.) */
  if (path.startsWith('/dashboard/operations/')) {
    return [
      'admin', 'super_admin', 'tech_admin', 'executive_admin',
      'programs_manager', 'instructor', 'hr_manager', 'finance_manager',
      'marketing', 'marketing_manager', 'quality', 'quality_manager',
      'support_agent', 'operations_manager', 'partnerships_manager',
      'community_manager', 'volunteer', 'department_manager', 'department_member', 'ai_manager',
      'strategy_planning_manager', 'digital_ambassadors_manager', 'advisors_manager',
    ]
  }

  /* Financial requests — any authenticated user who is a department leader may access this page.
     Backend enforces is_leader=true; frontend just needs to not block it. */
  if (
    path === '/dashboard/department/financial-requests' ||
    path.startsWith('/dashboard/department/financial-requests/')
  ) {
    return 'authenticated'
  }

  /* HR requests — any authenticated user who is a department leader may access this page. */
  if (
    path === '/dashboard/department/hr-requests' ||
    path.startsWith('/dashboard/department/hr-requests/')
  ) {
    return 'authenticated'
  }

  /* Meeting Lounge — any authenticated user */
  if (
    path === '/dashboard/department/meeting-lounge' ||
    path.startsWith('/dashboard/department/meeting-lounge/')
  ) {
    return 'authenticated'
  }

  /* EMC Tickets (RBAC) */
  if (path === '/dashboard/tickets/admin' || path.startsWith('/dashboard/tickets/admin/')) {
    return ['super_admin', 'tech_admin', 'admin']
  }
  /* Departmental unit + unit-membership management — matches the backend's
     /admin/team-members route gate (HR-style, admin-only; department leaders
     are not granted access to this endpoint, so neither is this page). */
  if (path === '/dashboard/admin/department-units' || path.startsWith('/dashboard/admin/department-units/')) {
    return ['super_admin', 'tech_admin', 'admin']
  }
  if (path === '/dashboard/admin/team-members' || path.startsWith('/dashboard/admin/team-members/')) {
    return ['super_admin', 'tech_admin', 'admin']
  }
  /* «مساحة العمل المكلّف بها»: every account except learners and teaching staff (the page lists only the viewer's OWN assignments;
     the ticket/task endpoints it calls authorize each object themselves). The old /tickets/workspace address redirects here. */
  if (
    path === '/dashboard/workspace' || path.startsWith('/dashboard/workspace/') ||
    path === '/dashboard/tickets/workspace' || path.startsWith('/dashboard/tickets/workspace/')
  ) {
    return EMC_DASHBOARD_ROLES.filter((r) => !(ASSIGNEE_WORKSPACE_EXCLUDED_ROLES as readonly string[]).includes(r))
  }
  if (path === '/dashboard/tickets' || path.startsWith('/dashboard/tickets/')) {
    return 'authenticated'
  }

  /* Ambassador profile — the signed-in account's OWN profile. Any authenticated account may open the route; the API answers only
     for the record linked to that account (404 otherwise), so opening it grants no data. */
  if (
    path === '/dashboard/ambassador/profile' ||
    path.startsWith('/dashboard/ambassador/profile/')
  ) {
    return 'authenticated'
  }

  /* Volunteer HR profile — the applicant's own self-service form. Must be
     checked BEFORE the generic '/dashboard/volunteer' namespace rule below
     (which restricts the bare /dashboard/volunteer "accepted volunteers"
     list to admin-ish roles) — otherwise the prefix match blocks every
     ordinary user from ever reaching their own submission form. */
  if (
    path === '/dashboard/volunteer/hr-profile' ||
    path.startsWith('/dashboard/volunteer/hr-profile/')
  ) {
    return 'authenticated'
  }

  /* Workshop requests — must be checked BEFORE generic namespace rules to override /dashboard/admin prefix */
  if (
    path === '/dashboard/admin/workshop-requests' ||
    path.startsWith('/dashboard/admin/workshop-requests/')
  ) {
    return ['admin', 'super_admin', 'tech_admin', 'executive_admin', 'department_manager',
            'quality_manager', 'finance_manager', 'marketing_manager', 'hr_manager', 'support_agent',
            'programs_manager', 'operations_manager', 'partnerships_manager', 'community_manager']
  }

  /* Resource Center (مركز الموارد) — read-only course library for internal staff */
  if (path === '/dashboard/resources' || path.startsWith('/dashboard/resources/')) {
    return [...RESOURCE_CENTER_ROLES]
  }

  /* My Tasks — any authenticated team member */
  if (path === '/dashboard/admin/tasks/my' || path.startsWith('/dashboard/admin/tasks/my/')) {
    return 'authenticated'
  }

  /* Tasks & Approvals */
  if (path === '/dashboard/hr/tasks' || path.startsWith('/dashboard/hr/tasks/')) {
    return ['admin', 'super_admin', 'tech_admin', 'executive_admin', 'hr_manager', 'operations_manager', 'department_manager']
  }

  for (const rule of DASHBOARD_NAMESPACE_RULES) {
    if (path === rule.prefix || path.startsWith(`${rule.prefix}/`)) return [...rule.roles]
  }

  if (matchesAdminWidePath(path)) return ['admin', 'super_admin']

  /* /dashboard/members — all authenticated users can view the team directory */
  if (path === '/dashboard/members' || path.startsWith('/dashboard/members/'))
    return 'authenticated'

  /* Course content management is admin/instructor, NOT student — check before student prefix */
  if (/^\/dashboard\/courses\/[^/]+\/content(\/|$)/.test(path))
    return ['admin', 'super_admin', 'tech_admin', 'instructor', 'programs_manager']

  /* Learner paths (/dashboard/student/…, /dashboard/courses/:id/modules, lessons, quizzes, …) — any signed-in account */
  if (isLearnerPath(path)) return 'authenticated'

  return []
}

/**
 * LEGACY ROLE-BASED PATH CHECK - NO LONGER PAGE-ACCESS AUTHORITY.
 *
 * Page access is decided by the BACKEND (EffectivePageAccessService) and
 * consumed through PageAccessContext. DashboardAccessGuard and the sidebar read
 * that manifest; neither calls this function any more.
 *
 * It survives for two non-authoritative purposes, and must not acquire a third:
 *
 *   1. getPostLoginRedirect() uses it to sanity-check a PREFERRED redirect
 *      target before sending a user there. That is a UX hint, not enforcement -
 *      DashboardAccessGuard still applies the real decision on arrival, so a
 *      wrong answer here costs one extra redirect and grants nothing.
 *   2. The Phase 2F diff harness (utils/accessDiff.ts) calls it deliberately,
 *      because comparing the legacy and effective systems requires executing
 *      the real legacy rule rather than a re-implementation of it.
 *
 * DO NOT reintroduce this into a route guard, a sidebar filter or any other
 * gate. A second page-access decision in the browser is exactly what the
 * cutover removed, and an architecture test asserts it stays removed.
 */
export function canAccessDashboardPath(roleRaw: string | null | undefined, pathname: string): boolean {
  const role = normalizeRole(roleRaw ?? null)
  /** Highest privilege: unrestricted access to the entire dashboard namespace */
  if ((role === 'super_admin' || role === 'tech_admin') && (pathname === '/dashboard' || pathname.startsWith('/dashboard/'))) return true

  const allowed = getAllowedRolesForPath(pathname)

  if (allowed === 'authenticated') return Boolean(role)

  if (allowed.length === 0) return false

  if (!role) return false

  return allowed.includes(role)
}

export function getPostLoginRedirect(
  rolePayload: unknown,
  preferredPath: string | null | undefined,
): string {
  let roleStr: string | null = null
  if (typeof rolePayload === 'string') roleStr = rolePayload
  else if (rolePayload && typeof rolePayload === 'object' && 'role' in rolePayload) {
    const r = (rolePayload as { role?: unknown }).role
    roleStr = r != null ? String(r) : null
  }
  const normalized = normalizeRole(roleStr)

  const home = getDashboardPathByRole(normalized)
  const safePreferred = preferredPath?.trim()

  if (safePreferred && canAccessDashboardPath(normalized, safePreferred)) return safePreferred

  return home
}
