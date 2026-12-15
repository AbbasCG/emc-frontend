import type { FlowStepStatus } from '@/api/workshopRequestsApi'

/** «١٤ ديسمبر ٢٠٢٦» with Latin digits — a date-only value (YYYY-MM-DD) is read at local noon so it never shifts a day. */
export function formatFlowDate(raw: string | null | undefined): string {
  if (!raw) return '—'
  const datePart = raw.slice(0, 10)
  const d = new Date(`${datePart}T12:00:00`)
  if (Number.isNaN(d.getTime())) return datePart
  return new Intl.DateTimeFormat('ar', { year: 'numeric', month: 'long', day: 'numeric', numberingSystem: 'latn' }).format(d)
}

/** A moment (ISO timestamp) in the viewer's time, 24-hour, Latin digits. */
export function formatFlowDateTime(raw: string | null | undefined): string {
  if (!raw) return '—'
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return raw
  return new Intl.DateTimeFormat('ar', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    numberingSystem: 'latn',
  }).format(d)
}

/** The chip of one step: the wording the path uses everywhere, and its tone. */
export const STEP_CHIP: Record<FlowStepStatus, { label: string; tone: string }> = {
  approved: { label: 'معتمد', tone: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  rejected: { label: 'مرفوض', tone: 'bg-red-50 text-red-800 ring-red-200' },
  pending: { label: 'قيد الانتظار', tone: 'bg-amber-50 text-amber-800 ring-amber-200' },
  upcoming: { label: 'قادمة', tone: 'bg-slate-100 text-slate-600 ring-slate-200' },
  skipped: { label: 'تم التخطي — ورشة مجانية', tone: 'bg-sky-50 text-sky-800 ring-sky-200' },
  acknowledged: { label: 'تم الاطلاع', tone: 'bg-brand-50 text-brand-700 ring-brand-200' },
  returned: { label: 'أعيد', tone: 'bg-amber-50 text-amber-800 ring-amber-200' },
}

export function stepChip(status: string, serverLabel: string | null): { label: string; tone: string } {
  const known = STEP_CHIP[status as FlowStepStatus]
  return known ?? { label: serverLabel ?? status, tone: 'bg-slate-100 text-slate-600 ring-slate-200' }
}

export const ACCEPTANCE_AR: Record<string, string> = {
  pending: 'بانتظار قبول المكلّف',
  accepted: 'قبلها المكلّف',
  rejected: 'اعتذر عنها المكلّف',
}

/** The quality department's second pass: shown as its own, named step. */
export const FINAL_QUALITY_STEP = 6
export const PROGRAMS_STEP = 2
export const OPERATIONS_STEP = 3
export const FINANCE_STEP = 4
export const MARKETING_STEP = 5
export const EXECUTIVE_STEP = 7

export const OPTION_ORDINAL = ['الأول', 'الثاني', 'الثالث'] as const

export const PROGRAMS_CONSOLE_PATH = '/dashboard/admin/programs'
export const OPERATIONS_BOARD_PATH = '/dashboard/operations/board'
export const WORKSHOP_REQUESTS_PATH = '/dashboard/admin/workshop-requests'
export const REJECTION_NOTICES_PATH = '/dashboard/admin/workshop-requests/rejection-notices'

/** Who may send the final rejection notice — shown wherever a rejection is visible read-only (support viewers, other staff). */
export const REJECTION_SEND_READ_ONLY_NOTICE = 'عرض فقط — إرسال قرار الرفض لمقدم الطلب من صلاحية مدير إدارة الجودة والحوكمة أو العضو الذي فوّضه.'

export const boardTaskPath = (taskId: number) => `${OPERATIONS_BOARD_PATH}?task=${taskId}`
export const programConsolePath = (programId: number) => `${PROGRAMS_CONSOLE_PATH}?id=${programId}`
export const workshopRequestPath = (id: number) => `${WORKSHOP_REQUESTS_PATH}/${id}`
