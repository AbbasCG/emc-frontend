import { type ReactNode } from 'react'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import type { TaskActionResult, TaskAvailableAction } from '@/api/taskActionsApi'
import type { OpsTask, TaskPriority } from '@/types/operations'
import { TASK_PRIORITY_AR } from '@/data/operationsLabels'
import ChecklistEditor from './ChecklistEditor'
import CommentThread from './CommentThread'
import OpsPriorityBadge from './OpsPriorityBadge'
import OpsTaskStatusBadge from './OpsTaskStatusBadge'
import TaskNextActionCard from './TaskNextActionCard'

type Props = {
  task: OpsTask | null
  open: boolean
  onClose: () => void
  onPatch: (patch: Partial<OpsTask>) => Promise<void>
  onToggleChecklist: (id: number, done: boolean) => Promise<void>
  onComment: (text: string) => Promise<void>
  /**
   * «مهامي»: the drawer of a plain member. They may tick its checklist and comment; priority (and the other details) belong to
   * management, so they are shown, not offered as controls.
   */
  memberView?: boolean
  /** Extra controls under the details (the global board puts the management actions here, never on its cards). */
  extraActions?: ReactNode
  /**
   * What the viewer may do to the task now (the server's `available_actions`). Undefined: the «الإجراء التالي» card reads them
   * itself from GET /operations/work-board/tasks/{id} (the management pages and «مهامي» list tasks without them).
   */
  actions?: TaskAvailableAction[]
  /** An action went through: put the returned task on screen (and refresh the list / board). */
  onActionDone?: (result: TaskActionResult) => void
  /** The task changed under the user (409): read the task and the list / board again. */
  onActionStale?: () => void
}

const noop = () => {}

export default function TaskDetailPanel({
  task,
  open,
  onClose,
  onPatch,
  onToggleChecklist,
  onComment,
  memberView = false,
  extraActions,
  actions,
  onActionDone = noop,
  onActionStale = noop,
}: Props) {
  // The shell (src/components/ui/CenteredDialog.tsx) owns the window: centered, focus trapped and returned to the opener,
  // Escape for the top layer only (a decline form or a confirmation opened over it owns Escape while it is open).
  //
  // The status is NEVER picked here: it is shown, and it changes only through the «الإجراء التالي» card (a named action the server
  // offers, POST /operations/tasks/{id}/actions with the status the user saw). Opening the window changes nothing.

  return (
    <CenteredDialog
      open={open && task !== null}
      onClose={onClose}
      size="md"
      testId="task-detail-panel"
      closeLabel="إغلاق"
      eyebrow="مهمة تشغيل"
      title={task?.title ?? ''}
      headerExtra={
        task ?
          <div className="flex flex-wrap justify-end gap-2">
            <OpsTaskStatusBadge status={task.status} />
            <OpsPriorityBadge p={task.priority} />
          </div>
        : null
      }
      bodyClassName="space-y-6 bg-white"
    >
      {task && (
            <>
              <section className="text-right">
                <p className="text-xs font-black text-slate-400">الوصف</p>
                <p className="mt-2 text-sm font-medium leading-relaxed text-deepBlue/80">
                  {task.description ?? '—'}
                </p>
                <div className="mt-3 grid gap-2 text-xs font-bold text-slate-500">
                  <span>الإدارة: {task.department_name}</span>
                  <span>المسؤول: {task.assignee_name ?? '—'}</span>
                  {task.related_label && (
                    <span className="text-customBlue">مرتبط: {task.related_label}</span>
                  )}
                </div>
              </section>

              <section className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1 text-right text-xs font-black text-deepBlue" data-testid="status-readonly">
                  الحالة
                  <span className="flex items-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                    <OpsTaskStatusBadge status={task.status} />
                  </span>
                </div>
                {memberView ? (
                  <div className="grid gap-1 text-right text-xs font-black text-deepBlue" data-testid="priority-readonly">
                    الأولوية
                    <span className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-deepBlue/80">{TASK_PRIORITY_AR[task.priority]}</span>
                  </div>
                ) : (
                <label className="grid gap-1 text-right text-xs font-black text-deepBlue">
                  الأولوية
                  <select
                    value={task.priority}
                    onChange={(e) => onPatch({ priority: e.target.value as TaskPriority })}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-deepBlue"
                  >
                    {(Object.keys(TASK_PRIORITY_AR) as TaskPriority[]).map((k) => (
                      <option key={k} value={k}>
                        {TASK_PRIORITY_AR[k]}
                      </option>
                    ))}
                  </select>
                </label>
                )}
              </section>

              {task.checklist && task.checklist.length > 0 && (
                <section className="text-right">
                  <h4 className="text-xs font-black text-slate-400">قائمة التحقق</h4>
                  <div className="mt-2">
                    <ChecklistEditor items={task.checklist} onToggle={onToggleChecklist} />
                  </div>
                </section>
              )}

              <TaskNextActionCard task={task} actions={actions} onDone={onActionDone} onStale={onActionStale} />

              {extraActions}

              <CommentThread comments={task.comments ?? []} onAdd={onComment} />
            </>
      )}
    </CenteredDialog>
  )
}
