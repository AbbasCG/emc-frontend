import { describe, expect, it } from 'vitest'
import {
  ARABIC_GREGORIAN_LOCALE,
  detectBrowserTimezone,
  formatInZone,
  isValidTimezone,
  listTimezones,
  timezoneLabelAr,
  timezoneOptionLabel,
} from '@/utils/userTimezone'

describe('userTimezone', () => {
  it('validates IANA ids and rejects everything else', () => {
    expect(isValidTimezone('Asia/Riyadh')).toBe(true)
    expect(isValidTimezone('Europe/Amsterdam')).toBe(true)
    expect(isValidTimezone('UTC')).toBe(true)
    expect(isValidTimezone('Mars/Olympus')).toBe(false)
    expect(isValidTimezone('')).toBe(false)
    expect(isValidTimezone('   ')).toBe(false)
    expect(isValidTimezone(null)).toBe(false)
    expect(isValidTimezone(42)).toBe(false)
    expect(isValidTimezone('A'.repeat(65))).toBe(false)
  })

  it('is strict: no padding, no odd spellings, no offsets, no abbreviations', () => {
    for (const bad of [' Asia/Riyadh', 'Asia/Riyadh ', 'asia/riyadh', 'ASIA/RIYADH', '+03:00', '-05:00', 'EST', 'GMT+3', 'Asia//Riyadh', 'Asia/Riyadh/', '/Asia/Riyadh', 'Asia/Riy adh', 'Asia\\Riyadh', 'utc']) {
      expect(isValidTimezone(bad), JSON.stringify(bad)).toBe(false)
    }
    for (const good of ['Asia/Riyadh', 'UTC', 'America/Argentina/Buenos_Aires', 'Africa/Cairo']) expect(isValidTimezone(good), good).toBe(true)
  })

  it('detects a valid browser zone', () => {
    const tz = detectBrowserTimezone()
    expect(tz === null || isValidTimezone(tz)).toBe(true)
    expect(tz).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone)
  })

  it('lists zones including the ones EMC audiences live in, sorted and without duplicates', () => {
    const all = listTimezones()
    for (const id of ['Asia/Riyadh', 'Asia/Dubai', 'Africa/Cairo', 'Europe/Amsterdam', 'Europe/London', 'UTC']) expect(all).toContain(id)
    expect(new Set(all).size).toBe(all.length)
    expect(all.every(isValidTimezone)).toBe(true)
    expect([...all].sort((a, b) => a.localeCompare(b))).toEqual(all)
  })

  it('names common zones in Arabic and falls back to the IANA id', () => {
    expect(timezoneLabelAr('Asia/Riyadh')).toBe('توقيت الرياض')
    expect(timezoneLabelAr('Europe/Amsterdam')).toBe('توقيت هولندا')
    expect(timezoneLabelAr('Pacific/Fiji')).toBe('Pacific/Fiji')
    expect(timezoneLabelAr(null)).toBe('')
    expect(timezoneOptionLabel('Asia/Riyadh')).toBe('توقيت الرياض (Asia/Riyadh)')
    expect(timezoneOptionLabel('Pacific/Fiji')).toBe('Pacific/Fiji')
  })

  it('never uses a bare ar-SA locale (Hijri calendar, Arabic-Indic digits)', () => {
    expect(ARABIC_GREGORIAN_LOCALE).toBe('ar-SA-u-ca-gregory-nu-latn')
  })

  it('formats Gregorian dates with Latin digits and a 24h clock', () => {
    // 2026-12-20 is a Sunday; 15:30 UTC is 16:30 in Amsterdam (winter, UTC+1)
    const m = formatInZone('2026-12-20T15:30:00Z', 'Europe/Amsterdam', '2026-12-20T17:00:00Z')!
    expect(m.timezone).toBe('Europe/Amsterdam')
    expect(m.dayName).toBe('الأحد')
    expect(m.dateKey).toBe('2026-12-20')
    expect(m.startLabel).toBe('16:30')
    expect(m.endLabel).toBe('18:00')
    expect(m.endsNextDay).toBe(false)
    expect(m.dateLabel).toMatch(/20/)
    expect(m.dateLabel).toMatch(/2026/)
    expect(m.dateLabel).not.toMatch(/[٠-٩]/)
    expect(m.startLabel).not.toMatch(/[٠-٩]/)
  })

  it('uses a 24h clock past noon and at midnight (no AM/PM, no 24:00)', () => {
    expect(formatInZone('2026-12-20T23:05:00Z', 'UTC')!.startLabel).toBe('23:05')
    expect(formatInZone('2026-12-20T00:00:00Z', 'UTC')!.startLabel).toBe('00:00')
  })

  it('shows the same instant on a DIFFERENT calendar day in another zone', () => {
    // in winter Riyadh (UTC+3) is two hours ahead of Amsterdam (UTC+1), so late Saturday there is already Sunday here
    const iso = '2026-12-19T22:30:00Z' // Sat 23:30 Amsterdam, Sun 01:30 Riyadh
    const nl = formatInZone(iso, 'Europe/Amsterdam')!
    const sa = formatInZone(iso, 'Asia/Riyadh')!
    expect(nl.dayName).toBe('السبت')
    expect(nl.startLabel).toBe('23:30')
    expect(sa.dayName).toBe('الأحد')
    expect(sa.startLabel).toBe('01:30')
    expect(nl.dateKey).toBe('2026-12-19')
    expect(sa.dateKey).toBe('2026-12-20')
    expect(sa.dateKey).not.toBe(nl.dateKey)
  })

  it('follows daylight saving: the same Amsterdam wall clock is a different UTC offset in summer', () => {
    // 18:00 Amsterdam = 17:00 UTC in winter (+1) but 16:00 UTC in summer (+2)
    expect(formatInZone('2026-12-20T17:00:00Z', 'Europe/Amsterdam')!.startLabel).toBe('18:00')
    expect(formatInZone('2026-07-20T16:00:00Z', 'Europe/Amsterdam')!.startLabel).toBe('18:00')
    // Riyadh has no DST: a fixed +3
    expect(formatInZone('2026-07-20T16:00:00Z', 'Asia/Riyadh')!.startLabel).toBe('19:00')
  })

  it('flags an end that falls on the next local day', () => {
    // 20:00-22:00 UTC is 23:00-01:00 in Riyadh: the meeting crosses local midnight
    const m = formatInZone('2026-12-20T20:00:00Z', 'Asia/Riyadh', '2026-12-20T22:00:00Z')!
    expect(m.startLabel).toBe('23:00')
    expect(m.endLabel).toBe('01:00')
    expect(m.endsNextDay).toBe(true)
    expect(formatInZone('2026-12-20T20:00:00Z', 'UTC', '2026-12-20T22:00:00Z')!.endsNextDay).toBe(false)
  })

  it('accepts a Date and returns null for an unparsable instant or an invalid zone', () => {
    expect(formatInZone(new Date('2026-12-20T15:30:00Z'), 'UTC')!.startLabel).toBe('15:30')
    expect(formatInZone('not a date', 'UTC')).toBeNull()
    expect(formatInZone('2026-12-20T15:30:00Z', 'Mars/Olympus')).toBeNull()
  })
})
