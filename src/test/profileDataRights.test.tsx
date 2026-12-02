import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import ProfilePage from '@/pages/ProfilePage'

/**
 * «بياناتي» (export a copy of one's own data) and «حذف حسابي» (erasure: current password + the typed phrase; the account is
 * anonymized and the 7-year financial records stay). The dialog says what happens before it happens.
 */
const api = vi.hoisted(() => ({
  fetchProfileUser: vi.fn(), updateProfile: vi.fn(), uploadProfileAvatar: vi.fn(), deleteProfileAvatar: vi.fn(),
  deleteOwnProfile: vi.fn(), downloadOwnData: vi.fn(),
}))
vi.mock('@/api/profileApi', () => api)

const logout = vi.fn()
const session = vi.hoisted(() => ({ user: { id: 12, name: 'منى', email: 'mona@example.test', role: 'student', email_verified_at: '2026-10-01T00:00:00Z' } }))
const USER = session.user
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: session.user, refreshUser: vi.fn(), logout }),
}))

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }))
vi.mock('@/lib/toast', () => ({
  default: toast, loadingToast: vi.fn(), successToast: vi.fn(), errorToast: vi.fn(),
}))

function httpError(status: number, data: Record<string, unknown> = {}) {
  const config = { headers: {} } as InternalAxiosRequestConfig
  return new AxiosError('failed', 'ERR', config, {}, { status, data, statusText: '', headers: {}, config } as AxiosResponse)
}

async function open() {
  render(<MemoryRouter><ProfilePage /></MemoryRouter>)
  await screen.findByTestId('profile-data-export')
}

async function openDeleteDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /حذف حسابي/ }))
  return screen.findByTestId('delete-account-password')
}

beforeEach(() => {
  vi.clearAllMocks()
  session.user = { ...USER, role: 'student' }
  api.fetchProfileUser.mockResolvedValue(session.user)
})

describe('«تصدير بياناتي»', () => {
  it('needs the current password, then downloads the copy and says so', async () => {
    api.downloadOwnData.mockResolvedValue(undefined)
    const user = userEvent.setup()
    await open()
    expect(screen.getByTestId('export-my-data')).toBeDisabled()

    await user.type(screen.getByTestId('export-password'), 'Secret-Pass-1')
    await user.click(screen.getByTestId('export-my-data'))

    await waitFor(() => expect(api.downloadOwnData).toHaveBeenCalledWith('Secret-Pass-1'))
    expect(toast.success).toHaveBeenCalledWith('تم تنزيل نسخة من بياناتك')
    expect(screen.getByTestId('export-password')).toHaveValue('')
  })

  it('lists what the copy contains, and shows a failure instead of failing silently', async () => {
    api.downloadOwnData.mockRejectedValue(httpError(429))
    const user = userEvent.setup()
    await open()
    expect(screen.getByTestId('profile-data-export')).toHaveTextContent('الفواتير')
    expect(screen.getByTestId('profile-data-export')).toHaveTextContent('سجلّ نشاط حسابك')

    await user.type(screen.getByTestId('export-password'), 'wrong')
    await user.click(screen.getByTestId('export-my-data'))

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(screen.getByTestId('export-my-data')).toBeEnabled()
  })
})

describe('«حذف حسابي»', () => {
  it('explains the seven-year financial records and the anonymization before anything is asked', async () => {
    await open()

    expect(document.body).toHaveTextContent('سبع سنوات')
    expect(document.body).toHaveTextContent('اسم المشتري وبريده كما في الفاتورة')
    expect(document.body).toHaveTextContent('لا يمكن التراجع')
  })

  it('is offered only to a student account; every other role is told to ask the administration, and can still export', async () => {
    session.user = { ...USER, role: 'teacher' }
    api.fetchProfileUser.mockResolvedValue(session.user)
    await open()

    expect(screen.queryByRole('button', { name: /حذف حسابي/ })).not.toBeInTheDocument()
    expect(document.body).toHaveTextContent('info@edumc.nl')
    expect(screen.getByTestId('export-my-data')).toBeInTheDocument()
  })

  it('needs BOTH the typed phrase and the current password before it can be confirmed', async () => {
    const user = userEvent.setup()
    await open()
    const password = await openDeleteDialog(user)
    const confirm = screen.getByRole('button', { name: 'حذف الحساب' })
    expect(confirm).toBeDisabled()

    await user.type(screen.getByPlaceholderText('تأكيد الحذف'), 'تأكيد الحذف')
    expect(confirm).toBeDisabled()

    await user.type(password, 'Secret-Pass-1')
    expect(confirm).toBeEnabled()
    expect(api.deleteOwnProfile).not.toHaveBeenCalled()
  })

  it('sends the password, then signs the person out', async () => {
    api.deleteOwnProfile.mockResolvedValue(undefined)
    const user = userEvent.setup()
    await open()
    const password = await openDeleteDialog(user)
    await user.type(screen.getByPlaceholderText('تأكيد الحذف'), 'تأكيد الحذف')
    await user.type(password, 'Secret-Pass-1')

    await user.click(screen.getByRole('button', { name: 'حذف الحساب' }))

    await waitFor(() => expect(api.deleteOwnProfile).toHaveBeenCalledWith('Secret-Pass-1'))
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
    expect(toast.success).toHaveBeenCalledWith('تم حذف الحساب')
  })

  it('a wrong password keeps the dialog open, shows the server\'s reason and does not sign out', async () => {
    api.deleteOwnProfile.mockRejectedValue(httpError(422, { message: 'كلمة المرور غير صحيحة؛ لم يُحذف الحساب.' }))
    const user = userEvent.setup()
    await open()
    const password = await openDeleteDialog(user)
    await user.type(screen.getByPlaceholderText('تأكيد الحذف'), 'تأكيد الحذف')
    await user.type(password, 'wrong')

    await user.click(screen.getByRole('button', { name: 'حذف الحساب' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('كلمة المرور غير صحيحة؛ لم يُحذف الحساب.'))
    expect(logout).not.toHaveBeenCalled()
    expect(screen.getByTestId('delete-account-password')).toBeInTheDocument()
  })
})
