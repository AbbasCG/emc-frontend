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

import MarketingMaterialPreviewPage, { PREVIEW_BANNER_TEXT, PREVIEW_CTA_LABEL } from '@/pages/marketing/MarketingMaterialPreviewPage'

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
