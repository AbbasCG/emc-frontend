import apiClient from './axios'
import type { AssignmentAttachment } from '@/types/lms'

/** Keeps the Arabic name but strips what no file system accepts. */
export function safeDownloadName(name: string, fallback: string): string {
  // eslint-disable-next-line no-control-regex
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim()
  return cleaned || fallback
}

/** Absolute URLs are only followed when they point at our own API / site; the bearer token must not leave it. */
export function isTrustedDownloadUrl(url: string): boolean {
  // Every URL is resolved the way the browser will resolve it (`/\evil.com` and `/<tab>/evil.com` are read as `//evil.com`), then
  // its origin is compared: there is no «looks relative, so it is ours» shortcut.
  try {
    const target = new URL(url, window.location.href)
    const apiBase = apiClient.defaults.baseURL
    const origins = new Set([window.location.origin])
    if (apiBase) origins.add(new URL(apiBase, window.location.href).origin)
    return origins.has(target.origin)
  } catch {
    return false
  }
}

/**
 * The server may hand out a path that already starts with the API prefix (`/api/submissions/9/download`),
 * while the client's base URL ends with it too; joining them naively would request `/api/api/...`.
 */
export function resolveDownloadRequestUrl(url: string, baseURL: string | undefined): string {
  if (!url.startsWith('/') || url.startsWith('//') || !baseURL) return url
  try {
    const prefix = new URL(baseURL, window.location.href).pathname.replace(/\/$/, '')
    if (prefix && url.startsWith(`${prefix}/`)) return url.slice(prefix.length)
  } catch {
    /* keep the url as given */
  }
  return url
}

/**
 * Authenticated download of one submission attachment: an axios blob request (so the Bearer token is
 * sent — a bare link would be a 401) saved under the attachment's own, possibly Arabic, name.
 * Throws on failure so the caller can show an error.
 */
export async function downloadAssignmentAttachment(attachment: AssignmentAttachment): Promise<void> {
  if (!isTrustedDownloadUrl(attachment.download_url)) {
    throw new Error('رابط التنزيل غير موثوق.')
  }
  const res = await apiClient.get<Blob>(resolveDownloadRequestUrl(attachment.download_url, apiClient.defaults.baseURL), { responseType: 'blob', skipErrorToast: true })
  const blob = res.data instanceof Blob ? res.data : new Blob([res.data as BlobPart])
  const objectUrl = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = objectUrl
  a.download = safeDownloadName(attachment.name, `attachment-${attachment.id}`)
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 5000)
}

/* ── Preview ─────────────────────────────────────────────────────────────────────────────────────────
 * Showing a file inside the review window uses the SAME authorized request as a download (the Bearer token is sent, nothing is a
 * public link), kept in memory as a blob and released when the window moves on. Failures are told apart so the instructor sees
 * what actually happened.
 */
export type AttachmentPreviewFailure =
  | 'session'
  | 'forbidden'
  | 'missing'
  | 'unsupported'
  | 'throttled'
  | 'network'
  /** A Word file the server could not turn into a PDF (corrupt, password protected, unsafe, too big…): the server's own Arabic text is in `detail`. */
  | 'document'
  /** The server has no converter installed. */
  | 'unavailable'
  /** The conversion was still running when we stopped waiting. */
  | 'timeout'

export const ATTACHMENT_PREVIEW_MESSAGES: Record<AttachmentPreviewFailure, string> = {
  session: 'انتهت صلاحية الجلسة أو الرابط. سجّل الدخول من جديد ثم أعد المحاولة.',
  forbidden: 'لا تملك صلاحية فتح هذا الملف.',
  missing: 'الملف غير موجود أو حُذف من التخزين.',
  unsupported: 'المعاينة غير متاحة لهذا النوع من الملفات.',
  throttled: 'محاولات كثيرة خلال وقت قصير. انتظر قليلًا ثم أعد المحاولة.',
  network: 'تعذّر تحميل الملف. تحقق من الاتصال ثم أعد المحاولة.',
  document: 'تعذّر تجهيز معاينة هذا الملف. يمكنك تنزيل الأصل.',
  unavailable: 'معاينة ملفات Word غير متاحة حاليًا على الخادم. يمكنك تنزيل الأصل.',
  timeout: 'تأخّر تجهيز المعاينة أكثر من المعتاد. أعد المحاولة بعد قليل أو نزّل الأصل.',
}

export class AttachmentPreviewError extends Error {
  readonly failure: AttachmentPreviewFailure

  /** For `document` / `unavailable`: the server's Arabic explanation and whether trying again can help. */
  readonly detail?: { message: string; retryable: boolean }

  constructor(failure: AttachmentPreviewFailure, detail?: { message: string; retryable: boolean }) {
    super(detail?.message || ATTACHMENT_PREVIEW_MESSAGES[failure])
    this.failure = failure
    this.detail = detail
  }
}

export function previewFailureOf(status: number | undefined): AttachmentPreviewFailure {
  if (status === 401 || status === 419) return 'session'
  if (status === 403) return 'forbidden'
  if (status === 404 || status === 410) return 'missing'
  if (status === 415) return 'unsupported'
  if (status === 429) return 'throttled'

  return 'network'
}

/** The file's bytes through the authorized endpoint. `truncated` is true when the server cut a long text file. */
export async function fetchAttachmentBlob(url: string, signal?: AbortSignal): Promise<{ blob: Blob; truncated: boolean }> {
  if (!isTrustedDownloadUrl(url)) throw new AttachmentPreviewError('forbidden')
  try {
    const res = await apiClient.get<Blob>(resolveDownloadRequestUrl(url, apiClient.defaults.baseURL), { responseType: 'blob', skipErrorToast: true, signal })
    const blob = res.data instanceof Blob ? res.data : new Blob([res.data as BlobPart])
    const header = (res.headers as Record<string, unknown> | undefined)?.['x-preview-truncated']

    return { blob, truncated: header === '1' || header === 1 }
  } catch (e) {
    if (e instanceof AttachmentPreviewError) throw e
    const status = (e as { response?: { status?: number } })?.response?.status

    throw new AttachmentPreviewError(previewFailureOf(status))
  }
}

/* ── Word documents ──────────────────────────────────────────────────────────────────────────────────
 * A .docx is turned into a PDF by the server, in the background, the first time it is opened. The same preview request answers
 *   200 + the PDF   when it is ready,
 *   202             while it is being prepared (ask again),
 *   422 / 503 + JSON {reason, message, retryable}   when this document cannot be previewed.
 * Waiting is cancelable: closing the window or moving to another file aborts it, so a late PDF can never replace the file now shown.
 */
export interface DocumentPreviewOptions {
  /** Called every time the server says «still preparing». */
  onPreparing?: () => void
  /** Stop waiting after this long (default two minutes). */
  maxWaitMs?: number
  /** The pause before asking again; defaults to the server's `Retry-After`, growing a little, never above 5 s. */
  delayMs?: (attempt: number, serverHintMs: number | null) => number
}

function abortableDelay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'))

      return
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      window.clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/** The JSON body of a 422 / 503 preview answer (it arrives as a blob because the request asked for one). */
async function documentPreviewErrorOf(e: unknown): Promise<AttachmentPreviewError> {
  if (e instanceof AttachmentPreviewError) return e
  const response = (e as { response?: { status?: number; data?: unknown } })?.response
  const status = response?.status

  if ((status === 422 || status === 503) && response?.data instanceof Blob) {
    try {
      const body = JSON.parse(await response.data.text()) as { code?: unknown; message?: unknown; retryable?: unknown }
      if (body.code === 'PREVIEW_FAILED' && typeof body.message === 'string' && body.message.trim()) {
        return new AttachmentPreviewError(status === 503 ? 'unavailable' : 'document', { message: body.message.trim(), retryable: body.retryable === true })
      }
    } catch {
      /* not our JSON: treat it like any other failure */
    }
  }

  return new AttachmentPreviewError(previewFailureOf(status))
}

export async function fetchDocumentPreviewBlob(url: string, signal?: AbortSignal, options: DocumentPreviewOptions = {}): Promise<{ blob: Blob }> {
  if (!isTrustedDownloadUrl(url)) throw new AttachmentPreviewError('forbidden')
  const maxWait = options.maxWaitMs ?? 120_000
  const startedAt = Date.now()

  for (let attempt = 0; ; attempt++) {
    let res
    try {
      res = await apiClient.get<Blob>(resolveDownloadRequestUrl(url, apiClient.defaults.baseURL), { responseType: 'blob', skipErrorToast: true, signal })
    } catch (e) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
      throw await documentPreviewErrorOf(e)
    }

    if (res.status !== 202) {
      // A 200 that is not a PDF (a proxy's error page, a login page) must not be shown as one.
      const type = String((res.headers as Record<string, unknown> | undefined)?.['content-type'] ?? '').toLowerCase()
      if (type && !type.includes('pdf')) throw new AttachmentPreviewError('network')

      return { blob: res.data instanceof Blob ? res.data : new Blob([res.data as BlobPart]) }
    }

    options.onPreparing?.()
    if (Date.now() - startedAt >= maxWait) throw new AttachmentPreviewError('timeout')

    const hint = Number((res.headers as Record<string, unknown> | undefined)?.['retry-after'])
    const hintMs = Number.isFinite(hint) && hint > 0 ? hint * 1000 : null
    const wait = options.delayMs ? options.delayMs(attempt, hintMs) : Math.min(5000, (hintMs ?? 2000) + attempt * 500)
    await abortableDelay(wait, signal)
  }
}
