import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AxiosError } from 'axios'
import type { MaterialItem } from '@/api/marketingMaterialsApi'

/**
 * The cover of a material and the «visitor page» button next to it (mocked HTTP client): a replaced cover shows the server's new
 * `image_url` (`?v=hash`) at once, a failed upload keeps the old cover and shows the server's Arabic message, and the button reads
 * «عرض صفحة الزائر» (the public page, published) or «معاينة صفحة الزائر» (the protected preview, not published).
 */
const http = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: { get: http.get, post: http.post, patch: vi.fn(), put: vi.fn() } }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn() }, successToast: vi.fn(), errorToast: vi.fn() }))

import MaterialImageSection from '@/components/marketing/MaterialImageSection'

function item(over: Partial<MaterialItem> = {}): MaterialItem {
  return {
    key: 'workshop:12',
    type: 'workshop',
    type_label: 'ورشة',
    id: 12,
    title: 'ورشة الإكسل',
    slug: 'orsh-alaksl',
    status: 'published',
    date: { start_date: '2027-01-12', start_time: '18:00:00', end_date: null, source: 'program' },
    registration: { state: 'open', label: 'التسجيل مفتوح' },
    public_url: 'https://emc.test/workshops/orsh-alaksl',
    image_url: 'https://emc.test/storage/workshops/old.png?v=aaa',
    presenter: null,
    links: [],
    can_have_links: true,
    workshop_request_id: 31,
    created_at: '2026-12-01T10:00:00Z',
    public_page_url: 'https://emc.test/workshops/orsh-alaksl',
    preview_available: true,
    preview_api_path: '/marketing/materials/workshop/12/preview',
    ...over,
  } as MaterialItem
}

/** The drawer's role: keep the item and take the uploaded one, as MaterialDetailDrawer does. */
function Host({ initial }: { initial: MaterialItem }) {
  const [current, setCurrent] = useState(initial)
  return <MaterialImageSection item={current} canManageImages onUploaded={setCurrent} />
}

const createObjectURL = vi.fn(() => 'blob:preview')
const revokeObjectURL = vi.fn()

beforeEach(() => {
  http.post.mockReset()
  Object.assign(URL, { createObjectURL, revokeObjectURL })
})
afterEach(() => vi.clearAllMocks())

function chooseAndSave() {
  const good = new File(['png'], 'cover.png', { type: 'image/png' })
  fireEvent.change(screen.getByLabelText('ملف الصورة الجديدة'), { target: { files: [good] } })
  fireEvent.click(screen.getByRole('button', { name: 'حفظ الصورة' }))
  return good
}

describe('the material cover', () => {
  it('a replaced cover shows the new versioned image_url at once', async () => {
    http.post.mockResolvedValueOnce({
      data: {
        success: true,
        message: 'تم حفظ الصورة.',
        image_url: 'https://emc.test/storage/workshops/new.png?v=bbb',
        data: item({ image_url: 'https://emc.test/storage/workshops/new.png' }),
      },
    })
    render(<Host initial={item()} />)
    expect(screen.getByTestId('image-current')).toHaveAttribute('src', 'https://emc.test/storage/workshops/old.png?v=aaa')

    const file = chooseAndSave()
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1))
    expect(http.post.mock.calls[0][0]).toBe('/marketing/materials/workshop/12/image')
    expect((http.post.mock.calls[0][1] as FormData).get('image')).toBe(file)
    await waitFor(() =>
      expect(screen.getByTestId('image-current')).toHaveAttribute('src', 'https://emc.test/storage/workshops/new.png?v=bbb'),
    )
    expect(screen.queryByTestId('image-error')).toBeNull()
  })

  it('a failed upload (500 IMAGE_UPLOAD_FAILED) keeps the old cover and shows the server message', async () => {
    const message = 'تعذّر حفظ الصورة؛ بقيت الصورة السابقة كما هي. حاول مرة أخرى.'
    http.post.mockRejectedValueOnce(
      new AxiosError('x', '500', undefined, undefined, {
        status: 500,
        statusText: '',
        headers: {},
        config: {} as never,
        data: { success: false, code: 'IMAGE_UPLOAD_FAILED', message, errors: { image: [message] } },
      }),
    )
    render(<Host initial={item()} />)
    chooseAndSave()

    expect(await screen.findByTestId('image-error')).toHaveTextContent(message)
    expect(screen.queryByTestId('image-preview')).toBeNull()
    expect(screen.getByTestId('image-current')).toHaveAttribute('src', 'https://emc.test/storage/workshops/old.png?v=aaa')
  })

  it('a 422 refusal shows its Arabic field message and keeps the old cover', async () => {
    http.post.mockRejectedValueOnce(
      new AxiosError('x', '422', undefined, undefined, {
        status: 422,
        statusText: '',
        headers: {},
        config: {} as never,
        data: { message: 'The given data was invalid.', errors: { image: ['أبعاد الصورة أصغر من المسموح.'] } },
      }),
    )
    render(<Host initial={item()} />)
    chooseAndSave()

    expect(await screen.findByTestId('image-error')).toHaveTextContent('أبعاد الصورة أصغر من المسموح.')
    expect(screen.getByTestId('image-current')).toHaveAttribute('src', 'https://emc.test/storage/workshops/old.png?v=aaa')
  })
})

describe('the visitor-page button', () => {
  it('published with a public page: «عرض صفحة الزائر» opens the public page in a new tab', () => {
    render(<Host initial={item()} />)
    const link = screen.getByTestId('visitor-page-link')
    expect(link).toHaveTextContent('عرض صفحة الزائر')
    expect(link).toHaveAttribute('href', 'https://emc.test/workshops/orsh-alaksl')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('a draft: «معاينة صفحة الزائر» opens the protected preview route', () => {
    render(<Host initial={item({ status: 'draft', public_page_url: null })} />)
    const link = screen.getByTestId('visitor-page-link')
    expect(link).toHaveTextContent('معاينة صفحة الزائر')
    expect(link).toHaveAttribute('href', '/dashboard/marketing/materials/workshop/12/preview')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('an unpublished item keeps the preview even if a stale public address is present; nothing at all without a preview', () => {
    const { unmount } = render(<Host initial={item({ status: 'unpublished' })} />)
    expect(screen.getByTestId('visitor-page-link')).toHaveTextContent('معاينة صفحة الزائر')
    unmount()

    render(<Host initial={item({ status: 'draft', public_page_url: null, preview_available: false })} />)
    expect(screen.queryByTestId('visitor-page-link')).toBeNull()
  })
})
