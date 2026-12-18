import type { ElementType } from 'react'
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookMarked,
  BookOpen,
  Bot,
  Briefcase,
  Building2,
  Calendar,
  CalendarDays,
  CalendarRange,
  ClipboardCheck,
  Scale,
  ClipboardList,
  Code2,
  Cpu,
  Crown,
  FileBarChart,
  FileText,
  FolderLock,
  FolderOpen,
  FolderTree,
  GraduationCap,
  HeartHandshake,
  Inbox,
  KanbanSquare,
  LayoutDashboard,
  Layers,
  Mail,
  MailX,
  Megaphone,
  Share2,
  Percent,
  PieChart,
  Plug2,
  Receipt,
  Rocket,
  ScrollText,
  Settings,
  ShieldAlert,
  KeyRound,
  ShieldCheck,
  ShieldQuestion,
  SlidersHorizontal,
  Sparkles,
  Star,
  TrendingUp,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  Wallet,
  Webhook as WebhookIcon,
  Presentation,
} from 'lucide-react'
import { normalizeRole } from '@/utils/dashboardAccess'
import { ASSIGNEE_WORKSPACE_EXCLUDED_ROLES, ASSIGNEE_WORKSPACE_LABEL, ASSIGNEE_WORKSPACE_PATH } from '@/utils/assigneeWorkspace'
import { isHidden } from '@/lib/featureFlags'

export type SidebarNavItem = {
  label: string
  href: string
  icon: ElementType
  /** Stable page id (see utils/sidebarPageIds), set by resolveSidebarNavigation. Null/absent: never merged or reordered. */
  id?: string
  /** Hrefs of dropped duplicate entries of the same page: the item is also active on these URLs. */
  aliases?: string[]
}
export type SidebarNavGroup = {
  title?: string
  items: SidebarNavItem[]
  /**
   * A block added to many menus (tickets, «التواصل والمعرفة», «الحساب», «مركز الموارد», learner blocks, «السفراء», and the
   * layout's «التشغيل والتقارير» / «الإدارة المالية»). When a page is listed twice, the copy in a non-shared section wins,
   * so a shared group only shows pages the user's own sections do not list.
   */
  shared?: boolean
  /** When true, renders a collapsible section (RTL). Default expanded. */
  collapsible?: boolean
  /** Controls initial state when no localStorage value is stored. Defaults to true (open). */
  defaultOpen?: boolean
}

export const exactMatchSidebarRoutes = new Set([
  '/dashboard',
  '/dashboard/student',
  '/dashboard/instructor',
  '/dashboard/admin',
  '/dashboard/partner',
  '/dashboard/executive',
  '/dashboard/finance',
  '/dashboard/quality',
  '/dashboard/hr',
  '/dashboard/hr/volunteer-points-approval',
  '/dashboard/marketing/materials',
  '/dashboard/support',
  '/dashboard/volunteer',
  '/dashboard/department',
  '/dashboard/department/permissions',
  '/dashboard/department/structure',
  '/dashboard/super-admin',
  '/dashboard/super-admin/audit-logs',
  '/dashboard/super-admin/crud/permissions',
  '/dashboard/super-admin/access-control',
  '/dashboard/super-admin/product-updates',
  '/dashboard/admin/operations',
  // «مهامي ومسؤولياتي» is a sibling entry of «إدارة المهام», not one of its tabs.
  '/dashboard/admin/tasks/my',
  '/dashboard/tech-admin',
  '/dashboard/programs-manager',
  '/dashboard/operations-manager',
  '/dashboard/partnerships-manager',
  '/dashboard/community-manager',
  '/dashboard/section-lead',
  '/dashboard/learning',
  '/dashboard/members',
  // Student-prefixed top-level routes
  '/dashboard/student/certificates',
  '/dashboard/student/orders',
  '/dashboard/student/payment-success',
  '/dashboard/student/notifications',
  '/dashboard/student/calendar',
  '/dashboard/student/files',
  '/dashboard/student/assistant',
  '/dashboard/student/profile',
])

/**
 * Entries whose href is a path prefix of ANOTHER sidebar entry's href. A prefix match would light both up on
 * the sibling's page (the management entry on «مهامي ومسؤولياتي»), so the sibling's routes are excluded here.
 */
const siblingRoutesOfPrefixEntry: Record<string, string[]> = {
  '/dashboard/admin/tasks': ['/dashboard/admin/tasks/my'],
  // «نظرة عامة» lives under the planner path but has its own entry («التسويق»).
  '/dashboard/marketing/planner': ['/dashboard/marketing/planner/overview'],
}

/**
 * Is the sidebar entry `href` the current page? Exact for the routes in {@link exactMatchSidebarRoutes}; a path
 * prefix (so a section keeps its own sub-pages selected) for the rest, minus the sibling entries above.
 */
export function isSidebarItemActive(rawPathname: string, href: string): boolean {
  // `/dashboard/admin/tasks/` is the same page as `/dashboard/admin/tasks`.
  const pathname = rawPathname.length > 1 ? rawPathname.replace(/\/+$/, '') : rawPathname
  if (exactMatchSidebarRoutes.has(href)) return pathname === href
  const siblings = siblingRoutesOfPrefixEntry[href]
  if (siblings?.some((s) => pathname === s || pathname.startsWith(`${s}/`))) return false

  return pathname.startsWith(href)
}

function membersNavItem(): SidebarNavItem {
  return { label: 'الأعضاء', href: '/dashboard/members', icon: UserCheck }
}

function resourceCenterBlock(opts: { collapsible?: boolean } = {}): SidebarNavGroup[] {
  return [
    {
      title: 'مركز الموارد',
      shared: true,
      ...(opts.collapsible ? { collapsible: true, defaultOpen: false } : {}),
      items: [
        { label: 'مكتبة الدورات', href: '/dashboard/resources/courses', icon: BookMarked },
      ],
    },
  ]
}

function emcTicketsBlock(role: string, opts: { collapsible?: boolean } = {}): SidebarNavGroup[] {
  const isLeader = role === 'tech_admin' || role === 'super_admin' || role === 'admin';

  return [
    {
      title: 'منظومة التذاكر (EMC Tickets)',
      shared: true,
      ...(opts.collapsible ? { collapsible: true, defaultOpen: true } : {}),
      items: [
        { label: 'إدخال تذكرة / مقترح جديد', href: '/dashboard/tickets/new', icon: ShieldQuestion },
        ...(isLeader ? [{ label: 'إدارة تذاكر العمليات', href: '/dashboard/tickets/admin', icon: Building2 }] : []),
        ...(isLeader ? [{ label: 'أعضاء الإدارات', href: '/dashboard/admin/team-members', icon: UserCog }] : []),
        ...(isLeader ? [{ label: 'الوحدات التقنية وأعضاؤها', href: '/dashboard/admin/department-units', icon: Users }] : []),
      ],
    },
  ]
}

function communicationsBlock(role: string, opts: { collapsible?: boolean } = {}): SidebarNavGroup[] {
  return [
    ...emcTicketsBlock(role, { collapsible: opts.collapsible }),
    {
      title: 'التواصل والمعرفة',
      shared: true,
      ...(opts.collapsible ? { collapsible: true, defaultOpen: false } : {}),
      items: [
        { label: 'صالة الاجتماعات', href: '/dashboard/department/meeting-lounge', icon: Presentation },
        { label: 'الإشعارات', href: '/dashboard/notifications', icon: Bell },
        { label: 'تفضيلات الإشعارات', href: '/dashboard/settings/notifications', icon: SlidersHorizontal },
        { label: 'التقويم', href: '/calendar', icon: CalendarDays },
        { label: 'الملفات', href: '/documents', icon: FolderOpen },
        { label: 'المساعد الذكي', href: '/ai', icon: Bot },
      ],
    },
    {
      title: 'الحساب',
      shared: true,
      items: [{ label: 'الملف الشخصي', href: '/dashboard/profile', icon: UserCog }],
    },
  ]
}

function adminSuperAdminSidebar(home = '/dashboard/admin'): SidebarNavGroup[] {
  return [
    // ── 1. الرئيسية ───────────────────────────────────────────────────────────
    {
      items: [{ label: 'لوحة التحكم', href: home, icon: LayoutDashboard }],
    },

    // ── المهام والعمليات ──────────────────────────────────────────────────────
    {
      title: 'المهام والعمليات',
      collapsible: true,
      defaultOpen: true,
      items: [
        { label: 'مهامي ومسؤولياتي', href: '/dashboard/admin/tasks/my', icon: ClipboardList },
        { label: 'مهام واعتماد', href: '/dashboard/hr/tasks', icon: ClipboardCheck },
        { label: 'لوحة الأجايل (Kanban)', href: '/dashboard/operations/board', icon: KanbanSquare },
        { label: 'إدارة المهام', href: '/dashboard/admin/tasks', icon: ClipboardList },
      ],
    },

    // ── 2. التعليم والبرامج ───────────────────────────────────────────────────
    {
      title: 'التعليم والبرامج',
      collapsible: true,
      defaultOpen: true,
      items: [
        { label: 'البرامج والدورات',  href: '/dashboard/admin/programs',                  icon: BookMarked    },
        { label: 'المسارات التعليمية',href: '/dashboard/super-admin/crud/learning-paths', icon: Layers        },
        { label: 'الجلسات',           href: '/dashboard/admin/lms/sessions',              icon: Calendar      },
        { label: 'الحضور',            href: '/dashboard/admin/lms/attendance',            icon: Users         },
        { label: 'الواجبات',          href: '/dashboard/admin/lms/assignments',           icon: ClipboardList },
        { label: 'المواد',            href: '/dashboard/admin/lms/materials',             icon: FolderOpen    },
        { label: 'التقييمات',         href: '/dashboard/admin/lms/evaluations',           icon: FileText      },
        { label: 'التقدّم',           href: '/dashboard/admin/lms/progress',              icon: BarChart3     },
        { label: 'الشهادات',          href: '/dashboard/admin/certificates',              icon: Award         },
        { label: 'الاختبارات',        href: '/dashboard/admin/quizzes',                   icon: ClipboardCheck},
        { label: 'الدروس',            href: '/dashboard/admin/lessons',                   icon: FileText      },
        { label: 'الوحدات التعليمية', href: '/dashboard/admin/modules',                   icon: BookOpen      },
      ],
    },

    // ── المعهد الإنجليزي ──────────────────────────────────────────────────────
    {
      title: 'المعهد الإنجليزي',
      collapsible: true,
      defaultOpen: true,
      items: [
        { label: 'لوحة إدارة المعهد', href: '/dashboard/admin/institute', icon: Building2 },
      ],
    },

    // ── 3. الطلاب والمستخدمون ────────────────────────────────────────────────
    {
      title: 'الطلاب والمستخدمون',
      collapsible: true,
      defaultOpen: true,
      items: [
        { label: 'قائمة الطلاب', href: '/dashboard/students',                      icon: GraduationCap },
        // Hide-before-delete (M2b): «التسجيلات» و«المستخدمون» point at AdminComingSoonPage
        // placeholder routes (/dashboard/registrations, /dashboard/users) — see the orphan
        // list in docs/01-assessment/route-map.md §6.2. Routes stay reachable by URL; links
        // reappear by flipping LEGACY_HIDDEN.comingSoonAdminLinks. Deletion gated later.
        ...(isHidden('comingSoonAdminLinks')
          ? []
          : [
              { label: 'التسجيلات',  href: '/dashboard/registrations', icon: ClipboardList },
              { label: 'المستخدمون', href: '/dashboard/users',         icon: UserCog       },
            ]),
        { label: 'المدرسون',     href: '/dashboard/super-admin/crud/instructors',   icon: UserCheck     },
        { label: 'طلبات انضمام الخبراء', href: '/dashboard/admin/ai/expert-applications', icon: UserPlus },
        { label: 'طلبات انضمام المدربين', href: '/dashboard/admin/trainers/applications', icon: GraduationCap },
        { label: 'طلبات الاحتياج (HR والإدارات)', href: '/dashboard/hr/incoming-requests', icon: Inbox         },
        { label: 'تقديم طلب احتیاج كادر', href: '/dashboard/hr/my-requests', icon: UserPlus },
      ],
    },

    // ── 4. الإدارة المالية ────────────────────────────────────────────────────
    {
      title: 'الإدارة المالية',
      collapsible: true,
      defaultOpen: false,
      items: [
        { label: 'لوحة المالية',     href: '/dashboard/admin/finance',                          icon: Wallet        },
        { label: 'المدفوعات',       href: '/dashboard/admin/finance/payments',                 icon: Receipt       },
        { label: 'الطلبات',         href: '/dashboard/admin/finance/orders',                   icon: ClipboardList },
        { label: 'الفواتير',        href: '/dashboard/admin/finance/invoices',                 icon: FileText      },
        { label: 'المعاملات',       href: '/dashboard/admin/finance/transactions',             icon: BarChart3     },
        { label: 'المدفوعات اليدوية', href: '/dashboard/admin/finance/manual-payments',        icon: ClipboardCheck },
        { label: 'تسوية المدفوعات',  href: '/dashboard/admin/finance/payment-reconciliations',  icon: Scale          },
        { label: 'النقدية والحسابات', href: '/dashboard/admin/finance/accounts',               icon: Wallet        },
        { label: 'سندات المصروفات',    href: '/dashboard/finance/expenses',                   icon: Receipt       },
        { label: 'سندات القبض (الإيرادات)', href: '/dashboard/finance/revenues',                   icon: TrendingUp    },
        { label: 'شجرة الحسابات (CoA)', href: '/dashboard/finance/chart-of-accounts',            icon: FolderTree    },
        { label: 'الكوبونات',          href: '/dashboard/admin/coupons',                         icon: Percent       },
        { label: 'الطلبات المالية الداخلية', href: '/dashboard/admin/finance/financial-requests', icon: FileText  },
        { label: 'صالة الاجتماعات', href: '/dashboard/department/meeting-lounge', icon: Presentation },
        { label: 'طلبات الموارد البشرية', href: '/dashboard/department/hr-requests', icon: Users },
        { label: 'اعتماد البرامج المالية',  href: '/dashboard/finance/program-approvals',       icon: ShieldCheck },
      ],
    },

    // ── 5. الدعم والتواصل ─────────────────────────────────────────────────────
    {
      title: 'الدعم والتذاكر (EMC Tickets)',
      collapsible: true,
      defaultOpen: true,
      items: [

        { label: 'الدعم / التذاكر العامة', href: '/dashboard/admin/support-tickets', icon: ShieldQuestion },
        { label: 'طلبات التطوع',            href: '/dashboard/super-admin/volunteer-requests', icon: HeartHandshake },
        { label: 'الشراكات',                 href: '/dashboard/admin/partners',              icon: Briefcase      },
        { label: 'طلبات الشراكة',           href: '/dashboard/admin/partnership-requests', icon: HeartHandshake },
        { label: 'النماذج',                 href: '/dashboard/admin/forms',                 icon: FileText       },
        { label: 'المتطوعون',               href: '/dashboard/ops/volunteers',               icon: UserCheck      },
      ],
    },

    // ── 6. النظام والإعدادات ─────────────────────────────────────────────────
    {
      title: 'النظام والإعدادات',
      collapsible: true,
      defaultOpen: false,
      items: [
        { label: 'الإعدادات',         href: '/dashboard/settings',                      icon: Settings     },
        { label: 'لوحات الإدارات', href: '/dashboard/tech-admin/department-dashboards', icon: Building2 },
        { label: 'إعدادات الحضور',    href: '/dashboard/super-admin/attendance-settings', icon: ClipboardCheck },
        { label: 'البريد الإلكتروني', href: '/dashboard/super-admin/email-settings',    icon: Mail         },
        { label: 'سجلات البريد',      href: '/dashboard/super-admin/email-logs',        icon: ScrollText   },
        { label: 'الإشعارات',         href: '/dashboard/notifications',                 icon: Bell         },
        { label: 'تفضيلات الإشعارات', href: '/dashboard/settings/notifications',        icon: SlidersHorizontal },
        { label: 'التقويم',           href: '/dashboard/admin/calendar',                icon: CalendarDays },
        { label: 'الملفات',           href: '/documents',                               icon: FolderOpen   },
        { label: 'المساعد الذكي',     href: '/ai',                                      icon: Bot          },
      ],
    },

    ...resourceCenterBlock({ collapsible: true }),

    // ── الحساب ───────────────────────────────────────────────────────────────
    {
      title: 'الحساب',
      shared: true,
      items: [{ label: 'الملف الشخصي', href: '/dashboard/profile', icon: UserCog }],
    },
  ]
}

/** Master navigation for `super_admin` — full platform reach + CRUD anchors. */
function superMasterSidebar(): SidebarNavGroup[] {
  return [
    {
      items: [
        { label: 'نظرة عامة', href: '/dashboard/super-admin', icon: Crown },
        { label: 'مركز المتابعة التنفيذي', href: '/dashboard/executive/command-center', icon: Activity },
        { label: 'لوحات الإدارات', href: '/dashboard/tech-admin/department-dashboards', icon: Building2 },
        { label: 'سجل التغييرات', href: '/dashboard/super-admin/audit-logs', icon: ScrollText },
        { label: 'الطلبات المالية', href: '/dashboard/super-admin/financial-requests', icon: Wallet },
        { label: 'صالة الاجتماعات', href: '/dashboard/department/meeting-lounge', icon: Presentation },
        { label: 'طلبات الموارد البشرية', href: '/dashboard/department/hr-requests', icon: Users },
      ],
    },
    {
      title: 'المهام والعمليات',
      collapsible: true,
      defaultOpen: true,
      items: [
        { label: 'مهامي ومسؤولياتي', href: '/dashboard/admin/tasks/my', icon: ClipboardList },
        { label: 'مهام واعتماد', href: '/dashboard/hr/tasks', icon: ClipboardCheck },
        { label: 'لوحة الأجايل (Kanban)', href: '/dashboard/operations/board', icon: KanbanSquare },
        { label: 'إدارة المهام', href: '/dashboard/admin/tasks', icon: ClipboardList },
      ],
    },
    {
      title: 'متابعة التقارير التشغيلية',
      collapsible: true,
      defaultOpen: true,
      items: [
        { label: 'التقارير الأسبوعية', href: '/dashboard/operations/weekly-reports', icon: FileBarChart },
        { label: 'تقارير الاجتماعات',  href: '/dashboard/operations/meeting-reports', icon: Calendar     },
      ],
    },
    {
      title: 'إدارة الكيانات (CRUD)',
      collapsible: true,
      defaultOpen: true,
      items: [
        { label: 'المستخدمون', href: '/dashboard/super-admin/crud/users', icon: Users },
        { label: 'الأدوار والصلاحيات', href: '/dashboard/super-admin/crud/roles', icon: ShieldCheck },
        { label: 'صلاحيات النظام', href: '/dashboard/super-admin/crud/permissions', icon: ShieldCheck },
        { label: 'إدارة الوصول والصلاحيات', href: '/dashboard/super-admin/access-control', icon: KeyRound },
        { label: 'الإدارات', href: '/dashboard/super-admin/crud/departments', icon: Building2 },
        { label: 'الفريق', href: '/dashboard/super-admin/crud/team', icon: UserCheck },
        membersNavItem(),
        { label: 'الطلاب', href: '/dashboard/super-admin/crud/students', icon: GraduationCap },
        { label: 'المدربون', href: '/dashboard/super-admin/crud/instructors', icon: UserCog },
        { label: 'البرامج', href: '/dashboard/super-admin/crud/programs', icon: BookMarked },
        { label: 'المسارات التعليمية', href: '/dashboard/super-admin/crud/learning-paths', icon: BookOpen },
        { label: 'الورش', href: '/dashboard/super-admin/crud/workshops', icon: Sparkles },
        { label: 'التسجيلات', href: '/dashboard/super-admin/crud/registrations', icon: ClipboardList },
        { label: 'الشراكات', href: '/dashboard/super-admin/crud/partners', icon: HeartHandshake },
        { label: 'المتطوعون', href: '/dashboard/ops/volunteers', icon: UserCheck },
        { label: 'طلبات التطوع', href: '/dashboard/super-admin/volunteer-requests', icon: HeartHandshake },
        { label: 'اعتماد نقاط المتطوعين', href: '/dashboard/hr/volunteer-points-approval', icon: Award },
        { label: 'سفراء التحول الرقمي', href: '/dashboard/super-admin/ambassador-applications', icon: Star },
        { label: 'طلبات انضمام الخبراء', href: '/dashboard/admin/ai/expert-applications', icon: UserPlus },
        { label: 'طلبات انضمام المدربين', href: '/dashboard/admin/trainers/applications', icon: GraduationCap },
        { label: 'طلبات البرامج التدريبية', href: '/dashboard/admin/workshop-requests', icon: Presentation },
      ],
    },
    {
      title: 'المعهد الإنجليزي',
      collapsible: true,
      defaultOpen: true,
      items: [
        { label: 'لوحة إدارة المعهد', href: '/dashboard/admin/institute', icon: Building2 },
      ],
    },
    {
      title: 'لوحات الأدوار (وصول كامل)',
      collapsible: true,
      defaultOpen: false,
      items: [
        { label: 'الإدارة العامة',          href: '/dashboard/admin',              icon: LayoutDashboard },
        { label: 'الطالب',                  href: '/dashboard/student',             icon: GraduationCap   },
        { label: 'المدرب',                  href: '/dashboard/instructor',          icon: UserCheck       },
        { label: 'المالية',                 href: '/dashboard/finance',             icon: Wallet          },
        { label: 'الموارد البشرية',         href: '/dashboard/hr',                  icon: Briefcase       },
        { label: 'الجودة والحوكمة',         href: '/dashboard/quality',             icon: ClipboardCheck  },
        { label: 'مؤشرات الجودة',           href: '/dashboard/quality/insights',    icon: BarChart3       },
        { label: 'مخطط المحتوى',            href: '/dashboard/marketing/planner',   icon: CalendarRange   },
        { label: 'مواد النشر والروابط',     href: '/dashboard/marketing/materials', icon: Share2          },
        { label: 'الدعم الفني',             href: '/dashboard/support',             icon: ShieldQuestion  },
        { label: 'الشركاء',                 href: '/dashboard/partner',             icon: HeartHandshake  },
        { label: 'المتطوعون',               href: '/dashboard/ops/volunteers',       icon: UserCheck       },
        { label: 'اعتماد نقاط المتطوعين',  href: '/dashboard/hr/volunteer-points-approval', icon: Award          },
        { label: 'المتطوعون المقبولون',     href: '/dashboard/volunteer',           icon: Users           },
        { label: 'مساحة الإدارات',          href: '/dashboard/department',          icon: Building2       },
        { label: 'اللوحة التنفيذية',        href: '/dashboard/executive',           icon: PieChart        },
        { label: 'مدير البرامج',            href: '/dashboard/admin/programs',      icon: BookMarked      },
        { label: 'مؤشرات البرامج والمسارات', href: '/dashboard/programs/insights', icon: PieChart        },
        { label: 'مدير العمليات',           href: '/dashboard/admin/operations',    icon: Sparkles        },
        { label: 'مدير الشراكات',          href: '/dashboard/admin/partners',      icon: HeartHandshake  },
        { label: 'مدير المجتمع',           href: '/dashboard/admin/volunteers',    icon: Users           },
      ],
    },
    {
      title: 'العمليات والإيرادات',
      collapsible: true,
      defaultOpen: false,
      items: [
        { label: 'المدفوعات', href: '/dashboard/finance/payments', icon: Wallet },
        { label: 'المعاملات المالية', href: '/dashboard/finance/transactions', icon: BarChart3 },
        { label: 'تسوية المدفوعات', href: '/dashboard/finance/payment-reconciliations', icon: Scale },
        { label: 'الكوبونات', href: '/dashboard/admin/coupons', icon: Percent },
        { label: 'التقارير والتحليلات', href: '/dashboard/admin/reports', icon: FileBarChart },
        { label: 'شركاء التشغيل', href: '/dashboard/admin/partners', icon: Briefcase },
        { label: 'سندات المصروفات', href: '/dashboard/finance/expenses', icon: Receipt },
        { label: 'سندات القبض (الإيرادات)', href: '/dashboard/finance/revenues', icon: TrendingUp },
        { label: 'شجرة الحسابات (CoA)', href: '/dashboard/finance/chart-of-accounts', icon: FolderTree },
      ],
    },
    {
      title: 'المنصّة',
      collapsible: true,
      defaultOpen: false,
      items: [
        { label: 'الإعدادات', href: '/dashboard/settings/notifications', icon: Settings },
        { label: 'الملف الشخصي', href: '/dashboard/profile', icon: UserCog },
      ],
    },
    ...resourceCenterBlock({ collapsible: true }),
    ...communicationsBlock('super_admin', { collapsible: true }),
  ]
}

/** Dedicated sidebar for tech_admin — 7 collapsible groups, full platform reach. */
function techAdminSidebar(): SidebarNavGroup[] {
  return [
    // ── Group 1: لوحة التقنية والتذاكر ────────────────────────────────────
    {
      title: 'لوحة التقنية والتذاكر (EMC Tickets)',
      collapsible: true,
      defaultOpen: true,
      items: [
        { label: 'لوحة التحكم التقنية', href: '/dashboard/tech-admin',              icon: LayoutDashboard },
        { label: 'مركز المتابعة التقني', href: '/dashboard/executive/command-center', icon: Activity },
        { label: 'لوحات الإدارات', href: '/dashboard/tech-admin/department-dashboards', icon: Building2 },

        { label: 'حالة النظام',      href: '/dashboard/admin/platform-scale',    icon: Cpu             },
        { label: 'سجلات التدقيق',   href: '/dashboard/super-admin/audit-logs',  icon: ScrollText      },
      ],
    },
    // ── Group 2: المستخدمون والصلاحيات ────────────────────────────────────
    {
      title: 'المستخدمون والصلاحيات',
      collapsible: true,
      defaultOpen: false,
      items: [
        { label: 'المستخدمون',         href: '/dashboard/super-admin/crud/users',        icon: Users       },
        { label: 'الطلاب',             href: '/dashboard/super-admin/crud/students',     icon: GraduationCap },
        { label: 'المدرسون',           href: '/dashboard/super-admin/crud/instructors',  icon: UserCheck   },
        { label: 'الأدوار والصلاحيات', href: '/dashboard/super-admin/crud/roles',        icon: ShieldCheck },
        { label: 'الأقسام',            href: '/dashboard/super-admin/crud/departments',  icon: Building2   },
        { label: 'الفريق',             href: '/dashboard/super-admin/crud/team',         icon: UserCog     },
        membersNavItem(),
      ],
    },
    // ── Group 3: التعليم والمسارات ────────────────────────────────────────
    {
      title: 'التعليم والمسارات',
      collapsible: true,
      defaultOpen: false,
      items: [
        { label: 'البرامج والدورات',   href: '/dashboard/admin/programs',                  icon: BookMarked    },
        { label: 'المسارات التعليمية', href: '/dashboard/super-admin/crud/learning-paths', icon: Layers        },
        { label: 'الجلسات',            href: '/dashboard/admin/lms/sessions',              icon: Calendar      },
        { label: 'الحضور',             href: '/dashboard/admin/lms/attendance',            icon: Users         },
        { label: 'الواجبات',           href: '/dashboard/admin/lms/assignments',           icon: ClipboardList },
        { label: 'المواد',             href: '/dashboard/admin/lms/materials',             icon: FolderOpen    },
        { label: 'التقييمات',          href: '/dashboard/admin/lms/evaluations',           icon: FileText      },
        { label: 'التقدّم',            href: '/dashboard/admin/lms/progress',             icon: BarChart3     },
        { label: 'الشهادات',           href: '/dashboard/admin/certificates',             icon: Award         },
        { label: 'الاختبارات',         href: '/dashboard/admin/quizzes',                  icon: ClipboardCheck},
        { label: 'الدروس',             href: '/dashboard/admin/lessons',                  icon: FileText      },
        { label: 'الوحدات التعليمية',  href: '/dashboard/admin/modules',                  icon: BookOpen      },
      ],
    },
    // ── Group 4: العمليات والطلبات ────────────────────────────────────────
    {
      title: 'العمليات والطلبات',
      collapsible: true,
      defaultOpen: false,
      items: [
        { label: 'طلبات التطوع',            href: '/dashboard/super-admin/volunteer-requests',         icon: HeartHandshake },
        { label: 'سفراء التحول الرقمي',    href: '/dashboard/super-admin/ambassador-applications',    icon: Star           },
        { label: 'طلبات انضمام الخبراء',   href: '/dashboard/admin/ai/expert-applications',           icon: UserPlus       },
        { label: 'طلبات انضمام المدربين', href: '/dashboard/admin/trainers/applications',            icon: GraduationCap  },
        { label: 'المتطوعون',               href: '/dashboard/ops/volunteers',                          icon: UserCheck      },
        { label: 'اعتماد نقاط المتطوعين',  href: '/dashboard/hr/volunteer-points-approval',           icon: Award          },
        { label: 'المتطوعون المقبولون',     href: '/dashboard/volunteer',                             icon: Users          },
        { label: 'الشركاء',                  href: '/dashboard/admin/partners',                icon: Briefcase      },
        { label: 'طلبات الشراكة',           href: '/dashboard/admin/partnership-requests',    icon: HeartHandshake },
        { label: 'طلبات البرامج التدريبية', href: '/dashboard/admin/workshop-requests',       icon: Presentation   },
        { label: 'الرفض بانتظار الإبلاغ', href: '/dashboard/admin/workshop-requests/rejection-notices', icon: MailX },
        { label: 'طلبات المستشارين',        href: '/dashboard/admin/consultant-applications', icon: UserCheck      },
        { label: 'تحليلات الزوار',          href: '/dashboard/admin/visitor-analytics',       icon: Star           },
        { label: 'استيراد الكتالوج',        href: '/dashboard/admin/catalog-import',          icon: FileText       },
        { label: 'مهامي ومسؤولياتي',       href: '/dashboard/admin/tasks/my',                icon: ClipboardList  },
        { label: 'مهام واعتماد',            href: '/dashboard/hr/tasks',                      icon: ClipboardCheck },
        { label: 'لوحة الأجايل (Kanban)',    href: '/dashboard/operations/board',              icon: KanbanSquare   },
        { label: 'إدارة المهام',            href: '/dashboard/admin/tasks',                   icon: ClipboardList  },
        { label: 'الاجتماعات',              href: '/dashboard/admin/meetings',                icon: Calendar       },
        { label: 'التقويم',                 href: '/dashboard/admin/calendar',               icon: CalendarDays   },
        { label: 'النماذج',                  href: '/dashboard/admin/forms',                   icon: FileText       },
        { label: 'الدعم / التذاكر',         href: '/dashboard/admin/support-tickets',         icon: ShieldQuestion },
      ],
    },
    // ── Group 5: المالية والجودة والتقارير ───────────────────────────────
    {
      title: 'المالية والجودة والتقارير',
      collapsible: true,
      defaultOpen: false,
      items: [
        { label: 'المالية',             href: '/dashboard/admin/finance',          icon: Wallet         },
        { label: 'الكوبونات',           href: '/dashboard/admin/coupons',          icon: Percent        },
        { label: 'المنح',               href: '/dashboard/admin/scholarships',     icon: GraduationCap  },
        { label: 'الجودة',              href: '/dashboard/admin/quality',          icon: ClipboardCheck },
        { label: 'مؤشرات الأداء',       href: '/dashboard/admin/kpi',              icon: PieChart       },
        { label: 'التقارير والتحليلات', href: '/dashboard/admin/reports',          icon: FileBarChart   },
      ],
    },
    // ── Group 6: النظام والتكاملات ────────────────────────────────────────
    {
      title: 'النظام والتكاملات',
      collapsible: true,
      defaultOpen: false,
      items: [
        { label: 'تحديثات المنصة',     href: '/dashboard/super-admin/product-updates',  icon: Megaphone         },
        { label: 'الإعدادات',          href: '/dashboard/settings/notifications',     icon: Settings          },
        { label: 'إعدادات الحضور',     href: '/dashboard/super-admin/attendance-settings', icon: ClipboardCheck },
        { label: 'البريد الإلكتروني',  href: '/dashboard/super-admin/email-settings', icon: Mail              },
        { label: 'سجلات البريد',       href: '/dashboard/super-admin/email-logs',     icon: ScrollText        },
        { label: 'الإشعارات',          href: '/dashboard/notifications',              icon: Bell              },
        { label: 'الملفات',            href: '/documents',                            icon: FolderOpen        },
        { label: 'التكاملات',          href: '/dashboard/admin/integrations',         icon: Plug2             },
        { label: 'الويبهوكس',          href: '/dashboard/admin/webhooks',             icon: WebhookIcon       },
        { label: 'API Tokens',         href: '/dashboard/admin/developer/api-tokens', icon: Code2             },
      ],
    },
    // ── Group 7: الحساب ───────────────────────────────────────────────────
    {
      title: 'الحساب',
      shared: true,
      items: [
        { label: 'الملف الشخصي', href: '/dashboard/profile', icon: UserCog },
      ],
    },
    ...resourceCenterBlock({ collapsible: true }),
    ...communicationsBlock('tech_admin', { collapsible: true }),
  ]
}

export interface SidebarContext {
  /** True when the instructor teaches at least one course with requires_placement_test=true — gates المعهد الإنجليزي. */
  hasEnglishCourses?: boolean
  /**
   * Instructor only: false when every program the instructor teaches is a workshop (a workshop's attendance sheet belongs to programs
   * management), which hides «الحضور». Unknown (undefined) keeps the entry: an instructor who teaches courses always has it.
   */
  hasAttendanceCourses?: boolean
  /** True when user is enrolled in at least one course or workshop */
  hasEnrolledCourses?: boolean
  /** Department name if user belongs to or leads a department */
  departmentName?: string | null
  /** Department slug if available */
  departmentSlug?: string | null
  /** Specialized role for department manager */
  specializedRole?: string | null
  /** Impact points balance */
  impactPointsBalance?: number
  /** True when the account is linked to an ambassador record, whatever its role: adds «ملف السفير» under «السفراء». */
  isAmbassador?: boolean
}

function learnerBlock(collapsible = true): SidebarNavGroup[] {
  return [
    {
      title: 'تعلّمي والدورات',
      shared: true,
      collapsible,
      defaultOpen: false,
      items: [
        { label: 'دوراتي والورش', href: '/dashboard/student/courses', icon: BookOpen },
        { label: 'المسارات التعليمية', href: '/dashboard/student/learning-paths', icon: GraduationCap },
        { label: 'الشهادات', href: '/dashboard/student/certificates', icon: Award },
        { label: 'التقويم الدراسي', href: '/dashboard/student/calendar', icon: CalendarDays },
      ],
    },
  ]
}

/** The learner's own courses and workshops: the same page for every account, whatever its role. */
export const LEARNER_COURSES_HREF = '/dashboard/student/courses'

/** The signed-in ambassador's own profile (the page is a catalog baseline; the API answers only for the linked account). */
export const AMBASSADOR_PROFILE_HREF = '/dashboard/ambassador/profile'

/**
 * Sidebar navigation for a role (Arabic RTL labels), plus «دوراتي» for EVERY role.
 *
 * Learning is not a role: any account may be enrolled in a course or workshop, so the learner entry is added here, once, instead of
 * being copied into every role's menu. A role added tomorrow gets it for free; a role whose menu already has it (the student's)
 * is left exactly as it is. The role's own menu is never replaced or reordered, and the entry only reuses the existing learner
 * route; whether the page opens is still decided by the access manifest, which grants it to every authenticated account.
 */
/**
 * «مساحة العمل المكلّف بها» sits right under the operations board (the same section) for every account except learners and teaching
 * staff; without a board in the menu it follows «مهامي ومسؤولياتي». Whether the item is SHOWN is still decided by page access.
 */
function withAssigneeWorkspace(groups: SidebarNavGroup[], roleRaw?: string | null): SidebarNavGroup[] {
  const role = normalizeRole(roleRaw ?? null)
  if (!role || (ASSIGNEE_WORKSPACE_EXCLUDED_ROLES as readonly string[]).includes(role)) return groups
  if (groups.some((g) => g.items.some((item) => item.href === ASSIGNEE_WORKSPACE_PATH))) return groups

  const item: SidebarNavItem = { label: ASSIGNEE_WORKSPACE_LABEL, href: ASSIGNEE_WORKSPACE_PATH, icon: UserCheck }
  for (const anchor of ['/dashboard/operations/board', '/dashboard/admin/tasks/my']) {
    const at = groups.findIndex((g) => g.items.some((i) => i.href === anchor))
    if (at === -1) continue
    const group = groups[at]
    const index = group.items.findIndex((i) => i.href === anchor)

    return groups.map((g, i) => (i === at ? { ...group, items: [...group.items.slice(0, index + 1), item, ...group.items.slice(index + 1)] } : g))
  }

  // no board and no «مهامي» in this menu: it joins the tickets group, where it always lived
  const at = groups.findIndex((g) => g.items.some((i) => i.href === '/dashboard/tickets/new'))
  if (at === -1) return groups

  return groups.map((g, i) => (i === at ? { ...g, items: [...g.items, item] } : g))
}

export function getSidebarByRole(roleRaw?: string | null, ctx?: SidebarContext): SidebarNavGroup[] {
  let groups = withAssigneeWorkspace(roleSidebar(roleRaw, ctx), roleRaw)

  // «ملف السفير» for an account linked to an ambassador record, whatever its role: a separate «السفراء» group that never replaces or
  // reorders the role's own menu (an account whose role is «سفير» already has it). A trailing «الحساب» group stays last.
  if (ctx?.isAmbassador && !groups.some((g) => g.items.some((item) => item.href === AMBASSADOR_PROFILE_HREF))) {
    const ambassador: SidebarNavGroup = { title: 'السفراء', shared: true, items: [{ label: 'ملف السفير', href: AMBASSADOR_PROFILE_HREF, icon: Star }] }
    const last = groups[groups.length - 1]
    groups = last?.title === 'الحساب' ? [...groups.slice(0, -1), ambassador, last] : [...groups, ambassador]
  }

  if (groups.some((g) => g.items.some((item) => item.href === LEARNER_COURSES_HREF))) return groups

  // An instructor already has a «دوراتي» that means the courses they TEACH; the learner entry is named so the two are never mixed up.
  const label = normalizeRole(roleRaw ?? null) === 'instructor' ? 'دوراتي كمتعلّم' : 'دوراتي'

  const learner: SidebarNavGroup = { title: 'التعلّم', shared: true, items: [{ label, href: LEARNER_COURSES_HREF, icon: BookOpen }] }
  // A trailing «الحساب» group stays last, as it does for every other heading added to a menu.
  const last = groups[groups.length - 1]
  if (last?.title === 'الحساب') return [...groups.slice(0, -1), learner, last]

  return [...groups, learner]
}

/** Role-specific sidebar navigation (Arabic RTL labels). */
function roleSidebar(roleRaw?: string | null, ctx?: SidebarContext): SidebarNavGroup[] {
  const n = normalizeRole(roleRaw ?? null)

  if (n === 'super_admin') return superMasterSidebar()

  if (n === 'tech_admin') return techAdminSidebar()

  if (n === 'admin') return adminSuperAdminSidebar('/dashboard/admin')

  if (n === 'executive_admin') {
    return [
      { items: [{ label: 'اللوحة التنفيذية', href: '/dashboard/executive', icon: LayoutDashboard }] },
      {
        title: 'القرار والمتابعة',
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'لوحة العمليات', href: '/dashboard/executive/operations', icon: Sparkles },
          { label: 'المتطوعون', href: '/dashboard/ops/volunteers', icon: UserCheck },
          { label: 'لوحات الإدارات', href: '/dashboard/tech-admin/department-dashboards', icon: Building2 },
          { label: 'مؤشرات الأداء', href: '/dashboard/executive/kpi', icon: PieChart },
          { label: 'التقارير التحليلية', href: '/dashboard/executive/reports', icon: FileBarChart },
          { label: 'البرامج والدورات', href: '/dashboard/executive/programs', icon: BookMarked },
          { label: 'طلبات البرامج التدريبية', href: '/dashboard/admin/workshop-requests', icon: Presentation },
          { label: 'الطلبات المالية', href: '/dashboard/executive/financial-requests', icon: Wallet },
          { label: 'صالة الاجتماعات', href: '/dashboard/department/meeting-lounge', icon: Presentation },
        { label: 'طلبات الموارد البشرية', href: '/dashboard/department/hr-requests', icon: Users },
          membersNavItem(),
        ],
      },
      {
        title: 'المهام والعمليات',
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'مهامي ومسؤولياتي', href: '/dashboard/admin/tasks/my', icon: ClipboardList },
          { label: 'مهام واعتماد', href: '/dashboard/hr/tasks', icon: ClipboardCheck },
          { label: 'لوحة الأجايل (Kanban)', href: '/dashboard/operations/board', icon: KanbanSquare },
          { label: 'إدارة المهام', href: '/dashboard/admin/tasks', icon: ClipboardList },
        ],
      },
      ...resourceCenterBlock({ collapsible: true }),
      ...communicationsBlock(n, { collapsible: true }),
    ]
  }

  if (n === 'finance_manager') {
    return [
      { items: [{ label: 'لوحة المالية', href: '/dashboard/finance', icon: Wallet }] },
      {
        title: 'العمليات المالية',
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'المدفوعات',           href: '/dashboard/finance/payments',        icon: Receipt       },
          { label: 'المدفوعات اليدوية',  href: '/dashboard/finance/manual-payments', icon: ClipboardCheck },
          { label: 'الطلبات',            href: '/dashboard/finance/orders',          icon: ClipboardList },
          { label: 'الفواتير',           href: '/dashboard/finance/invoices',        icon: FileText      },
          { label: 'المعاملات',          href: '/dashboard/finance/transactions',    icon: BarChart3     },
          { label: 'سندات المصروفات',    href: '/dashboard/finance/expenses',        icon: Receipt       },
          { label: 'سندات القبض (الإيرادات)', href: '/dashboard/finance/revenues',       icon: TrendingUp    },
          { label: 'النقدية والحسابات',  href: '/dashboard/finance/accounts',        icon: Wallet        },
          { label: 'شجرة الحسابات',      href: '/dashboard/finance/chart-of-accounts', icon: FolderTree  },
          { label: 'الكوبونات',          href: '/dashboard/admin/coupons',            icon: Percent      },
          { label: 'الطلبات المالية الداخلية', href: '/dashboard/finance/financial-requests', icon: Wallet },
          { label: 'صالة الاجتماعات', href: '/dashboard/department/meeting-lounge', icon: Presentation },
          { label: 'طلبات الموارد البشرية', href: '/dashboard/department/hr-requests', icon: Users },
          { label: 'اعتماد البرامج المالية',  href: '/dashboard/finance/program-approvals', icon: ShieldCheck },
          { label: 'طلبات البرامج التدريبية', href: '/dashboard/admin/workshop-requests', icon: Presentation },
          membersNavItem(),
        ],
      },
      {
        title: 'المهام والعمليات',
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'مهامي ومسؤولياتي', href: '/dashboard/admin/tasks/my', icon: ClipboardList },
          { label: 'مهام واعتماد', href: '/dashboard/hr/tasks', icon: ClipboardCheck },
          { label: 'لوحة الأجايل (Kanban)', href: '/dashboard/operations/board', icon: KanbanSquare },
          { label: 'إدارة المهام', href: '/dashboard/admin/tasks', icon: ClipboardList },
        ],
      },
      ...resourceCenterBlock({ collapsible: true }),
      ...communicationsBlock(n, { collapsible: true }),
    ]
  }

  if (n === 'quality_manager') {
    return [
      {
        items: [
          { label: 'لوحة الجودة', href: '/dashboard/quality', icon: LayoutDashboard },
          { label: 'مؤشرات الجودة', href: '/dashboard/quality/insights', icon: BarChart3 },
        ],
      },
      {
        title: 'متابعة أداء الإدارات',
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'التقارير الأسبوعية', href: '/dashboard/operations/weekly-reports',  icon: FileBarChart },
          { label: 'تقارير الاجتماعات',  href: '/dashboard/operations/meeting-reports', icon: Calendar     },
        ],
      },
      {
        title: 'المراجعة والتقييم',
        collapsible: true,
        defaultOpen: false,
        items: [
          { label: 'مراجعات البرامج', href: '/dashboard/quality/reviews', icon: ClipboardCheck },
          { label: 'طلبات البرامج التدريبية', href: '/dashboard/admin/workshop-requests', icon: Presentation },
          { label: 'الرفض بانتظار الإبلاغ', href: '/dashboard/admin/workshop-requests/rejection-notices', icon: MailX },
        ],
      },
      {
        title: 'الإدارة والمتابعة',
        collapsible: true,
        defaultOpen: false,
        items: [
          { label: 'الحوادث', href: '/dashboard/quality/incidents', icon: ShieldAlert },
          { label: 'إجراءات التحسين', href: '/dashboard/quality/corrective-actions', icon: TrendingUp },
          { label: 'قوائم التحقق', href: '/dashboard/quality/checklists', icon: ClipboardList },
        ],
      },
      {
        title: 'الحوكمة والامتثال',
        collapsible: true,
        defaultOpen: false,
        items: [
          { label: 'الامتثال', href: '/dashboard/quality/compliance', icon: ShieldCheck },
          { label: 'الحوكمة', href: '/dashboard/quality/governance', icon: FolderLock },
          { label: 'سجلات التدقيق', href: '/dashboard/quality/audit-logs', icon: ScrollText },
        ],
      },
      {
        title: 'التحليل والفريق',
        collapsible: true,
        defaultOpen: false,
        items: [
          { label: 'التقارير', href: '/dashboard/quality/reports', icon: BarChart3 },
          { label: 'الفريق', href: '/dashboard/quality/team', icon: Users },
        ],
      },
      {
        title: 'المهام والعمليات',
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'مهامي ومسؤولياتي', href: '/dashboard/admin/tasks/my', icon: ClipboardList },
          { label: 'مهام واعتماد', href: '/dashboard/hr/tasks', icon: ClipboardCheck },
          { label: 'لوحة الأجايل (Kanban)', href: '/dashboard/operations/board', icon: KanbanSquare },
          { label: 'إدارة المهام', href: '/dashboard/admin/tasks', icon: ClipboardList },
        ],
      },
      ...resourceCenterBlock({ collapsible: true }),
      ...communicationsBlock(n, { collapsible: true }),
    ]
  }

  if (n === 'hr_manager') {
    return [
      { items: [{ label: 'لوحة الموارد البشرية', href: '/dashboard/hr', icon: LayoutDashboard }] },
      {
        title: 'طلبات الاحتياج الكادر',
        items: [
          { label: 'طلبات الإدارات الواردة (HR)', href: '/dashboard/hr/incoming-requests', icon: Inbox },
          { label: 'فرص التطوع', href: '/dashboard/hr/opportunities', icon: Megaphone },
          { label: 'تقديم طلب احتیاج قسم HR (للإدارة العليا)', href: '/dashboard/hr/my-requests', icon: UserPlus },
        ],
      },
      {
        title: 'الفريق والأعضاء',
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'الأعضاء',      href: '/dashboard/members',  icon: Users      },
          { label: 'أعضاء الفريق', href: '/dashboard/hr/team',  icon: UserCheck  },
        ],
      },
      {
        title: 'التوظيف والمتطوعين',
        collapsible: true,
        defaultOpen: false,
        items: [
          { label: 'طلبات التطوع',          href: '/dashboard/hr/volunteer-requests',          icon: HeartHandshake },
          { label: 'المتطوعون',              href: '/dashboard/ops/volunteers',                 icon: UserCheck      },
          { label: 'اعتماد نقاط المتطوعين',  href: '/dashboard/hr/volunteer-points-approval',   icon: Award          },
          { label: 'المتطوعون المقبولون',    href: '/dashboard/volunteer',                      icon: Award          },
          { label: 'سفراء التحول الرقمي',   href: '/dashboard/hr/ambassador-applications',      icon: Star           },
          { label: 'المدربون',               href: '/dashboard/hr/instructors',        icon: GraduationCap  },
        ],
      },
      {
        title: 'التشغيل والموارد',
        collapsible: true,
        defaultOpen: false,
        items: [
          { label: 'الإدارات والأدوار',       href: '/dashboard/hr/departments', icon: Building2    },
          { label: 'التأهيل والانضمام',        href: '/dashboard/hr/onboarding',  icon: Rocket       },
          { label: 'ملفات الموارد البشرية',    href: '/dashboard/hr/documents',   icon: FolderLock   },
        ],
      },
      {
        title: 'المهام والعمليات',
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'مهامي ومسؤولياتي', href: '/dashboard/admin/tasks/my', icon: ClipboardList },
          { label: 'مهام واعتماد', href: '/dashboard/hr/tasks', icon: ClipboardCheck },
          { label: 'لوحة الأجايل (Kanban)', href: '/dashboard/operations/board', icon: KanbanSquare },
          { label: 'إدارة المهام', href: '/dashboard/admin/tasks', icon: ClipboardList },
        ],
      },
      ...resourceCenterBlock({ collapsible: true }),
      ...communicationsBlock(n, { collapsible: true }),
    ]
  }

  if (n === 'marketing_manager') {
    return [
      {
        items: [
          { label: 'التسويق', href: '/dashboard/marketing/planner/overview', icon: Megaphone },
          { label: 'مخطط المحتوى', href: '/dashboard/marketing/planner', icon: CalendarRange },
          { label: 'مواد النشر والروابط', href: '/dashboard/marketing/materials', icon: Share2 },
          { label: 'طلبات البرامج التدريبية', href: '/dashboard/admin/workshop-requests', icon: Presentation },
          membersNavItem(),
        ],
      },
      ...resourceCenterBlock(),
      ...communicationsBlock(n),
    ]
  }

  if (n === 'support_agent') {
    return [
      {
        items: [
          { label: 'تذاكر الدعم', href: '/dashboard/support', icon: ShieldQuestion },
          membersNavItem(),
        ],
      },
      ...resourceCenterBlock(),
      ...communicationsBlock(n),
    ]
  }

  if (n === 'volunteer') {
    return [
      {
        items: [
          { label: 'مهامي ومسؤولياتي', href: '/dashboard/admin/tasks/my', icon: ClipboardList },
          { label: 'مهام واعتماد', href: '/dashboard/hr/tasks', icon: ClipboardCheck },
          { label: 'لوحة الأجايل (Kanban)', href: '/dashboard/operations/board', icon: KanbanSquare },
          { label: 'فرص التطوع', href: '/volunteer-opportunities', icon: HeartHandshake },
          membersNavItem(),
        ],
      },
      ...(ctx?.hasEnrolledCourses ? learnerBlock() : []),
      ...resourceCenterBlock(),
      ...communicationsBlock(n),
    ]
  }

  if (n === 'department_member') {
    const deptTitle = ctx?.departmentName ? `إدارتي: ${ctx.departmentName}` : 'إدارتي'
    return [
      {
        title: deptTitle,
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'صالة الاجتماعات', href: '/dashboard/department/meeting-lounge', icon: Presentation },
          { label: 'تقارير الاجتماعات', href: '/dashboard/operations/meeting-reports', icon: Calendar },
          { label: 'التقارير الأسبوعية', href: '/dashboard/operations/weekly-reports', icon: FileBarChart },
          membersNavItem(),
        ],
      },
      ...(ctx?.hasEnrolledCourses ? learnerBlock() : []),
      {
        title: 'المهام والعمليات',
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'مهامي ومسؤولياتي', href: '/dashboard/admin/tasks/my', icon: ClipboardList },
          { label: 'مهام واعتماد', href: '/dashboard/hr/tasks', icon: ClipboardCheck },
          { label: 'لوحة الأجايل (Kanban)', href: '/dashboard/operations/board', icon: KanbanSquare },
          { label: 'إدارة المهام', href: '/dashboard/admin/tasks', icon: ClipboardList },
        ],
      },
      ...resourceCenterBlock({ collapsible: true }),
      ...communicationsBlock(n),
    ]
  }

  if (n === 'department_manager') {
    const DEPT_SLUG_MAP: Record<string, string> = {
      finance: 'finance_manager',
      'human-resources': 'hr_manager',
      'marketing-media': 'marketing_manager',
      'quality-governance': 'quality_manager',
      'programs-tracks': 'programs_manager',
      operations: 'operations_manager',
      'ai-transformation': 'ai_manager',
      'community-health': 'community_manager',
      partnerships: 'partnerships_manager',
      'strategy-planning': 'strategy_planning_manager',
      'digital-ambassadors': 'digital_ambassadors_manager',
      advisors: 'advisors_manager',
      'executive-management': 'executive_admin',
      technology: 'tech_admin',
    }
    const DEPT_NAME_MAP: Record<string, string> = {
      'الإدارة المالية': 'finance_manager',
      'إدارة الموارد البشرية والشؤون القانونية': 'hr_manager',
      'إدارة الموارد البشرية': 'hr_manager',
      'إدارة الإعلام والتسويق': 'marketing_manager',
      'إدارة التسويق': 'marketing_manager',
      'إدارة الجودة والحوكمة': 'quality_manager',
      'إدارة الجودة': 'quality_manager',
      'إدارة البرامج والمسارات': 'programs_manager',
      'إدارة العمليات والتشغيل': 'operations_manager',
      'إدارة الذكاء الاصطناعي والتحول الرقمي': 'ai_manager',
      'إدارة الذكاء الاصطناعي': 'ai_manager',
      'إدارة الصحة النفسية والوعي': 'community_manager',
      'إدارة الشراكات والعلاقات العامة': 'partnerships_manager',
      'إدارة الشراكات': 'partnerships_manager',
      'إدارة الاستراتيجية والتخطيط المؤسسي': 'strategy_planning_manager',
      'إدارة سفراء التحول الرقمي': 'digital_ambassadors_manager',
      'إدارة الاستشارات والمستشارين': 'advisors_manager',
      'الإدارة العليا': 'executive_admin',
      'إدارة التقنية والدعم الفني': 'tech_admin',
    }

    const spec =
      ctx?.specializedRole ||
      (ctx?.departmentSlug ? DEPT_SLUG_MAP[ctx.departmentSlug] : null) ||
      (ctx?.departmentName ? DEPT_NAME_MAP[ctx.departmentName] : null)

    if (spec && spec !== 'department_manager') {
      const specializedGroups = roleSidebar(spec, ctx)
      const hasStructure = specializedGroups.some((g) =>
        g.items.some((i) => i.href === '/dashboard/department/structure')
      )
      if (!hasStructure) {
        const leadershipGroup: SidebarNavGroup = {
          title: 'إدارة الفريق والهيكلة',
          collapsible: true,
          defaultOpen: false,
          items: [
            { label: 'الهيكلة والتسكين الإداري', href: '/dashboard/department/structure', icon: FolderTree },
            { label: 'صلاحيات أعضاء الإدارة', href: '/dashboard/department/permissions', icon: ShieldCheck },
            { label: 'صالة الاجتماعات', href: '/dashboard/department/meeting-lounge', icon: Presentation },
            membersNavItem(),
          ],
        }
        return [specializedGroups[0], leadershipGroup, ...specializedGroups.slice(1)]
      }
      return specializedGroups
    }

    const deptTitle = ctx?.departmentName ? `إدارتي: ${ctx.departmentName}` : 'إدارتي'
    return [
      { items: [{ label: deptTitle, href: '/dashboard/department', icon: Building2 }] },
      {
        title: 'المهام والعمليات',
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'مهامي ومسؤولياتي', href: '/dashboard/admin/tasks/my', icon: ClipboardList },
          { label: 'مهام واعتماد', href: '/dashboard/hr/tasks', icon: ClipboardCheck },
          { label: 'لوحة الأجايل (Kanban)', href: '/dashboard/operations/board', icon: KanbanSquare },
          { label: 'إدارة المهام', href: '/dashboard/admin/tasks', icon: ClipboardList },
        ],
      },
      {
        title: 'التعلّم والبرامج والطلبات',
        items: [
          { label: 'البرامج والدورات', href: '/dashboard/department/programs', icon: BookMarked },
          { label: 'الطلبات المالية', href: '/dashboard/department/financial-requests', icon: Wallet },
          { label: 'صالة الاجتماعات', href: '/dashboard/department/meeting-lounge', icon: Presentation },
          { label: 'طلبات الموارد البشرية', href: '/dashboard/department/hr-requests', icon: Users },
          { label: 'طلبات البرامج التدريبية', href: '/dashboard/admin/workshop-requests', icon: Presentation },
        ],
      },
      {
        title: 'إدارة الفريق والهيكلة',
        items: [
          { label: 'الهيكلة والتسكين الإداري', href: '/dashboard/department/structure', icon: FolderTree },
          { label: 'صلاحيات أعضاء الإدارة', href: '/dashboard/department/permissions', icon: ShieldCheck },
          { label: 'التقارير الأسبوعية', href: '/dashboard/operations/weekly-reports', icon: FileBarChart },
          { label: 'تقارير الاجتماعات', href: '/dashboard/operations/meeting-reports', icon: Calendar },
          membersNavItem(),
        ]
      },
      ...(ctx?.hasEnrolledCourses ? learnerBlock() : []),
      ...communicationsBlock(n),
    ]
  }

  if (n === 'partner') {
    return [
      { items: [{ label: 'لوحة الشركاء', href: '/dashboard/partner', icon: LayoutDashboard }] },
      {
        title: 'مساحة الشراكة',
        items: [
          { label: 'البرامج المشتركة', href: '/dashboard/partner/programs', icon: Briefcase },
          { label: 'التقارير', href: '/dashboard/partner/reports', icon: PieChart },
          { label: 'المستندات', href: '/dashboard/partner/documents', icon: FolderOpen },
          membersNavItem(),
        ],
      },
      ...communicationsBlock(n),
    ]
  }

  if (n === 'instructor') {
    const home = '/dashboard/instructor'
    return [
      {
        items: [
          { label: 'لوحة التحكم',   href: home,                                  icon: LayoutDashboard },
          ...(ctx?.hasEnglishCourses ? [{ label: 'المعهد الإنجليزي', href: '/dashboard/instructor/institute', icon: Building2 }] : []),
          { label: 'دوراتي',        href: '/dashboard/instructor/courses',         icon: BookMarked      },
          { label: 'مساراتي التعليمية', href: '/dashboard/instructor/learning-paths', icon: GraduationCap },
          { label: 'الجلسات',       href: '/dashboard/instructor/sessions',        icon: Calendar        },
          ...(ctx?.hasAttendanceCourses === false ? [] : [{ label: 'الحضور', href: '/dashboard/instructor/attendance', icon: UserCheck }]),
          { label: 'التسليمات',     href: '/dashboard/instructor/submissions',      icon: ClipboardList   },
          ...(ctx?.hasEnglishCourses ? [{ label: 'الاختبارات القصيرة', href: '/dashboard/instructor/quizzes', icon: ClipboardCheck }] : []),
          { label: 'الإشعارات',     href: '/dashboard/notifications',              icon: Bell            },
          { label: 'التقويم',       href: '/calendar',                             icon: CalendarDays    },
          { label: 'الملفات',       href: '/documents',                            icon: FolderOpen      },
          { label: 'الملف الشخصي',  href: '/dashboard/profile',                   icon: UserCog         },
        ],
      },
      ...resourceCenterBlock(),
    ]
  }

  if (!n || n === 'student') {
    return [
      {
        items: [
          { label: 'لوحة التعلم',    href: '/dashboard/student',                  icon: LayoutDashboard },
          { label: 'المعهد الإنجليزي',href: '/dashboard/student/institute',        icon: Building2       },
          { label: 'دوراتي',          href: '/dashboard/student/courses',           icon: BookOpen        },
          { label: 'مساراتي التعليمية', href: '/dashboard/student/learning-paths', icon: GraduationCap  },
          { label: 'الشهادات',       href: '/dashboard/student/certificates',      icon: Award           },
          { label: 'الإشعارات',      href: '/dashboard/student/notifications',     icon: Bell            },
          { label: 'التقويم',        href: '/dashboard/student/calendar',          icon: CalendarDays    },
          { label: 'الملفات',        href: '/dashboard/student/files',             icon: FolderOpen      },
          { label: 'المساعد الذكي',  href: '/dashboard/student/assistant',         icon: Bot             },
          { label: 'الملف الشخصي',   href: '/dashboard/student/profile',           icon: UserCog         },
          { label: 'طلباتي وفواتيري', href: '/dashboard/student/orders',            icon: Receipt         },
        ],
      },
    ]
  }

  if (n === 'programs_manager') {
    return [
      {
        title: 'لوحة البرامج',
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'لوحة التحكم',     href: '/dashboard/programs-manager', icon: LayoutDashboard },
          { label: 'مؤشرات البرامج',  href: '/dashboard/admin/kpi',        icon: PieChart        },
          { label: 'مؤشرات البرامج والمسارات', href: '/dashboard/programs/insights', icon: BarChart3 },
          { label: 'التقارير',         href: '/dashboard/admin/reports',    icon: FileBarChart    },
        ],
      },
      {
        title: 'البرامج والمسارات',
        collapsible: true,
        defaultOpen: false,
        items: [
          { label: 'الدورات والبرامج',       href: '/dashboard/admin/programs',                  icon: GraduationCap },
          { label: 'المسارات التعليمية',   href: '/dashboard/programs-manager/learning-paths', icon: Layers        },
          { label: 'التسجيلات',            href: '/dashboard/admin/registrations',             icon: UserCheck     },
          { label: 'طلبات البرامج التدريبية', href: '/dashboard/admin/workshop-requests',      icon: Presentation  },
        ],
      },
      {
        title: 'إدارة التعلم',
        collapsible: true,
        defaultOpen: false,
        items: [
          { label: 'الجلسات',    href: '/dashboard/admin/lms/sessions',    icon: Calendar      },
          { label: 'الواجبات',   href: '/dashboard/admin/lms/assignments',  icon: ClipboardList },
          { label: 'المواد',     href: '/dashboard/admin/lms/materials',    icon: FolderOpen    },
          { label: 'التقييمات', href: '/dashboard/admin/lms/evaluations',  icon: FileText      },
          { label: 'التقدّم',    href: '/dashboard/admin/lms/progress',     icon: BarChart3     },
          { label: 'الحضور',     href: '/dashboard/admin/lms/attendance',   icon: Users         },
        ],
      },
      {
        title: 'المهام والعمليات',
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'مهامي ومسؤولياتي', href: '/dashboard/admin/tasks/my', icon: ClipboardList },
          { label: 'مهام واعتماد', href: '/dashboard/hr/tasks', icon: ClipboardCheck },
          { label: 'لوحة الأجايل (Kanban)', href: '/dashboard/operations/board', icon: KanbanSquare },
          { label: 'إدارة المهام', href: '/dashboard/admin/tasks', icon: ClipboardList },
        ],
      },
      {
        title: 'التواصل',
        collapsible: true,
        defaultOpen: false,
        items: [
          { label: 'التقويم',       href: '/dashboard/admin/calendar',      icon: CalendarDays },
          { label: 'الإشعارات',     href: '/dashboard/notifications',        icon: Bell         },
          { label: 'الملف الشخصي', href: '/dashboard/profile',              icon: UserCog      },
        ],
      },
      {
        title: 'المهام والعمليات',
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'مهامي ومسؤولياتي', href: '/dashboard/admin/tasks/my', icon: ClipboardList },
          { label: 'مهام واعتماد', href: '/dashboard/hr/tasks', icon: ClipboardCheck },
          { label: 'لوحة الأجايل (Kanban)', href: '/dashboard/operations/board', icon: KanbanSquare },
          { label: 'إدارة المهام', href: '/dashboard/admin/tasks', icon: ClipboardList },
        ],
      },
      ...resourceCenterBlock({ collapsible: true }),
    ]
  }

  if (n === 'operations_manager') {
    return [
      { items: [{ label: 'لوحة العمليات والتشغيل', href: '/dashboard/operations-manager', icon: Sparkles }] },
      {
        title: 'إدارة العمليات',
        items: [
          { label: 'الإدارات',   href: '/dashboard/admin/departments', icon: Building2     },
          { label: 'إدارة المهام', href: '/dashboard/admin/tasks', icon: ClipboardList },
          { label: 'الاجتماعات', href: '/dashboard/admin/meetings',     icon: Calendar      },
          { label: 'النماذج',    href: '/dashboard/admin/forms',        icon: FileText      },
        ],
      },
      {
        title: 'المتابعة والتقارير',
        items: [
          { label: 'مؤشرات الأداء', href: '/dashboard/admin/kpi',     icon: PieChart     },
          { label: 'التقارير',       href: '/dashboard/admin/reports', icon: FileBarChart },
          { label: 'طلبات البرامج التدريبية', href: '/dashboard/admin/workshop-requests', icon: Presentation },
          membersNavItem(),
        ],
      },
      {
        title: 'المهام والعمليات',
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'مهامي ومسؤولياتي', href: '/dashboard/admin/tasks/my', icon: ClipboardList },
          { label: 'مهام واعتماد', href: '/dashboard/hr/tasks', icon: ClipboardCheck },
          { label: 'لوحة الأجايل (Kanban)', href: '/dashboard/operations/board', icon: KanbanSquare },
          { label: 'إدارة المهام', href: '/dashboard/admin/tasks', icon: ClipboardList },
        ],
      },
      ...resourceCenterBlock({ collapsible: true }),
      ...communicationsBlock(n),
    ]
  }

  if (n === 'partnerships_manager') {
    return [
      { items: [{ label: 'لوحة الشراكات والعلاقات', href: '/dashboard/partnerships-manager', icon: HeartHandshake }] },
      {
        title: 'الشراكات والعلاقات',
        items: [
          { label: 'سجل الشركاء', href: '/dashboard/admin/partners', icon: HeartHandshake },
          { label: 'طلبات الشراكة', href: '/dashboard/admin/partnership-requests', icon: Briefcase   },
          { label: 'البرامج',       href: '/dashboard/admin/programs',              icon: BookMarked  },
          { label: 'التقارير',      href: '/dashboard/admin/reports',               icon: FileBarChart },
          { label: 'طلبات البرامج التدريبية', href: '/dashboard/admin/workshop-requests', icon: Presentation },
          { label: 'صالة الاجتماعات', href: '/dashboard/department/meeting-lounge', icon: Presentation },
        { label: 'طلبات الموارد البشرية', href: '/dashboard/department/hr-requests', icon: Users },
          membersNavItem(),
        ],
      },
      {
        title: 'المهام والعمليات',
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'مهامي ومسؤولياتي', href: '/dashboard/admin/tasks/my', icon: ClipboardList },
          { label: 'مهام واعتماد', href: '/dashboard/hr/tasks', icon: ClipboardCheck },
          { label: 'لوحة الأجايل (Kanban)', href: '/dashboard/operations/board', icon: KanbanSquare },
          { label: 'إدارة المهام', href: '/dashboard/admin/tasks', icon: ClipboardList },
        ],
      },
      ...resourceCenterBlock({ collapsible: true }),
      ...communicationsBlock(n),
    ]
  }

  if (n === 'community_manager') {
    return [
      { items: [{ label: 'لوحة الصحة النفسية والوعي', href: '/dashboard/community-manager', icon: HeartHandshake }] },
      {
        title: 'المجتمع والنشاطات',
        items: [
          { label: 'المتطوعون', href: '/dashboard/admin/volunteers', icon: Users         },
          { label: 'إدارة المهام', href: '/dashboard/admin/tasks', icon: ClipboardList },
          { label: 'الاجتماعات', href: '/dashboard/admin/meetings', icon: Calendar      },
          { label: 'النماذج',   href: '/dashboard/admin/forms',     icon: FileText      },
        ],
      },
      {
        title: 'التقارير والمتابعة',
        items: [
          { label: 'التقارير', href: '/dashboard/admin/reports', icon: FileBarChart },
          { label: 'طلبات البرامج التدريبية', href: '/dashboard/admin/workshop-requests', icon: Presentation },
          membersNavItem(),
        ],
      },
      {
        title: 'المهام والعمليات',
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'مهامي ومسؤولياتي', href: '/dashboard/admin/tasks/my', icon: ClipboardList },
          { label: 'مهام واعتماد', href: '/dashboard/hr/tasks', icon: ClipboardCheck },
          { label: 'لوحة الأجايل (Kanban)', href: '/dashboard/operations/board', icon: KanbanSquare },
          { label: 'إدارة المهام', href: '/dashboard/admin/tasks', icon: ClipboardList },
        ],
      },
      ...resourceCenterBlock({ collapsible: true }),
      ...communicationsBlock(n),
    ]
  }

  // إدارة الذكاء الاصطناعي والتحول الرقمي — إدارة تنظيمية عادية (كسائر
  // الإدارات)، وليست "مركز قيادة الذكاء الاصطناعي" التقني (usage/tokens/
  // automations تلك تبقى صفحات إدارية تقنية منفصلة، متاحة فقط لمن يملك
  // الدور/الصلاحية التقنية المناسبة — لا لكل من يقود هذه الإدارة).
  if (n === 'ai_manager') {
    return [
      { items: [{ label: 'لوحة إدارة الذكاء الاصطناعي', href: '/dashboard/ai-department', icon: Sparkles }] },
      {
        title: 'إدارة الذكاء الاصطناعي والتحول الرقمي',
        items: [
          membersNavItem(),
          { label: 'الهيكلة والتقسيمات الإدارية', href: '/dashboard/department/structure', icon: FolderTree },
          { label: 'التقارير الأسبوعية',    href: '/dashboard/operations/weekly-reports', icon: FileBarChart },
          { label: 'تقارير الاجتماعات',      href: '/dashboard/operations/meeting-reports', icon: Calendar     },
          { label: 'صالة الاجتماعات',        href: '/dashboard/department/meeting-lounge', icon: Presentation },
          { label: 'طلبات الموارد البشرية', href: '/dashboard/department/hr-requests',     icon: Users        },
          { label: 'طلبات انضمام الخبراء',  href: '/dashboard/admin/ai/expert-applications', icon: UserPlus     },
          { label: 'طلبات انضمام المدربين', href: '/dashboard/admin/trainers/applications', icon: GraduationCap  },
        ],
      },
      {
        title: 'المهام والعمليات',
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'مهامي ومسؤولياتي', href: '/dashboard/admin/tasks/my', icon: ClipboardList },
          { label: 'مهام واعتماد', href: '/dashboard/hr/tasks', icon: ClipboardCheck },
          { label: 'لوحة الأجايل (Kanban)', href: '/dashboard/operations/board', icon: KanbanSquare },
          { label: 'إدارة المهام', href: '/dashboard/admin/tasks', icon: ClipboardList },
        ],
      },
      {
        title: 'التواصل',
        items: [
          { label: 'الإشعارات',     href: '/dashboard/notifications', icon: Bell    },
          { label: 'الملف الشخصي', href: '/dashboard/profile',       icon: UserCog },
        ],
      },
    ]
  }

  // الإدارات الرسمية الجديدة (الاستراتيجية والتخطيط، سفراء التحول الرقمي،
  // الاستشارات والمستشارين) — نفس بنية العمل التنظيمي العام (كإدارة الذكاء
  // الاصطناعي أعلاه)، تشترك في نفس مسار العمل الموحّد بدلاً من تكرار ثلاث
  // شرائح منفصلة؛ الصفحة نفسها تحل الإدارة الفعلية وقت التشغيل عبر
  // DepartmentAccessService، لا افتراضًا من اسم الدور.
  if (n === 'strategy_planning_manager' || n === 'digital_ambassadors_manager' || n === 'advisors_manager') {
    return [
      { items: [{ label: 'لوحة الإدارة', href: '/dashboard/department-workspace', icon: Building2 }] },
      {
        title: 'الإدارة التنظيمية',
        items: [
          membersNavItem(),
          { label: 'الهيكلة والتقسيمات الإدارية', href: '/dashboard/department/structure', icon: FolderTree },
          { label: 'التقارير الأسبوعية',    href: '/dashboard/operations/weekly-reports', icon: FileBarChart },
          { label: 'تقارير الاجتماعات',      href: '/dashboard/operations/meeting-reports', icon: Calendar     },
          { label: 'صالة الاجتماعات',        href: '/dashboard/department/meeting-lounge', icon: Presentation },
          { label: 'طلبات الموارد البشرية', href: '/dashboard/department/hr-requests',     icon: Users        },
        ],
      },
      {
        title: 'المهام والعمليات',
        collapsible: true,
        defaultOpen: true,
        items: [
          { label: 'مهامي ومسؤولياتي', href: '/dashboard/admin/tasks/my', icon: ClipboardList },
          { label: 'مهام واعتماد', href: '/dashboard/hr/tasks', icon: ClipboardCheck },
          { label: 'لوحة الأجايل (Kanban)', href: '/dashboard/operations/board', icon: KanbanSquare },
          { label: 'إدارة المهام', href: '/dashboard/admin/tasks', icon: ClipboardList },
        ],
      },
      {
        title: 'التواصل',
        items: [
          { label: 'الإشعارات',     href: '/dashboard/notifications', icon: Bell    },
          { label: 'الملف الشخصي', href: '/dashboard/profile',       icon: UserCog },
        ],
      },
    ]
  }

  if (n === 'section_lead') {
    return [
      { items: [{ label: 'لوحة قائد القسم', href: '/dashboard/section-lead', icon: LayoutDashboard }] },
      {
        title: 'نشاطات القسم',
        items: [
          { label: 'إدارة المهام', href: '/dashboard/admin/tasks', icon: ClipboardList },
          { label: 'الاجتماعات', href: '/dashboard/admin/meetings', icon: Calendar      },
        ],
      },
      ...communicationsBlock(n),
    ]
  }

  // An account whose only role is «سفير»: its profile, plus the shared notifications / account entries.
  if (n === 'ambassador') {
    return [
      { title: 'السفراء', shared: true, items: [{ label: 'ملف السفير', href: AMBASSADOR_PROFILE_HREF, icon: Star }] },
      ...communicationsBlock(n),
    ]
  }

  /* Unknown/non-standard slug: safest minimal shell */
  return [
    {
      items: [{ label: 'مركز حسابي', href: '/dashboard/profile', icon: LayoutDashboard }],
    },
    ...communicationsBlock(n),
  ]
}

export function getSidebarItemsByRole(role: string | undefined | null): SidebarNavItem[] {
  return getSidebarByRole(role).flatMap((g) => g.items)
}
