import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

/**
 * AI drafting dialog: the privacy gate, the request, the draft.
 *
 * OCR and canvas work are mocked (jsdom has neither); the REAL dialog, gate hook, detectors, coverage maths, compose
 * helpers and API body builder all run. All values are fake.
 */

const mocks = vi.hoisted(() => ({ scan: vi.fn(), burn: vi.fn(), size: vi.fn(), request: vi.fn(), status: vi.fn() }))
vi.mock('@/components/aiDraft/ocr', () => ({ scanImageForPrivateData: mocks.scan }))
vi.mock('@/components/aiDraft/imageCanvas', () => ({ burnRedactions: mocks.burn, imageSize: mocks.size }))
vi.mock('@/api/aiDraftApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/aiDraftApi')>()

  return { ...real, requestAiDraft: mocks.request, fetchAiDraftStatus: mocks.status }
})

import { AiDraftError, type AiDraftStatus } from '@/api/aiDraftApi'
import AiDraftButton from '@/components/aiDraft/AiDraftButton'
import { resetAiDraftStatusCache } from '@/components/aiDraft/useAiDraftStatus'
import { coveredFraction, type PrivateFinding } from '@/components/aiDraft/privateData'

const ENABLED: AiDraftStatus = {
  enabled: true,
  can: { ticket: true, task: true },
  limits: { maxTextChars: 4000, maxImageBytes: 5 * 1024 * 1024, acceptedMimes: ['image/jpeg', 'image/png', 'image/webp'] },
}

const readText = (file: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsText(file)
  })

let ORIGINAL: File
let SECOND: File
let REDACTED: File

const EMAIL_BOX: PrivateFinding = { category: 'email', box: { x0: 20, y0: 20, x1: 220, y1: 40 } }
const PHONE_BOX: PrivateFinding = { category: 'phone', box: { x0: 20, y0: 60, x1: 180, y1: 80 } }
const scanOk = (findings: PrivateFinding[]) => ({ status: 'ok' as const, findings, width: 400, height: 200 })

const TICKET_RESULT = {
  kind: 'ticket' as const,
  draft: {
    title: 'تعذّر رفع صورة في صفحة التذكرة',
    problemDescription: 'يظهر خطأ عند رفع صورة.',
    expectedBehavior: 'أن تُرفع الصورة.',
    acceptanceCriteria: ['تُرفع الصورة بنجاح'],
    stepsToReproduce: ['افتح الصفحة', 'اختر صورة'],
  },
  needsConfirmation: ['هل يظهر الخطأ مع كل الصور أم صورة واحدة فقط؟'],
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
  ORIGINAL = new File(['ORIGINAL-BYTES'], 'shot.png', { type: 'image/png', lastModified: 111 })
  SECOND = new File(['SECOND-BYTES'], 'other.png', { type: 'image/png', lastModified: 222 })
  REDACTED = new File(['REDACTED-BYTES'], 'screenshot-redacted.png', { type: 'image/png' })
  mocks.status.mockResolvedValue(ENABLED)
  mocks.size.mockResolvedValue({ width: 400, height: 200 })
  mocks.scan.mockResolvedValue(scanOk([]))
  mocks.burn.mockResolvedValue(REDACTED)
  mocks.request.mockResolvedValue(TICKET_RESULT)
})

type Img = { id: string; file: File }

function setup(over: { images?: Img[]; description?: string; kind?: 'ticket' | 'task' } = {}) {
  const onApply = vi.fn()
  const images = over.images ?? [{ id: 'a1', file: ORIGINAL }]
  const kind = over.kind ?? 'ticket'
  render(<AiDraftButton kind={kind} description={over.description ?? 'الزر لا يعمل عند رفع الصورة'} category={kind === 'ticket' ? 'OLD_ISSUE' : undefined} images={images} onApply={onApply} />)

  return { onApply, images }
}

async function openDialog() {
  await userEvent.click(await screen.findByTestId('ai-draft-button'))

  // The dialog is a lazy chunk: the very first open pays for importing it.
  return screen.findByRole('dialog', {}, { timeout: 10_000 })
}

const chooseImageMode = () => userEvent.click(screen.getByLabelText('تحليل الصورة وتحسين النص'))
const sendButton = () => screen.getByTestId('ai-send')

/** Image mode up to the point where the local scan answered and the picture is on screen. */
async function openImageMode() {
  await openDialog()
  await chooseImageMode()
  await screen.findByTestId('redaction-surface')
  await waitFor(() => expect(screen.getByTestId('scan-status')).not.toHaveTextContent('جارٍ فحص'))
}

const prepareFinalCopy = async () => {
  await userEvent.click(screen.getByRole('button', { name: /تجهيز النسخة النهائية|تحديث النسخة النهائية/ }))
  await screen.findByTestId('final-copy')
}

const confirmFinalCopy = () => userEvent.click(screen.getByLabelText(/راجعت النسخة أعلاه/))

describe('the button', () => {
  it.each([
    ['the feature is off', { ...ENABLED, enabled: false, can: { ticket: false, task: false } }],
    ['the user has no permission for this kind', { ...ENABLED, can: { ticket: false, task: true } }],
  ])('is hidden when %s', async (_n, status) => {
    mocks.status.mockResolvedValue(status)
    setup()
    await waitFor(() => expect(mocks.status).toHaveBeenCalled())
    await act(async () => {})
    expect(screen.queryByTestId('ai-draft-button')).not.toBeInTheDocument()
  })

  it('is hidden when the status call fails, and shown when it is on and allowed', async () => {
    mocks.status.mockResolvedValue({ ...ENABLED, enabled: false, can: { ticket: false, task: false } })
    const { unmount } = render(<AiDraftButton kind="ticket" description="x" images={[]} onApply={vi.fn()} />)
    await act(async () => {})
    expect(screen.queryByTestId('ai-draft-button')).not.toBeInTheDocument()
    unmount()

    resetAiDraftStatusCache()
    mocks.status.mockResolvedValue(ENABLED)
    render(<AiDraftButton kind="ticket" description="x" images={[]} onApply={vi.fn()} />)
    expect(await screen.findByTestId('ai-draft-button')).toHaveTextContent('صياغة بالذكاء الاصطناعي')
  })

  it('asks the server once per session, however many forms mount', async () => {
    const a = render(<AiDraftButton kind="ticket" description="x" images={[]} onApply={vi.fn()} />)
    await screen.findByTestId('ai-draft-button')
    a.unmount()
    render(<AiDraftButton kind="task" description="x" images={[]} onApply={vi.fn()} />)
    await screen.findByTestId('ai-draft-button')
    expect(mocks.status).toHaveBeenCalledTimes(1)
  })
})

describe('text-only mode', () => {
  it('is the default, shows the text-only sentence, and sends NO image', async () => {
    const { onApply } = setup()
    await openDialog()
    expect(screen.getByLabelText('تحسين النص فقط')).toBeChecked()
    expect(screen.getByTestId('ai-send-sentence-text')).toHaveTextContent('سيُرسل الوصف فقط للذكاء الاصطناعي')
    expect(screen.queryByTestId('ai-privacy-warning')).not.toBeInTheDocument()

    await userEvent.click(sendButton())
    await screen.findByTestId('ai-draft-result')

    expect(mocks.request).toHaveBeenCalledTimes(1)
    const [kind, req] = mocks.request.mock.calls[0]
    expect(kind).toBe('ticket')
    expect(req).toMatchObject({ text: 'الزر لا يعمل عند رفع الصورة', category: 'OLD_ISSUE' })
    expect(req.image).toBeNull()
    expect(mocks.scan).not.toHaveBeenCalled()
    expect(onApply).not.toHaveBeenCalled()
  })

  it('a task request passes no category', async () => {
    setup({ kind: 'task' })
    await openDialog()
    await userEvent.click(sendButton())
    await screen.findByTestId('ai-draft-result')
    expect(mocks.request.mock.calls[0][0]).toBe('task')
    expect(mocks.request.mock.calls[0][1].category).toBeUndefined()
  })

  it('offers no image option when the form has no image attachment, and says how to get it', async () => {
    setup({ images: [] })
    await openDialog()
    expect(screen.queryByLabelText('تحليل الصورة وتحسين النص')).not.toBeInTheDocument()
    expect(screen.getByText(/أضف صورة/)).toBeInTheDocument()
  })

  it('ignores a non-image attachment type', async () => {
    setup({ images: [{ id: 'p', file: new File(['x'], 'doc.pdf', { type: 'application/pdf' }) }] })
    await openDialog()
    expect(screen.queryByLabelText('تحليل الصورة وتحسين النص')).not.toBeInTheDocument()
  })

  it('will not send an empty or over-long text, and says why', async () => {
    setup({ description: '' })
    await openDialog()
    expect(sendButton()).toBeDisabled()
    expect(screen.getByTestId('send-block-reason')).toHaveTextContent('اكتب الوصف أولًا')
    fireEvent.change(screen.getByLabelText(/النص الذي سيُرسل/), { target: { value: 'ك'.repeat(4001) } })
    expect(sendButton()).toBeDisabled()
    expect(screen.getByTestId('send-block-reason')).toHaveTextContent('أطول من الحد')
  })

  it('warns locally about an email or phone typed in the description, without repeating it, and lets the user edit it away', async () => {
    setup({ description: 'راسلني على demo.student@example.test أو اتصل +31 6 12345678' })
    await openDialog()
    const email = screen.getByTestId('text-notice-email')
    const phone = screen.getByTestId('text-notice-phone')
    expect(email).toHaveTextContent('رصدنا بريدًا إلكترونيًا في النص')
    expect(phone).toHaveTextContent('رصدنا رقم هاتف في النص')
    expect(email.textContent).not.toContain('example.test')
    expect(phone.textContent).not.toContain('12345678')

    fireEvent.change(screen.getByLabelText(/النص الذي سيُرسل/), { target: { value: 'راسلني على بريدي' } })
    expect(screen.queryByTestId('text-notice-email')).not.toBeInTheDocument()
    expect(screen.queryByTestId('text-notice-phone')).not.toBeInTheDocument()
    expect(mocks.request).not.toHaveBeenCalled()
  })

  it('sends the text as EDITED in the dialog, not the form text', async () => {
    setup({ description: 'الأصل' })
    await openDialog()
    fireEvent.change(screen.getByLabelText(/النص الذي سيُرسل/), { target: { value: 'النص المعدّل' } })
    await userEvent.click(sendButton())
    await screen.findByTestId('ai-draft-result')
    expect(mocks.request.mock.calls[0][1].text).toBe('النص المعدّل')
  })
})

describe('image mode: nothing is sent until the user confirms', () => {
  it('attaching an image alone sends nothing and scans nothing', async () => {
    setup()
    await openDialog()
    expect(mocks.request).not.toHaveBeenCalled()
    expect(mocks.scan).not.toHaveBeenCalled()
  })

  it('shows the permanent warning and the send sentence BEFORE any request, even when nothing is detected', async () => {
    setup()
    await openDialog()
    await chooseImageMode()

    expect(screen.getByTestId('ai-privacy-warning')).toHaveTextContent(
      'راجع الصورة قبل الإرسال. قد تحتوي لقطة الشاشة على بيانات خاصة، مثل أسماء الطلاب أو عناوين البريد أو أرقام الهواتف. ستُرسل الصورة الظاهرة في المعاينة مع وصفك للذكاء الاصطناعي عند التأكيد',
    )
    expect(screen.getByTestId('ai-send-sentence')).toHaveTextContent('سيُرسل الوصف والصورة المختارة للذكاء الاصطناعي لتحسين الصياغة')
    expect(mocks.request).not.toHaveBeenCalled()

    await screen.findByTestId('nothing-detected')
    expect(screen.getByTestId('ai-privacy-warning')).toBeInTheDocument()
    expect(mocks.request).not.toHaveBeenCalled()
    // Scanned locally (the original file only); still no send, and no confirmation yet.
    expect(mocks.scan).toHaveBeenCalledWith(ORIGINAL, expect.any(AbortSignal))
    expect(sendButton()).toBeDisabled()
  })

  it('needs the final copy to be prepared AND confirmed before send is enabled', async () => {
    setup()
    await openImageMode()
    expect(screen.getByTestId('send-block-reason')).toHaveTextContent('جهّز النسخة النهائية')
    await prepareFinalCopy()
    expect(sendButton()).toBeDisabled()
    expect(screen.getByTestId('send-block-reason')).toHaveTextContent('أكّد مراجعة النسخة النهائية')
    await confirmFinalCopy()
    expect(sendButton()).toBeEnabled()
    expect(mocks.request).not.toHaveBeenCalled()
  })
})

describe('private data found in the screenshot', () => {
  it('shows one alert per category WITHOUT any value, and blocks sending while a region is uncovered', async () => {
    mocks.scan.mockResolvedValue(scanOk([EMAIL_BOX, PHONE_BOX]))
    setup()
    await openImageMode()

    expect(screen.getByTestId('alert-email')).toHaveTextContent('رصدنا بريدًا إلكترونيًا في الصورة. اطمسه قبل إرسالها للذكاء الاصطناعي')
    expect(screen.getByTestId('alert-phone')).toHaveTextContent('رصدنا رقم هاتف في الصورة. اطمسه قبل إرسالها للذكاء الاصطناعي')
    expect(document.body.textContent).not.toContain('demo.student')
    expect(document.body.textContent).not.toContain('12345678')
    expect(screen.getAllByTestId('finding-box')).toHaveLength(2)
    expect(screen.getAllByTestId('finding-box').every((b) => b.getAttribute('data-covered') === 'false')).toBe(true)

    expect(sendButton()).toBeDisabled()
    expect(screen.getByTestId('send-block-reason')).toHaveTextContent('غطِّ المناطق المرصودة (2)')
    expect(screen.getByTestId('uncovered-notice')).toHaveTextContent('بقيت 2 مناطق مرصودة غير مغطّاة')
    // Cannot even prepare the copy while a flagged region is uncovered.
    expect(screen.getByRole('button', { name: 'تجهيز النسخة النهائية ومعاينتها' })).toBeDisabled()
    expect(mocks.request).not.toHaveBeenCalled()
  })

  it('after the user covers the regions, ONLY the redacted copy is sent; the original attachment is untouched', async () => {
    mocks.scan.mockResolvedValue(scanOk([EMAIL_BOX, PHONE_BOX]))
    const { images } = setup()
    await openImageMode()

    await userEvent.click(screen.getByRole('button', { name: 'طمس المناطق المرصودة' }))
    expect(screen.getAllByTestId('redaction-rect')).toHaveLength(2)
    expect(screen.getAllByTestId('finding-box').every((b) => b.getAttribute('data-covered') === 'true')).toBe(true)

    await prepareFinalCopy()

    // The copy is burned from the ORIGINAL with rectangles that really cover what was flagged.
    expect(mocks.burn).toHaveBeenCalledTimes(1)
    const [source, rects, opts] = mocks.burn.mock.calls[0]
    expect(source).toBe(ORIGINAL)
    expect(opts).toMatchObject({ maxBytes: ENABLED.limits.maxImageBytes })
    expect(coveredFraction(EMAIL_BOX.box, rects)).toBeGreaterThanOrEqual(0.98)
    expect(coveredFraction(PHONE_BOX.box, rects)).toBeGreaterThanOrEqual(0.98)

    await confirmFinalCopy()
    await userEvent.click(sendButton())
    await screen.findByTestId('ai-draft-result')

    expect(mocks.request).toHaveBeenCalledTimes(1)
    const sent = mocks.request.mock.calls[0][1]
    expect(sent.image).toBe(REDACTED)
    expect(sent.image).not.toBe(ORIGINAL)
    expect(await readText(sent.image)).toBe('REDACTED-BYTES')
    expect(mocks.request.mock.calls[0][1].text).toBe('الزر لا يعمل عند رفع الصورة')

    // The attachment on the form is the very same object with the very same bytes.
    expect(images[0].file).toBe(ORIGINAL)
    expect(ORIGINAL.name).toBe('shot.png')
    expect(ORIGINAL.lastModified).toBe(111)
    expect(await readText(ORIGINAL)).toBe('ORIGINAL-BYTES')
  })

  it('a rectangle the user drags is added, and a region it covers stops blocking', async () => {
    mocks.scan.mockResolvedValue(scanOk([EMAIL_BOX]))
    setup()
    await openImageMode()
    const surface = screen.getByTestId('redaction-surface')
    surface.getBoundingClientRect = () => ({ left: 0, top: 0, right: 400, bottom: 200, width: 400, height: 200, x: 0, y: 0, toJSON: () => ({}) })

    fireEvent.pointerDown(surface, { clientX: 15, clientY: 15, pointerId: 1, button: 0 })
    fireEvent.pointerMove(surface, { clientX: 230, clientY: 45, pointerId: 1 })
    fireEvent.pointerUp(surface, { clientX: 230, clientY: 45, pointerId: 1 })

    expect(screen.getAllByTestId('redaction-rect')).toHaveLength(1)
    expect(screen.getByTestId('finding-box')).toHaveAttribute('data-covered', 'true')
    expect(screen.queryByTestId('uncovered-notice')).not.toBeInTheDocument()
  })

  it('ignores a stray click that draws no real rectangle', async () => {
    setup()
    await openImageMode()
    const surface = screen.getByTestId('redaction-surface')
    surface.getBoundingClientRect = () => ({ left: 0, top: 0, right: 400, bottom: 200, width: 400, height: 200, x: 0, y: 0, toJSON: () => ({}) })
    fireEvent.pointerDown(surface, { clientX: 50, clientY: 50, pointerId: 1, button: 0 })
    fireEvent.pointerUp(surface, { clientX: 52, clientY: 51, pointerId: 1 })
    expect(screen.queryAllByTestId('redaction-rect')).toHaveLength(0)
  })
})

describe('any change resets the confirmation', () => {
  async function confirmedWithNoFindings() {
    setup({ images: [{ id: 'a1', file: ORIGINAL }, { id: 'a2', file: SECOND }] })
    await openDialog()
    await chooseImageMode()
    // Two candidates: the user picks one.
    await userEvent.click(await screen.findByRole('button', { name: /shot\.png/ }))
    await screen.findByTestId('redaction-surface')
    await waitFor(() => expect(screen.getByTestId('scan-status')).not.toHaveTextContent('جارٍ فحص'))
    await prepareFinalCopy()
    await confirmFinalCopy()
    expect(sendButton()).toBeEnabled()
  }

  it('drawing a new rectangle drops the prepared copy and the confirmation', async () => {
    await confirmedWithNoFindings()
    const surface = screen.getByTestId('redaction-surface')
    surface.getBoundingClientRect = () => ({ left: 0, top: 0, right: 400, bottom: 200, width: 400, height: 200, x: 0, y: 0, toJSON: () => ({}) })
    fireEvent.pointerDown(surface, { clientX: 100, clientY: 100, pointerId: 1, button: 0 })
    fireEvent.pointerUp(surface, { clientX: 180, clientY: 140, pointerId: 1 })

    expect(screen.queryByTestId('final-copy')).not.toBeInTheDocument()
    expect(sendButton()).toBeDisabled()
    expect(screen.getByTestId('send-block-reason')).toHaveTextContent('جهّز النسخة النهائية')

    // And a fresh copy has to be confirmed again.
    await prepareFinalCopy()
    expect(screen.getByLabelText(/راجعت النسخة أعلاه/)).not.toBeChecked()
    expect(sendButton()).toBeDisabled()
    expect(mocks.request).not.toHaveBeenCalled()
  })

  it('removing a rectangle also resets it', async () => {
    await confirmedWithNoFindings()
    const surface = screen.getByTestId('redaction-surface')
    surface.getBoundingClientRect = () => ({ left: 0, top: 0, right: 400, bottom: 200, width: 400, height: 200, x: 0, y: 0, toJSON: () => ({}) })
    fireEvent.pointerDown(surface, { clientX: 100, clientY: 100, pointerId: 1, button: 0 })
    fireEvent.pointerUp(surface, { clientX: 180, clientY: 140, pointerId: 1 })
    await prepareFinalCopy()
    await confirmFinalCopy()
    expect(sendButton()).toBeEnabled()

    await userEvent.click(screen.getByRole('button', { name: 'مسح كل المربعات' }))
    expect(screen.queryByTestId('final-copy')).not.toBeInTheDocument()
    expect(sendButton()).toBeDisabled()
  })

  it('while the copy is being prepared the picker, «اختيار صورة أخرى», the mode and the canvas are all disabled', async () => {
    let finish!: (f: File) => void
    mocks.burn.mockReturnValue(new Promise<File>((r) => { finish = r }))
    setup({ images: [{ id: 'a1', file: ORIGINAL }, { id: 'a2', file: SECOND }] })
    await openDialog()
    await chooseImageMode()
    await userEvent.click(await screen.findByRole('button', { name: /shot\.png/ }))
    await screen.findByTestId('redaction-surface')
    await waitFor(() => expect(screen.getByTestId('scan-status')).not.toHaveTextContent('جارٍ فحص'))

    await userEvent.click(screen.getByRole('button', { name: 'تجهيز النسخة النهائية ومعاينتها' }))
    expect(screen.getByRole('button', { name: 'اختيار صورة أخرى' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'تحسين النص فقط' })).toBeDisabled()
    expect(screen.getByLabelText('تحسين النص فقط', { selector: 'input' })).toBeDisabled()
    expect(screen.getByTestId('redaction-surface').className).toContain('cursor-not-allowed')

    await act(async () => finish(REDACTED))
    await screen.findByTestId('final-copy')
    expect(screen.getByRole('button', { name: 'اختيار صورة أخرى' })).toBeEnabled()
  })

  it('choosing another image forgets the previous copy, boxes and confirmation, and scans the new one', async () => {
    await confirmedWithNoFindings()
    await userEvent.click(screen.getByRole('button', { name: 'اختيار صورة أخرى' }))
    expect(screen.queryByTestId('final-copy')).not.toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: /other\.png/ }))
    await screen.findByTestId('redaction-surface')

    expect(mocks.scan).toHaveBeenCalledTimes(2)
    expect(mocks.scan).toHaveBeenLastCalledWith(SECOND, expect.any(AbortSignal))
    expect(screen.queryByTestId('final-copy')).not.toBeInTheDocument()
    expect(sendButton()).toBeDisabled()
  })

  it('«تحسين النص فقط» switches back, and then no image is sent', async () => {
    await confirmedWithNoFindings()
    await userEvent.click(screen.getByRole('button', { name: 'تحسين النص فقط' }))
    expect(screen.getByLabelText('تحسين النص فقط')).toBeChecked()
    expect(screen.queryByTestId('ai-privacy-warning')).not.toBeInTheDocument()
    await userEvent.click(sendButton())
    await screen.findByTestId('ai-draft-result')
    expect(mocks.request.mock.calls[0][1].image).toBeNull()
  })
})

describe('OCR could not run', () => {
  it('asks for a manual review with the exact message; the permanent warning stays; sending needs the same confirmation', async () => {
    mocks.scan.mockResolvedValue({ status: 'failed' })
    setup()
    await openDialog()
    await chooseImageMode()

    expect(await screen.findByTestId('ocr-failed')).toHaveTextContent('تعذّر فحص الصورة تلقائيًا. راجعها يدويًا واطمس أي بيانات خاصة قبل الإرسال')
    expect(screen.getByTestId('ai-privacy-warning')).toBeInTheDocument()
    await screen.findByTestId('redaction-surface')
    expect(sendButton()).toBeDisabled()

    await prepareFinalCopy()
    await confirmFinalCopy()
    expect(sendButton()).toBeEnabled()
  })

  it('an unreadable image blocks the image option but not «تحسين النص فقط»', async () => {
    mocks.size.mockRejectedValue(new Error('decode'))
    setup()
    await openDialog()
    await chooseImageMode()
    expect(await screen.findByText(/تعذّرت قراءة هذه الصورة/)).toBeInTheDocument()
    expect(sendButton()).toBeDisabled()
    await userEvent.click(screen.getAllByRole('button', { name: 'تحسين النص فقط' })[0])
    expect(sendButton()).toBeEnabled()
  })

  it('a failed copy is reported and nothing is sent', async () => {
    mocks.burn.mockRejectedValue(new Error('too-big'))
    setup()
    await openImageMode()
    await userEvent.click(screen.getByRole('button', { name: 'تجهيز النسخة النهائية ومعاينتها' }))
    expect(await screen.findByText(/تعذّر تجهيز النسخة النهائية/)).toBeInTheDocument()
    expect(sendButton()).toBeDisabled()
    expect(mocks.request).not.toHaveBeenCalled()
  })
})

describe('the request', () => {
  it('shows the Arabic error on failure and keeps the text, the copy and the confirmation exactly as they were', async () => {
    mocks.request.mockRejectedValue(new AiDraftError('ai_unavailable', 502))
    const { onApply } = setup()
    await openImageMode()
    await prepareFinalCopy()
    await confirmFinalCopy()
    await userEvent.click(sendButton())

    expect(await screen.findByTestId('ai-draft-error')).toHaveTextContent('خدمة الصياغة غير متاحة الآن')
    expect(screen.getByLabelText(/النص الذي سيُرسل/)).toHaveValue('الزر لا يعمل عند رفع الصورة')
    expect(screen.getByTestId('final-copy')).toBeInTheDocument()
    expect(screen.getByLabelText(/راجعت النسخة أعلاه/)).toBeChecked()
    expect(sendButton()).toBeEnabled()
    expect(onApply).not.toHaveBeenCalled()
  })

  it('shows a throttling error too (429)', async () => {
    mocks.request.mockRejectedValue(new AiDraftError('ai_draft_throttled', 429))
    setup()
    await openDialog()
    await userEvent.click(sendButton())
    expect(await screen.findByTestId('ai-draft-error')).toHaveTextContent('وصلت إلى الحد المسموح')
  })

  it('a double click sends once, shows progress, and disables the controls meanwhile', async () => {
    let resolve!: (v: typeof TICKET_RESULT) => void
    mocks.request.mockReturnValue(new Promise((r) => { resolve = r }))
    setup()
    await openDialog()
    const send = sendButton()
    await userEvent.dblClick(send)

    expect(mocks.request).toHaveBeenCalledTimes(1)
    expect(send).toBeDisabled()
    expect(send).toHaveTextContent('جارٍ الصياغة')
    expect(screen.getByLabelText(/النص الذي سيُرسل/)).toBeDisabled()
    expect(screen.getByLabelText('تحسين النص فقط')).toBeDisabled()

    await act(async () => resolve(TICKET_RESULT))
    await screen.findByTestId('ai-draft-result')
    expect(mocks.request).toHaveBeenCalledTimes(1)
  })
})

describe('the draft', () => {
  it('shows needs_confirmation, lets the user drop sections, and copies only the chosen fields', async () => {
    const { onApply } = setup()
    await openDialog()
    await userEvent.click(sendButton())
    await screen.findByTestId('ai-draft-result')

    expect(screen.getByTestId('needs-confirmation')).toHaveTextContent('هل يظهر الخطأ مع كل الصور أم صورة واحدة فقط؟')

    // Drop the steps and the expected behaviour; keep the title and the rest.
    await userEvent.click(screen.getByLabelText(/خطوات إعادة المشكلة/, { selector: 'input[type="checkbox"]' }))
    await userEvent.click(screen.getByLabelText(/السلوك المتوقع/, { selector: 'input[type="checkbox"]' }))
    fireEvent.change(screen.getByLabelText('العنوان المقترح'), { target: { value: 'عنوان معدّل' } })
    await userEvent.click(screen.getByRole('button', { name: 'استخدام الصياغة' }))

    expect(onApply).toHaveBeenCalledTimes(1)
    const applied = onApply.mock.calls[0][0]
    expect(applied.title).toBe('عنوان معدّل')
    expect(applied.description).toBe('وصف المشكلة:\nيظهر خطأ عند رفع صورة.\n\nمعايير القبول:\n- تُرفع الصورة بنجاح')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('leaves the title alone when it is unticked', async () => {
    const { onApply } = setup()
    await openDialog()
    await userEvent.click(sendButton())
    await screen.findByTestId('ai-draft-result')
    await userEvent.click(screen.getByLabelText('استخدام العنوان'))
    await userEvent.click(screen.getByRole('button', { name: 'استخدام الصياغة' }))
    expect(onApply.mock.calls[0][0].title).toBeNull()
  })

  it('«إلغاء» on the draft closes without applying anything', async () => {
    const { onApply } = setup()
    await openDialog()
    await userEvent.click(sendButton())
    await screen.findByTestId('ai-draft-result')
    await userEvent.click(screen.getByRole('button', { name: 'إلغاء' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(onApply).not.toHaveBeenCalled()
  })

  it('«إلغاء» before sending closes without a request or any change', async () => {
    const { onApply } = setup()
    await openDialog()
    await userEvent.click(screen.getByRole('button', { name: 'إلغاء' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(onApply).not.toHaveBeenCalled()
    expect(mocks.request).not.toHaveBeenCalled()
  })
})

describe('contact data in the dialog text, and leaving without sending', () => {
  it('«استخدام نسخة بدون هذه البيانات» masks only the copy in the dialog, which is what is sent', async () => {
    const { onApply } = setup({ description: 'راسلني على demo.student@example.test أو اتصل +31 6 12345678' })
    await openDialog()
    await userEvent.click(screen.getByTestId('ai-use-cleaned'))
    const sentField = screen.getByLabelText(/النص الذي سيُرسل/) as HTMLTextAreaElement
    expect(sentField.value).toBe('راسلني على [بريد محذوف] أو اتصل [هاتف محذوف]')
    expect(screen.queryByTestId('text-notice-email')).not.toBeInTheDocument()
    expect(screen.queryByTestId('ai-use-cleaned')).not.toBeInTheDocument()

    await userEvent.click(sendButton())
    await screen.findByTestId('ai-draft-result')
    expect(mocks.request.mock.calls[0][1].text).toBe('راسلني على [بريد محذوف] أو اتصل [هاتف محذوف]')
    expect(onApply).not.toHaveBeenCalled()
  })

  it('shows the server note when it removed contact data', async () => {
    mocks.request.mockResolvedValue({ ...TICKET_RESULT, contactDataRemoved: true })
    setup()
    await openDialog()
    await userEvent.click(sendButton())
    await screen.findByTestId('ai-draft-result')
    expect(screen.getByTestId('ai-contact-removed')).toHaveTextContent('أُزيلت بيانات تواصل من النص قبل الإرسال')
  })

  it('image mode: «إلغاء» after the redacted copy is ready and confirmed sends nothing', async () => {
    mocks.scan.mockResolvedValue(scanOk([EMAIL_BOX]))
    const { onApply } = setup()
    await openImageMode()
    await userEvent.click(screen.getByRole('button', { name: 'طمس المناطق المرصودة' }))
    await prepareFinalCopy()
    await confirmFinalCopy()
    expect(sendButton()).toBeEnabled()

    await userEvent.click(screen.getByRole('button', { name: 'إلغاء' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(mocks.request).not.toHaveBeenCalled()
    expect(onApply).not.toHaveBeenCalled()
  })
})
