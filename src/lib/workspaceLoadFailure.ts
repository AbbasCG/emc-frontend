import axios from 'axios'

/**
 * Why the FIRST read of «مساحة العمل المكلّف بها» failed, read from the axios error, so the page can say the truth instead of
 * «check your connection» for every failure:
 * - `network`: no response at all (offline, DNS, CORS-blocked answer, reset). A browser reports a CORS-blocked 404/502 the same
 *   way, so the wording never claims the connection is the only cause.
 * - `timeout`: no response because the request timed out (axios `ECONNABORTED` / `ETIMEDOUT`)
 * - `unauthenticated` (401) / `forbidden` (403): the app's normal handling of a 401 stays untouched; the page only words it
 * - `unavailable`: the endpoint answered 404 (not deployed / not found) or 5xx
 * - `unknown`: anything else (another status, or an error that is not an HTTP one)
 */
export type WorkspaceFailureKind = 'network' | 'timeout' | 'unauthenticated' | 'forbidden' | 'unavailable' | 'unknown'

export interface WorkspaceFailure {
  kind: WorkspaceFailureKind
  /** The HTTP status, or null when there was no response (or the error was not an HTTP one). */
  status: number | null
  /** The server's machine-readable `code` (or, with no response, axios's `err.code` such as ERR_NETWORK), only when it is a short, plain token: it is shown to support. */
  code: string | null
}

const SAFE_CODE = /^[A-Za-z0-9_.:-]{1,60}$/
const TIMEOUT_CODES = new Set(['ECONNABORTED', 'ETIMEDOUT'])

const safeCode = (raw: unknown): string | null => (typeof raw === 'string' && SAFE_CODE.test(raw) ? raw : null)

export function classifyWorkspaceFailure(err: unknown): WorkspaceFailure {
  if (!axios.isAxiosError(err)) return { kind: 'unknown', status: null, code: null }
  if (!err.response) {
    const code = safeCode(err.code)

    return { kind: code !== null && TIMEOUT_CODES.has(code) ? 'timeout' : 'network', status: null, code }
  }

  const status = err.response.status
  const data = err.response.data as { code?: unknown } | null | undefined
  const code = safeCode(data && typeof data === 'object' ? data.code : undefined)

  if (status === 401) return { kind: 'unauthenticated', status, code }
  if (status === 403) return { kind: 'forbidden', status, code }
  if (status === 404 || status >= 500) return { kind: 'unavailable', status, code }

  return { kind: 'unknown', status, code }
}

export interface WorkspaceFailureText {
  /** The sentence under the card title. */
  message: string
  /**
   * The small muted line for support: a label and a Latin value (status and/or code) that the page renders left-to-right,
   * or null when there is nothing to read.
   */
  detail: { label: string; value: string } | null
}

export function workspaceFailureText(failure: WorkspaceFailure | null): WorkspaceFailureText {
  const parts = failure ? [failure.status !== null ? String(failure.status) : null, failure.code].filter((p): p is string => p !== null) : []
  const detail = parts.length > 0 ? { label: 'رمز الخطأ:', value: parts.join(' · ') } : null

  switch (failure?.kind) {
    case 'network':
      return { message: 'تعذر الوصول إلى الخادم. تحقق من الاتصال ثم أعد المحاولة، وإن استمر فأبلغ الدعم', detail }
    case 'timeout':
      return { message: 'انتهت مهلة الاتصال بالخادم، أعد المحاولة', detail }
    case 'forbidden':
      return { message: 'ليست لديك صلاحية لعرض هذه الصفحة', detail }
    case 'unauthenticated':
      return { message: 'انتهت جلستك أو لم تسجّل الدخول. سجّل الدخول من جديد ثم أعد المحاولة', detail }
    case 'unavailable':
      return { message: 'الخدمة غير متاحة الآن على الخادم. أعد المحاولة بعد قليل، وإن استمر الخطأ فأبلغ الدعم', detail }
    default:
      return { message: 'حدث خطأ غير متوقع. أعد المحاولة، وإن استمر الخطأ فأبلغ الدعم', detail }
  }
}
