import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import apiClient from '@/api/axios'
import SessionCard from '@/components/lms/SessionCard'
import EvaluationsSection from '@/components/programs/details/EvaluationsSection'
import { Row as ParticipantRowView } from '@/components/programs/details/ParticipantsSection'
import { fetchStudentRegistrations } from '@/api/studentApi'
import { adminAttendanceAdapter, toAttendanceError, fetchAdminProgramEvaluations, MAX_ATTENDANCE_ROWS_PER_SAVE } from '@/api/programAdminApi'
import { getSessionJoinState } from '@/utils/lmsSession'
import { programJoinPathFromError, toProgramJoinPath } from '@/utils/programJoinPath'
import type { LmsSession } from '@/types/lms'

/**
 * Round 2 of the workshop contract: a one-session workshop is joined from its program page (join_url, USE_PROGRAM_JOIN), the attendance
 * error codes each have their own Arabic message, big sheets are saved in chunks, evaluation comments can be hidden, contact data can be null.
 */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn(), info: vi.fn() } }))

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>
const post = apiClient.post as unknown as ReturnType<typeof vi.fn>
const put = apiClient.put as unknown as ReturnType<typeof vi.fn>
const failed = (status: number, data: unknown = {}) => Object.assign(new Error('failed'), { response: { status, data } })

beforeEach(() => {
  get.mockReset()
  post.mockReset()
  put.mockReset()
})

describe('join_url of a one-session workshop', () => {
  it('turns the program page into an in-app route and refuses anything else', () => {
    expect(toProgramJoinPath('https://emc.example.com/programs/ws-1')).toBe('/programs/ws-1')
    expect(toProgramJoinPath('/programs/ws-1/')).toBe('/programs/ws-1')
    expect(toProgramJoinPath('https://zoom.example.com/j/1')).toBeNull()
    expect(toProgramJoinPath(null)).toBeNull()
  })

  it('reads USE_PROGRAM_JOIN only from a 409', () => {
    expect(programJoinPathFromError(failed(409, { code: 'USE_PROGRAM_JOIN', join_url: 'https://emc.example.com/programs/ws-1' }))).toBe('/programs/ws-1')
    expect(programJoinPathFromError(failed(409, { message: 'cancelled' }))).toBeNull()
    expect(programJoinPathFromError(failed(403, { code: 'USE_PROGRAM_JOIN', join_url: '/programs/ws-1' }))).toBeNull()
  })

  it('keeps the registration row\'s join_url apart from its (null) meeting link', async () => {
    get.mockResolvedValue({
      data: {
        data: [
          { id: 1, course_id: 9, status: 'registered', course: { id: 9, slug: 'ws-1', title: 'ورشة', meeting_link: null, join_url: 'https://emc.example.com/programs/ws-1' } },
          { id: 2, course_id: 10, status: 'registered', course: { id: 10, slug: 'c-1', title: 'دورة', meeting_link: 'https://zoom.example.com/j/2', join_url: null } },
        ],
      },
    })
    const rows = await fetchStudentRegistrations()

    expect(rows[0]).toMatchObject({ meeting_link: null, join_url: '/programs/ws-1' })
    expect(rows[1]).toMatchObject({ meeting_link: 'https://zoom.example.com/j/2', join_url: null })
  })

  it('offers the program page instead of a missing link, and leaves a legacy session with a link alone', () => {
    const base: LmsSession = { id: 1, course_name: 'ورشة', status: 'scheduled', type: 'online', starts_at: '2099-01-01T10:00:00Z', ends_at: '2099-01-01T11:00:00Z' }

    expect(getSessionJoinState({ ...base, join_url: '/programs/ws-1' }, Date.parse('2099-01-01T09:00:00Z'))).toMatchObject({ kind: 'program_join', to: '/programs/ws-1' })
    expect(getSessionJoinState({ ...base, meeting_link: 'https://zoom.example.com/j/2' }, Date.parse('2099-01-01T09:55:00Z'))).toMatchObject({ kind: 'join' })
  })

  it('navigates to the program page when open-link answers 409 USE_PROGRAM_JOIN', async () => {
    const now = Date.now()
    const session: LmsSession = {
      id: 5,
      course_name: 'دورة',
      status: 'live',
      type: 'online',
      starts_at: new Date(now - 60_000).toISOString(),
      ends_at: new Date(now + 3_600_000).toISOString(),
      meeting_link: 'https://zoom.example.com/j/2',
    }
    post.mockRejectedValueOnce(failed(409, { code: 'USE_PROGRAM_JOIN', join_url: 'https://emc.example.com/programs/ws-1' }))
    render(
      <MemoryRouter initialEntries={['/sessions']}>
        <Routes>
          <Route path="/sessions" element={<SessionCard session={session} />} />
          <Route path="/programs/:slug" element={<p data-testid="program-page">program page</p>} />
        </Routes>
      </MemoryRouter>,
    )

    await userEvent.click(await screen.findByRole('button', { name: /انضم للجلسة/ }))
    expect(post).toHaveBeenCalledWith('/student/sessions/5/open-link', {}, expect.anything())
    expect(await screen.findByTestId('program-page')).toBeInTheDocument()
  })
})

describe('attendance error codes', () => {
  it('gives each server code its own message and code', () => {
    expect(toAttendanceError(failed(423, { code: 'ATTENDANCE_LOCKED' }))).toMatchObject({ code: 'ATTENDANCE_LOCKED', message: expect.stringContaining('تم حفظ الحضور مسبقًا') })
    expect(toAttendanceError(failed(423, { code: 'ATTENDANCE_SHEET_APPROVED' }))).toMatchObject({ code: 'LOCKED', message: expect.stringContaining('اعتُمد هذا الكشف') })
    expect(toAttendanceError(failed(422, { code: 'MEETING_NOT_STARTED' }))).toMatchObject({ code: 'MEETING_NOT_STARTED', message: 'لا يمكن اعتماد كشف الحضور قبل بدء اللقاء.' })
    expect(toAttendanceError(failed(422, { code: 'EMPTY_SHEET' }))).toMatchObject({ code: 'EMPTY_SHEET', message: 'لا يمكن اعتماد كشف فارغ للقاء لم يبدأ بعد.' })
    expect(toAttendanceError(failed(422, { code: 'TOO_MANY_ROWS' }))).toMatchObject({ code: 'TOO_MANY_ROWS', message: expect.stringContaining('500') })
    expect(toAttendanceError(failed(403, { attendance_restricted: true }))).toMatchObject({ code: 'WORKSHOP_ATTENDANCE_RESTRICTED' })
    expect(toAttendanceError(failed(423, {}))).toMatchObject({ code: 'LOCKED' })
  })

  it('saves a sheet bigger than the server limit in chunks of that size', async () => {
    const sheet = { data: { data: { occurrence: { id: 11, code: 'A', sequence: 1, starts_at_utc: '2099-01-01T10:00:00Z', ends_at_utc: '2099-01-01T11:00:00Z' }, sheet: { status: 'draft' }, groups: { registered: [1], tried_join: [], confirmed: [] }, rows: [{ user_id: 1, name: 'أحمد', registration_status: 'registered', join_attempt: null, attendance: null }], summary: { registered: 1, tried_join: 0, confirmed: 0 } } } }
    put.mockResolvedValue(sheet)
    const rows = Array.from({ length: MAX_ATTENDANCE_ROWS_PER_SAVE + 1 }, (_, i) => ({ userId: i + 1, status: 'present' as const }))
    await adminAttendanceAdapter(7).save(11, rows)

    expect(put).toHaveBeenCalledTimes(2)
    expect((put.mock.calls[0][1] as { rows: unknown[] }).rows).toHaveLength(MAX_ATTENDANCE_ROWS_PER_SAVE)
    expect((put.mock.calls[1][1] as { rows: unknown[] }).rows).toHaveLength(1)
  })
})

describe('evaluation comments below the anonymity threshold', () => {
  const body = (extra: Record<string, unknown>) => ({
    data: {
      data: {
        invited: 10,
        responses: 2,
        response_rate: 20,
        per_question: [{ key: 'liked', type: 'text', label_ar: 'ما أعجبك؟' }],
        comments: [],
        comments_total: 2,
        comments_hidden: true,
        comments_min_responses: 3,
        ...extra,
      },
    },
  })

  it('keeps the total and the threshold, and says when the comments appear', async () => {
    get.mockResolvedValue(body({}))
    const data = await fetchAdminProgramEvaluations(7)
    expect(data).toMatchObject({ commentsHidden: true, commentsTotal: 2, commentsMinResponses: 3, comments: [] })

    render(<EvaluationsSection courseId={7} />)
    expect(await screen.findByTestId('comments-hidden-liked')).toHaveTextContent('تظهر التعليقات بعد وصول 3 ردود على الأقل')
    expect(screen.getByTestId('comments-hidden-liked')).toHaveTextContent('عدد التعليقات: 2')
  })

  it('shows a day-rounded comment date as a date only', async () => {
    get.mockResolvedValue(body({ responses: 5, comments_hidden: false, comments: [{ key: 'liked', text: 'ممتازة', submitted_at: '2026-12-04T00:00:00Z' }] }))
    render(<EvaluationsSection courseId={7} />)

    expect(await screen.findByText('ممتازة')).toBeInTheDocument()
    expect(screen.getByTestId('comment-date').textContent).toBe('04/12/2026')
    expect(screen.queryByTestId('comments-hidden-liked')).not.toBeInTheDocument()
  })
})

describe('participant contact data withheld by the server', () => {
  it('renders a dash, never the word null', () => {
    render(<ParticipantRowView row={{ userId: 1, name: 'أحمد', email: null, registrationStatus: 'registered', registrationStatusLabel: null, joinAttempt: null, attendance: null }} />)

    expect(screen.getByTestId('participant-email').textContent).toBe('—')
    expect(document.body.textContent).not.toContain('null')
  })
})

