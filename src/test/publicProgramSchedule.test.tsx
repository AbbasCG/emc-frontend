import { beforeAll, describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import i18n from '@/i18n'
import ProgramScheduleLine from '@/components/public/course-detail/ProgramScheduleLine'
import PremiumJourney from '@/components/public/course-detail/premium/PremiumJourney'
import type { PublicProgramSchedule } from '@/types'
import { buildJourneySteps, type JourneyInput } from '@/utils/programJourneySteps'
import { pathScheduleLine, programHasStarted, programScheduleLine, programStartLabel, scheduleRows } from '@/utils/publicProgramSchedule'
import PremiumSchedule from '@/components/public/course-detail/premium/PremiumSchedule'
import { deriveCourseDetail } from '@/utils/courseDetailDerived'
import type { Course } from '@/types'

beforeAll(async () => {
  await i18n.changeLanguage('ar')
})

const ar = { language: 'ar' }
const at = (timezone: string) => ({ ...ar, timezone })

/** Tuesday 15 December 2026, 16:00–18:00 in Amsterdam (UTC+1 in winter). */
const workshop: PublicProgramSchedule = {
  confirmed: true,
  timezone: 'Europe/Amsterdam',
  meetings_count: 1,
  first: { starts_at_utc: '2026-12-15T15:00:00Z', ends_at_utc: '2026-12-15T17:00:00Z' },
  last: { starts_at_utc: '2026-12-15T15:00:00Z', ends_at_utc: '2026-12-15T17:00:00Z' },
  next: { starts_at_utc: '2026-12-15T15:00:00Z', ends_at_utc: '2026-12-15T17:00:00Z' },
}

describe('programScheduleLine', () => {
  it('a workshop: day, date and time range in Amsterdam time, the zone named', () => {
    const line = programScheduleLine(workshop, at('Europe/Amsterdam'))
    expect(line.state).toBe('meeting')
    if (line.state !== 'meeting') return
    expect(line.when.day).toBe('الثلاثاء')
    expect(line.when.date).toBe('15 ديسمبر 2026')
    expect(line.when.time).toBe('16:00–18:00')
    expect(line.zoneLabel).toBe('توقيت هولندا')
    expect(line.reference).toBeNull()
  })

  it('a zone where the day changes shows the local day, with the Amsterdam day as a reference', () => {
    // 23:00 Amsterdam = 07:00 next day in Tokyo
    const late: PublicProgramSchedule = { ...workshop, first: { starts_at_utc: '2026-12-15T22:00:00Z', ends_at_utc: '2026-12-15T23:00:00Z' } }
    const line = programScheduleLine(late, at('Asia/Tokyo'))
    expect(line.state).toBe('meeting')
    if (line.state !== 'meeting') return
    expect(line.when.day).toBe('الأربعاء')
    expect(line.when.date).toBe('16 ديسمبر 2026')
    expect(line.when.time).toBe('07:00–08:00')
    expect(line.reference?.date).toBe('15 ديسمبر 2026')
    expect(line.reference?.time).toBe('23:00–00:00')
  })

  it('a multi-session course: first to last day plus the next meeting', () => {
    const course: PublicProgramSchedule = {
      confirmed: true,
      timezone: 'Europe/Amsterdam',
      meetings_count: 3,
      first: { starts_at_utc: '2026-12-01T18:00:00Z', ends_at_utc: '2026-12-01T19:30:00Z' },
      last: { starts_at_utc: '2027-01-05T18:00:00Z', ends_at_utc: '2027-01-05T19:30:00Z' },
      next: { starts_at_utc: '2026-12-22T18:00:00Z', ends_at_utc: '2026-12-22T19:30:00Z' },
    }
    const line = programScheduleLine(course, at('Europe/Amsterdam'))
    expect(line.state).toBe('range')
    if (line.state !== 'range') return
    expect(line.fromDate).toBe('1 ديسمبر 2026')
    expect(line.toDate).toBe('5 يناير 2027')
    expect(line.next?.date).toBe('22 ديسمبر 2026')
    expect(line.next?.time).toBe('19:00–20:30')
  })

  it('a course viewed from Tokyo: local days, the Amsterdam day of the next meeting, and no next once all are over', () => {
    const late: PublicProgramSchedule = {
      confirmed: true,
      timezone: 'Europe/Amsterdam',
      meetings_count: 2,
      first: { starts_at_utc: '2026-12-01T22:00:00Z', ends_at_utc: '2026-12-01T23:00:00Z' },
      last: { starts_at_utc: '2026-12-08T22:00:00Z', ends_at_utc: '2026-12-08T23:00:00Z' },
      next: { starts_at_utc: '2026-12-08T22:00:00Z', ends_at_utc: '2026-12-08T23:00:00Z' },
    }
    const line = programScheduleLine(late, at('Asia/Tokyo'))
    expect(line.state).toBe('range')
    if (line.state !== 'range') return
    expect(line.fromDate).toBe('2 ديسمبر 2026')
    expect(line.zoneLabel).not.toBe('')
    expect(line.next?.date).toBe('9 ديسمبر 2026')
    expect(line.nextReference?.date).toBe('8 ديسمبر 2026')

    const over = programScheduleLine({ ...late, next: null }, at('Asia/Tokyo'))
    expect(over.state === 'range' && over.next === null && over.nextReference === null).toBe(true)
    render(<ProgramScheduleLine line={over} />)
    expect(screen.getByTestId('program-schedule-line').textContent).toContain(over.state === 'range' ? over.zoneLabel : '?')
  })

  it('unconfirmed = «not set yet»; no schedule from the API = hidden', () => {
    expect(programScheduleLine({ ...workshop, confirmed: false }, at('Europe/Amsterdam')).state).toBe('unset')
    expect(programScheduleLine(undefined, at('Europe/Amsterdam')).state).toBe('hidden')
  })

  it('a path: its own dates, hidden when self-paced', () => {
    expect(pathScheduleLine(null, null, 'ar').state).toBe('hidden')
    const line = pathScheduleLine('2027-02-01', '2027-05-30', 'ar')
    expect(line).toEqual({ state: 'dates', fromDate: '1 فبراير 2027', toDate: '30 مايو 2027' })
  })

  it('the journey start follows the confirmed schedule, not a draft start date', () => {
    expect(programStartLabel({ ...workshop, confirmed: false }, '2026-12-15', at('Europe/Amsterdam'))).toBeNull()
    expect(programStartLabel(workshop, null, at('Europe/Amsterdam'))).toBe('15 ديسمبر 2026')
  })
})

describe('ProgramScheduleLine', () => {
  it('renders «الموعد لم يُحدد بعد» when nothing is confirmed', () => {
    render(<ProgramScheduleLine line={{ state: 'unset' }} />)
    expect(screen.getByTestId('program-schedule-line')).toHaveTextContent('الموعد لم يُحدد بعد')
  })

  it('renders the workshop line', () => {
    render(<ProgramScheduleLine line={programScheduleLine(workshop, at('Europe/Amsterdam'))} />)
    const el = screen.getByTestId('program-schedule-line')
    expect(el).toHaveTextContent('الثلاثاء 15 ديسمبر 2026')
    expect(el).toHaveTextContent('16:00–18:00')
    expect(el).toHaveTextContent('توقيت هولندا')
  })

  it('renders nothing when hidden', () => {
    const { container } = render(<ProgramScheduleLine line={{ state: 'hidden' }} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('buildJourneySteps', () => {
  const t = () => i18n.getFixedT('ar')
  const base: JourneyInput = { kind: 'workshop', startLabel: '15 ديسمبر 2026', registrationOpen: true, certificate: { available: false } }

  it('a workshop speaks of «الورشة» and one meeting', () => {
    render(<PremiumJourney steps={buildJourneySteps(base, t())} />)
    const journey = screen.getByTestId('program-journey')
    expect(within(journey).getAllByText('قبل الورشة').length).toBeGreaterThan(0)
    expect(within(journey).getAllByText('أثناء الورشة').length).toBeGreaterThan(0)
    expect(within(journey).getAllByText('إتمام الورشة').length).toBeGreaterThan(0)
    expect(within(journey).getAllByText('التسجيل مفتوح الآن، وموعد الورشة 15 ديسمبر 2026').length).toBeGreaterThan(0)
    expect(within(journey).getAllByText('لقاء واحد تحضره من بدايته إلى نهايته').length).toBeGreaterThan(0)
    expect(journey.textContent).not.toContain('ابدأ التسجيل يبدأ')
  })

  it('a course and a path use their own words; no date = «not set yet»', () => {
    const course = buildJourneySteps({ ...base, kind: 'course', startLabel: null, registrationOpen: false, sessionsLabel: '8 جلسات' }, t())
    expect(course.map((s) => s.phase)).toEqual(['قبل الدورة', 'أثناء الدورة', 'إتمام الدورة'])
    expect(course[0].desc).toBe('الموعد لم يُحدد بعد')
    expect(course[1].desc).toBe('تحضر 8 جلسات')

    const path = buildJourneySteps({ ...base, kind: 'path', startLabel: null, coursesCount: 3, certificate: { available: true } }, t())
    expect(path.map((s) => s.phase)).toEqual(['قبل بدء المسار', 'أثناء المسار', 'إتمام المسار', 'الشهادة'])
    expect(path[1].desc).toContain('(3)')
  })

  it('a workshop with several meetings is not «one meeting»; a start already behind says «بدأت»', () => {
    const many = buildJourneySteps({ ...base, meetingsCount: 3 }, t())
    expect(many[1].desc).toBe('تحضر لقاءات الورشة (3)')
    expect(many[2].desc).toBe('تُختتم الورشة بانتهاء لقاءاتها')
    const started = buildJourneySteps({ ...base, kind: 'course', started: true, startLabel: '10 ديسمبر 2026' }, t())
    expect(started[0].desc).toBe('بدأت الدورة 10 ديسمبر 2026، والتسجيل ما زال مفتوحًا')
    expect(programHasStarted(workshop, new Date('2026-12-15T15:30:00Z'))).toBe(true)
    expect(programHasStarted(workshop, new Date('2026-12-14T12:00:00Z'))).toBe(false)
    expect(programHasStarted({ ...workshop, confirmed: false }, new Date('2027-01-01T00:00:00Z'))).toBe(false)
  })

  it('the completion step uses the stated requirement when there is one', () => {
    const steps = buildJourneySteps({ ...base, completionHint: 'حضور 80% من اللقاءات\nسطر ثانٍ' }, t())
    expect(steps[2].desc).toBe('حضور 80% من اللقاءات')
  })

  it('English and Dutch have the same keys', () => {
    for (const lng of ['en', 'nl']) {
      const steps = buildJourneySteps({ ...base, kind: 'path' }, i18n.getFixedT(lng))
      for (const s of steps) expect(s.phase).not.toMatch(/^programJourney\./)
    }
  })
})

describe('one time on the page: «الجدول والتفاصيل» follows the line under the title', () => {
  const t = (k: string, o?: Record<string, unknown>) => i18n.getFixedT('ar')(k, o) as string
  /** the visible text without the bidi isolates (LRI/FSI/PDI) the card adds */
  const plain = (s: string | null | undefined) => (s ?? '').replace(/[\u2066-\u2069]/gu, '')
  // the workshop was moved: its free-text fields still say the old 16:00–18:00, the confirmed meeting is now Thursday 18:00–20:00
  const moved: PublicProgramSchedule = {
    ...workshop,
    first: { starts_at_utc: '2026-12-17T17:00:00Z', ends_at_utc: '2026-12-17T19:00:00Z' },
    last: { starts_at_utc: '2026-12-17T17:00:00Z', ends_at_utc: '2026-12-17T19:00:00Z' },
    next: { starts_at_utc: '2026-12-17T17:00:00Z', ends_at_utc: '2026-12-17T19:00:00Z' },
  }
  const course = {
    id: 102, title: 'ورشة', slug: 'orsh', type: 'free', price: 0, is_online: true,
    program_type: 'one_session', session_format: 'workshop_single_session',
    start_time: '16:00', end_time: '18:00', study_days: 'الثلاثاء', study_time: '16:00 - 18:00',
    public_schedule: moved,
  } as unknown as Course

  it('the card row has the same words as the hero line, and no stale study days/time', () => {
    const line = programScheduleLine(moved, at('Europe/Amsterdam'))
    const rows = scheduleRows(line, t)
    expect(plain(rows[0].value)).toBe('الخميس 17 ديسمبر 2026 · 18:00–20:00 · توقيت هولندا')
    expect(rows[0].value).toContain('\u206618:00–20:00\u2069')

    render(<><ProgramScheduleLine line={line} /><PremiumSchedule course={course} derived={deriveCourseDetail(course)} scheduleLine={line} /></>)
    const hero = screen.getByTestId('program-schedule-line').textContent?.replace(/\s+/g, ' ').replace(/ ?· ?/g, ' · ').trim()
    expect(hero).toBe(plain(rows[0].value))
    expect(screen.getByTestId('schedule-when')).toHaveTextContent(rows[0].value)
    expect(screen.queryByText('وقت الدراسة')).not.toBeInTheDocument()
    expect(screen.queryByText('أيام الدراسة')).not.toBeInTheDocument()
    expect(document.body.textContent).not.toContain('16:00 - 18:00')
  })

  it('a zone where the day changes shows the same local day in both places, with the Amsterdam reference row', () => {
    const rows = scheduleRows(programScheduleLine(moved, at('Asia/Tokyo')), t)
    expect(rows.map((r) => r.key)).toEqual(['when', 'reference'])
    expect(plain(rows[0].value)).toBe('الجمعة 18 ديسمبر 2026 · 02:00–04:00 · Asia/Tokyo')
    expect(plain(rows[1].value)).toBe('الخميس 17 ديسمبر 2026 · 18:00–20:00')
  })

  it('not confirmed: both places say «not set yet»; the methodology lines drop the free-text time', () => {
    const unset = { ...course, public_schedule: { ...moved, confirmed: false } } as Course
    expect(plain(scheduleRows(programScheduleLine(unset.public_schedule, at('Europe/Amsterdam')), t)[0].value)).toBe('الموعد لم يُحدد بعد')
    const lines = deriveCourseDetail(unset).methodologyLines.join(' | ')
    expect(lines).not.toContain('وقت الدراسة')
    expect(lines).not.toContain('أيام الدراسة')
  })

  it('in English the card row is isolated (<bdi>) so the RTL card does not reorder it', async () => {
    await i18n.changeLanguage('en')
    try {
      const line = programScheduleLine(moved, { timezone: 'Europe/Amsterdam', language: 'en' })
      render(<PremiumSchedule course={course} derived={deriveCourseDetail(course)} scheduleLine={line} />)
      const row = screen.getByTestId('schedule-when')
      const bdi = row.querySelector('bdi')
      expect(bdi).not.toBeNull()
      expect(plain(bdi?.textContent)).toMatch(/^Thursday 17 December 2026 · 18:00–20:00 · /u)
    } finally {
      await i18n.changeLanguage('ar')
    }
  })

  it('an older API (no public_schedule) keeps the card as it was', () => {
    const legacy = { ...course, public_schedule: undefined } as Course
    expect(scheduleRows(programScheduleLine(undefined, at('Europe/Amsterdam')), t)).toEqual([])
    render(<PremiumSchedule course={legacy} derived={deriveCourseDetail(legacy)} scheduleLine={{ state: 'hidden' }} />)
    expect(screen.getByText('وقت الدراسة')).toBeInTheDocument()
  })
})
