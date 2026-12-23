import { MUSAED_SECTIONS, type MusaedKnownSection } from './musaedConfig'
import type { MusaedSectionKey } from './types'

/**
 * Dashboard route prefixes → «مساعد» section. Taken from the real routes (App.tsx, layouts/dashboardSidebar.tsx).
 * The longest matching prefix wins, matched on whole path segments (`/dashboard/hr` never matches `/dashboard/hrx`), so a
 * specific page (`/dashboard/hr/tasks`) can belong to another section than its parent. Anything else is 'general'.
 */
const ROUTE_SECTIONS: ReadonlyArray<readonly [prefix: string, section: MusaedKnownSection]> = [
  // marketing
  ['/dashboard/marketing', 'marketing'],
  // tasks & operations
  ['/dashboard/operations', 'tasks'],
  ['/dashboard/operations-manager', 'tasks'],
  ['/dashboard/ops', 'tasks'],
  ['/dashboard/workspace', 'tasks'],
  ['/dashboard/admin/tasks', 'tasks'],
  ['/dashboard/admin/operations', 'tasks'],
  ['/dashboard/hr/tasks', 'tasks'],
  ['/dashboard/executive/operations', 'tasks'],
  // tickets & support
  ['/dashboard/tickets', 'tickets'],
  ['/dashboard/support', 'tickets'],
  ['/dashboard/admin/support-tickets', 'tickets'],
  // finance
  ['/dashboard/finance', 'finance'],
  ['/dashboard/admin/finance', 'finance'],
  ['/dashboard/admin/coupons', 'finance'],
  ['/dashboard/executive/financial-requests', 'finance'],
  ['/dashboard/department/financial-requests', 'finance'],
  // HR & volunteering
  ['/dashboard/hr', 'hr'],
  ['/dashboard/admin/volunteers', 'hr'],
  ['/dashboard/admin/team-members', 'hr'],
  ['/dashboard/ops/volunteers', 'hr'],
  ['/dashboard/department/hr-requests', 'hr'],
  // programs & learning
  ['/dashboard/programs', 'programs'],
  ['/dashboard/programs-manager', 'programs'],
  ['/dashboard/admin/programs', 'programs'],
  ['/dashboard/admin/workshop-requests', 'programs'],
  ['/dashboard/admin/courses', 'programs'],
  ['/dashboard/admin/lms', 'programs'],
  ['/dashboard/executive/programs', 'programs'],
  ['/dashboard/department/programs', 'programs'],
  // quality
  ['/dashboard/quality', 'quality'],
  ['/dashboard/admin/quality', 'quality'],
]

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

export function sectionForPath(pathname: string): MusaedKnownSection {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  let best: { length: number; section: MusaedKnownSection } | null = null
  for (const [prefix, section] of ROUTE_SECTIONS) {
    if (matchesPrefix(path, prefix) && (best === null || prefix.length > best.length)) {
      best = { length: prefix.length, section }
    }
  }
  return best?.section ?? 'general'
}

function isKnownSection(key: MusaedSectionKey): key is MusaedKnownSection {
  return Object.prototype.hasOwnProperty.call(MUSAED_SECTIONS, key)
}

export function sectionLabel(key: MusaedSectionKey): string {
  return MUSAED_SECTIONS[isKnownSection(key) ? key : 'general'].label
}

export function suggestedQuestions(key: MusaedSectionKey): readonly string[] {
  return MUSAED_SECTIONS[isKnownSection(key) ? key : 'general'].questions
}
