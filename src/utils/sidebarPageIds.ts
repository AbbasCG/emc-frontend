import type { EffectivePageAccessRow } from '@/api/accessControlApi'
import { findPageForPath, normalizePathname } from '@/utils/pageAccessMatch'

/**
 * STABLE SIDEBAR PAGE IDS — one id per destination, shared with the backend.
 *
 * The id is what the personal sidebar order is saved against (`PUT /auth/me/sidebar-order`) and what the menu dedupes on,
 * so it must not depend on the label, the group or which of a page's alias URLs a role's menu happens to link to.
 *
 *   - A menu href whose catalog entry is ONE destination → the catalog page key. Every route of such a key renders the same
 *     page (e.g. /dashboard/finance and /dashboard/admin/finance are both `finance.dashboard`).
 *   - Three catalog keys are umbrellas over several different pages → `key:sub`, `sub` being the first path segment after
 *     the key's primary route (`-` → `_`, none → `home`), and only from the FIXED lists below (the backend holds the same
 *     allowlist; anything else gets no id).
 *   - Structural links (no catalog entry) → `nav.*`.
 *   - Anything else → null: never merged with another entry and never reordered (it keeps its default place).
 *
 * Format: `^[a-z0-9_.]+(:[a-z0-9_]+)?$`, at most 120 characters.
 */

export const SIDEBAR_PAGE_ID_PATTERN = /^[a-z0-9_.]+(:[a-z0-9_]+)?$/
export const SIDEBAR_PAGE_ID_MAX_LENGTH = 120

/** Umbrella catalog keys → the sub-pages the menu may address (same list as the backend allowlist). */
export const UMBRELLA_PAGE_SUBS: Readonly<Record<string, readonly string[]>> = {
  'personal.student_learning': ['home', 'institute', 'courses', 'learning_paths', 'certificates', 'notifications', 'calendar', 'files', 'assistant', 'profile', 'orders'],
  'personal.instructor_workspace': ['home', 'institute', 'courses', 'learning_paths', 'sessions', 'attendance', 'submissions', 'quizzes'],
  'personal.partner_portal': ['home', 'programs', 'reports', 'documents'],
}

/**
 * Structural (non-catalog) sidebar links → their fixed id. Mirrors STRUCTURAL_SIDEBAR_PATHS. (/dashboard/settings is listed
 * here but only keeps `nav.settings` when the notification preferences page it redirects to is not allowed.)
 */
export const STRUCTURAL_PAGE_IDS: Readonly<Record<string, string>> = {
  '/dashboard/settings': 'nav.settings',
  '/documents': 'nav.documents',
  '/ai': 'nav.ai',
  '/calendar': 'nav.calendar',
  '/volunteer-opportunities': 'nav.volunteer_opportunities',
}

/** The learner umbrella: its entries get « كمتعلّم» when another page in the same menu carries the same name. */
export const LEARNER_PAGE_ID_PREFIX = 'personal.student_learning:'
export const LEARNER_LABEL_SUFFIX = ' كمتعلّم'

export function isValidSidebarPageId(id: string): boolean {
  return id.length <= SIDEBAR_PAGE_ID_MAX_LENGTH && SIDEBAR_PAGE_ID_PATTERN.test(id)
}

/**
 * Menu links that only REDIRECT (App.tsx `<Navigate>`) to another menu destination: the same page reached by a second path.
 * They take the id of the page they land on, so the two entries merge into one — but only when the account may open that
 * page (see sidebarPageId). Check with App.tsx when a route changes.
 */
export const REDIRECT_DESTINATIONS: Readonly<Record<string, string>> = {
  '/dashboard/settings': '/dashboard/settings/notifications',
  '/dashboard/student/assistant': '/ai',
  '/dashboard/student/calendar': '/calendar',
  '/dashboard/student/files': '/documents',
  '/dashboard/student/notifications': '/dashboard/notifications',
  '/dashboard/student/profile': '/dashboard/profile',
}

/**
 * The stable id of a sidebar href, or null when it has none (see the module comment).
 *
 * A redirecting link takes the id of the page it lands on only when that page is ALLOWED in the manifest (or is a structural
 * link): the server refuses to store an id whose page the account cannot open, so a denied landing page must never become
 * the id. Otherwise the link keeps its own id — e.g. /dashboard/settings is `personal.notification_preferences` when that
 * page is allowed, else `nav.settings`.
 */
export function sidebarPageId(href: string, pages: readonly EffectivePageAccessRow[]): string | null {
  const requested = normalizePathname(href)
  const destination = REDIRECT_DESTINATIONS[requested]
  if (destination && (STRUCTURAL_PAGE_IDS[destination] || findPageForPath(pages, destination)?.allowed === true)) {
    const landed = pageIdOfPath(destination, pages)
    if (landed) return landed
  }
  return pageIdOfPath(requested, pages)
}

/** The catalog key an id is stored against on the server: the part before ':' (`key:sub` umbrellas). */
export function sidebarPageIdBaseKey(id: string): string {
  return id.split(':')[0]
}

/**
 * The ids the server will accept for this account, in the same order: structural `nav.*` ids always, any other id only when
 * its base key is an ALLOWED page in the current manifest. PUT /auth/me/sidebar-order refuses the WHOLE list (422) when a
 * single id is not an allowed page key, so one stale or denied id must never block every save.
 */
export function storableSidebarOrder(order: readonly string[], pages: readonly EffectivePageAccessRow[]): string[] {
  const allowed = new Set(pages.filter((p) => p.allowed).map((p) => p.key))
  return order.filter((id) => id.startsWith('nav.') || allowed.has(sidebarPageIdBaseKey(id)))
}

function pageIdOfPath(path: string, pages: readonly EffectivePageAccessRow[]): string | null {
  const structural = STRUCTURAL_PAGE_IDS[path]
  if (structural) return structural

  const page = findPageForPath(pages, path)
  if (!page) return null

  const subs = UMBRELLA_PAGE_SUBS[page.key]
  if (subs) {
    const primary = normalizePathname(page.primaryRoute)
    if (path !== primary && !path.startsWith(`${primary}/`)) return null
    const segment = path.slice(primary.length).split('/').find(Boolean)
    const sub = segment ? segment.replace(/-/g, '_') : 'home'
    const id = `${page.key}:${sub}`
    return subs.includes(sub) && isValidSidebarPageId(id) ? id : null
  }

  // One destination: the href must BE one of the entry's routes. A deeper path that only falls under the entry by prefix
  // may be a different page with no catalog key of its own, so it is not given the entry's id.
  const exact = [page.primaryRoute, ...page.routePatterns].some((route) => normalizePathname(route) === path)
  return exact && isValidSidebarPageId(page.key) ? page.key : null
}

/**
 * CANONICAL PAGE NAMES — one name per page, whichever menu or block lists it.
 *
 * | id | canonical name | was also |
 * |---|---|---|
 * | operations.board | لوحة التشغيل | لوحة الأجايل (Kanban) |
 * | operations.meeting_lounge | صالة الاجتماعات | صالة اجتماعات الإدارة |
 * | hr.my_requests | طلبات احتياج الكادر | طلبات الموارد البشرية / طلباتي / تقديم طلب احتیاج كادر / تقديم طلب احتیاج قسم HR (للإدارة العليا) (the last two spelled with a Persian «ی») |
 * | administration.audit_logs | سجلات التدقيق | سجل التغييرات |
 * | administration.departments | الإدارات | الأقسام |
 * | administration.instructors | المدربون | المدرسون |
 * | lms.programs | البرامج والدورات | البرامج / مدير البرامج / الدورات والبرامج |
 * | operations.workshop_requests | طلبات البرامج التدريبية | طلبات الورش |
 * | administration.admin_overview | لوحة الإدارة العامة | الإدارة العامة / لوحة التحكم |
 * | personal.student_learning:home | لوحة التعلّم | لوحة التعلم / الطالب |
 * | personal.student_learning:courses | دوراتي | دوراتي والورش / دوراتي كمتعلّم |
 * | personal.student_learning:learning_paths | مساراتي التعليمية | المسارات التعليمية |
 * | personal.student_learning:certificates | شهاداتي | الشهادات |
 * | personal.instructor_workspace:home | لوحة المدرب | لوحة التحكم / المدرب |
 * | personal.partner_portal:home | لوحة الشركاء | الشركاء |
 * | finance.dashboard | لوحة المالية | المالية |
 * | hr.dashboard | لوحة الموارد البشرية | الموارد البشرية |
 * | quality.dashboard | لوحة الجودة | الجودة والحوكمة |
 * | operations.support_tickets | تذاكر الدعم الفني | الدعم الفني / الدعم / التذاكر / تذاكر الدعم |
 * | organizational_departments.department_overview | نظرة عامة على الإدارات | مساحة الإدارات / إدارتي / الإدارات |
 * | operations.dashboard_overview | لوحة العمليات التنفيذية | اللوحة التنفيذية / مدير العمليات / لوحة العمليات |
 * | organizational_departments.partners | سجل الشركاء | مدير الشراكات / شركاء التشغيل / الشركاء / الشراكات |
 * | operations.volunteers_management | إدارة المتطوعين | مدير المجتمع / المتطوعون |
 * | operations.volunteers | المتطوعون |  |
 * | finance.transactions | المعاملات المالية | المعاملات |
 * | operations.reports_dashboard | التقارير والتحليلات | التقارير التحليلية |
 * | operations.kpi_dashboard | مؤشرات الأداء |  |
 * | finance.chart_of_accounts | شجرة الحسابات | شجرة الحسابات (CoA) |
 * | personal.notification_preferences | تفضيلات الإشعارات | الإعدادات (/dashboard/settings only redirects there; it stays `nav.settings` when that page is not allowed) |
 * | operations.tickets | إدخال تذكرة / مقترح جديد | تذاكر EMC |
 * | administration.tickets_admin | إدارة تذاكر العمليات | إدارة التذاكر |
 * | administration.team_members | أعضاء الإدارات | أعضاء الفريق |
 * | organizational_departments.department_units | الوحدات التقنية وأعضاؤها | وحدات الإدارة |
 * | organizational_departments.consultant_applications | طلبات المستشارين | طلبات الاستشاريين |
 * | finance.scholarships | المنح الدراسية | المنح |
 * | administration.quality_admin_overview | إشراف الجودة | الجودة / إشراف الجودة (إداري) |
 * | administration.webhooks | الويب هوك | الويبهوكس |
 * | technical_system.api_tokens | رموز واجهة البرمجة (API) | API Tokens / رموز واجهة البرمجة |
 * | operations.registrations_requests | طلبات التسجيل | التسجيلات |
 * | organizational_departments.structure | الهيكلة والتسكين الإداري | الهيكلة والتقسيمات الإدارية |
 * | lms.learning_paths | المسارات التعليمية |  |
 * | administration.students | الطلاب |  |
 * | hr.volunteer_requests | طلبات التطوع |  |
 * | hr.ambassador_applications | سفراء التحول الرقمي |  |
 * | operations.calendar | التقويم الإداري | التقويم (beside the personal «التقويم» in one menu) |
 * | nav.calendar | التقويم | التقويم الدراسي (/dashboard/student/calendar only redirects to /calendar) |
 *
 * A page not in this table keeps the label of the (first, non-shared) menu entry that lists it, or its catalog label when
 * it is added from the manifest.
 */
export const CANONICAL_PAGE_LABELS: Readonly<Record<string, string>> = {
  'operations.board': 'لوحة التشغيل',
  'operations.meeting_lounge': 'صالة الاجتماعات',
  'hr.my_requests': 'طلبات احتياج الكادر',
  'administration.audit_logs': 'سجلات التدقيق',
  'administration.departments': 'الإدارات',
  'administration.instructors': 'المدربون',
  'lms.programs': 'البرامج والدورات',
  'operations.workshop_requests': 'طلبات البرامج التدريبية',
  'administration.admin_overview': 'لوحة الإدارة العامة',
  'personal.student_learning:home': 'لوحة التعلّم',
  'personal.student_learning:courses': 'دوراتي',
  'personal.student_learning:learning_paths': 'مساراتي التعليمية',
  'personal.student_learning:certificates': 'شهاداتي',
  'personal.instructor_workspace:home': 'لوحة المدرب',
  'personal.partner_portal:home': 'لوحة الشركاء',
  'finance.dashboard': 'لوحة المالية',
  'hr.dashboard': 'لوحة الموارد البشرية',
  'quality.dashboard': 'لوحة الجودة',
  'operations.support_tickets': 'تذاكر الدعم الفني',
  'organizational_departments.department_overview': 'نظرة عامة على الإدارات',
  'operations.dashboard_overview': 'لوحة العمليات التنفيذية',
  'organizational_departments.partners': 'سجل الشركاء',
  'operations.volunteers_management': 'إدارة المتطوعين',
  'operations.volunteers': 'المتطوعون',
  'finance.transactions': 'المعاملات المالية',
  'operations.reports_dashboard': 'التقارير والتحليلات',
  'operations.kpi_dashboard': 'مؤشرات الأداء',
  'finance.chart_of_accounts': 'شجرة الحسابات',
  'personal.notification_preferences': 'تفضيلات الإشعارات',
  'operations.tickets': 'إدخال تذكرة / مقترح جديد',
  'administration.tickets_admin': 'إدارة تذاكر العمليات',
  'administration.team_members': 'أعضاء الإدارات',
  'organizational_departments.department_units': 'الوحدات التقنية وأعضاؤها',
  'organizational_departments.consultant_applications': 'طلبات المستشارين',
  'finance.scholarships': 'المنح الدراسية',
  'administration.quality_admin_overview': 'إشراف الجودة',
  'administration.webhooks': 'الويب هوك',
  'technical_system.api_tokens': 'رموز واجهة البرمجة (API)',
  'operations.registrations_requests': 'طلبات التسجيل',
  'organizational_departments.structure': 'الهيكلة والتسكين الإداري',
  'lms.learning_paths': 'المسارات التعليمية',
  'administration.students': 'الطلاب',
  'hr.volunteer_requests': 'طلبات التطوع',
  'hr.ambassador_applications': 'سفراء التحول الرقمي',
  // Two different calendars in one admin menu: the platform-wide management calendar and the personal one.
  'operations.calendar': 'التقويم الإداري',
  'nav.calendar': 'التقويم',
}

export function canonicalPageLabel(id: string | null | undefined, fallback: string): string {
  return (id && CANONICAL_PAGE_LABELS[id]) || fallback
}
