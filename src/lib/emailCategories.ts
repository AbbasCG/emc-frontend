/**
 * The categories the email types are grouped by, in the order both email pages show them. One place, so the administrator's page and the
 * user's page group (and name) the same messages the same way. The keys are the backend's (EmailSettingsController::LABELS `category`).
 */
export const EMAIL_CATEGORY_ORDER = [
  'applications', 'support', 'courses', 'certificates',
  'users', 'calendar', 'oral_assessment', 'payments',
] as const

export const EMAIL_CATEGORY_META: Record<string, { label: string; /** Tailwind background class of the category's dot */ accent: string }> = {
  applications:     { label: 'الطلبات',         accent: 'bg-violet-500' },
  support:          { label: 'الدعم الفني',      accent: 'bg-customBlue' },
  courses:          { label: 'الدورات',          accent: 'bg-sky-500' },
  certificates:     { label: 'الشهادات',         accent: 'bg-customOrange' },
  users:            { label: 'المستخدمون',       accent: 'bg-navy' },
  calendar:         { label: 'التقويم',          accent: 'bg-emerald-500' },
  oral_assessment:  { label: 'المقابلة الشفوية', accent: 'bg-rose-500' },
  payments:         { label: 'المدفوعات',        accent: 'bg-emerald-600' },
}

/** Groups items by category in the shared order; categories the list does not know follow, in first-seen order. */
export function groupByEmailCategory<T extends { category: string }>(items: T[]): Array<{ category: string; items: T[] }> {
  const byCategory = new Map<string, T[]>()
  for (const item of items) {
    const arr = byCategory.get(item.category) ?? []
    arr.push(item)
    byCategory.set(item.category, arr)
  }
  const known = EMAIL_CATEGORY_ORDER.filter((c) => byCategory.has(c))
  const rest = [...byCategory.keys()].filter((c) => !(EMAIL_CATEGORY_ORDER as readonly string[]).includes(c))
  return [...known, ...rest].map((category) => ({ category, items: byCategory.get(category)! }))
}
