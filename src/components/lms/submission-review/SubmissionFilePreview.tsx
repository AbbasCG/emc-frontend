import { useCallback, useEffect, useState } from 'react'
import { AlertCircle, Download, ExternalLink, FileQuestion, Loader2, RefreshCw } from 'lucide-react'
import {
  ATTACHMENT_PREVIEW_MESSAGES,
  AttachmentPreviewError,
  downloadAssignmentAttachment,
  fetchAttachmentBlob,
  fetchDocumentPreviewBlob,
  type AttachmentPreviewFailure,
} from '@/api/assignmentAttachmentsApi'
import { formatFileSize } from '@/lib/assignmentUploadRules'
import toast from '@/lib/toast'
import type { AssignmentAttachment } from '@/types/lms'
import { fileTypeLabel, previewKindOf, previewUrlOf, unsupportedNote, type PreviewKind } from '@/utils/submissionReview'

type PreviewState =
  | { status: 'loading' }
  /** A Word file the server is still turning into a PDF. */
  | { status: 'preparing' }
  | { status: 'ready'; kind: PreviewKind; objectUrl: string | null; text: string | null; truncated: boolean }
  | { status: 'error'; failure: AttachmentPreviewFailure; detail?: { message: string; retryable: boolean } }

/**
 * One attachment, shown INSIDE the review window: a PDF in the browser's own viewer, an image as an image, a text file as plain
 * text, a Word file as the PDF the server prepares from it («جارٍ تجهيز المعاينة…» while that runs). Anything else says
 * «المعاينة غير متاحة لهذا النوع» next to a download button. The bytes come through the authorized request (never a public
 * link), stay in memory, and are released the moment the window shows another file or closes.
 *
 * `key` this component by submission + file: that is what guarantees the previous file never lingers when the instructor moves on.
 */
export default function SubmissionFilePreview({ attachment }: { attachment: AssignmentAttachment }) {
  const kind = previewKindOf(attachment)
  const url = previewUrlOf(attachment)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<PreviewState>({ status: 'loading' })
  const [downloading, setDownloading] = useState(false)

  useEffect(() => {
    if (kind == null) return
    const controller = new AbortController()
    let objectUrl: string | null = null
    let alive = true

    void (async () => {
      try {
        if (kind === 'document') {
          // Opens by itself when ready, but only if THIS file is still the one shown: leaving aborts the waiting (see cleanup).
          const { blob } = await fetchDocumentPreviewBlob(url, controller.signal, {
            onPreparing: () => {
              if (alive) setState((s) => (s.status === 'preparing' ? s : { status: 'preparing' }))
            },
          })
          if (!alive) return
          objectUrl = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
          setState({ status: 'ready', kind: 'pdf', objectUrl, text: null, truncated: false })

          return
        }
        const { blob, truncated } = await fetchAttachmentBlob(url, controller.signal)
        if (!alive) return
        if (kind === 'text') {
          const text = await blob.text()
          if (alive) setState({ status: 'ready', kind, objectUrl: null, text, truncated })

          return
        }
        // The browser is told the type from what the server VERIFIED, not from the blob's own claim.
        const typed = new Blob([blob], { type: kind === 'pdf' ? 'application/pdf' : blob.type })
        objectUrl = URL.createObjectURL(typed)
        if (alive) setState({ status: 'ready', kind, objectUrl, text: null, truncated: false })
        else URL.revokeObjectURL(objectUrl)
      } catch (e) {
        if (!alive || controller.signal.aborted) return
        setState(e instanceof AttachmentPreviewError ? { status: 'error', failure: e.failure, detail: e.detail } : { status: 'error', failure: 'network' })
      }
    })()

    return () => {
      alive = false
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [kind, url, attempt])

  const download = useCallback(async () => {
    if (downloading) return
    setDownloading(true)
    try {
      await downloadAssignmentAttachment(attachment)
    } catch {
      toast.error('تعذّر تنزيل الملف. حاول مرة أخرى.')
    } finally {
      setDownloading(false)
    }
  }, [attachment, downloading])

  const size = attachment.size != null ? formatFileSize(attachment.size) : null

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2 border-b border-detail-line bg-white px-3 py-2.5">
      <div className="min-w-0 flex-1 text-right">
        <p dir="auto" title={attachment.name} className="truncate text-[13px] font-black text-deepBlue">
          {attachment.name}
        </p>
        <p className="text-[11px] font-semibold text-slate-500">
          {fileTypeLabel(attachment)}
          {size ? <span className="tabular-nums"> · {size}</span> : null}
        </p>
      </div>
      {state.status === 'ready' && state.objectUrl ?
        <a
          href={state.objectUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-detail-line bg-white px-3.5 text-[12px] font-black text-deepBlue transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/30"
        >
          <ExternalLink className="h-4 w-4" aria-hidden />
          فتح في تبويب جديد
        </a>
      : null}
      <button
        type="button"
        onClick={() => void download()}
        disabled={downloading}
        className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-detail-line bg-white px-3.5 text-[12px] font-black text-deepBlue transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/30 disabled:opacity-60"
      >
        {downloading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
        تنزيل
      </button>
    </div>
  )

  let body
  if (kind == null) {
    body = (
      <div data-testid="preview-unsupported" className="flex flex-col items-center gap-2 px-5 py-10 text-center">
        <FileQuestion className="h-9 w-9 text-slate-300" aria-hidden />
        <p className="text-[14px] font-black text-deepBlue">المعاينة غير متاحة لهذا النوع</p>
        <p className="max-w-md text-[12px] font-semibold leading-6 text-slate-500">{unsupportedNote(attachment)}</p>
      </div>
    )
  } else if (kind === 'document' && (state.status === 'loading' || state.status === 'preparing')) {
    body = (
      <div data-testid="preview-preparing" role="status" aria-live="polite" className="flex flex-col items-center gap-3 px-5 py-14 text-customBlue">
        <Loader2 className="h-7 w-7 animate-spin" aria-hidden />
        <p className="text-[13px] font-black text-deepBlue">جارٍ تجهيز المعاينة…</p>
        <p className="max-w-sm text-center text-[12px] font-semibold leading-6 text-slate-500">
          يُحوَّل الملف إلى PDF على خادم المنصة. قد يستغرق ذلك لحظات عند أول فتح، ثم تُفتح المعاينة تلقائيًا.
        </p>
      </div>
    )
  } else if (state.status === 'loading' || state.status === 'preparing') {
    body = (
      <div data-testid="preview-loading" role="status" className="flex flex-col items-center gap-3 px-5 py-14 text-customBlue">
        <Loader2 className="h-7 w-7 animate-spin" aria-hidden />
        <p className="text-[12px] font-bold text-slate-500">جارٍ تحميل الملف…</p>
      </div>
    )
  } else if (state.status === 'error') {
    // A document the server says can never be previewed (corrupt, password protected…) is not retried; every other failure may be.
    const canRetry =
      !(state.failure === 'unsupported' || state.failure === 'missing' || state.failure === 'forbidden') && !(state.detail && !state.detail.retryable)
    const offersOriginal = state.failure === 'document' || state.failure === 'unavailable' || state.failure === 'timeout'
    body = (
      <div data-testid="preview-error" role="alert" className="flex flex-col items-center gap-3 px-5 py-10 text-center">
        <AlertCircle className="h-8 w-8 text-rose-500" aria-hidden />
        <p className="max-w-md text-[13px] font-black leading-7 text-deepBlue">{state.detail?.message ?? ATTACHMENT_PREVIEW_MESSAGES[state.failure]}</p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {canRetry ?
            <button
              type="button"
              onClick={() => {
                setState({ status: 'loading' })
                setAttempt((n) => n + 1)
              }}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-customBlue px-4 text-[12px] font-black text-white transition hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40"
            >
              <RefreshCw className="h-4 w-4" aria-hidden />
              إعادة المحاولة
            </button>
          : null}
          {offersOriginal ?
            <button
              type="button"
              data-testid="download-original"
              onClick={() => void download()}
              disabled={downloading}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-detail-line bg-white px-4 text-[12px] font-black text-deepBlue transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/30 disabled:opacity-60"
            >
              {downloading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
              تنزيل الأصل
            </button>
          : null}
        </div>
      </div>
    )
  } else if (state.kind === 'pdf' && state.objectUrl) {
    body = <iframe data-testid="preview-pdf" title={`معاينة ${attachment.name}`} src={state.objectUrl} referrerPolicy="no-referrer" className="block h-[72vh] min-h-[26rem] w-full border-0 bg-slate-100" />
  } else if (state.kind === 'image' && state.objectUrl) {
    body = (
      <div className="flex justify-center bg-slate-100 p-3">
        <img data-testid="preview-image" src={state.objectUrl} alt={`معاينة ${attachment.name}`} className="max-h-[72vh] max-w-full rounded-lg object-contain" />
      </div>
    )
  } else {
    body = (
      <div className="bg-white p-4">
        <pre data-testid="preview-text" dir="auto" className="whitespace-pre-wrap break-words font-[inherit] text-[13px] font-medium leading-7 text-deepBlue/90">
          {state.text}
        </pre>
        {state.truncated ?
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[12px] font-bold text-amber-800">عُرض جزء من الملف فقط لطوله. نزّل الملف لقراءته كاملًا.</p>
        : null}
      </div>
    )
  }

  return (
    <div data-testid="submission-file-preview" className="overflow-hidden rounded-2xl border border-detail-line bg-white">
      {toolbar}
      {body}
    </div>
  )
}
