import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import apiClient from '@/api/axios'
import SessionCard from '@/components/lms/SessionCard'
import UnitsTab from '@/pages/lms/student/learn-tabs/UnitsTab'
import StudentSessionDetailPage from '@/pages/lms/student/StudentSessionDetailPage'
import CalendarEventCard from '@/components/enterprise/CalendarEventCard'
import CalendarGridEventChip from '@/components/calendar/CalendarGridEventChip'
import { mapLearnSessionToLms, normalizeStudentCourseLearn } from '@/api/courseLearnApi'
import { buildLocalIcsBlob, fetchCalendarEvents } from '@/api/calendarApi'
import { normalizeLmsSessionEvent } from '@/api/placementApi'
import { getSessionJoinState } from '@/utils/lmsSession'
import { getCalendarProgramHref, getParticipantJoinState } from '@/utils/calendarFormat'
import type { CalendarEventRecord } from '@/types/phase7'

/**
 * Item 1: every participant surface sends the learner to the EMC program page (`join_url`) and never renders or opens the external
 * meeting address; a staff payload that still carries a real `meeting_link` keeps its external link.
 */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn(), info: vi.fn() } }))

const detail = vi.hoisted(() => ({ fetch: vi.fn() }))
vi.mock('@/api/placementApi', async () => {
  const actual = await vi.importActual<typeof import('@/api/placementApi')>('@/api/placementApi')
  return { ...actual, fetchStudentSessionDetail: detail.fetch }
})

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>
const post = apiClient.post as unknown as ReturnType<typeof vi.fn>
const failed = (status: number, data: unknown = {}) => Object.assign(new Error('failed'), { response: { status, data } })

const ZOOM = 'https://zoom.example.com/j/777'
const hrefs = (root: ParentNode) => [...root.querySelectorAll('a')].map((a) => a.getAttribute('href'))
const externalHrefs = (root: ParentNode) => hrefs(root).filter((h) => h && /^https?:\/\//.test(h))

beforeEach(() => {
  get.mockReset()
  post.mockReset()
  detail.fetch.mockReset()
})

function learnPayload(session: Record<string, unknown>, classGroup?: Record<string, unknown>) {
  const now = Date.now()
  return normalizeStudentCourseLearn(
    {
      data: {
        course: { id: 7, title: 'دورة' },
        class_group: classGroup ?? null,
        modules: [],
        sessions: [
          {
            id: 11,
            title: 'لقاء',
            status: 'scheduled',
            type: 'online',
            module_id: null,
            starts_at: new Date(now + 2 * 3_600_000).toISOString(),
            ends_at: new Date(now + 3 * 3_600_000).toISOString(),
            ...session,
          },
        ],
        materials: [],
        assignments: [],
      },
    },
    7,
  )
}

function renderUnits(ctx: ReturnType<typeof learnPayload>) {
  return render(
    <MemoryRouter>
      <UnitsTab ctx={ctx} courseId={7} courseTitle="دورة" totalLessons={0} openModules={new Set()} onToggleModule={() => {}} onSubmitAssignment={() => {}} loading={false} />
    </MemoryRouter>,
  )
}

describe('participant calendar join window', () => {
  const at = (minutesFromNow: number) => new Date(Date.now() + minutesFromNow * 60_000).toISOString()
  const ev = (startMin: number, endMin: number): CalendarEventRecord =>
    ({ id: 'program_1', title: 't', start_at: at(startMin), end_at: at(endMin), can_join: false, join_path: '/programs/x' }) as unknown as CalendarEventRecord

  it('waits until 10 minutes before the start, then offers the program page even though can_join is still false', () => {
    expect(getParticipantJoinState(ev(30, 90))).toBe('waiting')
    expect(getParticipantJoinState(ev(5, 65))).toBe('link')
    expect(getParticipantJoinState(ev(-10, 50))).toBe('link')
    expect(getParticipantJoinState(ev(-120, -60))).toBe('ended')
  })
})

describe('course learn page', () => {
  it('maps join_url to an internal path and drops the external address for a learner', () => {
    const ctx = learnPayload({ join_url: 'https://emc.example.com/programs/ws-1/sessions/S2', meeting_link: ZOOM, meeting_url: ZOOM })
    const lms = mapLearnSessionToLms(ctx.sessions[0], 'دورة')

    expect(lms.join_url).toBe('/programs/ws-1/sessions/S2')
    expect(lms.meeting_link).toBeNull()
    expect(getSessionJoinState(lms, Date.now(), 'انضم للجلسة')).toMatchObject({ kind: 'program_join', to: '/programs/ws-1/sessions/S2' })
  })

  it('renders only the internal link on the session card and no external anchor', () => {
    const ctx = learnPayload({ join_url: '/programs/ws-1', meeting_link: null, meeting_url: null })
    const { container } = renderUnits(ctx)

    expect(hrefs(container)).toContain('/programs/ws-1')
    expect(externalHrefs(container)).toEqual([])
  })

  it('a legacy payload with only a real link still gets the old join state (non-program session)', () => {
    const now = Date.now()
    const ctx = learnPayload({ meeting_link: ZOOM, meeting_url: ZOOM, starts_at: new Date(now - 60_000).toISOString(), ends_at: new Date(now + 3_600_000).toISOString() })
    const lms = mapLearnSessionToLms(ctx.sessions[0], 'دورة')

    expect(lms.join_url).toBeNull()
    expect(getSessionJoinState(lms)).toMatchObject({ kind: 'join', href: ZOOM })
  })

  it('class group: has no EMC join path of its own, so its own meeting link stays openable (a direct entry, not an EMC join attempt)', () => {
    const view = renderUnits(learnPayload({ join_url: '/programs/ws-1' }, { id: 3, name: 'فصل أ', meeting_link: ZOOM }))
    expect(screen.getByText('رابط الفصل')).toBeTruthy()
    expect(externalHrefs(view.container)).toEqual([ZOOM])
    view.unmount()

    const noLink = renderUnits(learnPayload({ join_url: '/programs/ws-1' }, { id: 3, name: 'فصل أ', meeting_link: null }))
    expect(screen.queryByText('رابط الفصل')).toBeNull()
    expect(externalHrefs(noLink.container)).toEqual([])
  })
})

describe('session card fallback', () => {
  it('never opens an external address for a program session when open-link fails for another reason', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const now = Date.now()
    post.mockRejectedValueOnce(failed(500))
    render(
      <MemoryRouter>
        <SessionCard
          session={{
            id: 5, course_name: 'دورة', status: 'live', type: 'online',
            starts_at: new Date(now - 60_000).toISOString(), ends_at: new Date(now + 3_600_000).toISOString(),
            meeting_link: ZOOM, join_url: '/programs/ws-1',
          }}
        />
      </MemoryRouter>,
    )

    await userEvent.click(await screen.findByRole('button', { name: /انضم للجلسة/ }))
    expect(post).toHaveBeenCalled()
    expect(open).not.toHaveBeenCalled()
    open.mockRestore()
  })

  it('still falls back to the direct link for a session that is not part of a program', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const now = Date.now()
    post.mockRejectedValueOnce(failed(500))
    render(
      <MemoryRouter>
        <SessionCard
          session={{ id: 6, course_name: 'دورة', status: 'live', type: 'online', starts_at: new Date(now - 60_000).toISOString(), ends_at: new Date(now + 3_600_000).toISOString(), meeting_link: ZOOM }}
        />
      </MemoryRouter>,
    )

    await userEvent.click(await screen.findByRole('button', { name: /انضم للجلسة/ }))
    expect(open).toHaveBeenCalledWith(ZOOM, '_blank', 'noopener,noreferrer')
    open.mockRestore()
  })
})

describe('student session detail page', () => {
  const base = {
    id: 9, title: 'لقاء', date: '2026-12-20', start_time: '19:00', end_time: '20:00', status: 'scheduled',
    attendance: {}, permissions: {}, allowed_transitions: [],
  }

  it('shows an internal «صفحة الانضمام» link and no external anchor when the payload has join_url', async () => {
    const { container } = await renderDetail({ ...base, meeting: { provider: 'zoom', url: ZOOM, join_allowed: true, join_url: 'https://emc.example.com/programs/ws-1/sessions/S1' } })

    expect(screen.getByRole('link', { name: /صفحة الانضمام/ })).toHaveAttribute('href', '/programs/ws-1/sessions/S1')
    expect(externalHrefs(container)).toEqual([])
  })

  it('shows no join action when there is no join_url, even if a raw url slipped into the payload', async () => {
    const { container } = await renderDetail({ ...base, meeting: { provider: 'zoom', url: ZOOM, join_allowed: true } })

    expect(externalHrefs(container)).toEqual([])
    expect(screen.getByText('رابط الاجتماع غير متاح حالياً')).toBeInTheDocument()
  })

  async function renderDetail(raw: Record<string, unknown>) {
    detail.fetch.mockResolvedValue(normalizeLmsSessionEvent(raw))
    const view = render(
      <MemoryRouter initialEntries={['/s/9']}>
        <Routes>
          <Route path="/s/:sessionId" element={<StudentSessionDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
    await screen.findByText('لقاء')
    return view
  }
})

function calendarRow(extra: Record<string, unknown>) {
  const now = Date.now()
  return {
    id: 'session-1', title: 'ورشة', type: 'workshop', status: 'scheduled',
    start_at: new Date(now - 60_000).toISOString(), end_at: new Date(now + 3_600_000).toISOString(),
    ...extra,
  }
}

async function loadEvent(extra: Record<string, unknown>): Promise<CalendarEventRecord> {
  get.mockResolvedValueOnce({ data: { data: [calendarRow(extra)] } })
  const res = await fetchCalendarEvents()
  return res.events[0]
}

describe('calendar', () => {
  it('routes join_url into join_path and never into meeting_link', async () => {
    const ev = await loadEvent({ join_url: 'https://emc.example.com/programs/ws-1', meeting_link: null })

    expect(ev.join_path).toBe('/programs/ws-1')
    expect(ev.meeting_link).toBeNull()
    expect(ev.program_slug).toBe('ws-1')
    expect(ev.can_join).toBe(true)
  })

  it('an old payload whose join_url is a real external address is still a (staff) meeting link', async () => {
    const ev = await loadEvent({ join_url: ZOOM })

    expect(ev.meeting_link).toBe(ZOOM)
    expect(ev.join_path).toBeNull()
  })

  it('card and grid chip show the internal link for a participant, with no external anchor', async () => {
    const ev = await loadEvent({ join_url: '/programs/ws-1/sessions/S1' })
    const card = render(<MemoryRouter><CalendarEventCard event={ev} /></MemoryRouter>)
    expect(hrefs(card.container)).toContain('/programs/ws-1/sessions/S1')
    expect(externalHrefs(card.container)).toEqual([])
    card.unmount()

    const chip = render(<MemoryRouter><CalendarGridEventChip event={ev} variant="card" /></MemoryRouter>)
    expect(screen.getByRole('link', { name: /صفحة الانضمام/ })).toHaveAttribute('href', '/programs/ws-1/sessions/S1')
    expect(externalHrefs(chip.container)).toEqual([])
  })

  it('mirrors the server: can_join=false before the start shows the 10-minutes text, not a link', async () => {
    const now = Date.now()
    const ev = await loadEvent({ join_url: '/programs/ws-1', can_join: false, start_at: new Date(now + 3_600_000).toISOString(), end_at: new Date(now + 7_200_000).toISOString() })
    const { container } = render(<MemoryRouter><CalendarEventCard event={ev} /></MemoryRouter>)

    expect(screen.getByText('الرابط سيظهر قبل الموعد بـ 10 دقائق')).toBeInTheDocument()
    expect(hrefs(container)).not.toContain('/programs/ws-1')
  })

  it('a staff payload with a real meeting_link still renders the external link', async () => {
    const ev = await loadEvent({ meeting_link: ZOOM })
    const { container } = render(<MemoryRouter><CalendarEventCard event={ev} /></MemoryRouter>)

    expect(externalHrefs(container)).toEqual([ZOOM])
    expect(screen.queryByText('صفحة الانضمام')).toBeNull()
  })

  it('«عرض البرنامج» points at /programs/:slug when the event has a program slug', async () => {
    const ev = await loadEvent({ join_url: '/programs/ws-1/sessions/S1', course: { id: 4, title: 'x', slug: 'course-x' } })

    expect(getCalendarProgramHref(ev, 'student')).toBe('/programs/ws-1')
    expect(getCalendarProgramHref({ ...ev, program_slug: null }, 'student')).toBe('/courses/course-x')
  })

  it('the .ics export writes the absolute EMC page for a participant and never a bare path or an external address', async () => {
    const participant = await loadEvent({ join_url: '/programs/ws-1/sessions/S1' })
    const staff = await loadEvent({ meeting_link: ZOOM })

    const text = async (ev: CalendarEventRecord) => buildLocalIcsBlob([ev]).text()
    expect(await text(participant)).toContain(`URL:${window.location.origin}/programs/ws-1/sessions/S1`)
    expect(await text(participant)).not.toMatch(/URL:\/programs/)
    expect(await text(staff)).toContain(`URL:${ZOOM}`)
  })
})
