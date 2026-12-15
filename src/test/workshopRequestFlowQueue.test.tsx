import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { AxiosError } from 'axios'
import { MemoryRouter } from 'react-router'

/** «الرفض بانتظار الإبلاغ»: the open / sent tabs, the shared send editor, and a clear 403 for anyone without the send permission. */
const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: { get: mocks.get, post: mocks.post, patch: vi.fn(), put: vi.fn() } }))

import WorkshopRejectionNoticesPage from '@/pages/WorkshopRejectionNoticesPage'

const item = (over: Record<string, unknown> = {}) => ({
  id: 41,
  program_name: 'ورشة السيرة الذاتية',
  requester_name: 'ريم',
  requester_email: 'reem@example.com',
  price_type: 'free',
  rejected_step: 3,
  rejected_department_key: 'operations',
  rejected_department_label: 'إدارة العمليات والتشغيل',
  rejected_by: { id: 4, name: 'عمر' },
  rejected_at: '2026-12-11T12:00:00Z',
  reason: 'لا توجد قاعة متاحة',
  notice_status: 'pending',
  notice_status_label: 'بانتظار إبلاغ مقدم الطلب',
  notice_text: null,
  notice_sent_by: null,
  notice_sent_at: null,
  notice_error: null,
  ...over,
})
const page = (items: unknown[]) => ({ data: { success: true, data: items, meta: { current_page: 1, last_page: 1, per_page: 20, total: items.length } } })

const mount = () => render(<MemoryRouter><WorkshopRejectionNoticesPage /></MemoryRouter>)

beforeEach(() => vi.clearAllMocks())

describe('«الرفض بانتظار الإبلاغ»', () => {
  it('lists the open rejections with a link to the request and sends the edited text', async () => {
    mocks.get.mockResolvedValueOnce(page([item()])).mockResolvedValue(page([]))
    mocks.post.mockResolvedValueOnce({ data: { success: true, message: 'تم إرسال قرار الرفض لمقدم الطلب', data: null } })
    mount()

    const row = await screen.findByTestId('rejection-queue-item')
    expect(mocks.get).toHaveBeenCalledWith('/admin/workshop-requests-rejection-notices', expect.objectContaining({ params: { status: 'open', page: 1 } }))
    expect(within(row).getByRole('link', { name: 'ورشة السيرة الذاتية' })).toHaveAttribute('href', '/dashboard/admin/workshop-requests/41')
    expect(row).toHaveTextContent('عمر')

    fireEvent.click(within(row).getByRole('button', { name: 'إرسال إلى مقدم الطلب' }))
    const box = within(row).getByLabelText('نص الإبلاغ لمقدم الطلب')
    expect(box).toHaveValue('لا توجد قاعة متاحة')
    fireEvent.change(box, { target: { value: 'نعتذر، لا تتوفر قاعة' } })
    fireEvent.click(within(row).getByRole('button', { name: 'إرسال' }))

    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/admin/workshop-requests/41/send-rejection', { final_text: 'نعتذر، لا تتوفر قاعة' }, { skipErrorToast: true }))
    expect(await screen.findByTestId('queue-flash')).toHaveTextContent('تم إرسال قرار الرفض لمقدم الطلب')
    expect(await screen.findByTestId('queue-empty')).toBeInTheDocument()
  })

  it('the «تم الإبلاغ» tab asks for sent notices and shows who sent what', async () => {
    mocks.get
      .mockResolvedValueOnce(page([]))
      .mockResolvedValueOnce(page([item({ notice_status: 'sent', notice_status_label: 'تم إبلاغ مقدم الطلب', notice_text: 'نعتذر', notice_sent_by: { id: 7, name: 'سلمى' }, notice_sent_at: '2026-12-14T09:00:00Z' })]))
    mount()
    await screen.findByTestId('queue-empty')
    fireEvent.click(screen.getByRole('tab', { name: /تم الإبلاغ/ }))

    expect(await screen.findByTestId('notice-sent')).toHaveTextContent('بواسطة سلمى')
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/workshop-requests-rejection-notices', expect.objectContaining({ params: { status: 'sent', page: 1 } }))
    expect(screen.queryByRole('button', { name: 'إرسال إلى مقدم الطلب' })).toBeNull()
  })

  it('explains a 403 instead of showing an empty list', async () => {
    mocks.get.mockRejectedValue(
      new AxiosError('x', '403', undefined, undefined, {
        status: 403, statusText: '', headers: {}, config: {} as never,
        data: { success: false, code: 'SEND_REJECTION_FORBIDDEN', message: 'هذه القائمة متاحة لمن يملك صلاحية إرسال الرفض لمقدم الطلب.' },
      }),
    )
    mount()
    const box = await screen.findByTestId('queue-forbidden')
    expect(box).toHaveTextContent('لا تملك صلاحية إبلاغ مقدمي الطلبات بالرفض')
    expect(box).toHaveTextContent('هذه القائمة متاحة لمن يملك صلاحية إرسال الرفض لمقدم الطلب.')
  })
})
