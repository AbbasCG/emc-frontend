import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import ProfilePage from '@/pages/ProfilePage'
import { detectBrowserTimezone } from '@/utils/userTimezone'

const api = vi.hoisted(() => ({
  fetchProfileUser: vi.fn(), updateProfile: vi.fn(), uploadProfileAvatar: vi.fn(), deleteProfileAvatar: vi.fn(),
  deleteOwnProfile: vi.fn(), downloadOwnData: vi.fn(), saveProfileTimezone: vi.fn(),
}))
vi.mock('@/api/profileApi', () => api)

const refreshUser = vi.hoisted(() => vi.fn())
const session = vi.hoisted(() => ({ user: { id: 12, name: 'منى', email: 'mona@example.test', role: 'student' } as Record<string, unknown> }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: session.user, refreshUser, logout: vi.fn() }) }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn() }, loadingToast: vi.fn(), successToast: vi.fn(), errorToast: vi.fn() }))

beforeEach(() => {
  vi.clearAllMocks()
  refreshUser.mockResolvedValue(null)
  session.user = { id: 12, name: 'منى', email: 'mona@example.test', role: 'student' }
  api.fetchProfileUser.mockImplementation(async () => session.user)
})

async function open() {
  render(<MemoryRouter><ProfilePage /></MemoryRouter>)
  return screen.findByTestId('profile-timezone')
}

describe('ProfilePage — time zone row', () => {
  it('suggests the browser zone until one is saved, and saves it through PUT /profile/timezone', async () => {
    api.saveProfileTimezone.mockResolvedValueOnce({ timezone: detectBrowserTimezone(), timezone_confirmed_at: '2026-12-05T10:00:00Z' })
    const row = await open()
    expect(row).toHaveTextContent('اقترحنا منطقتك الزمنية من متصفحك، أكّدها أو غيّرها')

    await userEvent.click(screen.getByTestId('profile-timezone-save'))
    expect(api.saveProfileTimezone).toHaveBeenCalledWith(detectBrowserTimezone())
    await vi.waitFor(() => expect(refreshUser).toHaveBeenCalled())
  })

  it('shows the saved zone and keeps the button off until it is changed', async () => {
    session.user = { ...session.user, timezone: 'Asia/Dubai' }
    api.saveProfileTimezone.mockResolvedValueOnce({ timezone: 'Asia/Riyadh', timezone_confirmed_at: null })
    const row = await open()
    expect(row).toHaveTextContent('توقيت دبي')
    expect(screen.getByTestId('profile-timezone-save')).toBeDisabled()

    const input = screen.getByLabelText('المنطقة الزمنية')
    await userEvent.click(input)
    await userEvent.type(input, 'Asia/Riyadh{Enter}')
    expect(screen.getByTestId('profile-timezone-save')).toBeEnabled()
    await userEvent.click(screen.getByTestId('profile-timezone-save'))
    expect(api.saveProfileTimezone).toHaveBeenCalledWith('Asia/Riyadh')
  })

  it('after changing an existing zone the row shows the NEW zone as saved (the profile fetched earlier still says the old one)', async () => {
    session.user = { ...session.user, timezone: 'Asia/Dubai' }
    api.saveProfileTimezone.mockResolvedValueOnce({ timezone: 'Asia/Riyadh', timezone_confirmed_at: null })
    const row = await open()

    const input = screen.getByLabelText('المنطقة الزمنية')
    await userEvent.click(input)
    await userEvent.type(input, 'Asia/Riyadh{Enter}')
    await userEvent.click(screen.getByTestId('profile-timezone-save'))

    await vi.waitFor(() => expect(row).toHaveTextContent('بـتوقيت الرياض'))
    expect(screen.getByTestId('profile-timezone-save')).toBeDisabled()
  })
})
