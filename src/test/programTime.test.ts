import { beforeEach, describe, expect, it } from 'vitest'
import { formatInstantForViewer, NL_REFERENCE_LABEL, resolveViewerZone, viewOccurrence } from '@/utils/programTime'
import { AFTER_VERIFY_KEY, clearAfterVerify, peekAfterVerify, rememberAfterVerify } from '@/utils/afterVerifyReturn'

const BACKSLASH = String.fromCharCode(92)

describe('resolveViewerZone', () => {
  it('uses the visitor zone when it is valid', () => {
    expect(resolveViewerZone('Asia/Riyadh')).toMatchObject({ timezone: 'Asia/Riyadh', isFallback: false, label: 'توقيت الرياض' })
  })

  it.each([null, undefined, '', 'Not/AZone'])('falls back to Amsterdam, said out loud, for %s', (tz) => {
    expect(resolveViewerZone(tz)).toEqual({ timezone: 'Europe/Amsterdam', isFallback: true, label: NL_REFERENCE_LABEL })
  })
})

describe('viewOccurrence', () => {
  it('shows the visitor zone first and Amsterdam as the reference, Latin digits, 24h', () => {
    // 2026-12-20 20:00Z → Riyadh (UTC+3) 23:00, Amsterdam (UTC+1, winter) 21:00
    const v = viewOccurrence('2026-12-20T20:00:00Z', '2026-12-20T21:30:00Z', 'Asia/Riyadh')!
    expect(v.local.startLabel).toBe('23:00')
    expect(v.local.endLabel).toBe('00:30')
    expect(v.local.endsNextDay).toBe(true)
    expect(v.reference?.startLabel).toBe('21:00')
    expect(v.reference?.endLabel).toBe('22:30')
    expect(v.dateDiffers).toBe(false)
    expect(v.local.startLabel).toMatch(/^\d{2}:\d{2}$/)
    expect(v.local.dateLabel).toMatch(/2026/)
    expect(v.local.dateLabel).not.toMatch(/[٠-٩]/)
  })

  it('flags a date change between the visitor and Amsterdam', () => {
    // Riyadh is already 21 Dec at 01:30 while Amsterdam is still 20 Dec 23:30
    const v = viewOccurrence('2026-12-20T22:30:00Z', '2026-12-20T23:30:00Z', 'Asia/Riyadh')!
    expect(v.local.dateKey).toBe('2026-12-21')
    expect(v.reference?.dateKey).toBe('2026-12-20')
    expect(v.dateDiffers).toBe(true)
  })

  it('has no separate reference for a visitor who is in Amsterdam time already, and follows summer time', () => {
    const summer = viewOccurrence('2026-07-01T10:00:00Z', '2026-07-01T11:00:00Z', 'Europe/Amsterdam')!
    expect(summer.reference).toBeNull()
    expect(summer.local.startLabel).toBe('12:00')
    const winter = viewOccurrence('2026-12-01T10:00:00Z', '2026-12-01T11:00:00Z', 'Europe/Amsterdam')!
    expect(winter.local.startLabel).toBe('11:00')
  })

  it('shows Amsterdam alone, as a fallback, when the visitor has no zone', () => {
    const v = viewOccurrence('2026-12-20T20:00:00Z', '2026-12-20T21:00:00Z', null)!
    expect(v.zone.isFallback).toBe(true)
    expect(v.reference).toBeNull()
    expect(v.local.startLabel).toBe('21:00')
  })

  it('returns null for an unparsable instant instead of a wrong time', () => {
    expect(viewOccurrence('garbage', '2026-12-20T21:00:00Z', 'Asia/Riyadh')).toBeNull()
  })
})

describe('formatInstantForViewer', () => {
  it('names the day, date, time and zone', () => {
    const text = formatInstantForViewer('2026-12-20T20:00:00Z', 'Asia/Riyadh')
    expect(text).toContain('23:00')
    expect(text).toContain('توقيت الرياض')
    expect(text).toContain('2026')
  })

  it('is empty without an instant', () => {
    expect(formatInstantForViewer(null, 'Asia/Riyadh')).toBe('')
  })
})

describe('after-verify return path', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
  })

  it('remembers and returns a safe internal path, with its query and hash, and clears it', () => {
    expect(rememberAfterVerify('/programs/ws-1/sessions/AB12?ref=mail#top')).toBe(true)
    expect(peekAfterVerify()).toBe('/programs/ws-1/sessions/AB12?ref=mail#top')
    clearAfterVerify()
    expect(peekAfterVerify()).toBeNull()
    expect(sessionStorage.getItem(AFTER_VERIFY_KEY)).toBeNull()
  })

  it.each(['//evil.com', `/${BACKSLASH}evil.com`, 'javascript:alert(1)', 'https://evil.com/x', '/%5Cevil.com', '', null])('refuses to store %s', (bad) => {
    expect(rememberAfterVerify(bad as string | null)).toBe(false)
    expect(peekAfterVerify()).toBeNull()
  })

  it('never returns a tampered stored value', () => {
    sessionStorage.setItem(AFTER_VERIFY_KEY, JSON.stringify({ path: '//evil.com', at: Date.now() }))
    expect(peekAfterVerify()).toBeNull()
    sessionStorage.setItem(AFTER_VERIFY_KEY, 'not json')
    expect(peekAfterVerify()).toBeNull()
  })

  it('expires after a day', () => {
    sessionStorage.setItem(AFTER_VERIFY_KEY, JSON.stringify({ path: '/programs/x', at: Date.now() - 25 * 60 * 60 * 1000 }))
    expect(peekAfterVerify()).toBeNull()
  })
})
