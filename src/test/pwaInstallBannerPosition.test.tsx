import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { LanguageProvider } from '@/i18n/LanguageProvider'
import PwaInstallBanner from '@/components/pwa/PwaInstallBanner'
import { isDashboardShellPath } from '@/layouts/dashboardLayoutConstants'

// show the banner straight away (the iOS path: no install-prompt event needed)
vi.mock('@/lib/pwa', () => ({
  isStandalone: () => false,
  isIos: () => true,
  onInstallAvailabilityChange: () => () => {},
  promptInstallApp: async () => 'unsupported' as const,
}))

function renderAt(path: string): string[] {
  render(
    <MemoryRouter initialEntries={[path]}>
      <LanguageProvider>
        <PwaInstallBanner />
      </LanguageProvider>
    </MemoryRouter>,
  )
  return screen.getByTestId('pwa-install-banner').className.split(/\s+/)
}

/**
 * From sm up the dashboard shell's bottom row holds the assistant button (bottom-left in RTL) and «نقاط الأثر» with its spark
 * bubble (bottom-right), so the install banner is lifted above them there; public pages keep the original corner. Phones
 * (bottom-24, full width) are the same everywhere.
 */
describe('PwaInstallBanner — position', () => {
  afterEach(() => {
    cleanup()
    sessionStorage.clear()
  })

  it.each(['/', '/courses', '/workshops/some-workshop', '/login'])('public page %s: the original sm+ corner (sm:bottom-6)', (path) => {
    const classes = renderAt(path)
    expect(classes).toContain('sm:bottom-6')
    expect(classes).not.toContain('sm:bottom-44')
    for (const c of ['bottom-24', 'inset-x-3.5', 'sm:end-6', 'sm:inset-x-auto']) expect(classes).toContain(c)
  })

  it.each(['/dashboard/super-admin', '/dashboard', '/ai', '/calendar', '/documents'])('dashboard shell %s: lifted above the corner buttons (sm:bottom-44)', (path) => {
    const classes = renderAt(path)
    expect(classes).toContain('sm:bottom-44')
    expect(classes).not.toContain('sm:bottom-6')
    for (const c of ['bottom-24', 'inset-x-3.5', 'sm:end-6', 'sm:inset-x-auto']) expect(classes).toContain(c)
  })

  it('matches whole path segments only', () => {
    expect(isDashboardShellPath('/dashboard')).toBe(true)
    expect(isDashboardShellPath('/dashboard/admin/users')).toBe(true)
    expect(isDashboardShellPath('/dashboards')).toBe(false)
    expect(isDashboardShellPath('/aim')).toBe(false)
    expect(isDashboardShellPath('/ai-tools')).toBe(false)
    expect(isDashboardShellPath('/')).toBe(false)
  })
})
