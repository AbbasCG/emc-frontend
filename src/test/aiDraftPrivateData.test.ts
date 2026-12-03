import { describe, expect, it } from 'vitest'
import {
  countByCategory,
  coveredFraction,
  detectInLines,
  detectInText,
  isCovered,
  luhnValid,
  normalizeDigits,
  padBox,
  type OcrLine,
  type PrivateFinding,
} from '@/components/aiDraft/privateData'

// Every value below is FAKE (reserved test domains, documentation numbers, well-known test card numbers).

/** One OCR line made of the given words, laid out left to right, 100px apart. */
const line = (...words: string[]): OcrLine => ({
  words: words.map((text, i) => ({ text, bbox: { x0: i * 100, y0: 10, x1: i * 100 + 90, y1: 30 } })),
})

describe('normalizeDigits / luhnValid', () => {
  it('turns Arabic-Indic and Eastern Arabic-Indic digits into ASCII, keeping the length', () => {
    expect(normalizeDigits('٠٥١٢٣٤٥٦٧٨ ۰۱۲۳۴۵۶۷۸۹')).toBe('0512345678 0123456789')
  })

  it('accepts a Luhn-valid test card and rejects a near miss', () => {
    expect(luhnValid('4111111111111111')).toBe(true)
    expect(luhnValid('4111111111111112')).toBe(false)
    expect(luhnValid('123')).toBe(false)
  })
})

describe('detectInText (the written description: email and phone only)', () => {
  it('finds a fake email and a fake international phone, and names only categories', () => {
    expect(detectInText('تواصل معي demo.student@example.test أو +31 6 12345678')).toEqual(['email', 'phone'])
  })

  it('finds phones with a 00 prefix, a local Saudi shape and Arabic-Indic digits', () => {
    expect(detectInText('اتصل 0031 6 12345678')).toEqual(['phone'])
    expect(detectInText('جوالي 0512345678')).toEqual(['phone'])
    expect(detectInText('جوالي ٠٥١٢٣٤٥٦٧٨')).toEqual(['phone'])
    expect(detectInText('+٣١ ٦ ١٢٣٤٥٦٧٨')).toEqual(['phone'])
  })

  it('does not flag ordinary prose, dates, short numbers or versions', () => {
    expect(detectInText('الزر لا يعمل منذ 2026-12-03 الساعة 10:15 بعد التحديث 4.2.1 وظهر الخطأ 500')).toEqual([])
    expect(detectInText('')).toEqual([])
  })

  it('never returns the matched value', () => {
    const out = detectInText('demo.student@example.test')
    expect(JSON.stringify(out)).not.toContain('example')
  })
})

describe('detectInLines (OCR words): categories and boxes only', () => {
  it('finds an email in one word and returns its box, not its text', () => {
    const findings = detectInLines([line('الطالب:', 'demo.student@example.test')])
    expect(findings).toEqual([{ category: 'email', box: { x0: 100, y0: 10, x1: 190, y1: 30 } }])
    expect(JSON.stringify(findings)).not.toContain('example')
  })

  it('joins a phone split over several words into ONE region spanning all of them', () => {
    const findings = detectInLines([line('الهاتف', '+31', '6', '12345678')])
    expect(findings).toHaveLength(1)
    expect(findings[0].category).toBe('phone')
    expect(findings[0].box).toEqual({ x0: 100, y0: 10, x1: 390, y1: 30 })
  })

  it('sees through the direction marks the OCR engine adds around a mixed-direction word', () => {
    const findings = detectInLines([line('البريد:', '‎demo.student@example.test‏')])
    expect(findings.map((f) => f.category)).toEqual(['email'])
    expect(detectInText('‎+31 6 12345678‏')).toEqual(['phone'])
  })

  it('finds a phone read right to left (reversed word order, the «+» left at the end of its word)', () => {
    // What the engine really returned for «الهاتف: +31 6 12345678» in an Arabic line.
    const findings = detectInLines([line('الهاتف:', '12345678', '316+')])
    expect(findings.map((f) => f.category)).toEqual(['phone'])
    expect(findings[0].box).toEqual({ x0: 100, y0: 10, x1: 290, y1: 30 })
  })

  it('does not report the same region twice when both reading orders match', () => {
    expect(detectInLines([line('+31', '6', '12345678')])).toHaveLength(1)
  })

  it('finds a card number only when the Luhn check passes', () => {
    expect(detectInLines([line('4111', '1111', '1111', '1111')]).map((f) => f.category)).toEqual(['card'])
    expect(detectInLines([line('4111', '1111', '1111', '1112')]).map((f) => f.category)).not.toContain('card')
  })

  it('finds an IBAN, a national / ID number (10 digits from 1 or 2, Emirates ID) and reports each category', () => {
    expect(detectInLines([line('SA03', '8000', '0000', '6080', '1016', '7519')]).map((f) => f.category)).toEqual(['iban'])
    expect(detectInLines([line('الهوية', '1234567890')]).map((f) => f.category)).toEqual(['national_id'])
    expect(detectInLines([line('784-1990-1234567-1')]).map((f) => f.category)).toEqual(['national_id'])
    expect(detectInLines([line('هوية', '١٢٣٤٥٦٧٨٩٠')]).map((f) => f.category)).toEqual(['national_id'])
  })

  it('does not report a phone-prefixed number as an ID, nor a card as a phone', () => {
    expect(detectInLines([line('+966512345678')]).map((f) => f.category)).toEqual(['phone'])
    expect(detectInLines([line('4111111111111111')]).map((f) => f.category)).toEqual(['card'])
  })

  it('stays quiet on a screenshot with ordinary text', () => {
    expect(detectInLines([line('حدث', 'خطأ', 'عند', 'رفع', 'الملف'), line('Error', '500', 'Internal', 'Server', 'Error')])).toEqual([])
  })

  it('counts regions per category for the alerts', () => {
    const f = detectInLines([line('a@example.test'), line('b@example.test'), line('+31612345678')])
    expect(countByCategory(f)).toEqual([
      { category: 'email', count: 2 },
      { category: 'phone', count: 1 },
    ])
  })
})

describe('coverage of a flagged region by the black boxes', () => {
  const finding: PrivateFinding = { category: 'email', box: { x0: 100, y0: 100, x1: 200, y1: 120 } }

  it('is 0 with no boxes and 1 when one box contains the region', () => {
    expect(coveredFraction(finding.box, [])).toBe(0)
    expect(coveredFraction(finding.box, [{ x0: 90, y0: 90, x1: 210, y1: 130 }])).toBe(1)
  })

  it('counts the UNION of overlapping boxes once', () => {
    const half = { x0: 100, y0: 100, x1: 150, y1: 120 }
    expect(coveredFraction(finding.box, [half, half, { x0: 120, y0: 100, x1: 150, y1: 120 }])).toBeCloseTo(0.5)
    expect(coveredFraction(finding.box, [half, { x0: 150, y0: 100, x1: 200, y1: 120 }])).toBeCloseTo(1)
  })

  it('accepts a reversed (dragged right-to-left) rectangle', () => {
    expect(coveredFraction(finding.box, [{ x0: 210, y0: 130, x1: 90, y1: 90 }])).toBe(1)
  })

  it('treats a region as covered only when (almost) all of it is hidden: a visible sliver still blocks', () => {
    expect(isCovered(finding, [{ x0: 100, y0: 100, x1: 190, y1: 120 }])).toBe(false)
    expect(isCovered(finding, [{ x0: 100, y0: 100, x1: 199, y1: 120 }])).toBe(true)
  })

  it('padBox grows a box but never past the picture', () => {
    expect(padBox({ x0: 2, y0: 2, x1: 98, y1: 48 }, 6, 100, 50)).toEqual({ x0: 0, y0: 0, x1: 100, y1: 50 })
  })
})
