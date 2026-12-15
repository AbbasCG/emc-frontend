import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { AxiosError } from 'axios'
import { MemoryRouter, Route, Routes } from 'react-router'

/**
 * «معاينة صفحة الزائر» (/dashboard/marketing/materials/:type/:id/preview), mocked HTTP client: the banner, the SAME public page body
 * for each section (legacy workshop, one-session workshop → program page, course, learning path) with every enroll action disabled
 * and no meeting link, the latest saved cover, the noindex head, and Arabic messages for 403 / 404.
 */
const http = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: { get: http.get, post: vi.fn(), patch: vi.fn(), put: vi.fn() } }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 3, name: 'هبة', role: 'marketing_manager' }, isAuthenticated: true }) }))
vi.mock('@/i18n/useLanguage', () => ({ useLanguage: () => ({ dir: 'rtl', lang: 'ar', language: 'ar' }) }))
const seo = vi.hoisted(() => ({ props: [] as Array<Record<string, unknown>> }))
vi.mock('@/components/public/PublicSeo', () => ({
  default: (p: Record<string, unknown>) => {
    seo.props.push(p)
    return null
  },
}))

import MarketingMaterialPreviewPage, { PREVIEW_BANNER_TEXT, PREVIEW_CTA_LABEL, SCHEDULE_SOURCE_TITLE } from '@/pages/marketing/MarketingMaterialPreviewPage'
import { fetchMaterialPreview, parseScheduleSource } from '@/api/marketingMaterialsApi'

const REGISTRATION = { enabled: false, reason: 'preview', message: 'معاينة فقط — التسجيل غير متاح من صفحة المعاينة.' }

function answer(body: Record<string, unknown>) {
  http.get.mockResolvedValue({ data: { success: true, preview: true, registration: REGISTRATION, public_page_url: null, ...body } })
}

function fail(status: number) {
  http.get.mockRejectedValue(
    new AxiosError('x', String(status), undefined, undefined, { status, statusText: '', headers: {}, config: {} as never, data: { success: false } }),
  )
}

function mount(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/dashboard/marketing/materials/:type/:id/preview" element={<MarketingMaterialPreviewPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

/** Nothing on the page may register, pay or join: no enabled control that says so, no checkout / meeting address. */
function expectNothingRegisters() {
  const enabledActions = [...screen.queryAllByRole('button'), ...screen.queryAllByRole('link')].filter(
    (el) => /سجّل|سجل الآن|التسجيل الآن|اشترك|ادفع|انضم/.test(el.textContent ?? '') && !(el as HTMLButtonElement).disabled,
  )
  expect(enabledActions).toEqual([])
  for (const a of screen.queryAllByRole('link')) {
    expect(a.getAttribute('href') ?? '').not.toMatch(/checkout|register|zoom|meet\.google|\/join/i)
  }
  expect(screen.getAllByText(PREVIEW_CTA_LABEL).length).toBeGreaterThan(0)
}

const workshopData = (over: Record<string, unknown> = {}) => ({
  id: 12,
  title: 'ورشة الإكسل',
  slug: 'orsh-alaksl',
  short_description: 'ورشة تطبيقية',
  description: 'وصف الورشة',
  image_url: 'https://emc.test/storage/workshops/new.png?v=bbb',
  status: 'draft',
  program_type: 'workshop',
  start_date: '2027-01-12',
  start_time: '18:00',
  location_type: 'online',
  is_online: true,
  registration_open: false,
  price: 0,
  is_free: true,
  preview: true,
  registration_disabled: true,
  meeting_link: null,
  join_url: null,
  instructor: { name: 'أحمد علي' },
  ...over,
})

beforeEach(() => {
  http.get.mockReset()
  seo.props = []
})

describe('the visitor-page preview', () => {
  it('a legacy workshop: banner, the public workshop body with the latest cover, registration disabled, noindex', async () => {
    answer({ type: 'workshop', status: 'draft', section: 'workshops', data: workshopData() })
    mount('/dashboard/marketing/materials/workshop/12/preview')

    const banner = await screen.findByTestId('preview-banner')
    expect(banner).toHaveTextContent(PREVIEW_BANNER_TEXT)
    expect(banner).toHaveTextContent(REGISTRATION.message)
    expect(http.get).toHaveBeenCalledWith('/marketing/materials/workshop/12/preview', expect.objectContaining({ skipErrorToast: true }))

    expect((await screen.findAllByRole('heading', { name: 'ورشة الإكسل' })).length).toBeGreaterThan(0)
    const covers = document.querySelectorAll('img[src="https://emc.test/storage/workshops/new.png?v=bbb"]')
    expect(covers.length).toBeGreaterThan(0)
    expectNothingRegisters()
    expect(screen.queryByRole('button', { name: /مشاركة/ })).toBeNull()

    expect(seo.props.at(-1)).toMatchObject({ noIndex: true })
  })

  it('a one-session workshop opens the program page body, as the public page does', async () => {
    answer({
      type: 'workshop',
      status: 'draft',
      section: 'workshops',
      data: workshopData({ program_type: 'one_session', id: 44, title: 'جلسة واحدة عن الإكسل', slug: 'jlsa-aksl' }),
    })
    mount('/dashboard/marketing/materials/workshop/44/preview')

    expect((await screen.findAllByText('جلسة واحدة عن الإكسل')).length).toBeGreaterThan(0)
    expectNothingRegisters()
  })

  it('a course: the public course body with registration disabled', async () => {
    answer({
      type: 'course',
      status: 'draft',
      section: 'courses',
      data: {
        id: 7,
        title: 'دورة تحليل البيانات',
        slug: 'dora-tahlil',
        description: 'وصف الدورة',
        image_url: 'https://emc.test/storage/courses/c.png?v=ccc',
        status: 'draft',
        price: 120,
        is_free: false,
        registration_open: false,
        enrollment_open: false,
        preview: true,
        registration_disabled: true,
      },
    })
    mount('/dashboard/marketing/materials/course/7/preview')

    expect((await screen.findAllByText('دورة تحليل البيانات')).length).toBeGreaterThan(0)
    expectNothingRegisters()
  })

  it('a learning path: the public path body, its enroll actions disabled', async () => {
    answer({
      type: 'path',
      status: 'draft',
      section: 'learning-paths',
      data: { id: 5, title: 'مسار البيانات', slug: 'masar', description: 'وصف', price: 300, enrollment_open: false, courses: [], preview: true },
    })
    mount('/dashboard/marketing/materials/path/5/preview')

    expect((await screen.findAllByText('مسار البيانات')).length).toBeGreaterThan(0)
    const disabled = screen.getAllByTestId('preview-enroll-disabled')
    expect(disabled.length).toBeGreaterThan(0)
    for (const b of disabled) expect(b).toBeDisabled()
    expect(screen.queryByTestId('path-share')).toBeNull()
    expectNothingRegisters()
  })

  it('403 and 404 show Arabic messages', async () => {
    fail(403)
    const { unmount } = mount('/dashboard/marketing/materials/course/7/preview')
    expect(await screen.findByTestId('preview-error')).toHaveTextContent('لا تملك صلاحية معاينة هذه الصفحة.')
    expect(screen.getByTestId('preview-banner')).toHaveTextContent(PREVIEW_BANNER_TEXT)
    unmount()

    fail(404)
    mount('/dashboard/marketing/materials/course/8/preview')
    const error = await screen.findByTestId('preview-error')
    expect(error).toHaveTextContent('العنصر غير موجود أو حُذف.')
    expect(within(error).getByRole('link', { name: 'العودة إلى مواد النشر والروابط' })).toHaveAttribute('href', '/dashboard/marketing/materials')
  })

  it('an unknown type in the address never calls the server', async () => {
    mount('/dashboard/marketing/materials/banner/1/preview')
    expect(await screen.findByTestId('preview-error')).toHaveTextContent('العنصر غير موجود أو حُذف.')
    expect(http.get).not.toHaveBeenCalled()
  })
})

// ─── «مصدر الموعد»: where the date the preview draws comes from (backend schedule_source) ─────────────────────────────────────────────

const sourceOf = (over: Record<string, unknown> = {}) => ({
  source: 'approved_request',
  program_confirmed: null,
  displayed_date: '2027-01-12',
  displayed_time: '18:00',
  timezone: 'Europe/Amsterdam',
  request_id: 31,
  request_status: 'approved',
  approved_date: '2027-01-12',
  approved_time: '18:00',
  differs_from_request: false,
  label_ar: 'الموعد من طلب الورشة المعتمد',
  warning_ar: null,
  ...over,
})

const courseData = (over: Record<string, unknown> = {}) => ({
  id: 7,
  title: 'دورة تحليل البيانات',
  slug: 'dora-tahlil',
  description: 'وصف الدورة',
  status: 'draft',
  price: 0,
  is_free: true,
  registration_open: false,
  preview: true,
  registration_disabled: true,
  ...over,
})

const CONFIRMED = {
  confirmed: true,
  timezone: 'Europe/Amsterdam',
  meetings_count: 1,
  first: { starts_at_utc: '2027-01-12T17:00:00Z', ends_at_utc: '2027-01-12T19:00:00Z' },
  last: { starts_at_utc: '2027-01-12T17:00:00Z', ends_at_utc: '2027-01-12T19:00:00Z' },
  next: { starts_at_utc: '2027-01-12T17:00:00Z', ends_at_utc: '2027-01-12T19:00:00Z' },
}
const UNCONFIRMED = { confirmed: false, timezone: 'Europe/Amsterdam', meetings_count: 0, first: null, last: null, next: null }

function previewCourse(schedule_source: unknown, data: Record<string, unknown> = courseData({ public_schedule: CONFIRMED })) {
  answer({ type: 'course', status: 'draft', section: 'courses', data, ...(schedule_source === undefined ? {} : { schedule_source }) })
  return mount('/dashboard/marketing/materials/course/7/preview')
}

/** «الموعد لم يُحدد بعد» — this file does not load the Arabic bundle, so the key itself may be what is drawn. */
const NOT_SET = /الموعد لم يُحدد بعد|courseDetailsPage\.scheduleLine\.unset/

const chipTexts = () => screen.queryAllByTestId('schedule-source-chip').map((c) => c.textContent)

describe('parseScheduleSource (the preview normalizer)', () => {
  it('reads a full answer as sent', () => {
    expect(parseScheduleSource(sourceOf({ differs_from_request: true, warning_ar: 'تحذير' }))).toEqual({
      source: 'approved_request',
      program_confirmed: null,
      displayed_date: '2027-01-12',
      displayed_time: '18:00',
      timezone: 'Europe/Amsterdam',
      request_id: 31,
      request_status: 'approved',
      approved_date: '2027-01-12',
      approved_time: '18:00',
      differs_from_request: true,
      label_ar: 'الموعد من طلب الورشة المعتمد',
      warning_ar: 'تحذير',
    })
  })

  it('missing, not an object, or an unknown source → null', () => {
    for (const raw of [undefined, null, 'program', 3, [], {}, { source: 'calendar' }, sourceOf({ source: 'PROGRAM' })]) {
      expect(parseScheduleSource(raw)).toBeNull()
    }
  })

  it('wrong field types fall back safely', () => {
    const s = parseScheduleSource({
      source: 'program',
      program_confirmed: 'yes',
      displayed_date: '12/01/2027',
      displayed_time: '6pm',
      timezone: 5,
      request_id: '42',
      request_status: '',
      approved_date: null,
      approved_time: undefined,
      differs_from_request: 'true',
      label_ar: { ar: 'x' },
      warning_ar: '   ',
    })
    expect(s).toEqual({
      source: 'program',
      program_confirmed: null,
      displayed_date: null,
      displayed_time: null,
      timezone: 'Europe/Amsterdam',
      request_id: 42,
      request_status: null,
      approved_date: null,
      approved_time: null,
      differs_from_request: false,
      label_ar: '',
      warning_ar: null,
    })
    expect(parseScheduleSource(sourceOf({ request_id: -3 }))?.request_id).toBeNull()
    expect(parseScheduleSource(sourceOf({ request_id: 'abc' }))?.request_id).toBeNull()
  })

  it('fetchMaterialPreview: an older API without schedule_source → null; a sent one is normalized', async () => {
    answer({ type: 'course', status: 'draft', section: 'courses', data: courseData() })
    const old = await fetchMaterialPreview('course', 7)
    expect(old.ok && old.preview.schedule_source).toBeNull()

    answer({ type: 'course', status: 'draft', section: 'courses', data: courseData(), schedule_source: sourceOf({ source: 'none', request_id: null }) })
    const now = await fetchMaterialPreview('course', 7)
    expect(now.ok && now.preview.schedule_source?.source).toBe('none')
  })
})

/** The blended «no live meeting confirmed yet» words, or their key (the Arabic bundle is not loaded here). */
const LIVE_NOT_SET = /courseDetailsPage\.scheduleLine\.liveUnset|لم يُحدد/

/** The visitor-style words for 2027-01-12 without a time. */
const DATE_ONLY = /12 يناير 2027 — يُعلن الوقت لاحقًا/

/** The staff strip: right under the banner, outside it (not sticky, not in its live region) and outside the visitor body. */
async function strip() {
  const el = await screen.findByTestId('preview-schedule-source')
  const banner = screen.getByTestId('preview-banner')
  expect(banner.contains(el)).toBe(false)
  expect(banner.nextElementSibling).toBe(el)
  expect(el.closest('[role="status"]')).toBeNull()
  expect(el.className).not.toMatch(/\bsticky\b|\bfixed\b/)
  return el
}

/** Text drawn in the visitor body (everything on the page but the staff banner and strip). */
function visitorText(): string {
  const page = screen.getByTestId('material-preview-page').cloneNode(true) as HTMLElement
  page.querySelector('[data-testid="preview-banner"]')?.remove()
  page.querySelector('[data-testid="preview-schedule-source"]')?.remove()
  return page.textContent ?? ''
}

describe('the staff strip «مصدر الموعد»', () => {
  it('an older API (no schedule_source): nothing new, no crash', async () => {
    previewCourse(undefined)
    expect((await screen.findAllByText('دورة تحليل البيانات')).length).toBeGreaterThan(0)
    expect(screen.queryByTestId('preview-schedule-source')).toBeNull()
    expect(screen.getByTestId('material-preview-page')).not.toHaveTextContent(SCHEDULE_SOURCE_TITLE)
  })

  it('approved_request: the label, ONE neutral chip and the request link, in a staff strip under the banner (label never in the body)', async () => {
    previewCourse(sourceOf())
    const note = await strip()
    expect(note.tagName).toBe('ASIDE')
    expect(note).toHaveAccessibleName(SCHEDULE_SOURCE_TITLE)
    expect(within(note).getByTestId('schedule-source-label')).toHaveTextContent('الموعد من طلب الورشة المعتمد')
    expect(chipTexts()).toEqual(['من طلب الورشة المعتمد'])
    expect(within(note).getByTestId('schedule-source-request')).toHaveAttribute('href', '/dashboard/admin/workshop-requests/31')
    expect(screen.queryByTestId('schedule-source-warning')).toBeNull()
    // the confirmed schedule is drawn by the visitor's «when» line, not replaced
    expect(screen.getByTestId('program-schedule-line')).toHaveAttribute('data-state', 'meeting')
    expect(visitorText()).not.toContain('الموعد من طلب الورشة المعتمد')
    expectNothingRegisters()
  })

  it('request_status null (a viewer who may not open the request): «طلب الورشة #id» as plain text, no link', async () => {
    previewCourse(sourceOf({ request_status: null }))
    const note = await strip()
    expect(chipTexts()).toEqual(['من طلب الورشة المعتمد'])
    expect(within(note).getByTestId('schedule-source-request-text')).toHaveTextContent('طلب الورشة #31')
    expect(within(note).queryByTestId('schedule-source-request')).toBeNull()
    expect(within(note).queryByRole('link')).toBeNull()
    expect(document.querySelector('a[href^="/dashboard/admin/workshop-requests"]')).toBeNull()
  })

  it('request_status sent (a viewer who may open the request): «طلب الورشة #id» is a link, never plain text', async () => {
    previewCourse(sourceOf({ request_status: 'final_approved' }))
    const note = await strip()
    expect(within(note).getByRole('link', { name: 'طلب الورشة #31' })).toHaveAttribute('href', '/dashboard/admin/workshop-requests/31')
    expect(within(note).queryByTestId('schedule-source-request-text')).toBeNull()
  })

  it('no request_id: neither a link nor plain text', async () => {
    previewCourse(sourceOf({ source: 'program', program_confirmed: true, request_id: null, request_status: 'final_approved' }))
    const note = await strip()
    expect(within(note).queryByTestId('schedule-source-request')).toBeNull()
    expect(within(note).queryByTestId('schedule-source-request-text')).toBeNull()
  })

  it('program: one chip «من جدول البرنامج», published or not (the label says the rest)', async () => {
    for (const program_confirmed of [false, true]) {
      const { unmount } = previewCourse(sourceOf({ source: 'program', program_confirmed, request_id: null, label_ar: 'الموعد من جدول البرنامج' }))
      await strip()
      expect(chipTexts(), String(program_confirmed)).toEqual(['من جدول البرنامج'])
      unmount()
    }
  })

  it('a learning path (program_confirmed null): the chip reads «من جدول المسار»', async () => {
    answer({
      type: 'path',
      status: 'draft',
      section: 'learning-paths',
      data: { id: 5, title: 'مسار البيانات', slug: 'masar', description: 'وصف', price: 300, enrollment_open: false, courses: [], preview: true },
      schedule_source: sourceOf({ source: 'program', program_confirmed: null, request_id: null, label_ar: 'الموعد من تواريخ المسار' }),
    })
    mount('/dashboard/marketing/materials/path/5/preview')
    await strip()
    expect(chipTexts()).toEqual(['من جدول المسار'])
  })

  it('none: «لا يوجد موعد بعد», and the «when» line keeps «الموعد لم يُحدد بعد»', async () => {
    previewCourse(
      sourceOf({ source: 'none', request_id: null, displayed_date: null, displayed_time: null, label_ar: 'لا يوجد موعد لهذا البرنامج بعد' }),
      courseData({ public_schedule: UNCONFIRMED }),
    )
    await strip()
    expect(chipTexts()).toEqual(['لا يوجد موعد بعد'])
    const line = screen.getByTestId('program-schedule-line')
    expect(line).toHaveAttribute('data-state', 'unset')
    expect(line).toHaveTextContent(NOT_SET)
    expect(screen.getByTestId('schedule-when')).toHaveTextContent(NOT_SET)
  })

  it('differs_from_request: the server warning as a note (role="note"), in a warning style; hidden without the flag', async () => {
    const warning = 'موعد البرنامج (14 يناير) يختلف عن الموعد المعتمد في الطلب (12 يناير).'
    const { unmount } = previewCourse(sourceOf({ source: 'program', program_confirmed: true, differs_from_request: true, warning_ar: warning }))
    const note = await strip()
    const shown = within(note).getByRole('note')
    expect(shown).toHaveAttribute('data-testid', 'schedule-source-warning')
    expect(shown).toHaveTextContent(warning)
    expect(shown.className).toMatch(/orange/)
    expect(visitorText()).not.toContain(warning)
    unmount()

    previewCourse(sourceOf({ source: 'program', program_confirmed: true, differs_from_request: false, warning_ar: warning }))
    await strip()
    expect(screen.queryByTestId('schedule-source-warning')).toBeNull()
  })
})

describe('the visitor body: a date known without its time', () => {
  const STAFF_LABEL = 'الموعد من طلب الورشة المعتمد: 12 يناير 2027 (الوقت لم يُحدد بعد)'

  it('the hero «when» line shows the visitor-style date, never the staff label nor «not set»', async () => {
    previewCourse(sourceOf({ displayed_time: null, approved_time: null, label_ar: STAFF_LABEL }), courseData({ public_schedule: UNCONFIRMED }))
    await strip()
    const line = screen.getByTestId('program-schedule-line')
    expect(line).toHaveAttribute('data-state', 'unset')
    expect(line).toHaveTextContent(DATE_ONLY)
    expect(line).not.toHaveTextContent(NOT_SET)
    expect(visitorText()).not.toContain(STAFF_LABEL)
    expect(within(screen.getByTestId('preview-schedule-source')).getByTestId('schedule-source-label')).toHaveTextContent(STAFF_LABEL)
  })

  it('the schedule card («الجدول والتفاصيل») row shows the same visitor-style date', async () => {
    previewCourse(sourceOf({ displayed_time: null, approved_time: null, label_ar: STAFF_LABEL }), courseData({ public_schedule: UNCONFIRMED }))
    await strip()
    const row = screen.getByTestId('schedule-when')
    expect(row).toHaveTextContent(DATE_ONLY)
    expect(row).not.toHaveTextContent(NOT_SET)
    expect(row).not.toHaveTextContent(STAFF_LABEL)
  })

  it('a time that has no instant (a DST gap): still the date and «يُعلن الوقت لاحقًا» only, no time named', async () => {
    previewCourse(sourceOf({ displayed_date: '2027-03-28', displayed_time: '02:30', label_ar: STAFF_LABEL }), courseData({ public_schedule: UNCONFIRMED }))
    await strip()
    const line = screen.getByTestId('program-schedule-line')
    expect(line).toHaveTextContent(/28 مارس 2027 — يُعلن الوقت لاحقًا/)
    expect(line).not.toHaveTextContent('02:30')
    expect(screen.getByTestId('schedule-when')).toHaveTextContent(/28 مارس 2027 — يُعلن الوقت لاحقًا/)
  })

  it('a blended program with no live meeting confirmed (liveUnset) gets the same note, in the line and the card', async () => {
    previewCourse(
      sourceOf({ displayed_time: null, approved_time: null, label_ar: STAFF_LABEL }),
      courseData({ learning_format: 'blended', public_schedule: UNCONFIRMED }),
    )
    await strip()
    const line = screen.getByTestId('program-schedule-line')
    expect(line).toHaveAttribute('data-state', 'liveUnset')
    expect(line).toHaveTextContent(DATE_ONLY)
    expect(line).not.toHaveTextContent(LIVE_NOT_SET)
    expect(screen.getByTestId('schedule-when')).toHaveTextContent(DATE_ONLY)
    expect(visitorText()).not.toContain(STAFF_LABEL)
  })

  it('no displayed_date: «not set» stays', async () => {
    previewCourse(sourceOf({ displayed_date: null, displayed_time: null }), courseData({ public_schedule: UNCONFIRMED }))
    await strip()
    expect(screen.getByTestId('program-schedule-line')).toHaveTextContent(NOT_SET)
  })
})
