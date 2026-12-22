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

beforeAll(async () => {
  Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:mock/x'), revokeObjectURL: vi.fn() })
  // the hook loads the API with a dynamic import: load it once here, so the first test does not pay for it cold
  await import('@/api/aiDraftApi')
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
  // the first tests in the file load the page cold (lazy chunks + status call); give a loaded parallel run more than 1 s
  await screen.findByTestId('ai-draft-button', {}, { timeout: 15000 })
  vi.useFakeTimers()
}

const flush = () => act(async () => {
  for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0)
})

/** The request goes through a dynamic import, which can take a little real time under a loaded test run. */
const requested = async (n: number) => {
  await vi.waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(n), { timeout: 15000, interval: 20 })
  await flush()
}

/** The suggestion card appears once the (mocked) reply has been applied; under a loaded parallel run that can take longer. */
const cardShown = () => vi.waitFor(() => expect(screen.getByTestId('ai-auto-draft-card')).toBeInTheDocument(), { timeout: 15000, interval: 20 })

const typeAndWait = async (value: string) => {
  fireEvent.change(description(), { target: { value } })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(AUTO_DRAFT_DEBOUNCE_MS)
  })
  await flush()
}

describe('automatic suggestion in the ticket create form', { timeout: 30000 }, () => {
  it('shows the suggestion inside the form after the user stops typing, with its sections and notes', async () => {
    await renderForm()
    await typeAndWait(LONG)
    await requested(1)
    await cardShown()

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
    await cardShown()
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

describe('contact data in the description (checked before any automatic request)', () => {
  const WITH_PHONE = `${LONG} ويمكن التواصل معي على 0501234567 أو test.user@example.com`

  it('does not auto-send: an alert in the suggestion area with «تنقيح النص» and «استخدام نسخة بدون هذه البيانات»', async () => {
    await renderForm()
    await typeAndWait(WITH_PHONE)
    fireEvent.blur(description())
    await flush()
    expect(mocks.request).not.toHaveBeenCalled()

    const alert = screen.getByTestId('ai-contact-alert')
    expect(within(screen.getByTestId('ai-auto-draft')).getByTestId('ai-contact-alert')).toBe(alert)
    expect(alert).toHaveTextContent('يحتوي النص على بريد إلكتروني أو رقم هاتف محتمل')
    // never repeats the value itself
    expect(alert).not.toHaveTextContent('0501234567')
    expect(alert).not.toHaveTextContent('example.com')

    fireEvent.click(within(alert).getByRole('button', { name: 'تنقيح النص' }))
    expect(description()).toHaveFocus()
  })

  it('the cleaned copy sends the masked text; the field keeps what the user wrote', async () => {
    await renderForm()
    await typeAndWait(WITH_PHONE)
    fireEvent.click(screen.getByRole('button', { name: 'استخدام نسخة بدون هذه البيانات' }))
    await requested(1)

    const sent = mocks.request.mock.calls[0][1].text as string
    expect(sent).toContain('[هاتف محذوف]')
    expect(sent).toContain('[بريد محذوف]')
    expect(sent).not.toContain('0501234567')
    expect(sent).not.toContain('example.com')
    expect(description()).toHaveValue(WITH_PHONE)
    expect(screen.queryByTestId('ai-contact-alert')).not.toBeInTheDocument()
    expect(within(screen.getByTestId('ai-auto-draft-card')).getByTestId('ai-contact-removed')).toHaveTextContent('أُزيلت بيانات تواصل من النص قبل الإرسال')
  })

  it('re-checks after edits: removing the number hides the alert and the clean text is sent as usual', async () => {
    await renderForm()
    await typeAndWait(`${LONG} 0501234567`)
    expect(screen.getByTestId('ai-contact-alert')).toBeInTheDocument()
    expect(mocks.request).not.toHaveBeenCalled()

    await typeAndWait(LONG)
    expect(screen.queryByTestId('ai-contact-alert')).not.toBeInTheDocument()
    await requested(1)
    expect(mocks.request.mock.calls[0][1].text).toBe(LONG)
  })

  it('shows the server\'s own note when it removed contact data', async () => {
    mocks.request.mockResolvedValue({ ...RESULT, contactDataRemoved: true })
    await renderForm()
    await typeAndWait(LONG)
    await requested(1)
    expect(screen.getByTestId('ai-contact-removed')).toBeInTheDocument()
  })
})
