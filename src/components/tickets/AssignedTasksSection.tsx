import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import toast from 'react-hot-toast'
import { ClipboardList, ExternalLink, KanbanSquare, RefreshCw } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { usePageAccess } from '@/contexts/PageAccessContext'
import TaskDetailPanel from '@/components/operations/TaskDetailPanel'
import TaskRejectModal from '@/components/operations/TaskRejectModal'
import WorkItemCard from '@/components/operations/myWork/WorkItemCard'
import { acceptMyTask, rejectMyTask } from '@/api/tasksApi'
import { taskApiMessage } from '@/api/taskErrors'
import { MEMBER_ENDPOINTS } from '@/api/taskEndpoints'
import { useNow } from '@/hooks/useNow'
import { useAutoRefresh } from '@/hooks/useAutoRefresh'
import { hideOwnedParents, taskToWorkItem, type WorkItem } from '@/lib/myWork'
import { ASSIGNEE_WORKSPACE_PATH } from '@/utils/assigneeWorkspace'
import { useTasksWorkspace } from '@/pages/operations/hooks/useTasksWorkspace'

const BOARD_PATH = '/dashboard/operations/board'
const MY_TASKS_PATH = '/dashboard/admin/tasks/my'

/** The columns that still need the member's attention; finished, postponed and declined tasks live on «مهامي ومسؤولياتي». */
const OPEN_COLUMNS = new Set(['ideas', 'pending', 'planning', 'in_progress', 'review'])

/**
 * «المهام المسندة إليّ» inside the assignee workspace: the member's own tasks (group tasks they take part in included), next to
 * the tickets assigned to them, with the same accept / decline / open actions. It reads the own-only member endpoints
 * (`/my-work/tasks`), which any signed-in member may use; nothing here widens what the member can see.
 */
export default function AssignedTasksSection() {
  const { user } = useAuth()
  const { canAccessPath } = usePageAccess()
  const ws = useTasksWorkspace('mine', MEMBER_ENDPOINTS)
  const [actingKey, setActingKey] = useState<string | null>(null)
  const [declining, setDeclining] = useState<{ id: number; title: string } | null>(null)
  const now = useNow(60_000)
  const me = useMemo(() => ({ name: user?.name?.trim() || 'أنت' }), [user?.name])

  useAutoRefresh(() => void ws.refresh())

  const items = useMemo(
    () => hideOwnedParents(ws.tasks).map((t) => taskToWorkItem(t, me, now)).filter((i) => OPEN_COLUMNS.has(i.column)),
    [ws.tasks, me, now],
  )

  const accept = async (item: WorkItem) => {
    if (actingKey) return
    setActingKey(item.key)
    try {
      // the server moves an idea / under-review task to planning when it is accepted; show that at once
      const raw = ws.tasks.find((t) => t.id === item.id)
      const movesToPlanning = raw !== undefined && (raw.status === 'idea' || raw.status === 'under_review')
      await acceptMyTask(item.id)
      toast.success(movesToPlanning ? 'تم قبول المهمة ونُقلت إلى مهامك' : 'تم قبول المهمة')
      ws.patchLocal(item.id, { acceptance_status: 'accepted', ...(movesToPlanning ? { status: 'planning' as const } : {}) })
      await ws.refresh()
    } catch (e) {
      toast.error(taskApiMessage(e, 'تعذّر قبول المهمة'))
      // the server may have changed anyway (someone reassigned it): never keep a stale card
      void ws.refresh()
    } finally {
      setActingKey(null)
    }
  }

  const openTask = (item: WorkItem) => {
    const t = ws.tasks.find((x) => x.id === item.id)
    if (t) void ws.openTask(t)
  }

  const boardAllowed = canAccessPath(BOARD_PATH)

  return (
    <section aria-label="المهام المسندة إليّ" data-testid="assigned-tasks-section" className="space-y-3 rounded-3xl border border-line bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-black text-navy">
          <ClipboardList size={17} className="text-brand-600" aria-hidden="true" />
          المهام المسندة إليّ
          {!ws.loading && !ws.error ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-muted-500" data-testid="assigned-tasks-count">{items.length}</span> : null}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {boardAllowed ? (
            <Link to={BOARD_PATH} className="inline-flex items-center gap-1.5 rounded-lg bg-navy px-3 py-1.5 text-[11px] font-black text-white transition hover:opacity-90" data-testid="workspace-board-link">
              <KanbanSquare size={13} aria-hidden="true" />
              لوحة العمليات
              <ExternalLink size={11} aria-hidden="true" />
            </Link>
          ) : null}
          <Link to={MY_TASKS_PATH} className="text-[11px] font-black text-brand-600 hover:underline">كل مهامي ومسؤولياتي ←</Link>
          <button type="button" onClick={() => void ws.refresh()} className="inline-flex items-center gap-1 text-[11px] font-bold text-muted-500 hover:text-navy" aria-label="تحديث المهام">
            <RefreshCw size={12} className={ws.loading ? 'animate-spin' : ''} aria-hidden="true" />
            تحديث
          </button>
        </div>
      </div>

      {ws.error ? (
        <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700" data-testid="assigned-tasks-error">
          {items.length > 0 ? 'تعذّر تحديث المهام؛ المعروض آخر ما وصلنا. تحقق من الاتصال ثم أعد المحاولة.' : 'تعذّر تحميل المهام المسندة إليك. تحقق من الاتصال ثم أعد المحاولة.'}
        </p>
      ) : null}

      {ws.error && items.length === 0 ? null : ws.loading && items.length === 0 ? (
        <p role="status" className="text-xs font-semibold text-muted-500">جاري تحميل المهام…</p>
      ) : items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-3 text-center text-xs font-bold text-muted-500" data-testid="assigned-tasks-empty">
          لا مهام مفتوحة مسندة إليك الآن. ستظهر هنا فور إسنادها لك.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <WorkItemCard
              key={item.key}
              item={item}
              busy={actingKey === item.key}
              onAccept={(i) => void accept(i)}
              onReject={(i) => setDeclining({ id: i.id, title: i.title })}
              onOpenTask={openTask}
              backPath={ASSIGNEE_WORKSPACE_PATH}
            />
          ))}
        </div>
      )}

      {ws.truncated ? (
        <p role="status" className="text-[11px] font-bold text-amber-700" data-testid="assigned-tasks-truncated">
          يوجد المزيد من المهام — المعروض أحدث المهام المسندة إليك فقط. باقيها في «مهامي ومسؤولياتي».
        </p>
      ) : null}

      <TaskDetailPanel
        task={ws.selected}
        open={ws.panelOpen}
        onClose={ws.closePanel}
        onPatch={async (patch) => {
          await ws.onPatch(patch)
          await ws.refresh()
        }}
        memberView={!ws.canEditDetails}
        onToggleChecklist={ws.onToggleChecklist}
        onComment={ws.onComment}
      />

      <TaskRejectModal
        task={declining}
        open={declining !== null}
        onClose={() => setDeclining(null)}
        onRejected={() => void ws.refresh()}
        reject={rejectMyTask}
        onFailed={() => void ws.refresh()}
      />
    </section>
  )
}
