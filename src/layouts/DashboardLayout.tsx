import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowUpDown,
  KanbanSquare,
  ClipboardCheck,
  CalendarRange,
  Sparkles,
  Bot,
  ChevronDown,
  ChevronLeft,
  Download,
  LogOut,
  Megaphone,
  Menu,
  Search,
  Settings,
  Star,
  User,
  Wallet,
  X,
} from 'lucide-react'
import CommandPalette from '../components/ai/CommandPalette'
import ImpersonationBanner from '../components/ImpersonationBanner'
import NotificationBell from '../components/platform/NotificationBell'
import NotificationDrawer from '../components/platform/NotificationDrawer'
import { WhatsNewDrawer } from '../components/platform/WhatsNewDrawer'
import { WhatsNewPopup } from '../components/platform/WhatsNewPopup'
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  NOTIFICATIONS_REFRESH_EVENT,
} from '../api/notificationsApi'
import { useAuth } from '../contexts/AuthContext'
import { subscribeToUserNotifications } from '@/lib/echo'
import type { PlatformNotification } from '../types/platform'
import { getSidebarByRole, isSidebarItemActive, type SidebarNavGroup, type SidebarNavItem } from './dashboardSidebar'
import { normalizeRole } from '@/utils/dashboardAccess'
import { usePageAccess } from '@/contexts/PageAccessContext'
import { applySidebarOrder, resolveSidebarNavigation } from '@/utils/sidebarAccessFilter'
import { useSidebarOrder } from '@/hooks/useSidebarOrder'
import SidebarOrderEditor from '@/components/dashboard/SidebarOrderEditor'
import { filterSidebarGroups, isAdminSidebarSearchRole } from '@/utils/dashboardRouteSearch'
import ImpactSparkWidget from '@/components/operations/ImpactSparkWidget'
import { useMusaedEligibility } from '@/features/musaed/useMusaedEligibility'

/** «مساعد» downloads only for an eligible session (the eligibility check itself is tiny and static). */
const MusaedAssistant = lazy(() => import('@/features/musaed/MusaedAssistant').then((m) => ({ default: m.MusaedAssistant })))

/** الطلاب والشركاء خارج نظام نقاط المتطوعين — لا ومضات لهم. */
const OPS_SPARK_HIDDEN_ROLES = new Set(['student', 'partner'])
import { StudentDashboardProvider } from '@/hooks/useStudentDashboardData'
import { FinancialRequestProvider, useFinancialRequestContext } from '@/contexts/FinancialRequestContext'
import { getUserDisplayName, getUserRoleLabel, getUserSidebarSubtitle } from '../utils/userIdentity'
import { infoToast } from '@/lib/toast'
import { UserAvatar } from '@/components/UserAvatar'
import { DropdownPortal } from '@/components/ui/DropdownPortal'
import { isStandalone, promptInstallApp } from '@/lib/pwa'
import ProgramJoinProvider from '@/components/programJoin/ProgramJoinProvider'

// ---------------------------------------------------------------------------
// Route → page title map (used by topbar)
// ---------------------------------------------------------------------------

const pageTitles: Record<string, string> = {
  '/dashboard':              'لوحة التحكم',
  '/dashboard/student':      'لوحة الطالب',
  '/dashboard/instructor':      'لوحة المدرب',
  '/dashboard/admin':        'لوحة الإدارة',
  '/dashboard/super-admin': 'السوبر مشرف نظرة عامة',
  '/dashboard/super-admin/audit-logs': 'سجل التغييرات السوبر مشرف',
  '/dashboard/super-admin/crud': 'إدارة الكيانات',
  '/dashboard/super-admin/crud/users': 'مركز المستخدمين',
  '/dashboard/super-admin/crud/roles': 'الأدوار والصلاحيات',
  '/dashboard/super-admin/crud/departments': 'الإدارات',
  '/dashboard/super-admin/crud/team': 'إدارة الفريق',
  '/dashboard/super-admin/crud/students': 'الطلاب السوبر مشرف',
  '/dashboard/super-admin/crud/instructors': 'المدربون السوبر مشرف',
  '/dashboard/super-admin/crud/programs': 'البرامج السوبر مشرف',
  '/dashboard/super-admin/crud/tracks': 'المسارات السوبر مشرف',
  '/dashboard/super-admin/crud/workshops': 'الورش السوبر مشرف',
  '/dashboard/super-admin/crud/registrations': 'التسجيلات السوبر مشرف',
  '/dashboard/super-admin/crud/partners': 'الشراكات السوبر مشرف',
  '/dashboard/super-admin/product-updates': 'تحديثات المنصة',
  '/dashboard/super-admin/volunteer-requests': 'طلبات التطوع',
  '/dashboard/executive': 'اللوحة التنفيذية',
  '/dashboard/finance': 'لوحة المالية',
  '/dashboard/quality': 'لوحة الجودة المركز القيادي',
  '/dashboard/quality/reviews':            'مراجعات البرامج',
  '/dashboard/quality/workshops':          'طلبات البرامج التدريبية',
  '/dashboard/quality/incidents':          'الحوادث',
  '/dashboard/quality/corrective-actions': 'إجراءات التحسين',
  '/dashboard/quality/checklists':         'قوائم التحقق',
  '/dashboard/quality/compliance':         'الامتثال',
  '/dashboard/quality/governance':         'الحوكمة',
  '/dashboard/quality/audit-logs':         'سجلات التدقيق',
  '/dashboard/quality/reports':            'مركز التقارير',
  '/dashboard/quality/team':               'فريق الجودة',
  '/dashboard/hr': 'لوحة الموارد البشرية',
  '/dashboard/partner': 'لوحة الشركاء',
  // Every page of the section (overview, planner, materials, results, permissions) carries the section's name here; the page's own
  // title and the section tabs say which page it is.
  '/dashboard/marketing': 'الإعلام والتسويق',
  '/dashboard/support': 'تذاكر الدعم',
  '/dashboard/volunteer': 'المتطوعون',
  '/dashboard/department': 'الإدارات',
  '/dashboard/department/programs': 'البرامج الإدارة',
  '/dashboard/tech-admin': 'لوحة مدير التقنية',
  '/dashboard/tech-admin/learning-paths': 'المسارات التعليمية التقنية',
  '/dashboard/programs-manager': 'لوحة مدير البرامج والمسارات',
  '/dashboard/programs-manager/learning-paths': 'المسارات التعليمية',
  '/dashboard/operations-manager': 'لوحة مدير العمليات والتشغيل',
  '/dashboard/partnerships-manager': 'لوحة مدير الشراكات والعلاقات',
  '/dashboard/community-manager': 'لوحة مدير الصحة النفسية والوعي',
  '/dashboard/section-lead': 'لوحة قائد القسم',
  '/dashboard/teacher':      'لوحة المدرب',
  '/dashboard/student/sessions':      'جلساتي',
  '/dashboard/student/courses':       'دوراتي',
  '/dashboard/student/learn':         'مساحة التعلّم',
  '/dashboard/student/registrations': 'التسجيلات',
  '/dashboard/student/available-courses': 'الدورات المتاحة',
  '/dashboard/student/materials':     'المواد التعليمية',
  '/dashboard/student/attendance':   'سجل الحضور',
  '/dashboard/student/assignments':   'الواجبات',
  '/dashboard/student/progress':      'التقدّم',
  '/dashboard/student/evaluation':    'تقييم الدورة',
  '/dashboard/student/course-rating': 'تقييم الدورة',
  '/dashboard/student/exams':         'اختباراتي',
  '/dashboard/student/certificates':  'شهاداتي',
  '/dashboard/student/notifications': 'الإشعارات',
  '/dashboard/student/calendar':      'التقويم',
  '/dashboard/student/files':         'الملفات',
  '/dashboard/student/assistant':     'المساعد الذكي',
  '/dashboard/student/profile':       'الملف الشخصي',
  '/dashboard/instructor/sessions':    'جلسات المدرب',
  '/dashboard/instructor/courses':    'دوراتي المسندة',
  '/dashboard/instructor/workshops':   'ورش العمل',
  '/dashboard/instructor/attendance':  'الحضور',
  '/dashboard/instructor/submissions':'مراجعة التسليمات',
  '/dashboard/teacher/sessions':    'جلسات المدرب',
  '/dashboard/teacher/attendance':  'الحضور',
  '/dashboard/teacher/submissions':'مراجعة التسليمات',
  '/dashboard/admin/lms/sessions':    'إدارة الجلسات',
  '/dashboard/admin/lms/attendance':  'إدارة الحضور',
  '/dashboard/admin/lms/assignments': 'إدارة الواجبات',
  '/dashboard/admin/lms/materials':   'إدارة المواد',
  '/dashboard/admin/lms/evaluations': 'التقييمات',
  '/dashboard/admin/lms/courses': 'محتوى الدورة إدارة LMS',
  '/dashboard/admin/lms/progress':    'التقدّم الإداري',
  '/dashboard/admin/operations': 'لوحة العمليات التشغيلية',
  '/dashboard/admin/programs': 'إدارة البرامج والدورات',
  '/dashboard/admin/departments': 'الإدارات',
  '/dashboard/admin/tasks': 'إدارة المهام',
  '/dashboard/admin/tasks/kanban': 'كانبان المهام',
  '/dashboard/admin/tasks/my': 'مهامي ومسؤولياتي',
  '/dashboard/tickets/admin': 'إدارة تذاكر العمليات',
  '/dashboard/workspace': 'مساحة العمل المكلّف بها',
  '/dashboard/admin/tasks/overdue': 'المهام المتأخرة',
  '/dashboard/admin/meetings': 'الاجتماعات',
  '/dashboard/admin/forms': 'النماذج',
  '/dashboard/admin/forms/create': 'إنشاء نموذج',
  '/dashboard/admin/forms/templates': 'قوالب النماذج',
  '/dashboard/admin/forms/analytics': 'تحليلات النماذج',
  '/dashboard/admin/volunteers': 'المتطوعون',
  '/dashboard/admin/partners': 'الشركاء',
  '/dashboard/admin/partnership-requests': 'طلبات الشراكة',
  '/dashboard/admin/support-tickets': 'تذاكر الدعم',
  '/dashboard/admin/finance': 'لوحة المالية',
  '/dashboard/admin/finance/payments': 'المدفوعات',
  '/dashboard/admin/finance/transactions': 'المعاملات المالية',
  '/dashboard/admin/coupons': 'الكوبونات',
  '/dashboard/admin/scholarships': 'المنح',
  '/dashboard/admin/certificates': 'إدارة الشهادات',
  '/dashboard/admin/quality': 'مراجعة الجودة',
  '/dashboard/admin/kpi': 'مؤشرات الأداء',
  '/dashboard/admin/reports': 'التقارير التحليلية',
  '/dashboard/courses':      'الدورات',
  '/dashboard/programs':     'البرامج',
  '/dashboard/students':     'الطلاب',
  '/dashboard/registrations':'التسجيلات',
  '/dashboard/schedule':     'الجدول الزمني',
  '/dashboard/assessments':  'التقييمات',
  '/dashboard/notifications': 'الإشعارات',
  '/dashboard/settings/notifications': 'تفضيلات الإشعارات',
  '/calendar': 'التقويم',
  '/dashboard/resources':    'الموارد',
  '/dashboard/users':        'المستخدمون',
  '/dashboard/reports':      'التقارير',
  '/dashboard/settings':     'الإعدادات',
  '/dashboard/profile':      'الملف الشخصي',
  '/dashboard/certificates': 'شهاداتي',
  '/dashboard/learning': 'مسار التعلّم المتقدم',
  '/documents': 'الملفات',
  '/ai': 'المساعد الذكي',
  '/dashboard/admin/knowledge': 'إدارة المعرفة',
  '/dashboard/admin/knowledge/categories': 'فئات المعرفة',
  '/dashboard/admin/knowledge/articles/create': 'إنشاء مقال',
  '/dashboard/admin/knowledge/articles': 'محرر المقالات',
  '/dashboard/admin/modules': 'الوحدات التعليمية',
  '/dashboard/admin/lessons': 'إدارة الدروس',
  '/dashboard/admin/quizzes': 'إدارة الاختبارات',
  '/dashboard/admin/automations': 'الأتمتة',
  '/dashboard/admin/automations/runs': 'سجل الأتمتة',
  '/dashboard/admin/documents': 'مستندات الإدارة',
  '/dashboard/admin/audit-logs': 'سجل التدقيق',
  '/dashboard/admin/platform-scale': 'نمو المنصة',
  '/dashboard/admin/integrations': 'مركز التكاملات',
  '/dashboard/admin/integrations/whatsapp': 'واتساب التكامل',
  '/dashboard/admin/integrations/email': 'البريد التكامل',
  '/dashboard/admin/calendar': 'تقويم الإدارة',
  '/dashboard/admin/webhooks': 'الويبهوكس',
  '/dashboard/admin/developer/api-tokens': 'رموز المطوّر',
  '/dashboard/admin/mobile-readiness': 'جاهزية الجوال',
  '/dashboard/admin/ai': 'AI Command Center',
  '/dashboard/admin/ai/expert-applications': 'طلبات انضمام الخبراء',
  '/dashboard/admin/trainers/applications': 'طلبات انضمام المدربين',
  '/dashboard/admin/ai/automations': 'AI Automations',
  '/dashboard/admin/ai/insights': 'AI Insights',
  '/dashboard/admin/ai/usage': 'AI Usage',
  '/dashboard/executive/operations': 'لوحة العمليات التشغيلية',
  '/dashboard/executive/kpi': 'مؤشرات الأداء',
  '/dashboard/executive/reports': 'التقارير التحليلية',
  '/dashboard/executive/programs': 'البرامج والدورات التنفيذي',
  '/dashboard/finance/payments': 'المدفوعات',
  '/dashboard/finance/transactions': 'المعاملات المالية',
  '/dashboard/hr/team': 'أعضاء الفريق',
  '/dashboard/hr/instructors': 'المدربون',
  '/dashboard/hr/applications': 'طلبات الانضمام',
  '/dashboard/hr/departments': 'الإدارات والأدوار',
  '/dashboard/hr/onboarding': 'التأهيل والانضمام',
  '/dashboard/hr/tasks': 'مهام الموارد البشرية',
  '/dashboard/hr/documents': 'ملفات الموارد البشرية',
}

// ---------------------------------------------------------------------------
// Sidebar component
// ---------------------------------------------------------------------------

/** A menu entry is the current page on its own href or on any alias (the href of a merged duplicate of the same page). */
function isNavItemActive(pathname: string, item: SidebarNavItem): boolean {
  return isSidebarItemActive(pathname, item.href) || (item.aliases ?? []).some((alias) => isSidebarItemActive(pathname, alias))
}

function Sidebar({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { user, logout } = useAuth()
  const location = useLocation()
  const sidebarName = getUserDisplayName(user)
  const sidebarSubtitle = getUserSidebarSubtitle(user)
  const showRoleBadge = Boolean(user?.role != null && String(user.role).trim() !== '')
  const [sidebarQuery, setSidebarQuery] = useState('')

  const { canCreate } = useFinancialRequestContext()

  // Sidebar visibility derives from the backend manifest; the sidebar module
  // itself stays a navigation catalog of labels, icons and hrefs.
  const { pages: accessPages, status: accessStatus, refresh: refreshAccess } = usePageAccess()

  const groups: SidebarNavGroup[] = useMemo((): SidebarNavGroup[] => {
    const base = getSidebarByRole(user?.role, {
      hasEnglishCourses: Boolean(user?.has_english_courses),
      // false only when the server says every program this instructor teaches is a workshop; undefined (older payload) keeps «الحضور»
      hasAttendanceCourses: user?.has_attendance_courses,
      hasEnrolledCourses: Boolean(user?.has_enrolled_courses),
      departmentName: user?.department_name || user?.department,
      departmentSlug: (user as { department_slug?: string | null })?.department_slug,
      specializedRole: (user as { specialized_role?: string | null })?.specialized_role,
      impactPointsBalance: user?.impact_points_balance,
      isAmbassador: Boolean(user?.is_ambassador),
    })

    // «التشغيل والتقارير» — مجموعة مشتركة بارزة (غير مطوية) لكل أدوار الفريق:
    // لوحة التشغيل المرئية للجميع، تقارير الاجتماعات، تقرير الإثنين، ونقاط الأثر.
    const OPS_HIDDEN_ROLES = new Set(['student', 'partner'])
    const role = String(user?.role ?? '')
    const withOps = (list: SidebarNavGroup[]): SidebarNavGroup[] => {
      if (OPS_HIDDEN_ROLES.has(role) || !role) return list
      const opsGroup: SidebarNavGroup = {
        title: 'التشغيل والتقارير',
        // Shared: a page the role's own sections already list (the board in «المهام والعمليات») shows there, not here.
        shared: true,
        items: [
          { label: 'لوحة التشغيل', href: '/dashboard/operations/board', icon: KanbanSquare },
          { label: 'تقارير الاجتماعات', href: '/dashboard/operations/meeting-reports', icon: ClipboardCheck },
          { label: 'التقارير الأسبوعية', href: '/dashboard/operations/weekly-reports', icon: CalendarRange },
          { label: 'نقاط الأثر', href: '/dashboard/operations/impact-points', icon: Sparkles },
        ],
      }
      return [...(list[0] ? [list[0]] : []), opsGroup, ...list.slice(1)]
    }

    // Backend is the single source of truth for who may submit financial requests.
    // Inject the department link only when the backend says can_create=true AND
    // the role's own sidebar doesn't already include that specific route
    // (department_manager's sidebar already has it at /dashboard/department/financial-requests).
    const hasDeptFinanceLink = base.some((g) =>
      g.items.some((i) => i.href === '/dashboard/department/financial-requests'),
    )

    if (canCreate && !hasDeptFinanceLink) {
      const leaderGroup: SidebarNavGroup = {
        title: 'الإدارة المالية',
        shared: true,
        items: [{ label: 'الطلبات المالية', href: '/dashboard/department/financial-requests', icon: Wallet }],
      }
      return withOps([
        ...(base[0] ? [base[0]] : []),
        leaderGroup,
        ...base.slice(1),
      ])
    }

    return withOps(base)
  }, [user?.role, canCreate, user?.has_english_courses, user?.has_attendance_courses, user?.is_ambassador])

  // One decision for the menu and the route guard: the backend manifest. While it is loading
  // nothing is shown (a static menu could flash pages the user may not have), and if it fails
  // the menu fails closed. Pages the manifest allows but the role's static menu does not list
  // are added; nothing here looks at a role name.
  const resolvedNav = useMemo(
    () => resolveSidebarNavigation({ groups, pages: accessPages, status: accessStatus, permissions: user?.permissions }),
    [groups, accessPages, accessStatus, user?.permissions],
  )
  // The account's own saved order (server decides eligibility), applied inside each group after access and dedupe.
  const sidebarOrder = useSidebarOrder(user?.id, accessPages)
  const accessibleGroups = useMemo(
    () => applySidebarOrder(resolvedNav.groups, sidebarOrder.order),
    [resolvedNav.groups, sidebarOrder.order],
  )
  // Something to move: at least one section with two or more pages that have a stable id.
  const hasMovableSidebarItems = accessibleGroups.some((g) => g.items.filter((i) => i.id).length >= 2)
  const canOrderSidebar = sidebarOrder.eligible && resolvedNav.state === 'ready' && hasMovableSidebarItems
  // Order mode belongs to the account that opened it. It ends as soon as ordering stops being possible (eligibility or
  // access changed) or another account signs in, and does not come back by itself. Adjusted during render, like the
  // expanded-groups state below, so a stale editor never paints.
  const orderUserKey = user?.id == null ? null : String(user.id)
  const [orderModeFor, setOrderModeFor] = useState<string | null>(null)
  if (orderModeFor !== null && (!canOrderSidebar || orderModeFor !== orderUserKey)) setOrderModeFor(null)
  const orderMode = orderModeFor !== null && orderModeFor === orderUserKey && canOrderSidebar
  const setOrderMode = (on: boolean) => setOrderModeFor(on ? orderUserKey : null)
  // Leaving order mode («إلغاء», or «حفظ الترتيب» which closes it) gives keyboard focus back to the «ترتيب القائمة» button,
  // which only exists again after the nav re-renders: the close sets a pending flag, a layout effect consumes it.
  const orderButtonRef = useRef<HTMLButtonElement>(null)
  const focusOrderButtonPending = useRef(false)
  const closeOrderMode = () => {
    focusOrderButtonPending.current = true
    setOrderMode(false)
  }
  useLayoutEffect(() => {
    if (orderMode || !focusOrderButtonPending.current) return
    focusOrderButtonPending.current = false
    orderButtonRef.current?.focus()
  }, [orderMode])

  const showSidebarSearch = isAdminSidebarSearchRole(user?.role)

  const filteredGroups = useMemo(
    () => filterSidebarGroups(accessibleGroups, sidebarQuery),
    [accessibleGroups, sidebarQuery],
  )

  const sidebarSearching = sidebarQuery.trim().length > 0
  const navGroups = sidebarSearching ? filteredGroups : accessibleGroups

  const sidebarStorageKey = `emc_sidebar_collapsed_${normalizeRole(user?.role ?? null) ?? 'guest'}`

  const [collapsibleExpanded, setCollapsibleExpanded] = useState<Record<string, boolean>>(() => {
    try {
      const stored = localStorage.getItem(sidebarStorageKey)
      return stored ? (JSON.parse(stored) as Record<string, boolean>) : {}
    } catch {
      return {}
    }
  })

  // Clear the filter on navigation and auto-expand the collapsible group owning the
  // active route. Adjusted during render (react.dev "adjusting state when a prop
  // changes") so the sidebar never paints with the previous route's search text or a
  // collapsed group; `null` seeds it so the mount pass expands the landing route too.
  //
  // Keyed on the pathname and a STRING signature of the resolved menu (hrefs + aliases), not on object identity: the
  // resolved groups are rebuilt whenever the manifest or the saved order changes, and a fresh array every render must
  // never retrigger this adjustment.
  const navSignature = accessibleGroups
    .map((g) => `${g.title ?? ''}:${g.items.map((i) => [i.href, ...(i.aliases ?? [])].join(',')).join(';')}`)
    .join('|')
  const [seenNav, setSeenNav] = useState<{ pathname: string; signature: string } | null>(null)
  if (seenNav === null || seenNav.pathname !== location.pathname || seenNav.signature !== navSignature) {
    if (seenNav !== null && seenNav.pathname !== location.pathname) setSidebarQuery('')

    const updates: Record<string, boolean> = {}
    for (const group of accessibleGroups) {
      if (!group.collapsible || !group.title) continue
      const hasActiveChild = group.items.some((item) => isNavItemActive(location.pathname, item))
      if (hasActiveChild && collapsibleExpanded[group.title] !== true) updates[group.title] = true
    }

    setSeenNav({ pathname: location.pathname, signature: navSignature })
    if (Object.keys(updates).length > 0) {
      setCollapsibleExpanded((prev) => ({ ...prev, ...updates }))
    }
  }

  function collapsibleSectionOpen(title?: string, collapsible?: boolean, defaultOpen = true) {
    if (!collapsible || !title) return true
    return collapsibleExpanded[title] ?? defaultOpen
  }

  function toggleCollapsibleSection(title?: string, defaultOpen = true) {
    if (!title) return
    setCollapsibleExpanded((prev) => {
      const next = { ...prev, [title]: !(prev[title] ?? defaultOpen) }
      try { localStorage.setItem(sidebarStorageKey, JSON.stringify(next)) } catch { /* ignore */ }
      return next
    })
  }

  function isActive(item: SidebarNavItem) {
    return isNavItemActive(location.pathname, item)
  }

  // Nudge the active link into view on route change — e.g. navigating via the
  // topbar/command palette rather than the sidebar itself. `nearest` is a
  // no-op when the item is already visible, so this never fights the user's
  // own scroll position or jumps the sidebar back to the top.
  const activeItemRef = useRef<HTMLAnchorElement | null>(null)
  useEffect(() => {
    activeItemRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [location.pathname])

  return (
    <>
      {/* Mobile backdrop */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[39] bg-black/50 lg:hidden"
            onClick={onClose}
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      {/* Sidebar panel premium gradient + inset highlights + ambient glow */}
      <aside
        dir="rtl"
        className={[
          'fixed inset-y-0 right-0 z-sidebar flex w-[252px] flex-col overflow-hidden',
          'bg-gradient-to-b from-[#1A2A3D] via-deepBlue to-[#0F1B2A]',
          'border-l border-white/[0.06] shadow-[inset_1px_0_0_rgba(255,255,255,0.05)]',
          'transition-transform duration-300 ease-emc-out',
          isOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0',
        ].join(' ')}
      >
        {/* Ambient orbs */}
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 right-0 h-48 w-48 rounded-full bg-customBlue/[0.08] blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute bottom-0 left-0 h-48 w-48 rounded-full bg-customOrange/[0.06] blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-emc-dots bg-dots-16 opacity-[0.04]"
        />

        {/* ── Logo ── */}
        <div className="relative flex h-16 shrink-0 items-center justify-between border-b border-white/[0.08] px-5">
          <Link to="/" className="flex items-center gap-2">
            <img src="/brand/logos/logo_full_white.png" alt="EMC Educational Mastar Central" className="h-9 w-auto" width={160} height={36} loading="eager" fetchPriority="high" />
          </Link>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق القائمة"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/60 transition hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X size={18} />
          </button>
        </div>

        {showSidebarSearch && !orderMode ?
          <div className="relative shrink-0 border-b border-white/[0.08] px-3 py-2.5 font-[Cairo,Tajawal,sans-serif]">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40"
              aria-hidden
            />
            <input
              type="search"
              value={sidebarQuery}
              onChange={(e) => setSidebarQuery(e.target.value)}
              placeholder="بحث في القائمة..."
              aria-label="بحث في قائمة لوحة التحكم"
              className="h-9 w-full rounded-xl border border-white/10 bg-white/[0.06] pe-8 ps-9 text-[12px] font-bold text-white outline-none transition placeholder:text-white/35 focus:border-customBlue/40 focus:bg-white/[0.09] focus:ring-1 focus:ring-customBlue/30"
            />
            {sidebarQuery ?
              <button
                type="button"
                aria-label="مسح البحث"
                onClick={() => setSidebarQuery('')}
                className="absolute end-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-white/45 transition hover:bg-white/10 hover:text-white"
              >
                <X size={14} />
              </button>
            : null}
          </div>
        : null}

        {/* ── Navigation (or «ترتيب القائمة» in its place) ── */}
        {orderMode ?
          <SidebarOrderEditor
            groups={accessibleGroups}
            onSave={sidebarOrder.save}
            onRestore={sidebarOrder.reset}
            onClose={closeOrderMode}
          />
        : <nav className="relative flex-1 overflow-y-auto emc-scroll px-3 py-4" aria-label="قائمة لوحة التحكم" aria-busy={resolvedNav.state === 'loading'}>
          {resolvedNav.state === 'loading' ?
            <div className="space-y-2.5 px-1" role="status" aria-label="جارٍ تحميل القائمة">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-9 animate-pulse rounded-xl bg-white/[0.07]" />
              ))}
            </div>
          : null}
          {resolvedNav.state === 'error' ?
            <div role="alert" className="mb-3 rounded-xl border border-customOrange/30 bg-customOrange/10 p-3 text-[12px] font-semibold leading-relaxed text-white/85">
              تعذّر تحميل صلاحيات القائمة، لذلك أُخفيت عناصرها مؤقتًا.
              <button type="button" onClick={() => void refreshAccess()} className="mt-2 block rounded-lg bg-white/10 px-3 py-1.5 text-[12px] font-black text-white transition hover:bg-white/20">
                إعادة المحاولة
              </button>
            </div>
          : null}
          {sidebarSearching && navGroups.length === 0 ?
            <p className="px-2 py-8 text-center text-[12px] font-semibold text-white/45">لا توجد نتائج</p>
          : navGroups.map((group, gi) => {
            const open = sidebarSearching ? true : collapsibleSectionOpen(group.title, group.collapsible, group.defaultOpen)

            return (
            <div key={gi} className={gi > 0 ? 'mt-4' : ''}>
              {group.collapsible && group.title ?
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => toggleCollapsibleSection(group.title, group.defaultOpen)}
                  className="group/cap mb-1 flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs font-bold text-white/60 transition hover:bg-white/[0.06] hover:text-white"
                >
                  <span className="flex-1 text-right text-xs font-bold text-white/70">{group.title}</span>
                  <ChevronDown
                    size={14}
                    className={`shrink-0 text-customOrange/90 transition-transform duration-200 ${open ? 'rotate-180' : 'rotate-0'}`}
                    aria-hidden
                  />
                </button>
              : group.title ?
                <p className="mb-1 px-3 text-xs font-bold text-white/50 tracking-wide">
                  {group.title}
                </p>
              : null}
              {open ?
                <ul className="space-y-0.5">
                  {group.items.map((item) => {
                    const active = isActive(item)
                    return (
                      <li key={item.href}>
                        <Link
                          ref={active ? activeItemRef : undefined}
                          to={item.href}
                          aria-current={active ? 'page' : undefined}
                          className={[
                            'group relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition-all duration-200 ease-emc-out',
                            active
                              ? 'bg-gradient-to-l from-customBlue to-[#1e7dab] text-white shadow-[0_8px_22px_-10px_rgba(0,119,182,0.7),inset_0_1px_0_rgba(255,255,255,0.18)]'
                              : 'text-white/75 hover:bg-white/[0.07] hover:text-white',
                          ].join(' ')}
                        >
                          {active ?
                            <span className="absolute inset-y-2 -right-3 w-1 rounded-full bg-customOrange shadow-[0_0_12px_rgba(242,140,0,0.7)]" />
                          : null}
                          <item.icon
                            size={16}
                            className={active ? 'text-white shrink-0' : 'text-white/60 shrink-0 transition group-hover:text-white'}
                          />
                          <span className="flex-1 truncate">{item.label}</span>
                          {!active ?
                            <ChevronLeft size={13} className="text-white/25 shrink-0 transition group-hover:text-white/50" />
                          : null}
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              : null}
            </div>
            )
          })}
        </nav>}

        {canOrderSidebar && !orderMode ?
          <div className="relative shrink-0 border-t border-white/[0.08] px-2.5 pt-2">
            <button
              ref={orderButtonRef}
              type="button"
              onClick={() => { setSidebarQuery(''); setOrderMode(true) }}
              className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg px-3 text-[12px] font-bold text-white/60 transition hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customOrange/70"
            >
              <ArrowUpDown size={14} aria-hidden />
              ترتيب القائمة
            </button>
          </div>
        : null}

        {/* ── User card at bottom ── */}
        <div className="relative shrink-0 border-t border-white/[0.08] p-2.5">
          <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.06] px-3 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-sm">
            <UserAvatar
              user={user}
              className="h-8 w-8 shrink-0 rounded-full bg-gradient-to-br from-customBlue to-[#0E5A8A] text-[10px] leading-none text-white ring-2 ring-white/10 font-latin"
              textClassName="text-[10px] font-black text-white font-latin"
            />
            <div className="min-w-0 flex-1 text-right">
              <p className="truncate text-sm font-bold text-white">{sidebarName}</p>
              <p className="truncate text-xs leading-snug text-white/55 font-latin">
                {sidebarSubtitle !== '' ? sidebarSubtitle : '\u2014'}
              </p>
              {showRoleBadge ?
                <span className="mt-1 inline-block max-w-full truncate rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-bold text-customOrange ring-1 ring-white/10 font-latin">
                  {getUserRoleLabel(user)}
                </span>
              : null}
            </div>
            <button
              type="button"
              onClick={logout}
              aria-label="تسجيل الخروج"
              title="تسجيل الخروج"
              className="shrink-0 rounded-lg p-1.5 text-white/45 transition hover:bg-white/10 hover:text-rose-400"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
    </>
  )
}

// ---------------------------------------------------------------------------
// Topbar component
// ---------------------------------------------------------------------------

function Topbar({
  onMenuClick,
  onOpenSearch,
  unread,
  onOpenNotifications,
  whatsNewUnread,
  onOpenWhatsNew,
}: {
  onMenuClick: () => void
  onOpenSearch: () => void
  unread: number
  onOpenNotifications: () => void
  whatsNewUnread: number
  onOpenWhatsNew: () => void
}) {
  const { user, logout } = useAuth()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  const pageTitle =
    pageTitles[location.pathname] ??
    Object.entries(pageTitles)
      .filter(([path]) => location.pathname.startsWith(path + '/') || location.pathname === path)
      .sort((a, b) => b[0].length - a[0].length)[0]?.[1] ??
    'لوحة التحكم'

  const displayName = getUserDisplayName(user)
  const roleLabel = getUserRoleLabel(user)

  // Close the account menu on navigation — adjusted during render so the new page
  // never paints with the previous page's menu still open.
  const [seenPath, setSeenPath] = useState(location.pathname)
  if (seenPath !== location.pathname) {
    setSeenPath(location.pathname)
    setMenuOpen(false)
  }

  return (
    <header
      dir="rtl"
      className="fixed right-0 top-0 z-header isolate flex h-16 w-full items-center gap-2 sm:gap-4 border-b border-[hsl(var(--border))] bg-[hsl(var(--background))]/95 px-3 sm:px-4 shadow-sm backdrop-blur-2xl lg:sticky lg:col-start-1 lg:row-start-1"
    >
      <button
        type="button"
        onClick={onMenuClick}
        aria-label="فتح القائمة"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-transparent text-deepBlue/65 transition hover:border-deepBlue/10 hover:bg-deepBlue/[0.04] hover:text-deepBlue lg:hidden"
      >
        <Menu size={20} />
      </button>

      <div className="flex min-w-0 flex-1 items-center gap-4">
        <h1 className="line-clamp-2 min-w-0 break-words text-[13px] font-black leading-snug tracking-tight text-deepBlue font-display sm:text-base sm:leading-normal">{pageTitle}</h1>
        {/* زر لوحة التشغيل: بارز وسط الشريط لكل الأدوار — نافذة الفريق الواحدة على المهام */}
        <Link
          to="/dashboard/operations/board"
          className="mx-auto hidden h-9 shrink-0 items-center gap-1.5 rounded-xl bg-customOrange px-3 text-[11px] font-extrabold text-white transition hover:bg-ember sm:inline-flex sm:gap-2 sm:px-4 sm:text-xs"
        >
          <KanbanSquare size={15} aria-hidden />
          لوحة التشغيل
        </Link>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="بحث عام"
          className="group flex h-9 items-center gap-2 rounded-xl border border-deepBlue/[0.08] bg-[#F6F8FB] px-3 text-xs font-black text-deepBlue/60 transition-all duration-200 ease-emc-out hover:-translate-y-px hover:border-customBlue/30 hover:bg-white hover:text-deepBlue hover:shadow-emc-xs"
        >
          <Search size={16} className="text-customBlue transition group-hover:scale-110" />
          <span className="hidden sm:inline">بحث سريع</span>
          <kbd className="hidden rounded-md bg-white px-1.5 py-0.5 text-[10px] font-black text-deepBlue/45 ring-1 ring-deepBlue/[0.08] font-latin md:inline">
            Ctrl K
          </kbd>
        </button>

        {/* What's New button */}
        <button
          type="button"
          onClick={onOpenWhatsNew}
          aria-label="ما الجديد؟"
          className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-deepBlue/[0.08] bg-[#F6F8FB] text-deepBlue/65 transition hover:border-customBlue/30 hover:bg-white hover:text-customBlue"
        >
          <Megaphone size={17} />
          {whatsNewUnread > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-customBlue px-0.5 text-[9px] font-black text-white">
              {whatsNewUnread > 9 ? '9+' : whatsNewUnread}
            </span>
          )}
        </button>

        <NotificationBell unread={unread} onClick={onOpenNotifications} />

        <div className="relative shrink-0" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className={[
              'flex max-w-[min(100vw-10rem,17rem)] items-center gap-2 rounded-2xl border border-deepBlue/[0.08] bg-[#F6F8FB] py-1.5 ps-2 pe-2.5 sm:pe-3',
              'text-deepBlue transition hover:border-customBlue/25 hover:bg-white hover:shadow-emc-xs',
              menuOpen ? 'border-customBlue/30 bg-white shadow-emc-xs' : '',
            ].join(' ')}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            aria-label="قائمة المستخدم"
          >
            <UserAvatar
              user={user}
              className="h-9 w-9 shrink-0 rounded-full bg-gradient-to-br from-customBlue to-[#0E5A8A] text-[11px] leading-none text-white shadow-[0_6px_14px_-4px_rgba(0,119,182,0.55)] ring-2 ring-white font-latin"
              textClassName="text-[11px] font-black text-white font-latin"
            />
            <div className="min-w-0 flex-1 text-right max-sm:hidden">
              <p className="truncate text-[13px] font-black leading-tight tracking-tight text-deepBlue">{displayName}</p>
              {roleLabel ?
                <p className="truncate text-[11px] font-bold text-deepBlue/48 font-latin">{roleLabel}</p>
              : null}
            </div>
            <ChevronDown
              aria-hidden
              className={`size-4 shrink-0 text-deepBlue/40 transition-transform ${menuOpen ? 'rotate-180' : ''}`}
              strokeWidth={2.25}
            />
          </button>

          {menuOpen ?
            <DropdownPortal
              open={menuOpen}
              anchorRef={menuRef}
              onClose={() => setMenuOpen(false)}
              align="end"
              offset={6}
              className="min-w-[15.5rem] rounded-2xl border border-deepBlue/[0.08] bg-white py-2 shadow-[0_14px_40px_-14px_rgba(15,42,67,0.22)] ring-1 ring-deepBlue/[0.04]"
            >
              <div dir="rtl" role="menu" aria-label="خيارات المستخدم">
                <Link
                  to="/dashboard/profile"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-3 px-4 py-2.5 text-sm font-bold text-deepBlue transition hover:bg-deepBlue/[0.04]"
                >
                  <User className="size-[17px] shrink-0 text-customBlue opacity-90" aria-hidden />
                  الملف الشخصي
                </Link>
                {user?.is_ambassador ?
                  <Link
                    to="/dashboard/ambassador/profile"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-3 px-4 py-2.5 text-sm font-bold text-deepBlue transition hover:bg-deepBlue/[0.04]"
                  >
                    <Star className="size-[17px] shrink-0 text-customBlue opacity-90" aria-hidden />
                    ملف السفير
                  </Link>
                : null}
                <Link
                  to="/dashboard/settings"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-3 px-4 py-2.5 text-sm font-bold text-deepBlue transition hover:bg-deepBlue/[0.04]"
                >
                  <Settings className="size-[17px] shrink-0 text-customBlue opacity-90" aria-hidden />
                  الإعدادات
                </Link>
                {!isStandalone() && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      void promptInstallApp()
                    }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-right text-sm font-bold text-deepBlue transition hover:bg-deepBlue/[0.04]"
                  >
                    <Download className="size-[17px] shrink-0 text-customOrange" aria-hidden />
                    تثبيت التطبيق على الجهاز
                  </button>
                )}
                <div className="my-2 h-px bg-deepBlue/[0.06]" role="presentation" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    logout()
                  }}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-right text-sm font-black text-rose-600 transition hover:bg-rose-50"
                >
                  <LogOut className="size-[17px] shrink-0 opacity-90" aria-hidden />
                  تسجيل الخروج
                </button>
              </div>
            </DropdownPortal>
          : null}
        </div>
      </div>
    </header>
  )
}

// ---------------------------------------------------------------------------
// DashboardLayout
// ---------------------------------------------------------------------------

export default function DashboardLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [whatsNewOpen, setWhatsNewOpen] = useState(false)
  const [whatsNewUnread, setWhatsNewUnread] = useState(0)
  const [notifications, setNotifications] = useState<PlatformNotification[]>([])
  const location = useLocation()
  const { user: currentUser } = useAuth()
  const musaedEligible = useMusaedEligibility()
  const onAiPage = location.pathname === '/ai' || location.pathname.startsWith('/ai/')

  const refreshNotifications = useCallback(() => {
    void fetchNotifications().then((n) => setNotifications(n))
  }, [])

  // Realtime (Ticket 8 completion pass) — when configured, new notifications
  // prepend instantly instead of waiting for the 90s poll below, which
  // remains as the graceful fallback when realtime is unavailable or the
  // socket drops. Duplicate-safe: a broadcast that arrives for an id
  // already in state (e.g. the REST poll won the race) is ignored.
  useEffect(() => {
    if (!currentUser?.id) return

    const unsubscribe = subscribeToUserNotifications(currentUser.id, (payload) => {
      setNotifications((prev) => {
        if (prev.some((n) => n.id === payload.id)) return prev
        return [
          {
            id: payload.id,
            type: payload.type as PlatformNotification['type'],
            title: payload.title,
            body: payload.message,
            message: payload.message,
            is_read: false,
            read_at: null,
            created_at: payload.created_at ?? new Date().toISOString(),
            action_url: payload.action_url,
            meta_url: payload.meta_url,
            pinned: payload.pinned,
            archived_at: null,
          },
          ...prev,
        ]
      })
    })

    return unsubscribe
  }, [currentUser?.id])

  // Close the mobile sidebar on navigation — adjusted during render so the new page
  // never paints with the previous page's drawer still open.
  const [seenPath, setSeenPath] = useState(location.pathname)
  if (seenPath !== location.pathname) {
    setSeenPath(location.pathname)
    setSidebarOpen(false)
  }

  useEffect(() => {
    refreshNotifications()
  }, [refreshNotifications])

  useEffect(() => {
    function onNotifRefresh() {
      refreshNotifications()
    }
    window.addEventListener(NOTIFICATIONS_REFRESH_EVENT, onNotifRefresh)
    return () => window.removeEventListener(NOTIFICATIONS_REFRESH_EVENT, onNotifRefresh)
  }, [refreshNotifications])

  useEffect(() => {
    const id = setInterval(refreshNotifications, 90_000)
    return () => clearInterval(id)
  }, [refreshNotifications])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const unread = notifications.filter((n) => !n.is_read).length

  async function handleMarkRead(id: number) {
    const stamp = new Date().toISOString()
    setNotifications((prev) =>
      prev.map((x) =>
        x.id === id ? { ...x, is_read: true, read_at: x.read_at ?? stamp } : x,
      ),
    )
    await markNotificationRead(id)
  }

  async function handleMarkAll() {
    const stamp = new Date().toISOString()
    setNotifications((prev) =>
      prev.map((x) => ({ ...x, is_read: true, read_at: x.read_at ?? stamp })),
    )
    await markAllNotificationsRead()
    infoToast('تم تعيين جميع الإشعارات كمقروءة')
  }

  return (
    <FinancialRequestProvider>
    <StudentDashboardProvider>
    <ProgramJoinProvider>
    {/* `--emc-fab-dock`: the bottom band reserved on a phone (< sm) for the two floating buttons (assistant + impact spark), safe
        area included; 0 from sm up. Page content pads by it and page action bars sit above it, so nothing rests under the buttons. */}
    <div className="emc-shell min-h-[100dvh] overflow-x-hidden bg-[hsl(var(--background))] text-[hsl(var(--foreground))] [--emc-fab-dock:calc(4.25rem+env(safe-area-inset-bottom,0px))] sm:[--emc-fab-dock:0px]">
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_252px] h-full" dir="ltr">
        
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      
      <main className="col-start-1 row-start-1 min-w-0 pt-16 lg:pt-0" dir="rtl" id="dashboard-main-content" tabIndex={-1}>
      <Topbar
        onMenuClick={() => setSidebarOpen(true)}
        onOpenSearch={() => setPaletteOpen(true)}
        unread={unread}
        onOpenNotifications={() => {
          setDrawerOpen(true)
          refreshNotifications()
        }}
        whatsNewUnread={whatsNewUnread}
        onOpenWhatsNew={() => setWhatsNewOpen(true)}
      />

      <CommandPalette
        open={paletteOpen}
        onOpen={() => setPaletteOpen(true)}
        onClose={() => setPaletteOpen(false)}
      />
      <NotificationDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        items={notifications}
        onMarkRead={(id) => void handleMarkRead(id)}
        onMarkAll={() => void handleMarkAll()}
      />

      <WhatsNewDrawer
        open={whatsNewOpen}
        onClose={() => setWhatsNewOpen(false)}
        onUnreadChange={setWhatsNewUnread}
      />

      <WhatsNewPopup
        onOpen={() => setWhatsNewOpen(true)}
        onUnreadChange={setWhatsNewUnread}
      />

      {/* One assistant per screen: an eligible staff session gets «مساعد» (never on /ai itself, where the old assistant
          is the page); everyone else keeps the /ai button exactly as before. */}
      {musaedEligible ? (
        !onAiPage && (
          <Suspense fallback={null}>
            <MusaedAssistant />
          </Suspense>
        )
      ) : (
        <Link
          to="/ai"
          aria-label="المساعد الذكي"
          className="group fixed bottom-[calc(env(safe-area-inset-bottom,0px)+0.625rem)] left-3 z-30 flex h-12 w-12 items-center justify-center rounded-2xl sm:bottom-6 sm:left-6 sm:h-14 sm:w-14 bg-gradient-to-br from-deepBlue via-[#1A3A52] to-customBlue text-white shadow-[0_18px_44px_-10px_rgba(6,24,44,0.55),0_0_0_1px_rgba(0,119,182,0.25)] ring-4 ring-white transition-all duration-300 ease-emc-out hover:scale-[1.05] hover:shadow-[0_22px_52px_-10px_rgba(0,119,182,0.6),0_0_0_1px_rgba(0,119,182,0.35)]"
        >
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-2xl bg-gradient-to-br from-customBlue/20 to-transparent opacity-0 transition group-hover:opacity-100"
          />
          <span
            aria-hidden
            className="pointer-events-none absolute -inset-1 rounded-2xl bg-customBlue/30 blur-xl opacity-0 transition group-hover:opacity-60"
          />
          <Bot size={26} className="relative" />
        </Link>
      )}
      {/* phones: an opaque dock behind the floating buttons, so the page scrolls under the dock, never under a button */}
      <div aria-hidden data-testid="fab-dock" className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-[var(--emc-fab-dock)] border-t border-slate-200/80 bg-white/95 backdrop-blur sm:hidden" />

        <div className="px-3.5 py-4 pb-[calc(var(--emc-fab-dock)+1.5rem)] sm:px-6 sm:py-6 md:p-7 lg:p-8">
          <ImpersonationBanner />
          <Outlet />
          {/* «ومضة الأثر» — لأدوار الفريق التي يعنيها نظام النقاط */}
          {!OPS_SPARK_HIDDEN_ROLES.has(String(currentUser?.role ?? '')) && <ImpactSparkWidget />}
        </div>
      </main>
      </div>
    </div>
    </ProgramJoinProvider>
    </StudentDashboardProvider>
    </FinancialRequestProvider>
  )
}
