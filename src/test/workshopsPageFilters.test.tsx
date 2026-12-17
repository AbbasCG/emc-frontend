import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import WorkshopsPage from '@/pages/Workshops'
import * as workshopsApi from '@/api/workshopsApi.public'
import type { PublicWorkshop } from '@/api/workshopsApi.public'

/** /workshops: one primary choice (all / upcoming / past) and only the dropdowns the loaded workshops really offer. */
vi.mock('@/api/workshopsApi.public', async (orig) => ({ ...(await orig<typeof import('@/api/workshopsApi.public')>()), fetchPublicWorkshopsPage: vi.fn() }))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, p?: Record<string, unknown>) => (p ? `${key} ${JSON.stringify(p)}` : key), i18n: { language: 'ar' } }),
}))
vi.mock('@/i18n/useLanguage', () => ({ useLanguage: () => ({ dir: 'rtl', lang: 'ar', language: 'ar' }) }))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))
vi.mock('@/components/public/PublicCatalogHero', () => ({ default: () => null }))
vi.mock('@/pages/Workshops/WorkshopListCard', () => ({ default: ({ workshop }: { workshop: PublicWorkshop }) => <article data-testid="card">{workshop.title}</article> }))

const fetchPage = workshopsApi.fetchPublicWorkshopsPage as unknown as ReturnType<typeof vi.fn>

function ws(id: number, over: Partial<PublicWorkshop>): PublicWorkshop {
  return {
    id, title: `w${id}`, slug: `w${id}`, description: null, short_description: null, status: 'published', start_date: '2026-12-01', start_time: '18:00',
    end_date: null, end_time: null, location_type: 'online', meeting_link: null, join_url: null, registration_open: true, is_online: true,
    instructor_name: 'أ. عاصم', instructor_avatar: null, course_id: id, course_slug: `w${id}`, course_title: null, program_type: 'one_session',
    price: 0, is_free: true, seats_total: null, seats_remaining: null, duration_hours: null, certificate_name: null, cover_image: null,
    external_registration_url: null, is_ended: false, computed_status: 'published', ...over,
  }
}

const past = (id: number, date: string, over: Partial<PublicWorkshop> = {}) => ws(id, { start_date: date, is_ended: true, computed_status: 'ended', ...over })

function renderPage(rows: PublicWorkshop[]) {
  fetchPage.mockResolvedValue({ ok: true, workshops: rows })
  return render(
    <MemoryRouter>
      <WorkshopsPage />
    </MemoryRouter>,
  )
}

const titles = () => screen.getAllByTestId('card').map((c) => c.textContent)

beforeEach(() => {
  fetchPage.mockReset()
  // a fixed «today» before the rows' dates (1 Dec 2026 onward): the rows are read on the clock, an old is_ended:false keeps nothing open
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-30T12:00:00Z'))
})
afterEach(() => vi.useRealTimers())

describe('WorkshopsPage filters', () => {
  it('orders upcoming first (nearest date) then past (most recent), with counts on the timing tabs', async () => {
    renderPage([past(1, '2026-10-01'), ws(2, { start_date: '2026-12-20' }), past(3, '2026-11-15'), ws(4, { start_date: '2026-12-10' })])

    await waitFor(() => expect(titles()).toEqual(['w4', 'w2', 'w3', 'w1']))
    expect(within(screen.getByTestId('workshops-timing-all')).getByText('4')).toBeInTheDocument()
    expect(within(screen.getByTestId('workshops-timing-upcoming')).getByText('2')).toBeInTheDocument()
    expect(within(screen.getByTestId('workshops-timing-past')).getByText('2')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('workshops-timing-upcoming'))
    expect(titles()).toEqual(['w4', 'w2'])
    fireEvent.click(screen.getByTestId('workshops-timing-past'))
    expect(titles()).toEqual(['w3', 'w1'])
  })

  it('hides mode and price when every workshop is online and free, and shows the instructor list with counts', async () => {
    renderPage([ws(1, {}), ws(2, {}), ws(3, { instructor_name: 'د. رانيا' })])
    await waitFor(() => expect(titles()).toHaveLength(3))

    expect(screen.queryByTestId('workshops-mode')).toBeNull()
    expect(screen.queryByTestId('workshops-price')).toBeNull()
    const instructor = screen.getByTestId('workshops-instructor') as HTMLSelectElement
    expect([...instructor.options].map((o) => o.textContent)).toEqual(['workshopsPage.filterInstructor', 'أ. عاصم (2)', 'د. رانيا (1)'])

    fireEvent.change(instructor, { target: { value: 'د. رانيا' } })
    expect(titles()).toEqual(['w3'])
    expect(within(screen.getByTestId('workshops-timing-all')).getByText('1')).toBeInTheDocument()
  })

  it('offers mode and price only once the workshops really differ', async () => {
    renderPage([ws(1, {}), ws(2, { location_type: 'offline', is_online: false, is_free: false, price: 20 })])
    await waitFor(() => expect(titles()).toHaveLength(2))

    fireEvent.change(screen.getByTestId('workshops-mode'), { target: { value: 'offline' } })
    expect(titles()).toEqual(['w2'])
    fireEvent.change(screen.getByTestId('workshops-mode'), { target: { value: 'all' } })
    fireEvent.change(screen.getByTestId('workshops-price'), { target: { value: 'free' } })
    expect(titles()).toEqual(['w1'])
  })

  it('with nothing upcoming, the empty state offers the past workshops instead of a dead end', async () => {
    renderPage([past(1, '2026-10-01')])
    await waitFor(() => expect(titles()).toHaveLength(1))

    fireEvent.click(screen.getByTestId('workshops-timing-upcoming'))
    expect(screen.queryByTestId('card')).toBeNull()
    expect(screen.getByText('workshopsPage.emptyUpcomingTitle')).toBeInTheDocument()
    fireEvent.click(screen.getByText('workshopsPage.showPast'))
    expect(titles()).toEqual(['w1'])
  })

  it('a passed end date counts as past (like the card badge), and the hour is padded before sorting', async () => {
    renderPage([
      ws(1, { start_date: '2099-01-05', start_time: '10:00' }),
      ws(2, { start_date: '2099-01-05', start_time: '9:00' }),
      ws(3, { start_date: '2020-01-01', end_date: '2020-01-01', is_ended: false, computed_status: 'published' }),
    ])
    await waitFor(() => expect(titles()).toEqual(['w2', 'w1', 'w3']))
    expect(within(screen.getByTestId('workshops-timing-past')).getByText('1')).toBeInTheDocument()
    expect(screen.getByTestId('workshops-timing-all')).toHaveAttribute('aria-pressed', 'true')
  })

  it('an empty upcoming list under another filter says «no match» and offers to clear, not «no upcoming»', async () => {
    renderPage([past(1, '2026-10-01'), ws(2, { instructor_name: 'د. رانيا', start_date: '2099-01-01' })])
    await waitFor(() => expect(titles()).toHaveLength(2))

    fireEvent.change(screen.getByTestId('workshops-instructor'), { target: { value: 'أ. عاصم' } })
    fireEvent.click(screen.getByTestId('workshops-timing-upcoming'))
    expect(screen.getByText('workshopsPage.emptyFilteredTitle')).toBeInTheDocument()
    expect(screen.queryByText('workshopsPage.showPast')).toBeNull()
  })
})
