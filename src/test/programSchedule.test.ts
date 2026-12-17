import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  compareProgramsBySchedule,
  compareUpcomingBySchedule,
  formatProgramScheduleDate,
  formatProgramScheduleTime,
  matchesProgramTiming,
  normalizeProgramTiming,
  pickProgramScheduleFields,
  programScheduleMoment,
  programScheduleSortKey,
  programTimingQueryParam,
  resolveProgramSchedule,
  sortProgramsBySchedule,
} from '@/utils/programSchedule'

/**
 * Every instant here is an explicit UTC instant: 17 Dec 2026 is winter time in Amsterdam (CET, UTC+1), so 19:00 Amsterdam = 18:00Z.
 * Nothing depends on the machine zone; one block also runs the date fallback under another zone (TZ) to prove it.
 */
const at = (iso: string) => Date.parse(iso)

/** «فيتامين د»: 17 Dec 2026, 19:00–21:00 Amsterdam, as the server sends it. */
const vitaminD = {
  id: 98,
  title: 'فيتامين د',
  start_date: '2026-12-17',
  start_time: '19:00:00',
  end_date: '2026-12-17',
  end_time: '21:00:00',
  is_ended: false,
  schedule_status: 'upcoming',
  schedule_starts_at: '2026-12-17T18:00:00Z',
  schedule_ends_at: '2026-12-17T20:00:00Z',
  next_meeting_starts_at: '2026-12-17T18:00:00Z',
  next_meeting_ends_at: '2026-12-17T20:00:00Z',
  schedule_time_known: true,
}

/** The same workshop from an older API: dates only (read as Amsterdam wall time), no flags. */
const vitaminDOld = { id: 98, program_type: 'one_session', start_date: '2026-12-17', start_time: '19:00:00', end_date: '2026-12-17', end_time: '21:00:00' }

const statusAt = (row: object, iso: string) => resolveProgramSchedule(row, at(iso)).status

describe('a 19:00–21:00 workshop (end exclusive), re-read on the browser clock', () => {
  const cases: Array<[string, string]> = [
    ['2026-12-17T00:30:00Z', 'upcoming'], // 01:30 Amsterdam that day: never «ended» from UTC midnight
    ['2026-12-17T17:59:00Z', 'upcoming'], // 18:59
    ['2026-12-17T18:00:00Z', 'live'], // 19:00
    ['2026-12-17T19:30:00Z', 'live'], // 20:30
    ['2026-12-17T20:00:00Z', 'ended'], // 21:00
  ]

  it.each(cases)('server fields at %s → %s (the server said upcoming when the page loaded)', (iso, expected) => {
    expect(statusAt(vitaminD, iso)).toBe(expected)
  })

  it.each(cases)('the date fallback (no server fields) at %s → %s', (iso, expected) => {
    expect(statusAt(vitaminDOld, iso)).toBe(expected)
  })

  it('a running workshop shows its own meeting as the moment, with the Amsterdam time', () => {
    const s = resolveProgramSchedule(vitaminD, at('2026-12-17T19:30:00Z'))
    const m = programScheduleMoment(s)
    expect(m).toMatchObject({ at: at('2026-12-17T18:00:00Z'), showTime: true, isNextMeeting: true })
    expect(formatProgramScheduleTime(m!.at)).toBe('19:00')
  })

  it('an ended one keeps no next meeting', () => {
    const s = resolveProgramSchedule(vitaminD, at('2026-12-17T20:00:00Z'))
    expect(s.nextStartsAt).toBeNull()
  })
})

describe('the date fallback under another browser zone (America/New_York)', () => {
  const original = process.env.TZ
  beforeAll(() => {
    process.env.TZ = 'America/New_York'
  })
  afterAll(() => {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  })

  it('still reads the dates as Amsterdam wall time', () => {
    // the zone really is New York here (19:00 Amsterdam = 13:00 New York): a browser-local parse would be six hours off
    expect(new Date(at('2026-12-17T18:00:00Z')).getHours()).toBe(13)
    expect(statusAt(vitaminDOld, '2026-12-17T17:59:00Z')).toBe('upcoming')
    expect(statusAt(vitaminDOld, '2026-12-17T18:00:00Z')).toBe('live')
    expect(statusAt(vitaminDOld, '2026-12-17T20:00:00Z')).toBe('ended')
    // the Amsterdam calendar day is shown, not the visitor's
    expect(formatProgramScheduleDate(at('2026-12-17T23:30:00Z'), 'en')).toBe('18 December 2026')
  })
})

describe('a missing time is never midnight', () => {
  const dateOnly = { start_date: '2026-12-17', end_date: '2026-12-17' }
  const dateOnlyServer = {
    schedule_status: 'upcoming',
    schedule_starts_at: '2026-12-16T23:00:00Z', // 00:00 Amsterdam
    schedule_ends_at: '2026-12-17T22:59:59Z', // 23:59:59 Amsterdam
    next_meeting_starts_at: '2026-12-16T23:00:00Z',
    next_meeting_ends_at: '2026-12-17T22:59:59Z',
    schedule_time_known: false,
  }

  it.each([
    ['fallback', dateOnly],
    ['server', dateOnlyServer],
  ])('a date-only program (%s) is upcoming all day on its Amsterdam day and ended when that day is over', (_label, row) => {
    expect(statusAt(row, '2026-12-17T10:00:00Z')).toBe('upcoming')
    expect(statusAt(row, '2026-12-17T22:59:59Z')).toBe('upcoming')
    expect(statusAt(row, '2026-12-17T23:00:00Z')).toBe('ended')
  })

  it('shows the date only (no 00:00) for a date-only schedule', () => {
    const m = programScheduleMoment(resolveProgramSchedule(dateOnlyServer, at('2026-12-17T10:00:00Z')))
    expect(m?.showTime).toBe(false)
    expect(formatProgramScheduleDate(m!.at, 'en')).toBe('17 December 2026')
  })

  it('a multi-day date-only course is live from the day after its start until its last day is over', () => {
    const row = { start_date: '2026-12-10', end_date: '2026-12-20' }
    expect(statusAt(row, '2026-12-10T12:00:00Z')).toBe('upcoming')
    expect(statusAt(row, '2026-12-11T12:00:00Z')).toBe('live')
    expect(statusAt(row, '2026-12-20T22:59:00Z')).toBe('live')
    expect(statusAt(row, '2026-12-20T23:00:00Z')).toBe('ended')
  })

  it('a one-session workshop without an end ends with its start day; a course without an end stays open', () => {
    expect(statusAt({ program_type: 'one_session', start_date: '2026-12-17', start_time: '19:00' }, '2026-12-17T23:00:00Z')).toBe('ended')
    expect(statusAt({ program_type: 'course', start_date: '2026-12-17', start_time: '19:00' }, '2027-06-01T00:00:00Z')).toBe('live')
  })

  it('no dates at all → unscheduled', () => {
    expect(statusAt({ title: 'x' }, '2026-12-17T10:00:00Z')).toBe('unscheduled')
    expect(statusAt({ schedule_status: 'unscheduled', schedule_starts_at: null, schedule_ends_at: null }, '2026-12-17T10:00:00Z')).toBe('unscheduled')
  })
})

describe('a multi-meeting program stays live between its meetings', () => {
  const course = {
    schedule_status: 'live',
    schedule_starts_at: '2026-12-10T18:00:00Z',
    schedule_ends_at: '2026-12-24T20:00:00Z',
    next_meeting_starts_at: '2026-12-17T18:00:00Z',
    next_meeting_ends_at: '2026-12-17T20:00:00Z',
    schedule_time_known: true,
  }

  it('is live between meetings and shows its next meeting', () => {
    const s = resolveProgramSchedule(course, at('2026-12-15T12:00:00Z'))
    expect(s.status).toBe('live')
    const m = programScheduleMoment(s)
    expect(m).toMatchObject({ at: at('2026-12-17T18:00:00Z'), isNextMeeting: true, showTime: true })
    expect(formatProgramScheduleDate(m!.at, 'en')).toBe('17 December 2026')
  })

  it('once the meeting the server named is over, it stays live without inventing the following one', () => {
    const s = resolveProgramSchedule(course, at('2026-12-17T20:30:00Z'))
    expect(s.status).toBe('live')
    expect(s.nextStartsAt).toBeNull()
  })

  it('ends only at the last meeting end', () => {
    expect(statusAt(course, '2026-12-24T19:59:59Z')).toBe('live')
    expect(statusAt(course, '2026-12-24T20:00:00Z')).toBe('ended')
  })
})

describe('the old flags of an API without schedule fields', () => {
  it('an «ended» word is kept; an explicit «not ended» never freezes a row: the dates decide', () => {
    expect(statusAt({ start_date: '2099-01-01', is_ended: true }, '2026-12-17T10:00:00Z')).toBe('ended')
    expect(statusAt({ start_date: '2099-01-01', computed_status: 'ended' }, '2026-12-17T10:00:00Z')).toBe('ended')
    expect(statusAt({ start_date: '2020-01-01', end_date: '2020-01-02', is_ended: false }, '2026-12-17T10:00:00Z')).toBe('ended')
    expect(statusAt({ start_date: '2099-01-01', is_ended: false }, '2026-12-17T10:00:00Z')).toBe('upcoming')
    // «فيتامين د» from an older API that said is_ended:false when the page loaded: still flips at 21:00
    expect(statusAt({ ...vitaminDOld, is_ended: false }, '2026-12-17T19:59:00Z')).toBe('live')
    expect(statusAt({ ...vitaminDOld, is_ended: false }, '2026-12-17T20:00:00Z')).toBe('ended')
  })
})

describe('the date fallback matches the server on the edges', () => {
  it('a time skipped by DST moves forward like Carbon: 02:30 on 29 Mar 2026 = 03:30 CEST', () => {
    const row = { program_type: 'workshop', start_date: '2026-03-29', start_time: '02:30', end_date: '2026-03-29', end_time: '04:00' }
    const s = resolveProgramSchedule(row, at('2026-03-29T00:00:00Z'))
    expect(s.startsAt).toBe(at('2026-03-29T01:30:00Z'))
    expect(statusAt(row, '2026-03-29T01:29:59Z')).toBe('upcoming')
    expect(statusAt(row, '2026-03-29T01:30:00Z')).toBe('live')
    expect(statusAt(row, '2026-03-29T02:00:00Z')).toBe('ended') // 04:00 CEST
  })

  it('an overnight one-session program without an end date ends the next day', () => {
    const row = { program_type: 'workshop', start_date: '2026-12-17', start_time: '22:00', end_time: '01:00' }
    const s = resolveProgramSchedule(row, at('2026-12-17T12:00:00Z'))
    expect(s.endsAt).toBe(at('2026-12-18T00:00:00Z')) // 01:00 Amsterdam on the 18th
    expect(statusAt(row, '2026-12-17T21:00:00Z')).toBe('live') // 22:00
    expect(statusAt(row, '2026-12-17T23:30:00Z')).toBe('live') // 00:30 on the 18th
    expect(statusAt(row, '2026-12-18T00:00:00Z')).toBe('ended') // 01:00
  })

  it('the same end time as the start is overnight too (end ≤ start)', () => {
    const row = { program_type: 'workshop', start_date: '2026-12-17', start_time: '20:00', end_time: '20:00' }
    expect(resolveProgramSchedule(row, at('2026-12-17T12:00:00Z')).endsAt).toBe(at('2026-12-18T19:00:00Z'))
  })
})

describe('ordering', () => {
  const now = at('2026-12-17T08:00:00Z')
  const row = (id: number, starts: string | null, ends: string | null) => ({
    id,
    schedule_status: 'upcoming',
    schedule_starts_at: starts,
    schedule_ends_at: ends,
    schedule_time_known: true,
  })
  const morning = row(1, '2026-12-20T09:00:00Z', '2026-12-20T10:00:00Z') // 10:00 Amsterdam
  const evening = row(2, '2026-12-20T17:00:00Z', '2026-12-20T18:00:00Z') // 18:00 Amsterdam
  const live = row(3, '2026-12-16T09:00:00Z', '2026-12-30T10:00:00Z')
  const endedRecent = row(4, '2026-12-01T09:00:00Z', '2026-12-15T10:00:00Z')
  const endedOld = row(5, '2026-10-01T09:00:00Z', '2026-10-02T10:00:00Z')
  const noDate = { id: 6, schedule_status: 'unscheduled', schedule_starts_at: null, schedule_ends_at: null }

  it('«الكل»: live, upcoming by nearest start (same day 10:00 before 18:00), ended by most recent end, no date last', () => {
    const sorted = sortProgramsBySchedule([noDate, endedOld, evening, endedRecent, morning, live], now)
    expect(sorted.map((r) => r.id)).toEqual([3, 1, 2, 4, 5, 6])
  })

  it('«القادمة»: nearest first (the running one leads), ended and no date after', () => {
    const sorted = sortProgramsBySchedule([evening, noDate, morning, endedRecent, live], now, 'upcoming')
    expect(sorted.map((r) => r.id)).toEqual([3, 1, 2, 4, 6])
  })

  it('is stable for equal keys and never mutates the input', () => {
    const a = { ...noDate, id: 10 }
    const b = { ...noDate, id: 11 }
    const input = [a, b]
    expect(sortProgramsBySchedule(input, now).map((r) => r.id)).toEqual([10, 11])
    expect(input.map((r) => r.id)).toEqual([10, 11])
    expect(compareProgramsBySchedule(resolveProgramSchedule(a, now), resolveProgramSchedule(b, now))).toBe(0)
  })

  // an old open-ended course: live, no end, no dated next meeting
  const openLive = (id: number, starts: string) => ({ id, schedule_status: 'live', schedule_starts_at: starts, schedule_ends_at: null, schedule_time_known: true })
  const openOld = openLive(7, '2026-09-01T08:00:00Z')
  const openNew = openLive(8, '2026-12-01T08:00:00Z')

  it('the sort key is the server\'s ProgramScheduleStatus::sortKey', () => {
    const key = (r: object, order: 'all' | 'upcoming' = 'all') => programScheduleSortKey(resolveProgramSchedule(r, now), order)
    expect(key(live)).toEqual([0, at('2026-12-16T09:00:00Z')])
    expect(key(morning)).toEqual([1, at('2026-12-20T09:00:00Z')])
    expect(key(openNew)).toEqual([2, -at('2026-12-01T08:00:00Z')])
    expect(key(endedRecent)).toEqual([3, -at('2026-12-15T10:00:00Z')])
    expect(key(noDate)).toEqual([4, 0])
    expect(key({ id: 9, schedule_status: 'upcoming', schedule_starts_at: null, schedule_ends_at: null })).toEqual([1, Number.POSITIVE_INFINITY])
  })

  it('«القادمة» uses exactly the «الكل» key (one order on both tabs, as the server lists)', () => {
    for (const r of [live, morning, evening, openNew, openOld, endedRecent, endedOld, noDate]) {
      const s = resolveProgramSchedule(r, now)
      expect(programScheduleSortKey(s, 'upcoming')).toEqual(programScheduleSortKey(s, 'all'))
    }
    expect(programScheduleSortKey(resolveProgramSchedule(live, now), 'upcoming')).toEqual([0, at('2026-12-16T09:00:00Z')])
    expect(programScheduleSortKey(resolveProgramSchedule(morning, now), 'upcoming')).toEqual([1, at('2026-12-20T09:00:00Z')])
    expect(programScheduleSortKey(resolveProgramSchedule(openNew, now), 'upcoming')).toEqual([2, -at('2026-12-01T08:00:00Z')])
    expect(programScheduleSortKey(resolveProgramSchedule(endedRecent, now), 'upcoming')).toEqual([3, -at('2026-12-15T10:00:00Z')])
    expect(programScheduleSortKey(resolveProgramSchedule(noDate, now), 'upcoming')).toEqual([4, 0])
  })

  it('«الكل»: open-ended live rows come after live + upcoming (newest start first), before ended', () => {
    const sorted = sortProgramsBySchedule([endedRecent, openOld, noDate, evening, openNew, live, morning], now)
    expect(sorted.map((r) => r.id)).toEqual([3, 1, 2, 8, 7, 4, 6])
    expect(resolveProgramSchedule(openNew, now).status).toBe('live') // its badge stays live
  })

  it('«القادمة»: open-ended live rows come after the live / upcoming group, before ended', () => {
    const sorted = sortProgramsBySchedule([endedRecent, openOld, evening, openNew, live, noDate, morning], now, 'upcoming')
    expect(sorted.map((r) => r.id)).toEqual([3, 1, 2, 8, 7, 4, 6])
  })

  describe('«القادمة»: a program running now leads a date-only program of today (QA: /workshops and the /courses spotlight)', () => {
    // 19:30 Amsterdam on 17 Dec: «فيتامين د» (19:00–21:00) is live; a date-only workshop of the same day is still upcoming (its key
    // instant is 00:00 Amsterdam, earlier than 19:00 — the old «القادمة» key put it first)
    const evening1930 = at('2026-12-17T18:30:00Z')
    const liveNow = { ...vitaminD, id: 30, schedule_status: 'live' }
    const dateOnlyToday = {
      id: 31,
      program_type: 'workshop',
      schedule_status: 'upcoming',
      schedule_starts_at: '2026-12-16T23:00:00Z', // 00:00 Amsterdam on the 17th
      schedule_ends_at: '2026-12-17T22:59:59Z', // 23:59:59 Amsterdam on the 17th
      schedule_time_known: false,
    }

    it('server fields: live first, the date-only one after', () => {
      expect(resolveProgramSchedule(liveNow, evening1930).status).toBe('live')
      expect(resolveProgramSchedule(dateOnlyToday, evening1930).status).toBe('upcoming')
      expect(sortProgramsBySchedule([dateOnlyToday, liveNow], evening1930, 'upcoming').map((r) => r.id)).toEqual([30, 31])
      expect(sortProgramsBySchedule([dateOnlyToday, liveNow], evening1930, 'all').map((r) => r.id)).toEqual([30, 31])
      expect(compareUpcomingBySchedule(resolveProgramSchedule(liveNow, evening1930), resolveProgramSchedule(dateOnlyToday, evening1930))).toBeLessThan(0)
    })

    it('the date fallback (older API): the same order', () => {
      const dateOnlyOld = { id: 31, program_type: 'workshop', start_date: '2026-12-17' }
      expect(resolveProgramSchedule(vitaminDOld, evening1930).status).toBe('live')
      expect(resolveProgramSchedule(dateOnlyOld, evening1930).status).toBe('upcoming')
      expect(sortProgramsBySchedule([dateOnlyOld, vitaminDOld], evening1930, 'upcoming').map((r) => r.id)).toEqual([98, 31])
    })

    it('a live multi-meeting program whose next meeting is later today still leads', () => {
      const liveSeries = {
        id: 32,
        schedule_status: 'live',
        schedule_starts_at: '2026-12-10T09:00:00Z',
        schedule_ends_at: '2026-12-24T10:00:00Z',
        next_meeting_starts_at: '2026-12-17T20:00:00Z', // 21:00 Amsterdam today, after the date-only day key
        next_meeting_ends_at: '2026-12-17T21:00:00Z',
        schedule_time_known: true,
      }
      expect(sortProgramsBySchedule([dateOnlyToday, liveSeries], evening1930, 'upcoming').map((r) => r.id)).toEqual([32, 31])
    })
  })

  it('an open-ended course from the date fallback ranks the same way', () => {
    const open = { id: 20, program_type: 'course', start_date: '2026-11-01', start_time: '10:00' }
    const s = resolveProgramSchedule(open, now)
    expect(s).toMatchObject({ status: 'live', endsAt: null, nextStartsAt: null })
    expect(sortProgramsBySchedule([endedRecent, open, morning], now).map((r) => r.id)).toEqual([1, 20, 4])
  })

  it('the 10:00 / 18:00 order holds from the date fallback too', () => {
    const a = { id: 1, start_date: '2026-12-20', start_time: '18:00', end_date: '2026-12-20', end_time: '19:00' }
    const b = { id: 2, start_date: '2026-12-20', start_time: '10:00', end_date: '2026-12-20', end_time: '11:00' }
    expect(sortProgramsBySchedule([a, b], now).map((r) => r.id)).toEqual([2, 1])
  })
})

describe('timing filters', () => {
  const s = (status: string) => resolveProgramSchedule({ schedule_status: status }, 0)

  it('«القادمة» takes the live ones; aliases are understood', () => {
    expect(matchesProgramTiming(s('live'), 'upcoming')).toBe(true)
    expect(matchesProgramTiming(s('upcoming'), 'upcoming')).toBe(true)
    expect(matchesProgramTiming(s('ended'), 'upcoming')).toBe(false)
    expect(matchesProgramTiming(s('ended'), 'past')).toBe(true)
    expect(normalizeProgramTiming('active')).toBe('upcoming')
    expect(normalizeProgramTiming('nonsense')).toBe('all')
    expect(programTimingQueryParam('all')).toBeUndefined()
    expect(programTimingQueryParam('past')).toBe('ended')
  })

  it('pickProgramScheduleFields copies only the schedule fields present', () => {
    expect(pickProgramScheduleFields({ title: 'x', schedule_status: 'live', schedule_starts_at: '2026-12-17T18:00:00Z', schedule_time_known: 0 })).toEqual({
      schedule_status: 'live',
      schedule_starts_at: '2026-12-17T18:00:00Z',
      schedule_time_known: false,
    })
    expect(pickProgramScheduleFields(null)).toEqual({})
  })
})
