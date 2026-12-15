import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

/**
 * The public workshop request form: «صورة المتحدث» is gone, «صورة الورشة (اختياري)» replaces it. The request is sent without any
 * image; an image is checked here (jpg / jpeg / png / webp, at most 5 MB) and sent as `workshop_image`, never `speaker_photo`.
 */
const mocks = vi.hoisted(() => ({ post: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: mocks.post, patch: vi.fn(), put: vi.fn() } }))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))
vi.mock('@/components/ui/EmcDatePicker', () => ({
  default: ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
    <input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}))
vi.mock('@/components/ui/EmcTimePicker', () => ({
  default: ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
    <input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}))

import SubmitWorkshop from '@/pages/SubmitWorkshop'
import { workshopImageProblem } from '@/components/workshopRequests/flowLogic'

const type = (label: string | RegExp, value: string, index = 0) => fireEvent.change(screen.getAllByLabelText(label)[index], { target: { value } })
const next = () => fireEvent.click(screen.getByRole('button', { name: /التالي/ }))

async function fillAll(opts: { image?: File } = {}) {
  // step 1
  type(/الاسم الكامل/, 'ريم أحمد')
  type(/البريد الإلكتروني/, 'reem@example.com')
  type(/رقم الجوال/, '0501234567')
  type(/القسم أو الجهة/, 'كلية الإدارة')
  next()
  // step 2 (the steps animate in: wait for each one)
  await screen.findByTestId('workshop-image-field')
  type(/اسم البرنامج/, 'ورشة السيرة الذاتية')
  fireEvent.click(screen.getByRole('checkbox', { name: /القيادة وريادة الأعمال/ }))
  type(/اسم المتحدث/, 'د. خالد')
  type(/المسمى الوظيفي/, 'مستشار')
  expect(screen.queryByText('صورة المتحدث')).toBeNull()
  expect(screen.getByText('صورة الورشة (اختياري)')).toBeInTheDocument()
  if (opts.image) fireEvent.change(screen.getByTestId('workshop-image-input'), { target: { files: [opts.image] } })
  next()
  // step 3
  await screen.findByLabelText(/المواضيع والمحاور/)
  type(/المواضيع والمحاور/, 'كتابة السيرة الذاتية')
  type(/الجمهور المستهدف/, 'الطلاب')
  type('التاريخ', '2027-01-10')
  type('وقت البداية', '10:00')
  type('وقت الانتهاء', '12:00')
  fireEvent.click(screen.getByRole('checkbox', { name: /Zoom/ }))
  next()
  await screen.findByRole('button', { name: /إرسال الطلب/ })
}

beforeAll(() => {
  Element.prototype.scrollIntoView ??= function () {}
  URL.createObjectURL ??= () => 'blob:preview'
  URL.revokeObjectURL ??= () => {}
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.post.mockResolvedValue({ data: { success: true } })
})

const mount = () => render(<MemoryRouter><SubmitWorkshop /></MemoryRouter>)
const sentForm = () => mocks.post.mock.calls[0][1] as FormData

describe('public workshop request form', () => {
  it('submits without any image: no workshop_image, no speaker_photo', async () => {
    mount()
    await fillAll()
    fireEvent.click(screen.getByRole('button', { name: /إرسال الطلب/ }))

    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1))
    expect(mocks.post.mock.calls[0][0]).toBe('/workshop-requests')
    const fd = sentForm()
    expect(fd.has('workshop_image')).toBe(false)
    expect(fd.has('speaker_photo')).toBe(false)
    expect(fd.get('program_name')).toBe('ورشة السيرة الذاتية')
    expect(fd.get('proposed_time_1')).toBe('10:00 - 12:00')
  })

  it('sends a chosen image as workshop_image, with a preview before sending', async () => {
    const image = new File([new Uint8Array(2048)], 'cover.png', { type: 'image/png' })
    mount()
    await fillAll({ image })
    fireEvent.click(screen.getByRole('button', { name: /إرسال الطلب/ }))

    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1))
    expect(sentForm().get('workshop_image')).toBe(image)
    expect(sentForm().has('speaker_photo')).toBe(false)
  })

  it('refuses a wrong type or an oversized image on the spot and keeps the field empty', async () => {
    mount()
    type(/الاسم الكامل/, 'ريم')
    type(/البريد الإلكتروني/, 'r@example.com')
    type(/رقم الجوال/, '0501234567')
    type(/القسم أو الجهة/, 'كلية')
    next()
    const field = await screen.findByTestId('workshop-image-field')

    fireEvent.change(screen.getByTestId('workshop-image-input'), { target: { files: [new File(['x'], 'cover.gif', { type: 'image/gif' })] } })
    expect(within(field).getByRole('alert')).toHaveTextContent('صيغة الصورة غير مدعومة')
    expect(screen.queryByTestId('workshop-image-preview')).toBeNull()

    const ok = new File([new Uint8Array(10)], 'cover.webp', { type: 'image/webp' })
    fireEvent.change(screen.getByTestId('workshop-image-input'), { target: { files: [ok] } })
    expect(within(field).queryByRole('alert')).toBeNull()
    expect(screen.getByTestId('workshop-image-preview')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /إزالة الصورة/ }))
    expect(screen.queryByTestId('workshop-image-preview')).toBeNull()
  })

  it('size and type rule matches the server (≤ 5 MB, jpg/jpeg/png/webp)', () => {
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.jpg', { type: 'image/jpeg' })
    expect(workshopImageProblem(big)).toContain('5 ميجابايت')
    expect(workshopImageProblem(new File(['x'], 'a.jpeg', { type: 'image/jpeg' }))).toBeNull()
    expect(workshopImageProblem(new File(['x'], 'a.webp', { type: '' }))).toBeNull()
    expect(workshopImageProblem(new File(['x'], 'a.svg', { type: 'image/svg+xml' }))).not.toBeNull()
  })
})
