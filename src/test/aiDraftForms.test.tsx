import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

/**
 * The AI drafting button inside the two real create forms: where it shows, what «استخدام الصياغة» changes (title and
 * description only) and that cancelling touches nothing. The dialog internals are covered in aiDraftDialog.test.tsx.
 */

const mocks = vi.hoisted(() => ({
  status: vi.fn(),
  request: vi.fn(),
  createTicket: vi.fn(),
  createTask: vi.fn(),
  scopeDepartments: vi.fn(),
  scopeMembers: vi.fn(),
  editable: vi.fn(),
  update: vi.fn(),
}))

vi.mock('@/api/aiDraftApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/aiDraftApi')>()

  return { ...real, requestAiDraft: mocks.request, fetchAiDraftStatus: mocks.status }
})
vi.mock('@/services/ticketService', () => ({
  ticketService: {
    getMeta: vi.fn(async () => ({ departments: [{ id: 1, slug: 'tech-support', name_ar: 'التقنية' }] })),
    createTicket: mocks.createTicket,
  },
}))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 1, name: 'مستخدم', email: 'u@emc.test', role: 'student' } }) }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/api/operationsBoardApi', () => ({ createAdvancedBoardTask: mocks.createTask }))
vi.mock('@/api/taskScopeApi', () => ({
  fetchTaskScopeDepartments: mocks.scopeDepartments,
  fetchTaskScopeMembers: mocks.scopeMembers,
  fetchEditableTask: mocks.editable,
  updateTaskFields: mocks.update,
}))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

import type { AiDraftStatus } from '@/api/aiDraftApi'
import { resetAiDraftStatusCache } from '@/components/aiDraft/useAiDraftStatus'
import TicketSubmitPage from '@/components/tickets/TicketSubmitPage'
import TaskCreateModal from '@/components/operations/TaskCreateModal'

const ENABLED: AiDraftStatus = {
  enabled: true,
  can: { ticket: true, task: true },
  limits: { maxTextChars: 4000, maxImageBytes: 5 * 1024 * 1024, acceptedMimes: ['image/jpeg', 'image/png', 'image/webp'] },
}

const TICKET_RESULT = {
  kind: 'ticket' as const,
  draft: { title: 'تعذّر رفع صورة', problemDescription: 'يظهر خطأ عند رفع صورة.', expectedBehavior: 'أن تُرفع الصورة.', acceptanceCriteria: [], stepsToReproduce: null },
  needsConfirmation: [],
}
const TASK_RESULT = {
  kind: 'task' as const,
  draft: { title: 'تصميم منشور الورشة', requirement: 'تصميم منشور.', deliverables: 'ملف PNG.', acceptanceCriteria: ['يطابق الهوية'] },
  needsConfirmation: [],
}

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
  Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:mock/x'), revokeObjectURL: vi.fn() })
})

afterAll(() => {
  Reflect.deleteProperty(URL, 'createObjectURL')
  Reflect.deleteProperty(URL, 'revokeObjectURL')
})

beforeEach(() => {
  vi.clearAllMocks()
  resetAiDraftStatusCache()
  mocks.status.mockResolvedValue(ENABLED)
  mocks.request.mockResolvedValue(TICKET_RESULT)
  mocks.createTicket.mockResolvedValue({ success: true, data: { id: 1 } })
  mocks.scopeDepartments.mockResolvedValue({ items: [{ id: 3, name: 'Media', name_ar: 'الإعلام' }], manageableDepartmentIds: null })
  mocks.scopeMembers.mockResolvedValue([])
  mocks.createTask.mockResolvedValue({})
})

const openDialog = async () => {
  await userEvent.click(await screen.findByTestId('ai-draft-button'))

  return screen.findByRole('dialog', {}, { timeout: 10_000 })
}

describe('ticket create form', () => {
  const renderForm = async () => {
    render(<TicketSubmitPage />)
    await screen.findByPlaceholderText(/اشرح المشكلة بالتفصيل/)
  }
  const title = () => screen.getByPlaceholderText(/مثال: تعذر رفع المرفقات/) as HTMLInputElement
  const description = () => screen.getByPlaceholderText(/اشرح المشكلة بالتفصيل/) as HTMLTextAreaElement

  it('shows the button next to the description only when the feature is on for tickets', async () => {
    await renderForm()
    expect(await screen.findByTestId('ai-draft-button')).toBeInTheDocument()
  })

  it('hides it when the server says the feature is off', async () => {
    mocks.status.mockResolvedValue({ ...ENABLED, enabled: false, can: { ticket: false, task: false } })
    await renderForm()
    await act(async () => {})
    expect(screen.queryByTestId('ai-draft-button')).not.toBeInTheDocument()
  })

  it('«إلغاء» leaves the title, the description, the attachments and the priority exactly as they were', async () => {
    await renderForm()
    await userEvent.type(title(), 'عنواني')
    fireEvent.change(description(), { target: { value: 'وصفي الأصلي' } })
    fireEvent.change(document.getElementById('ticket-media-input')!, { target: { files: [new File(['x'], 'shot.png', { type: 'image/png' })] } })
    await screen.findByAltText('shot.png')

    await openDialog()
    expect(screen.getByLabelText(/النص الذي سيُرسل/)).toHaveValue('وصفي الأصلي')
    await userEvent.click(screen.getByRole('button', { name: 'إلغاء' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    expect(title()).toHaveValue('عنواني')
    expect(description()).toHaveValue('وصفي الأصلي')
    expect(screen.getByAltText('shot.png')).toBeInTheDocument()
    expect(mocks.request).not.toHaveBeenCalled()
    expect(mocks.createTicket).not.toHaveBeenCalled()
  })

  it('offers the image option from a local attachment, and «استخدام الصياغة» fills only the title and the description, without saving', async () => {
    await renderForm()
    fireEvent.change(description(), { target: { value: 'الزر لا يعمل' } })
    fireEvent.change(document.getElementById('ticket-media-input')!, { target: { files: [new File(['x'], 'shot.png', { type: 'image/png' })] } })
    await screen.findByAltText('shot.png')

    await openDialog()
    expect(screen.getByLabelText('تحليل الصورة وتحسين النص')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('ai-send'))
    await screen.findByTestId('ai-draft-result')
    await userEvent.click(screen.getByRole('button', { name: 'استخدام الصياغة' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    expect(mocks.request.mock.calls[0][1]).toMatchObject({ text: 'الزر لا يعمل', category: 'OLD_ISSUE', image: null })
    expect(title()).toHaveValue('تعذّر رفع صورة')
    expect(description()).toHaveValue('وصف المشكلة:\nيظهر خطأ عند رفع صورة.\n\nالسلوك المتوقع:\nأن تُرفع الصورة.')
    expect(screen.getByAltText('shot.png')).toBeInTheDocument()
    expect(mocks.createTicket).not.toHaveBeenCalled()
  })

  it('a paste inside the dialog never reaches the form\'s own «paste an image as an attachment» handler', async () => {
    await renderForm()
    fireEvent.change(description(), { target: { value: 'وصف' } })
    await openDialog()
    const shot = new File(['x'], 'pasted.png', { type: 'image/png' })
    fireEvent.paste(screen.getByLabelText(/النص الذي سيُرسل/), {
      clipboardData: { items: [{ kind: 'file', type: 'image/png', getAsFile: () => shot }], files: [shot], types: ['Files'], getData: () => '' },
    })
    await userEvent.click(screen.getByRole('button', { name: 'إلغاء' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.queryByAltText(/pasted-image/)).not.toBeInTheDocument()
    expect(screen.queryAllByRole('img')).toHaveLength(0)
  })

  it('a failed draft changes nothing in the form', async () => {
    const { AiDraftError } = await import('@/api/aiDraftApi')
    mocks.request.mockRejectedValue(new AiDraftError('ai_timeout', 504))
    await renderForm()
    fireEvent.change(description(), { target: { value: 'وصف' } })
    await openDialog()
    await userEvent.click(screen.getByTestId('ai-send'))
    expect(await screen.findByTestId('ai-draft-error')).toHaveTextContent('استغرقت الصياغة وقتًا أطول')
    await userEvent.click(screen.getByRole('button', { name: 'إلغاء' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(description()).toHaveValue('وصف')
    expect(title()).toHaveValue('')
  })
})

describe('task create modal', () => {
  const mount = (extra: { editTaskId?: number | null } = {}) => render(<TaskCreateModal open onClose={vi.fn()} onCreated={vi.fn()} canAssign {...extra} />)

  it('shows the button in create mode and applies the draft into the title and the details', async () => {
    mocks.request.mockResolvedValue(TASK_RESULT)
    mount()
    const details = (await screen.findByLabelText('التفاصيل والمخرجات المطلوبة')) as HTMLTextAreaElement
    fireEvent.change(details, { target: { value: 'منشور للورشة' } })

    // Two dialogs are on screen now (the form's, then the drafting one): address the drafting one.
    await userEvent.click(await screen.findByTestId('ai-draft-button'))
    const dialog = await screen.findByTestId('ai-draft-dialog', {}, { timeout: 10_000 })
    expect(dialog).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('ai-send'))
    await screen.findByTestId('ai-draft-result')
    expect(mocks.request.mock.calls[0][0]).toBe('task')
    await userEvent.click(screen.getByRole('button', { name: 'استخدام الصياغة' }))
    await waitFor(() => expect(screen.queryByTestId('ai-draft-dialog')).not.toBeInTheDocument())

    expect(screen.getByLabelText(/عنوان المهمة/)).toHaveValue('تصميم منشور الورشة')
    expect(details).toHaveValue('المطلوب:\nتصميم منشور.\n\nالمخرجات:\nملف PNG.\n\nمعايير القبول:\n- يطابق الهوية')
    // The form itself is still open and nothing was saved.
    expect(screen.getByTestId('task-create-modal')).toBeInTheDocument()
    expect(mocks.createTask).not.toHaveBeenCalled()
  })

  it('is not offered when the user may not use it for tasks', async () => {
    mocks.status.mockResolvedValue({ ...ENABLED, can: { ticket: true, task: false } })
    mount()
    await screen.findByLabelText('التفاصيل والمخرجات المطلوبة')
    await act(async () => {})
    expect(screen.queryByTestId('ai-draft-button')).not.toBeInTheDocument()
  })

  it('is not offered when editing an existing task', async () => {
    mocks.editable.mockResolvedValue({
      id: 8, title: 'تقرير', description: 'تفاصيل', notes: null, department_id: 3, section_id: null, assigned_to: null, priority: 'medium',
      task_scope: 'simple', points: 25, estimated_hours: 2, status: 'planning', start_date: null, due_date: null, due_datetime: null, is_locked: false,
      capabilities: { can_edit: true, can_reassign: true },
    })
    mount({ editTaskId: 8 })
    await screen.findByLabelText('التفاصيل والمخرجات المطلوبة')
    await act(async () => {})
    expect(screen.queryByTestId('ai-draft-button')).not.toBeInTheDocument()
  })
})
