import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { formatInstructorDateAr, formatInstructorDateRange } from '@/utils/instructorScheduleFormat'

/**
 * A bare calendar date from the API («2026-12-06») is the Amsterdam day itself. It used to be parsed as the viewer's local midnight and
 * then formatted in Amsterdam, so a viewer east of Amsterdam (an instructor in Riyadh) saw the DAY BEFORE next to the right times.
 */
describe('instructor schedule date formatting does not depend on the viewer zone', () => {
  const original = process.env.TZ
  beforeAll(() => { process.env.TZ = 'Asia/Riyadh' })
  afterAll(() => { if (original === undefined) delete process.env.TZ; else process.env.TZ = original })

  it('keeps the calendar day for a viewer ahead of Amsterdam', () => {
    expect(formatInstructorDateAr('2026-12-06')).toBe('6 ديسمبر 2026')
  })

  it('keeps both days of a range', () => {
    expect(formatInstructorDateRange('2026-12-06', '2026-12-09')).toBe('6 ديسمبر 2026 – 9 ديسمبر 2026')
  })

  it('still converts a full timestamp to Amsterdam', () => {
    // 2026-12-05T23:55Z is 00:55 on the 6th in Amsterdam
    expect(formatInstructorDateAr('2026-12-05T23:55:00Z')).toBe('6 ديسمبر 2026')
  })
})
