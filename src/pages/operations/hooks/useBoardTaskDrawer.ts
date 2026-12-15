import { useCallback, useEffect, useRef, useState } from 'react'
import axios from 'axios'
import toast from 'react-hot-toast'
import apiClient from '@/api/axios'
import { unwrapLms } from '@/api/lmsApi'
import { normalizeOpsTask } from '@/api/normalizers/opsTask'
import { TaskApiError, taskApiMessage } from '@/api/taskErrors'
import { MANAGEMENT_ENDPOINTS, MEMBER_ENDPOINTS, type TaskEndpoints } from '@/api/taskEndpoints'
import type { OpsTask } from '@/types/operations'

/** The answer to a deep link (`?task=`): opened, or why not, in words the page can show as is. */
export type DeepLinkOpenResult = { ok: true } | { ok: false; status: number | null; message: string }

function statusOf(e: unknown): number | null {
  if (e instanceof TaskApiError) return e.status
  return axios.isAxiosError(e) ? (e.response?.status ?? null) : null
}

/** The management read of one task, without the global error toast: the deep link explains its own failure. */
async function fetchManagedTaskQuietly(id: number): Promise<OpsTask> {
  const res = await apiClient.get<unknown>(`/operations/tasks/${id}`, { skipErrorToast: true })
  return normalizeOpsTask(unwrapLms<unknown>(res.data))
}

/**
 * The read-only read of a workshop request's marketing task (GET /marketing/tasks/{id}): for the media & marketing members the
 * request page offers «فتح مهمة التسويق» to, who are neither its assignee nor a manager. The server has no write route behind it,
 * so whatever it answers is shown read-only. 404 = not such a task, 403 = not a viewer of it.
 */
async function fetchMarketingTaskQuietly(id: number): Promise<OpsTask> {
  const res = await apiClient.get<unknown>(`/marketing/tasks/${id}`, { skipErrorToast: true })
  return normalizeOpsTask(unwrapLms<unknown>(res.data))
}

function deepLinkMessage(e: unknown, status: number | null): string {
  if (status === 403) return 'لا يمكنك فتح هذه المهمة: ليست مسندة إليك، ولا تملك صلاحية عرض مهام الآخرين على اللوحة.'
  if (status === 404) return 'المهمة المطلوبة غير موجودة أو لم تعد متاحة لك.'
  return taskApiMessage(e, 'تعذّر فتح المهمة المطلوبة.')
}

/**
 * The task drawer of the global board. A card only says WHICH task and whether the viewer may open it; the task itself is read
 * through the existing authorised endpoints: the own-only set for the viewer's own assignment, the management set (role-gated
 * by the server, which answers 403 to anyone else) for another person's task. Nothing from the card is trusted for the content.
 *
 * `onChanged` is called after anything the drawer saved, so the board re-reads the server's columns.
 */
export function useBoardTaskDrawer(onChanged: () => void) {
  const [selected, setSelected] = useState<OpsTask | null>(null)
  const [endpoints, setEndpoints] = useState<TaskEndpoints>(MEMBER_ENDPOINTS)
  const [open, setOpen] = useState(false)
  /** The task was opened through the marketing read: shown, never edited (no status, checklist, comment or assignment). */
  const [readOnly, setReadOnly] = useState(false)
  const readOnlyRef = useRef(false)
  const openSeq = useRef(0)
  const selectedRef = useRef<OpsTask | null>(null)
  const endpointsRef = useRef<TaskEndpoints>(MEMBER_ENDPOINTS)
  useEffect(() => {
    selectedRef.current = selected
    endpointsRef.current = endpoints
    readOnlyRef.current = readOnly
  })

  /**
   * Re-read the OPEN task after something outside the drawer changed it (claim, evaluate, reassign, lock): the drawer must not
   * keep showing the old assignee or status. Same sequence as `openTask`, so a stale answer can never overwrite a newer task.
   */
  const reloadSelected = useCallback(async () => {
    const current = selectedRef.current
    if (!current) return
    const mine = ++openSeq.current
    try {
      const full = readOnlyRef.current ? await fetchMarketingTaskQuietly(current.id) : await endpointsRef.current.fetchOne(current.id)
      if (mine !== openSeq.current) return
      setSelected(full)
    } catch {
      // The drawer keeps what it shows; the board re-read already says whether the task is still there.
    }
  }, [])

  const openTask = useCallback(async (id: number, own: boolean) => {
    const ep = own ? MEMBER_ENDPOINTS : MANAGEMENT_ENDPOINTS
    const mine = ++openSeq.current
    try {
      const full = await ep.fetchOne(id)
      // Another card was opened (or the drawer closed) while this one loaded: its answer must not take the drawer over.
      if (mine !== openSeq.current) return
      setEndpoints(ep)
      setReadOnly(false)
      setSelected(full)
      setOpen(true)
    } catch (e) {
      if (mine !== openSeq.current) return
      // The reason is said (a 403 for a task the viewer may not open is a 403), never a blank drawer.
      toast.error(taskApiMessage(e, 'تعذّر تحميل تفاصيل المهمة.'))
    }
  }, [])

  /**
   * Open a task named by a link (`/dashboard/operations/board?task={id}`), not by a card: the viewer's role picks the authorised
   * read (the management one for the roles the server lets open any task, the own-only one otherwise), the server still decides,
   * and a refusal is returned as a sentence instead of a toast, so the page can show it where the link landed.
   */
  const openTaskById = useCallback(async (id: number, canOpenAnyTask: boolean): Promise<DeepLinkOpenResult> => {
    const ep = canOpenAnyTask ? MANAGEMENT_ENDPOINTS : MEMBER_ENDPOINTS
    const fetchOne = canOpenAnyTask ? fetchManagedTaskQuietly : MEMBER_ENDPOINTS.fetchOne
    const mine = ++openSeq.current
    try {
      const full = await fetchOne(id)
      if (mine !== openSeq.current) return { ok: true }
      setEndpoints(ep)
      setReadOnly(false)
      setSelected(full)
      setOpen(true)
      return { ok: true }
    } catch (e) {
      // superseded by another open (or a close): nothing to say about this one
      if (mine !== openSeq.current) return { ok: true }
      const status = statusOf(e)
      // Not the viewer's own task and not one they manage: it may still be a workshop request's marketing task they may see.
      if (status === 403 || status === 404) {
        try {
          const full = await fetchMarketingTaskQuietly(id)
          if (mine !== openSeq.current) return { ok: true }
          setEndpoints(MEMBER_ENDPOINTS)
          setReadOnly(true)
          setSelected(full)
          setOpen(true)
          return { ok: true }
        } catch (me) {
          if (mine !== openSeq.current) return { ok: true }
          const mStatus = statusOf(me)
          // A marketing task this viewer may not see is a refusal; «not a marketing task» keeps the first answer; any other
          // failure (server or network) is reported as such, never as «not yours / not found».
          if (mStatus === 403) return { ok: false, status: 403, message: deepLinkMessage(me, 403) }
          if (mStatus !== 404) return { ok: false, status: mStatus, message: deepLinkMessage(me, mStatus) }
        }
      }
      return { ok: false, status, message: deepLinkMessage(e, status) }
    }
  }, [])

  const close = useCallback(() => {
    openSeq.current++
    setOpen(false)
    setSelected(null)
    setReadOnly(false)
  }, [])

  const onPatch = useCallback(
    async (patch: Partial<OpsTask>) => {
      if (!selected || readOnly) return
      const before = selected
      setSelected({ ...selected, ...patch })
      try {
        await endpoints.patch(selected.id, patch)
        onChanged()
      } catch (e) {
        toast.error(taskApiMessage(e, 'تعذّر حفظ التغيير.'))
        setSelected((prev) => (prev && prev.id === before.id ? before : prev))
        onChanged()
      }
    },
    [selected, endpoints, readOnly, onChanged],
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
        setSelected(await endpoints.fetchOne(selected.id))
      } catch (e) {
        toast.error(taskApiMessage(e, 'تعذّر إضافة التعليق.'))
      }
    },
    [selected, endpoints, readOnly],
  )

  return { selected, open, openTask, openTaskById, reloadSelected, close, onPatch, onToggleChecklist, onComment, memberView: !endpoints.canEditDetails, readOnly }
}
