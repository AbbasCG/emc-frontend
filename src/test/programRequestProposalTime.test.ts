import { describe, expect, it } from 'vitest'
import { parseProposedTimeRange, proposedDay } from '@/components/programs/aiAssist/requestProposalTime'

/** The request's free-text time → `HH:mm` start / end for «استخدام الموعد المقترح». */
describe('parseProposedTimeRange', () => {
  it.each([
    ['10:00 - 12:00', { start: '10:00', end: '12:00' }],
    ['10:00', { start: '10:00', end: null }],
    ['9.30–11.00', { start: '09:30', end: '11:00' }],
    ['7:30 PM', { start: '19:30', end: null }],
    ['٧:٠٠ م - ٩:٠٠ م', { start: '19:00', end: '21:00' }],
    ['7 مساءً', { start: '19:00', end: null }],
    ['12:00 ص', { start: '00:00', end: null }],
    ['بعد العصر', { start: null, end: null }],
    [null, { start: null, end: null }],
  ])('%s', (raw, expected) => {
    expect(parseProposedTimeRange(raw)).toEqual(expected)
  })

  it('proposedDay keeps only a calendar date', () => {
    expect(proposedDay('2027-01-10')).toBe('2027-01-10')
    expect(proposedDay('2027-01-10T00:00:00.000000Z')).toBe('2027-01-10')
    expect(proposedDay('قريبًا')).toBe('')
  })
})
