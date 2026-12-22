import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import InstructorDetail from '@/pages/InstructorDetail'
import * as api from '@/api/instructorsApi'
import type { InstructorPublic } from '@/api/instructorsApi'

/**
 * /instructors/:slug: the English badge in the hero (from is_english_instructor only), دورة / ورشة / مسار tiles (a workshops-only
 * instructor still shows numbers), the programs grouped «الدورات» / «الورش» by kind (else public_section) with their public links,
 * per-section empty text and a CTA matching the section.
 */
vi.mock('@/api/instructorsApi', async (orig) => ({
  ...(await orig<typeof import('@/api/instructorsApi')>()),
  fetchInstructor: vi.fn(),
}))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))

const fetchOne = vi.mocked(api.fetchInstructor)

function mount() {
  return render(
    <MemoryRouter initialEntries={['/instructors/john']}>
      <Routes>
        <Route path="/instructors/:slug" element={<InstructorDetail />} />
      </Routes>
    </MemoryRouter>,
  )
}

const base: InstructorPublic = { id: 2, name: 'John English', slug: 'john', title: 'IELTS coach', specialization: 'IELTS coach' }

beforeEach(() => fetchOne.mockReset())

describe('instructor detail', () => {
  it('groups programs by kind with their public links and shows the English badge', async () => {
    fetchOne.mockResolvedValue({
      ...base,
      is_english_instructor: true,
      courses_count: 1,
      workshops_count: 2,
      learning_paths_count: 0,
      courses: [
        { id: 10, slug: 'ielts-prep', title: 'IELTS Prep', kind: 'course', public_section: 'courses' },
        { id: 11, slug: 'speaking-night', title: 'Speaking Night', kind: 'workshop', public_section: 'workshops' },
        // no kind: falls back to public_section
        { id: 12, slug: 'grammar-hour', title: 'Grammar Hour', public_section: 'workshops' },
      ],
    })
    mount()
    expect(await screen.findByRole('heading', { level: 1, name: 'John English' })).toBeInTheDocument()
    expect(screen.getByText('مدرب المعهد الإنجليزي')).toBeInTheDocument()

    const courses = screen.getByTestId('programs-course')
    const workshops = screen.getByTestId('programs-workshop')
    expect(within(courses).getByRole('link', { name: /IELTS Prep/ })).toHaveAttribute('href', '/courses/ielts-prep')
    expect(within(workshops).getByRole('link', { name: /Speaking Night/ })).toHaveAttribute('href', '/workshops/speaking-night')
    expect(within(workshops).getByRole('link', { name: /Grammar Hour/ })).toHaveAttribute('href', '/workshops/grammar-hour')
    expect(within(courses).queryByText('Speaking Night')).not.toBeInTheDocument()

    expect(screen.getByTestId('tile-courses')).toHaveTextContent('1')
    expect(screen.getByTestId('tile-workshops')).toHaveTextContent('2')
    expect(screen.queryByTestId('tile-paths')).not.toBeInTheDocument()
    expect(screen.getByTestId('instructor-stats').className).toContain('grid-cols-2')
    expect(screen.getByText('ورشة', { selector: 'p' })).toHaveClass('text-slate-600')
    // workshops outnumber courses: the CTA goes to /workshops
    expect(screen.getByTestId('instructor-cta')).toHaveAttribute('href', '/workshops')
  })

  it('shows per-section empty text, no English badge when not English, and the tiles of a workshops-only instructor', async () => {
    fetchOne.mockResolvedValue({
      ...base,
      title: null,
      specialization: 'المعهد الانجليزي',
      is_english_instructor: false,
      courses_count: 0,
      workshops_count: 1,
      courses: [{ id: 11, slug: 'speaking-night', title: 'Speaking Night', kind: 'workshop' }],
    })
    mount()
    await screen.findByRole('heading', { level: 1, name: 'John English' })
    expect(screen.queryByText('مدرب المعهد الإنجليزي')).not.toBeInTheDocument()
    expect(screen.queryByText('المعهد الانجليزي')).not.toBeInTheDocument()
    // the empty «الدورات» hides while «الورش» has items
    expect(screen.queryByTestId('programs-course')).not.toBeInTheDocument()
    expect(screen.getByTestId('programs-workshop')).toBeInTheDocument()
    expect(screen.getByTestId('tile-workshops')).toHaveTextContent('1')
    expect(screen.queryByTestId('tile-courses')).not.toBeInTheDocument()
    // one tile: one column
    expect(screen.getByTestId('instructor-stats').className).toContain('grid-cols-1')
  })

  it('sends the CTA to /courses and counts from the lists when the server sends no counts', async () => {
    fetchOne.mockResolvedValue({
      ...base,
      is_english_instructor: false,
      courses: [{ id: 10, slug: 'ielts-prep', title: 'IELTS Prep', kind: 'course' }],
    })
    mount()
    await screen.findByRole('heading', { level: 1, name: 'John English' })
    expect(screen.getByTestId('tile-courses')).toHaveTextContent('1')
    expect(screen.queryByTestId('programs-workshop')).not.toBeInTheDocument()
    expect(screen.getByTestId('instructor-cta')).toHaveAttribute('href', '/courses')
  })

  it('with no programs at all both sections show their empty text', async () => {
    fetchOne.mockResolvedValue({ ...base, is_english_instructor: false, courses: [], courses_count: 0, workshops_count: 0 })
    mount()
    await screen.findByRole('heading', { level: 1, name: 'John English' })
    expect(within(screen.getByTestId('programs-course')).getByText('لا توجد دورات منشورة حالياً لهذا المدرب.')).toBeInTheDocument()
    expect(within(screen.getByTestId('programs-workshop')).getByText('لا توجد ورش منشورة حالياً لهذا المدرب.')).toBeInTheDocument()
    expect(screen.queryByTestId('instructor-stats')).not.toBeInTheDocument()
  })

  it('groups and links a program by the same rule (kind wins over a contradicting public_section)', async () => {
    fetchOne.mockResolvedValue({
      ...base,
      is_english_instructor: false,
      courses: [{ id: 13, slug: 'mixed', title: 'Mixed', kind: 'workshop', public_section: 'courses' }],
    })
    mount()
    await screen.findByRole('heading', { level: 1, name: 'John English' })
    expect(within(screen.getByTestId('programs-workshop')).getByRole('link', { name: /Mixed/ })).toHaveAttribute('href', '/workshops/mixed')
  })

  it('the current dev backend (public_section only, no kind, no flag): one «البرامج» list and no split tiles', async () => {
    fetchOne.mockResolvedValue({
      ...base,
      courses_count: 2,
      workshops_count: 1,
      courses: [
        { id: 10, slug: 'ielts-prep', title: 'IELTS Prep', public_section: 'courses' },
        { id: 11, slug: 'speaking-night', title: 'Speaking Night', public_section: 'workshops' },
      ],
    })
    mount()
    await screen.findByRole('heading', { level: 1, name: 'John English' })
    expect(screen.getByTestId('tile-courses')).toHaveTextContent('2')
    expect(screen.getByTestId('tile-courses')).toHaveTextContent('برنامج')
    expect(screen.queryByTestId('tile-workshops')).not.toBeInTheDocument()
    const list = screen.getByTestId('programs-program')
    expect(within(list).getByText('IELTS Prep')).toBeInTheDocument()
    expect(within(list).getByText('Speaking Night')).toBeInTheDocument()
    expect(screen.queryByTestId('programs-course')).not.toBeInTheDocument()
    expect(screen.queryByTestId('programs-workshop')).not.toBeInTheDocument()
  })

  it('an older server (no kind, no flag): one «البرامج» list and no separate workshops count', async () => {
    fetchOne.mockResolvedValue({
      ...base,
      // the old courses_count included the workshops
      courses_count: 3,
      workshops_count: 2,
      courses: [
        { id: 10, slug: 'ielts-prep', title: 'IELTS Prep' },
        { id: 11, slug: 'speaking-night', title: 'Speaking Night' },
      ],
    })
    mount()
    await screen.findByRole('heading', { level: 1, name: 'John English' })
    expect(screen.getByTestId('tile-courses')).toHaveTextContent('3')
    expect(screen.getByTestId('tile-courses')).toHaveTextContent('برنامج')
    expect(screen.queryByTestId('tile-workshops')).not.toBeInTheDocument()
    expect(within(screen.getByTestId('programs-program')).getByRole('link', { name: /Speaking Night/ })).toBeInTheDocument()
    expect(screen.queryByTestId('programs-workshop')).not.toBeInTheDocument()
  })
})
