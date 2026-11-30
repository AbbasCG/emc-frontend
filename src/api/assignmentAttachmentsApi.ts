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
export type AttachmentPreviewFailure = 'session' | 'forbidden' | 'missing' | 'unsupported' | 'throttled' | 'network'

export const ATTACHMENT_PREVIEW_MESSAGES: Record<AttachmentPreviewFailure, string> = {
  session: 'انتهت صلاحية الجلسة أو الرابط. سجّل الدخول من جديد ثم أعد المحاولة.',
  forbidden: 'لا تملك صلاحية فتح هذا الملف.',
  missing: 'الملف غير موجود أو حُذف من التخزين.',
  unsupported: 'المعاينة غير متاحة لهذا النوع من الملفات.',
  throttled: 'محاولات كثيرة خلال وقت قصير. انتظر قليلًا ثم أعد المحاولة.',
  network: 'تعذّر تحميل الملف. تحقق من الاتصال ثم أعد المحاولة.',
}

export class AttachmentPreviewError extends Error {
  readonly failure: AttachmentPreviewFailure

  constructor(failure: AttachmentPreviewFailure) {
    super(ATTACHMENT_PREVIEW_MESSAGES[failure])
    this.failure = failure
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
