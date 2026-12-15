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
    // a trailing marker carries back to an unmarked start when the start stays before the end
    ['7:00 - 9:00 م', { start: '19:00', end: '21:00' }],
    ['من 7 إلى 9 مساءً', { start: '19:00', end: '21:00' }],
    ['10:00 - 1:00 م', { start: '10:00', end: '13:00' }],
    ['7–9 pm', { start: '19:00', end: '21:00' }],
    ['10 ص - 2 م', { start: '10:00', end: '14:00' }],
    // a marker counts only as a word of its own: «من», «مع» are not «م»
    ['9:30 من الصباح', { start: '09:30', end: null }],
    ['10:00 مع استراحة', { start: '10:00', end: null }],
    ['10:00 صباحًا', { start: '10:00', end: null }],
    ['8:00 المساء', { start: '20:00', end: null }],
    // an end that is not after the start is dropped (the start alone is filled)
    ['12:00 - 10:00', { start: '12:00', end: null }],
    ['9:00 م - 7:00 م', { start: '21:00', end: null }],
    // dates around the time are not read as times
    ['2027-01-12 10:00 - 12:00', { start: '10:00', end: '12:00' }],
    ['12/01/2027', { start: null, end: null }],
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
