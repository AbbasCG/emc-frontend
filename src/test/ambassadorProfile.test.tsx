import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AmbassadorProfilePage from '@/pages/ambassador/AmbassadorProfilePage'
import AmbassadorOwnStatusCard from '@/components/admin/AmbassadorOwnStatusCard'
import { getDashboardPathByRole, getAllowedRolesForPath, normalizeRole } from '@/utils/dashboardAccess'
import { AMBASSADOR_PROFILE_HREF, getSidebarByRole } from '@/layouts/dashboardSidebar'
import { getAssignableRoleOptions, adminRoleLabelAr } from '@/pages/super-admin/users/assignableRoles'
import { normalizeAuthUser } from '@/utils/userIdentity'
import type { AmbassadorProfile } from '@/api/ambassadorProfileApi'
import type { AmbassadorApplication } from '@/api/ambassadorApplicationApi'

/**
 * «ملف السفير»: the account's own profile page (read-only apart from the photo), the ambassador-status card in the admin details (only
 * for someone who may change it), and the access wiring (sign-in destination, sidebar, route rule, role label).
 */

const profileApi = vi.hoisted(() => ({ fetchAmbassadorProfile: vi.fn(), uploadAmbassadorPhoto: vi.fn() }))
vi.mock('@/api/ambassadorProfileApi', async (orig) => ({ ...(await orig<typeof import('@/api/ambassadorProfileApi')>()), ...profileApi }))

const appApi = vi.hoisted(() => ({ updateAmbassadorOwnStatus: vi.fn() }))
vi.mock('@/api/ambassadorApplicationApi', async (orig) => ({ ...(await orig<typeof import('@/api/ambassadorApplicationApi')>()), ...appApi }))

const axiosMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: axiosMock }))

const refreshUser = vi.hoisted(() => vi.fn())
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 1, name: 'س', role: 'ambassador' }, refreshUser, isAuthenticated: true, isLoading: false }) }))
const toastApi = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/toast', () => ({ default: toastApi, promiseToast: (p: Promise<unknown>) => p }))

const profile = (over: Partial<AmbassadorProfile> = {}): AmbassadorProfile => ({
  name: 'نورة بنت عبد الله', title: 'سفير مركز EMC', ambassador_number: 'AMB-2026-000012', status: 'active', status_label: 'نشط', is_active: true,
  photo_url: null, university: 'جامعة صنعاء', faculty: 'كلية الحاسبات', major: 'علوم الحاسوب',
  approved_at: null, study_year: null, country: null, city: null, account_email: null, account_activated: true, ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  refreshUser.mockResolvedValue(null)
})

// ═══ The profile page ═════════════════════════════════════════════════════════

describe('the ambassador profile page', () => {
  it('shows the photo area, name, the title, the server-issued number, the status in words, and the academic card', async () => {
    profileApi.fetchAmbassadorProfile.mockResolvedValue(profile())
    render(<AmbassadorProfilePage />)

    expect(await screen.findByRole('heading', { level: 1, name: 'نورة بنت عبد الله' })).toBeInTheDocument()
    expect(screen.getByText('سفير مركز EMC')).toBeInTheDocument()
    expect(screen.getByTestId('ambassador-number')).toHaveTextContent('AMB-2026-000012')
    expect(screen.getByTestId('ambassador-status-badge')).toHaveTextContent('نشط')

    const card = screen.getByRole('region', { name: 'البيانات الأكاديمية' })
    expect(within(card).getByText('جامعة صنعاء')).toBeInTheDocument()
    expect(within(card).getByText('كلية الحاسبات')).toBeInTheDocument()
    expect(within(card).getByText('علوم الحاسوب')).toBeInTheDocument()
  })

  it('writes «غير محدد» for every empty academic field', async () => {
    profileApi.fetchAmbassadorProfile.mockResolvedValue(profile({ university: null, faculty: null, major: null }))
    render(<AmbassadorProfilePage />)

    const card = await screen.findByRole('region', { name: 'البيانات الأكاديمية' })
    expect(within(card).getAllByText('غير محدد')).toHaveLength(3)
  })

  it('shows each of the three statuses by NAME next to its colour, with a note on what it means', async () => {
    for (const [status, label] of [['active', 'نشط'], ['paused', 'متوقف'], ['former', 'لم يعد سفيرًا']] as const) {
      profileApi.fetchAmbassadorProfile.mockResolvedValue(profile({ status, status_label: label, is_active: status === 'active' }))
      const { unmount } = render(<AmbassadorProfilePage />)

      const badge = await screen.findByTestId('ambassador-status-badge')
      expect(badge).toHaveTextContent(label)
      expect(badge).toHaveAttribute('data-status', status)
      expect(screen.getByTestId('ambassador-status-note')).toBeInTheDocument()
      unmount()
    }
  })

  it('lets an ACTIVE ambassador replace the photo; the new photo shows and the session is refreshed', async () => {
    profileApi.fetchAmbassadorProfile.mockResolvedValue(profile())
    profileApi.uploadAmbassadorPhoto.mockResolvedValue(profile({ photo_url: 'https://cdn.test/avatars/new.png' }))
    const { container } = render(<AmbassadorProfilePage />)
    await screen.findByRole('heading', { level: 1 })

    const file = new File(['x'], 'me.png', { type: 'image/png' })
    await userEvent.upload(container.querySelector('input[type="file"]') as HTMLInputElement, file)

    await waitFor(() => expect(profileApi.uploadAmbassadorPhoto).toHaveBeenCalledWith(file))
    expect(await screen.findByRole('img', { name: /الصورة الشخصية/ })).toHaveAttribute('src', 'https://cdn.test/avatars/new.png')
    expect(refreshUser).toHaveBeenCalled()
    expect(toastApi.success).toHaveBeenCalled()
  })

  it('refuses a file of the wrong type or size before sending it, and shows the server message when the server refuses', async () => {
    profileApi.fetchAmbassadorProfile.mockResolvedValue(profile())
    const { container } = render(<AmbassadorProfilePage />)
    await screen.findByRole('heading', { level: 1 })
    const input = container.querySelector('input[type="file"]') as HTMLInputElement

    await userEvent.upload(input, new File(['x'], 'doc.pdf', { type: 'application/pdf' }), { applyAccept: false })
    expect(await screen.findByRole('alert')).toHaveTextContent('JPG أو PNG أو WEBP')
    await userEvent.upload(input, new File([new Uint8Array(3 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('3 ميغابايت')
    expect(profileApi.uploadAmbassadorPhoto).not.toHaveBeenCalled()

    profileApi.uploadAmbassadorPhoto.mockRejectedValue(new Error('تعذّر حفظ الصورة من الخادم'))
    await userEvent.upload(input, new File(['x'], 'ok.png', { type: 'image/png' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('تعذّر حفظ الصورة من الخادم')
  })

  it('keeps the profile readable but turns the photo action off for a paused or former ambassador', async () => {
    for (const status of ['paused', 'former'] as const) {
      profileApi.fetchAmbassadorProfile.mockResolvedValue(profile({ status, is_active: false }))
      const { container, unmount } = render(<AmbassadorProfilePage />)

      expect(await screen.findByRole('heading', { level: 1, name: 'نورة بنت عبد الله' })).toBeInTheDocument()
      expect(container.querySelector('input[type="file"]')).toBeDisabled()
      expect(screen.getByText('تغيير الصورة متاح للسفير النشط فقط.')).toBeInTheDocument()
      unmount()
    }
  })

  it('does not claim «active» for a status it does not know, and turns the photo action off', async () => {
    profileApi.fetchAmbassadorProfile.mockResolvedValue(profile({ status: 'unknown', status_label: 'غير معروفة', is_active: false }))
    const { container } = render(<AmbassadorProfilePage />)

    expect(await screen.findByTestId('ambassador-status-badge')).toHaveTextContent('غير معروفة')
    expect(screen.getByTestId('ambassador-status-note')).toHaveTextContent('تعذّر تحديد حالتك')
    expect(container.querySelector('input[type="file"]')).toBeDisabled()
  })

  it('shows the server English upload failure (a file over its size limit) as a plain Arabic sentence', async () => {
    profileApi.fetchAmbassadorProfile.mockResolvedValue(profile())
    profileApi.uploadAmbassadorPhoto.mockRejectedValue(new Error('The avatar failed to upload.'))
    const { container } = render(<AmbassadorProfilePage />)
    await screen.findByRole('heading', { level: 1 })

    await userEvent.upload(container.querySelector('input[type="file"]') as HTMLInputElement, new File(['x'], 'ok.png', { type: 'image/png' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('حجمها أكبر مما يقبله الخادم')
  })

  it('says so when the account is not linked to an ambassador record, and offers a retry when loading fails', async () => {
    profileApi.fetchAmbassadorProfile.mockResolvedValueOnce(null)
    const { unmount } = render(<AmbassadorProfilePage />)
    expect(await screen.findByText('حسابك غير مرتبط بسجل سفير')).toBeInTheDocument()
    unmount()

    profileApi.fetchAmbassadorProfile.mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(profile())
    render(<AmbassadorProfilePage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('تعذّر تحميل ملف السفير')
    await userEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'نورة بنت عبد الله' })).toBeInTheDocument()
  })
})

// ═══ The API client sends no id ═══════════════════════════════════════════════

describe('the profile API', () => {
  it('asks for the profile with no id, query or body of any kind, and reads a missing record (404) as «no profile»', async () => {
    const real = await vi.importActual<typeof import('@/api/ambassadorProfileApi')>('@/api/ambassadorProfileApi')
    axiosMock.get.mockResolvedValueOnce({ data: { success: true, data: { name: 'ن', status: 'paused', ambassador_number: 'AMB-1' } } })

    const p = await real.fetchAmbassadorProfile()

    expect(axiosMock.get).toHaveBeenCalledWith('/ambassador/profile', { skipErrorToast: true })
    expect(p?.status).toBe('paused')

    axiosMock.get.mockRejectedValueOnce({ response: { status: 404 } })
    expect(await real.fetchAmbassadorProfile()).toBeNull()
    axiosMock.get.mockRejectedValueOnce({ response: { status: 500 } })
    await expect(real.fetchAmbassadorProfile()).rejects.toBeTruthy()
  })

  it('uploads only the file: no account or ambassador id travels with it', async () => {
    const real = await vi.importActual<typeof import('@/api/ambassadorProfileApi')>('@/api/ambassadorProfileApi')
    axiosMock.post.mockResolvedValueOnce({ data: { success: true, data: { name: 'ن', status: 'active', photo_url: 'https://x/y.png' } } })

    await real.uploadAmbassadorPhoto(new File(['x'], 'me.png', { type: 'image/png' }))

    const [url, body] = axiosMock.post.mock.calls[0] as [string, FormData]
    expect(url).toBe('/ambassador/profile/photo')
    expect([...body.keys()]).toEqual(['avatar'])
  })

  it('never reads an unknown status as active, and keeps the Arabic names of the known ones', async () => {
    const real = await vi.importActual<typeof import('@/api/ambassadorProfileApi')>('@/api/ambassadorProfileApi')

    const unknown = real.normalizeAmbassadorProfile({ name: 'ن', status: 'banned', is_active: true })
    expect(unknown?.status).toBe('unknown')
    expect(unknown?.is_active).toBe(false)
    expect(real.parseOwnStatus('suspended')).toBeNull()
    expect(real.normalizeAmbassadorProfile({ name: 'ن', status: 'former' })?.status_label).toBe('لم يعد سفيرًا')
    expect(real.normalizeAmbassadorProfile(null)).toBeNull()
  })
})

// ═══ The admin card «حالة السفير» ═════════════════════════════════════════════

const application = (over: Partial<AmbassadorApplication> = {}): AmbassadorApplication => ({
  id: 7, uuid: 'u', status: 'approved', is_draft: false, full_name: 'سفير', email: 'a@b.c', mobile_phone: '1',
  ambassador_number: 'AMB-2026-000007', can_change_ambassador_status: true, ambassador_status: 'active', ambassador_status_label: 'نشط',
  linked_account: { id: 3, name: 'نورة', email: 'n@x.test' }, ...over,
} as AmbassadorApplication)

describe('the ambassador status card in the details', () => {
  it('is not rendered at all for someone who may not change the status', () => {
    const { container } = render(<AmbassadorOwnStatusCard app={application({ can_change_ambassador_status: false, ambassador_status: null })} onUpdated={vi.fn()} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('shows the number, the linked account and the current status, and saves a change with its reason', async () => {
    appApi.updateAmbassadorOwnStatus.mockResolvedValue({ ambassador_status: 'paused', ambassador_status_label: 'متوقف' })
    const onUpdated = vi.fn()
    render(<AmbassadorOwnStatusCard app={application()} onUpdated={onUpdated} />)
    const card = screen.getByTestId('ambassador-own-status-card')

    expect(card).toHaveTextContent('AMB-2026-000007')
    expect(card).toHaveTextContent('نورة · n@x.test')
    expect(within(card).getByTestId('ambassador-status-badge')).toHaveTextContent('نشط')
    expect(within(card).getByRole('button', { name: 'حفظ حالة السفير' })).toBeDisabled()

    await userEvent.selectOptions(within(card).getByLabelText('حالة السفير'), 'paused')
    await userEvent.type(within(card).getByLabelText('السبب (اختياري)'), 'غياب')
    await userEvent.click(within(card).getByRole('button', { name: 'حفظ حالة السفير' }))

    await waitFor(() => expect(appApi.updateAmbassadorOwnStatus).toHaveBeenCalledWith(7, 'paused', 'غياب'))
    // the answer carries the status only; the card merges it into the application it already has
    expect(onUpdated).toHaveBeenCalledWith(expect.objectContaining({ id: 7, full_name: 'سفير', ambassador_status: 'paused' }))
  })

  it('offers exactly the three statuses, by their Arabic names', () => {
    render(<AmbassadorOwnStatusCard app={application()} onUpdated={vi.fn()} />)

    const options = within(screen.getByLabelText('حالة السفير')).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['نشط', 'متوقف', 'لم يعد سفيرًا'])
  })

  it('says an application that was never approved has no ambassador status yet, and an unlinked record says so', () => {
    const { unmount } = render(<AmbassadorOwnStatusCard app={application({ ambassador_status: null, ambassador_number: null, linked_account: null })} onUpdated={vi.fn()} />)
    expect(screen.getByText(/ليس لسفير معتمد بعد/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'حفظ حالة السفير' })).not.toBeInTheDocument()
    unmount()

    render(<AmbassadorOwnStatusCard app={application({ linked_account: null })} onUpdated={vi.fn()} />)
    expect(screen.getByText('غير مرتبط بحساب بعد')).toBeInTheDocument()
  })

  it('shows the server refusal inside the card when saving fails', async () => {
    appApi.updateAmbassadorOwnStatus.mockRejectedValue(new Error('ليست لديك صلاحية تغيير حالة السفير.'))
    render(<AmbassadorOwnStatusCard app={application()} onUpdated={vi.fn()} />)

    await userEvent.selectOptions(screen.getByLabelText('حالة السفير'), 'former')
    await userEvent.click(screen.getByRole('button', { name: 'حفظ حالة السفير' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('ليست لديك صلاحية تغيير حالة السفير.')
  })
})

// ═══ Access wiring ════════════════════════════════════════════════════════════

describe('sign-in destination, route rule, sidebar and role label', () => {
  it('sends an account whose role is «سفير» to its profile, and leaves every other role where it was', () => {
    expect(getDashboardPathByRole('ambassador')).toBe('/dashboard/ambassador/profile')
    expect(getDashboardPathByRole('instructor')).toBe('/dashboard/instructor')
    expect(getDashboardPathByRole('department_member')).toBe('/dashboard/department/meeting-lounge')
    expect(getDashboardPathByRole('student')).toBe('/dashboard/student')
  })

  it('lets any signed-in account open the route (the API decides whether there is a profile)', () => {
    expect(getAllowedRolesForPath('/dashboard/ambassador/profile')).toBe('authenticated')
    expect(normalizeRole('Ambassador')).toBe('ambassador')
  })

  it('gives the ambassador role its own menu with «ملف السفير» under «السفراء»', () => {
    const groups = getSidebarByRole('ambassador')
    const group = groups.find((g) => g.title === 'السفراء')

    expect(group?.items).toEqual([expect.objectContaining({ label: 'ملف السفير', href: AMBASSADOR_PROFILE_HREF })])
    expect(groups.flatMap((g) => g.items).filter((i) => i.href === AMBASSADOR_PROFILE_HREF)).toHaveLength(1)
  })

  it('adds «ملف السفير» for a multi-role account linked to a record, without touching its own menu, and for nobody else', () => {
    const plain = getSidebarByRole('instructor')
    const linked = getSidebarByRole('instructor', { isAmbassador: true })

    expect(plain.flatMap((g) => g.items).some((i) => i.href === AMBASSADOR_PROFILE_HREF)).toBe(false)
    const added = linked.find((g) => g.title === 'السفراء')
    expect(added?.items[0]).toMatchObject({ label: 'ملف السفير', href: AMBASSADOR_PROFILE_HREF })
    // the role's own groups are all still there, in the same order
    const titles = (gs: typeof plain) => gs.map((g) => g.title).filter((t) => t !== 'السفراء')
    expect(titles(linked)).toEqual(titles(plain))
  })

  it('offers «سفير» as an assignable role with its Arabic label', () => {
    const option = getAssignableRoleOptions(false).find((o) => o.value === 'ambassador')

    expect(option?.labelAr).toBe('سفير')
    expect(adminRoleLabelAr('ambassador')).toBe('سفير')
  })

  it('reads is_ambassador from the session payload, from the envelope or the user, and ignores anything that is not a boolean', () => {
    expect(normalizeAuthUser({ id: 1, name: 'ن', email: 'n@x.t', role: 'instructor', is_ambassador: true })?.is_ambassador).toBe(true)
    expect(normalizeAuthUser({ id: 1, name: 'ن', email: 'n@x.t', role: 'instructor', is_ambassador: 'yes' })?.is_ambassador).toBeUndefined()
  })
})
