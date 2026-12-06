import { beforeEach, describe, expect, it, vi } from 'vitest'
import apiClient from '@/api/axios'
import {
  adminAttendanceAdapter,
  fetchAdminProgramNotifications,
  fetchAdminProgramParticipants,
  instructorAttendanceAdapter,
  isWorkshopAttendanceRestricted,
  meetingShareUrl,
  normalizeAttendanceSheet,
  normalizeOverview,
  ratePercent,
  toAttendanceError,
} from '@/api/programAdminApi'

vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>
const put = apiClient.put as unknown as ReturnType<typeof vi.fn>
const post = apiClient.post as unknown as ReturnType<typeof vi.fn>

const failed = (status: number, data: unknown = {}) => Object.assign(new Error('failed'), { response: { status, data } })

beforeEach(() => {
  get.mockReset()
  put.mockReset()
  post.mockReset()
})

describe('response rate', () => {
  it('is derived from the counts whenever anyone was invited', () => {
    expect(ratePercent(12, 7, 0.9)).toBe(58.3)
    expect(ratePercent(4, 4, 1)).toBe(100)
    expect(ratePercent(0, 0, null)).toBeNull()
  })

  it('falls back to the server figure only when nobody is counted, reading a 0..1 fraction or a 0..100 number', () => {
    expect(ratePercent(0, 0, 0.25)).toBe(25)
    expect(ratePercent(0, 0, 40)).toBe(40)
  })
})

describe('overview normalizer', () => {
  it('never exposes a meeting link and reads occurrences with counts and sheet status', () => {
    const o = normalizeOverview({
      data: {
        program: { id: 1, slug: 's', kind: 'course', title: 'T', status: 'published', registration_open: true, meeting_link: 'https://zoom.example.com/j/1' },
        schedule: { occurrences: [{ id: 5, code: 'C1', sequence: 2, starts_at_utc: '2026-12-20T17:30:00Z', ends_at_utc: '2026-12-20T19:00:00Z', counts: { registered: 4, tried_join: 3, confirmed: 2 }, sheet_status: 'approved', join_url: 'https://zoom.example.com/j/9' }] },
        share: { program_url: 'https://emc.test/programs/s' },
        counts: { registered: 4 },
      },
    })

    expect(o.program.kind).toBe('course')
    expect(o.schedule.occurrences[0]).toMatchObject({ id: 5, counts: { registered: 4, triedJoin: 3, confirmed: 2 }, sheetStatus: 'approved' })
    expect(JSON.stringify(o)).not.toMatch(/zoom/)
  })

  it('builds each meeting address from the program address, ignoring any server-provided meeting url', () => {
    expect(meetingShareUrl('https://emc.test/programs/s/', 'AB12CD')).toBe('https://emc.test/programs/s/sessions/AB12CD')
    expect(meetingShareUrl(null, 'AB12CD')).toBeNull()
  })
})

describe('attendance sheet normalizer', () => {
  it('derives the three groups from the rows when the server sends none, and uses the server groups when it does', () => {
    const rows = [
      { user_id: 1, name: 'أ', join_attempt: { count: 2 }, attendance: { status: 'present' } },
      { user_id: 2, name: 'ب', join_attempt: null, attendance: { status: 'absent' } },
      { user_id: 3, name: 'ج', join_attempt: null, attendance: { status: 'late' } },
    ]
    const derived = normalizeAttendanceSheet({ data: { rows } })
    expect(derived.groups).toEqual({ registered: [1, 2, 3], triedJoin: [1], confirmed: [1, 3] })
    expect(derived.summary).toMatchObject({ registered: 3, triedJoin: 1, confirmed: 2 })

    const server = normalizeAttendanceSheet({ data: { rows, groups: { registered: [1, 2], tried_join: [{ user_id: 2 }], confirmed: [] } } })
    expect(server.groups).toEqual({ registered: [1, 2], triedJoin: [2], confirmed: [] })
  })
})

describe('attendance errors', () => {
  it('tells a workshop refusal from a course refusal, a lock and a validation error', () => {
    expect(toAttendanceError(failed(403, { code: 'WORKSHOP_ATTENDANCE_RESTRICTED' })).code).toBe('WORKSHOP_ATTENDANCE_RESTRICTED')
    expect(toAttendanceError(failed(403, { data: { code: 'WORKSHOP_ATTENDANCE_RESTRICTED' } })).code).toBe('WORKSHOP_ATTENDANCE_RESTRICTED')
    expect(toAttendanceError(failed(403)).code).toBe('FORBIDDEN')
    expect(toAttendanceError(failed(423)).code).toBe('LOCKED')
    expect(toAttendanceError(failed(422, { errors: { rows: ['عدد الصفوف غير صالح'] } })).message).toBe('عدد الصفوف غير صالح')
    // a refused row status is INVALID_STATUS, in this client's own words
    expect(toAttendanceError(failed(422, { errors: { 'rows.0.status': ['حالة غير صالحة'] } }))).toMatchObject({ code: 'INVALID_STATUS', message: expect.stringContaining('«حاضر» أو «غائب»') })
    expect(toAttendanceError(new Error('offline')).code).toBe('OTHER')
    expect(isWorkshopAttendanceRestricted(failed(403, { code: 'WORKSHOP_ATTENDANCE_RESTRICTED' }))).toBe(true)
    expect(isWorkshopAttendanceRestricted(failed(500, { code: 'WORKSHOP_ATTENDANCE_RESTRICTED' }))).toBe(false)
  })
})

describe('attendance adapters', () => {
  it('the two doors differ only by their path; save sends snake_case rows and approve posts', async () => {
    const body = { data: { rows: [{ user_id: 1, name: 'أ' }], sheet: { status: 'draft' } } }
    get.mockResolvedValue({ data: body })
    put.mockResolvedValue({ data: body })
    post.mockResolvedValue({ data: body })

    await adminAttendanceAdapter(7).load(11)
    await instructorAttendanceAdapter(7).load(11)
    expect(get).toHaveBeenNthCalledWith(1, '/admin/programs/7/occurrences/11/attendance', expect.anything())
    expect(get).toHaveBeenNthCalledWith(2, '/instructor/programs/7/occurrences/11/attendance', expect.anything())

    await instructorAttendanceAdapter(7).save(11, [{ userId: 1, status: 'late' }, { userId: 2, status: 'present', source: 'direct', notes: 'n' }])
    expect(put).toHaveBeenCalledWith(
      '/instructor/programs/7/occurrences/11/attendance',
      { rows: [{ user_id: 1, status: 'late', source: 'sheet' }, { user_id: 2, status: 'present', source: 'direct', notes: 'n' }] },
      expect.anything(),
    )

    await adminAttendanceAdapter(7).approve(11)
    expect(post).toHaveBeenCalledWith('/admin/programs/7/occurrences/11/attendance/approve', {}, expect.anything())
  })

  it('reloads the sheet when a save answer does not carry it, and wraps refusals', async () => {
    put.mockResolvedValueOnce({ data: { success: true } })
    get.mockResolvedValueOnce({ data: { data: { rows: [{ user_id: 1, name: 'أ' }] } } })
    const sheet = await adminAttendanceAdapter(7).save(11, [{ userId: 1, status: 'present' }])
    expect(get).toHaveBeenCalledTimes(1)
    expect(sheet.rows).toHaveLength(1)

    get.mockRejectedValueOnce(failed(403, { code: 'WORKSHOP_ATTENDANCE_RESTRICTED' }))
    await expect(instructorAttendanceAdapter(7).load(11)).rejects.toMatchObject({ code: 'WORKSHOP_ATTENDANCE_RESTRICTED', status: 403 })
  })
})

describe('participants and notifications requests', () => {
  it('sends only the filters that are set, and reads the paginator envelopes', async () => {
    get.mockResolvedValueOnce({ data: { data: [{ user_id: 1, name: 'أ', registration_status: 'registered' }], meta: { current_page: 2, last_page: 4, total: 31 } } })
    const page = await fetchAdminProgramParticipants(7, { occurrence: 12, status: 'registered', q: ' سارة ', page: 2 })
    expect(get).toHaveBeenCalledWith('/admin/programs/7/participants', expect.objectContaining({ params: { occurrence: 12, status: 'registered', q: 'سارة', page: 2 } }))
    expect(page).toMatchObject({ page: 2, lastPage: 4, total: 31 })

    get.mockResolvedValueOnce({ data: { data: { data: [{ user_id: 2, name: 'ب' }], current_page: 1, last_page: 1, total: 1 } } })
    expect((await fetchAdminProgramParticipants(7)).rows).toHaveLength(1)
    expect(get).toHaveBeenLastCalledWith('/admin/programs/7/participants', expect.objectContaining({ params: {} }))
  })

  it('keeps an unknown notification status as pending and drops rows without an id', async () => {
    get.mockResolvedValueOnce({ data: { data: [{ id: 1, type: 'program_schedule_confirmed', recipient_email: 'a@b.c', status: 'weird' }, { type: 'x' }] } })
    const rows = await fetchAdminProgramNotifications(7)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ status: 'pending', typeLabel: 'تأكيد الجدول' })
  })
})
