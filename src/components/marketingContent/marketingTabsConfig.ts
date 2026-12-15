/** The tabs of «الإعلام والتسويق» (see MarketingTabs). */

export const MARKETING_TABS = [
  { href: '/dashboard/marketing', label: 'نظرة عامة', match: ['/dashboard/marketing', '/dashboard/admin/marketing'], prefix: false },
  // A piece's card (/dashboard/marketing/planner/pieces/:id) opens over the planner, so the planner tab stays current there.
  { href: '/dashboard/marketing/planner', label: 'مخطط المحتوى', match: ['/dashboard/marketing/planner'], prefix: true },
  { href: '/dashboard/marketing/materials', label: 'مواد النشر والروابط', match: ['/dashboard/marketing/materials'], prefix: true },
] as const

export function isMarketingTabActive(tab: (typeof MARKETING_TABS)[number], pathname: string): boolean {
  const path = pathname.replace(/\/+$/, '') || '/'

  return (tab.match as readonly string[]).some((m) => path === m || (tab.prefix && path.startsWith(`${m}/`)))
}
