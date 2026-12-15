import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { AxiosError } from 'axios'
import { MemoryRouter } from 'react-router'

/**
 * «الرفض بانتظار الإبلاغ»: the open / sent tabs, the shared send editor, and a clear 403 for anyone who may not open the list. Viewing
 * and sending are separate: the send controls render only when the server says `can_send` (page AND row); missing → hidden.
 */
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
  can_send: true,
  ...over,
})
const page = (items: unknown[], extra: Record<string, unknown> = { can_send: true }) => ({
  data: { success: true, data: items, meta: { current_page: 1, last_page: 1, per_page: 20, total: items.length }, ...extra },
})
const forbidden = (code: string, message: string) =>
  new AxiosError('x', '403', undefined, undefined, { status: 403, statusText: '', headers: {}, config: {} as never, data: { success: false, code, message } })
const READ_ONLY = 'عرض فقط — إرسال قرار الرفض لمقدم الطلب من صلاحية مدير إدارة الجودة والحوكمة أو العضو الذي فوّضه.'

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

  it('explains a legacy 403 (SEND_REJECTION_FORBIDDEN on the list) instead of showing an empty list', async () => {
    mocks.get.mockRejectedValue(forbidden('SEND_REJECTION_FORBIDDEN', 'هذه القائمة متاحة لمن يملك صلاحية إرسال الرفض لمقدم الطلب.'))
    mount()
    const box = await screen.findByTestId('queue-forbidden')
    expect(box).toHaveTextContent('لا تملك صلاحية إبلاغ مقدمي الطلبات بالرفض')
    expect(box).toHaveTextContent('هذه القائمة متاحة لمن يملك صلاحية إرسال الرفض لمقدم الطلب.')
  })

  it('explains the new view refusal (REJECTION_QUEUE_FORBIDDEN)', async () => {
    mocks.get.mockRejectedValue(forbidden('REJECTION_QUEUE_FORBIDDEN', 'هذه القائمة متاحة لإدارة الجودة والحوكمة والدعم الفني.'))
    mount()
    const box = await screen.findByTestId('queue-forbidden')
    expect(box).toHaveTextContent('لا تملك صلاحية عرض قائمة الرفض بانتظار الإبلاغ')
    expect(box).toHaveTextContent('هذه القائمة متاحة لإدارة الجودة والحوكمة والدعم الفني.')
    expect(screen.queryByTestId('rejection-queue-item')).toBeNull()
  })
})

describe('«الرفض بانتظار الإبلاغ» — view vs send', () => {
  it('a support viewer (page can_send false) sees the list read-only: stage, who rejected, reason — no send control', async () => {
    mocks.get.mockResolvedValue(page([item({ can_send: false }), item({ id: 42, notice_status: 'failed', notice_error: 'SMTP timeout', can_send: false })], { can_send: false }))
    mount()

    const rows = await screen.findAllByTestId('rejection-queue-item')
    expect(rows).toHaveLength(2)
    expect(screen.getByTestId('queue-read-only')).toHaveTextContent(READ_ONLY)
    expect(rows[0]).toHaveTextContent('المرحلة 3 · إدارة العمليات والتشغيل')
    expect(rows[0]).toHaveTextContent('عمر')
    expect(rows[0]).toHaveTextContent('لا توجد قاعة متاحة')
    expect(rows[1]).toHaveTextContent('تعذّر الإرسال: SMTP timeout')
    expect(screen.queryByRole('button', { name: /إرسال إلى مقدم الطلب/ })).toBeNull()
    expect(screen.queryByTestId('rejection-notice-editor')).toBeNull()
    expect(screen.queryByTestId('queue-row-read-only')).toBeNull()
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('a page can_send false wins over a row can_send true', async () => {
    mocks.get.mockResolvedValue(page([item({ can_send: true })], { can_send: false }))
    mount()
    await screen.findByTestId('rejection-queue-item')
    expect(screen.getByTestId('queue-read-only')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'إرسال إلى مقدم الطلب' })).toBeNull()
  })

  it('missing flags (page and row) → no send control (fail closed)', async () => {
    const bare = item()
    delete (bare as Record<string, unknown>).can_send
    mocks.get.mockResolvedValue(page([bare], {}))
    mount()
    await screen.findByTestId('rejection-queue-item')
    expect(screen.getByTestId('queue-read-only')).toHaveTextContent(READ_ONLY)
    expect(screen.queryByRole('button', { name: 'إرسال إلى مقدم الطلب' })).toBeNull()
  })

  it('a missing row flag within a sending page hides that row only', async () => {
    const bare = item({ id: 43 })
    delete (bare as Record<string, unknown>).can_send
    mocks.get.mockResolvedValue(page([item(), item({ id: 42, can_send: false }), bare]))
    mount()

    const rows = await screen.findAllByTestId('rejection-queue-item')
    expect(screen.queryByTestId('queue-read-only')).toBeNull()
    expect(within(rows[0]).getByRole('button', { name: 'إرسال إلى مقدم الطلب' })).toBeInTheDocument()
    expect(within(rows[1]).queryByRole('button', { name: 'إرسال إلى مقدم الطلب' })).toBeNull()
    expect(within(rows[1]).getByTestId('queue-row-read-only')).toBeInTheDocument()
    expect(within(rows[2]).queryByRole('button', { name: 'إرسال إلى مقدم الطلب' })).toBeNull()
  })

  it('a send refused with 403 SEND_REJECTION_FORBIDDEN shows the server message, reloads once, and the page flips to read-only', async () => {
    mocks.get
      .mockResolvedValueOnce(page([item(), item({ id: 42 })]))
      .mockResolvedValueOnce(page([item({ can_send: false }), item({ id: 42, can_send: false })], { can_send: false }))
    mocks.post.mockRejectedValueOnce(forbidden('SEND_REJECTION_FORBIDDEN', 'أُلغي تفويضك بإرسال قرار الرفض.'))
    mount()

    const before = await screen.findAllByTestId('rejection-queue-item')
    fireEvent.click(within(before[0]).getByRole('button', { name: 'إرسال إلى مقدم الطلب' }))
    fireEvent.click(within(before[0]).getByRole('button', { name: 'إرسال' }))

    // one reload, after which the page's own flag (false) shows the read-only notice and no row offers a send
    expect(await screen.findByTestId('queue-read-only')).toHaveTextContent(READ_ONLY)
    expect(mocks.get).toHaveBeenCalledTimes(2)
    expect(mocks.post).toHaveBeenCalledTimes(1)
    const rows = screen.getAllByTestId('rejection-queue-item')
    expect(rows).toHaveLength(2)
    // the row's message survives the reload: the server's Arabic text only, not the rule repeated
    const refused = within(rows[0]).getByTestId('queue-send-refused')
    expect(refused).toHaveTextContent('أُلغي تفويضك بإرسال قرار الرفض.')
    expect(refused).not.toHaveTextContent(READ_ONLY)
    expect(screen.queryByTestId('rejection-notice-editor')).toBeNull()
    expect(screen.queryByRole('button', { name: 'إرسال إلى مقدم الطلب' })).toBeNull()
  })

  it('a refused send whose reload is refused too shows the queue 403', async () => {
    mocks.get
      .mockResolvedValueOnce(page([item()]))
      .mockRejectedValueOnce(forbidden('REJECTION_QUEUE_FORBIDDEN', 'هذه القائمة متاحة لإدارة الجودة والحوكمة والدعم الفني.'))
    mocks.post.mockRejectedValueOnce(forbidden('SEND_REJECTION_FORBIDDEN', 'أُلغي تفويضك بإرسال قرار الرفض.'))
    mount()

    const row = await screen.findByTestId('rejection-queue-item')
    fireEvent.click(within(row).getByRole('button', { name: 'إرسال إلى مقدم الطلب' }))
    fireEvent.click(within(row).getByRole('button', { name: 'إرسال' }))

    expect(await screen.findByTestId('queue-forbidden')).toHaveTextContent('لا تملك صلاحية عرض قائمة الرفض بانتظار الإبلاغ')
    expect(mocks.get).toHaveBeenCalledTimes(2)
  })

  it('a 403 without an Arabic server message shows the rule instead, and the row stays closed after the reload', async () => {
    mocks.get.mockResolvedValue(page([item()]))
    mocks.post.mockRejectedValueOnce(new AxiosError('x', '403', undefined, undefined, { status: 403, statusText: '', headers: {}, config: {} as never, data: { message: 'Forbidden' } }))
    mount()

    const row = await screen.findByTestId('rejection-queue-item')
    fireEvent.click(within(row).getByRole('button', { name: 'إرسال إلى مقدم الطلب' }))
    fireEvent.click(within(row).getByRole('button', { name: 'إرسال' }))
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(2))
    const after = await screen.findByTestId('rejection-queue-item')
    expect(await within(after).findByTestId('queue-send-refused')).toHaveTextContent(READ_ONLY)
    expect(within(after).queryByTestId('rejection-notice-editor')).toBeNull()
    // the server still says can_send: the refusal alone keeps this row closed
    expect(within(after).queryByRole('button', { name: 'إرسال إلى مقدم الطلب' })).toBeNull()
  })
})
