import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import apiClient from '@/api/axios'
import { fetchRegistrationSourceReport, type RegistrationSourceReport as Report } from '@/api/marketingMaterialsApi'
import RegistrationSourceReport from '@/components/marketing/RegistrationSourceReport'

/**
 * «مصدر رابط التسجيل» inside the program / path management drawers: one row per source with المسجلون, الحاضرون and نسبة الحضور
 * («—» when there are no registrations), the totals and the definitions; hidden for a viewer the server refuses (403). The counting
 * itself is the backend's (tested there).
 */

vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
const get = vi.mocked(apiClient.get)

const REPORT: Report = {
  item: { key: 'workshop:12', type: 'workshop', type_label: 'ورشة', id: 12, title: 'ورشة الإكسل' },
  sources: [
    { source: 'whatsapp', label: 'واتساب', registrations: 8, attendees: 6, attendance_rate: 0.75 },
    { source: 'instagram', label: 'إنستغرام', registrations: 3, attendees: 1, attendance_rate: 0.3333 },
    { source: 'telegram', label: 'تيليجرام', registrations: 0, attendees: 0, attendance_rate: null },
    { source: 'public', label: 'الرابط العام', registrations: 1, attendees: 0, attendance_rate: 0 },
    { source: 'unknown', label: 'غير معروف', registrations: 0, attendees: 0, attendance_rate: null },
  ],
  totals: { registrations: 12, attendees: 7, attendance_rate: 0.5833 },
  definitions: {
    registrations: 'التسجيلات الفعّالة فقط.',
    attendees: 'من ثبت حضوره في لقاء واحد على الأقل.',
    attendance_rate: 'الحضور ÷ التسجيلات.',
    unknown: 'تسجيلات قديمة.',
  },
}

const axiosError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } })

beforeEach(() => {
  get.mockReset()
})

describe('the «مصدر رابط التسجيل» report', () => {
  it('renders every source with counts, the rate as a percentage, «—» for a null rate, the totals and the definitions', async () => {
    get.mockResolvedValue({ data: { success: true, data: REPORT } })

    render(<RegistrationSourceReport type="workshop" id={12} />)

    const table = await screen.findByRole('table')
    expect(get).toHaveBeenCalledWith('/registration-sources/workshop/12', { skipErrorToast: true })
    expect(screen.getByRole('heading', { name: 'مصدر رابط التسجيل' })).toBeInTheDocument()
    for (const header of ['المصدر', 'المسجلون', 'الحاضرون', 'نسبة الحضور']) {
      expect(within(table).getByRole('columnheader', { name: header })).toBeInTheDocument()
    }

    const cells = (source: string) => within(screen.getByTestId(`source-row-${source}`)).getAllByRole('cell').map((c) => c.textContent)
    expect(screen.getByTestId('source-row-whatsapp')).toHaveTextContent('واتساب')
    expect(cells('whatsapp')).toEqual(['8', '6', '75%'])
    expect(cells('instagram')).toEqual(['3', '1', '33.3%'])
    expect(cells('telegram')).toEqual(['0', '0', '—'])
    expect(cells('public')).toEqual(['1', '0', '0%'])
    expect(screen.getByTestId('source-row-unknown')).toHaveTextContent('غير معروف')
    expect(cells('totals')).toEqual(['12', '7', '58.3%'])

    expect(screen.getByText('الحضور ÷ التسجيلات.')).toBeInTheDocument()
    expect(screen.getByText('تسجيلات قديمة.')).toBeInTheDocument()
  })

  it('shows «—» for the total rate when nothing is registered', async () => {
    get.mockResolvedValue({
      data: { success: true, data: { ...REPORT, sources: [], totals: { registrations: 0, attendees: 0, attendance_rate: null } } },
    })

    render(<RegistrationSourceReport type="path" id={4} />)

    await screen.findByRole('table')
    expect(get).toHaveBeenCalledWith('/registration-sources/path/4', { skipErrorToast: true })
    expect(within(screen.getByTestId('source-row-totals')).getAllByRole('cell').map((c) => c.textContent)).toEqual(['0', '0', '—'])
  })

  it('is hidden entirely for a viewer without registration_sources.view (403)', async () => {
    get.mockRejectedValue(axiosError(403))

    const { container } = render(<RegistrationSourceReport type="course" id={7} />)

    await vi.waitFor(() => expect(container).toBeEmptyDOMElement())
    expect(await fetchRegistrationSourceReport('course', 7)).toBeNull()
  })

  it('another failure says so and retries', async () => {
    get.mockRejectedValueOnce(axiosError(500))
    get.mockResolvedValueOnce({ data: { success: true, data: REPORT } })

    render(<RegistrationSourceReport type="course" id={7} />)

    expect(await screen.findByRole('alert')).toHaveTextContent('تعذّر تحميل تقرير مصدر رابط التسجيل.')
    fireEvent.click(screen.getByRole('button', { name: /إعادة المحاولة/ }))
    expect(await screen.findByRole('table')).toBeInTheDocument()
  })
})
