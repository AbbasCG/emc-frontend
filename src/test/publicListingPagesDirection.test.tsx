import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import Layout from '@/components/Layout'
import i18n from '@/i18n'
import { LanguageProvider } from '@/i18n/LanguageProvider'
import CoursesPage from '@/pages/Courses'
import LearningPathsPage from '@/pages/LearningPaths'

/** The two listings are mostly hard-coded Arabic: the real pages, inside the real layout, stay rtl in every language. */
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/components/Footer', () => ({ default: () => null }))
vi.mock('@/components/navigation/MobileBottomNav', () => ({ default: () => null }))
vi.mock('@/components/enrollment/QuickJoinModal', () => ({ default: () => null }))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: false, user: null, isLoading: false }) }))
vi.mock('@/services/coursesApi', () => ({
  fetchCourses: () => Promise.resolve({ data: [] }),
  fetchUpcomingWorkshops: () => Promise.resolve({ data: [] }),
}))
vi.mock('@/api/learningPathsApi', () => ({
  fetchPublicLearningPaths: () => Promise.resolve({ data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 12 } }),
  fetchStudentLearningPaths: () => Promise.resolve([]),
}))

beforeEach(() => {
  localStorage.clear()
  // jsdom has no matchMedia; the hero counters read the reduced-motion preference
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
})

describe.each([['/courses', CoursesPage], ['/learning-paths', LearningPathsPage]])('%s', (address, Page) => {
  it.each(['en', 'nl', 'ar'] as const)('is rtl Arabic when the language is %s, in a single main', async (lang) => {
    await i18n.changeLanguage(lang)
    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={[address]}>
          <Routes>
            <Route element={<Layout />}>
              <Route path={address} element={<Page />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </LanguageProvider>,
    )

    const heading = await screen.findByRole('heading', { level: 1 })
    expect(heading.closest('[dir]')).toHaveAttribute('dir', 'rtl')
    expect(heading.closest('[lang]')).toHaveAttribute('lang', 'ar')
    expect(screen.getAllByRole('main')).toHaveLength(1)
  })
})
