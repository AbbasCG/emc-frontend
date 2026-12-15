import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import type {
  DelegationDepartment,
  DelegationMember,
  DelegationMemberPermission,
  DelegationMembersPage,
} from '@/api/departmentDelegationApi'

/**
 * «صلاحيات أعضاء الإدارة» — the department manager's members view. The API module is replaced by a fake server; the page only
 * renders what the server says (departments, catalog, per-member flags) and shows the server's Arabic message on failure.
 */

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/toast', () => ({ successToast: toastMock.success, errorToast: toastMock.error }))

const authMock = vi.hoisted(() => ({ role: 'department_manager' as string }))
vi.mock('@/contexts/AuthContext', () => ({
  useOptionalAuth: () => ({ user: { id: 1, name: 'المدير', role: authMock.role } }),
  useAuth: () => ({ user: { id: 1, name: 'المدير', role: authMock.role } }),
}))

const api = vi.hoisted(() => ({
  fetchDelegationDepartments: vi.fn(),
  fetchDelegationMembers: vi.fn(),
  grantMemberPermission: vi.fn(),
  revokeMemberPermission: vi.fn(),
}))
vi.mock('@/api/departmentDelegationApi', async (orig) => ({
  ...(await orig<typeof import('@/api/departmentDelegationApi')>()),
  ...api,
}))

const { default: DepartmentPermissionTree } = await import('@/pages/department/DepartmentPermissionTree')

const dept = (over: Partial<DelegationDepartment> = {}): DelegationDepartment => ({
  id: 5,
  name: 'Marketing',
  name_ar: 'إدارة الإعلام والتسويق',
  slug: 'marketing',
  workflow_key: 'marketing',
  catalog_count: 2,
  ...over,
})

const perm = (over: Partial<DelegationMemberPermission> = {}): DelegationMemberPermission => ({
  key: 'marketing.materials.manage',
  label_ar: 'إدارة المواد التسويقية',
  description_ar: 'رفع المواد التسويقية للبرامج واعتمادها.',
  granted: false,
  sources: [],
  department_grant: null,
  can_grant: true,
  can_revoke: false,
  blocked_reason_ar: null,
  ...over,
})

const member = (over: Partial<DelegationMember> = {}): DelegationMember => ({
  id: 11,
  name: 'سارة أحمد',
  email: 'sara@example.com',
  avatar_url: null,
  role: 'volunteer',
  is_protected: false,
  permissions: [
    perm(),
    perm({
      key: 'marketing.campaigns.view',
      label_ar: 'عرض الحملات',
      description_ar: 'الاطلاع على الحملات.',
      granted: true,
      sources: [{ type: 'role_default', label_ar: 'من الإدارة المركزية', read_only: true, granted_by: null, granted_at: null, department: null, live: null }],
      can_grant: false,
      can_revoke: false,
      blocked_reason_ar: 'هذه الصلاحية من الإدارة المركزية ولا تُسحب من هنا.',
    }),
  ],
  ...over,
})

const page = (over: Partial<DelegationMembersPage> = {}): DelegationMembersPage => ({
  department: { id: 5, name_ar: 'إدارة الإعلام والتسويق', slug: 'marketing', workflow_key: 'marketing' },
  catalog: [
    { key: 'marketing.materials.manage', permission_id: 1, label_ar: 'إدارة المواد التسويقية', description_ar: '', group: 'marketing', origin: 'responsibility' },
    { key: 'marketing.campaigns.view', permission_id: 2, label_ar: 'عرض الحملات', description_ar: '', group: 'marketing', origin: 'delegatable_config' },
  ],
  catalog_note_ar: '',
  members: [member()],
  former_members_with_grants: [],
  meta: { current_page: 1, last_page: 1, per_page: 10, total: 1 },
  ...over,
})

function axiosError(status: number, message: string, code: string) {
  return Object.assign(new Error(message), {
    isAxiosError: true,
    config: { url: '/department-delegation' },
    response: { status, data: { success: false, message, code } },
  })
}

const renderPage = () =>
  render(
    <MemoryRouter>
      <DepartmentPermissionTree />
    </MemoryRouter>,
  )

const card = async (name: string) => {
  const heading = await screen.findByRole('heading', { name })
  return heading.closest('article') as HTMLElement
}

const row = (scope: HTMLElement, key: string) => scope.querySelector(`[data-permission-key="${key}"]`) as HTMLElement

beforeEach(() => {
  vi.clearAllMocks()
  authMock.role = 'department_manager'
  api.fetchDelegationDepartments.mockResolvedValue({ manages_any_department: true, departments: [dept()] })
  api.fetchDelegationMembers.mockResolvedValue(page())
})

describe('members view', () => {
  it('renders the title, the single department as a label, and each member with the catalog permissions', async () => {
    renderPage()

    expect(screen.getByRole('heading', { name: 'صلاحيات أعضاء الإدارة' })).toBeInTheDocument()
    const sara = await card('سارة أحمد')
    expect(screen.queryByLabelText('الإدارة')).toBeNull()
    expect(screen.getByText('إدارة الإعلام والتسويق')).toBeInTheDocument()
    expect(api.fetchDelegationMembers).toHaveBeenCalledWith(5, expect.objectContaining({ page: 1, search: '' }))

    expect(within(sara).getByText('sara@example.com')).toBeInTheDocument()
    const materials = row(sara, 'marketing.materials.manage')
    expect(within(materials).getByText('إدارة المواد التسويقية')).toBeInTheDocument()
    expect(within(materials).getByText('رفع المواد التسويقية للبرامج واعتمادها.')).toBeInTheDocument()
    expect(within(materials).getByRole('switch')).toHaveAttribute('aria-checked', 'false')
    expect(within(materials).getByRole('switch')).toBeEnabled()

    // A read-only central source: chip from label_ar, switch disabled, the server's reason shown.
    const campaigns = row(sara, 'marketing.campaigns.view')
    expect(within(campaigns).getByText('من الإدارة المركزية')).toBeInTheDocument()
    expect(within(campaigns).getByText('(للعرض فقط)')).toBeInTheDocument()
    expect(within(campaigns).getByRole('switch')).toHaveAttribute('aria-checked', 'true')
    expect(within(campaigns).getByRole('switch')).toBeDisabled()
    expect(within(campaigns).getByText('هذه الصلاحية من الإدارة المركزية ولا تُسحب من هنا.')).toBeInTheDocument()
  })

  it('shows a selector when the manager leads several departments and reloads members for the chosen one', async () => {
    const user = userEvent.setup()
    api.fetchDelegationDepartments.mockResolvedValue({
      manages_any_department: true,
      departments: [dept(), dept({ id: 9, name: 'Quality', name_ar: 'إدارة الجودة والحوكمة', slug: 'quality' })],
    })
    renderPage()

    const select = await screen.findByLabelText('الإدارة')
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['إدارة الإعلام والتسويق', 'إدارة الجودة والحوكمة'])
    await card('سارة أحمد')

    await user.selectOptions(select, '9')
    await waitFor(() => expect(api.fetchDelegationMembers).toHaveBeenCalledWith(9, expect.objectContaining({ page: 1 })))
  })

  it('grants after the inline confirmation, sends the optional reason, and renders the row the server returns', async () => {
    const user = userEvent.setup()
    api.grantMemberPermission.mockResolvedValue({
      message: 'تم منح الصلاحية.',
      created: true,
      member: member({
        permissions: [
          perm({
            granted: true,
            can_grant: false,
            can_revoke: true,
            sources: [{ type: 'this_department', label_ar: 'من إدارتك', read_only: false, granted_by: { id: 1, name: 'المدير' }, granted_at: null, department: null, live: true }],
            department_grant: { live: true, status_ar: null, granted_by: { id: 1, name: 'المدير' }, granted_at: null },
          }),
        ],
      }),
    })
    renderPage()
    const sara = await card('سارة أحمد')

    await user.click(within(row(sara, 'marketing.materials.manage')).getByRole('switch'))
    expect(api.grantMemberPermission).not.toHaveBeenCalled()
    const confirm = within(sara).getByRole('group', { name: 'تأكيد المنح' })
    await user.type(within(confirm).getByLabelText('السبب (اختياري)'), 'تغطية الحملة')
    await user.click(within(confirm).getByRole('button', { name: 'تأكيد المنح' }))

    expect(api.grantMemberPermission).toHaveBeenCalledWith(5, 11, 'marketing.materials.manage', 'تغطية الحملة')
    await waitFor(() => expect(within(row(sara, 'marketing.materials.manage')).getByRole('switch')).toHaveAttribute('aria-checked', 'true'))
    expect(within(row(sara, 'marketing.materials.manage')).getByText('من إدارتك')).toBeInTheDocument()
    expect(toastMock.success).toHaveBeenCalledWith('تم منح الصلاحية.')
  })

  it('revokes only after confirming, and cancelling sends nothing', async () => {
    const user = userEvent.setup()
    const granted = perm({ granted: true, can_grant: false, can_revoke: true })
    api.fetchDelegationMembers.mockResolvedValue(page({ members: [member({ permissions: [granted] })] }))
    api.revokeMemberPermission.mockResolvedValue({
      message: 'تم سحب الصلاحية.',
      removed: true,
      member: member({ permissions: [perm()] }),
    })
    renderPage()
    const sara = await card('سارة أحمد')
    const toggle = () => within(row(sara, 'marketing.materials.manage')).getByRole('switch')

    await user.click(toggle())
    await user.click(within(sara).getByRole('button', { name: 'إلغاء' }))
    expect(api.revokeMemberPermission).not.toHaveBeenCalled()
    expect(within(sara).queryByRole('group', { name: 'تأكيد السحب' })).toBeNull()

    await user.click(toggle())
    await user.click(within(sara).getByRole('button', { name: 'تأكيد السحب' }))
    expect(api.revokeMemberPermission).toHaveBeenCalledWith(5, 11, 'marketing.materials.manage')
    await waitFor(() => expect(toggle()).toHaveAttribute('aria-checked', 'false'))
  })

  it("shows the server's Arabic message when a grant is refused", async () => {
    const user = userEvent.setup()
    api.grantMemberPermission.mockRejectedValue(axiosError(409, 'هذه الصلاحية محجوبة مركزيًا عن هذا العضو.', 'CENTRALLY_DENIED'))
    renderPage()
    const sara = await card('سارة أحمد')

    await user.click(within(row(sara, 'marketing.materials.manage')).getByRole('switch'))
    await user.click(within(sara).getByRole('button', { name: 'تأكيد المنح' }))

    expect(await within(row(sara, 'marketing.materials.manage')).findByRole('alert')).toHaveTextContent('هذه الصلاحية محجوبة مركزيًا عن هذا العضو.')
    expect(toastMock.error).toHaveBeenCalledWith('هذه الصلاحية محجوبة مركزيًا عن هذا العضو.')
    expect(within(row(sara, 'marketing.materials.manage')).getByRole('switch')).toHaveAttribute('aria-checked', 'false')
  })

  it('shows a stopped grant with its status and a re-grant action; protected members are read-only', async () => {
    const user = userEvent.setup()
    api.fetchDelegationMembers.mockResolvedValue(
      page({
        members: [
          member({
            permissions: [perm({ department_grant: { live: false, status_ar: 'موقوف: العضو غادر ثم عاد', granted_by: null, granted_at: null } })],
          }),
          member({ id: 12, name: 'مدير النظام', email: 'root@example.com', is_protected: true, permissions: [perm({ can_grant: true })] }),
        ],
        meta: { current_page: 1, last_page: 1, per_page: 10, total: 2 },
      }),
    )
    api.grantMemberPermission.mockResolvedValue({ message: 'أُعيد المنح.', created: true, member: null })
    renderPage()

    const sara = await card('سارة أحمد')
    const stopped = row(sara, 'marketing.materials.manage')
    expect(within(stopped).getByText('موقوف: العضو غادر ثم عاد')).toBeInTheDocument()
    await user.click(within(stopped).getByRole('button', { name: 'إعادة المنح' }))
    expect(within(sara).getByText(/إعادة منح «إدارة المواد التسويقية»/)).toBeInTheDocument()
    await user.click(within(sara).getByRole('button', { name: 'تأكيد المنح' }))
    expect(api.grantMemberPermission).toHaveBeenCalledWith(5, 11, 'marketing.materials.manage', '')
    // No member row in the response: the page reloads from the server.
    await waitFor(() => expect(api.fetchDelegationMembers).toHaveBeenCalledTimes(2))

    const root = await card('مدير النظام')
    expect(within(root).getByText('حساب محمي — للعرض فقط')).toBeInTheDocument()
    expect(within(root).getByRole('switch')).toBeDisabled()
  })

  it('searches after typing pauses, from the first page', async () => {
    const user = userEvent.setup()
    renderPage()
    await card('سارة أحمد')

    await user.type(screen.getByRole('searchbox', { name: 'البحث عن عضو بالاسم أو البريد' }), 'سارة')
    await waitFor(() => expect(api.fetchDelegationMembers).toHaveBeenLastCalledWith(5, expect.objectContaining({ search: 'سارة', page: 1 })))
  })
})

describe('edge states', () => {
  it('shows catalog_note_ar when the department has no delegable permissions', async () => {
    api.fetchDelegationMembers.mockResolvedValue(
      page({ catalog: [], catalog_note_ar: 'لم تُحدَّد بعد صلاحيات قابلة للتفويض لهذه الإدارة.', members: [member({ permissions: [] })] }),
    )
    renderPage()

    expect(await screen.findByTestId('catalog-note')).toHaveTextContent('لم تُحدَّد بعد صلاحيات قابلة للتفويض لهذه الإدارة.')
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(screen.queryByRole('switch')).toBeNull()
  })

  it('shows a helpful empty state when the department has no active members', async () => {
    api.fetchDelegationMembers.mockResolvedValue(page({ members: [], meta: { current_page: 1, last_page: 1, per_page: 10, total: 0 } }))
    renderPage()

    expect(await screen.findByText('لا يوجد أعضاء نشطون في هذه الإدارة بعد')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'الانتقال إلى الهيكلة والتسكين الإداري' })).toHaveAttribute('href', '/dashboard/department/structure')
  })

  it('lists former members with grants and revokes after confirmation', async () => {
    const user = userEvent.setup()
    api.fetchDelegationMembers.mockResolvedValue(
      page({
        former_members_with_grants: [
          { id: 30, name: 'خالد', email: 'khaled@example.com', permissions: [{ key: 'marketing.materials.manage', label_ar: 'إدارة المواد التسويقية', granted_at: null }] },
        ],
      }),
    )
    api.revokeMemberPermission.mockResolvedValue({ message: 'تم السحب.', removed: true, member: null })
    renderPage()

    const section = (await screen.findByRole('heading', { name: 'أعضاء سابقون لديهم تفويض' })).closest('section') as HTMLElement
    await user.click(within(section).getByRole('button', { name: 'سحب «إدارة المواد التسويقية» من خالد' }))
    await user.click(within(section).getByRole('button', { name: 'تأكيد السحب' }))

    expect(api.revokeMemberPermission).toHaveBeenCalledWith(5, 30, 'marketing.materials.manage')
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'أعضاء سابقون لديهم تفويض' })).toBeNull())
  })

  it('tells a non-manager that the page is for department managers', async () => {
    api.fetchDelegationDepartments.mockResolvedValue({ manages_any_department: false, departments: [] })
    renderPage()

    expect(await screen.findByText('لا تدير أي إدارة نشطة حاليًا')).toBeInTheDocument()
    expect(api.fetchDelegationMembers).not.toHaveBeenCalled()
    expect(screen.queryByRole('tablist')).toBeNull()
  })

  it('keeps the previous tree in a tab for super_admin only', async () => {
    authMock.role = 'super_admin'
    renderPage()

    const tabs = await screen.findByRole('tablist')
    expect(within(tabs).getByRole('tab', { name: 'أعضاء الإدارة' })).toHaveAttribute('aria-selected', 'true')
    expect(within(tabs).getByRole('tab', { name: 'شجرة الصلاحيات (الإدارة المركزية)' })).toBeInTheDocument()
  })
})

describe('sidebar entry', () => {
  it('labels the page «صلاحيات أعضاء الإدارة» in the department manager menu', async () => {
    const { getSidebarByRole } = await import('@/layouts/dashboardSidebar')
    const items = getSidebarByRole('department_manager').flatMap((g) => g.items)
    expect(items.find((i) => i.href === '/dashboard/department/permissions')?.label).toBe('صلاحيات أعضاء الإدارة')
  })
})
