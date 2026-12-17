import { describe, it, expect, vi, beforeEach } from 'vitest'
import apiClient from '@/api/axios'
import {
  fetchOwnerGrantCatalog,
  fetchOwnerGrants,
  grantOwnerPage,
  isValidOwnerReason,
  ownerGrantErrorMessage,
  revokeOwnerPage,
} from '@/api/ownerPageGrantsApi'
import { fetchDepartmentPageAccess, fetchRolePageAccess, fetchUserPageAccessOverrides } from '@/api/accessControlApi'

vi.mock('@/api/axios', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const mockedApi = vi.mocked(apiClient, true)
const silent = { skipErrorToast: true }

beforeEach(() => {
  vi.clearAllMocks()
})

const RAW_GRANT = {
  page_key: 'administration.email_settings',
  label_ar: 'إعدادات البريد',
  audience: 'leader',
  state: 'allow',
  required_permission: 'email_settings.manage',
  permission_is_write: true,
  permission_holder: false,
  effective: true,
  reason: 'تجربة التسويق',
  granted_at: '2026-12-17T10:00:00Z',
}

describe('owner page grants client', () => {
  it('parses the owner catalog into camelCase and drops malformed rows', async () => {
    mockedApi.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          pages: [
            {
              key: 'finance.reports',
              label_ar: 'تقارير المالية',
              category: 'finance',
              category_label_ar: 'المالية',
              risk_level: 'ADMIN_ONLY',
              protected: false,
              permission_holder: true,
              required_permission: 'finance.reports.view',
              permission_is_write: false,
              grantable: false,
              never_grantable: false,
              needs_server_change: true,
              server_change_reason: 'role_list',
            },
            { key: 'x.y', risk_level: 'WHATEVER', server_change_reason: 'nonsense', required_permission: null },
            { label_ar: 'no key' },
            'junk',
          ],
        },
      },
    })

    const pages = await fetchOwnerGrantCatalog()

    expect(mockedApi.get).toHaveBeenCalledWith('/admin/owner-page-grants/catalog', silent)
    expect(pages).toHaveLength(2)
    expect(pages[0]).toEqual({
      key: 'finance.reports',
      labelAr: 'تقارير المالية',
      category: 'finance',
      categoryLabelAr: 'المالية',
      riskLevel: 'ADMIN_ONLY',
      protected: false,
      permissionHolder: true,
      requiredPermission: 'finance.reports.view',
      permissionIsWrite: false,
      grantable: false,
      neverGrantable: false,
      needsServerChange: true,
      serverChangeReason: 'role_list',
    })
    expect(pages[1]).toMatchObject({
      key: 'x.y',
      riskLevel: 'ADMIN_ONLY',
      serverChangeReason: null,
      requiredPermission: null,
      grantable: false,
    })
  })

  it('GETs a subject’s grants and normalizes them', async () => {
    mockedApi.get.mockResolvedValueOnce({ data: { data: { grants: [RAW_GRANT, { audience: 'x' }] } } })

    const grants = await fetchOwnerGrants('department', 4)

    expect(mockedApi.get).toHaveBeenCalledWith('/admin/owner-page-grants/department/4', silent)
    expect(grants).toEqual([
      {
        pageKey: 'administration.email_settings',
        labelAr: 'إعدادات البريد',
        audience: 'leader',
        state: 'allow',
        requiredPermission: 'email_settings.manage',
        permissionIsWrite: true,
        permissionHolder: false,
        effective: true,
        reason: 'تجربة التسويق',
        grantedAt: '2026-12-17T10:00:00Z',
      },
    ])
  })

  it('always sends confirm: true with a trimmed reason, plus audience / state when given', async () => {
    mockedApi.post.mockResolvedValue({ data: { data: { grants: [RAW_GRANT] } } })

    const grants = await grantOwnerPage('department', 4, {
      pageKey: 'administration.email_settings',
      reason: '  تجربة التسويق  ',
      audience: 'leader',
    })
    expect(mockedApi.post).toHaveBeenCalledWith(
      '/admin/owner-page-grants/department/4',
      { page_key: 'administration.email_settings', reason: 'تجربة التسويق', confirm: true, audience: 'leader' },
      silent,
    )
    expect(grants[0].pageKey).toBe('administration.email_settings')

    await grantOwnerPage('user', 9, { pageKey: 'a.b', reason: 'سبب كافٍ', state: 'allow', confirmWritePermission: true })
    expect(mockedApi.post).toHaveBeenLastCalledWith(
      '/admin/owner-page-grants/user/9',
      { page_key: 'a.b', reason: 'سبب كافٍ', confirm: true, state: 'allow', confirm_write_permission: true },
      silent,
    )

    await grantOwnerPage('user', 9, { pageKey: 'a.b', reason: 'سبب كافٍ', state: 'deny', confirmWritePermission: false })
    expect(mockedApi.post).toHaveBeenLastCalledWith(
      '/admin/owner-page-grants/user/9',
      { page_key: 'a.b', reason: 'سبب كافٍ', confirm: true, state: 'deny' },
      silent,
    )

    await grantOwnerPage('role', 'finance_manager', { pageKey: 'a.b', reason: 'سبب كافٍ' })
    expect(mockedApi.post).toHaveBeenLastCalledWith(
      '/admin/owner-page-grants/role/finance_manager',
      { page_key: 'a.b', reason: 'سبب كافٍ', confirm: true },
      silent,
    )
  })

  it('encodes the subject id (a role is addressed by its name) in every path', async () => {
    mockedApi.get.mockResolvedValueOnce({ data: { data: { grants: [] } } })
    mockedApi.post.mockResolvedValue({ data: { data: { grants: [] } } })

    await fetchOwnerGrants('role', 'content team/x')
    expect(mockedApi.get).toHaveBeenCalledWith('/admin/owner-page-grants/role/content%20team%2Fx', silent)

    await grantOwnerPage('role', 'content team/x', { pageKey: 'a.b', reason: 'سبب كافٍ' })
    expect(mockedApi.post).toHaveBeenLastCalledWith(
      '/admin/owner-page-grants/role/content%20team%2Fx',
      expect.objectContaining({ page_key: 'a.b' }),
      silent,
    )

    await revokeOwnerPage('role', 'content team/x', { pageKey: 'a.b', reason: 'سبب كافٍ' })
    expect(mockedApi.post).toHaveBeenLastCalledWith(
      '/admin/owner-page-grants/role/content%20team%2Fx/revoke',
      expect.anything(),
      silent,
    )
  })

  it('POSTs a withdrawal to /revoke with its reason', async () => {
    mockedApi.post.mockResolvedValueOnce({ data: { data: { grants: [] } } })

    const grants = await revokeOwnerPage('department', 4, { pageKey: 'a.b', reason: 'انتهت التجربة', audience: 'member' })

    expect(mockedApi.post).toHaveBeenCalledWith(
      '/admin/owner-page-grants/department/4/revoke',
      { page_key: 'a.b', reason: 'انتهت التجربة', audience: 'member' },
      silent,
    )
    expect(grants).toEqual([])
  })

  it('shows the server message only for a 422 / 403 without field errors', () => {
    expect(
      ownerGrantErrorMessage({ isAxiosError: true, response: { status: 422, data: { message: 'هذه الصفحة مغلقة دائمًا.' } } }),
    ).toBe('هذه الصفحة مغلقة دائمًا.')
    expect(
      ownerGrantErrorMessage({ isAxiosError: true, response: { status: 403, data: { message: 'للمالك وحده.' } } }),
    ).toBe('للمالك وحده.')

    // a validation error: the field message (translated), never Laravel's raw English line
    const validation = ownerGrantErrorMessage({
      isAxiosError: true,
      response: {
        status: 422,
        data: { message: 'The reason field is required.', errors: { reason: ['The reason field is required.'] } },
      },
    })
    expect(validation).not.toContain('The reason field is required.')
    expect(validation).toBe('الحقل مطلوب.')

    // any other status: the Arabic status text, not the raw message
    const unauth = ownerGrantErrorMessage({ isAxiosError: true, response: { status: 401, data: { message: 'Unauthenticated.' } } })
    expect(unauth).not.toContain('Unauthenticated')
    expect(unauth).toMatch(/[\u0600-\u06FF]/)
  })

  it('validates the reason length (5–500, trimmed)', () => {
    expect(isValidOwnerReason('   abc  ')).toBe(false)
    expect(isValidOwnerReason('سبب كافٍ')).toBe(true)
    expect(isValidOwnerReason('x'.repeat(501))).toBe(false)
  })
})

describe('editor payloads carry the owner grants', () => {
  it('role / department / user payloads parse owner_grants and can_owner_grant', async () => {
    mockedApi.get.mockResolvedValueOnce({ data: { data: { owner_grants: [RAW_GRANT], can_owner_grant: true } } })
    const role = await fetchRolePageAccess(6)
    expect(role.ownerGrants).toHaveLength(1)
    expect(role.ownerGrants[0].reason).toBe('تجربة التسويق')
    expect(role.canOwnerGrant).toBe(true)

    mockedApi.get.mockResolvedValueOnce({ data: { data: { owner_grants: [RAW_GRANT], can_owner_grant: 'yes' } } })
    const dept = await fetchDepartmentPageAccess(4)
    expect(dept.ownerGrants[0].audience).toBe('leader')
    expect(dept.canOwnerGrant).toBe(false)

    mockedApi.get.mockResolvedValueOnce({
      data: { data: { owner_grants: [{ ...RAW_GRANT, audience: null, state: 'deny', reason: null, granted_at: null }] } },
    })
    const user = await fetchUserPageAccessOverrides(9)
    expect(user.ownerGrants[0]).toMatchObject({ state: 'deny', audience: null, reason: null, grantedAt: null })
    expect(user.canOwnerGrant).toBe(false)
  })

  it('defaults to no grants and no owner tools when the fields are absent', async () => {
    mockedApi.get.mockResolvedValue({ data: { data: {} } })
    for (const res of [await fetchRolePageAccess(1), await fetchDepartmentPageAccess(1), await fetchUserPageAccessOverrides(1)]) {
      expect(res.ownerGrants).toEqual([])
      expect(res.canOwnerGrant).toBe(false)
    }
  })
})
