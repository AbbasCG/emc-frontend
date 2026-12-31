import { useCallback, useEffect, useRef, useState } from 'react'
import axios from 'axios'
import toast from 'react-hot-toast'
import apiClient from '@/api/axios'
import { unwrapLms } from '@/api/lmsApi'
import { normalizeOpsTask } from '@/api/normalizers/opsTask'
import { TaskApiError, taskApiMessage } from '@/api/taskErrors'
import { MANAGEMENT_ENDPOINTS, MEMBER_ENDPOINTS, type TaskEndpoints } from '@/api/taskEndpoints'
import { fetchBoardTask, knownTaskMessage, taskActionMessage, type BoardTaskCapabilities, type BoardTaskDetail, type TaskAvailableAction } from '@/api/taskActionsApi'
import type { OpsTask } from '@/types/operations'

/**
 * The answer to a deep link (`?task=`): opened (with the task's department, so the board can switch its filter to it), or why not,
 * in words the page can show as is.
 */
export type DeepLinkOpenResult =
  | { ok: true; departmentId: number | null; readOnly: boolean }
  | { ok: false; status: number | null; message: string }

function statusOf(e: unknown): number | null {
  if (e instanceof TaskApiError) return e.status
  return axios.isAxiosError(e) ? (e.response?.status ?? null) : null
}

/**
 * The read-only read of a workshop request's marketing task (GET /marketing/tasks/{id}): for the media & marketing members the
 * request page offers «فتح مهمة التسويق» to when the board does not show them the card. The server has no write route behind it,
 * so whatever it answers is shown read-only. 404 = not such a task, 403 = not a viewer of it. `meta.can_assign` (the department's
 * leader) is the one thing the window may offer: the assignment, through the board's own reassign endpoint. Absent = false.
 */
async function fetchMarketingTaskQuietly(id: number): Promise<{ task: OpsTask; canAssign: boolean }> {
  const res = await apiClient.get<unknown>(`/marketing/tasks/${id}`, { skipErrorToast: true })
  const meta = (res.data as { meta?: { can_assign?: unknown } } | null)?.meta
  return { task: normalizeOpsTask(unwrapLms<unknown>(res.data)), canAssign: meta?.can_assign === true }
}

function deepLinkMessage(e: unknown, status: number | null): string {
  // TASK_NOT_VISIBLE / TASK_NOT_FOUND carry their own Arabic sentence; the fallbacks cover an answer without one.
  if (status === 403) return knownTaskMessage(e) ?? 'هذه المهمة خارج الإدارات التي تتابعها، فلا يمكنك فتحها.'
  if (status === 404) return knownTaskMessage(e) ?? 'المهمة المطلوبة غير موجودة أو لم تعد متاحة لك.'
  return taskApiMessage(e, 'تعذّر فتح المهمة المطلوبة.')
}

const NO_CAPABILITIES: BoardTaskCapabilities = { is_mine: false, can_edit: false, can_reassign: false }

/**
 * The task drawer of the global board. Every task card the viewer sees opens through ONE read, GET /operations/work-board/tasks/{id}
 * (the server's visibility rule: their departments, their own and the tasks they created, or every task for the central roles), which
 * also says what the viewer may do now (`available_actions`) and `capabilities`. Opening changes nothing.
 *
 * The writes keep their own authorised endpoints: comments and checklist on the viewer's OWN task go through the own-only set, on
 * another person's task through the management set (the server answers 403 to whoever may not); the priority only with `can_edit`.
 * The status is never written here: it moves through the «الإجراء التالي» actions only.
 *
 * `onChanged` is called after anything the drawer saved, so the board re-reads the server's columns.
 */
export function useBoardTaskDrawer(onChanged: () => void) {
  const [selected, setSelected] = useState<OpsTask | null>(null)
  const [actions, setActions] = useState<TaskAvailableAction[]>([])
  const [capabilities, setCapabilities] = useState<BoardTaskCapabilities>(NO_CAPABILITIES)
  const [open, setOpen] = useState(false)
  /** The task was opened through the marketing read: shown, never edited (no action, checklist, comment or assignment). */
  const [readOnly, setReadOnly] = useState(false)
  /** The read-only marketing task may be assigned by this viewer (the server's `meta.can_assign`). */
  const [canAssign, setCanAssign] = useState(false)
  const readOnlyRef = useRef(false)
  const openSeq = useRef(0)
  const selectedRef = useRef<OpsTask | null>(null)
  useEffect(() => {
    selectedRef.current = selected
    readOnlyRef.current = readOnly
  })

  // Comments and checklist: the own-only endpoints on the viewer's own task, the management ones otherwise.
  const endpoints: TaskEndpoints = capabilities.is_mine ? MEMBER_ENDPOINTS : MANAGEMENT_ENDPOINTS

  const show = useCallback((d: BoardTaskDetail) => {
    setReadOnly(false)
    setCanAssign(false)
    setSelected(d.task)
    setActions(d.actions)
    setCapabilities(d.capabilities)
    setOpen(true)
  }, [])

  /**
   * Put the server's answer to an action on screen (same payload as the read) — only while THAT task is still the open one. A drawer
   * closed (or switched to another card) while the action was on its way stays as the user left it: never reopened by the answer.
   */
  const applyDetail = useCallback((d: BoardTaskDetail) => {
    if (selectedRef.current?.id !== d.task.id) return
    openSeq.current++
    show(d)
  }, [show])

  /**
   * Re-read the OPEN task after something outside the drawer changed it (claim, evaluate, reassign, lock, a 409): the drawer must not
   * keep showing the old assignee, status or actions. Same sequence as `openTask`, so a stale answer can never overwrite a newer task.
   */
  const reloadSelected = useCallback(async () => {
    const current = selectedRef.current
    if (!current) return
    const mine = ++openSeq.current
    try {
      if (readOnlyRef.current) {
        const full = await fetchMarketingTaskQuietly(current.id)
        if (mine !== openSeq.current) return
        setSelected(full.task)
        setCanAssign(full.canAssign)
        return
      }
      const d = await fetchBoardTask(current.id)
      if (mine !== openSeq.current) return
      setSelected(d.task)
      setActions(d.actions)
      setCapabilities(d.capabilities)
    } catch {
      // The drawer keeps what it shows; the board re-read already says whether the task is still there.
    }
  }, [])

  /** A card was opened: the same read as a deep link; a refusal is a toast, never a blank drawer. */
  const openTask = useCallback(async (id: number) => {
    const mine = ++openSeq.current
    try {
      const d = await fetchBoardTask(id)
      // Another card was opened (or the drawer closed) while this one loaded: its answer must not take the drawer over.
      if (mine !== openSeq.current) return
      show(d)
    } catch (e) {
      if (mine !== openSeq.current) return
      toast.error(taskActionMessage(e, 'تعذّر تحميل تفاصيل المهمة.'))
    }
  }, [show])

  /**
   * Open a task named by a link (`/dashboard/operations/board?task={id}`), not by a card. The board read decides; when it refuses
   * (403 TASK_NOT_VISIBLE / 404) the task may still be a workshop request's marketing task this viewer may SEE (the read-only
   * marketing read). A refusal is returned as a sentence instead of a toast, so the page can show it where the link landed.
   */
  const openTaskById = useCallback(async (id: number): Promise<DeepLinkOpenResult> => {
    const mine = ++openSeq.current
    try {
      const d = await fetchBoardTask(id)
      if (mine !== openSeq.current) return { ok: true, departmentId: null, readOnly: false }
      show(d)
      return { ok: true, departmentId: d.departmentId, readOnly: false }
    } catch (e) {
      // superseded by another open (or a close): nothing to say about this one
      if (mine !== openSeq.current) return { ok: true, departmentId: null, readOnly: false }
      const status = statusOf(e)
      if (status === 403 || status === 404) {
        try {
          const full = await fetchMarketingTaskQuietly(id)
          if (mine !== openSeq.current) return { ok: true, departmentId: null, readOnly: true }
          setReadOnly(true)
          setSelected(full.task)
          setCanAssign(full.canAssign)
          setActions([])
          setCapabilities(NO_CAPABILITIES)
          setOpen(true)
          return { ok: true, departmentId: null, readOnly: true }
        } catch (me) {
          if (mine !== openSeq.current) return { ok: true, departmentId: null, readOnly: false }
          const mStatus = statusOf(me)
          // «Not a marketing task» or «not a viewer of it» keeps the board's own answer (TASK_NOT_VISIBLE / TASK_NOT_FOUND); any
          // other failure (server or network) is reported as such, never as «not yours / not found».
          if (mStatus !== 403 && mStatus !== 404) return { ok: false, status: mStatus, message: deepLinkMessage(me, mStatus) }
        }
      }
      return { ok: false, status, message: deepLinkMessage(e, status) }
    }
  }, [show])

  const close = useCallback(() => {
    openSeq.current++
    // at once, not after the next render: an answer arriving in between must already see the drawer as closed
    selectedRef.current = null
    setOpen(false)
    setSelected(null)
    setActions([])
    setCapabilities(NO_CAPABILITIES)
    setReadOnly(false)
    setCanAssign(false)
  }, [])

  /** Priority (and the other details) only: a status in the patch is dropped, never sent. */
  const onPatch = useCallback(
    async (patch: Partial<OpsTask>) => {
      if (!selected || readOnly || !capabilities.can_edit) return
      const { status: _ignored, ...rest } = patch
      void _ignored
      if (Object.keys(rest).length === 0) return
      const before = selected
      setSelected({ ...selected, ...rest })
      try {
        await MANAGEMENT_ENDPOINTS.patch(selected.id, rest)
        onChanged()
      } catch (e) {
        toast.error(taskActionMessage(e, 'تعذّر حفظ التغيير.'))
        setSelected((prev) => (prev && prev.id === before.id ? before : prev))
        onChanged()
      }
    },
    [selected, readOnly, capabilities.can_edit, onChanged],
  )

  const onToggleChecklist = useCallback(
    async (itemId: number, done: boolean) => {
      if (!selected || readOnly) return
      const before = selected
      const checklist = (selected.checklist ?? []).map((c) => (c.id === itemId ? { ...c, done } : c))
      setSelected({ ...selected, checklist })
      try {
        await endpoints.setChecklistItem(selected.id, itemId, done, checklist.map((c) => ({ id: c.id, done: c.done })))
      } catch (e) {
        toast.error(taskApiMessage(e, 'تعذّر تحديث بند القائمة.'))
        setSelected((prev) => (prev && prev.id === before.id ? before : prev))
      }
    },
    [selected, endpoints, readOnly],
  )

  const onComment = useCallback(
    async (text: string) => {
      if (!selected || readOnly) return
      try {
        await endpoints.comment(selected.id, text)
      } catch (e) {
        toast.error(taskApiMessage(e, 'تعذّر إضافة التعليق.'))
        return
      }
      // The thread as the server has it now (the actions with it): a failed re-read keeps what is shown.
      try {
        const d = await fetchBoardTask(selected.id)
        if (selectedRef.current?.id !== d.task.id) return
        setSelected(d.task)
        setActions(d.actions)
        setCapabilities(d.capabilities)
      } catch {
        /* the comment is saved; the next read shows it */
      }
    },
    [selected, endpoints, readOnly],
  )

  return {
    selected,
    actions,
    capabilities,
    open,
    openTask,
    openTaskById,
    reloadSelected,
    applyDetail,
    close,
    onPatch,
    onToggleChecklist,
    onComment,
    memberView: !capabilities.can_edit,
    readOnly,
    canAssign,
  }
}
