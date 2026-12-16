import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import apiClient from '@/api/axios'
import {
  downloadPresenterPhoto,
  fetchMaterialPreview,
  materialImageError,
  MATERIAL_IMAGE_MAX_BYTES,
  parseScheduleSource,
  PRESENTER_PHOTO_UNAVAILABLE,
  PresenterPhotoError,
} from '@/api/marketingMaterialsApi'

/**
 * «مواد النشر والروابط» API paths outside the links phase that had no direct test: the visitor-page preview (answer, unreadable
 * answer, Arabic failures), its `schedule_source`, the image rules, and the presenter photo download (file name, blob JSON errors).
 * Invented data only.
 */

vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
const get = vi.mocked(apiClient.get)

const axiosErr = (status: number, data: unknown) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } })

beforeEach(() => {
  get.mockReset()
})

describe('the visitor-page preview', () => {
  it('reads the answer: section, disabled registration, public page and the schedule source', async () => {
    get.mockResolvedValueOnce({
      data: {
        type: 'workshop',
        status: 'draft',
        section: 'workshops',
        registration: { enabled: true, reason: 'preview_only', message: '' },
        public_page_url: 'https://emc.test/workshops/t',
        data: { title: 'ورشة تجريبية' },
        schedule_source: { source: 'approved_request', program_confirmed: false, displayed_date: '2026-12-20', displayed_time: '19:00', request_id: '7', label_ar: 'من الطلب المعتمد', warning_ar: ' ' },
      },
    })

    const r = await fetchMaterialPreview('workshop', 12)

    expect(get).toHaveBeenCalledWith('/marketing/materials/workshop/12/preview', expect.objectContaining({ skipErrorToast: true }))
    expect(r).toMatchObject({
      ok: true,
      preview: {
        type: 'workshop',
        status: 'draft',
        section: 'workshops',
        registration: { enabled: false, reason: 'preview_only', message: expect.stringContaining('معاينة فقط') },
        public_page_url: 'https://emc.test/workshops/t',
        schedule_source: { source: 'approved_request', request_id: 7, displayed_time: '19:00', timezone: 'Europe/Amsterdam', warning_ar: null },
      },
    })
  })

  it('an unreadable answer and every failure come back as Arabic text, never a throw', async () => {
    get.mockResolvedValueOnce({ data: { section: 'elsewhere', data: {} } })
    await expect(fetchMaterialPreview('course', 3)).resolves.toEqual({ ok: false, status: null, message: 'تعذّر قراءة بيانات المعاينة.' })
    get.mockResolvedValueOnce({ data: null })
    await expect(fetchMaterialPreview('course', 3)).resolves.toMatchObject({ ok: false })

    for (const [status, text] of [
      [404, 'العنصر غير موجود'],
      [403, 'لا تملك صلاحية'],
      [401, 'انتهت الجلسة'],
      [500, 'تعذّر تحميل المعاينة'],
    ] as const) {
      get.mockRejectedValueOnce(axiosErr(status, {}))
      const r = await fetchMaterialPreview('path', 4)
      expect(r).toMatchObject({ ok: false, status, message: expect.stringContaining(text) })
    }
    get.mockRejectedValueOnce(new Error('Network Error'))
    await expect(fetchMaterialPreview('path', 4)).resolves.toMatchObject({ ok: false, status: null })
  })

  it('reads the schedule source defensively', () => {
    expect(parseScheduleSource(null)).toBeNull()
    expect(parseScheduleSource([])).toBeNull()
    expect(parseScheduleSource({ source: 'guess' })).toBeNull()
    expect(parseScheduleSource({ source: 'program', program_confirmed: 'yes', displayed_date: '20/12/2026', displayed_time: '7pm', request_id: 0, differs_from_request: 1 })).toEqual({
      source: 'program',
      program_confirmed: null,
      displayed_date: null,
      displayed_time: null,
      timezone: 'Europe/Amsterdam',
      request_id: null,
      request_status: null,
      approved_date: null,
      approved_time: null,
      differs_from_request: false,
      label_ar: '',
      warning_ar: null,
    })
  })
})

describe('the image rules', () => {
  const file = (name: string, type: string, size: number) => {
    const f = new File(['x'], name, { type })
    Object.defineProperty(f, 'size', { value: size })

    return f
  }

  it('accepts JPG / PNG / WEBP / GIF up to 4 MB and says why anything else is refused', () => {
    expect(materialImageError(file('poster.png', 'image/png', 1000))).toBeNull()
    expect(materialImageError(file('poster.webp', '', 1000))).toBeNull()
    expect(materialImageError(file('poster.pdf', 'application/pdf', 1000))).toContain('JPG')
    expect(materialImageError(file('poster.png', 'image/svg+xml', 1000))).toContain('JPG')
    expect(materialImageError(file('poster.jpg', 'image/jpeg', 0))).toBe('الملف المرفوع فارغ.')
    expect(materialImageError(file('poster.jpg', 'image/jpeg', MATERIAL_IMAGE_MAX_BYTES + 1))).toContain('4 ميجابايت')
  })
})

describe('the presenter photo download', () => {
  let click: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.useFakeTimers()
    URL.createObjectURL = vi.fn(() => 'blob:emc-test')
    URL.revokeObjectURL = vi.fn()
    click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  afterEach(() => {
    click.mockRestore()
    vi.useRealTimers()
  })

  it('saves the blob under the server’s file name (RFC 5987 name first, then the plain one, then a fallback)', async () => {
    get.mockResolvedValueOnce({ data: new Blob(['img']), headers: { 'content-disposition': "attachment; filename*=UTF-8''%D8%B5%D9%88%D8%B1%D8%A9.jpg" } })
    await expect(downloadPresenterPhoto('workshop', 12)).resolves.toBe('صورة.jpg')
    expect(click).toHaveBeenCalledTimes(1)
    vi.runAllTimers()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:emc-test')

    get.mockResolvedValueOnce({ data: new Blob(['img']), headers: { 'Content-Disposition': 'attachment; filename="presenter.png"' } })
    await expect(downloadPresenterPhoto('workshop', 12)).resolves.toBe('presenter.png')

    get.mockResolvedValueOnce({ data: new Blob(['img']), headers: {} })
    await expect(downloadPresenterPhoto('course', 3)).resolves.toBe('presenter-course-3.jpg')

    get.mockResolvedValueOnce({ data: new Blob(['img']), headers: { 'content-disposition': "attachment; filename*=UTF-8''%E0%A4%A; filename=\"plain.jpg\"" } })
    await expect(downloadPresenterPhoto('course', 3)).resolves.toBe('plain.jpg')
  })

  it('a missing photo or a failure throws Arabic text, reading the JSON inside the blob error', async () => {
    get.mockRejectedValueOnce(axiosErr(404, new Blob([JSON.stringify({ message: 'لا توجد صورة للمقدم.' })])))
    await expect(downloadPresenterPhoto('workshop', 12)).rejects.toThrow('لا توجد صورة للمقدم.')

    get.mockRejectedValueOnce(axiosErr(404, new Blob(['not json'])))
    await expect(downloadPresenterPhoto('workshop', 12)).rejects.toThrow(PRESENTER_PHOTO_UNAVAILABLE)

    get.mockRejectedValueOnce(axiosErr(500, { message: 'خطأ في الخادم.' }))
    await expect(downloadPresenterPhoto('workshop', 12)).rejects.toThrow('خطأ في الخادم.')

    get.mockRejectedValueOnce(new Error('Network Error'))
    await expect(downloadPresenterPhoto('workshop', 12)).rejects.toBeInstanceOf(PresenterPhotoError)
  })
})
