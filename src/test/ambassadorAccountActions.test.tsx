import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError } from 'axios'
import AmbassadorActivationCard from '@/components/admin/AmbassadorActivationCard'
import AmbassadorVerificationBatchModal from '@/components/admin/AmbassadorVerificationBatchModal'
import { AmbassadorActivationError, type AmbassadorActivation, type AmbassadorApplication, type VerificationBatchPreview } from '@/api/ambassadorApplicationApi'

/**
 * «إنشاء حساب سفير وإرسال دعوة» and «إرسال رسالة توثيق البريد» (one record, and for a selection) in the ambassador details and list:
 * the screen shows only what the server says is possible, explains the effect before it happens, and never sends twice.
 */
const api = vi.hoisted(() => ({
  activateAmbassadorAccount: vi.fn(), linkAmbassadorAccount: vi.fn(), fetchAmbassadorApplication: vi.fn(),
  inviteAmbassadorAccount: vi.fn(), resendAmbassadorInvitation: vi.fn(), cancelAmbassadorInvitation: vi.fn(), sendAmbassadorVerification: vi.fn(),
  previewAmbassadorVerificationBatch: vi.fn(), sendAmbassadorVerificationBatch: vi.fn(),
}))
vi.mock('@/api/ambassadorApplicationApi', async (orig) => ({ ...(await orig<typeof import('@/api/ambassadorApplicationApi')>()), ...api }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn() }, promiseToast: (p: Promise<unknown>) => p }))

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
})
beforeEach(() => vi.clearAllMocks())

const panel = (over: Partial<AmbassadorActivation> = {}): AmbassadorActivation => ({
  state: 'pending_link', account: null, blockers: ['no_account'], requires_role_confirmation: false, ownership: null, requires_ownership_confirmation: false,
  activated_at: null, activated_by: null, role_before: null, email: { kind: null, status: null, error: null, queued_at: null }, can_activate: false, can_link: false,
  submitter: null, can_invite: false, email_matches: [], invitation: null, verification: null, ...over,
})

const app = (activation: AmbassadorActivation): AmbassadorApplication => ({
  id: 7, uuid: 'u', status: 'approved', is_draft: false, full_name: 'نورة الأحمدي', email: 'noura@example.test', mobile_phone: '1',
  ambassador_number: 'AMB-2026-000007', ambassador_account_state: activation.state, ambassador_status: 'active', activation,
} as AmbassadorApplication)

const accountOf = (over: Partial<NonNullable<AmbassadorActivation['account']>> = {}) => ({ id: 3, name: 'نورة', email: 'noura@example.test', role: 'student', email_verified: false, is_active: true, ...over })

// ═══ Create the account and invite ═══════════════════════════════════════════

describe('«إنشاء حساب سفير وإرسال دعوة»', () => {
  it('is offered only when the server says an account may be created, and explains the effect before it happens', async () => {
    const { rerender } = render(<AmbassadorActivationCard app={app(panel({ can_invite: false }))} onUpdated={vi.fn()} />)
    expect(screen.queryByTestId('ambassador-invite-button')).not.toBeInTheDocument()

    rerender(<AmbassadorActivationCard app={app(panel({ can_invite: true }))} onUpdated={vi.fn()} />)
    await userEvent.click(screen.getByTestId('ambassador-invite-button'))

    const dialog = await screen.findByRole('dialog', { hidden: true })
    expect(dialog).toHaveTextContent('noura@example.test')
    expect(dialog).toHaveTextContent('الدور «سفير»')
    expect(dialog).toHaveTextContent('لا يستطيع صاحبه الدخول')
    expect(dialog).toHaveTextContent('تُرسل رسالة واحدة')
    expect(dialog).toHaveTextContent('مرة واحدة وينتهي')
    expect(api.inviteAmbassadorAccount).not.toHaveBeenCalled()
  })

  it('sends ONE request even if the confirmation is pressed twice, then reads the record again', async () => {
    let finish!: (v: { already: boolean }) => void
    api.inviteAmbassadorAccount.mockReturnValue(new Promise((res) => { finish = res }))
    api.fetchAmbassadorApplication.mockResolvedValue(app(panel({ state: 'pending_invitation', blockers: ['invitation_pending'], invitation: { state: 'open', created_at: null, created_by: 'هدى', expires_at: null, used_at: null, email: { status: 'pending', error: null, queued_at: null }, can_resend: true, can_cancel: true } })))
    const onUpdated = vi.fn()
    render(<AmbassadorActivationCard app={app(panel({ can_invite: true }))} onUpdated={onUpdated} />)

    await userEvent.click(screen.getByTestId('ambassador-invite-button'))
    const dialog = await screen.findByRole('dialog', { hidden: true })
    const confirm = within(dialog).getByRole('button', { name: 'إنشاء الحساب وإرسال الدعوة', hidden: true })
    await userEvent.dblClick(confirm)
    finish({ already: false })

    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(expect.objectContaining({ ambassador_account_state: 'pending_invitation' })))
    expect(api.inviteAmbassadorAccount).toHaveBeenCalledTimes(1)
    expect(api.inviteAmbassadorAccount).toHaveBeenCalledWith(7)
  })

  it('shows the existing account for REVIEW when the server refuses to create a new one, and offers no second attempt', async () => {
    const existing = { id: 9, name: 'نورة', email: 'Noura@Example.test', role: 'operations_manager', email_verified: false, is_active: true, deleted: false }
    api.inviteAmbassadorAccount.mockRejectedValue(new AmbassadorActivationError('account_exists', 'يوجد حساب ببريد مقدّم الطلب مسبقًا، فلا يُنشأ حساب جديد.', [existing]))
    render(<AmbassadorActivationCard app={app(panel({ can_invite: true }))} onUpdated={vi.fn()} />)

    await userEvent.click(screen.getByTestId('ambassador-invite-button'))
    await userEvent.click(within(await screen.findByRole('dialog', { hidden: true })).getByRole('button', { name: 'إنشاء الحساب وإرسال الدعوة', hidden: true }))

    expect(await screen.findByRole('alert')).toHaveTextContent('يوجد حساب ببريد مقدّم الطلب مسبقًا')
    const review = screen.getByTestId('ambassador-email-matches')
    expect(review).toHaveTextContent('Noura@Example.test')
    expect(review).toHaveTextContent('بريده غير موثَّق')
    expect(review).toHaveTextContent('سيستبدل دوره')
    expect(review).toHaveTextContent('فلا يُنشأ حساب جديد')
    expect(api.inviteAmbassadorAccount).toHaveBeenCalledTimes(1)
  })

  it('an existing account with the email is shown for review (role, verification, status) and the create button is absent', () => {
    const match = { id: 9, name: 'نورة', email: 'noura@example.test', role: 'student', email_verified: true, is_active: false, deleted: false }
    render(<AmbassadorActivationCard app={app(panel({ can_invite: false, email_matches: [match] }))} onUpdated={vi.fn()} />)

    const review = screen.getByTestId('ambassador-email-matches')
    expect(review).toHaveTextContent('بريده موثَّق')
    expect(review).toHaveTextContent('غير نشط')
    expect(review).not.toHaveTextContent('سيستبدل دوره')   // a learner's role is replaced silently
    expect(screen.queryByTestId('ambassador-invite-button')).not.toBeInTheDocument()
  })
})

// ═══ The invitation, its state and a fresh link ══════════════════════════════

describe('the invitation panel', () => {
  const inv = (over: Partial<NonNullable<AmbassadorActivation['invitation']>> = {}) => ({
    state: 'open' as const, created_at: '2026-12-01T10:00:00Z', created_by: 'المشرفة هدى', expires_at: '2026-12-04T10:00:00Z', used_at: null,
    email: { status: 'sent', error: null, queued_at: null }, can_resend: true, can_cancel: true, ...over,
  })

  it('names the pending state, who sent it, and the message state from the email log', () => {
    render(<AmbassadorActivationCard app={app(panel({ state: 'pending_invitation', blockers: ['invitation_pending'], account: accountOf({ is_active: false }), invitation: inv() }))} onUpdated={vi.fn()} />)

    expect(screen.getByTestId('ambassador-account-state')).toHaveTextContent('بانتظار إكمال الدعوة')
    const row = screen.getByTestId('ambassador-invitation-state')
    expect(row).toHaveAttribute('data-state', 'open')
    expect(row).toHaveTextContent('المشرفة هدى')
    expect(screen.getByTestId('ambassador-invitation-mail')).toHaveTextContent('أُرسلت')
    expect(screen.getByText(/يُفعَّل الملف تلقائيًا عندما يعيّن صاحبه كلمة المرور/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'تفعيل حساب السفير' })).not.toBeInTheDocument()
  })

  it('shows a failed message with its reason, an expired link, and offers a new link only while it is useful', async () => {
    api.resendAmbassadorInvitation.mockResolvedValue(undefined)
    api.fetchAmbassadorApplication.mockResolvedValue(app(panel()))
    render(<AmbassadorActivationCard app={app(panel({ state: 'pending_invitation', account: accountOf({ is_active: false }), invitation: inv({ state: 'expired', email: { status: 'failed', error: 'smtp refused', queued_at: null } }) }))} onUpdated={vi.fn()} />)

    expect(screen.getByTestId('ambassador-invitation-mail')).toHaveTextContent('فشل الإرسال')
    expect(screen.getByText('smtp refused')).toBeInTheDocument()
    expect(screen.getByTestId('ambassador-resend-box')).toHaveTextContent('انتهت صلاحية الرابط')

    await userEvent.click(screen.getByTestId('ambassador-resend-button'))
    const dialog = await screen.findByRole('dialog', { hidden: true })
    expect(dialog).toHaveTextContent('يتوقف الرابط السابق عن العمل')
    await userEvent.click(within(dialog).getByRole('button', { name: 'إرسال الرابط الجديد', hidden: true }))

    await waitFor(() => expect(api.resendAmbassadorInvitation).toHaveBeenCalledWith(7))
    expect(api.resendAmbassadorInvitation).toHaveBeenCalledTimes(1)
  })

  it('«إلغاء الدعوة» is offered only when the server allows it, explains what is deleted, and sends ONE request', async () => {
    api.cancelAmbassadorInvitation.mockResolvedValue({ accountDeleted: true })
    api.fetchAmbassadorApplication.mockResolvedValue(app(panel()))
    const { rerender } = render(<AmbassadorActivationCard app={app(panel({ state: 'pending_invitation', account: accountOf({ is_active: false }), invitation: inv({ can_cancel: false }) }))} onUpdated={vi.fn()} />)
    expect(screen.queryByTestId('ambassador-cancel-button')).not.toBeInTheDocument()

    rerender(<AmbassadorActivationCard app={app(panel({ state: 'pending_invitation', account: accountOf({ is_active: false }), invitation: inv() }))} onUpdated={vi.fn()} />)
    await userEvent.click(screen.getByTestId('ambassador-cancel-button'))
    const dialog = await screen.findByRole('dialog', { hidden: true })
    expect(dialog).toHaveTextContent('يتوقف رابط الدعوة عن العمل فورًا')
    expect(dialog).toHaveTextContent('يُحذف')
    expect(api.cancelAmbassadorInvitation).not.toHaveBeenCalled()

    await userEvent.click(within(dialog).getByRole('button', { name: 'إلغاء الدعوة', hidden: true }))
    await waitFor(() => expect(api.cancelAmbassadorInvitation).toHaveBeenCalledWith(7))
    expect(api.cancelAmbassadorInvitation).toHaveBeenCalledTimes(1)
  })

  it('a completed invitation offers nothing more and shows when it was completed', () => {
    render(<AmbassadorActivationCard app={app(panel({ state: 'activated', blockers: [], account: accountOf({ email_verified: true }), invitation: inv({ state: 'completed', used_at: '2026-12-02T09:00:00Z', can_resend: false, can_cancel: false }) }))} onUpdated={vi.fn()} />)

    expect(screen.getByTestId('ambassador-invitation-state')).toHaveTextContent('اكتملت')
    expect(screen.queryByTestId('ambassador-resend-button')).not.toBeInTheDocument()
  })
})

// ═══ Verification of an existing account's email ═════════════════════════════

describe('«إرسال رسالة توثيق البريد»', () => {
  const ver = (over: Partial<NonNullable<AmbassadorActivation['verification']>> = {}) => ({ can_send: true, reason: null, last: null, ...over })

  it('is offered for an unverified existing account, says it changes neither role nor profile, and sends once', async () => {
    api.sendAmbassadorVerification.mockResolvedValue(undefined)
    api.fetchAmbassadorApplication.mockResolvedValue(app(panel()))
    render(<AmbassadorActivationCard app={app(panel({ state: 'pending_activation', blockers: ['email_unverified'], account: accountOf(), verification: ver() }))} onUpdated={vi.fn()} />)

    expect(screen.getByTestId('ambassador-verification-box')).toHaveTextContent('لا يغيّر الدور ولا يُفعّل ملف السفير')
    await userEvent.click(screen.getByTestId('ambassador-verification-button'))
    const dialog = await screen.findByRole('dialog', { hidden: true })
    expect(dialog).toHaveTextContent('noura@example.test')
    expect(dialog).toHaveTextContent('لا يتغير دور الحساب ولا يُفعَّل ملف السفير')
    await userEvent.dblClick(within(dialog).getByRole('button', { name: 'إرسال رسالة التوثيق', hidden: true }))

    await waitFor(() => expect(api.sendAmbassadorVerification).toHaveBeenCalledWith(7))
    expect(api.sendAmbassadorVerification).toHaveBeenCalledTimes(1)
  })

  it('shows who sent the last message and its state, and explains why a new one cannot be sent now', () => {
    render(<AmbassadorActivationCard app={app(panel({
      state: 'pending_activation', account: accountOf(),
      verification: ver({ can_send: false, reason: 'recently_sent', last: { status: 'pending', error: null, queued_at: '2026-12-01T10:00:00Z', by: 'المشرفة هدى' } }),
    }))} onUpdated={vi.fn()} />)

    expect(screen.getByTestId('ambassador-verification-last')).toHaveTextContent('في طابور الإرسال')
    expect(screen.getByTestId('ambassador-verification-last')).toHaveTextContent('المشرفة هدى')
    expect(screen.getByTestId('ambassador-verification-box')).toHaveTextContent('أُرسلت رسالة توثيق مؤخرًا')
    expect(screen.queryByTestId('ambassador-verification-button')).not.toBeInTheDocument()
  })

  it('a refusal from the server (for example a message sent a moment ago by someone else) is shown, not hidden', async () => {
    api.sendAmbassadorVerification.mockRejectedValue(new AmbassadorActivationError('recently_sent', 'أُرسلت رسالة توثيق مؤخرًا.'))
    render(<AmbassadorActivationCard app={app(panel({ account: accountOf(), blockers: ['email_unverified'], verification: ver() }))} onUpdated={vi.fn()} />)

    await userEvent.click(screen.getByTestId('ambassador-verification-button'))
    await userEvent.click(within(await screen.findByRole('dialog', { hidden: true })).getByRole('button', { name: 'إرسال رسالة التوثيق', hidden: true }))

    expect(await screen.findByRole('alert')).toHaveTextContent('أُرسلت رسالة توثيق مؤخرًا')
  })
})

// ═══ «إرسال التوثيق للمحدّدين» ═══════════════════════════════════════════════

describe('«إرسال التوثيق للمحدّدين»', () => {
  const preview = (over: Partial<VerificationBatchPreview> = {}): VerificationBatchPreview => ({
    total: 5, eligible: 2, excluded: 3, eligibleIds: [1, 2],
    excludedItems: [
      { id: 3, name: 'سارة', reason: 'already_verified', label: 'البريد موثَّق مسبقًا' },
      { id: 4, name: 'خالد', reason: 'already_verified', label: 'البريد موثَّق مسبقًا' },
      { id: 5, name: 'ريم', reason: 'account_inactive', label: 'الحساب غير نشط أو محذوف' },
    ],
    byReason: { already_verified: 2, account_inactive: 1 }, ...over,
  })

  it('shows how many are eligible and how many excluded, with each reason, before anything is sent', async () => {
    api.previewAmbassadorVerificationBatch.mockResolvedValue(preview())
    render(<AmbassadorVerificationBatchModal ids={[1, 2, 3, 4, 5]} onClose={vi.fn()} onSent={vi.fn()} />)

    expect(await screen.findByTestId('ambassador-batch-eligible')).toHaveTextContent('2')
    expect(screen.getByTestId('ambassador-batch-total')).toHaveTextContent('5')
    expect(screen.getByTestId('ambassador-batch-excluded')).toHaveTextContent('3')
    const reasons = screen.getAllByTestId('ambassador-batch-reason')
    expect(reasons).toHaveLength(2)
    expect(reasons[0]).toHaveTextContent('البريد موثَّق مسبقًا (2)')
    expect(reasons[0]).toHaveTextContent('سارة، خالد')
    expect(reasons[1]).toHaveTextContent('الحساب غير نشط أو محذوف (1)')
    expect(screen.getByText(/لا يتغير دور أي حساب ولا يُفعَّل أي ملف سفير/)).toBeInTheDocument()
    expect(api.previewAmbassadorVerificationBatch).toHaveBeenCalledWith([1, 2, 3, 4, 5])
    expect(api.sendAmbassadorVerificationBatch).not.toHaveBeenCalled()
  })

  it('sends with ONE request id for this dialog (a double press is the same request), then reports what was sent', async () => {
    api.previewAmbassadorVerificationBatch.mockResolvedValue(preview())
    let finish!: (v: unknown) => void
    api.sendAmbassadorVerificationBatch.mockReturnValue(new Promise((res) => { finish = res }))
    const onSent = vi.fn()
    render(<AmbassadorVerificationBatchModal ids={[1, 2, 3, 4, 5]} onClose={vi.fn()} onSent={onSent} />)

    const send = await screen.findByTestId('ambassador-batch-send')
    expect(send).toHaveTextContent('إرسال التوثيق إلى 2')
    await userEvent.dblClick(send)
    finish({ sent: 2, excluded: 3, total: 5, replayed: false, results: [
      { id: 1, name: 'أ', sent: true, reason: null, label: null }, { id: 2, name: 'ب', sent: true, reason: null, label: null },
      { id: 3, name: 'سارة', sent: false, reason: 'already_verified', label: 'البريد موثَّق مسبقًا' },
      { id: 4, name: 'خالد', sent: false, reason: 'already_verified', label: 'البريد موثَّق مسبقًا' },
      { id: 5, name: 'ريم', sent: false, reason: 'account_inactive', label: 'الحساب غير نشط أو محذوف' },
    ] })

    expect(await screen.findByTestId('ambassador-batch-result')).toHaveTextContent('أُرسلت 2 رسالة توثيق، واستُبعد 3')
    expect(api.sendAmbassadorVerificationBatch).toHaveBeenCalledTimes(1)
    const [ids, requestId] = api.sendAmbassadorVerificationBatch.mock.calls[0]
    expect(ids).toEqual([1, 2, 3, 4, 5])
    expect(String(requestId).length).toBeGreaterThanOrEqual(16)
    expect(onSent).toHaveBeenCalledWith(2)
  })

  it('cannot send when nobody is eligible, and says so', async () => {
    api.previewAmbassadorVerificationBatch.mockResolvedValue(preview({ eligible: 0, eligibleIds: [], excluded: 5, total: 5 }))
    render(<AmbassadorVerificationBatchModal ids={[3, 4, 5]} onClose={vi.fn()} onSent={vi.fn()} />)

    expect(await screen.findByTestId('ambassador-batch-send')).toBeDisabled()
    expect(screen.getByText(/لا يوجد مؤهَّلون في هذا التحديد/)).toBeInTheDocument()
  })

  it('shows a failure of the preview or of the send instead of a blank dialog, and a replayed request says nothing new was sent', async () => {
    api.previewAmbassadorVerificationBatch.mockRejectedValue(new AmbassadorActivationError('forbidden', 'ليست لديك صلاحية.'))
    const { unmount } = render(<AmbassadorVerificationBatchModal ids={[1]} onClose={vi.fn()} onSent={vi.fn()} />)
    expect(await screen.findByTestId('ambassador-batch-error')).toHaveTextContent('ليست لديك صلاحية')
    unmount()

    api.previewAmbassadorVerificationBatch.mockResolvedValue(preview())
    api.sendAmbassadorVerificationBatch.mockResolvedValue({ sent: 2, excluded: 3, total: 5, replayed: true, results: [] })
    render(<AmbassadorVerificationBatchModal ids={[1, 2, 3, 4, 5]} onClose={vi.fn()} onSent={vi.fn()} />)
    await userEvent.click(await screen.findByTestId('ambassador-batch-send'))
    expect(await screen.findByTestId('ambassador-batch-result')).toHaveTextContent('هذا الطلب نُفّذ من قبل؛ لم يُرسل شيء جديد')
  })

  it('a transport failure (not the own Arabic refusal of the server) is shown in Arabic, never the English axios message', async () => {
    const failure = Object.assign(new AxiosError('Request failed with status code 429'), { response: { status: 429, data: {} } })
    api.previewAmbassadorVerificationBatch.mockRejectedValue(failure)
    render(<AmbassadorVerificationBatchModal ids={[1, 2]} onClose={vi.fn()} onSent={vi.fn()} />)

    const box = await screen.findByRole('alert')
    expect(box).not.toHaveTextContent('Request failed')
    expect(box.textContent ?? '').toMatch(/[؀-ۿ]/)
  })
})
