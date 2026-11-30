import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AttachmentPreviewError } from '@/api/assignmentAttachmentsApi'
import SubmissionAttachments from '@/components/lms/submission-review/SubmissionAttachments'
import type { AssignmentAttachment } from '@/types/lms'

/**
 * A Word attachment inside the review window: «معاينة» instead of «تنزيل فقط»; «جارٍ تجهيز المعاينة…» while the server converts it;
 * the PDF opens by itself, but only if it is still the file shown; Arabic failures with «تنزيل الأصل»; a server without the
 * converter keeps saying «download only».
 */
const api = vi.hoisted(() => ({ fetchDocumentPreviewBlob: vi.fn(), fetchAttachmentBlob: vi.fn(), downloadAssignmentAttachment: vi.fn() }))
vi.mock('@/api/assignmentAttachmentsApi', async (orig) => ({ ...(await orig<typeof import('@/api/assignmentAttachmentsApi')>()), ...api }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const created: Blob[] = []
const revoked: string[] = []
let seq = 0

beforeAll(() => {
  URL.createObjectURL = vi.fn((b: Blob) => {
    created.push(b)

    return `blob:test/${++seq}`
  })
  URL.revokeObjectURL = vi.fn((u: string) => {
    revoked.push(u)
  })
})

const DOCX: AssignmentAttachment = {
  id: 7, name: 'تقرير الطالبة.docx', size: 20480, mime: DOCX_MIME, download_url: '/api/submissions/1/files/7/download', preview_kind: 'document', preview_url: '/api/submissions/1/files/7/preview',
}
const PDF: AssignmentAttachment = { id: 9, name: 'answer.pdf', size: 1024, mime: 'application/pdf', download_url: '/dl/9', preview_kind: 'pdf', preview_url: '/api/submissions/2/files/9/preview' }
const pdfBlob = () => new Blob(['%PDF-1.4'], { type: 'application/pdf' })

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })

  return { promise, resolve, reject }
}

beforeEach(() => {
  vi.clearAllMocks()
  created.length = 0
  revoked.length = 0
  api.fetchAttachmentBlob.mockResolvedValue({ blob: pdfBlob(), truncated: false })
})

describe('a Word attachment in the review window', () => {
  it('says «معاينة» (not «تنزيل فقط»), shows «جارٍ تجهيز المعاينة…» while the server works, then opens the PDF by itself', async () => {
    const pending = deferred<{ blob: Blob }>()
    api.fetchDocumentPreviewBlob.mockImplementation(async (_url: string, _signal: AbortSignal, options?: { onPreparing?: () => void }) => {
      options?.onPreparing?.()

      return pending.promise
    })

    render(<SubmissionAttachments submissionId={1} attachments={[DOCX]} />)

    expect(screen.getByText('معاينة')).toBeInTheDocument()
    expect(screen.queryByText('تنزيل فقط')).not.toBeInTheDocument()
    expect(await screen.findByTestId('preview-preparing')).toHaveTextContent('جارٍ تجهيز المعاينة…')
    expect(screen.queryByTestId('preview-pdf')).not.toBeInTheDocument()

    pending.resolve({ blob: pdfBlob() })

    const frame = await screen.findByTestId('preview-pdf')
    expect(frame).toHaveAttribute('src', expect.stringMatching(/^blob:/))
    expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer')
    expect(created[0].type).toBe('application/pdf')
    expect(screen.queryByTestId('preview-preparing')).not.toBeInTheDocument()
    // it went through the preview endpoint of THIS attachment, and never through the plain-bytes path
    expect(api.fetchDocumentPreviewBlob).toHaveBeenCalledTimes(1)
    expect(api.fetchDocumentPreviewBlob).toHaveBeenCalledWith('/api/submissions/1/files/7/preview', expect.any(AbortSignal), expect.any(Object))
    expect(api.fetchAttachmentBlob).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'تنزيل' })).toBeInTheDocument()
  })

  it('an already prepared file opens straight away without the «preparing» screen', async () => {
    api.fetchDocumentPreviewBlob.mockResolvedValue({ blob: pdfBlob() })

    render(<SubmissionAttachments submissionId={1} attachments={[DOCX]} />)

    expect(await screen.findByTestId('preview-pdf')).toBeInTheDocument()
    expect(screen.queryByTestId('preview-preparing')).not.toBeInTheDocument()
  })

  it('moving to another submission while it is still being prepared aborts the waiting and the late PDF is never shown', async () => {
    const late = deferred<{ blob: Blob }>()
    let firstSignal: AbortSignal | undefined
    api.fetchDocumentPreviewBlob.mockImplementation(async (_url: string, signal: AbortSignal) => {
      firstSignal = signal

      return late.promise
    })

    const { rerender } = render(<SubmissionAttachments submissionId={1} attachments={[DOCX]} />)
    expect(await screen.findByTestId('preview-preparing')).toBeInTheDocument()

    rerender(<SubmissionAttachments submissionId={2} attachments={[PDF]} />)

    expect(await screen.findByTestId('preview-pdf')).toHaveAttribute('title', 'معاينة answer.pdf')
    expect(firstSignal?.aborted).toBe(true)
    const objectUrlsBefore = created.length

    late.resolve({ blob: pdfBlob() }) // the old conversion finishes after the instructor moved on
    await new Promise((r) => setTimeout(r, 30))

    expect(created.length).toBe(objectUrlsBefore)
    expect(screen.getByTestId('preview-pdf')).toHaveAttribute('title', 'معاينة answer.pdf')
    expect(screen.queryByTestId('preview-preparing')).not.toBeInTheDocument()
  })

  it('switching between two files of the same submission shows each one\'s own state and releases the previous PDF', async () => {
    api.fetchDocumentPreviewBlob.mockResolvedValue({ blob: pdfBlob() })
    render(<SubmissionAttachments submissionId={1} attachments={[DOCX, { ...PDF, preview_url: '/api/submissions/1/files/9/preview' }]} />)
    await screen.findByTestId('preview-pdf')
    const first = screen.getByTestId('preview-pdf').getAttribute('src')

    await userEvent.click(screen.getByRole('button', { name: /answer\.pdf/ }))

    await waitFor(() => expect(screen.getByTestId('preview-pdf')).toHaveAttribute('title', 'معاينة answer.pdf'))
    expect(revoked).toContain(first)
  })

  it('a corrupt, protected or unsafe document: the server\'s Arabic reason, «تنزيل الأصل», and no retry that cannot help', async () => {
    api.fetchDocumentPreviewBlob.mockRejectedValue(new AttachmentPreviewError('document', { message: 'الملف محمي بكلمة مرور فلا يمكن معاينته.', retryable: false }))

    render(<SubmissionAttachments submissionId={1} attachments={[DOCX]} />)

    const alert = await screen.findByTestId('preview-error')
    expect(alert).toHaveTextContent('الملف محمي بكلمة مرور فلا يمكن معاينته.')
    expect(screen.queryByRole('button', { name: 'إعادة المحاولة' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByTestId('download-original'))
    expect(api.downloadAssignmentAttachment).toHaveBeenCalledWith(DOCX)
  })

  it('a conversion that took too long may be retried, and then opens', async () => {
    api.fetchDocumentPreviewBlob.mockRejectedValueOnce(new AttachmentPreviewError('timeout')).mockResolvedValueOnce({ blob: pdfBlob() })

    render(<SubmissionAttachments submissionId={1} attachments={[DOCX]} />)

    expect(await screen.findByTestId('preview-error')).toHaveTextContent('تأخّر تجهيز المعاينة')
    expect(screen.getByTestId('download-original')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }))

    expect(await screen.findByTestId('preview-pdf')).toBeInTheDocument()
    expect(api.fetchDocumentPreviewBlob).toHaveBeenCalledTimes(2)
  })

  it('a server without the converter says so in Arabic and offers the original', async () => {
    api.fetchDocumentPreviewBlob.mockRejectedValue(new AttachmentPreviewError('unavailable', { message: 'معاينة ملفات Word غير متاحة حاليًا على الخادم. يمكنك تنزيل الأصل.', retryable: true }))

    render(<SubmissionAttachments submissionId={1} attachments={[DOCX]} />)

    expect(await screen.findByTestId('preview-error')).toHaveTextContent('غير متاحة حاليًا على الخادم')
    expect(screen.getByTestId('download-original')).toBeInTheDocument()
  })

  it('session expiry and forbidden access are told apart and offer no «download original» button', async () => {
    api.fetchDocumentPreviewBlob.mockRejectedValue(new AttachmentPreviewError('forbidden'))

    render(<SubmissionAttachments submissionId={1} attachments={[DOCX]} />)

    expect(await screen.findByTestId('preview-error')).toHaveTextContent('لا تملك صلاحية فتح هذا الملف.')
    expect(screen.queryByTestId('download-original')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'إعادة المحاولة' })).not.toBeInTheDocument()
  })

  it('when the server did not offer a preview (no converter installed, or an older server) the Word file stays «download only» and nothing is requested', () => {
    render(<SubmissionAttachments submissionId={1} attachments={[{ ...DOCX, preview_kind: null, preview_url: null }]} />)

    expect(screen.getByText('تنزيل فقط')).toBeInTheDocument()
    expect(screen.getByTestId('preview-unsupported')).toHaveTextContent('المعاينة غير متاحة لهذا النوع')
    expect(screen.getByTestId('preview-unsupported')).toHaveTextContent('غير مفعّلة على الخادم')
    expect(api.fetchDocumentPreviewBlob).not.toHaveBeenCalled()
    expect(api.fetchAttachmentBlob).not.toHaveBeenCalled()
  })

  it('PDF and image previews still take the plain path and never the document path', async () => {
    render(<SubmissionAttachments submissionId={2} attachments={[PDF]} />)

    expect(await screen.findByTestId('preview-pdf')).toBeInTheDocument()
    expect(api.fetchAttachmentBlob).toHaveBeenCalledTimes(1)
    expect(api.fetchDocumentPreviewBlob).not.toHaveBeenCalled()
  })
})
