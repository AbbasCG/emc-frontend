import axios from 'axios'
import apiClient from './axios'
import { unwrapLms } from './lmsApi'
import { normalizeOpsTask } from './normalizers/opsTask'
import { taskApiMessage } from './taskErrors'
import type { OpsTask } from '@/types/operations'

/**
 * A task's status changes ONLY through a named action (backend App\Services\TaskActionService):
 *
 *   GET  /operations/work-board/tasks/{id}   the task for whoever sees its card on the board (the drawer and the `?task=` deep
 *                                            link): the task, its department, what the viewer may do NOW (`available_actions`)
 *                                            and `capabilities`. Reading never changes anything.
 *   POST /operations/tasks/{id}/actions      {action, expected_status, reason?, assignee_id?, evaluation?}: the same payload back.
 *
 * `expected_status` is the status the user SAW: a second click, or someone else moving the task first, answers
 * 409 STATUS_ALREADY_CHANGED instead of applying the action twice.
 */

export type TaskActionKey =
  | 'assign'
  | 'accept'
  | 'decline'
  | 'start_execution'
  | 'submit_for_review'
  | 'approve'
  | 'return_for_changes'
  | 'postpone'
  | 'cancel'
  | 'resume'

export interface TaskAvailableAction {
  key: TaskActionKey
  /** The server's Arabic label («بدء التنفيذ», «الاعتماد النهائي»...): shown as is. */
  label: string
  /** The status the task lands in, or null when the action changes the acceptance only (assign / accept / decline). */
  target_status: string | null
  requires_reason: boolean
  requires_assignee: boolean
  requires_evaluation: boolean
}

export interface TaskEvaluationInput {
  delivered_on_time: number
  quality_of_outputs: number
  autonomy: number
  responsiveness: number
  /** 1..5, or null with `collaboration_na: true` («لا ينطبق»). */
  collaboration: number | null
  collaboration_na: boolean
  feedback?: string
}

export interface TaskActionBody {
  action: TaskActionKey
  expected_status: string
  reason?: string
  assignee_id?: number
  evaluation?: TaskEvaluationInput
}

export interface BoardTaskCapabilities {
  is_mine: boolean
  can_edit: boolean
  can_reassign: boolean
}

export interface BoardTaskDetail {
  task: OpsTask
  /** The task's department (null = none): the board switches its department filter to it on a deep link. */
  departmentId: number | null
  actions: TaskAvailableAction[]
  capabilities: BoardTaskCapabilities
}

export interface TaskActionResult {
  message: string
  detail: BoardTaskDetail
  fromStatus: string | null
  toStatus: string | null
}

const KEYS: readonly TaskActionKey[] = ['assign', 'accept', 'decline', 'start_execution', 'submit_for_review', 'approve', 'return_for_changes', 'postpone', 'cancel', 'resume']

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)
const idOrNull = (v: unknown): number | null => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) || Number(v) <= 0 ? null : Number(v))

/** `available_actions` from whatever the server sent: an unknown key or a malformed item is dropped, never guessed. */
export function normalizeAvailableActions(raw: unknown): TaskAvailableAction[] {
  if (!Array.isArray(raw)) return []

  return raw
    .map((x) => {
      const a = rec(x)
      const key = KEYS.find((k) => k === a.key)
      if (!key) return null

      return {
        key,
        label: typeof a.label === 'string' && a.label !== '' ? a.label : key,
        target_status: strOrNull(a.target_status),
        requires_reason: a.requires_reason === true,
        requires_assignee: a.requires_assignee === true,
        requires_evaluation: a.requires_evaluation === true,
      } satisfies TaskAvailableAction
    })
    .filter((a): a is TaskAvailableAction => a !== null)
}

/** The `data` of GET work-board/tasks/{id} (and of a successful action). */
export function normalizeBoardTaskDetail(data: unknown, meta?: unknown): BoardTaskDetail {
  const d = rec(data)
  const caps = rec(d.capabilities)

  return {
    task: normalizeOpsTask(d),
    departmentId: idOrNull(rec(meta).department_id ?? d.department_id),
    actions: normalizeAvailableActions(d.available_actions),
    capabilities: { is_mine: caps.is_mine === true, can_edit: caps.can_edit === true, can_reassign: caps.can_reassign === true },
  }
}

export async function fetchBoardTask(id: number): Promise<BoardTaskDetail> {
  // The board explains a refusal itself (inline on a deep link, a toast on a card): no global error toast on top.
  const res = await apiClient.get<unknown>(`/operations/work-board/tasks/${id}`, { skipErrorToast: true })
  const body = rec(res.data)

  return normalizeBoardTaskDetail(unwrapLms<unknown>(res.data), body.meta)
}

export async function performTaskAction(id: number, body: TaskActionBody): Promise<TaskActionResult> {
  const res = await apiClient.post<unknown>(`/operations/tasks/${id}/actions`, body, { skipErrorToast: true })
  const b = rec(res.data)
  const meta = rec(b.meta)
  const detail = normalizeBoardTaskDetail(b.data)

  return {
    message: typeof b.message === 'string' && b.message !== '' ? b.message : 'تم تنفيذ الإجراء.',
    detail,
    fromStatus: strOrNull(meta.from_status),
    toStatus: strOrNull(meta.to_status) ?? detail.task.status,
  }
}

/** The error code of a failed task call (`STATUS_ALREADY_CHANGED`, `TASK_NOT_VISIBLE`...), or null. */
export function taskErrorCode(e: unknown): string | null {
  if (!axios.isAxiosError(e)) return null

  return strOrNull(rec(e.response?.data).code)
}

/** Codes whose answer means «what you saw is stale»: the task and the board are read again. */
export const STALE_TASK_CODES = new Set(['STATUS_ALREADY_CHANGED', 'ACTION_NOT_AVAILABLE'])

/** Arabic wording per code, used when the server's own message is missing or not Arabic. */
export const TASK_ACTION_CODE_MESSAGES: Record<string, string> = {
  TASK_NOT_FOUND: 'المهمة غير موجودة.',
  TASK_NOT_VISIBLE: 'هذه المهمة خارج الإدارات التي تتابعها، فلا يمكنك فتحها.',
  EXPECTED_STATUS_REQUIRED: 'أرسل حالة المهمة التي تراها مع الإجراء.',
  STATUS_ALREADY_CHANGED: 'تغيّرت حالة المهمة قبل تنفيذ طلبك؛ حُدّثت المهمة لتراجع حالتها الحالية.',
  ACTION_NOT_AVAILABLE: 'هذا الإجراء لم يعد متاحًا لهذه المهمة في حالتها الحالية.',
  ACTION_FORBIDDEN: 'ليست لديك صلاحية تنفيذ هذا الإجراء على هذه المهمة.',
  TASK_LOCKED: 'هذه المهمة مقفلة ولا يمكن تحريكها.',
  REASON_REQUIRED: 'اكتب سببًا واضحًا لهذا الإجراء (3 أحرف على الأقل).',
  COLLECTIVE_PARENT: 'هذه مهمة جماعية؛ ردّك يكون على مهمتك الفرعية.',
  ASSIGNEE_REQUIRED: 'اختر العضو الذي ستُسند إليه المهمة.',
  ASSIGNEE_NOT_ALLOWED: 'لا يمكنك إسناد المهمة لهذا العضو.',
  EVALUATION_REQUIRED: 'أدخل درجات التقييم قبل الاعتماد.',
  APPROVAL_REFUSED: 'تعذّر اعتماد المهمة.',
  STATUS_ACTION_REQUIRED: 'لا تتغير حالة المهمة بالتحريك أو التعديل الحر؛ استخدم الإجراء المتاح على المهمة.',
  DEPARTMENT_NOT_ALLOWED: 'لا يمكنك عرض مهام هذه الإدارة؛ اختر إدارة من إداراتك.',
}

const HAS_ARABIC = /[؀-ۿ]/

/** The server's own Arabic message, else the wording of its code; null when the answer says neither. */
export function knownTaskMessage(e: unknown): string | null {
  const serverText = axios.isAxiosError(e) ? rec(e.response?.data).message : null
  if (typeof serverText === 'string' && HAS_ARABIC.test(serverText)) return serverText
  const code = taskErrorCode(e)

  return code && TASK_ACTION_CODE_MESSAGES[code] ? TASK_ACTION_CODE_MESSAGES[code] : null
}

/** The Arabic message of a failed task call: the server's own Arabic message first, then the code's wording, then the fallback. */
export function taskActionMessage(e: unknown, fallback: string): string {
  return knownTaskMessage(e) ?? taskApiMessage(e, fallback)
}
