import axios from 'axios'
import apiClient from './axios'
import { unwrapData } from './unwrap'
import {
  forgetRegistrationSource,
  forgetViaCode,
  rememberedRegistrationSource,
  withViaSourceCode,
  type RegistrationSource,
} from '@/utils/registrationSource'

/** Avoid generic global 422 toast — Register page shows field-level errors */
const silent = { skipErrorToast: true as const }

export type RegistrationSubmitPayload = {
  course_id: number
  full_name: string
  phone: string
  email: string
  city: string
  gender: string
  notes: string
  registration_code?: string
  payment_provider?: string
  /** Sent for UX context; backend ignores via validated() */
  country?: string
  country_code?: string
  phone_country_code?: string
  /** Where the registration came from (allowlisted and set once by the server). Omitted = the one remembered for this course, if any. */
  source?: RegistrationSource
  /** «مصدر رابط التسجيل»: the platform link code (`?via=`) of THIS course. Omitted = the one remembered for this course, if any. */
  source_code?: string
}

/** Body for POST `/courses/{id}/register` — course id is in the URL */
export type CourseRegisterBody = Omit<RegistrationSubmitPayload, 'course_id'>

export type RegistrationResponse = {
  id: number
  checkout_url?: string | null
  payment_id?: number | null
}

/** The remembered source and platform link code (see `registrationSource.ts`) are attached unless the caller named them. */
function withSource<T extends { source?: RegistrationSource }>(courseId: number, body: T): T {
  const remembered = body.source ? null : rememberedRegistrationSource(courseId)

  return withViaSourceCode('course', courseId, remembered ? { ...body, source: remembered } : body)
}

/**
 * The platform link code is kept until the registration is active: a paid registration (it answers with a checkout page) keeps it for
 * the checkout and a retried payment; anything else (free, pending approval, already registered) is done with it.
 */
function settleViaCode(courseId: number, checkoutUrl: string | null | undefined): void {
  if (!checkoutUrl) forgetViaCode('course', courseId)
}

/**
 * Preferred: POST /courses/{course}/register (under configured `/api` base).
 * Falls back to legacy POST /register if the route is missing (404) or not allowed (405).
 */
export async function registerForCourse(
  courseId: number,
  body: CourseRegisterBody,
): Promise<RegistrationResponse> {
  const path = `/courses/${courseId}/register`
  if (import.meta.env.DEV) {
    console.log('[EMC registration submit]', {
      method: 'POST',
      path,
      baseURL: apiClient.defaults.baseURL,
      payloadKeys: Object.keys(body),
    })
  }
  const res = await apiClient.post<{ data: RegistrationResponse }>(path, withSource(courseId, body), silent)
  const out = unwrapData<RegistrationResponse>(res.data)
  forgetRegistrationSource(courseId)
  settleViaCode(courseId, out?.checkout_url)
  if (import.meta.env.DEV) {
    console.log('[EMC registration submit] response', { httpStatus: res.status, id: out?.id })
  }
  return out
}

export async function submitCourseRegistration(
  payload: RegistrationSubmitPayload,
): Promise<RegistrationResponse> {
  const { course_id, ...rest } = payload
  try {
    return await registerForCourse(course_id, rest)
  } catch (first) {
    if (!axios.isAxiosError(first)) throw first
    const st = first.response?.status
    if (import.meta.env.DEV && st === 409) {
      console.log('[EMC registration submit] duplicate / conflict', {
        status: st,
        body: first.response?.data,
      })
    }
    if (st !== 404 && st !== 405) throw first
    if (import.meta.env.DEV) {
      console.log('[EMC registration submit] fallback POST /register', { course_id })
    }
    const res = await apiClient.post<{ data: RegistrationResponse }>('/register', withSource(course_id, payload), silent)
    forgetRegistrationSource(course_id)
    const out = unwrapData<RegistrationResponse>(res.data)
    settleViaCode(course_id, out?.checkout_url)
    return out
  }
}

export type SignedInRegistration = {
  /** The new (or existing, on 409) registration's status as the server named it; null when it did not say. */
  status: string | null
  /** A paid program answers with a checkout page instead of an active registration. */
  checkoutUrl: string | null
  alreadyRegistered: boolean
}

function rec(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function statusOf(body: unknown): string | null {
  const b = rec(body) ?? {}
  const reg = rec(b.registration) ?? rec(rec(b.data)?.registration) ?? rec(b.data) ?? {}
  const s = reg.status

  return typeof s === 'string' && s.trim() !== '' ? s : null
}

/**
 * The signed-in learner registers with their own account details (the server fills name, email, phone and city from the account), as the
 * course page does, with `source`. A 409 «already registered» is not an error here: the caller goes on as for a registration.
 */
export async function registerSignedInForCourse(courseId: number, source: RegistrationSource): Promise<SignedInRegistration> {
  try {
    const res = await apiClient.post<unknown>(`/courses/${courseId}/register`, withViaSourceCode('course', courseId, { source }), silent)
    const b = rec(res.data) ?? {}
    const checkout = typeof b.checkout_url === 'string' && b.checkout_url ? b.checkout_url : null
    forgetRegistrationSource(courseId)
    settleViaCode(courseId, checkout)

    return { status: statusOf(res.data), checkoutUrl: checkout, alreadyRegistered: false }
  } catch (e) {
    if (axios.isAxiosError(e) && e.response?.status === 409) {
      forgetRegistrationSource(courseId)
      forgetViaCode('course', courseId)
      return { status: statusOf(e.response.data), checkoutUrl: null, alreadyRegistered: true }
    }
    throw e
  }
}
