import axios from 'axios'
import apiClient from './axios'
import { getSessionGate } from './sessionGate'
import { parseOwnStatus, type AmbassadorOwnStatus } from '@/api/ambassadorProfileApi'
import { unwrapData } from './unwrap'
import { normalizeAmbassadorForm } from '@/lib/ambassadorApply/normalize'

// ── Types ─────────────────────────────────────────────────────────────────────

export type AmbassadorStatus =
  | 'new'
  | 'under_review'
  | 'interview_scheduled'
  | 'approved'
  | 'rejected'
  | 'waitlisted'
  | 'cancelled'

export const AMBASSADOR_STATUS_LABELS: Record<AmbassadorStatus, string> = {
  new:                  'جديد',
  under_review:         'قيد المراجعة',
  interview_scheduled:  'مقابلة مجدولة',
  approved:             'مقبول',
  rejected:             'مرفوض',
  waitlisted:           'قائمة انتظار',
  cancelled:            'ملغى',
}

export const AMBASSADOR_STATUS_COLORS: Record<AmbassadorStatus, string> = {
  new:                  'bg-blue-100 text-blue-800',
  under_review:         'bg-amber-100 text-amber-800',
  interview_scheduled:  'bg-indigo-100 text-indigo-800',
  approved:             'bg-emerald-100 text-emerald-800',
  rejected:             'bg-red-100 text-red-800',
  waitlisted:           'bg-slate-100 text-slate-700',
  cancelled:            'bg-slate-100 text-slate-500',
}

export type AmbassadorApplication = {
  id: number
  uuid: string
  reference_number?: string | null
  status: AmbassadorStatus
  is_draft: boolean
  created_at?: string | null
  updated_at?: string | null
  submitted_at?: string | null
  source?: string | null

  // Personal
  full_name: string
  email: string
  mobile_phone: string
  nationality?: string | null
  gender?: string | null
  date_of_birth?: string | null
  country?: string | null
  city?: string | null

  // University
  university_name?: string | null
  university_type?: string | null
  faculty?: string | null
  major?: string | null
  study_year?: string | null
  student_number?: string | null
  student_status?: string | null
  expected_graduation_date?: string | null

  // Ambassador info
  motivation_why?: string | null
  contribution_what?: string | null
  expected_gain?: string | null
  biggest_achievement?: string | null
  biggest_challenge?: string | null
  has_volunteer_experience?: boolean
  has_event_organization_experience?: boolean
  has_teaching_experience?: boolean
  has_student_club_involvement?: boolean
  social_instagram?: string | null
  social_linkedin?: string | null
  social_facebook?: string | null
  social_tiktok?: string | null
  social_github?: string | null
  website_url?: string | null
  followers_count?: number | null

  // Arrays
  interests?: string[]
  skills?: string[]
  volunteer_experience_types?: string[]
  certifications?: string[]

  // Leadership
  has_led_team?: boolean
  has_organized_events?: boolean
  events_attendees_count?: number | null
  has_represented_university?: boolean

  // Availability
  weekly_hours_available?: number | null
  can_attend_university_events?: boolean
  can_represent_emc_outside?: boolean
  can_travel?: boolean
  owns_laptop?: boolean
  has_stable_internet?: boolean
  can_attend_weekly_meetings?: boolean

  // Files
  cv_view_url?: string | null
  has_student_id?: boolean
  has_photo?: boolean
  photo_url?: string | null
  certificate_count?: number

  // Admin
  admin_notes?: string | null
  interview_scheduled_at?: string | null
  reviewed_by?: { id: number; name: string } | null
  reviewed_at?: string | null
  status_updated_by?: { id: number; name: string } | null
  status_updated_at?: string | null
  notes?: AmbassadorNote[]
  status_history?: AmbassadorStatusHistory[]

  // «ملف السفير»: the number is plain reference data; the ambassador's OWN status and the linked account are sent only to a
  // viewer who may change it (`can_change_ambassador_status`), so the field's presence follows the permission.
  ambassador_number?: string | null
  can_change_ambassador_status?: boolean
  ambassador_status?: AmbassadorOwnStatus | null
  ambassador_status_label?: string | null
  /** The account this ambassador signs in with; `null` while unlinked. Present only with `can_change_ambassador_status`. */
  linked_account?: { id: number; name: string | null; email: string | null } | null
  /** Plain state of the account activation (no personal data): every staff viewer gets it. */
  ambassador_account_state?: AmbassadorAccountState | null
  /** The activation panel; only for someone who may change the status or activate the account, and only on the details view. */
  activation?: AmbassadorActivation | null
}

export type AmbassadorNote = {
  id: number
  content: string
  is_private: boolean
  author: string
  created_at?: string | null
}

export type AmbassadorStatusHistory = {
  id: number
  from_status: string | null
  to_status: string
  reason: string | null
  changed_by: string
  changed_at?: string | null
}

export type AmbassadorApplicationFormData = {
  // Step 1
  full_name: string
  email: string
  mobile_phone: string
  nationality: string
  gender: string
  date_of_birth: string
  country: string
  city: string
  // Step 2
  university_name: string
  university_type: string
  faculty: string
  major: string
  study_year: string
  student_number: string
  student_status: string
  expected_graduation_date: string
  // Step 3
  motivation_why: string
  contribution_what: string
  expected_gain: string
  biggest_achievement: string
  biggest_challenge: string
  has_volunteer_experience: boolean
  has_event_organization_experience: boolean
  has_teaching_experience: boolean
  has_student_club_involvement: boolean
  social_instagram: string
  social_linkedin: string
  social_facebook: string
  social_tiktok: string
  social_github: string
  website_url: string
  followers_count: string
  // Step 4
  interests: string[]
  // Step 5
  skills: string[]
  // Step 6
  has_led_team: boolean
  has_organized_events: boolean
  events_attendees_count: string
  has_represented_university: boolean
  // Step 7
  weekly_hours_available: string
  can_attend_university_events: boolean
  can_represent_emc_outside: boolean
  can_travel: boolean
  owns_laptop: boolean
  has_stable_internet: boolean
  can_attend_weekly_meetings: boolean
  // Step 8
  volunteer_experience_types: string[]
  // Step 9
  certifications: string[]
  // Step 10
  cv_file: File | null
  student_id_file: File | null
  photo_file: File | null
  certificate_files: File[]
  // Step 11
  agree_terms: boolean
}

export const defaultAmbassadorForm: AmbassadorApplicationFormData = {
  full_name: '', email: '', mobile_phone: '', nationality: '', gender: '',
  date_of_birth: '', country: '', city: '',
  university_name: '', university_type: '', faculty: '', major: '',
  study_year: '', student_number: '', student_status: '', expected_graduation_date: '',
  motivation_why: '', contribution_what: '', expected_gain: '',
  biggest_achievement: '', biggest_challenge: '',
  has_volunteer_experience: false, has_event_organization_experience: false,
  has_teaching_experience: false, has_student_club_involvement: false,
  social_instagram: '', social_linkedin: '', social_facebook: '',
  social_tiktok: '', social_github: '', website_url: '', followers_count: '',
  interests: [], skills: [],
  has_led_team: false, has_organized_events: false,
  events_attendees_count: '', has_represented_university: false,
  weekly_hours_available: '',
  can_attend_university_events: false, can_represent_emc_outside: false,
  can_travel: false, owns_laptop: false, has_stable_internet: false,
  can_attend_weekly_meetings: false,
  volunteer_experience_types: [], certifications: [],
  cv_file: null, student_id_file: null, photo_file: null, certificate_files: [],
  agree_terms: false,
}

export type AmbassadorListParams = {
  page?: number
  per_page?: number
  status?: AmbassadorStatus | 'all'
  search?: string
  country?: string
  city?: string
  university?: string
  university_name?: string
  specialization?: string
  major?: string
  gender?: string
  date_from?: string
  date_to?: string
}

export type AmbassadorFilterOptions = {
  countries: string[]
  cities: string[]
  universities: string[]
  specializations: string[]
}

export type AmbassadorListResult = {
  data: AmbassadorApplication[]
  meta: { current_page: number; last_page: number; per_page: number; total: number; from: number; to: number }
  statistics: Record<string, number>
  by_country: { country: string; count: number }[]
  monthly_trend: { month: string; count: number }[]
  /** What the signed-in viewer may do with the accounts of ambassadors (decided by the server, never guessed from the role). */
  capabilities: { manage_accounts: boolean }
}

// ── Public API ────────────────────────────────────────────────────────────────

export type AmbassadorSubmitResult = {
  application_id: number
  reference_number: string
  status: string
  submitted_at: string
  email_confirmation_queued: boolean
}

/** An upload of a CV, an ID card, a photo and up to 10 certificates over a phone network needs longer than the usual 20 s. */
export const AMBASSADOR_SUBMIT_TIMEOUT_MS = 120_000

export async function submitAmbassadorApplication(
  rawForm: AmbassadorApplicationFormData,
  draftToken?: string | null,
): Promise<AmbassadorSubmitResult> {
  // The values the server accepts: a phone without spaces or dashes, social accounts as full addresses, trimmed text.
  const form = normalizeAmbassadorForm(rawForm)
  const fd = new FormData()
  // Finalizing a saved draft needs ITS token (or the sign-in that saved it): an email in the form is never a key to a record.
  if (draftToken) fd.append('draft_token', draftToken)

  const appendStr = (key: string, val: string) => { if (val.trim()) fd.append(key, val.trim()) }
  const appendBool = (key: string, val: boolean) => fd.append(key, val ? '1' : '0')

  appendStr('full_name', form.full_name)
  appendStr('email', form.email)
  appendStr('mobile_phone', form.mobile_phone)
  appendStr('nationality', form.nationality)
  appendStr('gender', form.gender)
  appendStr('date_of_birth', form.date_of_birth)
  appendStr('country', form.country)
  appendStr('city', form.city)
  appendStr('university_name', form.university_name)
  appendStr('university_type', form.university_type)
  appendStr('faculty', form.faculty)
  appendStr('major', form.major)
  appendStr('study_year', form.study_year)
  appendStr('student_number', form.student_number)
  appendStr('student_status', form.student_status)
  appendStr('expected_graduation_date', form.expected_graduation_date)
  appendStr('motivation_why', form.motivation_why)
  appendStr('contribution_what', form.contribution_what)
  appendStr('expected_gain', form.expected_gain)
  appendStr('biggest_achievement', form.biggest_achievement)
  appendStr('biggest_challenge', form.biggest_challenge)
  appendBool('has_volunteer_experience', form.has_volunteer_experience)
  appendBool('has_event_organization_experience', form.has_event_organization_experience)
  appendBool('has_teaching_experience', form.has_teaching_experience)
  appendBool('has_student_club_involvement', form.has_student_club_involvement)
  appendStr('social_instagram', form.social_instagram)
  appendStr('social_linkedin', form.social_linkedin)
  appendStr('social_facebook', form.social_facebook)
  appendStr('social_tiktok', form.social_tiktok)
  appendStr('social_github', form.social_github)
  appendStr('website_url', form.website_url)
  if (form.followers_count.trim()) fd.append('followers_count', form.followers_count)
  form.interests.forEach((v, i) => fd.append(`interests[${i}]`, v))
  form.skills.forEach((v, i) => fd.append(`skills[${i}]`, v))
  appendBool('has_led_team', form.has_led_team)
  appendBool('has_organized_events', form.has_organized_events)
  if (form.events_attendees_count.trim()) fd.append('events_attendees_count', form.events_attendees_count)
  appendBool('has_represented_university', form.has_represented_university)
  if (form.weekly_hours_available.trim()) fd.append('weekly_hours_available', form.weekly_hours_available)
  appendBool('can_attend_university_events', form.can_attend_university_events)
  appendBool('can_represent_emc_outside', form.can_represent_emc_outside)
  appendBool('can_travel', form.can_travel)
  appendBool('owns_laptop', form.owns_laptop)
  appendBool('has_stable_internet', form.has_stable_internet)
  appendBool('can_attend_weekly_meetings', form.can_attend_weekly_meetings)
  form.volunteer_experience_types.forEach((v, i) => fd.append(`volunteer_experience_types[${i}]`, v))
  form.certifications.forEach((v, i) => fd.append(`certifications[${i}]`, v))
  if (form.cv_file) fd.append('cv_file', form.cv_file)
  if (form.student_id_file) fd.append('student_id_file', form.student_id_file)
  if (form.photo_file) fd.append('photo_file', form.photo_file)
  form.certificate_files.forEach((f, i) => fd.append(`certificate_files[${i}]`, f))
  fd.append('agree_terms', '1')

  // The page explains every failure itself and must never leave the form: no redirect on 401, on the forced
  // password-change 403 or on the suspended-account 403 (stayOnPage).
  const config = { skipErrorToast: true, stayOnPage: true, timeout: AMBASSADOR_SUBMIT_TIMEOUT_MS }
  const post = (extra: { _csrfRetried?: boolean } = {}) =>
    apiClient.post<{ success: boolean; data: AmbassadorSubmitResult }>('/ambassador-applications', fd, { ...config, ...extra })

  const identityAtSend = readIdentity()
  let res
  try {
    res = await post()
  } catch (error) {
    if (!shouldResendAfterCsrfMismatch(error, identityAtSend)) throw error
    // 419 (CSRF / session cookie out of date): the shared interceptor resends only anonymous requests, so a bearer-token
    // applicant would be told to «resend» into the same 419 forever. Fetch a fresh CSRF cookie and resend ONCE.
    await getSessionGate().reprime()
    // someone signed in, out or as another account meanwhile (in this tab or another): never resend under another identity
    if (!sameIdentity(readIdentity(), identityAtSend)) throw error
    res = await post({ _csrfRetried: true })
  }
  return (res.data as { data: AmbassadorSubmitResult }).data
}

/** Who a request goes out as, as far as this tab can tell: the bearer token, the cookie-session hint and the cached user id. */
type SendIdentity = { token: string | null; sessionHint: string | null; userId: string | null }

function readIdentity(): SendIdentity {
  try {
    let userId: string | null = null
    const rawUser = localStorage.getItem('emc_user')
    if (rawUser) {
      try {
        const id = (JSON.parse(rawUser) as { id?: unknown } | null)?.id
        userId = id === undefined || id === null ? null : String(id)
      } catch {
        userId = 'unparseable'
      }
    }

    return { token: localStorage.getItem('emc_token'), sessionHint: localStorage.getItem('emc_session_hint'), userId }
  } catch {
    return { token: null, sessionHint: null, userId: null }
  }
}

function sameIdentity(a: SendIdentity, b: SendIdentity): boolean {
  return a.token === b.token && a.sessionHint === b.sessionHint && a.userId === b.userId
}

/**
 * Resend a 419 once only when the request carried a bearer token (the identity is the token, not a cookie another tab may
 * have changed), it was not resent yet (by the interceptor or by us), no impersonation is active, and token, session hint
 * and user id are all unchanged since it was sent. With no bearer token (a guest, or cookie auth mode) the identity lives
 * in the session cookie, which a sign-in/out in another tab changes unseen: no automatic resend (anonymous requests are
 * already resent once by the interceptor); the page tells the person to refresh.
 */
function shouldResendAfterCsrfMismatch(error: unknown, atSend: SendIdentity): boolean {
  if (!axios.isAxiosError(error) || error.response?.status !== 419) return false
  if (error.config?._csrfRetried) return false
  if (atSend.token === null) return false
  try {
    if (sessionStorage.getItem('emc_sa_impersonation_active') === '1') return false
  } catch { /* no sessionStorage: nothing to guard */ }

  return sameIdentity(readIdentity(), atSend)
}

export async function saveAmbassadorDraft(
  data: Partial<AmbassadorApplicationFormData>,
  draftToken?: string,
): Promise<{ draft_token: string; id: number }> {
  const body: Record<string, unknown> = { ...data }
  if (draftToken) body.draft_token = draftToken
  const res = await apiClient.post('/ambassador-applications/draft', body, { skipErrorToast: true })
  return (res.data as Record<string, unknown>) as { draft_token: string; id: number }
}

// ── Admin API ─────────────────────────────────────────────────────────────────

export async function fetchAmbassadorApplications(
  params: AmbassadorListParams = {},
  signal?: AbortSignal,
): Promise<AmbassadorListResult> {
  const qs: Record<string, string> = {}
  if (params.page && params.page > 1) qs.page = String(params.page)
  if (params.per_page) qs.per_page = String(params.per_page)
  if (params.status && params.status !== 'all') qs.status = params.status
  if (params.search?.trim()) qs.search = params.search.trim()
  if (params.country?.trim() && params.country !== 'all') qs.country = params.country.trim()
  if (params.city?.trim()) qs.city = params.city.trim()
  const university = (params.university ?? params.university_name)?.trim()
  if (university) qs.university = university
  const specialization = (params.specialization ?? params.major)?.trim()
  if (specialization) qs.specialization = specialization
  if (params.gender && params.gender !== 'all') qs.gender = params.gender
  if (params.date_from) qs.date_from = params.date_from
  if (params.date_to) qs.date_to = params.date_to

  const query = Object.keys(qs).length ? '?' + new URLSearchParams(qs).toString() : ''
  const res = await apiClient.get<unknown>(`/admin/ambassador-applications${query}`, {
    skipErrorToast: true,
    signal,
  } as Record<string, unknown>)
  const body = res.data as Record<string, unknown>

  const rawList = Array.isArray(body?.data) ? (body.data as unknown[]) : []
  const data = rawList
    .filter((r): r is Record<string, unknown> => typeof r === 'object' && r !== null)
    .map(normalizeApplication)

  const rawMeta = (body?.meta ?? {}) as Record<string, unknown>

  return {
    data,
    meta: {
      current_page: Number(rawMeta.current_page ?? 1),
      last_page:    Number(rawMeta.last_page    ?? 1),
      per_page:     Number(rawMeta.per_page     ?? 20),
      total:        Number(rawMeta.total        ?? data.length),
      from:         Number(rawMeta.from         ?? 1),
      to:           Number(rawMeta.to           ?? data.length),
    },
    statistics: (body?.statistics ?? {}) as Record<string, number>,
    by_country: (body?.by_country ?? []) as { country: string; count: number }[],
    monthly_trend: (body?.monthly_trend ?? []) as { month: string; count: number }[],
    capabilities: { manage_accounts: ((body?.capabilities ?? {}) as Record<string, unknown>).manage_accounts === true },
  }
}

export async function fetchAmbassadorFilterOptions(
  params: { country?: string; city?: string } = {},
  signal?: AbortSignal,
): Promise<AmbassadorFilterOptions> {
  const qs: Record<string, string> = {}
  if (params.country?.trim()) qs.country = params.country.trim()
  if (params.city?.trim()) qs.city = params.city.trim()
  const query = Object.keys(qs).length ? '?' + new URLSearchParams(qs).toString() : ''
  const res = await apiClient.get<unknown>(`/admin/ambassador-applications/filter-options${query}`, {
    skipErrorToast: true,
    signal,
  } as Record<string, unknown>)
  const body = res.data as Record<string, unknown>
  const data = (body?.data ?? body ?? {}) as Record<string, unknown>
  const asStringList = (v: unknown): string[] =>
    Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : []

  return {
    countries: asStringList(data.countries),
    cities: asStringList(data.cities),
    universities: asStringList(data.universities),
    specializations: asStringList(data.specializations),
  }
}

export async function fetchAmbassadorApplication(id: number): Promise<AmbassadorApplication> {
  const res = await apiClient.get<unknown>(`/admin/ambassador-applications/${id}`, { skipErrorToast: true } as Record<string, unknown>)
  const inner = unwrapData<unknown>(res.data)
  return normalizeApplication(
    inner && typeof inner === 'object' ? (inner as Record<string, unknown>) : {},
  )
}

export async function updateAmbassadorStatus(
  id: number,
  status: AmbassadorStatus,
  reason?: string,
  adminNotes?: string,
  interviewScheduledAt?: string,
): Promise<AmbassadorApplication> {
  const body: Record<string, unknown> = { status }
  if (reason) body.reason = reason
  if (adminNotes !== undefined) body.admin_notes = adminNotes
  if (interviewScheduledAt) body.interview_scheduled_at = interviewScheduledAt

  const res = await apiClient.patch<unknown>(
    `/admin/ambassador-applications/${id}/status`,
    body,
    { skipErrorToast: true } as Record<string, unknown>,
  )
  const inner = unwrapData<unknown>(res.data)
  return normalizeApplication(
    inner && typeof inner === 'object' ? (inner as Record<string, unknown>) : { id, status },
  )
}

/** «بانتظار ربط الحساب» · «بانتظار تفعيل الحساب» · «مفعَّل» — what the activation of an ambassador's account is waiting for. */
export type AmbassadorAccountState = 'pending_link' | 'pending_invitation' | 'pending_activation' | 'activated'

export const AMBASSADOR_ACCOUNT_STATE_LABELS: Record<AmbassadorAccountState, string> = {
  pending_link: 'بانتظار ربط الحساب',
  // the platform created the account and sent an invitation its owner has not completed yet
  pending_invitation: 'بانتظار إكمال الدعوة',
  pending_activation: 'بانتظار تفعيل الحساب',
  activated: 'مفعَّل',
}

export type AmbassadorEmailKind = 'pending_link' | 'pending_activation' | 'activated' | 'invitation'

/** The state of a message straight from the email log. */
export type AmbassadorMailState = { status: string | null; error: string | null; queued_at: string | null }

/** An account that already uses the application's email: shown for REVIEW, never replaced by a new one. */
export type AmbassadorEmailMatch = {
  id: number
  name: string | null
  email: string | null
  role: string | null
  email_verified: boolean
  is_active: boolean
  deleted: boolean
}

/** The invitation sent for the account the platform created. `open` = can still be used, `expired`, `completed`, `revoked` = replaced. */
export type AmbassadorInvitationPanel = {
  state: 'open' | 'expired' | 'completed' | 'revoked'
  created_at: string | null
  created_by: string | null
  expires_at: string | null
  used_at: string | null
  email: AmbassadorMailState
  can_resend: boolean
  /** The invitation will never be completed: revoke it and release the record (an account that was never used is deleted). */
  can_cancel: boolean
}

/** Verification of the linked account's email: may it be sent now, why not, and the last message sent. */
export type AmbassadorVerificationPanel = {
  can_send: boolean
  reason: string | null
  last: (AmbassadorMailState & { by: string | null }) | null
}

/** The linked account with what a person needs to verify the link before activating: its role and its email verification. */
export type AmbassadorActivationAccount = {
  id: number
  name: string | null
  email: string | null
  role: string | null
  email_verified: boolean
  is_active: boolean
}

export type AmbassadorActivation = {
  state: AmbassadorAccountState | null
  account: AmbassadorActivationAccount | null
  /** Why activation cannot run now: status_not_active · no_account · account_inactive · email_unverified. */
  blockers: string[]
  /** The account holds a role other than a learner's: replacing it needs an explicit confirmation. */
  requires_role_confirmation: boolean
  /** `proven`: the server saw the applicant submit while signed in to this account. `unproven`: only the email matches. */
  ownership: 'proven' | 'unproven' | null
  /** The server could not prove ownership: an admin must confirm they verified it before activating. */
  requires_ownership_confirmation: boolean
  activated_at: string | null
  activated_by: string | null
  role_before: string | null
  email: { kind: AmbassadorEmailKind | null; status: string | null; error: string | null; queued_at: string | null }
  /** The viewer may activate it right now (holds the permission, nothing blocks it, not activated yet). */
  can_activate: boolean
  /** An approved record nobody is linked to yet: an authorised admin may link an account after verifying its owner. */
  can_link: boolean
  /** The signed-in account the application was submitted from, when there is one (`verified_source`: recorded by a first-party sign-in). */
  submitter: { id: number; name: string | null; verified_source: boolean } | null
  /** «إنشاء حساب سفير وإرسال دعوة»: no account uses the email, so the platform may create one for the ambassador. */
  can_invite: boolean
  /** Accounts that already use the application's email (when there are any, nothing is created: a person reviews them). */
  email_matches: AmbassadorEmailMatch[]
  invitation: AmbassadorInvitationPanel | null
  verification: AmbassadorVerificationPanel | null
}

/** What the server answers when the ambassador's own status changes: the status only, never the applicant's data. */
export type AmbassadorOwnStatusPatch = { ambassador_status: AmbassadorOwnStatus; ambassador_status_label: string | null }

/**
 * Changes the ambassador's OWN status (active / paused / former): the `ambassadors.change_status` permission. Separate from the
 * application's status above and from the account's own status.
 */
export async function updateAmbassadorOwnStatus(id: number, status: AmbassadorOwnStatus, reason?: string): Promise<AmbassadorOwnStatusPatch> {
  const body: Record<string, unknown> = { ambassador_status: status }
  if (reason) body.reason = reason

  const res = await apiClient.patch<unknown>(
    `/admin/ambassador-applications/${id}/ambassador-status`,
    body,
    { skipErrorToast: true } as Record<string, unknown>,
  )
  const inner = unwrapData<unknown>(res.data)
  const raw = inner && typeof inner === 'object' ? (inner as Record<string, unknown>) : {}

  return {
    ambassador_status: parseOwnStatus(raw.ambassador_status) ?? status,
    ambassador_status_label: parseStr(raw.ambassador_status_label),
  }
}

function parseAccountState(v: unknown): AmbassadorAccountState | null {
  return v === 'pending_link' || v === 'pending_invitation' || v === 'pending_activation' || v === 'activated' ? v : null
}

function parseMailState(raw: unknown): AmbassadorMailState {
  const m = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}

  return { status: parseStr(m.status), error: parseStr(m.error), queued_at: parseStr(m.queued_at) }
}

function parseInvitation(raw: unknown): AmbassadorInvitationPanel | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const state = r.state === 'open' || r.state === 'expired' || r.state === 'completed' || r.state === 'revoked' ? r.state : null
  if (!state) return null

  return {
    state,
    created_at: parseStr(r.created_at),
    created_by: parseStr(r.created_by),
    expires_at: parseStr(r.expires_at),
    used_at: parseStr(r.used_at),
    email: parseMailState(r.email),
    can_resend: r.can_resend === true,
    can_cancel: r.can_cancel === true,
  }
}

function parseVerification(raw: unknown): AmbassadorVerificationPanel | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const last = r.last && typeof r.last === 'object' ? (r.last as Record<string, unknown>) : null

  return {
    can_send: r.can_send === true,
    reason: parseStr(r.reason),
    last: last ? { ...parseMailState(last), by: parseStr(last.by) } : null,
  }
}

function parseEmailMatches(raw: unknown): AmbassadorEmailMatch[] {
  if (!Array.isArray(raw)) return []

  return raw
    .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object')
    .map((m) => ({
      id: Number(m.id ?? 0), name: parseStr(m.name), email: parseStr(m.email), role: parseStr(m.role),
      email_verified: m.email_verified === true, is_active: m.is_active === true, deleted: m.deleted === true,
    }))
}

export function normalizeActivation(raw: unknown): AmbassadorActivation | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const acc = r.account && typeof r.account === 'object' ? (r.account as Record<string, unknown>) : null
  const email = r.email && typeof r.email === 'object' ? (r.email as Record<string, unknown>) : {}
  const kindRaw = email.kind
  const kind: AmbassadorEmailKind | null =
    kindRaw === 'pending_link' || kindRaw === 'pending_activation' || kindRaw === 'activated' || kindRaw === 'invitation' ? kindRaw : null

  return {
    state: parseAccountState(r.state),
    account: acc ? {
      id: Number(acc.id ?? 0), name: parseStr(acc.name), email: parseStr(acc.email), role: parseStr(acc.role),
      email_verified: acc.email_verified === true, is_active: acc.is_active === true,
    } : null,
    blockers: Array.isArray(r.blockers) ? r.blockers.filter((b): b is string => typeof b === 'string') : [],
    requires_role_confirmation: r.requires_role_confirmation === true,
    ownership: r.ownership === 'proven' || r.ownership === 'unproven' ? r.ownership : null,
    requires_ownership_confirmation: r.requires_ownership_confirmation === true,
    activated_at: parseStr(r.activated_at),
    activated_by: parseStr(r.activated_by),
    role_before: parseStr(r.role_before),
    email: { kind, status: parseStr(email.status), error: parseStr(email.error), queued_at: parseStr(email.queued_at) },
    can_activate: r.can_activate === true,
    can_link: r.can_link === true,
    submitter: r.submitter && typeof r.submitter === 'object' ? {
      id: Number((r.submitter as Record<string, unknown>).id ?? 0),
      name: parseStr((r.submitter as Record<string, unknown>).name),
      verified_source: (r.submitter as Record<string, unknown>).verified_source === true,
    } : null,
    can_invite: r.can_invite === true,
    email_matches: parseEmailMatches(r.email_matches),
    invitation: parseInvitation(r.invitation),
    verification: parseVerification(r.verification),
  }
}

/** Thrown by activateAmbassadorAccount: `reason` is the server's machine code (needs_confirmation, email_unverified, forbidden_role…). */
export class AmbassadorActivationError extends Error {
  readonly reason: string

  /** Accounts the server wants a person to REVIEW (an existing account that blocked an invitation). */
  readonly accounts: AmbassadorEmailMatch[]

  constructor(reason: string, message: string, accounts: AmbassadorEmailMatch[] = []) {
    super(message)
    this.reason = reason
    this.accounts = accounts
  }
}

/**
 * «تفعيل حساب السفير»: the linked account's role becomes «سفير», the profile is switched on and one message is queued. An account that
 * holds another role is replaced only with `confirmRoleReplace` (the server answers 409 `needs_confirmation` otherwise). Idempotent.
 */
export async function activateAmbassadorAccount(id: number, confirmRoleReplace = false, expectedRole: string | null = null, confirmOwnership = false): Promise<AmbassadorActivation & { already: boolean }> {
  try {
    const res = await apiClient.post<unknown>(
      `/admin/ambassador-applications/${id}/activate-account`,
      {
        ...(confirmRoleReplace ? { confirm_role_replace: true, expected_role: expectedRole } : {}),
        ...(confirmOwnership ? { confirm_ownership: true } : {}),
      },
      { skipErrorToast: true } as Record<string, unknown>,
    )
    const inner = unwrapData<unknown>(res.data)
    const rec = inner && typeof inner === 'object' ? (inner as Record<string, unknown>) : {}
    const panel = normalizeActivation(rec)
    if (!panel) throw new Error('تعذّر قراءة نتيجة التفعيل')

    return { ...panel, already: rec.already === true }
  } catch (e) {
    const data = (e as { response?: { data?: { reason?: string; message?: string } } })?.response?.data
    if (data?.reason) throw new AmbassadorActivationError(data.reason, data.message ?? 'تعذّر تفعيل الحساب')
    throw e
  }
}

/**
 * «ربط الحساب»: links an approved ambassador to the account an authorised admin VERIFIED belongs to the applicant (the account's exact
 * email, or its id). `confirmOwnership` is that admin's explicit attestation; the server refuses without it, and refuses the person who
 * submitted the application. A link changes no role: activation is a separate step. Throws AmbassadorActivationError with the reason.
 */
export async function linkAmbassadorAccount(
  id: number,
  account: { email?: string; userId?: number },
  confirmOwnership: boolean,
): Promise<{ id: number; already: boolean; state: AmbassadorAccountState | null }> {
  try {
    const res = await apiClient.post<unknown>(
      `/admin/ambassador-applications/${id}/link-account`,
      {
        ...(account.email ? { email: account.email.trim() } : {}),
        ...(account.userId ? { user_id: account.userId } : {}),
        ...(confirmOwnership ? { confirm_ownership: true } : {}),
      },
      { skipErrorToast: true } as Record<string, unknown>,
    )
    const inner = unwrapData<unknown>(res.data)
    const rec = inner && typeof inner === 'object' ? (inner as Record<string, unknown>) : {}

    return { id: Number(rec.id ?? id), already: rec.already === true, state: parseAccountState(rec.state) }
  } catch (e) {
    const data = (e as { response?: { data?: { reason?: string; message?: string } } })?.response?.data
    if (data?.reason) throw new AmbassadorActivationError(data.reason, data.message ?? 'تعذّر ربط الحساب')
    throw e
  }
}

/** The server's refusal (machine `reason`, Arabic `message`, and the accounts to review when there are any) as an AmbassadorActivationError. */
function accountActionError(e: unknown, fallback: string): unknown {
  const data = (e as { response?: { data?: { reason?: string; message?: string; accounts?: unknown } } })?.response?.data
  if (data?.reason) return new AmbassadorActivationError(data.reason, data.message ?? fallback, parseEmailMatches(data.accounts))

  return e
}

const QUIET = { skipErrorToast: true } as Record<string, unknown>

/**
 * «إنشاء حساب سفير وإرسال دعوة»: the server re-checks that no account uses the email, creates the account (role «سفير», inactive until the
 * invitation is completed), links it and sends ONE message with a single-use expiring link. Pressing twice changes nothing. Refusals
 * (`account_exists`, `ambiguous_match`…) arrive as AmbassadorActivationError with `accounts` to review.
 */
export async function inviteAmbassadorAccount(id: number): Promise<{ already: boolean; mailQueued: boolean }> {
  try {
    const res = await apiClient.post<unknown>(`/admin/ambassador-applications/${id}/invite-account`, {}, QUIET)
    const inner = unwrapData<unknown>(res.data)

    const flags = inner && typeof inner === 'object' ? (inner as Record<string, unknown>) : {}

    return { already: flags.already === true, mailQueued: flags.mail_queued !== false }
  } catch (e) {
    throw accountActionError(e, 'تعذّر إنشاء الحساب وإرسال الدعوة')
  }
}

/** A new link for an invitation that expired or was lost (the previous link stops working); rate limited by the server. */
export async function resendAmbassadorInvitation(id: number): Promise<void> {
  try {
    await apiClient.post<unknown>(`/admin/ambassador-applications/${id}/resend-invitation`, {}, QUIET)
  } catch (e) {
    throw accountActionError(e, 'تعذّر إرسال رابط جديد')
  }
}

/** Revokes the open link and releases the record from the invitation. */
export async function cancelAmbassadorInvitation(id: number): Promise<{ accountDeleted: boolean }> {
  try {
    const res = await apiClient.post<unknown>(`/admin/ambassador-applications/${id}/cancel-invitation`, {}, QUIET)
    const inner = unwrapData<unknown>(res.data)

    return { accountDeleted: !!inner && typeof inner === 'object' && (inner as Record<string, unknown>).account_deleted === true }
  } catch (e) {
    throw accountActionError(e, 'تعذّر إلغاء الدعوة')
  }
}

/** «إرسال رسالة توثيق البريد» to the linked, existing, unverified account. Changes no role and activates nothing. */
export async function sendAmbassadorVerification(id: number): Promise<void> {
  try {
    await apiClient.post<unknown>(`/admin/ambassador-applications/${id}/send-email-verification`, {}, QUIET)
  } catch (e) {
    throw accountActionError(e, 'تعذّر إرسال رسالة التوثيق')
  }
}

export type VerificationBatchExcluded = { id: number; name: string | null; reason: string; label: string }

/** What a bulk send WOULD do for these records; nothing is sent. */
export type VerificationBatchPreview = {
  total: number
  eligible: number
  excluded: number
  eligibleIds: number[]
  excludedItems: VerificationBatchExcluded[]
  byReason: Record<string, number>
}

export type VerificationBatchResult = {
  sent: number
  excluded: number
  total: number
  /** The same request answered again from memory: nothing new was sent. */
  replayed: boolean
  results: { id: number; name: string | null; sent: boolean; reason: string | null; label: string | null }[]
}

function readObject(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
}

export async function previewAmbassadorVerificationBatch(ids: number[]): Promise<VerificationBatchPreview> {
  try {
    const res = await apiClient.post<unknown>('/admin/ambassador-applications/verification-batch', { mode: 'preview', ids }, QUIET)
    const d = readObject(unwrapData<unknown>(res.data))
    const items = Array.isArray(d.excluded_items) ? d.excluded_items : []

    return {
      total: Number(d.total ?? ids.length),
      eligible: Number(d.eligible ?? 0),
      excluded: Number(d.excluded ?? 0),
      eligibleIds: Array.isArray(d.eligible_ids) ? d.eligible_ids.map(Number) : [],
      excludedItems: items.map((i) => {
        const o = readObject(i)

        return { id: Number(o.id ?? 0), name: parseStr(o.name), reason: String(o.reason ?? ''), label: String(o.label ?? o.reason ?? '') }
      }),
      byReason: Object.fromEntries(Object.entries(readObject(d.by_reason)).map(([k, v]) => [k, Number(v)])),
    }
  } catch (e) {
    throw accountActionError(e, 'تعذّر حساب المؤهلين للإرسال')
  }
}

/** Sends to the eligible ones. `requestId` identifies THIS request: the same id again returns the remembered result and sends nothing. */
export async function sendAmbassadorVerificationBatch(ids: number[], requestId: string): Promise<VerificationBatchResult> {
  try {
    const res = await apiClient.post<unknown>('/admin/ambassador-applications/verification-batch', { mode: 'send', ids, request_id: requestId }, QUIET)
    const d = readObject(unwrapData<unknown>(res.data))
    const rows = Array.isArray(d.results) ? d.results : []

    return {
      sent: Number(d.sent ?? 0),
      excluded: Number(d.excluded ?? 0),
      total: Number(d.total ?? ids.length),
      replayed: d.replayed === true,
      results: rows.map((r) => {
        const o = readObject(r)

        return { id: Number(o.id ?? 0), name: parseStr(o.name), sent: o.sent === true, reason: parseStr(o.reason), label: parseStr(o.label) }
      }),
    }
  } catch (e) {
    throw accountActionError(e, 'تعذّر إرسال رسائل التوثيق')
  }
}

export async function addAmbassadorNote(
  id: number,
  content: string,
  isPrivate = true,
): Promise<AmbassadorNote> {
  const res = await apiClient.post<unknown>(
    `/admin/ambassador-applications/${id}/notes`,
    { content, is_private: isPrivate },
    { skipErrorToast: true } as Record<string, unknown>,
  )
  return unwrapData<AmbassadorNote>(res.data)!
}

export async function deleteAmbassadorNote(id: number, noteId: number): Promise<void> {
  await apiClient.delete(`/admin/ambassador-applications/${id}/notes/${noteId}`, { skipErrorToast: true } as Record<string, unknown>)
}

export async function fetchAmbassadorAnalytics(): Promise<Record<string, unknown>> {
  const res = await apiClient.get<unknown>('/admin/ambassador-applications/analytics', { skipErrorToast: true } as Record<string, unknown>)
  return (unwrapData<Record<string, unknown>>(res.data) ?? {})
}

// ── Normalizer ────────────────────────────────────────────────────────────────

function parseStr(v: unknown): string | null {
  if (v == null) return null
  const s = String(v).trim()
  return s || null
}

function parseBool(v: unknown): boolean {
  return v === true || v === 1 || v === '1' || v === 'true'
}

function parseNum(v: unknown): number | null {
  const n = Number(v)
  return v != null && Number.isFinite(n) ? n : null
}

const ALLOWED_STATUSES: AmbassadorStatus[] = [
  'new', 'under_review', 'interview_scheduled', 'approved', 'rejected', 'waitlisted', 'cancelled',
]

function normalizeApplication(raw: Record<string, unknown>): AmbassadorApplication {
  const statusRaw = String(raw.status ?? 'new').toLowerCase()
  const status: AmbassadorStatus = ALLOWED_STATUSES.includes(statusRaw as AmbassadorStatus)
    ? (statusRaw as AmbassadorStatus)
    : 'new'

  const parseStrArray = (v: unknown): string[] => {
    if (Array.isArray(v)) return v.filter((s) => typeof s === 'string') as string[]
    return []
  }

  return {
    id:     Number(raw.id ?? 0),
    uuid:   String(raw.uuid ?? ''),
    reference_number: parseStr(raw.reference_number),
    status,
    is_draft: parseBool(raw.is_draft),
    created_at: parseStr(raw.created_at),
    updated_at: parseStr(raw.updated_at),
    submitted_at: parseStr(raw.submitted_at),
    source: parseStr(raw.source),
    full_name:    String(raw.full_name ?? ''),
    email:        String(raw.email ?? ''),
    mobile_phone: String(raw.mobile_phone ?? ''),
    nationality:  parseStr(raw.nationality),
    gender:       parseStr(raw.gender),
    date_of_birth: parseStr(raw.date_of_birth),
    country:      parseStr(raw.country),
    city:         parseStr(raw.city),
    university_name:          parseStr(raw.university_name),
    university_type:          parseStr(raw.university_type),
    faculty:                  parseStr(raw.faculty),
    major:                    parseStr(raw.major),
    study_year:               parseStr(raw.study_year),
    student_number:           parseStr(raw.student_number),
    student_status:           parseStr(raw.student_status),
    expected_graduation_date: parseStr(raw.expected_graduation_date),
    motivation_why:    parseStr(raw.motivation_why),
    contribution_what: parseStr(raw.contribution_what),
    expected_gain:     parseStr(raw.expected_gain),
    biggest_achievement: parseStr(raw.biggest_achievement),
    biggest_challenge:   parseStr(raw.biggest_challenge),
    has_volunteer_experience:           parseBool(raw.has_volunteer_experience),
    has_event_organization_experience:  parseBool(raw.has_event_organization_experience),
    has_teaching_experience:            parseBool(raw.has_teaching_experience),
    has_student_club_involvement:       parseBool(raw.has_student_club_involvement),
    social_instagram: parseStr(raw.social_instagram),
    social_linkedin:  parseStr(raw.social_linkedin),
    social_facebook:  parseStr(raw.social_facebook),
    social_tiktok:    parseStr(raw.social_tiktok),
    social_github:    parseStr(raw.social_github),
    website_url:      parseStr(raw.website_url),
    followers_count:  parseNum(raw.followers_count),
    interests:                  parseStrArray(raw.interests),
    skills:                     parseStrArray(raw.skills),
    volunteer_experience_types: parseStrArray(raw.volunteer_experience_types),
    certifications:             parseStrArray(raw.certifications),
    has_led_team:               parseBool(raw.has_led_team),
    has_organized_events:       parseBool(raw.has_organized_events),
    events_attendees_count:     parseNum(raw.events_attendees_count),
    has_represented_university: parseBool(raw.has_represented_university),
    weekly_hours_available:     parseNum(raw.weekly_hours_available),
    can_attend_university_events: parseBool(raw.can_attend_university_events),
    can_represent_emc_outside:    parseBool(raw.can_represent_emc_outside),
    can_travel:                   parseBool(raw.can_travel),
    owns_laptop:                  parseBool(raw.owns_laptop),
    has_stable_internet:          parseBool(raw.has_stable_internet),
    can_attend_weekly_meetings:   parseBool(raw.can_attend_weekly_meetings),
    cv_view_url:             parseStr(raw.cv_view_url),
    has_student_id:          parseBool(raw.has_student_id),
    has_photo:               parseBool(raw.has_photo),
    photo_url:               parseStr(raw.photo_url),
    certificate_count:       parseNum(raw.certificate_count) ?? 0,
    admin_notes:            parseStr(raw.admin_notes),
    interview_scheduled_at: parseStr(raw.interview_scheduled_at),
    reviewed_by:   raw.reviewed_by as { id: number; name: string } | null ?? null,
    reviewed_at:   parseStr(raw.reviewed_at),
    status_updated_by: raw.status_updated_by as { id: number; name: string } | null ?? null,
    status_updated_at: parseStr(raw.status_updated_at),
    notes:          Array.isArray(raw.notes) ? raw.notes as AmbassadorNote[] : undefined,
    status_history: Array.isArray(raw.status_history) ? raw.status_history as AmbassadorStatusHistory[] : undefined,
    ambassador_number: parseStr(raw.ambassador_number),
    can_change_ambassador_status: raw.can_change_ambassador_status === true,
    ambassador_status: parseOwnStatus(raw.ambassador_status),
    ambassador_account_state: parseAccountState(raw.ambassador_account_state),
    activation: normalizeActivation(raw.activation),
    ambassador_status_label: parseStr(raw.ambassador_status_label),
    linked_account: raw.linked_account && typeof raw.linked_account === 'object'
      ? {
          id: Number((raw.linked_account as Record<string, unknown>).id ?? 0),
          name: parseStr((raw.linked_account as Record<string, unknown>).name),
          email: parseStr((raw.linked_account as Record<string, unknown>).email),
        }
      : null,
  }
}
