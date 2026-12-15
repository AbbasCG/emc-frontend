import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import CourseDetails from '@/pages/CourseDetails'
import api from '@/api/axios'

/**
 * The address of a program says what it is: `/workshops/{slug}` for a workshop, `/courses/{slug}` for a course. The program page moves
 * a visitor who came through the other section (or an old slug) there, once, keeping the query and the hash.
 */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, isAuthenticated: false }) }))
vi.mock('@/i18n/useLanguage', () => ({ useLanguage: () => ({ dir: 'rtl', lang: 'ar', language: 'ar' }) }))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))
vi.mock('@/api/studentApi', () => ({ fetchStudentRegistrations: vi.fn().mockResolvedValue([]) }))
vi.mock('@/api/coursesApi.public', () => ({ fetchCoursesFromApi: vi.fn().mockResolvedValue([]) }))

const get = api.get as unknown as ReturnType<typeof vi.fn>

function Where() {
  const l = useLocation()

  return <output data-testid="where">{`${l.pathname}${l.search}${l.hash}`}</output>
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/courses/:slug" element={<><Where /><CourseDetails /></>} />
        <Route path="/workshops/:slug" element={<><Where /><CourseDetails /></>} />
      </Routes>
    </MemoryRouter>,
  )
}

function program(slug: string, over: Record<string, unknown> = {}) {
  return {
    data: {
      id: 7, slug, title: 'برنامج', description: 'وصف', short_description: 'نبذة', status: 'published', type: 'free', price: 0,
      registration_open: true, ...over,
    },
  }
}

beforeEach(() => get.mockReset())

describe('CourseDetails: the address of its kind', () => {
  it('a workshop reached through /courses moves to /workshops, keeping ?src=wa and #enroll', async () => {
    get.mockResolvedValue({ data: program('orsh-alaksl', { program_type: 'one_session', session_format: 'workshop_single_session' }) })
    renderAt('/courses/orsh-alaksl?src=wa#enroll')

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/workshops/orsh-alaksl?src=wa#enroll'))
  })

  it('an old (Arabic) slug of a workshop moves to its Latin slug under /workshops', async () => {
    get.mockResolvedValue({ data: program('orsh-alaksl', { program_type: 'one_session' }) })
    renderAt(`/workshops/${encodeURIComponent('ورشة-الإكسل')}`)

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/workshops/orsh-alaksl'))
  })

  it('a course reached through /workshops moves to /courses', async () => {
    get.mockResolvedValue({ data: program('altsoyk-alrkmy', { program_type: 'course', session_format: 'online' }) })
    renderAt('/workshops/altsoyk-alrkmy?payment=cancelled')

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/courses/altsoyk-alrkmy?payment=cancelled'))
  })

  it('stays where it is when the address is already right', async () => {
    get.mockResolvedValue({ data: program('orsh-alaksl', { program_type: 'one_session' }) })
    renderAt('/workshops/orsh-alaksl')
    await waitFor(() => expect(get).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 30))
    expect(screen.getByTestId('where')).toHaveTextContent('/workshops/orsh-alaksl')
    expect(get).toHaveBeenCalledTimes(1)
  })
})

describe('CourseDetails: where a registration from this page came from', () => {
  it('?src=wa on the final address is remembered as whatsapp for this program', async () => {
    sessionStorage.clear()
    get.mockResolvedValue({ data: program('orsh-alaksl', { program_type: 'one_session' }) })
    renderAt('/workshops/orsh-alaksl?src=wa')

    await waitFor(() => expect(sessionStorage.getItem('emc:registration-source:7')).toBe('whatsapp'))
  })

  it('browsing to the page from the catalog (the tab was opened elsewhere) records nothing', async () => {
    sessionStorage.clear()
    get.mockResolvedValue({ data: program('orsh-alaksl', { program_type: 'one_session' }) })
    renderAt('/workshops/orsh-alaksl')
    await waitFor(() => expect(get).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 30))
    expect(sessionStorage.getItem('emc:registration-source:7')).toBeNull()
  })
})

describe('one function builds the public address of a program everywhere', () => {
  it('the server section wins; else the type columns; else /courses', async () => {
    const { programPublicPath } = await import('@/utils/programLinks')
    expect(programPublicPath({ slug: 'orsh-alaksl', public_section: 'workshops' })).toBe('/workshops/orsh-alaksl')
    expect(programPublicPath({ slug: 'english-a1', public_section: 'courses', program_type: 'one_session' })).toBe('/courses/english-a1')
    expect(programPublicPath({ slug: 'orsh-alaksl', program_type: 'one_session' })).toBe('/workshops/orsh-alaksl')
    expect(programPublicPath({ slug: 'english-a1' })).toBe('/courses/english-a1')
    expect(programPublicPath({ slug: 'orsh-alaksl', public_section: 'workshops' }, { hash: 'enroll' })).toBe('/workshops/orsh-alaksl#enroll')
    expect(programPublicPath({ slug: 'english-a1', public_section: 'courses' }, { query: 'enrolled=1' })).toBe('/courses/english-a1?enrolled=1')
    expect(programPublicPath({ slug: '', public_section: 'workshops' })).toBe('/workshops')
  })
})

describe('CourseDetails: an unconfirmed schedule on the public page (the preview note never leaks here)', () => {
  /** «الموعد لم يُحدد بعد», or its key (the Arabic bundle is not loaded in this file). */
  const NOT_SET = /الموعد لم يُحدد بعد|courseDetailsPage\.scheduleLine\.unset/

  it('the line under the title and the schedule card both say «not set», with no date-only note', async () => {
    get.mockResolvedValue({
      data: program('altsoyk-alrkmy', {
        program_type: 'course',
        start_date: '2027-01-12',
        public_schedule: { confirmed: false, timezone: 'Europe/Amsterdam', meetings_count: 0, first: null, last: null, next: null },
      }),
    })
    renderAt('/courses/altsoyk-alrkmy')

    const line = await screen.findByTestId('program-schedule-line')
    expect(line).toHaveAttribute('data-state', 'unset')
    expect(line).toHaveTextContent(NOT_SET)
    expect(screen.getByTestId('schedule-when')).toHaveTextContent(NOT_SET)
    expect(document.body.textContent).not.toContain('يُعلن الوقت لاحقًا')
  })
})
