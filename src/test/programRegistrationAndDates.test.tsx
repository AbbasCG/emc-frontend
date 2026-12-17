import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { isProgramRegistrationClosed, programRegistrationClosedReason } from '@/utils/programRegistration'
import { resolveCourseEnrollCta } from '@/utils/publicCourseDetailCta'
import { formatDuration, formatSchedule, formatSingleDate } from '@/utils/course'
import { ScheduleClockProvider, useScheduleNow } from '@/hooks/useScheduleNow'

describe('programRegistrationClosedReason: the one register rule of cards and detail pages', () => {
  it('ended closes registration whatever registration_open says', () => {
    for (const registrationOpen of [true, 1, '1', undefined, null]) {
      expect(programRegistrationClosedReason({ status: 'ended', registrationOpen })).toBe('ended')
    }
    expect(programRegistrationClosedReason({ ended: true, registrationOpen: true })).toBe('ended')
  })

  it('a closed registration closes it; the status stays its own (upcoming / live)', () => {
    for (const registrationOpen of [false, 0, '0', 'false', ' FALSE ']) {
      expect(programRegistrationClosedReason({ status: 'upcoming', registrationOpen })).toBe('closed')
    }
    expect(programRegistrationClosedReason({ status: 'live', registrationOpen: false })).toBe('closed')
  })

  it('no seat left closes it; an open live / upcoming / unscheduled program is open', () => {
    expect(programRegistrationClosedReason({ status: 'upcoming', registrationOpen: true, seatsFull: true })).toBe('full')
    for (const status of ['upcoming', 'live', 'unscheduled'] as const) {
      expect(isProgramRegistrationClosed({ status, registrationOpen: true })).toBe(false)
    }
    expect(isProgramRegistrationClosed({ status: 'live', registrationOpen: undefined })).toBe(false)
  })

  it('the course page CTA follows it: an ended course is closed «التسجيل مغلق — انتهى البرنامج» even with registration_open on', () => {
    const cta = resolveCourseEnrollCta({
      registrationOpen: true, seatsFull: false, alreadyEnrolled: false, isAuthenticated: false, courseSlug: 'x', courseId: 1, isEnded: true,
    })
    expect(cta).toMatchObject({ label: 'التسجيل مغلق — انتهى البرنامج', disabled: true, programEnded: true })
    expect(cta.href).toBeUndefined()
    expect(cta.checkout).toBeUndefined()
  })

  it('an enrolled learner of an ended course keeps «انتهت الدورة» (not a registration action)', () => {
    const cta = resolveCourseEnrollCta({
      registrationOpen: true, seatsFull: false, alreadyEnrolled: true, isAuthenticated: true, courseSlug: 'x', courseId: 1, isEnded: true,
    })
    expect(cta).toMatchObject({ label: 'انتهت الدورة', disabled: true })
    expect(cta.programEnded).toBeUndefined()
  })
})

describe('program dates are Amsterdam calendar days in any browser zone (utils/course)', () => {
  const original = process.env.TZ
  beforeAll(() => {
    process.env.TZ = 'America/Los_Angeles'
  })
  afterAll(() => {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  })

  it('runs west of UTC (a date-only `new Date()` would be the previous day here)', () => {
    expect(new Date('2026-12-17').getDate()).toBe(16)
  })

  it('formatSingleDate / formatSchedule show the day as written', () => {
    expect(formatSingleDate('2026-12-17')).toMatch(/17/)
    expect(formatSingleDate('2026-12-17')).not.toMatch(/16/)
    const range = formatSchedule('2026-12-01', '2026-12-17')
    expect(range).toMatch(/^1 /)
    expect(range).toMatch(/17/)
  })

  it('an instant with an offset is its Amsterdam day (23:30Z on the 16th = 00:30 on the 17th)', () => {
    expect(formatSingleDate('2026-12-16T23:30:00Z')).toMatch(/17/)
  })

  it('formatDuration counts Amsterdam calendar days', () => {
    expect(formatDuration('2026-12-01', '2026-12-08')).toBe('1 أسبوع')
    expect(formatDuration('2026-03-20', '2026-04-03')).toBe('2 أسابيع') // across the DST change
  })

  it('no date stays «يحدد قريباً»', () => {
    expect(formatSingleDate(null)).toBe('يحدد قريباً')
    expect(formatSingleDate('not a date')).toBe('يحدد قريباً')
  })
})

describe('one schedule clock for the page (ScheduleClockProvider)', () => {
  afterEach(() => vi.useRealTimers())

  function Probe({ id }: { id: string }) {
    return <span data-testid={id}>{useScheduleNow()}</span>
  }

  it('every consumer reads the same tick; one interval for all of them', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date('2026-12-17T17:59:50Z'))
    const spy = vi.spyOn(window, 'setInterval')
    render(
      <ScheduleClockProvider>
        <Probe id="a" />
        <Probe id="b" />
        <Probe id="c" />
      </ScheduleClockProvider>,
    )
    expect(spy).toHaveBeenCalledTimes(1)
    act(() => {
      vi.advanceTimersByTime(30_000)
    })
    const a = screen.getByTestId('a').textContent
    expect(Number(a)).toBe(Date.parse('2026-12-17T18:00:20Z'))
    expect(screen.getByTestId('b').textContent).toBe(a)
    expect(screen.getByTestId('c').textContent).toBe(a)
    spy.mockRestore()
  })
})
