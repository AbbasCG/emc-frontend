import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AmbassadorActivationCard from '@/components/admin/AmbassadorActivationCard'
import AmbassadorProfilePage from '@/pages/ambassador/AmbassadorProfilePage'
import { getUserRoleLabel } from '@/utils/userIdentity'
import { adminRoleLabelAr, getAssignableRoleOptions } from '@/pages/super-admin/users/assignableRoles'
import type { AmbassadorActivation, AmbassadorApplication } from '@/api/ambassadorApplicationApi'
import type { AmbassadorProfile } from '@/api/ambassadorProfileApi'
import type { User } from '@/types'

/**
 * «تفعيل حساب السفير»: the panel in the ambassador details (linked account, its role, email verification, the message state, the action
 * with its explicit confirmation for a non-learner role), the extra profile data, and the role's Arabic label.
 */

const appApi = vi.hoisted(() => ({ activateAmbassadorAccount: vi.fn(), linkAmbassadorAccount: vi.fn(), fetchAmbassadorApplication: vi.fn() }))
vi.mock('@/api/ambassadorApplicationApi', async (orig) => ({ ...(await orig<typeof import('@/api/ambassadorApplicationApi')>()), ...appApi }))
const profileApi = vi.hoisted(() => ({ fetchAmbassadorProfile: vi.fn(), uploadAmbassadorPhoto: vi.fn() }))
vi.mock('@/api/ambassadorProfileApi', async (orig) => ({ ...(await orig<typeof import('@/api/ambassadorProfileApi')>()), ...profileApi }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 1, name: 'س', role: 'ambassador' }, refreshUser: vi.fn(), isAuthenticated: true, isLoading: false }) }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn() }, promiseToast: (p: Promise<unknown>) => p }))

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
})

beforeEach(() => vi.clearAllMocks())

const panel = (over: Partial<AmbassadorActivation> = {}): AmbassadorActivation => ({
  state: 'pending_activation',
  account: { id: 3, name: 'نورة', email: 'n@x.test', role: 'student', email_verified: true, is_active: true },
  blockers: [], requires_role_confirmation: false, ownership: 'proven', requires_ownership_confirmation: false, activated_at: null, activated_by: null, role_before: null,
  email: { kind: 'pending_activation', status: 'sent', error: null, queued_at: null }, can_activate: true, can_link: false, submitter: null, can_invite: false, email_matches: [], invitation: null, verification: null, ...over,
})

const app = (over: Partial<AmbassadorApplication> = {}): AmbassadorApplication => ({
  id: 7, uuid: 'u', status: 'approved', is_draft: false, full_name: 'نورة', email: 'n@x.test', mobile_phone: '1',
  ambassador_number: 'AMB-2026-000007', ambassador_account_state: 'pending_activation', activation: panel(), ...over,
} as AmbassadorApplication)

// ═══ The activation card ═════════════════════════════════════════════════════

describe('the «تفعيل حساب السفير» card', () => {
  it('is not rendered when the server sends no activation panel (a viewer who may not see it)', () => {
    const { container } = render(<AmbassadorActivationCard app={app({ activation: null })} onUpdated={vi.fn()} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('shows the linked account, its role in Arabic, the email verification and the state of the message', () => {
    render(<AmbassadorActivationCard app={app()} onUpdated={vi.fn()} />)
    const card = screen.getByTestId('ambassador-activation-card')

    expect(within(card).getByTestId('ambassador-account-state')).toHaveTextContent('بانتظار تفعيل الحساب')
    expect(card).toHaveTextContent('نورة · n@x.test')
    expect(card).toHaveTextContent(adminRoleLabelAr('student'))
    expect(card).toHaveTextContent('موثَّق')
    expect(within(card).getByTestId('ambassador-email-state')).toHaveTextContent('إشعار القبول بانتظار التفعيل')
    expect(within(card).getByTestId('ambassador-email-state')).toHaveTextContent('أُرسلت')
  })

  it('says «بانتظار ربط الحساب» when no account is linked, and why activation is blocked', () => {
    render(<AmbassadorActivationCard app={app({ activation: panel({ state: 'pending_link', account: null, blockers: ['no_account'], can_activate: false, email: { kind: 'pending_link', status: null, error: null, queued_at: null } }) })} onUpdated={vi.fn()} />)

    expect(screen.getByTestId('ambassador-account-state')).toHaveTextContent('بانتظار ربط الحساب')
    expect(screen.getByText('غير مرتبط بحساب بعد')).toBeInTheDocument()
    expect(screen.getByText(/لا يوجد حساب مرتبط بعد/)).toBeInTheDocument()
    expect(screen.getByTestId('ambassador-email-state')).toHaveTextContent('لم تُرسل بعد')
    expect(screen.queryByRole('button', { name: 'تفعيل حساب السفير' })).not.toBeInTheDocument()
  })

  it('shows an unverified email as a blocker with no action', () => {
    render(<AmbassadorActivationCard app={app({ activation: panel({ account: { id: 3, name: 'نورة', email: 'n@x.test', role: 'student', email_verified: false, is_active: true }, blockers: ['email_unverified'], can_activate: false }) })} onUpdated={vi.fn()} />)

    expect(screen.getByText(/غير موثَّق؛ لا يُفعَّل حساب لم تتحقق ملكيته/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'تفعيل حساب السفير' })).not.toBeInTheDocument()
  })

  it('names each state of the message from the email log, including a failure with its reason', () => {
    const cases: Array<[string | null, string]> = [['pending', 'في طابور الإرسال'], ['sent', 'أُرسلت'], ['failed', 'فشل الإرسال'], ['skipped_user_preference', 'لم تُرسل (إعدادات البريد)']]
    for (const [status, text] of cases) {
      const { unmount } = render(<AmbassadorActivationCard app={app({ activation: panel({ email: { kind: 'activated', status, error: status === 'failed' ? 'smtp refused' : null, queued_at: null } }) })} onUpdated={vi.fn()} />)

      expect(screen.getByTestId('ambassador-email-state')).toHaveTextContent(text)
      if (status === 'failed') expect(screen.getByText('smtp refused')).toBeInTheDocument()
      unmount()
    }
  })

  it('activates a learner account after a plain confirmation, then reloads the details', async () => {
    appApi.activateAmbassadorAccount.mockResolvedValue({ ...panel({ state: 'activated' }), already: false })
    appApi.fetchAmbassadorApplication.mockResolvedValue(app({ ambassador_account_state: 'activated', activation: panel({ state: 'activated', can_activate: false }) }))
    const onUpdated = vi.fn()
    render(<AmbassadorActivationCard app={app()} onUpdated={onUpdated} />)

    await userEvent.click(screen.getByRole('button', { name: 'تفعيل حساب السفير' }))
    const dialog = await screen.findByRole('dialog', { hidden: true })
    expect(dialog).toHaveTextContent('تبقى كما هي')
    await userEvent.click(within(dialog).getByRole('button', { name: 'تفعيل الحساب', hidden: true }))

    await waitFor(() => expect(appApi.activateAmbassadorAccount).toHaveBeenCalledWith(7, false, null, false))
    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(expect.objectContaining({ ambassador_account_state: 'activated' })))
  })

  it('for any other role warns that the system stores ONE role and sends the explicit confirmation', async () => {
    appApi.activateAmbassadorAccount.mockResolvedValue({ ...panel({ state: 'activated' }), already: false })
    appApi.fetchAmbassadorApplication.mockResolvedValue(app())
    render(<AmbassadorActivationCard app={app({ activation: panel({ account: { id: 3, name: 'مدير', email: 'm@x.test', role: 'operations_manager', email_verified: true, is_active: true }, requires_role_confirmation: true }) })} onUpdated={vi.fn()} />)

    expect(screen.getByRole('note')).toHaveTextContent('دورًا واحدًا لكل حساب')
    await userEvent.click(screen.getByRole('button', { name: 'تفعيل حساب السفير' }))
    const dialog = await screen.findByRole('dialog', { hidden: true })
    expect(dialog).toHaveTextContent('تتغيّر صلاحيات الحساب')
    await userEvent.click(within(dialog).getByRole('button', { name: 'استبدال الدور وتفعيل الحساب', hidden: true }))

    await waitFor(() => expect(appApi.activateAmbassadorAccount).toHaveBeenCalledWith(7, true, 'operations_manager', false))
  })

  it('says the ownership is proven when the applicant submitted from inside the account, and asks for nothing more', () => {
    render(<AmbassadorActivationCard app={app()} onUpdated={vi.fn()} />)

    expect(screen.getByText(/مثبتة: قُدِّم الطلب من داخل الحساب نفسه/)).toBeInTheDocument()
    expect(screen.queryByTestId('ambassador-ownership-check')).not.toBeInTheDocument()
  })

  it('when ownership is NOT proven the button stays off until the admin confirms they verified it, then sends that confirmation', async () => {
    appApi.activateAmbassadorAccount.mockResolvedValue({ ...panel({ state: 'activated' }), already: false })
    appApi.fetchAmbassadorApplication.mockResolvedValue(app())
    render(<AmbassadorActivationCard app={app({ activation: panel({ ownership: 'unproven', requires_ownership_confirmation: true }) })} onUpdated={vi.fn()} />)

    expect(screen.getByText(/غير مثبتة: لم يُقدَّم الطلب من داخل هذا الحساب/)).toBeInTheDocument()
    const button = screen.getByRole('button', { name: 'تفعيل حساب السفير' })
    expect(button).toBeDisabled()

    await userEvent.click(screen.getByTestId('ambassador-ownership-check'))
    expect(button).toBeEnabled()
    await userEvent.click(button)
    await userEvent.click(within(await screen.findByRole('dialog', { hidden: true })).getByRole('button', { name: 'تفعيل الحساب', hidden: true }))

    await waitFor(() => expect(appApi.activateAmbassadorAccount).toHaveBeenCalledWith(7, false, null, true))
  })

  it('offers «ربط الحساب» for a record nobody is linked to: an exact email and an explicit attestation, then one request', async () => {
    appApi.linkAmbassadorAccount.mockResolvedValue({ id: 7, already: false, state: 'pending_activation' })
    appApi.fetchAmbassadorApplication.mockResolvedValue(app())
    const onUpdated = vi.fn()
    render(<AmbassadorActivationCard app={app({ ambassador_account_state: 'pending_link', activation: panel({ state: 'pending_link', account: null, ownership: null, requires_ownership_confirmation: false, blockers: ['no_account'], can_activate: false, can_link: true }) })} onUpdated={onUpdated} />)

    expect(screen.getByTestId('ambassador-account-state')).toHaveTextContent('بانتظار ربط الحساب')
    const button = screen.getByRole('button', { name: 'ربط الحساب' })
    expect(button).toBeDisabled()

    await userEvent.type(screen.getByTestId('ambassador-link-email'), 'noura@example.test')
    expect(button).toBeDisabled()                       // still no attestation
    await userEvent.click(screen.getByTestId('ambassador-link-check'))
    expect(button).toBeEnabled()
    await userEvent.dblClick(button)

    await waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(appApi.linkAmbassadorAccount).toHaveBeenCalledTimes(1)
    expect(appApi.linkAmbassadorAccount).toHaveBeenCalledWith(7, { email: 'noura@example.test' }, true)
  })

  it('names the account the application was submitted from, and flags a submitter whose source is not trusted', () => {
    const { unmount } = render(<AmbassadorActivationCard app={app({ activation: panel({ submitter: { id: 9, name: 'نورة', verified_source: true } }) })} onUpdated={vi.fn()} />)
    expect(screen.getByText('نورة')).toBeInTheDocument()
    unmount()

    render(<AmbassadorActivationCard app={app({ activation: panel({ submitter: { id: 9, name: 'نورة', verified_source: false } }) })} onUpdated={vi.fn()} />)
    expect(screen.getByText(/نورة \(مصدر غير موثوق\)/)).toBeInTheDocument()
  })

  it('shows no link form to a viewer the server did not allow to link, or once an account is linked', () => {
    render(<AmbassadorActivationCard app={app()} onUpdated={vi.fn()} />)

    expect(screen.queryByTestId('ambassador-link-form')).not.toBeInTheDocument()
  })

  it('shows the server refusal of a link (for example the account belongs to another ambassador) inside the card', async () => {
    const { AmbassadorActivationError } = await vi.importActual<typeof import('@/api/ambassadorApplicationApi')>('@/api/ambassadorApplicationApi')
    appApi.linkAmbassadorAccount.mockRejectedValue(new AmbassadorActivationError('account_taken', 'هذا الحساب مرتبط بسفير آخر مسبقًا.'))
    render(<AmbassadorActivationCard app={app({ activation: panel({ state: 'pending_link', account: null, ownership: null, can_activate: false, can_link: true }) })} onUpdated={vi.fn()} />)

    await userEvent.type(screen.getByTestId('ambassador-link-email'), 'x@example.test')
    await userEvent.click(screen.getByTestId('ambassador-link-check'))
    await userEvent.click(screen.getByRole('button', { name: 'ربط الحساب' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('مرتبط بسفير آخر')
    expect(screen.getByTestId('ambassador-link-check')).not.toBeChecked()   // the attestation covered one attempt
  })

  it('sends one request however fast the confirmation is pressed', async () => {
    let release: () => void = () => {}
    appApi.activateAmbassadorAccount.mockImplementation(() => new Promise((resolve) => { release = () => resolve({ ...panel({ state: 'activated' }), already: false }) }))
    appApi.fetchAmbassadorApplication.mockResolvedValue(app())
    render(<AmbassadorActivationCard app={app()} onUpdated={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: 'تفعيل حساب السفير' }))
    const confirm = within(await screen.findByRole('dialog', { hidden: true })).getByRole('button', { name: 'تفعيل الحساب', hidden: true })
    await userEvent.dblClick(confirm)
    release()

    await waitFor(() => expect(appApi.fetchAmbassadorApplication).toHaveBeenCalled())
    expect(appApi.activateAmbassadorAccount).toHaveBeenCalledTimes(1)
  })

  it('shows the server refusal inside the card and offers no action once activated, with who, when and the role before', async () => {
    const { AmbassadorActivationError } = await vi.importActual<typeof import('@/api/ambassadorApplicationApi')>('@/api/ambassadorApplicationApi')
    appApi.activateAmbassadorAccount.mockRejectedValue(new AmbassadorActivationError('forbidden_role', 'لا يستبدل دورًا بهذا المستوى إلا المشرف الأعلى.'))
    const { unmount } = render(<AmbassadorActivationCard app={app()} onUpdated={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'تفعيل حساب السفير' }))
    await userEvent.click(within(await screen.findByRole('dialog', { hidden: true })).getByRole('button', { name: 'تفعيل الحساب', hidden: true }))
    expect(await screen.findByRole('alert')).toHaveTextContent('إلا المشرف الأعلى')
    unmount()

    render(<AmbassadorActivationCard app={app({ activation: panel({ state: 'activated', can_activate: false, activated_by: 'المدير', activated_at: '2026-11-30T10:00:00Z', role_before: 'student' }) })} onUpdated={vi.fn()} />)
    expect(screen.getByTestId('ambassador-account-state')).toHaveTextContent('مفعَّل')
    expect(screen.getByText(/المدير/)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(`${adminRoleLabelAr('student')} ← سفير`))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'تفعيل حساب السفير' })).not.toBeInTheDocument()
  })
})

// ═══ The API client ══════════════════════════════════════════════════════════

describe('the activation API', () => {
  it('reads the panel defensively and maps the server refusal to a typed error', async () => {
    const real = await vi.importActual<typeof import('@/api/ambassadorApplicationApi')>('@/api/ambassadorApplicationApi')

    expect(real.normalizeActivation(null)).toBeNull()
    const p = real.normalizeActivation({ state: 'weird', account: { id: 3, email_verified: 'yes' }, blockers: ['no_account', 5], can_activate: 'true', email: { kind: 'activated', status: 'sent' } })
    expect(p?.state).toBeNull()
    expect(p?.account?.email_verified).toBe(false)
    expect(p?.blockers).toEqual(['no_account'])
    expect(p?.can_activate).toBe(false)
    expect(p?.email.kind).toBe('activated')
  })
})

// ═══ The profile: membership, academic extras, account ═══════════════════════

const profile = (over: Partial<AmbassadorProfile> = {}): AmbassadorProfile => ({
  name: 'نورة بنت عبد الله', title: 'سفير مركز EMC', ambassador_number: 'AMB-2026-000012', status: 'active', status_label: 'نشط', is_active: true, photo_url: null,
  university: 'جامعة صنعاء', faculty: 'كلية الحاسبات', major: 'علوم الحاسوب',
  approved_at: '2026-10-05T09:00:00Z', study_year: 'الثالثة', country: 'اليمن', city: 'صنعاء', account_email: 'noura@example.test', account_activated: true, ...over,
})

describe('the expanded ambassador profile', () => {
  it('shows «بيانات العضوية» with the number, the status and the approval date, and the stored academic extras', async () => {
    profileApi.fetchAmbassadorProfile.mockResolvedValue(profile())
    render(<AmbassadorProfilePage />)

    const membership = await screen.findByRole('region', { name: 'بيانات العضوية' })
    expect(within(membership).getByText('AMB-2026-000012')).toBeInTheDocument()
    expect(within(membership).getByTestId('ambassador-status-badge')).toHaveTextContent('نشط')
    expect(within(membership).getByText('تاريخ الاعتماد')).toBeInTheDocument()

    const academic = screen.getByRole('region', { name: 'البيانات الأكاديمية' })
    for (const text of ['جامعة صنعاء', 'كلية الحاسبات', 'علوم الحاسوب', 'الثالثة', 'اليمن', 'صنعاء']) expect(within(academic).getByText(text)).toBeInTheDocument()
  })

  it('shows the account email in its own section for the ambassador, and hides every empty optional field', async () => {
    profileApi.fetchAmbassadorProfile.mockResolvedValue(profile({ approved_at: null, study_year: null, country: null, city: null }))
    render(<AmbassadorProfilePage />)

    expect(await screen.findByTestId('ambassador-account-email')).toHaveTextContent('noura@example.test')
    expect(screen.queryByText('تاريخ الاعتماد')).not.toBeInTheDocument()
    expect(screen.queryByText('السنة الدراسية')).not.toBeInTheDocument()
    expect(screen.queryByText('الدولة')).not.toBeInTheDocument()
    expect(screen.queryByText('المدينة')).not.toBeInTheDocument()
    // the three core academic rows stay and say «غير محدد» when empty
    expect(within(screen.getByRole('region', { name: 'البيانات الأكاديمية' })).getByText('الجامعة')).toBeInTheDocument()
  })

  it('shows the activation state from account_activated: pending with the explanation, then activated', async () => {
    profileApi.fetchAmbassadorProfile.mockResolvedValue(profile({ account_activated: false }))
    const { unmount } = render(<AmbassadorProfilePage />)

    expect(await screen.findByTestId('ambassador-activation-state')).toHaveTextContent('بانتظار التفعيل')
    expect(screen.getByTestId('ambassador-activation-pending')).toHaveTextContent('تم تفعيل ملفك')
    unmount()

    profileApi.fetchAmbassadorProfile.mockResolvedValue(profile({ account_activated: true }))
    render(<AmbassadorProfilePage />)
    expect(await screen.findByTestId('ambassador-activation-state')).toHaveTextContent('مفعَّل')
    expect(screen.queryByTestId('ambassador-activation-pending')).not.toBeInTheDocument()
  })

  it('does not tell a paused or former ambassador that activation is pending', async () => {
    profileApi.fetchAmbassadorProfile.mockResolvedValue(profile({ account_activated: false, is_active: false, status: 'paused', status_label: 'موقوف مؤقتًا' }))
    render(<AmbassadorProfilePage />)

    expect(await screen.findByTestId('ambassador-activation-state')).toHaveTextContent('غير مفعَّل')
    expect(screen.queryByTestId('ambassador-activation-pending')).not.toBeInTheDocument()
  })

  it('has no account section when the server sent no email', async () => {
    profileApi.fetchAmbassadorProfile.mockResolvedValue(profile({ account_email: null }))
    render(<AmbassadorProfilePage />)

    await screen.findByRole('region', { name: 'بيانات العضوية' })
    expect(screen.queryByRole('region', { name: 'حسابك' })).not.toBeInTheDocument()
  })
})

// ═══ Labels and the role list ════════════════════════════════════════════════

describe('the role «سفير» in the account chip and the role list', () => {
  it('writes «سفير» for an account whose role is ambassador and leaves every other role as it was', () => {
    expect(getUserRoleLabel({ id: 1, role: 'ambassador' } as User)).toBe('سفير')
    expect(getUserRoleLabel({ id: 1, role: 'Ambassador' } as User)).toBe('سفير')
    expect(getUserRoleLabel({ id: 1, role: 'instructor' } as User)).toBe('instructor')
    expect(getUserRoleLabel({ id: 1, role: null } as User)).toBeNull()
  })

  it('offers «سفير» in the user editor role list', () => {
    expect(getAssignableRoleOptions(false).find((o) => o.value === 'ambassador')?.labelAr).toBe('سفير')
  })
})
