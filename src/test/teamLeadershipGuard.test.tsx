import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios'
import { MemoryRouter } from 'react-router'
import rawToast from 'react-hot-toast'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import apiClient from '@/api/axios'
import AppToaster from '@/components/feedback/AppToaster'
import TeamManagementPage from '@/pages/super-admin/crud/TeamManagementPage'
import { isAdminTier } from '@/utils/dashboardAccess'

/**
 * Who leads a department is the admin tier's decision. The real client, interceptor and toaster: only the network is replaced.
 * Fake data only.
 */
const who = vi.hoisted(() => ({ role: 'operations_manager' as string | null }))
vi.mock('@/contexts/AuthContext', () => {
  const auth = () => ({ user: who.role ? { id: 7, name: 'سلمى', role: who.role } : null })

  return { useAuth: auth, useOptionalAuth: auth }
})

type Raw = Record<string, unknown>
const REASON = 'تعيين القائد من صلاحية الإدارة العليا'
const REFUSAL = 'تغيير قائد الإدارة من صلاحية الإدارة العليا فقط.'
const DEPARTMENTS = [{ id: 3, name_ar: 'الإعلام' }, { id: 4, name_ar: 'التقنية' }]
const base = { position_ar: 'منسق', is_executive: false, is_active: true, sort_order: 0, email: 'x@example.test', user_id: null, user: null, image: null, department: DEPARTMENTS[0] }
const LEADER = { ...base, id: 1, name_ar: 'ريم', is_leader: true, user_id: 21, user: { id: 21, name: 'ريم', email: 'x@example.test', role: 'department_manager', is_active: true, avatar_url: null } }
const FLAGGED_NO_ACCOUNT = { ...base, id: 2, name_ar: 'هدى', is_leader: true }
const MEMBER = { ...base, id: 5, name_ar: 'نور', is_leader: false }
const PROFILES: Raw[] = [LEADER, FLAGGED_NO_ACCOUNT, MEMBER]

const realAdapter = apiClient.defaults.adapter
let sent: { method: string; url: string; body: Raw }[] = []
let refuse: { status: number; body: Raw } | null = null

const adapter: AxiosAdapter = async (config) => {
  const respond = (status: number, data: unknown): AxiosResponse => ({ status, data, statusText: '', headers: {}, config })
  const url = String(config.url)
  const method = String(config.method)
  if (method !== 'get') {
    sent.push({ method, url, body: config.data ? (JSON.parse(String(config.data)) as Raw) : {} })
    if (refuse) throw new AxiosError('failed', AxiosError.ERR_BAD_REQUEST, config, null, respond(refuse.status, refuse.body))

    return respond(200, { success: true, data: MEMBER })
  }
  const one = /^\/admin\/team-profiles\/(\d+)$/.exec(url)
  if (one) return respond(200, { success: true, data: PROFILES.find((p) => p.id === Number(one[1])) })
  if (url === '/admin/team') return respond(200, { success: true, data: DEPARTMENTS.map((d) => ({ ...d, slug: String(d.id), members: d.id === 3 ? PROFILES : [] })) })

  return respond(200, { success: true, data: [] })
}

const messages = () => screen.queryAllByRole('status').map((el) => el.textContent)

async function menuOf(name: string) {
  fireEvent.click(await screen.findByRole('button', { name: `خيارات ${name}` }))

  return screen.findByRole('menu', { name: `خيارات ${name}` })
}
async function choose(name: string, action: string) {
  fireEvent.click(within(await menuOf(name)).getByRole('menuitem', { name: action }))
}
const page = () => render(<MemoryRouter><AppToaster /><TeamManagementPage /></MemoryRouter>)
const save = () => fireEvent.click(screen.getByRole('button', { name: 'حفظ التعديلات' }))

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  apiClient.defaults.adapter = adapter
  who.role = 'operations_manager'
  sent = []
  refuse = null
})
afterEach(() => {
  apiClient.defaults.adapter = realAdapter
  act(() => rawToast.remove())
  vi.unstubAllGlobals()
})

it('isAdminTier is the server\'s isAdmin(): three roles only', () => {
  expect(['admin', 'super_admin', 'tech_admin'].every((r) => isAdminTier(r))).toBe(true)
  expect(['executive_admin', 'operations_manager', 'hr_manager', 'department_manager', '', null, undefined].some((r) => isAdminTier(r))).toBe(false)
})

describe.each([['operations_manager'], [null]])('team profiles for %s (not an admin)', (role) => {
  beforeEach(() => {
    who.role = role
  })

  it('a leader\'s profile: the flag and the department are shown, closed and explained; the rest is saved without them', async () => {
    page()
    await choose('ريم', 'تعديل')
    const flag = await screen.findByRole('checkbox', { name: 'قائد إدارة' })
    expect(flag).toBeChecked()
    expect(flag).toBeDisabled()
    expect(flag).toHaveAccessibleDescription(REASON)
    const department = screen.getByRole('combobox', { name: 'الإدارة' })
    expect(department).toBeDisabled()
    expect(department).toHaveValue('3')
    expect(department).toHaveAccessibleDescription(REASON)

    fireEvent.change(screen.getByDisplayValue('منسق'), { target: { value: 'مديرة الإعلام' } })
    save()
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ method: 'patch', url: '/admin/team-profiles/1', body: { position_ar: 'مديرة الإعلام' } })
    expect(sent[0].body).not.toHaveProperty('is_leader')
    expect(sent[0].body).not.toHaveProperty('department_id')
  })
})

describe('team profiles for a manager who is not an admin', () => {
  it('an ordinary profile: only the flag is closed; the department may change', async () => {
    page()
    await choose('نور', 'تعديل')
    expect(await screen.findByRole('checkbox', { name: 'قائد إدارة' })).toBeDisabled()
    fireEvent.change(screen.getByRole('combobox', { name: 'الإدارة' }), { target: { value: '4' } })
    save()
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].body).toMatchObject({ department_id: 4 })
    expect(sent[0].body).not.toHaveProperty('is_leader')
  })

  it('a new profile: the flag is not offered and not sent', async () => {
    page()
    await screen.findByRole('button', { name: 'خيارات نور' })
    fireEvent.click(screen.getByRole('button', { name: 'إضافة عضو' }))
    expect(await screen.findByRole('checkbox', { name: 'تنفيذي' })).toBeEnabled()
    expect(screen.queryByRole('checkbox', { name: 'قائد إدارة' })).toBeNull()
    const [nameAr, , positionAr] = screen.getAllByRole('textbox').slice(-7) // name (ar, en), position (ar, en), bio, email, phone
    fireEvent.change(nameAr, { target: { value: 'لمى' } })
    fireEvent.change(positionAr, { target: { value: 'مصممة' } })
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].method).toBe('post')
    expect(sent[0].body).not.toHaveProperty('is_leader')
  })

  it('delete is closed on a leader\'s profile with the reason, and open on an ordinary one', async () => {
    page()
    const leader = within(await menuOf('ريم')).getByRole('menuitem', { name: /حذف/ })
    expect(leader).toBeDisabled()
    expect(leader).toHaveTextContent(REASON)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(within(await menuOf('نور')).getByRole('menuitem', { name: 'حذف' })).toBeEnabled()
  })

  it.each([
    ['ريم', ['فك ربط الحساب']],
    ['هدى', ['ربط بحساب موجود', 'إنشاء حساب مستخدم']],
  ])('the account of a leader\'s profile (%s) can be seen, not changed', async (name, buttons) => {
    page()
    await choose(name, 'إدارة الحساب')
    for (const label of buttons) {
      const button = await screen.findByRole('button', { name: label })
      expect(button).toBeDisabled()
      expect(button).toHaveAccessibleDescription(REASON)
    }
  })

  it('the account of an ordinary profile is managed as before', async () => {
    page()
    await choose('نور', 'إدارة الحساب')
    expect(await screen.findByRole('button', { name: 'ربط بحساب موجود' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'إنشاء حساب مستخدم' })).toBeEnabled()
    expect(screen.queryByText(REASON)).toBeNull()
  })
})

describe('the server still refuses', () => {
  beforeEach(() => {
    refuse = { status: 403, body: { success: false, code: 'DEPARTMENT_AUTHORITY_FIELDS', message: REFUSAL } }
  })

  it('saving: one message, the server\'s, and what was typed stays', async () => {
    page()
    await choose('نور', 'تعديل')
    fireEvent.change(await screen.findByDisplayValue('منسق'), { target: { value: 'كاتبة محتوى' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'الإدارة' }), { target: { value: '4' } })
    save()
    await waitFor(() => expect(messages()).toEqual([REFUSAL]))
    expect(screen.getByDisplayValue('كاتبة محتوى')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'الإدارة' })).toHaveValue('4')
    await waitFor(() => expect(screen.getByRole('button', { name: 'حفظ التعديلات' })).toBeEnabled())
  })

  it('deleting and creating an account: the server\'s message alone, and the window stays', async () => {
    page()
    await choose('نور', 'حذف')
    fireEvent.click(await screen.findByRole('button', { name: 'حذف' }))
    await waitFor(() => expect(messages()).toEqual([REFUSAL]))
    expect(screen.getByText('حذف العضو')).toBeInTheDocument()
    act(() => rawToast.remove())
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }))

    await choose('نور', 'إدارة الحساب')
    fireEvent.click(await screen.findByRole('button', { name: 'إنشاء حساب مستخدم' }))
    await waitFor(() => expect(messages()).toEqual([REFUSAL]))
    expect(screen.getByRole('button', { name: 'ربط بحساب موجود' })).toBeInTheDocument()
  })

  it('any other failure keeps the page\'s own message', async () => {
    refuse = { status: 409, body: { message: 'لا يمكن حذف العضو لأنه مرتبط بعضوية تشغيلية.' } }
    page()
    await choose('نور', 'حذف')
    fireEvent.click(await screen.findByRole('button', { name: 'حذف' }))
    await waitFor(() => expect(messages()).toContain('تعذّر حذف العضو. يرجى المحاولة مجدداً.'))
  })
})

describe.each([['admin'], ['super_admin'], ['tech_admin']])('%s: exactly as before', (role) => {
  beforeEach(() => {
    who.role = role
  })

  it('changes the flag and the department of a leader\'s profile, and may delete or unlink it', async () => {
    page()
    expect(within(await menuOf('ريم')).getByRole('menuitem', { name: 'حذف' })).toBeEnabled()
    fireEvent.click(screen.getByRole('menuitem', { name: 'إدارة الحساب' }))
    expect(await screen.findByRole('button', { name: 'فك ربط الحساب' })).toBeEnabled()
    fireEvent.click(screen.getAllByRole('button', { name: 'إغلاق' })[0])

    await choose('ريم', 'تعديل')
    fireEvent.click(await screen.findByRole('checkbox', { name: 'قائد إدارة' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'الإدارة' }), { target: { value: '4' } })
    expect(screen.queryByText(REASON)).toBeNull()
    save()
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].body).toMatchObject({ is_leader: false, department_id: 4 })
  })
})
