import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { AlertCircle, KanbanSquare, List, Lock, Plus, RefreshCw, Star, User, Users, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '@/contexts/AuthContext'
import { usePageAccess } from '@/contexts/PageAccessContext'
import { ASSIGNEE_WORKSPACE_LABEL, ASSIGNEE_WORKSPACE_PATH } from '@/utils/assigneeWorkspace'
import { acceptMyTask, rejectMyTask } from '@/api/tasksApi'
import { taskApiMessage } from '@/api/taskErrors'
import { TASK_ACTION_CODE_MESSAGES, type TaskActionResult } from '@/api/taskActionsApi'
import { NO_TASK_ACTIONS, type WorkBoardCard, type WorkBoardMeta, type WorkBoardScope } from '@/api/operationsWorkBoardApi'
import StatusBoard from '@/components/ui/StatusBoard'
import OpsLoadError from '@/components/operations/OpsLoadError'
import TaskCreateModal from '@/components/operations/TaskCreateModal'
import TaskDetailPanel from '@/components/operations/TaskDetailPanel'
import TaskReassignModal from '@/components/operations/TaskReassignModal'
import TaskRejectModal from '@/components/operations/TaskRejectModal'
import BoardTaskManagement from '@/components/operations/BoardTaskManagement'
import MarketingTaskReadOnlyDrawer from '@/components/workshopRequests/MarketingTaskReadOnlyDrawer'
import WorkItemCard from '@/components/operations/myWork/WorkItemCard'
import MyWorkFilters from '@/components/operations/myWork/MyWorkFilters'
import { RejectTaskModal as RejectTicketAssignmentModal } from '@/components/tickets/modals/RejectTaskModal'
import { apiMessage } from '@/services/ticketOpsService'
import { ticketService } from '@/services/ticketService'
import { useAutoRefresh } from '@/hooks/useAutoRefresh'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useNow } from '@/hooks/useNow'
import { useWorkBoard } from '@/hooks/useWorkBoard'
import { MY_WORK_COLUMNS, MY_WORK_COLUMN_LABEL, columnForTask, type MyWorkColumnKey } from '@/lib/myWorkColumns'
import { DEFAULT_WORK_FILTERS, filterWorkItems, workBoardCardToItem, type WorkFilters, type WorkItem } from '@/lib/myWork'
import { allCards, anyHasMore, cardToBoardTask, matchesQuickView, opsTaskToBoardTask, type QuickView } from '@/lib/workBoard'
import { formatDue } from '@/lib/dueDate'
import { cn } from '@/lib/utils'
import { TASK_PRIORITY_AR } from '@/data/operationsLabels'
import { useBoardTaskDrawer } from './hooks/useBoardTaskDrawer'

const OPERATIONS_BOARD_PATH = '/dashboard/operations/board'

/**
 * The roles that get the old management controls: the quick views and the lock / evaluate / claim actions inside the task drawer.
 * These are exactly the roles the server lets open ANY task (`can_open` on another person's task:
 * OperationsWorkBoard::TASK_DETAIL_ROLES), so none of those controls is a dead end. The server still decides each call.
 *
 * Creating, editing and (re)assigning a task are NOT decided here any more: they follow three grantable permissions
 * (tasks.create / tasks.update / tasks.assign), and the server tells the board what the viewer may do (`meta.task_actions`,
 * and `capabilities.can_edit` / `can_reassign` on each task card). The page shows exactly that, whatever the role.
 */
const MANAGER_ROLES = new Set(['admin', 'super_admin', 'tech_admin', 'operations_manager'])

const FIELD = 'rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-deepBlue outline-none focus:border-customBlue focus:ring-1 focus:ring-customBlue'

type ViewMode = 'kanban' | 'list'

/**
 * The department filter lives in the URL (`?department=`), so it survives opening and closing a card and every other filter, and a
 * link can carry it. No parameter = the viewer's DEFAULT department, asked for as `department_id=default` from the very first read
 * (the board never reads «every department» first, so nothing flashes); `all` = «كل الإدارات» (only when the server allows it);
 * a number = that department, sent as is (the server answers 403 DEPARTMENT_NOT_ALLOWED when it is not one of the viewer's, and the
 * page falls back to the default). Opening the board from the sidebar has no parameter, so it starts again from the default.
 *
 * Several departments: the SERVER picks the default (BoardTaskVisibility::defaultDepartment), never this page: the user's PRIMARY
 * department (user_departments.is_primary) when exactly one is marked; otherwise the FIRST by the departments' stable order
 * (sort_order, then id); one department = that one; none = no filter (a central user with no department sees everything). The
 * source comes back as `meta.default_department_source` and the page says it in a small hint when it explains the choice
 * (primary / first by order).
 */
const DEPARTMENT_PARAM = 'department'
type DepartmentParam = number | 'default' | 'all'

function parseDepartmentParam(raw: string | null): DepartmentParam {
  if (raw === 'all') return 'all'
  if (raw !== null && /^\d+$/.test(raw) && Number(raw) > 0) return Number(raw)

  return 'default'
}

type DepartmentMeta = Pick<WorkBoardMeta, 'applied_department_id' | 'default_department_id' | 'default_department_source' | 'departments' | 'all_allowed'>

/** The small line under the selector when the default needs explaining (several departments). Null = nothing to say. */
function departmentHint(meta: DepartmentMeta | null): string | null {
  if (!meta || meta.applied_department_id === null || meta.applied_department_id !== meta.default_department_id) return null
  if (meta.default_department_source === 'primary') return 'معروضة إدارتك الأساسية افتراضيًا.'
  if (meta.default_department_source === 'first_sorted') return 'لك أكثر من إدارة دون إدارة أساسية، فعُرضت أولاها بالترتيب؛ اختر غيرها من القائمة.'

  return null
}

const HAS_ARABIC = /[\u0600-\u06FF]/

function errorCopy(status: number | null): { title: string; message: string } {
  if (status === 403) return { title: 'لا تملك صلاحية عرض هذه اللوحة', message: 'تواصل مع المسؤول إن كنت تحتاجها.' }
  if (status === 429) return { title: 'طلبات كثيرة في وقت قصير', message: 'انتظر لحظات ثم أعد المحاولة.' }
  if (status === 422) return { title: 'المرشحات غير صالحة', message: 'غيّر البحث أو المرشحات ثم أعد المحاولة.' }
  if (status === 401) return { title: 'انتهت الجلسة', message: 'سجّل الدخول من جديد ثم أعد المحاولة.' }

  return { title: 'تعذّر تحميل لوحة التشغيل', message: 'حدث خطأ أثناء جلب البيانات. تحقق من الاتصال ثم حاول مرة أخرى.' }
}

/**
 * The GLOBAL operations board (/dashboard/operations/board): every operational task and every assigned ticket of every assignee,
 * in the SAME eight columns as «مهامي ومسؤولياتي» (the server decides the column with the one shared map; this page only
 * shows it), one card per item, with the same card component.
 *
 * A card is a public, read-only view. Seeing one grants nothing: the title opens the item only when the server says the viewer
 * may (`can_open`), accept / decline appear only for the real assignee, a ticket the viewer may not open is masked, and the
 * management actions of a task (lock, evaluate, claim, reassign) live inside the task's own drawer, each behind its own endpoint.
 */
export default function OperationsBoardPage() {
  const { user } = useAuth()
  const { canAccessPath } = usePageAccess()
  const canManage = MANAGER_ROLES.has(user?.role ?? '')
  // The account's EFFECTIVE permissions, the very list the server's rule reads. `can_assign` / `can_reassign` cannot tell: they are
  // also true for the leader who assigns by appointment without the key, whose note the server drops.
  const holdsTaskAssign = user?.permissions?.includes('tasks.assign') === true

  const [scope, setScope] = useState<WorkBoardScope>('all')
  const [quick, setQuick] = useState<QuickView>('all')
  const [filters, setFilters] = useState<WorkFilters>(DEFAULT_WORK_FILTERS)
  const [view, setView] = useState<ViewMode>('kanban')
  const [showCreate, setShowCreate] = useState(false)
  // The ONE form edits too: the id of the task being edited (null = none), and the card whose reassign dialog is open.
  const [editingId, setEditingId] = useState<number | null>(null)
  // Whether the open form may assign is decided ONCE, when it opens: a refresh that fails (or changes the answer) while somebody
  // is typing must not turn the assignee controls off under them and send the task unassigned.
  const [formCanAssign, setFormCanAssign] = useState(false)
  const [reassigning, setReassigning] = useState<WorkBoardCard | null>(null)
  /** The workshop marketing task (its id) whose assign dialog is open over the read-only window: assigned without a board card. */
  const [assigningMarketing, setAssigningMarketing] = useState<number | null>(null)
  const [actingKey, setActingKey] = useState<string | null>(null)
  const [decliningTask, setDecliningTask] = useState<{ id: number; title: string } | null>(null)
  const [decliningTicketId, setDecliningTicketId] = useState<number | null>(null)

  const now = useNow(60_000)
  const [searchParams] = useSearchParams()
  // The page's own query writes (`task`, `department`) go through ONE stable updater that always starts from the latest query, so two
  // writes in a row (a deep link switching the department, then a close dropping the task) never undo each other, and the effects that
  // use it do not re-run whenever the query changes.
  const location = useLocation()
  const navigate = useNavigate()
  const searchRef = useRef(location.search)
  useEffect(() => {
    searchRef.current = location.search
  }, [location.search])
  const updateParams = useCallback(
    (mutate: (p: URLSearchParams) => void) => {
      const next = new URLSearchParams(searchRef.current)
      mutate(next)
      const qs = next.toString()
      const search = qs ? `?${qs}` : ''
      if (search === searchRef.current) return
      searchRef.current = search
      navigate({ search }, { replace: true })
    },
    [navigate],
  )
  const departmentParam = parseDepartmentParam(searchParams.get(DEPARTMENT_PARAM))
  // The search goes to the server (it covers every card, not only the ones loaded) after a pause in typing.
  const search = useDebouncedValue(filters.search, 350)
  const board = useWorkBoard({ scope, kind: filters.kind, departmentId: departmentParam === 'all' ? null : departmentParam, search })
  const { columns, meta, loading, error, refresh, reload, loadMore, loadingMore, patchCard } = board
  useAutoRefresh(() => void refresh())

  // The selector keeps the LAST answer's departments while a new read is on its way (a read for another department clears `meta`).
  const [deptMeta, setDeptMeta] = useState<DepartmentMeta | null>(null)
  if (meta && (deptMeta === null || meta.applied_department_id !== deptMeta.applied_department_id || meta.departments !== deptMeta.departments || meta.all_allowed !== deptMeta.all_allowed || meta.default_department_id !== deptMeta.default_department_id)) {
    setDeptMeta({
      applied_department_id: meta.applied_department_id,
      default_department_id: meta.default_department_id,
      default_department_source: meta.default_department_source,
      departments: meta.departments,
      all_allowed: meta.all_allowed,
    })
  }
  const [deptNotice, setDeptNotice] = useState<string | null>(null)

  /** `value`: a department id, `all`, or null = back to the default (the parameter is dropped). The `task` parameter is kept. */
  const setDepartmentParam = useCallback(
    (value: string | null) => {
      updateParams((p) => {
        if (value === null) p.delete(DEPARTMENT_PARAM)
        else p.set(DEPARTMENT_PARAM, value)
      })
    },
    [updateParams],
  )

  // An explicit department the viewer may not view: the server's Arabic reason, then the default department.
  useEffect(() => {
    if (error?.code !== 'DEPARTMENT_NOT_ALLOWED') return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the refusal is said once, where the selector is, then the default is read
    setDeptNotice(error.message && HAS_ARABIC.test(error.message) ? error.message : TASK_ACTION_CODE_MESSAGES.DEPARTMENT_NOT_ALLOWED)
    setDepartmentParam(null)
  }, [error, setDepartmentParam])

  // «كل الإدارات» in a link for a viewer who may not have it: the default instead.
  useEffect(() => {
    if (meta && departmentParam === 'all' && !meta.all_allowed) setDepartmentParam(null)
  }, [meta, departmentParam, setDepartmentParam])

  const drawer = useBoardTaskDrawer(() => void refresh())
  const { openTaskById, close: closeDrawer, applyDetail, reloadSelected } = drawer

  // Deep link: `?task={id}` (e.g. «فتح مهمة التسويق» on a workshop request) opens that task's drawer on load, on reload and whenever
  // the parameter changes; closing the drawer drops the parameter. The server decides whether the viewer may open the task
  // (GET /operations/work-board/tasks/{id}); a card outside the current department opens too, and the department filter then follows
  // the task's department (when it is one the viewer may pick).
  const rawTaskParam = searchParams.get('task')
  const linkedTaskId = rawTaskParam !== null && /^\d+$/.test(rawTaskParam) && Number(rawTaskParam) > 0 ? Number(rawTaskParam) : null
  const [deepLinkError, setDeepLinkError] = useState<string | null>(null)
  const dropTaskParam = useCallback(() => updateParams((p) => p.delete('task')), [updateParams])

  /** The department of the task a link opened, waiting for the board's department list to know whether it may be picked. */
  const [linkedDepartment, setLinkedDepartment] = useState<{ id: number | null } | null>(null)

  useEffect(() => {
    if (linkedTaskId === null) return
    let alive = true
    void openTaskById(linkedTaskId).then((res) => {
      if (!alive) return
      setDeepLinkError(res.ok ? null : res.message)
      if (!res.ok) dropTaskParam()
      else if (!res.readOnly) setLinkedDepartment({ id: res.departmentId })
    })
    return () => {
      alive = false
    }
  }, [linkedTaskId, openTaskById, dropTaskParam])

  useEffect(() => {
    if (!linkedDepartment || !deptMeta) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- consumed once the department list is known
    setLinkedDepartment(null)
    const target = linkedDepartment.id
    if (target === null) {
      // A task without a department (seen by the central roles only): every department, when that is allowed.
      if (deptMeta.all_allowed && deptMeta.applied_department_id !== null) setDepartmentParam('all')
      return
    }
    // The viewer's own task in a department they do not follow stays open, without a filter the server would refuse.
    if (deptMeta.applied_department_id === target || !deptMeta.departments.some((d) => d.id === target)) return
    setDepartmentParam(String(target))
  }, [linkedDepartment, deptMeta, setDepartmentParam])

  const closeTaskDrawer = useCallback(() => {
    setAssigningMarketing(null)
    closeDrawer()
    dropTaskParam()
  }, [closeDrawer, dropTaskParam])

  /** An action answered 200: the drawer shows the returned task, its card moves to its new column at once, then a quiet re-read. */
  const onActionDone = useCallback(
    (r: TaskActionResult) => {
      applyDetail(r.detail)
      const t = r.detail.task
      patchCard(`task:${t.id}`, (c) => {
        const acceptance = t.acceptance_status ?? c.acceptance
        const pendingMine = r.detail.capabilities.is_mine && acceptance === 'pending'

        return {
          ...c,
          status: t.status,
          acceptance,
          column: columnForTask(t.status, acceptance),
          assignee: t.assignee_id ? { id: t.assignee_id, name: t.assignee_name ?? c.assignee?.name ?? '' } : null,
          is_mine: r.detail.capabilities.is_mine,
          available_actions: r.detail.actions,
          capabilities: { ...c.capabilities, can_accept: pendingMine, can_reject: pendingMine, can_edit: r.detail.capabilities.can_edit, can_reassign: r.detail.capabilities.can_reassign },
        }
      })
      void refresh()
    },
    [applyDetail, patchCard, refresh],
  )

  /** 409: what the user saw is stale; the task and the board are read again (the card already said so). */
  const onActionStale = useCallback(() => {
    void reloadSelected()
    void refresh()
  }, [reloadSelected, refresh])

  const cards = useMemo(() => allCards(columns), [columns])
  const loadedAll = !anyHasMore(columns)
  // One object per card / drawer state, so the reassign dialog does not re-read the department's members on every board refresh.
  const reassignTask = useMemo(() => (reassigning ? cardToBoardTask(reassigning, drawer.selected) : null), [reassigning, drawer.selected])

  const marketingAssignTask = useMemo(() => (drawer.readOnly && drawer.canAssign && drawer.selected ? opsTaskToBoardTask(drawer.selected) : null), [drawer.readOnly, drawer.canAssign, drawer.selected])

  // Priority, the due filter and the management quick views read fields that are already on the cards, so they filter the
  // cards that are loaded; kind, search, scope and department go to the server and change what is loaded.
  const clientFiltering = filters.priority !== 'all' || filters.due !== 'all' || quick !== 'all'
  const visible = useMemo(() => {
    const out = {} as Record<MyWorkColumnKey, WorkItem[]>
    for (const c of MY_WORK_COLUMNS) {
      const items = columns[c.key].items.filter((card) => matchesQuickView(card, quick)).map(workBoardCardToItem)
      out[c.key] = filterWorkItems(items, { ...filters, kind: 'all', search: '' }, now)
    }

    return out
  }, [columns, quick, filters, now])

  const quickCount = (v: QuickView) => cards.filter((c) => matchesQuickView(c, v)).length
  const quickLabel = (n: number) => (loadedAll ? String(n) : `${n}+`)
  const pendingAcceptance = cards.filter((c) => c.capabilities.can_accept).length

  const counts = meta?.counts ?? { all: 0, tasks: 0, tickets: 0 }
  // What the viewer may do to tasks is the server's LAST GOOD answer: nothing while it is unknown (loading, the first read failed, or
  // an answer without it). A later quiet refresh that fails keeps the cards AND this answer on screen (`error` only says the latest read failed).
  const taskActions = meta ? meta.task_actions : NO_TASK_ACTIONS
  const openCreate = () => {
    setFormCanAssign(taskActions.can_assign)
    setShowCreate(true)
  }
  const openEdit = (id: number) => {
    setFormCanAssign(taskActions.can_assign)
    setEditingId(id)
  }
  const firstLoad = loading && meta === null
  // The selector is the server's list (`meta.departments`), with «كل الإدارات» only when `meta.all_allowed`; it shows what the
  // server APPLIED. Nothing is shown before the first answer, so «كل الإدارات» never flashes.
  const departments = deptMeta?.departments ?? []
  const departmentSelectShown = deptMeta !== null && departments.length > 0
  const departmentValue =
    meta ? (meta.applied_department_id === null ? 'all' : String(meta.applied_department_id))
    : departmentParam === 'all' ? 'all'
    : typeof departmentParam === 'number' ? String(departmentParam)
    : deptMeta?.default_department_id != null ? String(deptMeta.default_department_id)
    : 'all'
  const hint = departmentHint(meta ? deptMeta : null)

  const accept = useCallback(
    async (item: WorkItem) => {
      if (actingKey) return
      setActingKey(item.key)
      try {
        if (item.kind === 'ticket') {
          await ticketService.acceptTask(item.id)
          toast.success('تم قبول التكليف — التذكرة الآن قيد تنفيذك')
        } else {
          await acceptMyTask(item.id)
          toast.success('تم قبول المهمة')
        }
        await refresh()
      } catch (e) {
        toast.error(item.kind === 'ticket' ? apiMessage(e, 'تعذّر قبول التكليف') : taskApiMessage(e, 'تعذّر قبول المهمة'))
        // The server may have changed anyway (someone reassigned it): never keep a stale card.
        void refresh()
      } finally {
        setActingKey(null)
      }
    },
    [actingKey, refresh],
  )

  const decline = (item: WorkItem) => {
    if (item.kind === 'ticket') setDecliningTicketId(item.id)
    else setDecliningTask({ id: item.id, title: item.title })
  }

  const openTask = (item: WorkItem) => void drawer.openTask(item.id)
  const cardOf = (item: WorkItem) => cards.find((c) => c.key === item.key) ?? null
  // After an edit / reassign: the board columns AND the open drawer (when there is one), so nothing keeps showing the old values.
  const afterTaskWrite = () => {
    void refresh()
    void drawer.reloadSelected()
  }
  const openedCard = drawer.selected ? cards.find((c) => c.kind === 'task' && c.id === drawer.selected!.id) : undefined

  const viewButtons: Array<{ key: ViewMode; label: string; icon: typeof List }> = [
    { key: 'kanban', label: 'لوحة', icon: KanbanSquare },
    { key: 'list', label: 'قائمة', icon: List },
  ]

  const scopeBtn = (on: boolean, tone: string) =>
    cn('flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition', on ? `${tone} text-white shadow-sm` : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100')

  const loadMoreButton = (key: MyWorkColumnKey) => {
    const col = columns[key]
    if (!col.hasMore) return null
    const remaining = Math.max(0, col.count - col.items.length)

    return (
      <button
        key={`more-${key}`}
        type="button"
        data-testid={`load-more-${key}`}
        disabled={loadingMore !== null}
        onClick={() => void loadMore(key)}
        className="w-full rounded-xl border border-dashed border-customBlue/40 bg-white px-3 py-2 text-xs font-black text-customBlue transition hover:bg-customBlue/[0.05] disabled:opacity-60"
      >
        {loadingMore === key ? 'جارٍ التحميل…' : `تحميل المزيد (${remaining.toLocaleString('en-US')})`}
      </button>
    )
  }

  // A refused department is not a broken board: it is said by the selector and the default is read instead.
  const err = error && error.code !== 'DEPARTMENT_NOT_ALLOWED' ? errorCopy(error.status) : null
  // the assignee workspace works on the same assignments from the other side; offered only to someone who may open it
  const workspaceAllowed = canAccessPath(ASSIGNEE_WORKSPACE_PATH)

  return (
    <div dir="rtl" className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 rounded-[1.6rem] bg-white p-6 shadow-sm ring-1 ring-deepBlue/[0.06] md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-customBlue/10 px-2.5 py-0.5 text-[11px] font-black text-customBlue">EMC Agile & Operations</span>
            {pendingAcceptance > 0 ?
              <span className="animate-pulse rounded-lg bg-rose-500 px-2.5 py-0.5 text-[11px] font-black text-white" data-testid="pending-acceptance">
                {pendingAcceptance} مهام بانتظار موافقتك
              </span>
            : null}
            {workspaceAllowed ?
              <Link to={ASSIGNEE_WORKSPACE_PATH} data-testid="board-workspace-link" className="inline-flex items-center gap-1 rounded-lg bg-deepBlue px-3 py-1 text-[11px] font-black text-white shadow-sm transition hover:bg-deepBlue/90">
                {ASSIGNEE_WORKSPACE_LABEL} ←
              </Link>
            : null}
          </div>
          <h1 className="mt-1.5 text-2xl font-black text-deepBlue">{scope === 'mine' ? 'لوحة الأجايل الخاصة بي' : 'لوحة التشغيل والأجايل العامة'}</h1>
          <p className="mt-1 text-xs font-semibold text-slate-500">
            {scope === 'mine' ? 'مهامك وتذاكرك المسندة إليك بحسب تطور حالاتها، بنفس أعمدة «مهامي ومسؤولياتي»' : 'كل مهام التشغيل وكل التذاكر المسندة لجميع المكلّفين، بنفس أعمدة «مهامي ومسؤولياتي»'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-1" role="group" aria-label="طريقة العرض">
            {viewButtons.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                aria-pressed={view === key}
                onClick={() => setView(key)}
                className={cn('flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-black transition', view === key ? 'bg-deepBlue text-white shadow-sm' : 'text-slate-500 hover:text-deepBlue')}
              >
                <Icon size={13} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>

          <button type="button" onClick={() => void refresh()} title="تحديث اللوحة" aria-label="تحديث اللوحة" className="rounded-xl border border-slate-200 bg-white p-2.5 text-deepBlue transition hover:bg-slate-50">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          </button>

          {taskActions.can_create ?
            <button type="button" onClick={openCreate} className="flex items-center gap-2 rounded-xl bg-deepBlue px-4 py-2.5 text-xs font-black text-white shadow-md transition hover:bg-deepBlue/90">
              <Plus size={16} aria-hidden="true" />
              إسناد مهمة جديدة
            </button>
          : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80 pb-2" role="group" aria-label="نطاق اللوحة">
        <button type="button" aria-pressed={scope === 'mine'} onClick={() => setScope('mine')} className={scopeBtn(scope === 'mine', 'bg-customBlue')}>
          <User size={13} aria-hidden="true" />
          لوحة الأجايل الخاصة بي
        </button>
        <button type="button" aria-pressed={scope === 'all'} onClick={() => setScope('all')} className={scopeBtn(scope === 'all', 'bg-deepBlue')}>
          <Users size={13} aria-hidden="true" />
          اللوحة الكاملة
        </button>

        {canManage ?
          <>
            <button
              type="button"
              aria-pressed={quick === 'pending_eval'}
              onClick={() => setQuick(quick === 'pending_eval' ? 'all' : 'pending_eval')}
              className={cn('flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black transition', quick === 'pending_eval' ? 'bg-amber-500 text-white shadow-sm' : 'bg-white text-amber-700 ring-1 ring-amber-200 hover:bg-amber-50')}
            >
              <Star size={13} aria-hidden="true" />
              بانتظار التقييم
              <span className="rounded-full bg-white px-1.5 text-[10px] font-black text-amber-700" data-testid="quick-count-pending_eval">{quickLabel(quickCount('pending_eval'))}</span>
            </button>
            {quickCount('unassigned') > 0 || quick === 'unassigned' ?
              <button
                type="button"
                aria-pressed={quick === 'unassigned'}
                onClick={() => setQuick(quick === 'unassigned' ? 'all' : 'unassigned')}
                className={cn('flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black transition', quick === 'unassigned' ? 'bg-slate-800 text-white shadow-sm' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100')}
              >
                مهام الإدارة غير المسندة
                <span className="rounded-full bg-slate-200 px-1.5 text-[10px] font-black text-slate-800" data-testid="quick-count-unassigned">{quickLabel(quickCount('unassigned'))}</span>
              </button>
            : null}
            {quickCount('rejected') > 0 || quick === 'rejected' ?
              <button
                type="button"
                aria-pressed={quick === 'rejected'}
                onClick={() => setQuick(quick === 'rejected' ? 'all' : 'rejected')}
                className={cn('flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black transition', quick === 'rejected' ? 'bg-rose-600 text-white shadow-sm' : 'bg-white text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50')}
              >
                <AlertCircle size={13} aria-hidden="true" />
                مهام مرفوضة
                <span className="rounded-full bg-rose-100 px-1.5 text-[10px] font-black text-rose-700" data-testid="quick-count-rejected">{quickLabel(quickCount('rejected'))}</span>
              </button>
            : null}
          </>
        : null}
      </div>

      <div className="space-y-2">
        <MyWorkFilters value={filters} onChange={setFilters} counts={counts} searchLabel="بحث في مهام وتذاكر اللوحة" testId="operations-board-filters" />
        {departmentSelectShown ?
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <label className="flex items-center gap-2 text-xs font-black text-deepBlue">
              الإدارة
              <select
                value={departmentValue}
                onChange={(e) => {
                  setDeptNotice(null)
                  setDepartmentParam(e.target.value)
                }}
                className={FIELD}
                aria-label="الإدارة"
                data-testid="department-filter"
              >
                {deptMeta?.all_allowed ? <option value="all">كل الإدارات</option> : null}
                {departmentValue !== 'all' && !departments.some((d) => String(d.id) === departmentValue) ?
                  <option value={departmentValue}>الإدارة المحددة</option>
                : null}
                {departments.map((d) => (
                  <option key={d.id} value={String(d.id)}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            {hint ?
              <span className="text-[11px] font-bold text-slate-400" data-testid="department-hint">{hint}</span>
            : null}
          </div>
        : null}
        {deptNotice ?
          <div role="alert" data-testid="department-error" className="flex items-start justify-between gap-3 rounded-2xl bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900 ring-1 ring-amber-200">
            <span className="min-w-0 break-words">{deptNotice}</span>
            <button type="button" onClick={() => setDeptNotice(null)} aria-label="إخفاء التنبيه" className="shrink-0 rounded-lg p-1 text-amber-900 transition hover:bg-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/60">
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        : null}
        {clientFiltering && !loadedAll ?
          <p className="text-[11px] font-bold text-slate-400" data-testid="partial-note">
            الأولوية والموعد والعروض السريعة تُطبَّق على البطاقات المحمّلة؛ حمّل المزيد من العمود لتشمل الباقي.
          </p>
        : null}
      </div>

      {deepLinkError ?
        <div role="alert" data-testid="deep-link-error" className="flex items-start justify-between gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-xs font-bold text-amber-900 ring-1 ring-amber-200">
          <span className="flex min-w-0 items-start gap-2">
            <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">{deepLinkError}</span>
          </span>
          <button type="button" onClick={() => setDeepLinkError(null)} aria-label="إخفاء التنبيه" className="shrink-0 rounded-lg p-1 text-amber-900 transition hover:bg-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/60">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      : null}

      {err ?
        <OpsLoadError compact title={err.title} message={err.message} onRetry={() => void reload()} />
      : null}

      {view === 'kanban' ?
        <StatusBoard
          ariaLabel="حالات مهام وتذاكر اللوحة"
          testId="operations-board"
          columns={MY_WORK_COLUMNS.map((col) => {
            const items = visible[col.key]

            return {
              key: col.key,
              label: col.label,
              // The column's total is the server's; with a client-side filter on it is what is shown.
              count: clientFiltering ? items.length : columns[col.key].count,
              emptyText: firstLoad ? 'جارٍ التحميل…' : col.empty,
              children: [
                ...items.map((item) => (
                  <WorkItemCard
                    key={item.key}
                    item={item}
                    busy={actingKey === item.key}
                    onAccept={(i) => void accept(i)}
                    onReject={decline}
                    onOpenTask={openTask}
                    onEdit={(i) => openEdit(i.id)}
                    onReassign={(i) => setReassigning(cardOf(i))}
                    backPath={OPERATIONS_BOARD_PATH}
                  />
                )),
                loadMoreButton(col.key),
              ],
            }
          })}
        />
      : <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm" data-testid="operations-board-list">
          <table className="w-full min-w-[56rem] text-right text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 font-black text-slate-600">
              <tr>
                <th scope="col" className="p-3.5">العنصر</th>
                <th scope="col" className="p-3.5">النوع</th>
                <th scope="col" className="p-3.5">الإدارة</th>
                <th scope="col" className="p-3.5">المكلف</th>
                <th scope="col" className="p-3.5">الحالة</th>
                <th scope="col" className="p-3.5">الأولوية</th>
                <th scope="col" className="p-3.5">الموعد</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-bold text-deepBlue">
              {MY_WORK_COLUMNS.flatMap((col) => visible[col.key]).map((t) => (
                <tr key={t.key} data-testid="work-row" data-key={t.key} className="transition hover:bg-slate-50/70">
                  <td className="p-3.5">
                    {t.masked ?
                      <span className="inline-flex items-center gap-1 text-slate-400" data-testid="masked-row">
                        <Lock size={11} aria-hidden="true" />
                        {t.title}
                        {/* The server's placeholder usually says it already; the hint is added only when it does not. */}
                        {t.title.includes('محجوب') ? null : ' · بيانات محجوبة'}
                      </span>
                    : t.kind === 'ticket' && t.canOpen ?
                      <Link to={`/dashboard/tickets/${t.id}`} state={{ from: OPERATIONS_BOARD_PATH }} className="font-black text-customBlue hover:underline" aria-label={`فتح التذكرة ${t.reference ?? t.id}: ${t.title}`}>
                        {t.reference ? <span className="me-2 font-mono text-[11px]">{t.reference}</span> : null}
                        {t.title}
                      </Link>
                    : t.kind === 'task' && t.canOpen ?
                      <button type="button" onClick={() => openTask(t)} className="text-start font-black text-customBlue hover:underline">{t.title}</button>
                    : <span className="font-black">{t.title}</span>}
                  </td>
                  <td className="p-3.5">{t.kind === 'ticket' ? 'تذكرة' : 'مهمة'}</td>
                  <td className="p-3.5 text-slate-500">{t.departmentName ?? '—'}</td>
                  <td className="p-3.5">{t.assigneeName}</td>
                  <td className="p-3.5"><span className="rounded-lg bg-slate-100 px-2 py-1 text-[10px]">{MY_WORK_COLUMN_LABEL[t.column]}</span></td>
                  <td className="p-3.5">{TASK_PRIORITY_AR[t.priority]}</td>
                  <td className={cn('p-3.5 tabular-nums', t.overdue && 'text-rose-700')}>{t.masked ? '—' : t.dueAt ? formatDue(t.dueAt) : 'بلا موعد'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loadedAll ?
            <div className="border-t border-slate-100 p-3 text-center">
              <button
                type="button"
                data-testid="load-more-all"
                disabled={loadingMore !== null}
                onClick={() => void MY_WORK_COLUMNS.filter((c) => columns[c.key].hasMore).reduce<Promise<void>>((p, c) => p.then(() => loadMore(c.key)), Promise.resolve())}
                className="rounded-xl border border-dashed border-customBlue/40 px-4 py-2 text-xs font-black text-customBlue hover:bg-customBlue/[0.05] disabled:opacity-60"
              >
                تحميل المزيد
              </button>
            </div>
          : null}
        </div>}

      {/* A workshop request's marketing task opened by a media & marketing member who neither holds nor manages it: shown only (its
          department's leader may also assign it, through the board's own dialog). */}
      <MarketingTaskReadOnlyDrawer
        task={drawer.selected}
        open={drawer.open && drawer.readOnly}
        onClose={closeTaskDrawer}
        canAssign={drawer.canAssign}
        onAssign={() => setAssigningMarketing(drawer.selected?.id ?? null)}
      />

      <TaskDetailPanel
        task={drawer.selected}
        open={drawer.open && !drawer.readOnly}
        onClose={closeTaskDrawer}
        onPatch={drawer.onPatch}
        memberView={drawer.memberView}
        onToggleChecklist={drawer.onToggleChecklist}
        onComment={drawer.onComment}
        actions={drawer.actions}
        onActionDone={onActionDone}
        onActionStale={onActionStale}
        extraActions={openedCard && (canManage || openedCard.capabilities.can_edit || openedCard.capabilities.can_reassign) ? <BoardTaskManagement
            card={openedCard}
            detail={drawer.selected}
            canManage={canManage}
            onChanged={afterTaskWrite}
            onEdit={(c) => openEdit(c.id)}
            onReassign={(c) => setReassigning(c)}
          /> : null}
      />

      <TaskCreateModal
        open={showCreate || editingId !== null}
        editTaskId={editingId}
        canAssign={formCanAssign}
        onClose={() => {
          setShowCreate(false)
          setEditingId(null)
        }}
        onCreated={() => (editingId !== null ? afterTaskWrite() : void reload())}
      />

      <TaskReassignModal
        task={reassignTask}
        open={reassigning !== null}
        onClose={() => setReassigning(null)}
        onReassigned={afterTaskWrite}
        canSendNotes={holdsTaskAssign}
      />

      <TaskReassignModal
        task={marketingAssignTask}
        open={marketingAssignTask !== null && marketingAssignTask.id === assigningMarketing}
        onClose={() => setAssigningMarketing(null)}
        onReassigned={afterTaskWrite}
        onFailed={afterTaskWrite}
        canSendNotes={holdsTaskAssign}
      />

      <TaskRejectModal task={decliningTask} open={decliningTask !== null} onClose={() => setDecliningTask(null)} onRejected={() => void refresh()} reject={rejectMyTask} onFailed={() => void refresh()} />

      {decliningTicketId !== null ?
        <RejectTicketAssignmentModal
          ticketId={decliningTicketId}
          onClose={() => setDecliningTicketId(null)}
          onFailed={() => void refresh()}
          onSuccess={() => {
            setDecliningTicketId(null)
            void refresh()
          }}
        />
      : null}
    </div>
  )
}

