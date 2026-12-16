/**
 * The tabs of «الإعلام والتسويق» (see MarketingTabs). `requires`: a flag of the module's `can` the tab also needs (besides page
 * access) — «نتائج الحملات» (resultsPage) and «صلاحيات المنصات» (managePlatformOwners) are pages under the planner capability that
 * only some viewers may use.
 */

import { BarChart3, CalendarDays, LayoutDashboard, Link2, ShieldCheck, type LucideIcon } from 'lucide-react'

export type MarketingTabFlag = 'resultsPage' | 'managePlatformOwners'

export const RESULTS_PAGE_PATH = '/dashboard/marketing/planner/results'
export const PLATFORM_OWNERS_PAGE_PATH = '/dashboard/marketing/planner/platform-owners'

export const MARKETING_TABS: ReadonlyArray<{ href: string; label: string; icon: LucideIcon; match: readonly string[]; prefix: boolean; exclude: readonly string[]; requires?: MarketingTabFlag }> = [
  // «نظرة عامة» lives under the planner path (same page-access capability and API rule as the planner).
  { href: '/dashboard/marketing/planner/overview', label: 'نظرة عامة', icon: LayoutDashboard, match: ['/dashboard/marketing/planner/overview'], prefix: false, exclude: [] },
  // A piece's card (/dashboard/marketing/planner/pieces/:id) opens over the planner, so the planner tab stays current there.
  { href: '/dashboard/marketing/planner', label: 'مخطط المحتوى', icon: CalendarDays, match: ['/dashboard/marketing/planner'], prefix: true, exclude: ['/dashboard/marketing/planner/overview', RESULTS_PAGE_PATH, PLATFORM_OWNERS_PAGE_PATH] },
  { href: '/dashboard/marketing/materials', label: 'مواد النشر والروابط', icon: Link2, match: ['/dashboard/marketing/materials'], prefix: true, exclude: [] },
  { href: RESULTS_PAGE_PATH, label: 'نتائج الحملات', icon: BarChart3, match: [RESULTS_PAGE_PATH], prefix: false, exclude: [], requires: 'resultsPage' },
  { href: PLATFORM_OWNERS_PAGE_PATH, label: 'صلاحيات المنصات', icon: ShieldCheck, match: [PLATFORM_OWNERS_PAGE_PATH], prefix: false, exclude: [], requires: 'managePlatformOwners' },
]

export function isMarketingTabActive(tab: (typeof MARKETING_TABS)[number], pathname: string): boolean {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (tab.exclude.some((x) => path === x || path.startsWith(`${x}/`))) return false

  return tab.match.some((m) => path === m || (tab.prefix && path.startsWith(`${m}/`)))
}
