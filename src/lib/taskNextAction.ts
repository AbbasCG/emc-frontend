import type { OpsTask } from '@/types/operations'

/** The shortest reason the server accepts for an action that needs one (TaskActionService: REASON_REQUIRED under 3 characters). */
export const ACTION_REASON_MIN = 3

/**
 * Who acts next when the viewer has nothing to do: one short line, never a dead control. Null = say nothing.
 */
export function whoActsNext(task: Pick<OpsTask, 'status' | 'acceptance_status' | 'assignee_id' | 'assignee_name'>): string | null {
  if (task.status === 'completed') return 'المهمة مكتملة، ولا إجراء متبقٍّ عليها.'
  if (task.status === 'cancelled') return 'المهمة ملغاة؛ يستأنفها مسؤول الإدارة إن لزم.'
  if (task.acceptance_status === 'rejected') return 'اعتذر العضو عن المهمة؛ بانتظار إعادة إسنادها من مسؤول الإدارة.'
  if (!task.assignee_id) return 'بانتظار إسناد المهمة لعضو من مسؤول الإدارة.'
  if (task.acceptance_status === 'pending') return `بانتظار رد ${task.assignee_name ?? 'العضو المكلّف'} على المهمة (قبول أو اعتذار).`
  if (task.status === 'needs_evaluation') return 'بانتظار تقييم مسؤول الإدارة واعتماده.'
  if (task.status === 'waiting_approval') return 'بانتظار الاعتماد النهائي من الموارد البشرية.'
  if (task.status === 'postponed') return 'المهمة مؤجلة؛ يستأنفها المكلّف أو مسؤول الإدارة.'

  return task.assignee_name ? `الخطوة التالية عند المكلّف: ${task.assignee_name}.` : null
}
