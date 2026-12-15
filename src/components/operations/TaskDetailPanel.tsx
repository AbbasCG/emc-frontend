import { type ReactNode } from 'react'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import type { OpsTask, TaskPriority, TaskStatus } from '@/types/operations'
import { TASK_PRIORITY_AR, TASK_STATUS_AR } from '@/data/operationsLabels'
import { STATUS_LOCK_HINT, statusControl } from '@/lib/taskStatusTransitions'
import ChecklistEditor from './ChecklistEditor'
import CommentThread from './CommentThread'
import OpsPriorityBadge from './OpsPriorityBadge'
import OpsTaskStatusBadge from './OpsTaskStatusBadge'

type Props = {
  task: OpsTask | null
  open: boolean
  onClose: () => void
  onPatch: (patch: Partial<OpsTask>) => Promise<void>
  onToggleChecklist: (id: number, done: boolean) => Promise<void>
  onComment: (text: string) => Promise<void>
  /**
   * «مهامي»: the drawer of a plain member. They may move their task between stages, tick its checklist and comment;
   * priority (and the other details) belong to management, so they are shown, not offered as controls.
   */
  memberView?: boolean
  /** Extra controls under the details (the global board puts the management actions here, never on its cards). */
  extraActions?: ReactNode
}

export default function TaskDetailPanel({
  task,
  open,
  onClose,
  onPatch,
  onToggleChecklist,
  onComment,
  memberView = false,
  extraActions,
}: Props) {
  // The shell (src/components/ui/CenteredDialog.tsx) owns the window: centered, focus trapped and returned to the opener,
  // Escape for the top layer only (a decline form or a confirmation opened over it owns Escape while it is open).

  // What the status control offers (the server's own rules, src/lib/taskStatusTransitions.ts): a list of statuses a person may pick,
  // or a read-only status with the reason (pending acceptance, a completed task for a member, an evaluation outcome on record).
  const control = task ? statusControl(task, memberView) : null
  const statusLock = control && control.mode === 'locked' ? control : null
  const statusOptions = control && control.mode === 'select' ? control.options : []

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
                {statusLock ? (
                  <div className="grid gap-1 text-right text-xs font-black text-deepBlue" data-testid="status-readonly">
                    الحالة
                    <span className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-deepBlue/80">{TASK_STATUS_AR[task.status]}</span>
                    <span className="text-[11px] font-semibold text-slate-500" data-testid="status-hint">
                      {STATUS_LOCK_HINT[statusLock.reason]}
                    </span>
                  </div>
                ) : (
                  <label className="grid gap-1 text-right text-xs font-black text-deepBlue">
                    الحالة
                    <select
                      value={task.status}
                      onChange={(e) => onPatch({ status: e.target.value as TaskStatus })}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-deepBlue"
                    >
                      {/* Only the statuses the server accepts by hand (src/lib/taskStatusTransitions.ts): «بانتظار الاعتماد» and
                          «مكتملة» are recorded by the evaluation and the HR approval, so they are never offered. */}
                      {statusOptions.map((k) => (
                        <option key={k} value={k}>
                          {TASK_STATUS_AR[k]}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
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

              {extraActions}

              <CommentThread comments={task.comments ?? []} onAdd={onComment} />
            </>
      )}
    </CenteredDialog>
  )
}
