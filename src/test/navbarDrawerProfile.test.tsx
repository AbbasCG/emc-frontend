import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import Navbar from '@/components/Navbar'
import i18n from '@/i18n'
import { LanguageProvider } from '@/i18n/LanguageProvider'
import en from '@/i18n/locales/en.json'

/** Below 1280px the full bar and its account menu are hidden, so the drawer must carry the link to the profile. */
const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth.value }))
vi.mock('@/components/ai/CommandPalette', () => ({ default: () => null }))

function openDrawer() {
  render(
    <LanguageProvider>
      <MemoryRouter initialEntries={['/about']}>
        <Navbar />
      </MemoryRouter>
    </LanguageProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: en.nav.aria.openMenu }))
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
})

describe('mobile drawer account block', () => {
  it('links a signed-in user to the profile, and closes on click', () => {
    auth.value = { isAuthenticated: true, isLoading: false, user: { id: 1, name: 'Sara', email: 's@example.test' }, logout: vi.fn() }
    openDrawer()

    const link = screen.getByRole('link', { name: en.nav.auth.profile })
    expect(link).toHaveAttribute('href', '/dashboard/profile')
    fireEvent.click(link)
    expect(screen.getByRole('button', { name: en.nav.aria.openMenu })).toBeInTheDocument()
  })

  it('shows a guest no profile link', () => {
    auth.value = { isAuthenticated: false, isLoading: false, user: null, logout: vi.fn() }
    openDrawer()
    expect(screen.queryByRole('link', { name: en.nav.auth.profile })).not.toBeInTheDocument()
  })
})
