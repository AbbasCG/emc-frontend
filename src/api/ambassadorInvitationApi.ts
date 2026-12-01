import apiClient from './axios'

/**
 * The public page behind the link in the «إكمال الدعوة» message. The token is sent in the request BODY (never a URL, so it is in no
 * access log) and nothing here stores it. A wrong, replaced, used or expired link answers 410 with a machine `status` / `reason`.
 */
export type InvitationStatus = 'valid' | 'expired' | 'used' | 'invalid'

export type InvitationInspection = {
  status: InvitationStatus
  /** Only for a valid link: the person's name and a masked email, so they recognise it is theirs. */
  name: string | null
  emailMasked: string | null
}

/** Thrown by acceptAmbassadorInvitation. `reason` = `expired` | `used` | `invalid` for the link itself; `validation` for a rejected password. */
export class InvitationError extends Error {
  readonly reason: string

  constructor(reason: string, message: string) {
    super(message)
    this.reason = reason
  }
}

const QUIET = { skipErrorToast: true } as Record<string, unknown>

function asStatus(v: unknown): InvitationStatus {
  return v === 'valid' || v === 'expired' || v === 'used' ? v : 'invalid'
}

function readData(body: unknown): Record<string, unknown> {
  const root = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  const data = root.data

  return data && typeof data === 'object' ? (data as Record<string, unknown>) : {}
}

export async function inspectAmbassadorInvitation(token: string): Promise<InvitationInspection> {
  const none: InvitationInspection = { status: 'invalid', name: null, emailMasked: null }
  if (!token) return none

  try {
    const res = await apiClient.post<unknown>('/ambassador-invitations/inspect', { token }, QUIET)
    const d = readData(res.data)

    return { status: asStatus(d.status), name: typeof d.name === 'string' ? d.name : null, emailMasked: typeof d.email_masked === 'string' ? d.email_masked : null }
  } catch (e) {
    const response = (e as { response?: { status?: number; data?: unknown } })?.response
    // the server's own answer for an unusable link (410) says which kind; anything else (network, 5xx) is an error to show
    if (response?.status === 410) return { ...none, status: asStatus(readData(response.data).status) }
    throw e
  }
}

/** Sets the password, which verifies the email and activates the ambassador profile. The link is single use. */
export async function acceptAmbassadorInvitation(token: string, password: string, passwordConfirmation: string): Promise<void> {
  try {
    await apiClient.post<unknown>('/ambassador-invitations/accept', { token, password, password_confirmation: passwordConfirmation }, QUIET)
  } catch (e) {
    const response = (e as { response?: { status?: number; data?: { reason?: string; message?: string; errors?: Record<string, string[]> } } })?.response
    const reason = response?.data?.reason
    if (reason === 'expired' || reason === 'used' || reason === 'invalid') {
      throw new InvitationError(reason, response?.data?.message ?? 'رابط الدعوة غير صالح.')
    }
    if (response?.status === 422) {
      const first = Object.values(response.data?.errors ?? {})[0]?.[0]
      throw new InvitationError('validation', first ?? response.data?.message ?? 'كلمة المرور غير مقبولة.')
    }
    throw e
  }
}
