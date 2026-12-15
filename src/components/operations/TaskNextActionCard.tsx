import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftCircle, Loader2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { isAxiosError } from 'axios'
import type { BoardTask } from '@/api/operationsBoardApi'
import type { DepartmentMember } from '@/api/operationsReportsApi'
import {
  STALE_TASK_CODES,
  fetchBoardTask,
  performTaskAction,
  taskActionMessage,
  taskErrorCode,
  type TaskActionBody,
  type TaskActionResult,
  type TaskAvailableAction,
  type TaskEvaluationInput,
} from '@/api/taskActionsApi'
import { taskApiMessage } from '@/api/taskErrors'
import { fetchTaskScopeMembers } from '@/api/taskScopeApi'
import TaskEvaluationModal from '@/components/operations/TaskEvaluationModal'
import { useModalGuard } from '@/components/ui/modalGuard'
import { ACTION_REASON_MIN, whoActsNext } from '@/lib/taskNextAction'
import { cn } from '@/lib/utils'
import type { OpsTask } from '@/types/operations'

/** The main step first, the way out last: the colour says which button moves the work on. */
const TONE: Record<string, string> = {
  primary: 'border-deepBlue bg-deepBlue text-white hover:bg-deepBlue/90',
  positive: 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700',
  neutral: 'border-slate-200 bg-white text-deepBlue hover:border-customBlue',
  danger: 'border-rose-200 bg-white text-rose-700 hover:bg-rose-50',
}
const toneOf = (key: TaskAvailableAction['key']): string =>
  key === 'approve' || key === 'accept' ? TONE.positive
  : key === 'cancel' || key === 'decline' ? TONE.danger
  : key === 'postpone' || key === 'return_for_changes' ? TONE.neutral
  : TONE.primary

type Props = {
  /** The task as the user SEES it: its status is sent as `expected_status`. */
  task: OpsTask
  /**
   * What the viewer may do now (the server's `available_actions`). Undefined = not known by the caller: the card reads the task
   * from GET /operations/work-board/tasks/{id} itself (the management pages and «مهامي» list tasks without it).
   */
  actions?: TaskAvailableAction[]
  /** The action went through: the caller puts the returned task (and its new column) on screen. The card already said so. */
  onDone: (result: TaskActionResult) => void
  /** The task changed under the user (409): the caller reads the task and the board again. The card already said so. */
  onStale: () => void
}

/**
 * «الإجراء التالي»: the ONLY way a task's status changes from the UI. One button per action the SERVER offers this viewer now
 * (`available_actions`); each posts {action, expected_status} to POST /operations/tasks/{id}/actions. Nothing is offered on a guess.
 *
 *  - every button is disabled while one request is in flight, and a synchronous guard drops a second click before React re-renders;
 *  - `requires_reason` asks for a reason (≥ 3 characters), `requires_assignee` for a member of the task's department (the same
 *    task-scope picker the assign dialog uses), `requires_evaluation` opens the existing evaluation form, sent as the action;
 *  - 409 STATUS_ALREADY_CHANGED / ACTION_NOT_AVAILABLE: the message, then the caller re-reads; any other refusal: its message.
 */
export default function TaskNextActionCard({ task, actions, onDone, onStale }: Props) {
  const selfLoad = actions === undefined
  /** The self-loaded actions for one view of the task; `error` = the read failed for a reason other than «not yours to see». */
  const [loaded, setLoaded] = useState<{ key: string; actions: TaskAvailableAction[]; error: string | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [pending, setPending] = useState<TaskAvailableAction | null>(null)
  const [evaluating, setEvaluating] = useState<TaskAvailableAction | null>(null)
  const [reason, setReason] = useState('')
  const [assignee, setAssignee] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [members, setMembers] = useState<DepartmentMember[] | null>(null)
  const [membersError, setMembersError] = useState<string | null>(null)

  // The same task in another status (after an action, or a refresh) starts with a clean card.
  const viewKey = `${task.id}:${task.status}:${task.acceptance_status ?? ''}:${task.assignee_id ?? ''}`
  const [seenKey, setSeenKey] = useState(viewKey)
  if (seenKey !== viewKey) {
    setSeenKey(viewKey)
    setPending(null)
    setEvaluating(null)
    setReason('')
    setAssignee('')
    setFieldError(null)
  }

  const [reloadTick, setReloadTick] = useState(0)
  useEffect(() => {
    if (!selfLoad) return
    let live = true
    fetchBoardTask(task.id)
      .then((d) => {
        if (live) setLoaded({ key: viewKey, actions: d.actions, error: null })
      })
      .catch((e: unknown) => {
        if (!live) return
        const status = isAxiosError(e) ? e.response?.status : undefined
        // 403 / 404: not a card this viewer acts on: nothing is offered (the server would refuse it anyway). Anything else (network,
        // 5xx) is NOT «nothing to do»: say the actions could not be read, with a retry, never «the next step is someone else's».
        setLoaded(
          status === 403 || status === 404
            ? { key: viewKey, actions: [], error: null }
            : { key: viewKey, actions: [], error: 'تعذّر تحميل الإجراءات المتاحة لهذه المهمة. تحقّق من الاتصال ثم أعد المحاولة.' },
        )
      })

    return () => {
      live = false
    }
  }, [selfLoad, task.id, viewKey, reloadTick])

  const current = selfLoad && loaded?.key === viewKey ? loaded : null
  const loadError = current?.error ?? null
  const list = useMemo(() => (selfLoad ? (current ? current.actions : null) : actions), [selfLoad, current, actions])

  // Inside a window: closing it is blocked while an action is on its way, and a typed reason is not dropped without asking.
  useModalGuard('task-next-action', { busy, dirty: pending !== null && reason.trim() !== '' })

  const departmentId = Number(task.department_id) > 0 ? Number(task.department_id) : null
  const needsMembers = pending?.requires_assignee === true
  useEffect(() => {
    if (!needsMembers || departmentId === null) return
    let live = true
    fetchTaskScopeMembers(departmentId)
      .then((m) => {
        if (live) setMembers(m)
      })
      .catch((e: unknown) => {
        if (live) setMembersError(taskApiMessage(e, 'تعذّر تحميل أعضاء الإدارة.'))
      })

    return () => {
      live = false
    }
  }, [needsMembers, departmentId])

  /** One request at a time: true = the action went through. */
  const send = useCallback(
    async (action: TaskAvailableAction, extra: Omit<TaskActionBody, 'action' | 'expected_status'> = {}): Promise<boolean> => {
      if (busyRef.current) return false
      busyRef.current = true
      setBusy(true)
      try {
        const result = await performTaskAction(task.id, { action: action.key, expected_status: task.status, ...extra })
        toast.success(result.message)
        setPending(null)
        onDone(result)

        return true
      } catch (e) {
        toast.error(taskActionMessage(e, 'تعذّر تنفيذ الإجراء.'))
        const code = taskErrorCode(e)
        if (code && STALE_TASK_CODES.has(code)) {
          setPending(null)
          setEvaluating(null)
          if (selfLoad) setReloadTick((n) => n + 1)
          onStale()
        }

        return false
      } finally {
        busyRef.current = false
        setBusy(false)
      }
    },
    [task.id, task.status, onDone, onStale, selfLoad],
  )

  const choose = (action: TaskAvailableAction) => {
    if (busyRef.current) return
    setFieldError(null)
    if (action.requires_evaluation) {
      setEvaluating(action)
      return
    }
    if (action.requires_reason || action.requires_assignee) {
      setPending(action)
      setReason('')
      setAssignee('')
      setMembers(null)
      setMembersError(null)
      return
    }
    void send(action)
  }

  const confirmPending = () => {
    if (!pending) return
    const extra: Omit<TaskActionBody, 'action' | 'expected_status'> = {}
    if (pending.requires_reason) {
      const r = reason.trim()
      if (r.length < ACTION_REASON_MIN) {
        setFieldError('اكتب سببًا واضحًا لهذا الإجراء (3 أحرف على الأقل).')
        return
      }
      extra.reason = r
    }
    if (pending.requires_assignee) {
      if (!assignee) {
        setFieldError('اختر العضو الذي ستُسند إليه المهمة.')
        return
      }
      extra.assignee_id = Number(assignee)
    }
    setFieldError(null)
    void send(pending, extra)
  }

  // The evaluation form reads a task the way the board's dialogs do; only what it shows is filled in.
  const evalTask = useMemo<BoardTask>(
    () => ({
      id: task.id,
      title: task.title,
      description: task.description ?? null,
      priority: task.priority === 'critical' ? 'urgent' : task.priority,
      task_scope: task.task_scope ?? null,
      points: task.points ?? null,
      estimated_hours: task.estimated_hours ?? null,
      status: task.status,
      locked_at: null,
      locked_by: null,
      due_date: task.due_at ?? null,
      assigned_to: task.assignee_id ? { id: task.assignee_id, name: task.assignee_name ?? '' } : null,
    }),
    [task],
  )

  if (list === null) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 text-right" data-testid="next-action-card" aria-label="الإجراء التالي" aria-busy="true">
        <h4 className="text-xs font-black text-slate-400">الإجراء التالي</h4>
        <p className="mt-2 flex items-center gap-1.5 text-xs font-bold text-slate-400">
          <Loader2 size={13} className="animate-spin" aria-hidden="true" />
          جارٍ التحقق من الإجراءات المتاحة…
        </p>
      </section>
    )
  }

  if (loadError) {
    return (
      <section className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4 text-right" data-testid="next-action-card" aria-label="الإجراء التالي">
        <h4 className="text-xs font-black text-deepBlue">الإجراء التالي</h4>
        <p role="alert" className="mt-2 text-xs font-bold text-rose-700" data-testid="next-action-load-error">{loadError}</p>
        <button
          type="button"
          onClick={() => {
            setLoaded(null)
            setReloadTick((n) => n + 1)
          }}
          className="mt-3 rounded-xl border border-rose-200 bg-white px-3.5 py-1.5 text-xs font-black text-rose-700 transition hover:bg-rose-50"
        >
          إعادة المحاولة
        </button>
      </section>
    )
  }

  const waiting = list.length === 0 ? whoActsNext(task) : null
  if (list.length === 0 && waiting === null) return null

  return (
    <section className="rounded-2xl border border-customBlue/20 bg-customBlue/[0.03] p-4 text-right" data-testid="next-action-card" aria-label="الإجراء التالي">
      <h4 className="flex items-center gap-1.5 text-xs font-black text-deepBlue">
        <ArrowLeftCircle size={14} className="text-customBlue" aria-hidden="true" />
        الإجراء التالي
      </h4>

      {list.length === 0 ?
        <p className="mt-2 text-xs font-bold text-slate-500" data-testid="next-action-waiting">{waiting}</p>
      : <div className="mt-3 flex flex-wrap gap-2">
          {list.map((a) => (
            <button
              key={a.key}
              type="button"
              disabled={busy}
              aria-pressed={pending?.key === a.key}
              data-testid={`task-action-${a.key}`}
              onClick={() => choose(a)}
              className={cn('inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-black transition focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/60 disabled:cursor-not-allowed disabled:opacity-60', toneOf(a.key))}
            >
              {a.label}
            </button>
          ))}
        </div>
      }

      {pending ?
        <div className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-white p-3" data-testid="next-action-form">
          {pending.requires_reason ?
            <label className="grid gap-1 text-xs font-black text-deepBlue">
              السبب
              <textarea
                rows={2}
                maxLength={1000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                aria-invalid={fieldError !== null && reason.trim().length < ACTION_REASON_MIN}
                placeholder="اكتب السبب بوضوح (3 أحرف على الأقل)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-deepBlue placeholder:text-slate-400 focus:border-customBlue"
              />
            </label>
          : null}

          {pending.requires_assignee ?
            <label className="grid gap-1 text-xs font-black text-deepBlue">
              العضو
              {departmentId === null || membersError ?
                <span role="alert" className="text-xs font-bold text-rose-600" data-testid="next-action-members-error">{membersError ?? 'هذه المهمة بلا إدارة، فلا يمكن اختيار عضو لها هنا.'}</span>
              : members === null ?
                <span className="text-xs font-bold text-slate-400">جارٍ تحميل الأعضاء…</span>
              : <select
                  value={assignee}
                  onChange={(e) => setAssignee(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-deepBlue"
                >
                  <option value="">-- اختر العضو --</option>
                  {members.map((m) => {
                    const id = m.user_id ?? m.id

                    return (
                      <option key={id} value={id}>
                        {m.name} ({m.job_title ?? m.role ?? 'عضو'})
                      </option>
                    )
                  })}
                </select>
              }
            </label>
          : null}

          {fieldError ?
            <p role="alert" className="text-[11px] font-bold text-rose-600" data-testid="next-action-error">{fieldError}</p>
          : null}

          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" disabled={busy} onClick={() => setPending(null)} className="rounded-xl px-3 py-1.5 text-xs font-bold text-slate-500 hover:bg-slate-100 disabled:opacity-50">
              تراجع
            </button>
            <button
              type="button"
              disabled={busy}
              data-testid="next-action-confirm"
              onClick={confirmPending}
              className={cn('rounded-xl border px-4 py-1.5 text-xs font-black transition disabled:opacity-60', toneOf(pending.key))}
            >
              {busy ? 'جارٍ التنفيذ…' : `تأكيد: ${pending.label}`}
            </button>
          </div>
        </div>
      : null}

      <TaskEvaluationModal
        task={evalTask}
        open={evaluating !== null}
        onClose={() => setEvaluating(null)}
        onEvaluated={() => setEvaluating(null)}
        submit={(payload) => (evaluating ? send(evaluating, { evaluation: toEvaluationInput(payload) }) : Promise.resolve(false))}
      />
    </section>
  )
}

function toEvaluationInput(p: { delivered_on_time: number; quality_of_outputs: number; autonomy: number; responsiveness: number; collaboration?: number | null; collaboration_na?: boolean; feedback?: string }): TaskEvaluationInput {
  const na = p.collaboration_na === true

  return {
    delivered_on_time: p.delivered_on_time,
    quality_of_outputs: p.quality_of_outputs,
    autonomy: p.autonomy,
    responsiveness: p.responsiveness,
    collaboration: na ? null : (p.collaboration ?? null),
    collaboration_na: na,
    ...(p.feedback ? { feedback: p.feedback } : {}),
  }
}
