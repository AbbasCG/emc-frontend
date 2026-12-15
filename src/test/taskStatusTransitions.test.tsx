import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError } from 'axios'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))
const mocks = vi.hoisted(() => ({ members: vi.fn(), toastSuccess: vi.fn(), toastError: vi.fn() }))
vi.mock('@/api/taskScopeApi', () => ({ fetchTaskScopeMembers: mocks.members }))
vi.mock('react-hot-toast', () => ({ default: { success: mocks.toastSuccess, error: mocks.toastError } }))

import TaskDetailPanel from '@/components/operations/TaskDetailPanel'
import type { TaskActionResult, TaskAvailableAction } from '@/api/taskActionsApi'
import type { OpsTask } from '@/types/operations'

/**
 * A task's status is NEVER picked by hand any more: the window shows it, and the «الإجراء التالي» card offers the actions the server
 * lists for this viewer (`available_actions`), each posted to POST /operations/tasks/{id}/actions with the status the user saw.
 * The old hand-pick rule (`taskStatusTransitions`) and every free status write (`setMyTaskStatus`, the board status PATCH) are gone.
 */
const task = (over: Partial<OpsTask> = {}): OpsTask => ({
  id: 12, title: 'تصميم منشور', description: 'وصف', department_id: '3', department_name: 'الإعلام', assignee_id: 7, assignee_name: 'سلمى',
  status: 'in_progress', priority: 'high', acceptance_status: 'accepted', comments: [], checklist: [], ...over,
}) as OpsTask

beforeAll(() => {
  Element.prototype.scrollIntoView ??= () => {}
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.members.mockResolvedValue([{ id: 21, user_id: 21, name: 'منى', job_title: 'مصممة' }])
})

const act = (key: TaskAvailableAction['key'], label: string, over: Partial<TaskAvailableAction> = {}): TaskAvailableAction => ({
  key, label, target_status: null, requires_reason: false, requires_assignee: false, requires_evaluation: false, ...over,
})
const START = act('start_execution', 'بدء التنفيذ', { target_status: 'in_progress' })
const SUBMIT = act('submit_for_review', 'تسليم للاعتماد والتقييم', { target_status: 'needs_evaluation' })

function mount(t: OpsTask, actions: TaskAvailableAction[] | 'self' = [], extra: { onComment?: (text: string) => Promise<void> } = {}) {
  const onPatch = vi.fn().mockResolvedValue(undefined)
  const onActionDone = vi.fn<(r: TaskActionResult) => void>()
  const onActionStale = vi.fn()
  const onComment = extra.onComment ?? vi.fn().mockResolvedValue(undefined)
  const onClose = vi.fn()
  render(
    <TaskDetailPanel task={t} open onClose={onClose} onPatch={onPatch} onToggleChecklist={vi.fn()} onComment={onComment} actions={actions === 'self' ? undefined : actions} onActionDone={onActionDone} onActionStale={onActionStale} />,
  )

  return { onPatch, onActionDone, onActionStale, onComment, onClose, drawer: screen.getByTestId('task-detail-panel') }
}

const done = (status: string, message = 'تم.') => ({
  data: { success: true, message, data: { id: 12, title: 'تصميم منشور', status, priority: 'high', department: { id: 3, name: 'الإعلام' }, available_actions: [], capabilities: {} }, meta: { from_status: 'in_progress', to_status: status } },
})
const httpError = (status: number, data: Record<string, unknown>) =>
  new AxiosError('x', String(status), undefined, undefined, { status, statusText: '', headers: {}, config: {} as never, data })

describe('the task window: status badge + «الإجراء التالي»', () => {
  it('shows the status, never a status select, and opening the window posts nothing', async () => {
    const { drawer } = mount(task(), [SUBMIT])
    expect(within(drawer).queryByRole('combobox', { name: 'الحالة' })).not.toBeInTheDocument()
    expect(within(drawer).getByTestId('status-readonly')).toHaveTextContent('قيد التنفيذ')
    expect(within(drawer).getByTestId('next-action-card')).toHaveTextContent('الإجراء التالي')
    await new Promise((r) => setTimeout(r, 10))
    expect(http.post).not.toHaveBeenCalled()
    expect(http.patch).not.toHaveBeenCalled()
  })

  it('renders exactly the actions the server offers, with its labels', () => {
    const { drawer } = mount(task({ status: 'planning' }), [START, act('postpone', 'تأجيل', { target_status: 'postponed' }), act('cancel', 'إلغاء', { target_status: 'cancelled' })])
    const card = within(drawer).getByTestId('next-action-card')
    expect(within(card).getAllByRole('button').map((b) => b.textContent)).toEqual(['بدء التنفيذ', 'تأجيل', 'إلغاء'])
  })

  it('posts the action with the status the user SAW, then hands the returned task to the page with the Arabic success message', async () => {
    http.post.mockResolvedValue(done('needs_evaluation', 'تم تسليم المهمة، وهي الآن بانتظار الاعتماد والتقييم.'))
    const { drawer, onActionDone } = mount(task(), [SUBMIT])
    await userEvent.click(within(drawer).getByRole('button', { name: 'تسليم للاعتماد والتقييم' }))

    await waitFor(() => expect(onActionDone).toHaveBeenCalledTimes(1))
    expect(http.post).toHaveBeenCalledWith('/operations/tasks/12/actions', { action: 'submit_for_review', expected_status: 'in_progress' }, { skipErrorToast: true })
    expect(onActionDone.mock.calls[0][0].detail.task.status).toBe('needs_evaluation')
    expect(mocks.toastSuccess).toHaveBeenCalledWith('تم تسليم المهمة، وهي الآن بانتظار الاعتماد والتقييم.')
  })

  it('a double click sends ONE request: every button is disabled while it is in flight', async () => {
    let finish!: (v: unknown) => void
    http.post.mockReturnValue(new Promise((res) => { finish = res }))
    const { drawer } = mount(task(), [SUBMIT, act('postpone', 'تأجيل', { target_status: 'postponed' })])
    const button = within(drawer).getByRole('button', { name: 'تسليم للاعتماد والتقييم' })
    await userEvent.dblClick(button)
    await userEvent.click(button)
    expect(http.post).toHaveBeenCalledTimes(1)
    expect(button).toBeDisabled()
    expect(within(drawer).getByRole('button', { name: 'تأجيل' })).toBeDisabled()

    finish(done('needs_evaluation'))
    await waitFor(() => expect(button).not.toBeDisabled())
    expect(http.post).toHaveBeenCalledTimes(1)
  })

  it.each(['STATUS_ALREADY_CHANGED', 'ACTION_NOT_AVAILABLE'])('409 %s: the message is shown and the page is asked to read the task and the board again', async (code) => {
    const message = code === 'STATUS_ALREADY_CHANGED' ? 'تغيّرت حالة المهمة قبل تنفيذ طلبك؛ حدّث الصفحة وراجع الحالة الحالية.' : 'هذا الإجراء لم يعد متاحًا لهذه المهمة في حالتها الحالية.'
    http.post.mockRejectedValue(httpError(409, { success: false, code, message, current_status: 'needs_evaluation' }))
    const { drawer, onActionStale, onActionDone } = mount(task(), [SUBMIT])
    await userEvent.click(within(drawer).getByRole('button', { name: 'تسليم للاعتماد والتقييم' }))

    await waitFor(() => expect(onActionStale).toHaveBeenCalledTimes(1))
    expect(mocks.toastError).toHaveBeenCalledWith(message)
    expect(onActionDone).not.toHaveBeenCalled()
  })

  it('any other refusal shows its own message and asks for no re-read (403 ACTION_FORBIDDEN)', async () => {
    http.post.mockRejectedValue(httpError(403, { success: false, code: 'ACTION_FORBIDDEN', message: 'ليست لديك صلاحية تنفيذ هذا الإجراء على هذه المهمة.' }))
    const { drawer, onActionStale } = mount(task(), [SUBMIT])
    await userEvent.click(within(drawer).getByRole('button', { name: 'تسليم للاعتماد والتقييم' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('ليست لديك صلاحية تنفيذ هذا الإجراء على هذه المهمة.'))
    expect(onActionStale).not.toHaveBeenCalled()
  })

  it('a free status write refused by the server (422 STATUS_ACTION_REQUIRED) is shown in Arabic even without a server text', async () => {
    http.post.mockRejectedValue(httpError(422, { success: false, code: 'STATUS_ACTION_REQUIRED' }))
    const { drawer } = mount(task(), [SUBMIT])
    await userEvent.click(within(drawer).getByRole('button', { name: 'تسليم للاعتماد والتقييم' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(expect.stringContaining('لا تتغير حالة المهمة بالتحريك أو التعديل الحر')))
  })

  it('requires_reason: asks for a reason of at least 3 characters (in Arabic) before posting it', async () => {
    http.post.mockResolvedValue(done('in_progress'))
    const { drawer } = mount(task({ status: 'needs_evaluation' }), [act('return_for_changes', 'إعادة للتعديل', { target_status: 'in_progress', requires_reason: true })])
    await userEvent.click(within(drawer).getByRole('button', { name: 'إعادة للتعديل' }))
    await userEvent.type(within(drawer).getByRole('textbox', { name: 'السبب' }), ' أ ')
    await userEvent.click(within(drawer).getByTestId('next-action-confirm'))
    expect(within(drawer).getByTestId('next-action-error')).toHaveTextContent('3 أحرف على الأقل')
    expect(http.post).not.toHaveBeenCalled()

    await userEvent.type(within(drawer).getByRole('textbox', { name: 'السبب' }), 'ينقص الشعار')
    await userEvent.click(within(drawer).getByTestId('next-action-confirm'))
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/operations/tasks/12/actions', { action: 'return_for_changes', expected_status: 'needs_evaluation', reason: 'أ ينقص الشعار' }, { skipErrorToast: true }))
  })

  it('requires_assignee: the task-scope member picker of the task\'s department, then the chosen member is sent', async () => {
    http.post.mockResolvedValue(done('idea'))
    const { drawer } = mount(task({ status: 'idea', assignee_id: null, assignee_name: null, acceptance_status: undefined }), [act('assign', 'إسناد المهمة', { target_status: 'idea', requires_assignee: true })])
    await userEvent.click(within(drawer).getByRole('button', { name: 'إسناد المهمة' }))
    await userEvent.click(within(drawer).getByTestId('next-action-confirm'))
    expect(within(drawer).getByTestId('next-action-error')).toHaveTextContent('اختر العضو')
    await userEvent.selectOptions(await within(drawer).findByRole('combobox', { name: 'العضو' }), '21')
    expect(mocks.members).toHaveBeenCalledWith(3)
    await userEvent.click(within(drawer).getByTestId('next-action-confirm'))
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/operations/tasks/12/actions', { action: 'assign', expected_status: 'idea', assignee_id: 21 }, { skipErrorToast: true }))
  })

  it('requires_evaluation: the existing evaluation form, sent as the approve action (collaboration «لا ينطبق» → null + collaboration_na)', async () => {
    http.post.mockResolvedValue(done('completed', 'تم اعتماد المهمة.'))
    const { onActionDone } = mount(task({ status: 'needs_evaluation', task_scope: 'simple' }), [act('approve', 'تقييم واعتماد', { target_status: 'completed', requires_evaluation: true })])
    await userEvent.click(screen.getByRole('button', { name: 'تقييم واعتماد' }))
    const form = await screen.findByTestId('task-evaluation-modal')
    await userEvent.click(within(form).getByRole('checkbox'))
    await userEvent.click(screen.getByRole('button', { name: /حفظ التقييم والاعتماد/ }))

    await waitFor(() => expect(onActionDone).toHaveBeenCalledTimes(1))
    expect(http.post).toHaveBeenCalledWith(
      '/operations/tasks/12/actions',
      { action: 'approve', expected_status: 'needs_evaluation', evaluation: { delivered_on_time: 5, quality_of_outputs: 5, autonomy: 5, responsiveness: 5, collaboration: null, collaboration_na: true } },
      { skipErrorToast: true },
    )
    expect(mocks.toastSuccess).toHaveBeenCalledWith('تم اعتماد المهمة.')
  })

  it.each<[string, Partial<OpsTask>, string]>([
    ['waiting for the member\'s answer', { acceptance_status: 'pending', status: 'planning' }, 'بانتظار رد سلمى'],
    ['waiting for the evaluation', { status: 'needs_evaluation' }, 'بانتظار تقييم مسؤول الإدارة'],
    ['waiting for HR', { status: 'waiting_approval' }, 'الموارد البشرية'],
    ['unassigned', { assignee_id: null, assignee_name: null, acceptance_status: undefined, status: 'idea' }, 'بانتظار إسناد المهمة'],
  ])('no action for this viewer (%s): one short line says who acts next', (_l, over, text) => {
    const { drawer } = mount(task(over), [])
    expect(within(drawer).getByTestId('next-action-waiting')).toHaveTextContent(text)
    expect(within(within(drawer).getByTestId('next-action-card')).queryAllByRole('button')).toHaveLength(0)
  })

  it('without actions from the caller, the card reads them from the board read of the task (opening still changes nothing)', async () => {
    http.get.mockResolvedValue({ data: { success: true, data: { id: 12, title: 'تصميم منشور', status: 'in_progress', priority: 'high', available_actions: [SUBMIT], capabilities: {} }, meta: { department_id: 3 } } })
    const { drawer } = mount(task(), 'self')
    expect(await within(drawer).findByRole('button', { name: 'تسليم للاعتماد والتقييم' })).toBeInTheDocument()
    expect(http.get).toHaveBeenCalledWith('/operations/work-board/tasks/12', { skipErrorToast: true })
    expect(http.post).not.toHaveBeenCalled()
  })

  it('a failed self-read (500 / network) says so with «إعادة المحاولة», never «the next step is someone else\'s»; the retry reads again', async () => {
    http.get
      .mockRejectedValueOnce(httpError(500, { success: false, message: 'Server Error' }))
      .mockResolvedValueOnce({ data: { success: true, data: { id: 12, title: 'تصميم منشور', status: 'in_progress', priority: 'high', available_actions: [SUBMIT], capabilities: {} }, meta: { department_id: 3 } } })
    const { drawer } = mount(task(), 'self')
    expect(await within(drawer).findByTestId('next-action-load-error')).toHaveTextContent('تعذّر تحميل الإجراءات المتاحة لهذه المهمة')
    expect(within(drawer).queryByTestId('next-action-waiting')).toBeNull()

    await userEvent.click(within(drawer).getByRole('button', { name: 'إعادة المحاولة' }))
    expect(await within(drawer).findByRole('button', { name: 'تسليم للاعتماد والتقييم' })).toBeInTheDocument()
    expect(within(drawer).queryByTestId('next-action-load-error')).toBeNull()
    expect(http.get).toHaveBeenCalledTimes(2)
  })

  it('a 403 / 404 self-read is «nothing for you here», not an error', async () => {
    http.get.mockRejectedValueOnce(httpError(404, { success: false }))
    const { drawer } = mount(task(), 'self')
    await waitFor(() => expect(http.get).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(within(drawer).queryByTestId('next-action-card')).not.toBeNull())
    expect(within(drawer).queryByTestId('next-action-load-error')).toBeNull()
  })

  it('the window cannot be closed while an action is in flight', async () => {
    let finish!: (v: unknown) => void
    http.post.mockReturnValue(new Promise((res) => { finish = res }))
    const { drawer, onClose } = mount(task(), [SUBMIT])
    await userEvent.click(within(drawer).getByRole('button', { name: 'تسليم للاعتماد والتقييم' }))
    const close = screen.getByRole('button', { name: 'إغلاق' })
    await waitFor(() => expect(close).toBeDisabled())
    await userEvent.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()

    finish(done('needs_evaluation'))
    await waitFor(() => expect(close).not.toBeDisabled())
    await userEvent.click(close)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('a typed reason is not lost silently: closing asks first', async () => {
    const { drawer, onClose } = mount(task({ status: 'needs_evaluation' }), [act('return_for_changes', 'إعادة للتعديل', { target_status: 'in_progress', requires_reason: true })])
    await userEvent.click(within(drawer).getByRole('button', { name: 'إعادة للتعديل' }))
    await userEvent.type(within(drawer).getByRole('textbox', { name: 'السبب' }), 'ينقص الشعار')
    await userEvent.click(screen.getByRole('button', { name: 'إغلاق' }))
    expect(onClose).not.toHaveBeenCalled()
    expect(await screen.findByText('تجاهل التغييرات؟')).toBeInTheDocument()
  })

  it('comments keep their «إرسال» button and keep posting', async () => {
    const onComment = vi.fn().mockResolvedValue(undefined)
    const { drawer } = mount(task(), [SUBMIT], { onComment })
    await userEvent.type(within(drawer).getByPlaceholderText('أضف تعليقاً...'), 'تمت المراجعة')
    await userEvent.click(within(drawer).getByRole('button', { name: 'إرسال' }))
    await waitFor(() => expect(onComment).toHaveBeenCalledWith('تمت المراجعة'))
    expect(http.post).not.toHaveBeenCalled()
  })
})
