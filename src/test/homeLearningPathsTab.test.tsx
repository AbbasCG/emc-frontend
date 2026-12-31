import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import FeaturedCoursesSection from '@/components/home/FeaturedCoursesSection'
import type { LearningPath } from '@/api/learningPathsApi'
import i18n from '@/i18n'
import { LanguageProvider } from '@/i18n/LanguageProvider'
import en from '@/i18n/locales/en.json'
import type { Course } from '@/types'

/**
 * The homepage «المسارات» tab counted paths inside the GET /courses rows, which never contain one: it always said 0. The paths come from
 * GET /learning-paths.
 */
const NOW = Date.parse('2026-12-31T10:00:00Z')

const course = {
  id: 1, title: 'AI basics', slug: 'ai', type: 'free', price: 0, is_online: true, status: 'published', public_section: 'courses',
  schedule_status: 'upcoming', schedule_starts_at: '2027-02-01T18:00:00Z', schedule_ends_at: '2027-03-01T18:00:00Z',
} as unknown as Course

// The path's id is the same as the course's on purpose: they are two different tables.
const path = {
  id: 1, title: 'مسار البيانات', slug: 'data-path', short_description: 'وصف', full_description: null, featured_image: null,
  duration: '6', duration_unit: 'months', level: 'beginner', price: 900, discount_price: 750, currency: 'EUR', status: 'published',
  schedule_status: 'upcoming', schedule_starts_at: '2027-01-20T00:00:00Z', schedule_ends_at: '2027-07-20T00:00:00Z', schedule_time_known: false,
  translations: { en: { title: 'Data workshop track', short_description: 'A full track.' } },
} as unknown as LearningPath

function renderSection(learningPaths: LearningPath[]) {
  render(
    <LanguageProvider>
      <MemoryRouter>
        <FeaturedCoursesSection programs={[course]} learningPaths={learningPaths} loading={false} nowMs={NOW} />
      </MemoryRouter>
    </LanguageProvider>,
  )
  const tab = (label: string) => screen.getByRole('button', { name: new RegExp(`^${label}`) })
  return { all: tab(en.home.featured.tabs.all), courses: tab(en.home.featured.tabs.courses), paths: tab(en.home.featured.tabs.paths) }
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
})

describe('homepage programs section: learning paths', () => {
  it('counts the published paths, and only them, in their tab', () => {
    const tabs = renderSection([
      path,
      { ...path, id: 2, slug: 'draft', status: 'draft' },
      { ...path, id: 3, slug: 'over', schedule_status: 'ended', schedule_ends_at: '2026-01-01T00:00:00Z' },
    ])

    expect(tabs.paths).toHaveTextContent(/1$/)
    expect(tabs.courses).toHaveTextContent(/1$/)
    expect(tabs.all).toHaveTextContent(/2$/)
  })

  it('shows the path card with its own address, price and duration, and no invented attendance mode', () => {
    const tabs = renderSection([path])
    fireEvent.click(tabs.paths)

    const cards = screen.getAllByRole('article')
    expect(cards).toHaveLength(1)
    const card = within(cards[0]!)
    for (const link of card.getAllByRole('link')) expect(link).toHaveAttribute('href', '/learning-paths/data-path')
    expect(card.getByRole('heading', { name: 'Data workshop track' })).toBeInTheDocument()
    expect(card.getByText(en.home.card.tiers.path)).toBeInTheDocument()
    expect(card.getByText(/750/)).toBeInTheDocument()
    expect(card.getByText('6 months')).toBeInTheDocument()
    expect(card.queryByText(en.home.card.onsite)).not.toBeInTheDocument()
  })

  it('invents neither a duration nor a level when the path sends none; a course card keeps its own words', () => {
    const tabs = renderSection([{ ...path, duration: null, level: null }])
    fireEvent.click(tabs.paths)
    const card = within(screen.getByRole('article'))
    expect(card.queryByText(en.home.card.flexible)).not.toBeInTheDocument()
    expect(card.queryByText(en.home.card.levels.interToAdv)).not.toBeInTheDocument()

    fireEvent.click(tabs.courses)
    const courseCard = within(screen.getByRole('article', { name: 'AI basics' }))
    expect(courseCard.getByText(en.home.card.flexible)).toBeInTheDocument()
    expect(courseCard.getByText(en.home.card.levels.all)).toBeInTheDocument()
  })

  it.each([
    ['a discount of 0 is no discount', 900, 0, /900/],
    ['a discount above the price is ignored', 900, 950, /900/],
    ['no price is free, whatever the discount says', null, 500, new RegExp(en.workshopsPage.free)],
  ])('%s', (_name, price, discount_price, shown) => {
    const tabs = renderSection([{ ...path, price, discount_price }])
    fireEvent.click(tabs.paths)
    const card = within(screen.getByRole('article'))
    expect(card.getAllByText(shown).length).toBeGreaterThan(0)
    expect(card.queryByText(/950|500/)).not.toBeInTheDocument()
  })
})
