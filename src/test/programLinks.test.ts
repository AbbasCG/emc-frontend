import { describe, expect, it } from 'vitest'
import { displayProgramPath, displayProgramUrl, programPath, programUrl, programUrlFromBase, sameSlug, whatsAppShareUrl, withSource, workshopDetailPath } from '@/utils/programLinks'
import { defaultSlugFromTitle, PROGRAM_SLUG_MAX, programSlugInputPreview, programSlugPreview, slugifyProgramName } from '@/pages/super-admin/crud/programs/programConsoleUtils'
import { programPageHrefFromSuggestion } from '@/utils/registrationSource'
import { meetingShareUrl } from '@/api/programAdminApi'

const AR = 'التسويق-الرقمي'
const AR_ENC = encodeURIComponent(AR)

describe('programLinks: one builder for every program link', () => {
  it('programPath encodes an Arabic slug and the meeting code', () => {
    expect(programPath(AR)).toBe(`/programs/${AR_ENC}`)
    expect(programPath('digital-marketing', 'AB12CD')).toBe('/programs/digital-marketing/sessions/AB12CD')
    expect(programPath(AR, 'A B')).toBe(`/programs/${AR_ENC}/sessions/A%20B`)
    expect(programPath('x', null)).toBe('/programs/x')
  })

  it('programUrl is absolute on this origin, optionally marked with a source', () => {
    expect(programUrl(AR)).toBe(`${window.location.origin}/programs/${AR_ENC}`)
    expect(programUrl(AR, 'AB12CD', { src: 'wa' })).toBe(`${window.location.origin}/programs/${AR_ENC}/sessions/AB12CD?src=wa`)
  })

  it('programUrlFromBase gives the real (encoded) address from an API address, encoded or not', () => {
    expect(programUrlFromBase(`https://emc.test/programs/${AR}`)).toBe(`https://emc.test/programs/${AR_ENC}`)
    expect(programUrlFromBase(`https://emc.test/programs/${AR_ENC}/`, 'AB12CD')).toBe(`https://emc.test/programs/${AR_ENC}/sessions/AB12CD`)
    expect(meetingShareUrl(`https://emc.test/programs/${AR}`, 'ZX98YW')).toBe(`https://emc.test/programs/${AR_ENC}/sessions/ZX98YW`)
  })

  it('withSource adds or replaces src and keeps the rest', () => {
    expect(withSource('https://emc.test/programs/x', 'wa')).toBe('https://emc.test/programs/x?src=wa')
    expect(withSource('https://emc.test/programs/x?src=dashboard&a=1#top', 'wa')).toBe('https://emc.test/programs/x?src=wa&a=1#top')
    expect(withSource(`/programs/${AR_ENC}`, 'dashboard')).toBe(`/programs/${AR_ENC}?src=dashboard`)
    expect(programPageHrefFromSuggestion(AR)).toBe(`/programs/${AR_ENC}?src=dashboard`)
  })

  it('displayProgramUrl decodes for people and never throws on a malformed address', () => {
    expect(displayProgramUrl(`https://emc.test/programs/${AR_ENC}`)).toBe(`https://emc.test/programs/${AR}`)
    expect(displayProgramUrl('https://emc.test/programs/%E0%A4%A')).toBe('https://emc.test/programs/%E0%A4%A')
  })

  it('displayProgramPath shows the readable path without the origin', () => {
    expect(displayProgramPath(`http://127.0.0.1:5210/programs/${AR_ENC}/sessions/AB12CD?src=wa`)).toBe(`/programs/${AR}/sessions/AB12CD?src=wa`)
    expect(displayProgramPath(`/programs/${AR_ENC}`)).toBe(`/programs/${AR}`)
  })

  it('the WhatsApp link carries the title and the real address marked src=wa', () => {
    const real = `https://emc.test/programs/${AR_ENC}`
    const wa = whatsAppShareUrl('ورشة التسويق', real)
    expect(wa.startsWith('https://wa.me/?text=')).toBe(true)
    expect(decodeURIComponent(wa.slice('https://wa.me/?text='.length))).toBe(`ورشة التسويق\n${real}?src=wa`)
  })

  it('workshopDetailPath: a one-session workshop opens its program page, a legacy or untyped workshop its own page', () => {
    expect(workshopDetailPath({ slug: 'فيتامين-د', program_type: 'one_session' })).toBe(`/courses/${encodeURIComponent('فيتامين-د')}`)
    expect(workshopDetailPath({ slug: 'old', program_type: 'workshop' })).toBe('/workshops/old')
    expect(workshopDetailPath({ slug: 'old', program_type: ' Workshop ' })).toBe('/workshops/old')
    expect(workshopDetailPath({ slug: 'old' })).toBe('/workshops/old')
    expect(workshopDetailPath({ slug: 'old', program_type: null })).toBe('/workshops/old')
  })

  it('sameSlug compares in NFC', () => {
    expect(sameSlug('café', 'café')).toBe(true)
    expect(sameSlug('a', 'b')).toBe(false)
  })
})

describe('slugifyProgramName / defaultSlugFromTitle: the server rule, mirrored', () => {
  it.each([
    ['التسويق الرقمي', 'التسويق-الرقمي'],
    ['Digital Marketing', 'digital-marketing'],
    ['ورشة Excel للمبتدئين', 'ورشة-excel-للمبتدئين'],
    ['دَوْرَةُ البَرْمَجَة', 'دورة-البرمجة'],
    ['دورة ـــ التصميم', 'دورة-التصميم'],
    ['ورشة ٢٠٢٦', 'ورشة-2026'],
    ['ورشة ۱۲', 'ورشة-12'],
    ['Café Crème', 'cafe-creme'],
    ['  --Hello,   World!!  ', 'hello-world'],
    ['ما هو الذكاء الاصطناعي؟', 'ما-هو-الذكاء-الاصطناعي'],
    ['C++ & Python: 101', 'c-python-101'],
    ['إدارة المشاريع', 'إدارة-المشاريع'],
    ['Straße', 'strasse'],
    ['Ærø Œuvre', 'aero-oeuvre'],
    ['ＡＢＣ１２', 'abc12'],
    ['ػكلمة', 'ػكلمة'],
    ['دورةٮعربيةۮنص', 'دورة-عربية-نص'],
    ['ﻻﺍ', 'لاا'],
    ['دورة 🎉 «جديدة»', 'دورة-جديدة'],
  ])('%s → %s', (title, slug) => {
    expect(slugifyProgramName(title)).toBe(slug)
    expect(defaultSlugFromTitle(title)).toBe(slug)
  })

  it('marks letters the server transliterates as not exactly known', () => {
    expect(programSlugPreview('ورشة Excel').exact).toBe(true)
    expect(programSlugPreview('Курс Excel').exact).toBe(false)
    expect(programSlugPreview('日本語').exact).toBe(false)
  })

  it('a typed, pasted percent-encoded slug is decoded first, like the server', () => {
    expect(programSlugInputPreview(encodeURIComponent('التسويق-الرقمي'))).toEqual({ slug: 'التسويق-الرقمي', exact: true })
    expect(programSlugInputPreview('100%')).toEqual({ slug: '100', exact: true })
  })

  it('keeps a whole word when the cut falls right before a hyphen', () => {
    const exact = `${'a'.repeat(PROGRAM_SLUG_MAX)}-tail`
    expect(slugifyProgramName(exact)).toBe('a'.repeat(PROGRAM_SLUG_MAX))
  })

  it('cuts a long name at a hyphen within the maximum', () => {
    const s = slugifyProgramName(Array.from({ length: 30 }, (_, i) => `word${i}`).join(' '))
    expect(s.length).toBeLessThanOrEqual(PROGRAM_SLUG_MAX)
    expect(s.endsWith('-')).toBe(false)
    expect(s.startsWith('word0-word1-')).toBe(true)
    expect(/word\d+$/.test(s)).toBe(true)
  })

  it('falls back to the server fallback only when nothing usable is left', () => {
    expect(slugifyProgramName('!!! ؟؟')).toBe('')
    expect(defaultSlugFromTitle('!!!')).toBe('program')
    expect(defaultSlugFromTitle('AI')).toBe('ai')
  })
})
