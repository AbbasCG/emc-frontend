import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import ProfilePage from '@/pages/ProfilePage'

/**
 * EMC-TCK-2026-081: a volunteer's profile data is locked on the page (the API refuses it too), while the profile picture stays
 * editable; every other role edits its profile exactly as before.
 */
const api = vi.hoisted(() => ({
  fetchProfileUser: vi.fn(), updateProfile: vi.fn(), uploadProfileAvatar: vi.fn(), deleteProfileAvatar: vi.fn(),
  deleteOwnProfile: vi.fn(), downloadOwnData: vi.fn(),
}))
vi.mock('@/api/profileApi', () => api)

const session = vi.hoisted(() => ({
  user: {
    id: 21, name: 'سلمى', email: 'salma@example.test', phone: '+31600000000', city: 'Utrecht', country: 'NL',
    role: 'volunteer', email_verified_at: '2026-10-01T00:00:00Z',
  } as Record<string, unknown>,
}))
const BASE = session.user
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: session.user, refreshUser: vi.fn(), logout: vi.fn() }),
}))

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn() }))
vi.mock('@/lib/toast', () => ({
  default: toast, loadingToast: vi.fn(), successToast: vi.fn(), errorToast: vi.fn(),
}))

const FIELDS = ['الاسم الكامل', 'البريد الإلكتروني', 'رقم الجوال', 'المدينة', 'الدولة']

async function open(role: string, extra: Record<string, unknown> = {}) {
  session.user = { ...BASE, ...extra, role }
  api.fetchProfileUser.mockResolvedValue(session.user)
  const view = render(<MemoryRouter><ProfilePage /></MemoryRouter>)
  await screen.findByTestId('profile-data-export')
  return view
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('a volunteer\'s profile is locked, except the picture', () => {
  it('shows every data field read-only, with the lock notice and no save button', async () => {
    await open('volunteer')

    for (const label of FIELDS) {
      const input = screen.getByLabelText(label)
      expect(input, label).toBeDisabled()
      expect(input, label).toHaveAttribute('readonly')
    }
    expect(screen.getByTestId('volunteer-profile-locked-note')).toHaveTextContent('تواصل مع الإدارة')
    expect(screen.queryByRole('button', { name: 'حفظ التعديلات' })).not.toBeInTheDocument()
    expect(api.updateProfile).not.toHaveBeenCalled()
  })

  it('keeps the profile picture editable', async () => {
    const user = userEvent.setup()
    const { container } = await open('volunteer')
    const file = container.querySelector('input[type="file"]') as HTMLInputElement
    expect(file).not.toBeNull()
    expect(file).not.toBeDisabled()

    api.uploadProfileAvatar.mockResolvedValue({ ...session.user, avatar: 'https://cdn.test/a.png' })
    await user.upload(file, new File(['x'], 'me.png', { type: 'image/png' }))

    expect(api.uploadProfileAvatar).toHaveBeenCalledTimes(1)
  })

  it('shows no e-mail validation or e-mail-changed notice: nothing can be edited', async () => {
    await open('volunteer', { email: '' })

    expect(screen.queryByText('البريد الإلكتروني مطلوب.')).not.toBeInTheDocument()
    expect(screen.queryByText(/عند تغيير البريد الإلكتروني/)).not.toBeInTheDocument()
  })

  it('treats the role case-insensitively', async () => {
    await open('Volunteer')

    expect(screen.getByLabelText('الاسم الكامل')).toBeDisabled()
  })
})

describe('everybody else edits their profile as before', () => {
  it.each(['student', 'instructor', 'hr_manager', 'admin'])('%s: fields are editable, there is no lock notice and the save goes through', async (role) => {
    api.updateProfile.mockImplementation(async (patch: Record<string, unknown>) => ({ ...session.user, ...patch }))
    const user = userEvent.setup()
    await open(role)

    for (const label of FIELDS) expect(screen.getByLabelText(label), label).toBeEnabled()
    expect(screen.queryByTestId('volunteer-profile-locked-note')).not.toBeInTheDocument()

    const name = screen.getByLabelText('الاسم الكامل')
    await user.clear(name)
    await user.type(name, 'اسم جديد')
    await user.click(screen.getByRole('button', { name: 'حفظ التعديلات' }))

    expect(api.updateProfile).toHaveBeenCalledWith(expect.objectContaining({ name: 'اسم جديد' }))
  })
})
