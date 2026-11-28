/**
 * Arabic number agreement for the counters of the email pages (one / two / 3-10 / 11+ each take a different form).
 * Digits stay Latin, like every other counter of the dashboard.
 */

/** «نوع واحد» · «نوعان» · «3 أنواع» · «11 نوعًا» (subject / nominative). */
export function arTypes(n: number): string {
  if (n === 1) return 'نوع واحد'
  if (n === 2) return 'نوعان'
  if (n >= 3 && n <= 10) return `${n} أنواع`
  return `${n} نوعًا`
}

/** «نوعًا واحدًا» · «نوعين» · «3 أنواع» · «11 نوعًا» (object / accusative: «أوقفت الإدارة …»). */
export function arTypesObject(n: number): string {
  if (n === 1) return 'نوعًا واحدًا'
  if (n === 2) return 'نوعين'
  if (n >= 3 && n <= 10) return `${n} أنواع`
  return `${n} نوعًا`
}

/** «تغيير واحد غير محفوظ» · «تغييران غير محفوظان» · «3 تغييرات غير محفوظة» · «11 تغييرًا غير محفوظًا». */
export function arUnsavedChanges(n: number): string {
  if (n === 1) return 'تغيير واحد غير محفوظ'
  if (n === 2) return 'تغييران غير محفوظان'
  if (n >= 3 && n <= 10) return `${n} تغييرات غير محفوظة`
  return `${n} تغييرًا غير محفوظًا`
}
