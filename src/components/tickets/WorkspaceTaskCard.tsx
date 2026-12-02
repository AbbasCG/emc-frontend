import { CalendarClock, CheckSquare, ChevronLeft, Clock, Paperclip } from 'lucide-react'
import type { OpsTask } from '@/types/operations'
import OpsTaskStatusBadge from '@/components/operations/OpsTaskStatusBadge'
import { taskToWorkItem } from '@/lib/myWork'
import { formatDue } from '@/lib/dueDate'
import { isTaskClosed, taskAwaitsAcceptance } from '@/lib/workspaceRows'
import { taskPriorityMeta } from './workspacePriority'
import { WorkspaceKindBadge } from './WorkspaceParts'

/** The status pill of a task: «بانتظار قبولك» while it waits for the member's answer, otherwise its stage. */
export function WorkspaceTaskStatus({ task }: { task: OpsTask }) {
  if (taskAwaitsAcceptance(task)) {
    return (
      <span
        data-testid="task-status"
        className="inline-flex items-center gap-1.5 rounded-full border border-accent-500/40 bg-accent-500/10 px-3 py-1 text-xs font-semibold text-accent-800"
      >
        <Clock className="h-3.5 w-3.5 text-accent-600" aria-hidden="true" />
        <span>بانتظار قبولك</span>
      </span>
    )
  }
  if (task.acceptance_status === 'rejected') {
    return (
      <span data-testid="task-status" className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700">
        معتذر عنها
      </span>
    )
  }

  return (
    <span data-testid="task-status">
      <OpsTaskStatusBadge status={task.status} />
    </span>
  )
}

/**
 * A task in the list of «مساحة العمل المكلّف بها»: the SAME card as a ticket there (same classes, spacing, selected and
 * awaiting-accept styles). A click opens it in the detail column next to the list; nothing here navigates away.
 */
export default function WorkspaceTaskCard({
  task,
  selected,
  closedTab,
  includesTickets,
  now,
  onOpen,
}: {
  task: OpsTask
  selected: boolean
  closedTab: boolean
  /** The list holds both kinds (a technology member): the card says «مهمة». */
  includesTickets: boolean
  now: number
  onOpen: (task: OpsTask) => void
}) {
  const item = taskToWorkItem(task, { name: task.assignee_name ?? '' }, now)
  const awaitingAccept = taskAwaitsAcceptance(task)
  const isLate = item.overdue && !isTaskClosed(task)
  const priority = taskPriorityMeta(task.priority)
  const attachmentCount = task.attachments?.length ?? 0
  const checklistTotal = task.checklist_total ?? task.checklist?.length ?? 0
  const checklistDone = task.checklist_done ?? task.checklist?.filter((c) => c.done).length ?? 0

  return (
    <button
      type="button"
      data-testid="workspace-task-card"
      data-task-id={task.id}
      onClick={() => onOpen(task)}
      aria-pressed={selected}
      className={`block w-full space-y-2.5 rounded-2xl border p-4 text-right shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
        selected
          ? 'border-brand-500 bg-brand-500/5 ring-1 ring-brand-500/30'
          : isLate
          ? 'border-rose-300 bg-rose-50/40 hover:bg-rose-50'
          : awaitingAccept
          ? 'border-accent-500/50 bg-accent-500/5 hover:bg-accent-500/10'
          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
      } ${closedTab ? 'opacity-80' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          {includesTickets && <WorkspaceKindBadge kind="task" />}
          {task.department_name && <span className="truncate text-[10px] font-bold text-muted-500">{task.department_name}</span>}
        </span>
        <WorkspaceTaskStatus task={task} />
      </div>

      <p className="line-clamp-2 break-words text-sm font-bold leading-snug text-navy">{task.title}</p>

      {item.dueAt && !closedTab && (
        <p className={`flex items-center gap-1 text-[11px] font-semibold ${isLate ? 'text-rose-600' : 'text-muted-500'}`} data-testid="task-due">
          <CalendarClock className="h-3 w-3" aria-hidden="true" />
          الموعد: {formatDue(item.dueAt)}
          {isLate ? ' — متأخرة' : ''}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${priority.className}`}>{priority.label}</span>
        {checklistTotal > 0 && (
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-muted-500">
            <CheckSquare className="h-3 w-3" aria-hidden="true" />
            {checklistDone}/{checklistTotal}
          </span>
        )}
        {attachmentCount > 0 && (
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-muted-500">
            <Paperclip className="h-3 w-3" aria-hidden="true" />
            {attachmentCount}
          </span>
        )}
        <ChevronLeft className="mr-auto h-4 w-4 text-slate-300" aria-hidden="true" />
      </div>
    </button>
  )
}
