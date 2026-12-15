/** Pure rules of the workshop request path UI (no components), shared by the panels, the public form and the tests. */

export type ScheduleChoice = { kind: 'option'; option: number } | { kind: 'custom'; date: string; time: string } | null

export type SchedulePayload = { selectedDateOption: number | null; approvedDate: string | null; approvedTime: string | null }

/** The approve payload of the operations step, or the reason it cannot be sent yet. */
export function schedulePayload(choice: ScheduleChoice): { ok: true; payload: SchedulePayload } | { ok: false; error: string } {
  if (!choice) return { ok: false, error: 'اختر أحد المواعيد المقترحة أو حدّد موعدًا جديدًا قبل القبول.' }
  if (choice.kind === 'option') return { ok: true, payload: { selectedDateOption: choice.option, approvedDate: null, approvedTime: null } }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(choice.date)) return { ok: false, error: 'اختر تاريخ الموعد الجديد.' }
  const time = choice.time.trim().slice(0, 5)
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { ok: false, error: 'وقت الموعد الجديد غير صحيح.' }
  return { ok: true, payload: { selectedDateOption: null, approvedDate: choice.date, approvedTime: time || null } }
}

export const WORKSHOP_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const WORKSHOP_IMAGE_MAX_BYTES = 5 * 1024 * 1024
export const WORKSHOP_IMAGE_ACCEPT = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp'
const EXTENSIONS = /\.(jpe?g|png|webp)$/i

/** The same rule as the server (jpg / jpeg / png / webp, at most 5 MB), so a bad file is refused before the upload. */
export function workshopImageProblem(file: File): string | null {
  const typeOk = (WORKSHOP_IMAGE_TYPES as readonly string[]).includes(file.type) || (file.type === '' && EXTENSIONS.test(file.name))
  if (!typeOk) return 'صيغة الصورة غير مدعومة. اختر صورة JPG أو PNG أو WEBP.'
  if (file.size > WORKSHOP_IMAGE_MAX_BYTES) return 'حجم الصورة أكبر من 5 ميجابايت. اختر صورة أصغر.'
  return null
}
