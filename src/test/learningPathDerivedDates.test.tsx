import { beforeAll, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import i18n from '@/i18n'
import LearningPathDetailView from '@/components/public/learning-path-detail/LearningPathDetailView'
import type { LearningPath } from '@/api/learningPathsApi'

beforeAll(async () => {
  await i18n.changeLanguage('ar')
})

/** A path with no dates of its own: the server derived them from its courses (1 Feb 2026 – 30 May 2026, Amsterdam), and it is over. */
function endedPath(over: Partial<LearningPath> = {}): LearningPath {
  return {
    id: 7,
    title: 'مسار البيانات',
    slug: 'data-path',
    short_description: null,
    full_description: null,
    featured_image: null,
    duration: null,
    duration_unit: 'weeks',
    language: null,
    level: null,
    certificate_name: null,
    price: 0,
    discount_price: null,
    status: 'published',
    start_date: null,
    end_date: null,
    is_ended: true,
    computed_status: 'ended',
    schedule_status: 'ended',
    schedule_starts_at: '2026-01-31T23:00:00Z',
    schedule_ends_at: '2026-05-30T21:59:59Z',
    // the span of its courses, not one meeting: never shown as a «next meeting»
    next_meeting_starts_at: '2026-01-31T23:00:00Z',
    next_meeting_ends_at: '2026-05-30T21:59:59Z',
    schedule_time_known: true,
    is_featured: false,
    enrollment_open: false,
    learning_outcomes: [],
    requirements: [],
    courses_count: 2,
    students_count: 0,
    instructor: null,
    instructor_id: null,
    created_at: '2025-12-01T00:00:00Z',
    updated_at: '2025-12-01T00:00:00Z',
    ...over,
  }
}

function renderView(path: LearningPath) {
  return render(
    <MemoryRouter>
      <LearningPathDetailView path={path} renderEnrollAction={(_idle, closed) => <button type="button" disabled>{closed}</button>} />
    </MemoryRouter>,
  )
}

describe('LearningPathDetailView — dates derived from its courses', () => {
  it('an ended path with null raw dates shows the derived range and no «not set» text', () => {
    renderView(endedPath())
    const line = screen.getByTestId('program-schedule-line')
    expect(line).toHaveTextContent('من 1 فبراير 2026 إلى 30 مايو 2026')
    expect(document.body).not.toHaveTextContent('الموعد لم يُحدد')
    expect(document.body).not.toHaveTextContent('اللقاء القادم')
    // the journey reads that it started, not that it will start
    expect(document.body).toHaveTextContent('بدأ المسار 1 فبراير 2026')
    expect(document.body).not.toHaveTextContent('يبدأ المسار 1 فبراير 2026')
  })

  it('its own dates win over the derived ones', () => {
    renderView(endedPath({ start_date: '2026-02-10', end_date: '2026-04-20' }))
    expect(screen.getByTestId('program-schedule-line')).toHaveTextContent('من 10 فبراير 2026 إلى 20 أبريل 2026')
  })

  it('no dates of its own and none derived: no date line', () => {
    renderView(endedPath({ schedule_status: 'unscheduled', schedule_starts_at: null, schedule_ends_at: null, is_ended: false, computed_status: 'published' }))
    expect(screen.queryByTestId('program-schedule-line')).not.toBeInTheDocument()
  })
})
