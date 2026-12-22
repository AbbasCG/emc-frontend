import { beforeEach, describe, expect, it, vi } from 'vitest'
import apiClient from '@/api/axios'
import {
  INSTRUCTOR_INVITATIONS_PERMISSION,
  InstructorAcceptError,
  InstructorInvitationError,
  acceptInstructorInvitation,
  canManageInstructorInvitations,
  canManageStandaloneInstructorInvitations,
  cancelInstructorInvitation,
  createInstructorInvitation,
  createStandaloneInstructorInvitation,
  fetchCourseInstructorInvitation,
  inspectInstructorInvitation,
  listStandaloneInstructorInvitations,
  lookupInstructorEmail,
  normalizeInvitationPanel,
  resendInstructorInvitation,
} from '@/api/instructorInvitationApi'

vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))
const get = apiClient.get as unknown as ReturnType<typeof vi.fn>
const post = apiClient.post as unknown as ReturnType<typeof vi.fn>

const RAW_PANEL = {
  id: 7,
  course_id: 12,
  email: 'demo.instructor@emc.test',
  state: 'pending',
  state_label_ar: 'بانتظار إكمال البيانات',
  created_at: '2026-12-03T10:00:00Z',
  created_by: 'مسؤول البرامج',
  expires_at: '2026-12-06T10:00:00Z',
  completed_at: null,
  cancelled_at: null,
  mail: { state: 'failed', queued_at: null, sent_at: null, failed_at: '2026-12-03T10:02:00Z', error_ar: 'رفض خادم البريد الرسالة.' },
  can: { resend: true, cancel: false },
  review: { reason_ar: 'البريد يخص حسابًا قائمًا ويحتاج مراجعة', account_role: 'student', account_id: 4 },
}

const httpError = (status: number, data: unknown) => Object.assign(new Error('failed'), { response: { status, data } })

beforeEach(() => {
  get.mockReset()
  post.mockReset()
})

describe('permission', () => {
  it('shows the entry to the root roles and to holders of instructor_invitations.manage only', () => {
    expect(INSTRUCTOR_INVITATIONS_PERMISSION).toBe('instructor_invitations.manage')
    expect(canManageInstructorInvitations(null)).toBe(false)
    expect(canManageInstructorInvitations({ role: 'programs_manager', permissions: [] })).toBe(false)
    expect(canManageInstructorInvitations({ role: 'programs_manager', permissions: ['courses.view'] })).toBe(false)
    expect(canManageInstructorInvitations({ role: 'programs_manager', permissions: ['instructor_invitations.manage'] })).toBe(true)
    expect(canManageInstructorInvitations({ role: 'super_admin', permissions: [] })).toBe(true)
    expect(canManageInstructorInvitations({ role: 'tech_admin' })).toBe(true)
    expect(canManageInstructorInvitations({ role: 'student', permissions: undefined })).toBe(false)
  })

  it('mirrors the server gate: a role outside the admitted list never sees it, even with the permission', () => {
    for (const role of ['admin', 'department_manager', 'programs_manager']) {
      expect(canManageInstructorInvitations({ role, permissions: ['instructor_invitations.manage'] })).toBe(true)
      expect(canManageInstructorInvitations({ role, permissions: [] })).toBe(false)
    }
    for (const role of ['hr_manager', 'finance_manager', 'instructor', 'student']) {
      expect(canManageInstructorInvitations({ role, permissions: ['instructor_invitations.manage'] })).toBe(false)
    }
    expect(canManageInstructorInvitations({ role: null, permissions: ['instructor_invitations.manage'] })).toBe(false)
  })
})

describe('course-less entry permission (instructors page)', () => {
  it('admin with the permission and super_admin only; the course-form gate is unchanged', () => {
    expect(canManageStandaloneInstructorInvitations(null)).toBe(false)
    expect(canManageStandaloneInstructorInvitations({ role: 'super_admin', permissions: [] })).toBe(true)
    expect(canManageStandaloneInstructorInvitations({ role: 'admin', permissions: ['instructor_invitations.manage'] })).toBe(true)
    expect(canManageStandaloneInstructorInvitations({ role: 'admin', permissions: [] })).toBe(false)
    for (const role of ['tech_admin', 'department_manager', 'programs_manager', 'hr_manager', 'instructor', 'student']) {
      expect(canManageStandaloneInstructorInvitations({ role, permissions: ['instructor_invitations.manage'] })).toBe(false)
    }
    // the course form still admits these roles
    expect(canManageInstructorInvitations({ role: 'programs_manager', permissions: ['instructor_invitations.manage'] })).toBe(true)
    expect(canManageInstructorInvitations({ role: 'department_manager', permissions: ['instructor_invitations.manage'] })).toBe(true)
    expect(canManageInstructorInvitations({ role: 'tech_admin' })).toBe(true)
  })
})

describe('panel normaliser', () => {
  it('reads the contract fields', () => {
    const p = normalizeInvitationPanel(RAW_PANEL)!
    expect(p).toMatchObject({ id: 7, courseId: 12, email: 'demo.instructor@emc.test', state: 'pending', stateLabel: 'بانتظار إكمال البيانات', createdBy: 'مسؤول البرامج' })
    expect(p.mail).toEqual({ state: 'failed', queuedAt: null, sentAt: null, failedAt: '2026-12-03T10:02:00Z', error: 'رفض خادم البريد الرسالة.' })
    expect(p.can).toEqual({ resend: true, cancel: false })
    // the reason only: an account_role / account_id the server might still send is dropped
    expect(p.review).toEqual({ reasonAr: 'البريد يخص حسابًا قائمًا ويحتاج مراجعة' })
  })

  it('never throws on a thin or odd payload: unknown state -> needs_review, no mail -> none, no `can` -> nothing allowed', () => {
    expect(normalizeInvitationPanel(null)).toBeNull()
    expect(normalizeInvitationPanel({ nope: true })).toBeNull()
    const p = normalizeInvitationPanel({ id: 3, state: 'weird', mail: { state: 'odd' }, created_by: { name: 'س' } })!
    expect(p.state).toBe('needs_review')
    expect(p.stateLabel).toBe('بحاجة لمراجعة')
    expect(p.mail.state).toBe('none')
    expect(p.can).toEqual({ resend: false, cancel: false })
    expect(p.createdBy).toBe('س')
    expect(p.review).toBeNull()
    expect(normalizeInvitationPanel({ id: 4, state: 'pending', mail: { state: 'skipped', error_ar: 'موقوف' } })!.mail).toMatchObject({ state: 'skipped', error: 'موقوف' })
  })
})

describe('staff calls', () => {
  it('lookup POSTs the email in the BODY (never a query string) and reads every state', async () => {
    post.mockResolvedValueOnce({ data: { data: { state: 'instructor', instructor: { id: 5, name: 'خالد', email: 'k@emc.test' } } } })
    const r = await lookupInstructorEmail('k@emc.test')
    expect(post).toHaveBeenCalledWith('/admin/instructor-invitations/lookup', { email: 'k@emc.test' }, expect.anything())
    expect(get).not.toHaveBeenCalled()
    expect(r.state).toBe('instructor')
    expect(r.instructor).toEqual({ id: 5, name: 'خالد', email: 'k@emc.test' })
    post.mockResolvedValueOnce({ data: { data: { state: 'instructor', instructor: { id: null, user_id: 9, name: 'بلا ملف', email: 'p@emc.test' } } } })
    expect((await lookupInstructorEmail('p@emc.test')).instructor).toEqual({ id: null, name: 'بلا ملف', email: 'p@emc.test' })
    post.mockResolvedValueOnce({ data: { data: { state: 'needs_review', role: 'student' } } })
    const review = await lookupInstructorEmail('s@emc.test')
    expect(review.state).toBe('needs_review')
    // no role is ever exposed, even if one slips into the answer
    expect(review).not.toHaveProperty('role')
    post.mockResolvedValueOnce({ data: { data: { state: 'open_invitation', invitation: RAW_PANEL } } })
    expect((await lookupInstructorEmail('o@emc.test')).invitation?.id).toBe(7)
    post.mockResolvedValueOnce({ data: { data: { state: 'something-new' } } })
    expect((await lookupInstructorEmail('n@emc.test')).state).toBe('available')
  })

  it('lookup sends course_id only when the course exists; an open invitation on another course comes back WITHOUT a panel', async () => {
    post.mockResolvedValueOnce({ data: { data: { state: 'open_invitation' } } })
    const other = await lookupInstructorEmail('o@emc.test', 12)
    expect(post).toHaveBeenLastCalledWith('/admin/instructor-invitations/lookup', { email: 'o@emc.test', course_id: 12 }, expect.anything())
    expect(other).toMatchObject({ state: 'open_invitation', invitation: null })
    post.mockResolvedValueOnce({ data: { data: { state: 'available' } } })
    await lookupInstructorEmail('n@emc.test', null)
    expect(post).toHaveBeenLastCalledWith('/admin/instructor-invitations/lookup', { email: 'n@emc.test' }, expect.anything())
    post.mockResolvedValueOnce({ data: { data: { state: 'available' } } })
    await lookupInstructorEmail('n@emc.test')
    expect(post).toHaveBeenLastCalledWith('/admin/instructor-invitations/lookup', { email: 'n@emc.test' }, expect.anything())
  })

  it('lookup sends without_course: true only when asked (the instructors page), never by default (the course form)', async () => {
    post.mockResolvedValueOnce({ data: { data: { state: 'open_invitation', invitation: RAW_PANEL } } })
    const own = await lookupInstructorEmail('o@emc.test', null, { withoutCourse: true })
    expect(post).toHaveBeenLastCalledWith('/admin/instructor-invitations/lookup', { email: 'o@emc.test', without_course: true }, expect.anything())
    expect(own.invitation?.id).toBe(7)

    post.mockResolvedValueOnce({ data: { data: { state: 'open_invitation' } } })
    const bare = await lookupInstructorEmail('o@emc.test', 12)
    expect(post).toHaveBeenLastCalledWith('/admin/instructor-invitations/lookup', { email: 'o@emc.test', course_id: 12 }, expect.anything())
    expect(bare).toMatchObject({ state: 'open_invitation', invitation: null })

    post.mockResolvedValueOnce({ data: { data: { state: 'available' } } })
    await lookupInstructorEmail('o@emc.test', null, { withoutCourse: false })
    expect(post).toHaveBeenLastCalledWith('/admin/instructor-invitations/lookup', { email: 'o@emc.test' }, expect.anything())
  })

  it('create and resend report mail_state (queued / skipped / failed) next to the panel; anything else is null', async () => {
    for (const state of ['queued', 'skipped', 'failed'] as const) {
      post.mockResolvedValueOnce({ status: 200, data: { data: RAW_PANEL, created: false, mail_queued: state === 'queued', mail_state: state } })
      const r = await createInstructorInvitation(12, 'a@b.co')
      expect(r).toMatchObject({ created: false, mailState: state, mailQueued: state === 'queued' })
      post.mockResolvedValueOnce({ status: 200, data: { data: RAW_PANEL, mail_queued: state === 'queued', mail_state: state } })
      expect(await resendInstructorInvitation(12, 7)).toMatchObject({ mailState: state, mailQueued: state === 'queued' })
    }
    post.mockResolvedValueOnce({ status: 200, data: { data: RAW_PANEL, mail_state: 'weird' } })
    expect((await createInstructorInvitation(12, 'a@b.co')).mailState).toBeNull()
  })

  it.each(['other_role', 'disabled', 'deleted'])('an older server state %s reads as the one neutral needs_review', async (legacy) => {
    post.mockResolvedValueOnce({ data: { data: { state: legacy } } })
    expect((await lookupInstructorEmail('x@emc.test')).state).toBe('needs_review')
  })

  it('lookup failure carries the server message and code', async () => {
    post.mockRejectedValueOnce(httpError(403, { message: 'غير مصرّح.', code: 'forbidden' }))
    await expect(lookupInstructorEmail('x@emc.test')).rejects.toMatchObject({ message: 'غير مصرّح.', code: 'forbidden', status: 403 })
  })

  it('reads the latest invitation of a course (null when there is none)', async () => {
    get.mockResolvedValueOnce({ data: { data: RAW_PANEL } })
    expect((await fetchCourseInstructorInvitation(12))?.id).toBe(7)
    expect(get).toHaveBeenCalledWith('/admin/courses/12/instructor-invitation', expect.anything())
    get.mockResolvedValueOnce({ data: { data: null } })
    expect(await fetchCourseInstructorInvitation(12)).toBeNull()
  })

  it('creating tells 201 (new) from 200 (the same open invitation, no new message)', async () => {
    post.mockResolvedValueOnce({ status: 201, data: { data: RAW_PANEL } })
    const a = await createInstructorInvitation(12, 'demo.instructor@emc.test')
    expect(a.created).toBe(true)
    expect(post).toHaveBeenCalledWith('/admin/courses/12/instructor-invitations', { email: 'demo.instructor@emc.test' }, expect.anything())
    post.mockResolvedValueOnce({ status: 200, data: { data: RAW_PANEL } })
    expect((await createInstructorInvitation(12, 'demo.instructor@emc.test')).created).toBe(false)
  })

  it('creating reports mail_queued (false = saved but nothing was sent), null when the server does not say', async () => {
    post.mockResolvedValueOnce({ status: 201, data: { data: { ...RAW_PANEL, mail: { state: 'skipped' } }, mail_queued: false } })
    const held = await createInstructorInvitation(12, 'a@b.co')
    expect(held.mailQueued).toBe(false)
    expect(held.panel.mail.state).toBe('skipped')
    post.mockResolvedValueOnce({ status: 201, data: { data: RAW_PANEL, mail_queued: true } })
    expect((await createInstructorInvitation(12, 'a@b.co')).mailQueued).toBe(true)
    post.mockResolvedValueOnce({ status: 201, data: { data: RAW_PANEL } })
    expect((await createInstructorInvitation(12, 'a@b.co')).mailQueued).toBeNull()
  })

  it('course_not_draft, mail_paused and throttled keep their codes; an Arabic fallback fills a missing message', async () => {
    post.mockRejectedValueOnce(httpError(409, { code: 'course_not_draft', message: 'الدعوة للمسودات فقط.' }))
    expect(await createInstructorInvitation(12, 'a@b.co').catch((e) => e)).toMatchObject({ code: 'course_not_draft', status: 409, message: 'الدعوة للمسودات فقط.' })
    post.mockRejectedValueOnce(httpError(409, { code: 'mail_paused' }))
    const paused = await resendInstructorInvitation(12, 7).catch((e) => e)
    expect(paused).toMatchObject({ code: 'mail_paused', status: 409 })
    expect(paused.message).toContain('الإرسال موقوف')
  })

  it('invitation_expired keeps its reason (throttled / mail_paused), the retry hint and the expired panel; create reports renewed', async () => {
    post.mockRejectedValueOnce(httpError(429, { code: 'invitation_expired', reason: 'throttled', retry_after: 25, message: 'تعذّر التجديد.', data: { ...RAW_PANEL, state: 'expired' } }))
    const throttled = await createInstructorInvitation(12, 'a@b.co').catch((e) => e)
    expect(throttled).toMatchObject({ code: 'invitation_expired', reason: 'throttled', status: 429, retryAfter: 25 })
    expect(throttled.panel?.state).toBe('expired')
    post.mockRejectedValueOnce(httpError(409, { code: 'invitation_expired', reason: 'mail_paused', message: 'موقوف.', data: { ...RAW_PANEL, state: 'expired' } }))
    expect(await createInstructorInvitation(12, 'a@b.co').catch((e) => e)).toMatchObject({ reason: 'mail_paused', retryAfter: null })
    post.mockResolvedValueOnce({ status: 200, data: { data: RAW_PANEL, created: false, renewed: true, mail_queued: true, mail_state: 'queued' } })
    expect(await createInstructorInvitation(12, 'a@b.co')).toMatchObject({ created: false, renewed: true, mailState: 'queued' })
    post.mockResolvedValueOnce({ status: 200, data: { data: RAW_PANEL, created: false, renewed: false, mail_queued: null, mail_state: null } })
    expect(await createInstructorInvitation(12, 'a@b.co')).toMatchObject({ renewed: false, mailState: null, mailQueued: null })
  })

  it('a 429 is `throttled` even without a code, and carries the retry hint (body, then Retry-After header)', async () => {
    post.mockRejectedValueOnce(httpError(429, { message: 'محاولات كثيرة.', retry_after: 42 }))
    expect(await createInstructorInvitation(12, 'a@b.co').catch((e) => e)).toMatchObject({ code: 'throttled', status: 429, retryAfter: 42, message: 'محاولات كثيرة.' })
    post.mockRejectedValueOnce(Object.assign(new Error('x'), { response: { status: 429, data: {}, headers: { 'retry-after': '30' } } }))
    expect(await lookupInstructorEmail('a@b.co').catch((e) => e)).toMatchObject({ code: 'throttled', retryAfter: 30 })
    post.mockRejectedValueOnce(httpError(429, {}))
    expect(await lookupInstructorEmail('a@b.co').catch((e) => e)).toMatchObject({ code: 'throttled', retryAfter: null })
  })

  it('email_has_open_invitation is generic: no panel (of another course) ever comes out of it', async () => {
    post.mockRejectedValueOnce(httpError(409, { code: 'email_has_open_invitation', message: 'توجد دعوة مفتوحة.', data: { ...RAW_PANEL, course_id: 99 } }))
    const err = await createInstructorInvitation(12, 'a@b.co').catch((e) => e)
    expect(err).toMatchObject({ code: 'email_has_open_invitation', status: 409 })
    expect(err.panel).toBeNull()
  })

  it.each(['instructor_exists', 'account_needs_review', 'course_has_instructor'])('creating refused with %s keeps the code, the Arabic message and any panel / instructor', async (code) => {
    post.mockRejectedValueOnce(httpError(code === 'account_needs_review' ? 409 : 422, {
      message: 'رسالة عربية.',
      code,
      data: { ...RAW_PANEL, state: 'needs_review' },
      instructor: { id: 5, name: 'خالد', email: 'k@emc.test' },
    }))
    const err = await createInstructorInvitation(12, 'k@emc.test').catch((e) => e)
    expect(err).toBeInstanceOf(InstructorInvitationError)
    expect(err.code).toBe(code)
    expect(err.message).toBe('رسالة عربية.')
    expect(err.panel?.state).toBe('needs_review')
    expect(err.instructor?.id).toBe(5)
  })

  it('a network failure is passed through untouched', async () => {
    const net = Object.assign(new Error('Network Error'), { response: undefined })
    post.mockRejectedValueOnce(net)
    await expect(createInstructorInvitation(12, 'a@b.co')).rejects.toBe(net)
  })

  it('an unreadable success answer is an error, not a silent null', async () => {
    post.mockResolvedValueOnce({ status: 201, data: { data: null } })
    await expect(createInstructorInvitation(12, 'a@b.co')).rejects.toBeInstanceOf(InstructorInvitationError)
  })

  it('resend and cancel post to the invitation routes and return the new panel', async () => {
    post.mockResolvedValueOnce({ status: 200, data: { data: { ...RAW_PANEL, mail: { state: 'queued' } } } })
    const resent = await resendInstructorInvitation(12, 7)
    expect(resent.panel.mail.state).toBe('queued')
    expect(resent.mailState).toBeNull()
    expect(post).toHaveBeenLastCalledWith('/admin/courses/12/instructor-invitations/7/resend', {}, expect.anything())
    post.mockResolvedValueOnce({ status: 200, data: { data: { ...RAW_PANEL, state: 'cancelled' } } })
    expect((await cancelInstructorInvitation(12, 7)).state).toBe('cancelled')
    expect(post).toHaveBeenLastCalledWith('/admin/courses/12/instructor-invitations/7/cancel', {}, expect.anything())
    post.mockRejectedValueOnce(httpError(409, { message: 'لا يمكن الإلغاء.' }))
    await expect(cancelInstructorInvitation(12, 7)).rejects.toMatchObject({ message: 'لا يمكن الإلغاء.', status: 409 })
  })
})

describe('public calls', () => {
  it('inspect posts the token in the BODY and reads the public view', async () => {
    post.mockResolvedValueOnce({ data: { data: { state: 'valid', course_title: 'التسويق الرقمي', email_masked: 'd***@emc.test', expires_at: 'x', required_fields: ['phone', 3], limits: { bio: 2000, image_max_kb: 3072, odd: 'x' } } } })
    const r = await inspectInstructorInvitation('T'.repeat(64))
    expect(post).toHaveBeenCalledWith('/instructor-invitations/inspect', { token: 'T'.repeat(64) }, expect.anything())
    expect(r).toEqual({ state: 'valid', courseTitle: 'التسويق الرقمي', emailMasked: 'd***@emc.test', expiresAt: 'x', requiredFields: ['phone'], limits: { bio: 2000, image_max_kb: 3072 } })
  })

  it('inspect reads a bare (un-enveloped) answer and maps unknown states to unavailable', async () => {
    post.mockResolvedValueOnce({ data: { state: 'cancelled' } })
    expect((await inspectInstructorInvitation('T'.repeat(64))).state).toBe('cancelled')
    post.mockResolvedValueOnce({ data: { state: 'invitation_expired' } })
    expect((await inspectInstructorInvitation('T'.repeat(64))).state).toBe('expired')
    post.mockResolvedValueOnce({ data: { state: 'martian' } })
    expect((await inspectInstructorInvitation('T'.repeat(64))).state).toBe('unavailable')
  })

  it('inspect without a token never calls the server; a 404 / 410 answer is a state, anything else is thrown', async () => {
    expect((await inspectInstructorInvitation('')).state).toBe('unavailable')
    expect(post).not.toHaveBeenCalled()
    post.mockRejectedValueOnce(httpError(404, { state: 'unavailable' }))
    expect((await inspectInstructorInvitation('T'.repeat(64))).state).toBe('unavailable')
    post.mockRejectedValueOnce(httpError(410, { data: { state: 'used' } }))
    expect((await inspectInstructorInvitation('T'.repeat(64))).state).toBe('used')
    const boom = httpError(500, {})
    post.mockRejectedValueOnce(boom)
    await expect(inspectInstructorInvitation('T'.repeat(64))).rejects.toBe(boom)
  })

  const INPUT = { token: 'T'.repeat(64), name: 'سارة', title: 'التسويق', bio: 'نبذة', password: 'Str0ng-Pass-9', passwordConfirmation: 'Str0ng-Pass-9', image: null, termsAccepted: true, ageConfirmed: true, extra: { phone: '+966500000000' }, countryCode: 'SA', city: 'الرياض', timezone: 'Asia/Riyadh' }

  it('accept sends multipart fields (and the photo only when chosen) and returns the login url', async () => {
    post.mockResolvedValueOnce({ data: { success: true, message: 'تم', login_url: '/login' } })
    const photo = new File([new Uint8Array(4)], 'me.webp', { type: 'image/webp' })
    const r = await acceptInstructorInvitation({ ...INPUT, image: photo })
    expect(r).toEqual({ message: 'تم', loginUrl: '/login' })
    const fd = post.mock.calls[0][1] as FormData
    expect(post.mock.calls[0][0]).toBe('/instructor-invitations/accept')
    expect(fd.get('token')).toBe('T'.repeat(64))
    expect(fd.get('phone')).toBe('+966500000000')
    expect(fd.get('terms_accepted')).toBe('1')
    expect(fd.get('age_confirmed')).toBe('1')
    expect(fd.get('country_code')).toBe('SA')
    expect(fd.get('city')).toBe('الرياض')
    expect(fd.get('timezone')).toBe('Asia/Riyadh')
    expect((fd.get('image') as File).name).toBe('me.webp')

    post.mockResolvedValueOnce({ data: { success: true } })
    await acceptInstructorInvitation(INPUT)
    expect((post.mock.calls[1][1] as FormData).has('image')).toBe(false)
  })

  it.each([
    ['expired', 410], ['used', 410], ['cancelled', 410], ['unavailable', 404], ['needs_review', 409], ['invitation_used', 410],
  ])('accept refused with code %s is a LINK error with that state', async (code, status) => {
    post.mockRejectedValueOnce(httpError(status, { code, message: 'رسالة.' }))
    const err = await acceptInstructorInvitation(INPUT).catch((e) => e)
    expect(err).toBeInstanceOf(InstructorAcceptError)
    expect(err.kind).toBe('link')
    expect(err.state).toBe(code.replace('invitation_', ''))
  })

  it('accept refused with 410 and no code still reads as a link error', async () => {
    post.mockRejectedValueOnce(httpError(410, { state: 'expired' }))
    const err = await acceptInstructorInvitation(INPUT).catch((e) => e)
    expect(err.kind).toBe('link')
    expect(err.state).toBe('expired')
  })

  it('accept refused with 422 is a VALIDATION error carrying the first message per field', async () => {
    post.mockRejectedValueOnce(httpError(422, { message: 'Validation failed.', errors: { password: ['ضعيفة.', 'x'], image: 'الصورة غير صالحة.' } }))
    const err = await acceptInstructorInvitation(INPUT).catch((e) => e)
    expect(err.kind).toBe('validation')
    expect(err.fieldErrors).toEqual({ password: 'ضعيفة.', image: 'الصورة غير صالحة.' })
    expect(err.message).toBe('ضعيفة.')
  })

  it('accept passes network / server failures through untouched', async () => {
    const boom = httpError(500, {})
    post.mockRejectedValueOnce(boom)
    await expect(acceptInstructorInvitation(INPUT)).rejects.toBe(boom)
  })
})

describe('invitations with no course (instructors page)', () => {
  it('creates on the course-less route with the email in the body, reading the same answers as the course route', async () => {
    post.mockResolvedValueOnce({ status: 201, data: { data: { ...RAW_PANEL, course_id: null }, mail_queued: true, mail_state: 'queued' } })
    const out = await createStandaloneInstructorInvitation('new@emc.test')
    expect(post).toHaveBeenLastCalledWith('/admin/instructor-invitations', { email: 'new@emc.test' }, expect.anything())
    expect(out).toMatchObject({ created: true, mailState: 'queued', mailQueued: true })
    expect(out.panel.courseId).toBeNull()

    post.mockRejectedValueOnce(httpError(409, { success: false, code: 'instructor_exists', message: 'مدرب موجود.', instructor: { id: 5, user_id: 50, name: 'خالد', email: 'k@emc.test' } }))
    expect(await createStandaloneInstructorInvitation('k@emc.test').catch((e) => e)).toMatchObject({ code: 'instructor_exists', instructor: { id: 5 } })
  })

  it('a plain 422 shows the server message for the email field, not the summary line', async () => {
    post.mockRejectedValueOnce(httpError(422, { message: 'البريد غير صالح. (و خطأ آخر)', errors: { email: ['البريد غير صالح.'] } }))
    expect(await createStandaloneInstructorInvitation('x@y').catch((e) => e)).toMatchObject({ status: 422, code: null, message: 'البريد غير صالح.' })
  })

  it('resend and cancel of a course-less invitation use its own routes', async () => {
    post.mockResolvedValueOnce({ status: 200, data: { data: { ...RAW_PANEL, course_id: null } } })
    await resendInstructorInvitation(null, 7)
    expect(post).toHaveBeenLastCalledWith('/admin/instructor-invitations/7/resend', {}, expect.anything())
    post.mockResolvedValueOnce({ status: 200, data: { data: { ...RAW_PANEL, course_id: null, state: 'cancelled' } } })
    await cancelInstructorInvitation(null, 7)
    expect(post).toHaveBeenLastCalledWith('/admin/instructor-invitations/7/cancel', {}, expect.anything())
  })

  it('lists one page by state, reading the paginator in its usual envelopes', async () => {
    get.mockResolvedValueOnce({ data: { success: true, data: [{ ...RAW_PANEL, course_id: null }, { id: 0 }], meta: { current_page: 2, last_page: 3, per_page: 20, total: 21 }, counts: { pending: 4, expired: 2, needs_review: 0, completed: 15, cancelled: 'x' } } })
    const page = await listStandaloneInstructorInvitations({ state: 'pending', page: 2 })
    expect(get).toHaveBeenLastCalledWith('/admin/instructor-invitations', expect.objectContaining({ params: { state: 'pending', page: 2 } }))
    expect(page).toMatchObject({ currentPage: 2, lastPage: 3, total: 21 })
    expect(page.counts).toEqual({ pending: 4, expired: 2, needs_review: 0, completed: 15 })
    expect(page.items.map((p) => p.id)).toEqual([7])

    get.mockResolvedValueOnce({ data: { data: { data: [RAW_PANEL], current_page: 1, last_page: 1, total: 1 } } })
    expect((await listStandaloneInstructorInvitations({ state: 'all' })).items).toHaveLength(1)
    expect(get).toHaveBeenLastCalledWith('/admin/instructor-invitations', expect.objectContaining({ params: {} }))

    get.mockResolvedValueOnce({ data: [RAW_PANEL] })
    expect(await listStandaloneInstructorInvitations()).toMatchObject({ currentPage: 1, lastPage: 1, total: 1 })

    get.mockRejectedValueOnce(httpError(403, { message: 'غير مصرّح.' }))
    expect(await listStandaloneInstructorInvitations().catch((e) => e)).toMatchObject({ status: 403, message: 'غير مصرّح.' })
  })

  it('inspect reads a nested course title, and no course at all as null', async () => {
    post.mockResolvedValueOnce({ data: { data: { state: 'valid', course: { title: 'التسويق' } } } })
    expect((await inspectInstructorInvitation('T'.repeat(64))).courseTitle).toBe('التسويق')
    post.mockResolvedValueOnce({ data: { data: { state: 'valid', course: null } } })
    expect((await inspectInstructorInvitation('T'.repeat(64))).courseTitle).toBeNull()
    post.mockResolvedValueOnce({ data: { success: true, state: 'valid', with_course: false, course_title: null } })
    expect((await inspectInstructorInvitation('T'.repeat(64))).courseTitle).toBeNull()
  })

  it('a course invitation refused because of an open course-less one says so (without_course), and never carries a panel', async () => {
    post.mockRejectedValueOnce(httpError(409, { success: false, code: 'email_has_open_invitation', message: 'توجد دعوة مفتوحة من صفحة المدربين.', course: null, without_course: true }))
    const err = await createInstructorInvitation(12, 'a@b.co').catch((e) => e)
    expect(err).toMatchObject({ code: 'email_has_open_invitation', withoutCourse: true, panel: null })
    post.mockRejectedValueOnce(httpError(409, { success: false, code: 'email_has_open_invitation', message: 'على دورة أخرى.', course: { id: 3, title: 'x' } }))
    expect(await createInstructorInvitation(12, 'a@b.co').catch((e) => e)).toMatchObject({ withoutCourse: false })
  })
})
