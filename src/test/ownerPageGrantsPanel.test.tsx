import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RolePageAccessPanel } from '@/components/access-control/RolePageAccessPanel'
import { DepartmentPageAccessPanel } from '@/components/access-control/DepartmentPageAccessPanel'
import { UserPageAccessPanel } from '@/components/access-control/UserPageAccessPanel'
import type { OwnerCatalogPage, OwnerGrant } from '@/api/ownerPageGrantsApi'

/* ── Mocks ─────────────────────────────────────────────────────────────── */

const mockFetchRole = vi.fn()
const mockSaveRole = vi.fn()
const mockFetchDept = vi.fn()
const mockFetchUser = vi.fn()

vi.mock('@/api/accessControlApi', async () => {
  const actual = await vi.importActual<typeof import('@/api/accessControlApi')>('@/api/accessControlApi')
  return {
    ...actual,
    fetchRolePageAccess: (...a: unknown[]) => mockFetchRole(...a),
    saveRolePageAccessSettings: (...a: unknown[]) => mockSaveRole(...a),
    fetchDepartmentPageAccess: (...a: unknown[]) => mockFetchDept(...a),
    fetchUserPageAccessOverrides: (...a: unknown[]) => mockFetchUser(...a),
  }
})

const mockOwnerCatalog = vi.fn()
const mockOwnerGrants = vi.fn()
const mockGrant = vi.fn()
const mockRevoke = vi.fn()
vi.mock('@/api/ownerPageGrantsApi', async () => {
  const actual = await vi.importActual<typeof import('@/api/ownerPageGrantsApi')>('@/api/ownerPageGrantsApi')
  return {
    ...actual,
    fetchOwnerGrantCatalog: (...a: unknown[]) => mockOwnerCatalog(...a),
    fetchOwnerGrants: (...a: unknown[]) => mockOwnerGrants(...a),
    grantOwnerPage: (...a: unknown[]) => mockGrant(...a),
    revokeOwnerPage: (...a: unknown[]) => mockRevoke(...a),
  }
})

const mockFetchCatalog = vi.fn()
vi.mock('@/api/pageAccessCatalogApi', () => ({
  fetchPageAccessCatalog: (...a: unknown[]) => mockFetchCatalog(...a),
}))

const successToast = vi.fn()
const errorToast = vi.fn()
vi.mock('@/lib/toast', () => ({
  successToast: (...a: unknown[]) => successToast(...a),
  errorToast: (...a: unknown[]) => errorToast(...a),
  warningToast: vi.fn(),
  infoToast: vi.fn(),
}))

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1, role: 'super_admin' } }),
}))

/* ── Fixtures ──────────────────────────────────────────────────────────── */

const WEEKLY = {
  key: 'operations.weekly_reports',
  labelAr: 'التقارير الأسبوعية',
  category: 'operations' as const,
  categoryLabelAr: 'العمليات',
  riskLevel: 'SAFE_DELEGATABLE' as const,
  departmentScoped: true,
  delegatable: true,
}

const TEAM = {
  key: 'operations.team',
  labelAr: 'الفريق',
  category: 'operations' as const,
  categoryLabelAr: 'العمليات',
  riskLevel: 'SAFE_DELEGATABLE' as const,
  departmentScoped: true,
  delegatable: true,
}

const CATALOG = {
  categories: [],
  pages: [
    { ...WEEKLY, primaryRoute: '/dashboard/weekly', routePatterns: [], authenticatedBaseline: false },
    { ...TEAM, primaryRoute: '/dashboard/team', routePatterns: [], authenticatedBaseline: false },
    {
      key: 'administration.email_settings',
      labelAr: 'إعدادات البريد',
      category: 'administration' as const,
      categoryLabelAr: 'الإدارة',
      riskLevel: 'SYSTEM_PROTECTED' as const,
      primaryRoute: '/dashboard/super-admin/email-settings',
      routePatterns: [],
      authenticatedBaseline: false,
    },
  ],
}

const NO_CONTROL = { baselineKeys: [] as string[], baselineExcluded: [] as string[], canWithdraw: false, withdrawn: [] as string[] }

function ownerPage(over: Partial<OwnerCatalogPage>): OwnerCatalogPage {
  return {
    key: 'administration.email_settings',
    labelAr: 'إعدادات البريد',
    category: 'administration',
    categoryLabelAr: 'الإدارة',
    riskLevel: 'SYSTEM_PROTECTED',
    protected: true,
    permissionHolder: false,
    requiredPermission: 'email_settings.manage',
    permissionIsWrite: false,
    grantable: true,
    neverGrantable: false,
    needsServerChange: false,
    serverChangeReason: null,
    ...over,
  }
}

const EMAIL_GRANT: OwnerGrant = {
  pageKey: 'administration.email_settings',
  labelAr: 'إعدادات البريد',
  audience: null,
  state: 'allow',
  requiredPermission: 'email_settings.manage',
  permissionIsWrite: false,
  permissionHolder: false,
  effective: true,
  reason: 'تجربة الحملة',
  grantedAt: '2026-12-17T10:00:00Z',
}

function rolePayload(over: Record<string, unknown> = {}) {
  return {
    role: { id: 6, name: 'finance_manager', displayName: 'مدير المالية', isSystem: false },
    pageDefaults: [],
    eligible: [WEEKLY],
    ...NO_CONTROL,
    ownerGrants: [],
    canOwnerGrant: false,
    ...over,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mockFetchCatalog.mockResolvedValue(CATALOG)
  mockOwnerGrants.mockResolvedValue([])
})

/* ── Tests ─────────────────────────────────────────────────────────────── */

describe('owner page grants — visibility', () => {
  it('shows no owner tool when can_owner_grant is false', async () => {
    mockFetchRole.mockResolvedValue(rolePayload())

    render(<RolePageAccessPanel roleId="finance_manager" roleLabelAr="مدير المالية" />)

    await waitFor(() => expect(screen.getByText('التقارير الأسبوعية')).toBeInTheDocument())
    expect(screen.queryByTestId('owner-page-grants-panel')).not.toBeInTheDocument()
    expect(screen.queryByText(/أدوات مالك المنصة/)).not.toBeInTheDocument()
    expect(mockOwnerCatalog).not.toHaveBeenCalled()
    // the ordinary protected-row text is untouched for non-owners
    expect(screen.getAllByText('محمية من النظام — لا يمكن إسنادها كوصول افتراضي لأي دور.').length).toBeGreaterThan(0)
  })

  it('renders an owner-granted page LOCKED (and on) in the ordinary selector, and keeps it out of ordinary saves', async () => {
    const u = userEvent.setup()
    mockFetchRole.mockResolvedValue(rolePayload({ ownerGrants: [EMAIL_GRANT] }))
    mockSaveRole.mockResolvedValue({ pageDefaults: ['operations.weekly_reports'], baselineExcluded: [], withdrawn: null })

    render(<RolePageAccessPanel roleId="finance_manager" roleLabelAr="مدير المالية" />)

    await waitFor(() => expect(screen.getByText('منحها مالك المنصة — تجربة الحملة')).toBeInTheDocument())
    const row = screen.getByText('إعدادات البريد').closest('li') as HTMLElement
    const box = within(row).getByRole('checkbox')
    expect(box).toBeDisabled()
    expect(box).toBeChecked()

    await u.click(within(screen.getByText('التقارير الأسبوعية').closest('li') as HTMLElement).getByRole('checkbox'))
    await u.click(screen.getByRole('button', { name: /^حفظ$/ }))
    await waitFor(() =>
      expect(mockSaveRole).toHaveBeenCalledWith('finance_manager', {
        pageDefaults: ['operations.weekly_reports'],
        baselineExcluded: [],
      }),
    )
  })

  it('shows no reason when the server hides it, and never shows a non-effective grant as on', async () => {
    mockFetchRole.mockResolvedValue(
      rolePayload({
        ownerGrants: [
          { ...EMAIL_GRANT, reason: null, grantedAt: null },
          {
            ...EMAIL_GRANT,
            pageKey: 'operations.team',
            labelAr: 'الفريق',
            effective: false,
            reason: 'قديمة',
          },
        ],
      }),
    )

    render(<RolePageAccessPanel roleId="finance_manager" roleLabelAr="مدير المالية" />)

    await waitFor(() => expect(screen.getByText('منحها مالك المنصة')).toBeInTheDocument())
    const emailBox = within(screen.getByText('إعدادات البريد').closest('li') as HTMLElement).getByRole('checkbox')
    expect(emailBox).toBeChecked()

    expect(screen.getByText('منحها مالك المنصة — قديمة — غير سارية حاليًا')).toBeInTheDocument()
    const teamBox = within(screen.getByText('الفريق').closest('li') as HTMLElement).getByRole('checkbox')
    expect(teamBox).toBeDisabled()
    expect(teamBox).not.toBeChecked()
  })

  it('shows an owner DENY on a user as «منعها مالك المنصة»', async () => {
    mockFetchUser.mockResolvedValue({
      user: { id: 42, name: 'سارة', email: 's@x', role: 'volunteer' },
      overrides: {},
      grantable: [WEEKLY],
      canWithdraw: false,
      withdrawn: [],
      ownerGrants: [{ ...EMAIL_GRANT, state: 'deny', reason: 'قرار إداري' }],
      canOwnerGrant: false,
    })

    render(<UserPageAccessPanel userId={42} userName="سارة" userRole="volunteer" viewerRole="super_admin" />)

    await waitFor(() => expect(screen.getByText('منعها مالك المنصة — قرار إداري')).toBeInTheDocument())
  })
})

describe('OwnerPageGrantsPanel', () => {
  it('lists every page, ordinarily assignable ones included; a needs-server-change page has no grant button', async () => {
    mockFetchRole.mockResolvedValue(rolePayload({ canOwnerGrant: true }))
    mockOwnerCatalog.mockResolvedValue([
      // ordinarily assignable but not saved: still offered, because the owner grant carries the permission
      ownerPage({ key: 'operations.weekly_reports', labelAr: 'التقارير الأسبوعية' }),
      ownerPage({}),
      ownerPage({
        key: 'finance.reports',
        labelAr: 'تقارير المالية',
        grantable: false,
        needsServerChange: true,
        serverChangeReason: 'role_list',
      }),
      ownerPage({ key: 'technical_system.platform_scale', labelAr: 'توسع المنصة', grantable: false, neverGrantable: true }),
    ])

    render(<RolePageAccessPanel roleId="finance_manager" roleLabelAr="مدير المالية" />)

    const panel = await screen.findByTestId('owner-page-grants-panel')
    expect(within(panel).getByText('أدوات مالك المنصة — منح الصفحات المحمية')).toBeInTheDocument()
    await waitFor(() => expect(within(panel).getByTestId('owner-row-finance.reports')).toBeInTheDocument())
    const weeklyRow = within(panel).getByTestId('owner-row-operations.weekly_reports')
    expect(within(weeklyRow).getByRole('button', { name: 'منح' })).toBeInTheDocument()

    const serverRow = within(panel).getByTestId('owner-row-finance.reports')
    expect(within(serverRow).getByText('يحتاج تعديل في الخادم')).toBeInTheDocument()
    expect(within(serverRow).getByText('بياناتها محكومة بقائمة أدوار ثابتة في الخادم')).toBeInTheDocument()
    expect(within(serverRow).queryByRole('button', { name: 'منح' })).not.toBeInTheDocument()

    const neverRow = within(panel).getByTestId('owner-row-technical_system.platform_scale')
    expect(within(neverRow).getByText('مغلقة دائمًا بقرار النظام')).toBeInTheDocument()
    expect(within(neverRow).queryByRole('button')).not.toBeInTheDocument()

    const emailRow = within(panel).getByTestId('owner-row-administration.email_settings')
    expect(within(emailRow).getByText('الصلاحية المطلوبة: email_settings.manage — تُمنح مع الصفحة')).toBeInTheDocument()
    expect(within(emailRow).getByRole('button', { name: 'منح' })).toBeInTheDocument()
    expect(mockOwnerGrants).toHaveBeenCalledWith('role', 'finance_manager')
  })

  it('blocks a grant without a valid reason, then grants and re-loads the editor', async () => {
    const u = userEvent.setup()
    mockFetchRole
      .mockResolvedValueOnce(rolePayload({ canOwnerGrant: true }))
      .mockResolvedValueOnce(rolePayload({ canOwnerGrant: true, ownerGrants: [EMAIL_GRANT] }))
    mockOwnerCatalog.mockResolvedValue([ownerPage({})])
    mockGrant.mockResolvedValue([EMAIL_GRANT])

    render(<RolePageAccessPanel roleId="finance_manager" roleLabelAr="مدير المالية" />)

    const panel = await screen.findByTestId('owner-page-grants-panel')
    await u.click(await within(panel).findByRole('button', { name: 'منح' }))

    const dialog = await screen.findByTestId('owner-grant-dialog')
    expect(within(dialog).getByText(/تحذير: ستفتح صفحة محمية «إعدادات البريد» لـدور «مدير المالية»/)).toBeInTheDocument()
    expect(within(dialog).getByText(/سجل النشاط/)).toBeInTheDocument()
    const confirm = within(dialog).getByRole('button', { name: 'تأكيد المنح' })
    expect(confirm).toBeDisabled()

    const reason = within(dialog).getByRole('textbox')
    await u.type(reason, 'abc')
    expect(confirm).toBeDisabled()
    await u.click(confirm)
    expect(mockGrant).not.toHaveBeenCalled()

    await u.type(reason, ' — تجربة الحملة')
    expect(confirm).toBeEnabled()
    await u.click(confirm)

    await waitFor(() =>
      expect(mockGrant).toHaveBeenCalledWith('role', 'finance_manager', {
        pageKey: 'administration.email_settings',
        reason: 'abc — تجربة الحملة',
      }),
    )
    expect(successToast).toHaveBeenCalledWith('تم منح الصفحة')
    // the editor re-reads the role: the granted page is now locked in the ordinary selector
    await waitFor(() => expect(mockFetchRole).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.getByText('منحها مالك المنصة — تجربة الحملة')).toBeInTheDocument())
    expect(within(panel).getByRole('button', { name: 'سحب' })).toBeInTheDocument()
  })

  it('sends the chosen department audience and shows the server message on refusal', async () => {
    const u = userEvent.setup()
    mockFetchDept.mockResolvedValue({
      department: { id: 3, name: 'التسويق', status: 'active' },
      memberDefaults: [],
      leaderDefaults: [],
      eligible: { member: [WEEKLY], leader: [WEEKLY] },
      ownerGrants: [],
      canOwnerGrant: true,
    })
    mockOwnerCatalog.mockResolvedValue([ownerPage({})])
    mockGrant.mockRejectedValue({
      isAxiosError: true,
      response: { status: 422, data: { message: 'لا يمكن منح هذه الصفحة لهذه الإدارة.' } },
    })

    render(<DepartmentPageAccessPanel departmentId={3} departmentName="التسويق" />)

    const panel = await screen.findByTestId('owner-page-grants-panel')
    await u.click(await within(panel).findByRole('button', { name: 'منح' }))
    const dialog = await screen.findByTestId('owner-grant-dialog')
    await u.click(within(dialog).getByRole('radio', { name: 'قائد الإدارة' }))
    await u.type(within(dialog).getByRole('textbox'), 'سبب واضح للمنح')
    await u.click(within(dialog).getByRole('button', { name: 'تأكيد المنح' }))

    await waitFor(() =>
      expect(mockGrant).toHaveBeenCalledWith('department', 3, {
        pageKey: 'administration.email_settings',
        reason: 'سبب واضح للمنح',
        audience: 'leader',
      }),
    )
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('لا يمكن منح هذه الصفحة لهذه الإدارة.')
    expect(errorToast).toHaveBeenCalledWith('لا يمكن منح هذه الصفحة لهذه الإدارة.')
  })

  it('withdraws with a required reason', async () => {
    const u = userEvent.setup()
    mockFetchRole.mockResolvedValue(rolePayload({ canOwnerGrant: true, ownerGrants: [EMAIL_GRANT] }))
    mockOwnerCatalog.mockResolvedValue([ownerPage({})])
    mockOwnerGrants.mockResolvedValue([EMAIL_GRANT])
    mockRevoke.mockResolvedValue([])

    render(<RolePageAccessPanel roleId="finance_manager" roleLabelAr="مدير المالية" />)

    const panel = await screen.findByTestId('owner-page-grants-panel')
    await u.click(await within(panel).findByRole('button', { name: 'سحب' }))
    const dialog = await screen.findByTestId('owner-revoke-dialog')
    const confirm = within(dialog).getByRole('button', { name: 'تأكيد السحب' })
    expect(confirm).toBeDisabled()
    await u.type(within(dialog).getByRole('textbox'), 'انتهت التجربة')
    await u.click(confirm)

    await waitFor(() =>
      expect(mockRevoke).toHaveBeenCalledWith('role', 'finance_manager', {
        pageKey: 'administration.email_settings',
        reason: 'انتهت التجربة',
      }),
    )
    expect(successToast).toHaveBeenCalledWith('تم سحب الصفحة')
  })
})

describe('OwnerPageGrantsPanel — round 2', () => {
  it('requires the write-permission acknowledgement and sends confirmWritePermission', async () => {
    const u = userEvent.setup()
    mockFetchRole.mockResolvedValue(rolePayload({ canOwnerGrant: true }))
    mockOwnerCatalog.mockResolvedValue([ownerPage({ permissionIsWrite: true, requiredPermission: 'manage_team' })])
    mockGrant.mockResolvedValue([])

    render(<RolePageAccessPanel roleId="finance_manager" roleLabelAr="مدير المالية" />)

    const panel = await screen.findByTestId('owner-page-grants-panel')
    const row = await within(panel).findByTestId('owner-row-administration.email_settings')
    expect(within(row).getByText('صلاحية كتابة')).toBeInTheDocument()
    await u.click(within(row).getByRole('button', { name: 'منح' }))

    const dialog = await screen.findByTestId('owner-grant-dialog')
    const confirm = within(dialog).getByRole('button', { name: 'تأكيد المنح' })
    await u.type(within(dialog).getByRole('textbox'), 'سبب واضح للمنح')
    expect(confirm).toBeDisabled()

    await u.click(within(dialog).getByRole('checkbox', { name: /أفهم أن هذه الصفحة تمنح صلاحية العمل «manage_team»/ }))
    expect(confirm).toBeEnabled()
    await u.click(confirm)

    await waitFor(() =>
      expect(mockGrant).toHaveBeenCalledWith('role', 'finance_manager', {
        pageKey: 'administration.email_settings',
        reason: 'سبب واضح للمنح',
        confirmWritePermission: true,
      }),
    )
  })

  it('blocks only the department audience that already has a saved ordinary row', async () => {
    const u = userEvent.setup()
    const EMAIL_ENTRY = { ...WEEKLY, key: 'administration.email_settings', labelAr: 'إعدادات البريد' }
    mockFetchDept.mockResolvedValue({
      department: { id: 3, name: 'التسويق', status: 'active' },
      memberDefaults: [],
      // the leader already holds the email page ordinarily; members could get it ordinarily but do not
      leaderDefaults: ['administration.email_settings'],
      eligible: { member: [WEEKLY, EMAIL_ENTRY], leader: [WEEKLY, EMAIL_ENTRY] },
      ownerGrants: [],
      canOwnerGrant: true,
    })
    mockOwnerCatalog.mockResolvedValue([ownerPage({}), ownerPage({ key: 'operations.weekly_reports', labelAr: 'التقارير الأسبوعية' })])

    render(<DepartmentPageAccessPanel departmentId={3} departmentName="التسويق" />)

    const panel = await screen.findByTestId('owner-page-grants-panel')
    const emailRow = await within(panel).findByTestId('owner-row-administration.email_settings')
    expect(
      within(emailRow).getByText('قائد الإدارة: هذه الصفحة ممنوحة من المحرر العادي؛ احذفها هناك أولًا إن أردت منحها مع صلاحيتها'),
    ).toBeInTheDocument()
    // a page with no saved row in either audience is offered as usual
    expect(
      within(within(panel).getByTestId('owner-row-operations.weekly_reports')).getByRole('button', { name: 'منح' }),
    ).toBeInTheDocument()

    await u.click(within(emailRow).getByRole('button', { name: 'منح' }))
    const dialog = await screen.findByTestId('owner-grant-dialog')
    expect(within(dialog).getByRole('radio', { name: /قائد الإدارة/ })).toBeDisabled()
    expect(within(dialog).getByRole('radio', { name: /أعضاء الإدارة/ })).toBeChecked()
    expect(within(dialog).getByRole('radio', { name: /أعضاء الإدارة/ })).toBeEnabled()
    // members could get it ordinarily: the dialog says what the owner grant adds
    expect(
      within(dialog).getByText((_, el) =>
        el?.tagName === 'P' && el.textContent === 'منح المالك يضيف الصلاحية «email_settings.manage» مع الصفحة، فتُفتح بياناتها أيضًا.',
      ),
    ).toBeInTheDocument()
  })

  it('blocks a role page that is already a saved role default', async () => {
    mockFetchRole.mockResolvedValue(
      rolePayload({
        canOwnerGrant: true,
        pageDefaults: ['administration.email_settings'],
        eligible: [WEEKLY, { ...WEEKLY, key: 'administration.email_settings', labelAr: 'إعدادات البريد' }],
      }),
    )
    mockOwnerCatalog.mockResolvedValue([ownerPage({})])

    render(<RolePageAccessPanel roleId="finance_manager" roleLabelAr="مدير المالية" />)

    const panel = await screen.findByTestId('owner-page-grants-panel')
    const row = await within(panel).findByTestId('owner-row-administration.email_settings')
    expect(
      within(row).getByText('هذه الصفحة ممنوحة من المحرر العادي؛ احذفها هناك أولًا إن أردت منحها مع صلاحيتها'),
    ).toBeInTheDocument()
    expect(within(row).queryByRole('button', { name: 'منح' })).not.toBeInTheDocument()
  })

  it('offers ai_usage to a user without an ordinary override, with the permission line, and blocks it with one', async () => {
    const u = userEvent.setup()
    const AI = { ...WEEKLY, key: 'technical_system.ai_usage', labelAr: 'استخدام الذكاء الاصطناعي' }
    const aiPage = ownerPage({
      key: 'technical_system.ai_usage',
      labelAr: 'استخدام الذكاء الاصطناعي',
      category: 'technical_system',
      categoryLabelAr: 'النظام التقني',
      riskLevel: 'ADMIN_ONLY',
      protected: false,
      requiredPermission: 'view_ai_usage',
    })
    const userPayload = (overrides: Record<string, 'allow' | 'deny'>) => ({
      user: { id: 42, name: 'سارة', email: 's@x', role: 'volunteer' },
      overrides,
      grantable: [WEEKLY, AI],
      canWithdraw: false,
      withdrawn: [],
      ownerGrants: [],
      canOwnerGrant: true,
    })
    mockOwnerCatalog.mockResolvedValue([aiPage])
    mockGrant.mockResolvedValue([])

    mockFetchUser.mockResolvedValue(userPayload({}))
    const first = render(<UserPageAccessPanel userId={42} userName="سارة" userRole="volunteer" viewerRole="super_admin" />)
    let panel = await screen.findByTestId('owner-page-grants-panel')
    let row = await within(panel).findByTestId('owner-row-technical_system.ai_usage')
    await u.click(within(row).getByRole('button', { name: 'منح' }))
    const dialog = await screen.findByTestId('owner-grant-dialog')
    expect(within(dialog).getByText(/منح المالك يضيف الصلاحية/)).toHaveTextContent('view_ai_usage')
    await u.type(within(dialog).getByRole('textbox'), 'متابعة تكلفة الذكاء الاصطناعي')
    await u.click(within(dialog).getByRole('button', { name: 'تأكيد المنح' }))
    await waitFor(() =>
      expect(mockGrant).toHaveBeenCalledWith('user', 42, {
        pageKey: 'technical_system.ai_usage',
        reason: 'متابعة تكلفة الذكاء الاصطناعي',
        state: 'allow',
      }),
    )
    first.unmount()

    mockFetchUser.mockResolvedValue(userPayload({ 'technical_system.ai_usage': 'allow' }))
    render(<UserPageAccessPanel userId={42} userName="سارة" userRole="volunteer" viewerRole="super_admin" />)
    panel = await screen.findByTestId('owner-page-grants-panel')
    row = await within(panel).findByTestId('owner-row-technical_system.ai_usage')
    expect(within(row).getByText('على هذا المستخدم قرار عادي لهذه الصفحة؛ غيّره من المحرر أولًا')).toBeInTheDocument()
    expect(within(row).queryByRole('button', { name: 'منح' })).not.toBeInTheDocument()
  })

  it('offers no grant on a user page that carries an ordinary override', async () => {
    mockFetchUser.mockResolvedValue({
      user: { id: 42, name: 'سارة', email: 's@x', role: 'volunteer' },
      overrides: { 'administration.email_settings': 'deny' },
      grantable: [WEEKLY],
      canWithdraw: false,
      withdrawn: [],
      ownerGrants: [],
      canOwnerGrant: true,
    })
    mockOwnerCatalog.mockResolvedValue([ownerPage({})])

    render(<UserPageAccessPanel userId={42} userName="سارة" userRole="volunteer" viewerRole="super_admin" />)

    const panel = await screen.findByTestId('owner-page-grants-panel')
    const row = await within(panel).findByTestId('owner-row-administration.email_settings')
    expect(within(row).getByText('على هذا المستخدم قرار عادي لهذه الصفحة؛ غيّره من المحرر أولًا')).toBeInTheDocument()
    expect(within(row).queryByRole('button', { name: 'منح' })).not.toBeInTheDocument()
  })

  it('re-syncs saved and draft from the server after a withdrawal', async () => {
    const u = userEvent.setup()
    mockFetchRole
      .mockResolvedValueOnce(
        rolePayload({
          canOwnerGrant: true,
          pageDefaults: ['operations.weekly_reports'],
          eligible: [WEEKLY, TEAM],
          ownerGrants: [EMAIL_GRANT],
        }),
      )
      // after the withdrawal the server no longer holds the weekly default
      .mockResolvedValueOnce(rolePayload({ canOwnerGrant: true, pageDefaults: [], eligible: [WEEKLY, TEAM], ownerGrants: [] }))
    mockOwnerCatalog.mockResolvedValue([ownerPage({})])
    mockOwnerGrants.mockResolvedValue([EMAIL_GRANT])
    mockRevoke.mockResolvedValue([])

    render(<RolePageAccessPanel roleId="finance_manager" roleLabelAr="مدير المالية" />)

    await waitFor(() => expect(screen.getByText('منحها مالك المنصة — تجربة الحملة')).toBeInTheDocument())
    // the ordinary selector's row (the owner panel lists the same page without a checkbox)
    const boxOf = (label: string) => {
      const li = screen
        .getAllByText(label)
        .map((el) => el.closest('li'))
        .find((el) => el?.querySelector('input[type="checkbox"]'))
      return within(li as HTMLElement).getByRole('checkbox')
    }
    expect(boxOf('التقارير الأسبوعية')).toBeChecked()

    // an unsaved ordinary edit the server still reports as ordinary survives the refresh
    await u.click(boxOf('الفريق'))
    expect(screen.getByText('لديك تغييرات غير محفوظة')).toBeInTheDocument()

    const panel = screen.getByTestId('owner-page-grants-panel')
    await u.click(await within(panel).findByRole('button', { name: 'سحب' }))
    const dialog = await screen.findByTestId('owner-revoke-dialog')
    await u.type(within(dialog).getByRole('textbox'), 'انتهت التجربة')
    await u.click(within(dialog).getByRole('button', { name: 'تأكيد السحب' }))

    await waitFor(() => expect(mockFetchRole).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByText('منحها مالك المنصة — تجربة الحملة')).not.toBeInTheDocument())
    expect(boxOf('التقارير الأسبوعية')).not.toBeChecked()
    expect(boxOf('الفريق')).toBeChecked()
    expect(boxOf('إعدادات البريد')).not.toBeChecked()
    expect(screen.getByText('لديك تغييرات غير محفوظة')).toBeInTheDocument()

    // undoing the remaining edit leaves nothing pending — the draft matches what the server holds
    await u.click(boxOf('الفريق'))
    expect(screen.getByText('لا توجد تغييرات')).toBeInTheDocument()
  })
})
