import type { TaskPriority } from '@/types/operations'
import type { TicketPriority } from '@/types/ticket'

// Priority chips of «مساحة العمل المكلّف بها»: ticket priorities keep their colours and wording; a task priority is shown with the very same chip.

export const PRIORITY_META: Record<TicketPriority, { label: string; className: string }> = {
  LOW:      { label: 'أولوية منخفضة', className: 'bg-slate-100 text-slate-600 border-slate-200' },
  MEDIUM:   { label: 'أولوية متوسطة', className: 'bg-sky-50 text-sky-700 border-sky-200' },
  HIGH:     { label: 'أولوية عالية',  className: 'bg-orange-50 text-orange-700 border-orange-200' },
  CRITICAL: { label: 'أولوية حرجة',   className: 'bg-rose-50 text-rose-700 border-rose-200' },
}

const TASK_TO_TICKET_PRIORITY: Record<TaskPriority, TicketPriority> = { low: 'LOW', medium: 'MEDIUM', high: 'HIGH', critical: 'CRITICAL' }

export const taskPriorityMeta = (p: TaskPriority): { label: string; className: string } => PRIORITY_META[TASK_TO_TICKET_PRIORITY[p]] ?? PRIORITY_META.MEDIUM
