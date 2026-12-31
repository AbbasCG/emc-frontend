import { Eye, UserPlus } from 'lucide-react'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import type { OpsTask } from '@/types/operations'
import { TASK_PRIORITY_AR, TASK_STATUS_AR } from '@/data/operationsLabels'
import { formatDateTime } from '@/components/tickets/ops/ticketOpsUi'
import ChecklistEditor from '@/components/operations/ChecklistEditor'
import OpsPriorityBadge from '@/components/operations/OpsPriorityBadge'
import OpsTaskStatusBadge from '@/components/operations/OpsTaskStatusBadge'

const MARKETING_READ_ONLY_NOTE = 'للعرض فقط — يُسند لاحقًا من اللوحة'
const MARKETING_ASSIGN_NOTE = 'للاطلاع، ويمكنك من هنا إسنادها لعضو من إدارتك.'

const noop = () => {}

type Props = {
  task: OpsTask | null
  open: boolean
  onClose: () => void
  /** The viewer leads the department and may put the task on a member (the server's `meta.can_assign`). */
  canAssign?: boolean
  /** Opens the board's own assign dialog (the page owns it). */
  onAssign?: () => void
}

/**
 * The board drawer of a workshop request's marketing task for a media & marketing member who is neither its assignee nor a
 * manager (GET /marketing/tasks/{id}, `meta.read_only`). It shows the task and offers nothing: no status, priority, checklist,
 * comment or assignment control, because the server has no write route behind this read. The one exception is the department's leader
 * (`canAssign`): they pick the member here, and the task stays read-only otherwise.
 */
export default function MarketingTaskReadOnlyDrawer({ task, open, onClose, canAssign = false, onAssign }: Props) {
  const assignable = canAssign && onAssign !== undefined
  // The shell (src/components/ui/CenteredDialog.tsx) owns the window: centered, focus trapped and returned, Escape for the top layer only.
  return (
    <CenteredDialog
      open={open && task !== null}
      onClose={onClose}
      size="md"
      testId="marketing-task-readonly"
      closeLabel="إغلاق"
      initialFocus="panel"
      eyebrow="مهمة تسويق ورشة"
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
              <p
                className="flex items-center gap-2 rounded-xl bg-sky-50 px-3 py-2 text-xs font-bold text-deepBlue ring-1 ring-sky-100"
                data-testid="marketing-readonly-note"
              >
                <Eye size={14} aria-hidden className="shrink-0 text-customBlue" />
                {assignable ? MARKETING_ASSIGN_NOTE : MARKETING_READ_ONLY_NOTE}
              </p>

              {assignable ?
                <button
                  type="button"
                  onClick={onAssign}
                  data-testid="marketing-task-assign"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-customBlue px-5 text-sm font-black text-white shadow-sm transition hover:bg-customBlue/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/60 focus-visible:ring-offset-2 sm:w-auto"
                >
                  <UserPlus size={16} aria-hidden="true" />
                  {task.assignee_id ? 'إعادة إسناد' : 'إسناد لعضو'}
                </button>
              : null}

              <section className="text-right">
                <p className="text-xs font-black text-slate-400">الوصف</p>
                <p className="mt-2 whitespace-pre-line text-sm font-medium leading-relaxed text-deepBlue/80">{task.description ?? '—'}</p>
                <dl className="mt-3 grid gap-2 text-xs font-bold text-slate-500">
                  <div className="flex gap-1"><dt>الإدارة:</dt><dd>{task.department_name || '—'}</dd></div>
                  <div className="flex gap-1"><dt>المسؤول:</dt><dd>{task.assignee_name ?? 'غير مُسندة بعد'}</dd></div>
                  <div className="flex gap-1"><dt>الحالة:</dt><dd>{TASK_STATUS_AR[task.status]}</dd></div>
                  <div className="flex gap-1"><dt>الأولوية:</dt><dd>{TASK_PRIORITY_AR[task.priority]}</dd></div>
                </dl>
              </section>

              {task.checklist && task.checklist.length > 0 && (
                <section className="text-right">
                  <h3 className="text-xs font-black text-slate-400">قائمة التحقق</h3>
                  <div className="mt-2">
                    <ChecklistEditor items={task.checklist} onToggle={noop} disabled />
                  </div>
                </section>
              )}

              {(task.comments?.length ?? 0) > 0 && (
                <section className="space-y-3 text-right">
                  <h3 className="text-xs font-black text-slate-400">المناقشات</h3>
                  <ul className="space-y-3">
                    {(task.comments ?? []).map((c) => (
                      <li key={c.id} className="rounded-xl bg-white px-3 py-2 ring-1 ring-slate-100">
                        <p className="text-[11px] font-black text-customBlue">{c.author_name}</p>
                        <p className="mt-1 text-sm font-medium text-deepBlue/85">{c.body}</p>
                        <p className="mt-1 text-[10px] text-slate-400">{c.created_at ? formatDateTime(c.created_at) : ''}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
      )}
    </CenteredDialog>
  )
}
