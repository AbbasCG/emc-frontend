import { describe, expect, it } from 'vitest'
import { defaultAmbassadorForm } from '@/api/ambassadorApplicationApi'
import {
  latinDigits,
  normalizeAmbassadorForm,
  normalizePhone,
  normalizeSocial,
  normalizeWebsite,
} from '@/lib/ambassadorApply/normalize'

const SERVER_PHONE = /^\+?[0-9]{7,15}$/

describe('normalizePhone', () => {
  it.each([
    ['+967 781681290', '+967781681290'], // the reporter's number
    ['+967 781-681-290', '+967781681290'],
    ['(+966) 50 123 4567', '+966501234567'],
    ['00967 781 681 290', '00967781681290'],
    ['٠٥٠١٢٣٤٥٦٧', '0501234567'], // Arabic-Indic digits from an Arabic keyboard
    ['\u200E+967\u00A0781681290\u200F', '+967781681290'], // direction marks and a no-break space from a paste
    ['  0501.234.567 ', '0501234567'],
  ])('%j → %j and passes the server pattern', (raw, expected) => {
    const value = normalizePhone(raw)
    expect(value).toBe(expected)
    expect(SERVER_PHONE.test(value)).toBe(true)
  })

  it('keeps a value that is not a phone number for the check to report', () => {
    expect(normalizePhone('abc 123')).toBe('abc123')
    expect(SERVER_PHONE.test(normalizePhone('abc 123'))).toBe(false)
  })

  it('latinDigits converts Persian digits too', () => {
    expect(latinDigits('۱۲۳')).toBe('123')
  })
})

describe('normalizeSocial', () => {
  it('turns a handle (with or without @) into the platform profile address', () => {
    expect(normalizeSocial('social_instagram', '@john.doe')).toBe('https://instagram.com/john.doe')
    expect(normalizeSocial('social_instagram', 'john_doe')).toBe('https://instagram.com/john_doe')
    expect(normalizeSocial('social_tiktok', '@dancer')).toBe('https://tiktok.com/@dancer')
    expect(normalizeSocial('social_linkedin', 'jane-doe')).toBe('https://linkedin.com/in/jane-doe')
    expect(normalizeSocial('social_facebook', '@page.name')).toBe('https://facebook.com/page.name')
    expect(normalizeSocial('social_github', 'octocat')).toBe('https://github.com/octocat')
  })

  it('adds https:// to an address typed without a scheme', () => {
    expect(normalizeSocial('social_linkedin', 'linkedin.com/in/jane')).toBe('https://linkedin.com/in/jane')
    expect(normalizeSocial('social_facebook', 'facebook.com/someone')).toBe('https://facebook.com/someone')
    expect(normalizeSocial('social_github', 'github.com/octocat')).toBe('https://github.com/octocat')
    expect(normalizeSocial('social_instagram', 'www.instagram.com/x')).toBe('https://www.instagram.com/x')
  })

  it('keeps a full address and an empty value as they are', () => {
    expect(normalizeSocial('social_instagram', ' https://instagram.com/a ')).toBe('https://instagram.com/a')
    expect(normalizeSocial('social_instagram', 'http://instagram.com/a')).toBe('http://instagram.com/a')
    expect(normalizeSocial('social_tiktok', '   ')).toBe('')
  })

  it('leaves something that is neither a handle nor an address for the check to report', () => {
    expect(normalizeSocial('social_instagram', 'أحمد علي')).toBe('أحمد علي')
    expect(normalizeSocial('social_instagram', '-')).toBe('-')
    expect(normalizeSocial('social_instagram', '._')).toBe('._')
  })

  it('never turns a «none» placeholder into a profile link', () => {
    for (const word of ['none', 'No', 'NOPE', 'nil', 'null', 'na', 'NaN', 'nothing', 'empty', 'non', 'x', 'xx', 'XXX', '@none']) {
      expect(normalizeSocial('social_github', word)).toBe(word)
    }
  })

  it('adds https:// only when the host part has a dot', () => {
    expect(normalizeSocial('social_linkedin', 'linkedin/in/jane')).toBe('linkedin/in/jane')
    expect(normalizeSocial('social_instagram', 'm.instagram.com')).toBe('https://m.instagram.com')
  })

  it('strips the invisible marks a paste leaves (U+061C, U+200B-U+200D, U+2060)', () => {
    expect(normalizeSocial('social_instagram', '\u200B@sara\u2060')).toBe('https://instagram.com/sara')
    expect(normalizePhone('\u061C+967\u200C781681290\u200D')).toBe('+967781681290')
    expect(normalizeWebsite('\u200Bexample.com')).toBe('https://example.com')
  })
})

describe('normalizeWebsite', () => {
  it('adds https:// to a bare host and keeps a full address', () => {
    expect(normalizeWebsite('example.com/me')).toBe('https://example.com/me')
    expect(normalizeWebsite('https://example.com')).toBe('https://example.com')
    expect(normalizeWebsite('')).toBe('')
  })
})

describe('normalizeAmbassadorForm', () => {
  it('trims every text, folds the name, cleans lists and keeps files', () => {
    const cv = new File(['%PDF-'], 'cv.pdf', { type: 'application/pdf' })
    const out = normalizeAmbassadorForm({
      ...defaultAmbassadorForm,
      full_name: '  سارة   محمد ',
      email: ' \u200Bsara@example.com\u2060 ',
      mobile_phone: '+967 781 681 290',
      social_instagram: '@sara',
      weekly_hours_available: ' ١٠ ',
      certifications: ['  AWS  ', '', '   ', 'Scrum'],
      cv_file: cv,
    })
    expect(out.full_name).toBe('سارة محمد')
    expect(out.email).toBe('sara@example.com')
    expect(out.mobile_phone).toBe('+967781681290')
    expect(out.social_instagram).toBe('https://instagram.com/sara')
    expect(out.weekly_hours_available).toBe('10')
    expect(out.certifications).toEqual(['AWS', 'Scrum'])
    expect(out.cv_file).toBe(cv)
  })

  it('does not change the object it was given', () => {
    const input = { ...defaultAmbassadorForm, mobile_phone: '+967 1' }
    normalizeAmbassadorForm(input)
    expect(input.mobile_phone).toBe('+967 1')
  })
})
