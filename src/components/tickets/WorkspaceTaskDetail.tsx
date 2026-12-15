import { CalendarClock, CheckSquare, Flag, MessageSquare, ThumbsDown, ThumbsUp, User as UserIcon } from 'lucide-react'
import type { OpsTask } from '@/types/operations'
import type { TaskActionResult } from '@/api/taskActionsApi'
import ChecklistEditor from '@/components/operations/ChecklistEditor'
import CommentThread from '@/components/operations/CommentThread'
import OpsTaskStatusBadge from '@/components/operations/OpsTaskStatusBadge'
import TaskNextActionCard from '@/components/operations/TaskNextActionCard'
import { formatDue } from '@/lib/dueDate'
import { taskToWorkItem } from '@/lib/myWork'
import { formatEstimate, hasEstimate, TASK_SCOPE_RULES } from '@/lib/taskEstimate'
import { taskAwaitsAcceptance } from '@/lib/workspaceRows'
import { InfoRow, SectionTitle, WorkspaceKindBadge } from './WorkspaceParts'
import { taskPriorityMeta } from './workspacePriority'
import { WorkspaceTaskStatus } from './WorkspaceTaskCard'

/**
 * A task opened in the detail column of «مساحة العمل المكلّف بها»: the same navy header, the same sections and the same accept
 * block as a ticket, but its own content (description, stage, checklist, discussion). It never renders ticket-only parts
 * (internal notes, deployment, attachments of a request). The stage is SHOWN, never picked: it moves only through the
 * «الإجراء التالي» card (the actions the server offers this member, POST /operations/tasks/{id}/actions with the status they saw);
 * while the task waits for their answer, the accept block above is the next step. Everything arrives as props, so the page owns the data.
 */
export default function WorkspaceTaskDetail({
  task,
  includesTickets,
  acting,
  detailLoading,
  now,
  onAccept,
  onDecline,
  onActionDone,
  onActionStale,
  onToggleChecklist,
  onComment,
}: {
  task: OpsTask
  includesTickets: boolean
  /** An accept / decline is in flight. */
  acting: boolean
  detailLoading: boolean
  now: number
  onAccept: () => void
  onDecline: () => void
  /** An action of the «الإجراء التالي» card went through (the card already said so): the page shows the returned task. */
  onActionDone: (result: TaskActionResult) => void
  /** The task changed under the member (409): the page reads it and the list again (the card already said so). */
  onActionStale: () => void
  onToggleChecklist: (id: number, done: boolean) => Promise<void>
  onComment: (text: string) => Promise<void>
}) {
  const item = taskToWorkItem(task, { name: task.assignee_name ?? '' }, now)
  const awaiting = taskAwaitsAcceptance(task)
  const priority = taskPriorityMeta(task.priority)
  const checklist = task.checklist ?? []
  const done = checklist.filter((c) => c.done).length

  return (
    <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm" data-testid="workspace-task-detail" data-task-id={task.id}>
      {/* Panel header */}
      <div className="bg-navy p-6 text-white">
        {/* the title owns the full width; the stage pill sits with the chips below it, so the title never breaks into fragments */}
        <div className="min-w-0">
          {includesTickets && <WorkspaceKindBadge kind="task" onDark />}
          <h2 tabIndex={-1} className={`${includesTickets ? 'mt-1 ' : ''}break-words text-xl font-extrabold leading-snug outline-none`}>{task.title}</h2>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <WorkspaceTaskStatus task={task} />
          <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white">{priority.label}</span>
          {task.task_scope && TASK_SCOPE_RULES[task.task_scope] && (
            <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white">{TASK_SCOPE_RULES[task.task_scope].label}</span>
          )}
          {item.dueAt && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white">
              <CalendarClock className="h-3 w-3" aria-hidden="true" />
              الموعد: {formatDue(item.dueAt)}
              {item.overdue ? ' — متأخرة' : ''}
            </span>
          )}
        </div>
      </div>

      <div className="space-y-7 p-6">
        {/* Description */}
        <section>
          <SectionTitle icon={<MessageSquare className="h-3.5 w-3.5" />}>وصف المهمة</SectionTitle>
          <p className="whitespace-pre-wrap break-words text-sm leading-7 text-slate-700">{task.description || 'لا يوجد وصف لهذه المهمة.'}</p>
        </section>

        {task.acceptance_status === 'rejected' && (
          <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4">
            <p className="mb-1 text-xs font-bold text-orange-700">اعتذرت عن هذه المهمة</p>
            {task.rejection_reason && <p className="break-words text-sm text-orange-900">{task.rejection_reason}</p>}
          </div>
        )}

        {/* ── Accept / decline (same block as a ticket's) ── */}
        {awaiting && (
          <section className="space-y-3 rounded-2xl border border-accent-500/40 bg-accent-500/5 p-5" data-testid="task-accept-block">
            <p className="text-sm font-bold text-navy">تنتظر قبولك — هل تقبل هذه المهمة؟</p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={onAccept}
                disabled={acting}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
              >
                <ThumbsUp className="h-4 w-4" aria-hidden="true" />
                قبول المهمة
              </button>
              <button
                type="button"
                onClick={onDecline}
                disabled={acting}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 py-2.5 text-sm font-bold text-white transition hover:bg-rose-700 disabled:opacity-60"
              >
                <ThumbsDown className="h-4 w-4" aria-hidden="true" />
                اعتذار / رفض المهمة
              </button>
            </div>
          </section>
        )}

        {/* ── Stage: shown, never picked; it moves only through «الإجراء التالي» (the server's actions) ── */}
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-5">
          <SectionTitle icon={<Flag className="h-3.5 w-3.5" />}>مرحلة المهمة</SectionTitle>
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700" data-testid="status-readonly">
            <span>المرحلة الحالية:</span>
            <OpsTaskStatusBadge status={task.status} />
          </div>
          {awaiting ? (
            <p className="text-xs text-muted-500" data-testid="status-hint">اقبل المهمة أولًا من الأعلى؛ بعدها تظهر هنا خطوتها التالية.</p>
          ) : (
            <TaskNextActionCard task={task} onDone={onActionDone} onStale={onActionStale} />
          )}
        </section>

        {/* ── Checklist ── */}
        {checklist.length > 0 && (
          <section>
            <SectionTitle icon={<CheckSquare className="h-3.5 w-3.5" />}>قائمة التحقق ({done}/{checklist.length})</SectionTitle>
            <ChecklistEditor items={checklist} onToggle={(id, value) => void onToggleChecklist(id, value)} disabled={awaiting} />
          </section>
        )}

        {/* ── Discussion ── */}
        <section className="border-t border-slate-100 pt-6">
          <CommentThread comments={task.comments ?? []} onAdd={onComment} />
          {detailLoading && <p className="mt-2 text-[11px] text-muted-500">جارٍ تحميل التفاصيل…</p>}
        </section>
      </div>
    </article>
  )
}

/** The third column for a task: its data, in the same card as a ticket's «بيانات التذكرة». */
export function WorkspaceTaskSidePanel({ task, now }: { task: OpsTask; now: number }) {
  const item = taskToWorkItem(task, { name: task.assignee_name ?? '' }, now)

  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="workspace-task-side">
      <SectionTitle icon={<UserIcon className="h-3.5 w-3.5" />}>بيانات المهمة</SectionTitle>
      <dl className="divide-y divide-slate-100">
        <InfoRow label="الإدارة" value={task.department_name} />
        <InfoRow label="المكلّف" value={task.assignee_name} />
        <InfoRow label="الأولوية" value={taskPriorityMeta(task.priority).label} />
        <InfoRow label="الموعد" value={item.dueAt ? formatDue(item.dueAt) : ''} />
        <InfoRow label="النقاط والمدة" value={hasEstimate({ task_points: task.points, estimated_hours: task.estimated_hours }) ? formatEstimate({ task_points: task.points, estimated_hours: task.estimated_hours }) : ''} />
        <InfoRow label="مرتبطة بـ" value={task.related_label} />
      </dl>
    </div>
  )
}
