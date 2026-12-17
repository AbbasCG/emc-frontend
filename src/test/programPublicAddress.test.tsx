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
// a visitor by default (the public page's join panel stays hidden); one test signs in
const session = vi.hoisted(() => ({ user: null as { id: number; name: string } | null }))
vi.mock('@/contexts/AuthContext', () => {
  const auth = () => ({ user: session.user, isAuthenticated: Boolean(session.user), isLoading: false })

  return { useAuth: auth, useOptionalAuth: () => (session.user ? auth() : null) }
})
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

beforeEach(() => {
  get.mockReset()
  session.user = null
})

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

describe('CourseDetails: «انضم الآن» below the hero', () => {
  const sharePayload = {
    success: true,
    data: {
      program: { id: 7, slug: 'orsh-alaksl', kind: 'workshop', title: 'برنامج', cover_url: null, excerpt: null, instructor_name: null, is_free: true, price: 0, currency: 'EUR' },
      occurrences: [],
      focus_code: null,
      viewer: { authenticated: true, timezone: 'Asia/Riyadh', registration_status: 'registered', needs_timezone: false },
      action: { type: 'join', label_ar: 'انضم', reason_ar: null, href: null, opens_at: null },
      registration: { is_open: true, seats_left: null },
      links: { share_url: 'https://emc.test/programs/orsh-alaksl', session_url: null },
    },
  }

  it('a registered participant: the panel sits right below the hero; the page only reads the share, never joins', async () => {
    session.user = { id: 9, name: 'مشارك' }
    get.mockImplementation((url: string) => Promise.resolve({ data: url === '/programs/orsh-alaksl/share' ? sharePayload : program('orsh-alaksl', { program_type: 'one_session' }) }))
    renderAt('/workshops/orsh-alaksl?via=ig12')

    const panel = await screen.findByTestId('public-join-panel')
    const hero = screen.getAllByRole('heading', { level: 1 })[0]
    expect(hero.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(hero.closest('section, header')?.contains(panel)).toBe(false)
    expect(get.mock.calls.filter(([u]) => u === '/programs/orsh-alaksl/share')).toHaveLength(1)
    const posts = (api.post as unknown as ReturnType<typeof vi.fn>).mock.calls.map(([u]) => String(u))
    expect(posts.filter((u) => u.endsWith('/join'))).toEqual([])
    // the ?via= claim of the page is untouched (it is the registration's source, not the join's)
    expect(posts).toContain('/marketing/source-claims')
  })

  it('a visitor: no panel and no share read', async () => {
    get.mockResolvedValue({ data: program('orsh-alaksl', { program_type: 'one_session' }) })
    renderAt('/workshops/orsh-alaksl')
    await waitFor(() => expect(get).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 30))
    expect(screen.queryByTestId('public-join-panel')).toBeNull()
    expect(get.mock.calls.some(([u]) => String(u).endsWith('/share'))).toBe(false)
  })
})
