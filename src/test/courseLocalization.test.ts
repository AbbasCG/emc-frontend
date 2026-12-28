import { describe, expect, it } from 'vitest'
import type { Course } from '@/types'
import {
  allCourseTitles,
  courseDeliveryLabel,
  courseLevelLabel,
  courseStatusLabel,
  formatLocalizedNumber,
  formatLocalizedPrice,
  intlLocaleFor,
  normalizeCourseLocale,
  programLanguageCode,
  programLanguageLabel,
  resolveCourseDeliveryKind,
  resolveCourseDescription,
  resolveCourseLongDescription,
  resolveCourseTitle,
  type TranslateFn,
} from '@/utils/courseLocalization'
import { formatDuration, formatPrice, formatSchedule, formatSingleDate } from '@/utils/course'
import {
  formatPublicCount,
  formatPublicDate,
  formatPublicTime,
  formatSessionDuration,
  formatStudyTime,
} from '@/utils/publicDetailFormat'
import { formatProgramScheduleDate, formatProgramScheduleTime } from '@/utils/programSchedule'
import { resolveCourseStatusLabel } from '@/utils/courseEnded'

/** A program as the backend will send it once translations land. */
const translated: Pick<Course, 'title' | 'short_description' | 'description' | 'translations'> = {
  title: 'عنوان قديم',
  short_description: 'وصف قديم',
  description: 'وصف طويل قديم',
  translations: {
    ar: { title: 'أساسيات البرمجة', short_description: 'ابدأ من الصفر', description: 'وصف عربي طويل' },
    en: { title: 'Programming Basics', short_description: 'Start from zero', description: 'Long English description' },
    nl: { title: 'Basis Programmeren', short_description: 'Begin vanaf nul', description: 'Lange Nederlandse beschrijving' },
  },
}

/** Today's single-language row: no translations at all. */
const legacy = { title: 'دورة حالية', short_description: 'وصف حالي', description: null }

describe('resolveCourseTitle / Description — selected → en → ar → legacy', () => {
  it('reads the selected language when present', () => {
    expect(resolveCourseTitle(translated, 'ar')).toEqual({ text: 'أساسيات البرمجة', locale: 'ar' })
    expect(resolveCourseTitle(translated, 'en')).toEqual({ text: 'Programming Basics', locale: 'en' })
    expect(resolveCourseTitle(translated, 'nl')).toEqual({ text: 'Basis Programmeren', locale: 'nl' })
    expect(resolveCourseDescription(translated, 'nl').text).toBe('Begin vanaf nul')
  })

  it('falls back to en before ar when the selected language is missing', () => {
    const noNl = { ...translated, translations: { ar: translated.translations?.ar, en: translated.translations?.en } }
    expect(resolveCourseTitle(noNl, 'nl')).toEqual({ text: 'Programming Basics', locale: 'en' })
  })

  it('falls back to ar when selected and en are missing', () => {
    const onlyAr = { ...translated, translations: { ar: translated.translations?.ar } }
    expect(resolveCourseTitle(onlyAr, 'nl')).toEqual({ text: 'أساسيات البرمجة', locale: 'ar' })
    expect(resolveCourseTitle(onlyAr, 'en')).toEqual({ text: 'أساسيات البرمجة', locale: 'ar' })
  })

  it('treats empty/whitespace copy as missing and keeps falling back', () => {
    const blankNl = {
      ...translated,
      translations: { ...translated.translations, nl: { title: '   ', short_description: '' } },
    }
    expect(resolveCourseTitle(blankNl, 'nl').text).toBe('Programming Basics')
    expect(resolveCourseDescription(blankNl, 'nl').text).toBe('Start from zero')
  })

  it('keeps legacy single-language rows rendering exactly as before, in every interface language', () => {
    for (const lang of ['ar', 'en', 'nl']) {
      expect(resolveCourseTitle(legacy, lang)).toEqual({ text: 'دورة حالية', locale: null })
      expect(resolveCourseDescription(legacy, lang)).toEqual({ text: 'وصف حالي', locale: null })
    }
  })

  it('uses the legacy field before a remaining language, and never returns blank while copy exists', () => {
    const onlyNl = { title: 'عنوان قديم', translations: { nl: { title: 'Alleen Nederlands' } } }
    expect(resolveCourseTitle(onlyNl, 'ar')).toEqual({ text: 'عنوان قديم', locale: null })
    const noLegacy = { title: '', translations: { nl: { title: 'Alleen Nederlands' } } }
    expect(resolveCourseTitle(noLegacy, 'ar')).toEqual({ text: 'Alleen Nederlands', locale: 'nl' })
    expect(resolveCourseTitle({ title: '' }, 'en')).toEqual({ text: '', locale: null })
  })

  it('description prefers the selected language long text over another language short text', () => {
    const row = {
      title: 'x',
      short_description: null,
      translations: {
        en: { short_description: 'English short' },
        nl: { description: 'Nederlandse lange beschrijving' },
      },
    }
    expect(resolveCourseDescription(row, 'nl')).toEqual({ text: 'Nederlandse lange beschrijving', locale: 'nl' })
    expect(resolveCourseLongDescription(translated, 'en').text).toBe('Long English description')
  })

  it('survives malformed payloads without throwing', () => {
    const malformed = { title: 'T', translations: 'nope' } as never
    expect(resolveCourseTitle(malformed, 'en').text).toBe('T')
    const malformedEntry = { title: 'T', translations: { en: { title: 42 } } } as never
    expect(resolveCourseTitle(malformedEntry, 'en').text).toBe('T')
  })

  it('normalizes language tags and collects every title for classification', () => {
    expect(normalizeCourseLocale('en-US')).toBe('en')
    expect(normalizeCourseLocale('NL_nl')).toBe('nl')
    expect(normalizeCourseLocale('fr')).toBeNull()
    expect(normalizeCourseLocale(null)).toBeNull()
    expect(intlLocaleFor('en')).toBe('en-GB')
    expect(allCourseTitles(translated)).toContain('أساسيات البرمجة')
    expect(allCourseTitles(translated)).toContain('Basis Programmeren')
  })
})

describe('programLanguageLabel — delivery language named in the interface language', () => {
  it('names codes through Intl.DisplayNames', () => {
    expect(programLanguageLabel('ar', 'ar')).toBe('العربية')
    expect(programLanguageLabel('ar', 'en')).toBe('Arabic')
    expect(programLanguageLabel('en', 'nl')).toBe('Engels')
    expect(programLanguageLabel('nl', 'en')).toBe('Dutch')
    expect(programLanguageLabel('nl-NL', 'ar')).toBe('الهولندية')
  })

  it('accepts names and lists, shows free text as sent, and hides empties', () => {
    expect(programLanguageCode('Arabic')).toBe('ar')
    expect(programLanguageCode('Nederlands')).toBe('nl')
    expect(programLanguageLabel('ar,en', 'en')).toBe('Arabic and English')
    expect(programLanguageLabel('العربية والإنجليزية', 'en')).toBe('العربية والإنجليزية')
    expect(programLanguageLabel('', 'en')).toBeNull()
    expect(programLanguageLabel(null, 'en')).toBeNull()
  })
})

/** A t() that echoes a dictionary, and the key itself when missing (i18next behaviour). */
const dictionary: Record<string, string> = {
  'courseDetailsPage.levels.beginner': 'Beginner',
  'courseDetailsPage.levels.intermediate': 'Intermediate',
  'home.card.levels.all': 'All Levels',
  'shared.schedule.live': 'Live now',
  'shared.schedule.ended': 'Ended',
  'shared.status.published': 'Published',
  'home.card.online': 'Online',
  'home.card.onsite': 'In-Person',
  'coursesPage.deliveryHybrid': 'Hybrid',
}
const t: TranslateFn = (key) => dictionary[key] ?? key

describe('code labels — codes go through i18n, backend text passes through', () => {
  it('translates level codes and keeps free text', () => {
    expect(courseLevelLabel('beginner', t)).toBe('Beginner')
    expect(courseLevelLabel('Intermediate', t)).toBe('Intermediate')
    expect(courseLevelLabel('all_levels', t)).toBe('All Levels')
    expect(courseLevelLabel('مبتدئ إلى متوسط', t)).toBe('مبتدئ إلى متوسط')
    expect(courseLevelLabel('A1-A2', t)).toBe('A1-A2')
    expect(courseLevelLabel(null, t)).toBeNull()
  })

  it('translates status codes and keeps free text', () => {
    expect(courseStatusLabel('live', t)).toBe('Live now')
    expect(courseStatusLabel('published', t)).toBe('Published')
    expect(courseStatusLabel('قيد المراجعة', t)).toBe('قيد المراجعة')
    expect(resolveCourseStatusLabel({ status: 'published', is_ended: true }, t)).toBe('Ended')
    expect(resolveCourseStatusLabel({ status: 'published' }, t)).toBe('Published')
    expect(resolveCourseStatusLabel({}, t)).toBeNull()
  })

  it('resolves attendance from codes before the flag, and reads the flag strictly', () => {
    expect(resolveCourseDeliveryKind({ delivery_type: 'hybrid', is_online: true })).toBe('hybrid')
    expect(resolveCourseDeliveryKind({ location_type: 'in-person' })).toBe('onsite')
    expect(resolveCourseDeliveryKind({ session_format: 'online' })).toBe('online')
    expect(resolveCourseDeliveryKind({ is_online: '0' })).toBe('onsite')
    expect(resolveCourseDeliveryKind({ is_online: 1 })).toBe('online')
    expect(resolveCourseDeliveryKind({})).toBeNull()
    expect(courseDeliveryLabel({ delivery_type: 'hybrid' }, t)).toBe('Hybrid')
    expect(courseDeliveryLabel({ is_online: false }, t)).toBe('In-Person')
    expect(courseDeliveryLabel({ session_format: 'لقاءات مباشرة تفاعلية' }, t)).toBe('لقاءات مباشرة تفاعلية')
    expect(courseDeliveryLabel({}, t)).toBeNull()
  })
})

describe('Intl formatting per interface language', () => {
  it('formats prices per language instead of always Dutch', () => {
    expect(formatLocalizedPrice(1250, 'en')).toBe('€1,250')
    expect(formatLocalizedPrice(1250, 'nl')).toContain('1.250')
    expect(formatLocalizedPrice(1250, 'ar')).toContain('1,250')
    expect(formatLocalizedPrice('50', 'en', 'USD')).toContain('50')
    expect(formatLocalizedPrice(null, 'en')).toBe('')
    expect(formatLocalizedPrice('abc', 'en')).toBe('')
    // formatPrice: localized with a language, legacy Dutch + «مدفوعة» without one.
    expect(formatPrice(1250, 'en')).toBe('€1,250')
    expect(formatPrice('', 'en')).toBe('')
    expect(formatPrice('')).toBe('مدفوعة')
    expect(formatPrice(1250)).toContain('1.250')
  })

  it('formats numbers with per-language grouping', () => {
    expect(formatLocalizedNumber(1250, 'en')).toBe('1,250')
    expect(formatLocalizedNumber(1250, 'nl')).toBe('1.250')
    expect(formatLocalizedNumber(1250, 'ar')).toBe('1,250')
    expect(formatPublicCount(1250, 'plekken', 'nl')).toBe('1.250 plekken')
    expect(formatPublicCount(12, 'seats', 'en')).toBe('12 seats')
    expect(formatPublicCount(0, 'seats', 'en')).toBe('')
  })

  it('formats dates and times per language, Amsterdam wall time', () => {
    const ms = Date.parse('2026-12-17T18:00:00Z') // 19:00 in Amsterdam
    expect(formatProgramScheduleDate(ms, 'en')).toBe('17 December 2026')
    expect(formatProgramScheduleDate(ms, 'nl')).toBe('17 december 2026')
    expect(formatProgramScheduleDate(ms, 'ar')).toContain('ديسمبر')
    expect(formatProgramScheduleTime(ms, 'en')).toBe('19:00')
    expect(formatProgramScheduleTime(ms, 'nl')).toBe('19:00')
    expect(formatProgramScheduleTime(ms)).toBe('19:00')

    expect(formatSingleDate('2026-12-17', 'en')).toBe('17 December 2026')
    expect(formatSingleDate(null, 'en', 'To be announced')).toBe('To be announced')
    expect(formatSchedule('2026-12-01', '2026-12-17', 'en')).toContain('Dec')
    expect(formatDuration('2026-12-01', '2026-12-15', 'en')).toBe('2 weeks')
    expect(formatDuration('2026-12-01', '2026-12-15', 'nl')).toBe('2 weken')
    expect(formatDuration('2026-12-01', '2026-12-08')).toBe('1 أسبوع')

    expect(formatPublicDate('2026-12-17T18:00:00Z', 'en')).toBe('17 December 2026')
    expect(formatPublicTime('15:00', 'en')).toBe('15:00')
    expect(formatPublicTime('15:00', 'nl')).toBe('15:00')
    expect(formatPublicTime('15:00')).toContain('م')
    expect(formatStudyTime('15:00', 'en', 'Netherlands time')).toBe('15:00 Netherlands time')
    expect(formatSessionDuration(2, 'en')).toBe('2 hours')
    expect(formatSessionDuration(2, 'nl')).toBe('2 uur')
    expect(formatSessionDuration(2, 'ar')).toBe('ساعتان')
  })
})
