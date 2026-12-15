import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'

/**
 * The automatic suggestion inside the real ticket create form: it appears next to the description, accepting fills
 * only the title / description (never submits, never touches priority), and an image attachment never sends anything.
 */

const mocks = vi.hoisted(() => ({ status: vi.fn(), request: vi.fn(), createTicket: vi.fn() }))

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
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

import type { AiDraftStatus } from '@/api/aiDraftApi'
import { resetAiDraftStatusCache } from '@/components/aiDraft/useAiDraftStatus'
import { AUTO_DRAFT_DEBOUNCE_MS } from '@/components/aiDraft/useAutoTicketDraft'
import TicketSubmitPage from '@/components/tickets/TicketSubmitPage'

const ENABLED: AiDraftStatus = {
  enabled: true,
  can: { ticket: true, task: true },
  limits: { maxTextChars: 4000, maxImageBytes: 5 * 1024 * 1024, acceptedMimes: ['image/jpeg', 'image/png', 'image/webp'] },
}

const LONG = 'عند رفع صورة في صفحة طلب الورشة تظهر رسالة خطأ ولا يكتمل الرفع أبدًا مهما حاولت'

const RESULT = {
  kind: 'ticket' as const,
  draft: {
    title: 'تعذّر رفع صورة في طلب الورشة',
    problemDescription: 'يظهر خطأ عند رفع صورة.',
    expectedBehavior: 'أن تُرفع الصورة.',
    acceptanceCriteria: ['تُرفع صورة PNG بنجاح'],
    stepsToReproduce: null,
  },
  needsConfirmation: ['هل يحدث مع كل أنواع الصور؟'],
}
const COMPOSED = 'وصف المشكلة:\nيظهر خطأ عند رفع صورة.\n\nالسلوك المتوقع:\nأن تُرفع الصورة.\n\nمعايير القبول:\n- تُرفع صورة PNG بنجاح'

beforeAll(() => {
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
  mocks.request.mockResolvedValue(RESULT)
  mocks.createTicket.mockResolvedValue({ success: true, data: { id: 1 } })
})
afterEach(() => {
  vi.useRealTimers()
})

const title = () => screen.getByPlaceholderText(/مثال: تعذر رفع المرفقات/) as HTMLInputElement
const description = () => screen.getByPlaceholderText(/اشرح المشكلة بالتفصيل/) as HTMLTextAreaElement

/** Mount with real timers until the status is known, then switch to fake timers for the debounce. */
const renderForm = async () => {
  render(<TicketSubmitPage />)
  await screen.findByTestId('ai-draft-button')
  vi.useFakeTimers()
}

const flush = () => act(async () => {
  for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0)
})

/** The request goes through a dynamic import, which can take a little real time under a loaded test run. */
const requested = async (n: number) => {
  await vi.waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(n))
  await flush()
}

const typeAndWait = async (value: string) => {
  fireEvent.change(description(), { target: { value } })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(AUTO_DRAFT_DEBOUNCE_MS)
  })
  await flush()
}

describe('automatic suggestion in the ticket create form', () => {
  it('shows the suggestion inside the form after the user stops typing, with its sections and notes', async () => {
    await renderForm()
    await typeAndWait(LONG)
    await requested(1)

    expect(mocks.request.mock.calls[0][1]).toEqual({ text: LONG, category: 'OLD_ISSUE' })
    const card = screen.getByTestId('ai-auto-draft-card')
    expect(screen.getByTestId('ai-auto-draft')).toHaveAttribute('aria-live', 'polite')
    expect(within(card).getByTestId('ai-auto-draft-title')).toHaveTextContent(RESULT.draft.title)
    expect(within(card).getByText('السلوك المتوقع')).toBeInTheDocument()
    expect(within(card).getByText('تُرفع صورة PNG بنجاح')).toBeInTheDocument()
    expect(within(card).getByText('هل يحدث مع كل أنواع الصور؟')).toBeInTheDocument()
    // Nothing in the form changed yet.
    expect(description()).toHaveValue(LONG)
    expect(title()).toHaveValue('')
  })

  it('blur asks immediately', async () => {
    await renderForm()
    fireEvent.change(description(), { target: { value: LONG } })
    fireEvent.blur(description())
    await requested(1)
    expect(screen.getByTestId('ai-auto-draft-card')).toBeInTheDocument()
  })

  it('keeps the user\'s own title until «اعتماد العنوان» is pressed, and never submits', async () => {
    await renderForm()
    fireEvent.change(title(), { target: { value: 'عنواني أنا' } })
    await typeAndWait(LONG)
    await requested(1)

    expect(screen.getByText(/عنوانك الحالي يبقى كما هو/)).toBeInTheDocument()
    expect(title()).toHaveValue('عنواني أنا')

    fireEvent.click(screen.getByRole('button', { name: /^اعتماد العنوان/ }))
    expect(title()).toHaveValue(RESULT.draft.title)
    expect(description()).toHaveValue(LONG)
    expect(mocks.createTicket).not.toHaveBeenCalled()
  })

  it('«اعتماد الصياغة» fills title and description at once, leaves priority alone, does not submit or re-ask', async () => {
    await renderForm()
    fireEvent.click(screen.getByRole('button', { name: /عالية/ }))
    await typeAndWait(LONG)
    await requested(1)

    fireEvent.click(screen.getByRole('button', { name: /^اعتماد الصياغة/ }))
    expect(title()).toHaveValue(RESULT.draft.title)
    expect(description()).toHaveValue(COMPOSED)
    expect(screen.queryByTestId('ai-auto-draft-card')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /عالية/ }).className).toContain('bg-slate-900')
    expect(mocks.createTicket).not.toHaveBeenCalled()

    // The text the form wrote itself is not sent back for a new suggestion.
    fireEvent.blur(description())
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTO_DRAFT_DEBOUNCE_MS * 2)
    })
    await flush()
    expect(mocks.request).toHaveBeenCalledTimes(1)
  })

  it('«تجاهل» hides the suggestion and changes nothing', async () => {
    await renderForm()
    await typeAndWait(LONG)
    await requested(1)
    fireEvent.click(screen.getByRole('button', { name: /^تجاهل/ }))
    expect(screen.queryByTestId('ai-auto-draft-card')).not.toBeInTheDocument()
    expect(description()).toHaveValue(LONG)
    expect(title()).toHaveValue('')
  })

  it('short text asks nothing', async () => {
    await renderForm()
    await typeAndWait('الزر لا يعمل')
    fireEvent.blur(description())
    await flush()
    expect(mocks.request).not.toHaveBeenCalled()

    // Control: a long enough text asks exactly once, so nothing above was merely late.
    await typeAndWait(LONG)
    await requested(1)
  })

  it('attaching an image never sends anything by itself', async () => {
    await renderForm()
    fireEvent.change(document.getElementById('ticket-media-input')!, { target: { files: [new File(['x'], 'shot.png', { type: 'image/png' })] } })
    await flush()
    expect(screen.getByAltText('shot.png')).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })
    await flush()
    expect(mocks.request).not.toHaveBeenCalled()

    // With enough text, the automatic request is still text only.
    await typeAndWait(LONG)
    await requested(1)
    expect('image' in mocks.request.mock.calls[0][1]).toBe(false)
  })

  it('stays silent when the feature is off for the user', async () => {
    mocks.status.mockResolvedValue({ ...ENABLED, enabled: false, can: { ticket: false, task: false } })
    render(<TicketSubmitPage />)
    await screen.findByPlaceholderText(/اشرح المشكلة بالتفصيل/)
    await vi.waitFor(() => expect(mocks.status).toHaveBeenCalled())
    await act(async () => {})
    vi.useFakeTimers()
    await typeAndWait(LONG)
    fireEvent.blur(description())
    await flush()
    expect(mocks.request).not.toHaveBeenCalled()
    expect(screen.queryByTestId('ai-auto-draft-card')).not.toBeInTheDocument()
  })
})
