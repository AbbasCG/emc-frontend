import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { LearningPath } from '@/api/learningPathsApi'
import i18n from '@/i18n'
import ar from '@/i18n/locales/ar.json'
import LearningPathDetail from '@/pages/LearningPathDetail'
import { formatPathPrice } from '@/pages/LearningPaths/learningPathDisplay'
import { formatEuroInteger } from '@/utils/currency'
import { learningPathEffectivePrice } from '@/utils/learningPathPrice'
import { computePathSavings } from '@/utils/pathUpsell'

/** One price rule for a learning path, the server's: the discount counts only when 0 < discount < price; free or paid follows `price`. */
const auth = vi.hoisted(() => ({ value: { isAuthenticated: false, user: null as null | Record<string, unknown>, isLoading: false } }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth.value }))
const pathsApi = vi.hoisted(() => ({
  fetchPublicLearningPath: vi.fn(),
  fetchPublicLearningPaths: vi.fn(),
  fetchEnrollmentStatus: vi.fn(),
  enrollInLearningPath: vi.fn(),
  checkoutLearningPath: vi.fn(),
}))
vi.mock('@/api/learningPathsApi', () => pathsApi)
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))
const intent = vi.hoisted(() => ({ setEnrollIntent: vi.fn(), hasEnrollIntentHost: () => true }))
vi.mock('@/lib/enrollIntent', async (original) => ({ ...(await original<object>()), ...intent }))

function path(price: number | null, discount_price: number | null, over: object = {}): LearningPath {
  return {
    id: 3, title: 'مسار', slug: 'masar', short_description: null, featured_image: null, price, discount_price,
    courses_count: 0, courses: [], enrollment_open: true, level: null, language: null, ...over,
  } as unknown as LearningPath
}

describe('learningPathEffectivePrice', () => {
  it.each([
    [900, null, 900],
    [900, 750, 750],
    [900, 0, 900],
    [900, 900, 900],
    [900, 950, 900],
    [0, 500, 0],
    [null, 500, 0],
    [0, null, 0],
    [null, null, null],
  ])('price %s, discount %s → %s', (price, discount, expected) => {
    expect(learningPathEffectivePrice(path(price, discount))).toBe(expected)
  })
})

describe('the listing price and the savings follow it', () => {
  it('strikes the full price only when the discount applies', () => {
    expect(formatPathPrice(path(900, 750))).toMatchObject({ label: formatEuroInteger(750, 'ar'), isFree: false, original: formatEuroInteger(900, 'ar') })
    for (const discount of [0, 950]) {
      expect(formatPathPrice(path(900, discount))).toMatchObject({ label: formatEuroInteger(900, 'ar'), isFree: false, original: null })
    }
    expect(formatPathPrice(path(null, 500))).toMatchObject({ isFree: true, original: null })
  })

  it('a discount of 0 is not a 100% saving', () => {
    const courses = [{ id: 1, price: 600 }, { id: 2, price: 600 }]
    expect(computePathSavings(path(900, 0, { courses }))).toMatchObject({ pathPrice: 900, savingsPercent: 25 })
  })
})

describe('learning-path page: free or paid enrolment', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    await i18n.changeLanguage('ar')
    auth.value = { isAuthenticated: true, user: { id: 5, name: 'سارة', role: 'student' }, isLoading: false }
    pathsApi.fetchEnrollmentStatus.mockResolvedValue({ enrolled: false, enrollment: null })
    pathsApi.enrollInLearningPath.mockResolvedValue({ success: true })
    pathsApi.checkoutLearningPath.mockResolvedValue({ success: false, message: 'x' })
  })

  async function clickEnroll(row: LearningPath) {
    pathsApi.fetchPublicLearningPath.mockResolvedValue(row)
    render(
      <MemoryRouter initialEntries={['/learning-paths/masar']}>
        <Routes>
          <Route path="/learning-paths/:slug" element={<LearningPathDetail />} />
        </Routes>
      </MemoryRouter>,
    )
    const [action] = await screen.findAllByRole('button', { name: ar.courseDetailsPage.enrollAction.path })
    await userEvent.click(action!)
  }

  it.each([[900, 0], [900, 950], [900, 750]])('price %s with discount %s goes to checkout', async (price, discount) => {
    await clickEnroll(path(price, discount))
    await waitFor(() => expect(pathsApi.checkoutLearningPath).toHaveBeenCalledTimes(1))
    expect(pathsApi.enrollInLearningPath).not.toHaveBeenCalled()
    expect(screen.queryByText('مجاناً')).not.toBeInTheDocument()
  })

  it.each([[null, 500], [0, 500], [null, null]])('price %s with discount %s enrols for free', async (price, discount) => {
    await clickEnroll(path(price, discount))
    await waitFor(() => expect(pathsApi.enrollInLearningPath).toHaveBeenCalledTimes(1))
    expect(pathsApi.checkoutLearningPath).not.toHaveBeenCalled()
    expect(screen.getAllByText('مجاناً').length).toBeGreaterThan(0)
  })

  it('a guest gets the same answer in the quick-join window', async () => {
    auth.value = { isAuthenticated: false, user: null, isLoading: false }
    await clickEnroll(path(900, 0))
    expect(intent.setEnrollIntent).toHaveBeenCalledWith(expect.objectContaining({ isFree: false, price: 900 }))
  })
})
