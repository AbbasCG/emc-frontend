import { describe, expect, it } from 'vitest'
import {
  WORKSHOP_END_AFTER_START_MESSAGE,
  WORKSHOP_END_SAME_DAY_MESSAGE,
  addMinutesToTime,
  durationBetween,
  formatMinutesAsTime,
  joinDuration,
  parseTimeToMinutes,
  splitDuration,
  workshopEndTimeError,
} from '@/utils/workshopSchedule'

describe('parseTimeToMinutes / formatMinutesAsTime', () => {
  it('parses HH:mm and HH:mm:ss, rejects junk and out-of-range', () => {
    expect(parseTimeToMinutes('09:30')).toBe(570)
    expect(parseTimeToMinutes('9:05')).toBe(545)
    expect(parseTimeToMinutes('23:59:59')).toBe(1439)
    expect(parseTimeToMinutes('24:00')).toBeNull()
    expect(parseTimeToMinutes('12:60')).toBeNull()
    expect(parseTimeToMinutes('')).toBeNull()
    expect(parseTimeToMinutes(undefined)).toBeNull()
    expect(parseTimeToMinutes('abc')).toBeNull()
  })

  it('formats within a day and never wraps', () => {
    expect(formatMinutesAsTime(0)).toBe('00:00')
    expect(formatMinutesAsTime(1439)).toBe('23:59')
    expect(formatMinutesAsTime(1440)).toBeNull()
    expect(formatMinutesAsTime(-1)).toBeNull()
  })
})

describe('addMinutesToTime', () => {
  it('adds minutes within the same day', () => {
    expect(addMinutesToTime('10:00', 120)).toEqual({ time: '12:00', overflow: false })
    expect(addMinutesToTime('09:15', 45)).toEqual({ time: '10:00', overflow: false })
    expect(addMinutesToTime('00:00', 1)).toEqual({ time: '00:01', overflow: false })
  })

  it('the last minute of the day is still the same day', () => {
    expect(addMinutesToTime('22:00', 119)).toEqual({ time: '23:59', overflow: false })
  })

  it('reaching 24:00 exactly is an overflow, not 00:00 of the next day', () => {
    expect(addMinutesToTime('22:00', 120)).toEqual({ time: null, overflow: true })
    expect(addMinutesToTime('23:00', 60)).toEqual({ time: null, overflow: true })
  })

  it('crossing midnight is an overflow and never wraps', () => {
    expect(addMinutesToTime('23:30', 90)).toEqual({ time: null, overflow: true })
    expect(addMinutesToTime('10:00', 24 * 60)).toEqual({ time: null, overflow: true })
  })

  it('returns null for an unusable start or duration', () => {
    expect(addMinutesToTime('', 60)).toBeNull()
    expect(addMinutesToTime('10:00', null)).toBeNull()
    expect(addMinutesToTime('10:00', 0)).toBeNull()
    expect(addMinutesToTime('nope', 30)).toBeNull()
  })
})

describe('durationBetween', () => {
  it('derives minutes between two same-day times', () => {
    expect(durationBetween('10:00', '12:30')).toBe(150)
    expect(durationBetween('09:00', '09:05')).toBe(5)
  })

  it('is null when end is not after start or a time is missing', () => {
    expect(durationBetween('10:00', '10:00')).toBeNull()
    expect(durationBetween('10:00', '09:00')).toBeNull()
    expect(durationBetween('', '09:00')).toBeNull()
    expect(durationBetween('10:00', null)).toBeNull()
  })
})

describe('splitDuration / joinDuration', () => {
  it('round-trips hours and minutes', () => {
    expect(splitDuration(150)).toEqual({ hours: 2, minutes: 30 })
    expect(splitDuration(null)).toEqual({ hours: 0, minutes: 0 })
    expect(joinDuration(2, 30)).toBe(150)
    expect(joinDuration(0, 0)).toBeNull()
    expect(joinDuration(0, 45)).toBe(45)
  })
})

describe('workshopEndTimeError', () => {
  it('flags start + duration reaching 24:00 with the same-day message', () => {
    expect(workshopEndTimeError('22:00', '', 120)).toBe(WORKSHOP_END_SAME_DAY_MESSAGE)
    expect(workshopEndTimeError('23:30', '', 60)).toBe(WORKSHOP_END_SAME_DAY_MESSAGE)
  })

  it('flags an end that is not after the start', () => {
    expect(workshopEndTimeError('10:00', '10:00', null)).toBe(WORKSHOP_END_AFTER_START_MESSAGE)
    expect(workshopEndTimeError('10:00', '09:00', null)).toBe(WORKSHOP_END_AFTER_START_MESSAGE)
  })

  it('flags an end time that has no start time', () => {
    expect(workshopEndTimeError('', '12:00', null)).toBe(WORKSHOP_END_AFTER_START_MESSAGE)
    expect(workshopEndTimeError(null, '12:00', 60)).toBe(WORKSHOP_END_AFTER_START_MESSAGE)
  })

  it('is null for a valid or incomplete schedule', () => {
    expect(workshopEndTimeError('10:00', '12:00', 120)).toBeNull()
    expect(workshopEndTimeError('', '', null)).toBeNull()
    expect(workshopEndTimeError('10:00', '', null)).toBeNull()
    expect(workshopEndTimeError('22:00', '23:59', 119)).toBeNull()
  })
})
