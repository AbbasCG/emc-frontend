import { Link, useLocation } from 'react-router'
import { useOptionalPageAccess } from '@/contexts/PageAccessContext'
import { cn } from '@/lib/utils'
import type { ModuleCan } from '@/api/marketingContentApi'
import { isMarketingTabActive, MARKETING_TABS } from './marketingTabsConfig'
import { useMarketingModuleCan } from './useMarketingModuleCan'

/**
 * The tabs of «الإعلام والتسويق» inside the dashboard layout: one link per page of the module. A tab is shown only when the
 * page-access manifest lets the viewer open that page (the backend decides; «مخطط المحتوى» is its own capability, so a platform
 * owner without «التسويق» still sees it). Real links, so a tab opens in a new tab with the middle button and keeps history.
 * A tab with `requires` («نتائج الحملات», «صلاحيات المنصات») also needs that flag of the module's `can`: the page passes the `can` it
 * already read, else it is read once (useMarketingModuleCan). Until it is known such a tab keeps its place, invisible.
 */

export default function MarketingTabs({ className, can }: { className?: string; can?: ModuleCan | null }) {
  const access = useOptionalPageAccess()
  const { pathname } = useLocation()
  // No provider (a page rendered alone) or no manifest opinion (`null`): show the tab; the API still authorizes.
  const reachable = MARKETING_TABS.filter((t) => !access || access.canAccessPath(t.href) !== false)
  const flags = useMarketingModuleCan(can, reachable.some((t) => t.requires))
  // Until the flags are known, a flagged tab keeps its place as an invisible placeholder (same width): the bar does not jump from 3
  // to 5 tabs on a cold load. Known and not granted: no placeholder.
  const shown = reachable.filter((t) => !t.requires || flags === null || flags[t.requires] === true)
  const visible = shown.filter((t) => !t.requires || flags?.[t.requires] === true)
  if (visible.length < 2) return null

  return (
    <nav aria-label="أقسام الإعلام والتسويق" className={cn('relative overflow-x-auto', className)}>
      <ul className="flex w-max gap-1 rounded-2xl bg-ink-50 p-1 ring-1 ring-ink-100">
        {shown.map((t) => {
          if (t.requires && flags?.[t.requires] !== true) {
            return (
              <li key={t.href} aria-hidden="true" className="invisible" data-testid="marketing-tab-placeholder">
                <span className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 text-[13px] font-black">
                  <t.icon size={16} strokeWidth={1.8} aria-hidden="true" />
                  {t.label}
                </span>
              </li>
            )
          }
          const active = isMarketingTabActive(t, pathname)

          return (
            <li key={t.href}>
              <Link
                to={t.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 text-[13px] font-black transition emc-focus-ring',
                  active ? 'bg-white text-navy shadow-emc-xs ring-1 ring-ink-200' : 'text-ink-500 hover:bg-white/70 hover:text-navy',
                )}
              >
                <t.icon size={16} strokeWidth={1.8} aria-hidden="true" className="shrink-0" />
                {t.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
