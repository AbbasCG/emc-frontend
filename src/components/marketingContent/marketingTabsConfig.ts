/** The tabs of «الإعلام والتسويق» (see MarketingTabs). */

export const MARKETING_TABS = [
  // «نظرة عامة» lives under the planner path (same page-access capability and API rule as the planner).
  { href: '/dashboard/marketing/planner/overview', label: 'نظرة عامة', match: ['/dashboard/marketing/planner/overview'], prefix: false, exclude: [] },
  // A piece's card (/dashboard/marketing/planner/pieces/:id) opens over the planner, so the planner tab stays current there.
  { href: '/dashboard/marketing/planner', label: 'مخطط المحتوى', match: ['/dashboard/marketing/planner'], prefix: true, exclude: ['/dashboard/marketing/planner/overview'] },
  { href: '/dashboard/marketing/materials', label: 'مواد النشر والروابط', match: ['/dashboard/marketing/materials'], prefix: true, exclude: [] },
  // The earlier board (view_marketing holders) stays reachable.
  { href: '/dashboard/marketing', label: 'اللوحة السابقة', match: ['/dashboard/marketing', '/dashboard/admin/marketing'], prefix: false, exclude: [] },
] as const

export function isMarketingTabActive(tab: (typeof MARKETING_TABS)[number], pathname: string): boolean {
  const path = pathname.replace(/\/+$/, '') || '/'
  if ((tab.exclude as readonly string[]).some((x) => path === x || path.startsWith(`${x}/`))) return false

  return (tab.match as readonly string[]).some((m) => path === m || (tab.prefix && path.startsWith(`${m}/`)))
}
