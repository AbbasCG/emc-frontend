import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import WorkshopsPage from '@/pages/Workshops'
import CourseCard from '@/pages/Courses/CourseCard'
import * as workshopsApi from '@/api/workshopsApi.public'
import type { PublicWorkshop } from '@/api/workshopsApi.public'
import type { CourseItem } from '@/services/coursesApi'

/** The /workshops tabs, their counts and every card's badge read ONE status (programSchedule) on ONE clock; registration never follows it. */
vi.mock('@/api/workshopsApi.public', async (orig) => ({ ...(await orig<typeof import('@/api/workshopsApi.public')>()), fetchPublicWorkshopsPage: vi.fn() }))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'ar' } }),
}))
vi.mock('@/i18n/useLanguage', () => ({ useLanguage: () => ({ dir: 'rtl', lang: 'ar', language: 'ar' }) }))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))
vi.mock('@/components/public/PublicCatalogHero', () => ({ default: () => null }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: false, user: null }) }))

const fetchPage = workshopsApi.fetchPublicWorkshopsPage as unknown as ReturnType<typeof vi.fn>

/** A workshop as the server sends it now (Amsterdam 17 Dec 2026 = UTC+1). */
function ws(id: number, startsAt: string | null, endsAt: string | null, over: Partial<PublicWorkshop> = {}): PublicWorkshop {
  return {
    id, title: `w${id}`, slug: `w${id}`, description: null, short_description: null, status: 'published', start_date: null, start_time: null,
    end_date: null, end_time: null, location_type: 'online', meeting_link: null, join_url: null, registration_open: true, is_online: true,
    instructor_name: null, instructor_avatar: null, course_id: id, course_slug: `w${id}`, course_title: null, program_type: 'one_session',
    price: 0, is_free: true, seats_total: null, seats_remaining: null, duration_hours: null, certificate_name: null, cover_image: null,
    external_registration_url: null, is_ended: false, computed_status: 'published',
    schedule_status: startsAt ? 'upcoming' : 'unscheduled',
    schedule_starts_at: startsAt,
    schedule_ends_at: endsAt,
    next_meeting_starts_at: startsAt,
    next_meeting_ends_at: endsAt,
    schedule_time_known: true,
    ...over,
  }
}

const badgeOf = (title: string) => {
  const card = screen.getByText(title).closest('article') as HTMLElement
  return within(card).getByTestId('workshop-schedule-badge')
}

const count = (tab: string) => within(screen.getByTestId(`workshops-timing-${tab}`)).getByText(/^\d+$/).textContent

describe('WorkshopsPage: tab counts, order and card badges agree, and flip on time', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date('2026-12-17T17:59:00Z')) // 18:59 Amsterdam
  })
  afterEach(() => {
    vi.useRealTimers()
    fetchPage.mockReset()
  })

  it('«فيتامين د» 19:00–21:00 is upcoming at 18:59, live at 19:00 and ended at 21:00 — badge and tabs together', async () => {
    fetchPage.mockResolvedValue({
      ok: true,
      workshops: [
        ws(98, '2026-12-17T18:00:00Z', '2026-12-17T20:00:00Z', { title: 'فيتامين د' }),
        ws(2, '2026-12-01T18:00:00Z', '2026-12-01T20:00:00Z', { schedule_status: 'ended', is_ended: true, registration_open: false }),
        ws(3, '2026-12-20T09:00:00Z', '2026-12-20T10:00:00Z'),
        ws(4, null, null),
      ],
    })
    render(
      <MemoryRouter>
        <WorkshopsPage />
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByText('فيتامين د')).toBeInTheDocument())
    expect(badgeOf('فيتامين د')).toHaveAttribute('data-status', 'upcoming')
    expect([count('all'), count('upcoming'), count('past')]).toEqual(['4', '2', '1'])
    // «الكل»: upcoming nearest (today 19:00, then the 20th), ended, no date
    expect(screen.getAllByRole('article').map((a) => within(a).getByRole('heading').textContent)).toEqual(['فيتامين د', 'w3', 'w2', 'w4'])

    // 19:00 Amsterdam: the page's clock ticks (30 s), nothing reloads
    act(() => {
      vi.setSystemTime(new Date('2026-12-17T18:00:00Z'))
      vi.advanceTimersByTime(30_000)
    })
    expect(badgeOf('فيتامين د')).toHaveAttribute('data-status', 'live')
    expect([count('upcoming'), count('past')]).toEqual(['2', '1'])
    // the registration follows registration_open, not the badge: still open while it runs
    expect(within(screen.getByText('فيتامين د').closest('article') as HTMLElement).getByText('workshopsPage.card.register')).toBeInTheDocument()

    // 21:00 Amsterdam
    act(() => {
      vi.setSystemTime(new Date('2026-12-17T20:00:00Z'))
      vi.advanceTimersByTime(30_000)
    })
    expect(badgeOf('فيتامين د')).toHaveAttribute('data-status', 'ended')
    expect(badgeOf('w2')).toHaveAttribute('data-status', 'ended')
    expect([count('all'), count('upcoming'), count('past')]).toEqual(['4', '1', '2'])
    // every badge agrees with the tab counts
    const statuses = screen.getAllByTestId('workshop-schedule-badge').map((b) => b.getAttribute('data-status'))
    expect(statuses.filter((s) => s === 'ended')).toHaveLength(2)
    expect(statuses.filter((s) => s === 'upcoming' || s === 'live')).toHaveLength(1)
  })
})

function course(over: Partial<CourseItem> = {}): CourseItem {
  return {
    id: 1, title: 'دورة', slug: 'dawra', description: '', short_description: '', category_key: 'general', category_label: 'عام', track_name: null,
    department_name: null, level: 'beginner', level_label_ar: 'مبتدئ', price: 0, original_price: null, is_free: true, duration_weeks: 4,
    duration_label: '4 أسابيع', sessions_count: 4, trainer: { name: 'م', avatar: null }, enrolled_count: 0, registrations_count: 0,
    effective_enrollment_count: 0, seats_count: null, thumbnail: null, cover_placeholder: '', catalog_type: 'course', catalog_type_label_ar: null,
    status: 'active', status_label_ar: null, delivery_key: 'online', delivery_label_ar: 'عن بُعد', tags: [], start_date: null, start_time: null,
    language: null, program_kind_raw: null, is_ended: false, ...over,
  }
}

const renderCard = (c: CourseItem) => render(<MemoryRouter><CourseCard course={c} /></MemoryRouter>)
const registerButton = () => screen.getByRole('button', { name: 'سجل الآن' })

describe('CourseCard: the register button follows the registration fields, not the badge', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-17T10:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  const endedSchedule = { schedule_status: 'ended', schedule_starts_at: '2026-12-01T09:00:00Z', schedule_ends_at: '2026-12-10T10:00:00Z', schedule_time_known: true }

  it('an ended program the server keeps open stays registrable (badge «منتهية», button enabled)', () => {
    renderCard(course({ ...endedSchedule, is_ended: true, registration_open: true }))
    expect(screen.getByTestId('course-card-status')).toHaveTextContent('منتهية')
    expect(registerButton()).toBeEnabled()
  })

  it('an ended program the server closes stays closed', () => {
    renderCard(course({ ...endedSchedule, is_ended: true, registration_open: false }))
    expect(registerButton()).toBeDisabled()
  })

  it('a coming program whose registration the server closed is not registrable, whatever the badge', () => {
    renderCard(course({ schedule_status: 'upcoming', schedule_starts_at: '2026-12-20T09:00:00Z', schedule_ends_at: '2026-12-20T10:00:00Z', registration_open: false }))
    expect(screen.getByTestId('course-card-schedule')).toHaveAttribute('data-status', 'upcoming')
    expect(registerButton()).toBeDisabled()
  })

  it('a running program open for registration shows «جارية الآن» with its next meeting and stays registrable', () => {
    renderCard(
      course({
        schedule_status: 'live',
        schedule_starts_at: '2026-12-10T18:00:00Z',
        schedule_ends_at: '2026-12-24T20:00:00Z',
        next_meeting_starts_at: '2026-12-18T18:00:00Z',
        next_meeting_ends_at: '2026-12-18T20:00:00Z',
        schedule_time_known: true,
        registration_open: true,
      }),
    )
    const line = screen.getByTestId('course-card-schedule')
    expect(line).toHaveAttribute('data-status', 'live')
    expect(line).toHaveTextContent('جارية الآن')
    expect(line).toHaveTextContent('19:00')
    expect(line).toHaveTextContent('بتوقيت هولندا')
    expect(registerButton()).toBeEnabled()
  })

  it('an older API without registration_open: its is_ended word closes it', () => {
    renderCard(course({ is_ended: true, registration_open: null }))
    expect(registerButton()).toBeDisabled()
  })
})
