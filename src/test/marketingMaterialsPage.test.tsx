import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import MarketingMaterialsPage from '@/pages/marketing/MarketingMaterialsPage'
import type { MaterialAbilities, MaterialItem, MaterialLink, MaterialsListMeta } from '@/api/marketingMaterialsApi'

/**
 * «مواد النشر والروابط»: the list (type, title, approved date, registration state), the detail opened from the list or straight from
 * `?item=workshop:12`, one link row per platform (create / copy, or «رابط التسجيل غير متاح»), the presenter photo or its absence, and the
 * client-side checks of the cover upload. Who may do what, and the links themselves, are the backend's (tested there).
 */

const api = vi.hoisted(() => ({
  fetchMaterials: vi.fn(),
  fetchMaterial: vi.fn(),
  createMaterialLink: vi.fn(),
  uploadMaterialImage: vi.fn(),
  downloadPresenterPhoto: vi.fn(),
  fetchRegistrationSourceReport: vi.fn(),
  fetchMaterialLinks: vi.fn(),
  setMaterialLinkActive: vi.fn(),
}))
vi.mock('@/api/marketingMaterialsApi', async (orig) => ({ ...(await orig<object>()), ...api }))

const toasts = vi.hoisted(() => ({ successToast: vi.fn(), errorToast: vi.fn() }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn() }, ...toasts }))

const clipboard = vi.hoisted(() => ({ copyText: vi.fn() }))
vi.mock('@/components/operations/formAdmin/shareUrl', async (orig) => ({ ...(await orig<object>()), ...clipboard }))

const PLATFORMS = [
  { key: 'whatsapp', label: 'واتساب' },
  { key: 'instagram', label: 'إنستغرام' },
  { key: 'telegram', label: 'تيليجرام' },
  { key: 'linkedin', label: 'لينكدإن' },
  { key: 'tiktok', label: 'تيك توك' },
]
const ALL: MaterialAbilities = { manage_images: true, manage_links: true, view_registration_sources: false }
const NONE: MaterialAbilities = { manage_images: false, manage_links: false, view_registration_sources: false }

function emptyLinks(): MaterialLink[] {
  return PLATFORMS.map((p) => ({ platform: p.key, platform_label: p.label, code: null, url: null, created_at: null }))
}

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
    image_url: null,
    presenter: { name: 'أحمد علي', photo_url: 'https://emc.test/p.jpg', photo_downloadable: true, photo_source: 'instructor' },
    links: emptyLinks(),
    can_have_links: true,
    workshop_request_id: 31,
    created_at: '2026-12-01T10:00:00Z',
    ...over,
  }
}

function meta(over: Partial<MaterialsListMeta> = {}): MaterialsListMeta {
  return { current_page: 1, last_page: 1, per_page: 20, total: 2, platforms: PLATFORMS, abilities: ALL, link_query_param: 'via', ...over }
}

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/dashboard/marketing/materials" element={<MarketingMaterialsPage />} />
        <Route path="/dashboard/admin/workshop-requests/:id" element={<p>صفحة طلب الورشة</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

const createObjectURL = vi.fn(() => 'blob:preview')
const revokeObjectURL = vi.fn()

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset())
  Object.values(toasts).forEach((f) => f.mockReset())
  clipboard.copyText.mockReset()
  api.fetchRegistrationSourceReport.mockResolvedValue(null)
  api.fetchMaterialLinks.mockResolvedValue({ links: [], can: null, attributionWindowDays: 30, results: null })
  Object.assign(URL, { createObjectURL, revokeObjectURL })
})

afterEach(() => {
  createObjectURL.mockClear()
  revokeObjectURL.mockClear()
})

describe('the materials list', () => {
  it('shows type, title, approved date (or «لم يُحدَّد الموعد») and the registration state of each item', async () => {
    const course = item({
      key: 'course:7',
      type: 'course',
      type_label: 'دورة',
      id: 7,
      title: 'دورة التصميم',
      date: null,
      registration: { state: 'closed', label: 'التسجيل مغلق' },
    })
    api.fetchMaterials.mockResolvedValue({ data: [item(), course], meta: meta() })

    renderAt('/dashboard/marketing/materials')

    // the testid is on the card's «open» button (the title); the card itself is its list item
    const first = (await screen.findByTestId('material-row-workshop:12')).closest('li') as HTMLElement
    expect(first).toHaveTextContent('ورشة')
    expect(first).toHaveTextContent('ورشة الإكسل')
    expect(first).toHaveTextContent('التسجيل مفتوح')
    expect(first).toHaveTextContent('2027')
    expect(first).toHaveTextContent('18:00')
    const second = screen.getByTestId('material-row-course:7').closest('li') as HTMLElement
    expect(second).toHaveTextContent('دورة التصميم')
    expect(second).toHaveTextContent('لم يُحدَّد الموعد')
    expect(second).toHaveTextContent('التسجيل مغلق')
    expect(api.fetchMaterials).toHaveBeenCalledWith({ search: '', type: '', page: 1, per_page: 20 })
  })

  it('filters by type and shows an empty state for no match', async () => {
    api.fetchMaterials.mockResolvedValueOnce({ data: [item()], meta: meta() })
    api.fetchMaterials.mockResolvedValueOnce({ data: [], meta: meta({ total: 0 }) })

    renderAt('/dashboard/marketing/materials')
    await screen.findByTestId('material-row-workshop:12')

    fireEvent.click(screen.getByRole('button', { name: 'مسار' }))

    expect(await screen.findByTestId('materials-empty')).toHaveTextContent('لا توجد نتائج مطابقة')
    expect(api.fetchMaterials).toHaveBeenLastCalledWith({ search: '', type: 'path', page: 1, per_page: 20 })
    expect(screen.getByRole('button', { name: 'مسار' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('a failed load says so and retries', async () => {
    api.fetchMaterials.mockRejectedValueOnce(new Error('offline'))
    api.fetchMaterials.mockResolvedValueOnce({ data: [item()], meta: meta() })

    renderAt('/dashboard/marketing/materials')

    expect(await screen.findByRole('alert')).toHaveTextContent('تعذّر تحميل مواد النشر')
    fireEvent.click(screen.getByRole('button', { name: /إعادة المحاولة/ }))
    expect(await screen.findByTestId('material-row-workshop:12')).toBeInTheDocument()
  })
})

describe('the item detail', () => {
  it('opens straight from ?item=workshop:12 (after a reload too), without the item being on the list page', async () => {
    api.fetchMaterials.mockResolvedValue({ data: [], meta: meta({ total: 0 }) })
    api.fetchMaterial.mockResolvedValue({ data: item(), meta: { platforms: PLATFORMS, abilities: ALL } })

    renderAt('/dashboard/marketing/materials?item=workshop:12')

    const dialog = await screen.findByRole('dialog', { name: 'ورشة الإكسل' })
    expect(api.fetchMaterial).toHaveBeenCalledWith('workshop', 12)
    expect(within(dialog).getByRole('link', { name: /الصفحة العامة/ })).toHaveAttribute('href', 'https://emc.test/workshops/orsh-alaksl')
    expect(within(dialog).getByRole('link', { name: /طلب الورشة/ })).toHaveAttribute('href', '/dashboard/admin/workshop-requests/31')
    for (const p of PLATFORMS) expect(within(dialog).getByTestId(`platform-row-${p.key}`)).toHaveTextContent(p.label)
  })

  it('the detail reads in order: the platform links first, then the cover and the presenter; one page heading, no eyebrow', async () => {
    api.fetchMaterials.mockResolvedValue({ data: [], meta: meta({ total: 0 }) })
    api.fetchMaterial.mockResolvedValue({ data: item(), meta: { platforms: PLATFORMS, abilities: NONE } })

    renderAt('/dashboard/marketing/materials?item=workshop:12')

    const dialog = await screen.findByRole('dialog', { name: 'ورشة الإكسل' })
    const headings = within(dialog).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(headings.slice(0, 3)).toEqual(['روابط التسجيل حسب المنصة', 'صورة ورشة', 'مقدم البرنامج'])
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.queryByText('الإعلام والتسويق', { selector: 'span' })).toBeNull()
  })

  it('a malformed ?item= opens nothing', async () => {
    api.fetchMaterials.mockResolvedValue({ data: [item()], meta: meta() })

    renderAt('/dashboard/marketing/materials?item=workshop:abc')

    await screen.findByTestId('material-row-workshop:12')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.fetchMaterial).not.toHaveBeenCalled()
  })

  it('opens from the list and closes with Escape', async () => {
    api.fetchMaterials.mockResolvedValue({ data: [item()], meta: meta() })
    api.fetchMaterial.mockResolvedValue({ data: item(), meta: { platforms: PLATFORMS, abilities: ALL } })

    renderAt('/dashboard/marketing/materials')
    fireEvent.click(await screen.findByTestId('material-row-workshop:12'))

    const dialog = await screen.findByRole('dialog', { name: 'ورشة الإكسل' })
    fireEvent.keyDown(dialog, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('creates a platform link, then copies it to the clipboard with a toast', async () => {
    api.fetchMaterials.mockResolvedValue({ data: [], meta: meta() })
    api.fetchMaterial.mockResolvedValue({ data: item(), meta: { platforms: PLATFORMS, abilities: ALL } })
    const url = 'https://emc.test/workshops/orsh-alaksl?via=wa12code'
    api.createMaterialLink.mockResolvedValue({
      created: true,
      link: { platform: 'whatsapp', platform_label: 'واتساب', code: 'wa12code', url, created_at: '2026-12-15T10:00:00Z' },
    })
    clipboard.copyText.mockResolvedValue(true)

    renderAt('/dashboard/marketing/materials?item=workshop:12')
    const row = await screen.findByTestId('platform-row-whatsapp')
    await waitFor(() => expect(within(row).getByRole('button', { name: 'إنشاء رابط واتساب' })).toBeEnabled())

    fireEvent.click(within(row).getByRole('button', { name: 'إنشاء رابط واتساب' }))

    await waitFor(() => expect(within(row).getByText(url)).toBeInTheDocument())
    expect(api.createMaterialLink).toHaveBeenCalledWith('workshop', 12, 'whatsapp')
    expect(toasts.successToast).toHaveBeenCalledWith('تم إنشاء رابط واتساب')

    fireEvent.click(within(row).getByRole('button', { name: 'نسخ رابط واتساب' }))
    await waitFor(() => expect(clipboard.copyText).toHaveBeenCalledWith(url))
    expect(toasts.successToast).toHaveBeenLastCalledWith('تم نسخ رابط واتساب')
    // the other platforms still offer their own creation
    expect(within(screen.getByTestId('platform-row-instagram')).getByRole('button', { name: 'إنشاء رابط إنستغرام' })).toBeInTheDocument()
  })

  it('without a public registration it says «رابط التسجيل غير متاح» and offers no creation, but an existing link is still copied', async () => {
    const links = emptyLinks()
    links[1] = { platform: 'instagram', platform_label: 'إنستغرام', code: 'ig12code', url: 'https://emc.test/w?via=ig12code', created_at: null }
    api.fetchMaterials.mockResolvedValue({ data: [], meta: meta() })
    api.fetchMaterial.mockResolvedValue({
      data: item({ registration: { state: 'none', label: 'لا يوجد تسجيل عام' }, links }),
      meta: { platforms: PLATFORMS, abilities: ALL },
    })

    renderAt('/dashboard/marketing/materials?item=workshop:12')

    expect(await screen.findByTestId('links-unavailable')).toHaveTextContent('رابط التسجيل غير متاح')
    expect(screen.queryByRole('button', { name: /^إنشاء رابط/ })).not.toBeInTheDocument()
    expect(within(screen.getByTestId('platform-row-instagram')).getByRole('button', { name: 'نسخ رابط إنستغرام' })).toBeInTheDocument()
  })

  it('treats can_have_links = false like no public registration', async () => {
    api.fetchMaterials.mockResolvedValue({ data: [], meta: meta() })
    api.fetchMaterial.mockResolvedValue({ data: item({ can_have_links: false }), meta: { platforms: PLATFORMS, abilities: ALL } })

    renderAt('/dashboard/marketing/materials?item=workshop:12')

    expect(await screen.findByTestId('links-unavailable')).toHaveTextContent('رابط التسجيل غير متاح')
    expect(screen.queryByRole('button', { name: /^إنشاء رابط/ })).not.toBeInTheDocument()
  })

  it('a viewer without manage_links / manage_images gets no create or upload controls', async () => {
    api.fetchMaterials.mockResolvedValue({ data: [], meta: meta({ abilities: NONE }) })
    api.fetchMaterial.mockResolvedValue({ data: item(), meta: { platforms: PLATFORMS, abilities: NONE } })

    renderAt('/dashboard/marketing/materials?item=workshop:12')

    await screen.findByTestId('platform-row-whatsapp')
    await waitFor(() => expect(api.fetchMaterial).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: /^إنشاء رابط/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /رفع صورة|استبدال الصورة/ })).not.toBeInTheDocument()
  })

  it('says «صورة المقدم غير متوفرة» when there is no downloadable photo, and when the download answers 404', async () => {
    api.fetchMaterials.mockResolvedValue({ data: [], meta: meta() })
    api.fetchMaterial.mockResolvedValueOnce({
      data: item({ presenter: { name: 'أحمد علي', photo_url: null, photo_downloadable: false, photo_source: null } }),
      meta: { platforms: PLATFORMS, abilities: ALL },
    })

    const view = renderAt('/dashboard/marketing/materials?item=workshop:12')
    expect(await screen.findByTestId('presenter-photo-missing')).toHaveTextContent('صورة المقدم غير متوفرة')
    expect(screen.getByText('أحمد علي')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'تنزيل صورة المقدم' })).not.toBeInTheDocument()
    view.unmount()

    const { PresenterPhotoError } = await vi.importActual<typeof import('@/api/marketingMaterialsApi')>('@/api/marketingMaterialsApi')
    api.fetchMaterial.mockResolvedValueOnce({ data: item(), meta: { platforms: PLATFORMS, abilities: ALL } })
    api.downloadPresenterPhoto.mockRejectedValueOnce(new PresenterPhotoError('صورة المقدم غير متوفرة'))
    renderAt('/dashboard/marketing/materials?item=workshop:12')

    fireEvent.click(await screen.findByRole('button', { name: 'تنزيل صورة المقدم' }))

    expect(await screen.findByTestId('presenter-photo-missing')).toHaveTextContent('صورة المقدم غير متوفرة')
    expect(api.downloadPresenterPhoto).toHaveBeenCalledWith('workshop', 12)
  })

  it('checks the cover on the client (type and 5 MB) in Arabic, previews a valid one and saves it', async () => {
    api.fetchMaterials.mockResolvedValue({ data: [], meta: meta() })
    api.fetchMaterial.mockResolvedValue({ data: item(), meta: { platforms: PLATFORMS, abilities: ALL } })
    api.uploadMaterialImage.mockResolvedValue(item({ image_url: 'https://emc.test/storage/courses/new.png' }))

    renderAt('/dashboard/marketing/materials?item=workshop:12')
    await screen.findByRole('button', { name: 'رفع صورة' })
    const input = screen.getByLabelText('ملف الصورة الجديدة', { selector: 'input' })
    // One control, one name: the visible button and the hidden file field are told apart, and the field is out of the Tab order.
    expect(screen.getAllByRole('button', { name: 'رفع صورة' })).toHaveLength(1)
    expect(input).toHaveAttribute('tabindex', '-1')

    fireEvent.change(input, { target: { files: [new File(['%PDF'], 'brief.pdf', { type: 'application/pdf' })] } })
    expect(await screen.findByTestId('image-error')).toHaveTextContent('صيغة الصورة غير مدعومة. الصيغ المقبولة: JPG أو PNG أو WEBP أو GIF')

    const big = new File(['x'], 'big.png', { type: 'image/png' })
    Object.defineProperty(big, 'size', { value: 5 * 1024 * 1024 + 1 })
    fireEvent.change(input, { target: { files: [big] } })
    expect(await screen.findByTestId('image-error')).toHaveTextContent('حجم الصورة أكبر من الحد المسموح (5 ميجابايت)')
    expect(api.uploadMaterialImage).not.toHaveBeenCalled()

    const good = new File(['png'], 'cover.png', { type: 'image/png' })
    fireEvent.change(input, { target: { files: [good] } })
    expect(await screen.findByTestId('image-preview')).toHaveAttribute('src', 'blob:preview')
    expect(screen.queryByTestId('image-error')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'حفظ الصورة' }))

    await waitFor(() => expect(api.uploadMaterialImage).toHaveBeenCalledWith('workshop', 12, good))
    expect(await screen.findByTestId('image-current')).toHaveAttribute('src', 'https://emc.test/storage/courses/new.png')
    expect(toasts.successToast).toHaveBeenCalledWith('تم حفظ الصورة.')
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:preview')
  })
})
