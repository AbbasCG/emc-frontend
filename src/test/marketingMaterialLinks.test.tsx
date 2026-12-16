import { beforeEach, describe, expect, it, vi } from 'vitest'
import { axeCheck } from './axe'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import apiClient from '@/api/axios'
import MaterialLinksSection from '@/components/marketing/MaterialLinksSection'
import {
  createMaterialLink,
  fetchMaterialLinks,
  normalizeMaterialLink,
  setMaterialLinkActive,
  type MaterialItem,
  type MaterialLink,
} from '@/api/marketingMaterialsApi'
import { DEFAULT_VIA_CLAIM_DAYS, setViaClaimWindowDays, viaClaimWindowDays } from '@/utils/registrationSource'

/**
 * «روابط المنصات» in «مواد النشر والروابط» (contract §1): every platform including facebook, the code and the full `?via=` URL with a copy
 * button, the active / deactivated state with activate and deactivate for the marketing manager only (`can.activateLinks`), creation for
 * a missing platform (`can.manageLinks`), and registrations / attendance per link. Fixtures are invented (no real data).
 */

vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
const get = vi.mocked(apiClient.get)
const post = vi.mocked(apiClient.post)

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
  { key: 'facebook', label: 'فيسبوك' },
]
const PAGE = 'https://emc.test/workshops/test-workshop'

function rawRow(platform: string, label: string, over: Record<string, unknown> = {}) {
  return { platform, platform_label: label, code: null, url: null, created_at: null, exists: false, active: null, deactivated_at: null, deactivated_by: null, registrations: null, attendees: null, attendance_rate: null, ...over }
}

function listBody(over: { can?: Record<string, boolean>; rows?: Record<string, Record<string, unknown>>; results?: unknown; days?: number } = {}) {
  return {
    success: true,
    data: PLATFORMS.map((p) => rawRow(p.key, p.label, over.rows?.[p.key])),
    meta: { can: { manageLinks: true, activateLinks: false, viewResults: true, ...over.can }, attribution_window_days: over.days ?? 30, results: over.results ?? null },
  }
}

const active = (code: string, n: [number, number, number | null]) => ({
  code,
  url: `${PAGE}?via=${code}`,
  created_at: '2026-12-01T10:00:00Z',
  exists: true,
  active: true,
  registrations: n[0],
  attendees: n[1],
  attendance_rate: n[2],
})

function item(links: MaterialLink[] = []): MaterialItem {
  return {
    key: 'workshop:12',
    type: 'workshop',
    type_label: 'ورشة',
    id: 12,
    title: 'ورشة تجريبية',
    slug: 'test-workshop',
    status: 'published',
    date: null,
    registration: { state: 'open', label: 'التسجيل مفتوح' },
    public_url: PAGE,
    image_url: null,
    presenter: { name: null, photo_url: null, photo_downloadable: false, photo_source: null },
    links,
    can_have_links: true,
    workshop_request_id: null,
    created_at: null,
  }
}

function renderSection(over: Partial<Parameters<typeof MaterialLinksSection>[0]> = {}) {
  const onLinkSaved = vi.fn()
  render(
    <MaterialLinksSection
      item={item()}
      platforms={PLATFORMS}
      canManageLinks
      canActivateLinks={false}
      ready
      onLinkSaved={onLinkSaved}
      onNoPublicRegistration={vi.fn()}
      {...over}
    />,
  )

  return { onLinkSaved }
}

const err = (status: number, data: Record<string, unknown>) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } })

beforeEach(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
  get.mockReset()
  post.mockReset()
  Object.values(toasts).forEach((f) => f.mockReset())
  clipboard.copyText.mockReset()
  setViaClaimWindowDays(DEFAULT_VIA_CLAIM_DAYS)
})

describe('the links API', () => {
  it('reads the list with its state, counts, can, window and results; the window is shown, not fed to the visitor claim', async () => {
    get.mockResolvedValueOnce({
      data: listBody({
        days: 14,
        rows: { instagram: active('ig12code', [5, 3, 0.6]), facebook: { ...active('fb12code', [0, 0, null]), active: false, deactivated_at: '2026-12-10T15:00:00Z', deactivated_by: { id: 5, name: 'مدير' } } },
        results: { available: true, rows: [{ source: 'public', label: 'الرابط العام', kind: 'public', registrations: 2, attendees: 1, attendance_rate: 0.5 }], totals: { registrations: 7, attendees: 4, attendance_rate: 0.5714 } },
      }),
    })

    const res = await fetchMaterialLinks('workshop', 12)

    expect(get).toHaveBeenCalledWith('/marketing/materials/workshop/12/links', { skipErrorToast: true })
    expect(res.links).toHaveLength(6)
    expect(res.links.find((l) => l.platform === 'instagram')).toMatchObject({ active: true, registrations: 5, attendees: 3, attendance_rate: 0.6 })
    expect(res.links.find((l) => l.platform === 'facebook')).toMatchObject({ active: false, deactivated_by: { id: 5, name: 'مدير' } })
    expect(res.links.find((l) => l.platform === 'whatsapp')).toMatchObject({ exists: false, active: null })
    expect(res.can).toEqual({ manageLinks: true, activateLinks: false, viewResults: true })
    expect(res.attributionWindowDays).toBe(14)
    // staff screen only: the visitor's window comes from the PUBLIC program payload, never from here
    expect(viaClaimWindowDays()).toBe(30)
    expect(res.results?.totals).toEqual({ registrations: 7, attendees: 4, attendanceRate: 0.5714 })
  })

  it('an older answer (bare rows, no meta) still reads', async () => {
    get.mockResolvedValueOnce({ data: { data: [{ platform: 'whatsapp', platform_label: 'واتساب', code: 'wa12code', url: `${PAGE}?via=wa12code`, created_at: null }, 'junk', { code: 'x' }] } })

    const res = await fetchMaterialLinks('workshop', 12)

    expect(res.links).toEqual([expect.objectContaining({ platform: 'whatsapp', exists: true, active: true, registrations: null })])
    expect(res.can).toBeNull()
    expect(res.results).toBeNull()
    expect(res.attributionWindowDays).toBeNull()
  })

  it('normalizes a row defensively', () => {
    expect(normalizeMaterialLink(null)).toBeNull()
    expect(normalizeMaterialLink({ platform: 'facebook', registrations: '4', attendees: -2, attendance_rate: 7 })).toMatchObject({
      platform_label: 'فيسبوك',
      exists: false,
      active: null,
      registrations: 4,
      attendees: 0,
      attendance_rate: 1,
    })
  })

  it('creates, activates and deactivates through the contract routes', async () => {
    post.mockResolvedValueOnce({ data: { success: true, created: true, data: rawRow('facebook', 'فيسبوك', active('fb12code', [0, 0, null])) } })
    await expect(createMaterialLink('workshop', 12, 'facebook')).resolves.toMatchObject({ created: true, link: { code: 'fb12code', active: true } })
    expect(post).toHaveBeenLastCalledWith('/marketing/materials/workshop/12/links', { platform: 'facebook' }, { skipErrorToast: true })

    post.mockResolvedValueOnce({ data: { success: true, changed: true, data: { ...rawRow('facebook', 'فيسبوك', active('fb12code', [0, 0, null])), active: false } } })
    await expect(setMaterialLinkActive('workshop', 12, 'facebook', false)).resolves.toMatchObject({ changed: true, link: { active: false } })
    expect(post).toHaveBeenLastCalledWith('/marketing/materials/workshop/12/links/facebook/deactivate', {}, { skipErrorToast: true })

    post.mockResolvedValueOnce({ data: { success: true, changed: false, data: null } })
    await expect(setMaterialLinkActive('workshop', 12, 'facebook', true)).resolves.toMatchObject({ changed: false, link: { platform: 'facebook', code: null } })
    expect(post).toHaveBeenLastCalledWith('/marketing/materials/workshop/12/links/facebook/activate', {}, { skipErrorToast: true })
  })
})

describe('the «روابط المنصات» section', () => {
  it('shows every platform including facebook, the code, the full ?via= URL, the state and the counts per link', async () => {
    get.mockResolvedValueOnce({ data: listBody({ rows: { instagram: active('ig12code', [5, 3, 0.6]) } }) })
    renderSection()

    const ig = await screen.findByTestId('link-counts-instagram')
    expect(ig).toHaveTextContent('المسجلون 5')
    expect(ig).toHaveTextContent('الحاضرون 3')
    expect(ig).toHaveTextContent('60%')
    const row = screen.getByTestId('platform-row-instagram')
    expect(row).toHaveTextContent('مفعّل')
    expect(row).toHaveTextContent('ig12code')
    expect(within(row).getByText(`${PAGE}?via=ig12code`)).toBeInTheDocument()
    expect(screen.getByTestId('platform-row-facebook')).toHaveTextContent('فيسبوك')
    expect(within(screen.getByTestId('platform-row-facebook')).getByRole('button', { name: 'إنشاء رابط فيسبوك' })).toBeInTheDocument()
    expect(screen.getByText(/خلال 30 يومًا/)).toBeInTheDocument()
  })

  it('the links section has no WCAG A/AA violations (active, stopped and missing links, with the program results)', async () => {
    get.mockResolvedValueOnce({
      data: listBody({
        rows: { instagram: active('ig12code', [5, 3, 0.6]) },
        results: {
          available: true,
          rows: [
            { source: 'instagram', label: 'إنستغرام', kind: 'platform', registrations: 5, attendees: 3, attendance_rate: 0.6 },
            { source: 'public', label: 'الرابط العام', kind: 'public', registrations: 2, attendees: 1, attendance_rate: 0.5 },
          ],
          totals: { registrations: 7, attendees: 4, attendance_rate: 0.5714 },
        },
      }),
    })
    const { container } = render(
      <MaterialLinksSection item={item()} platforms={PLATFORMS} canManageLinks canActivateLinks ready onLinkSaved={vi.fn()} onNoPublicRegistration={vi.fn()} />,
    )
    await screen.findByTestId('link-counts-instagram')
    expect(await axeCheck(container)).toHaveNoViolations()
  })

  it('copies an active link', async () => {
    get.mockResolvedValueOnce({ data: listBody({ rows: { whatsapp: active('wa12code', [1, 1, 1]) } }) })
    clipboard.copyText.mockResolvedValue(true)
    renderSection()

    const row = await screen.findByTestId('platform-row-whatsapp')
    await waitFor(() => expect(within(row).getByRole('button', { name: 'نسخ رابط واتساب' })).toBeInTheDocument())
    fireEvent.click(within(row).getByRole('button', { name: 'نسخ رابط واتساب' }))

    await waitFor(() => expect(clipboard.copyText).toHaveBeenCalledWith(`${PAGE}?via=wa12code`))
    expect(toasts.successToast).toHaveBeenCalledWith('تم نسخ رابط واتساب')
  })

  it('a deactivated link says so (when, by whom, what it means), offers no copy, and no activation without can.activateLinks', async () => {
    get.mockResolvedValueOnce({
      data: listBody({ rows: { tiktok: { ...active('tt12code', [2, 0, 0]), active: false, deactivated_at: '2026-12-10T15:00:00Z', deactivated_by: { id: 5, name: 'مسؤول تجريبي' } } } }),
    })
    renderSection()

    const note = await screen.findByTestId('link-inactive-note-tiktok')
    expect(note).toHaveTextContent('مسؤول تجريبي')
    expect(note).toHaveTextContent('مكة')
    expect(note).toHaveTextContent('هولندا')
    expect(note).toHaveTextContent('«الرابط العام»')
    const row = screen.getByTestId('platform-row-tiktok')
    expect(row).toHaveTextContent('موقوف')
    expect(within(row).queryByRole('button', { name: 'نسخ رابط تيك توك' })).not.toBeInTheDocument()
    expect(within(row).queryByRole('button', { name: /تفعيل|إيقاف/ })).not.toBeInTheDocument()
  })

  it('the list’s fresh state wins over the detail’s older row (a link deactivated since the detail loaded shows as stopped)', async () => {
    const stale = normalizeMaterialLink({ platform: 'tiktok', platform_label: 'تيك توك', ...active('tt12code', [2, 0, 0]) }) as MaterialLink
    get.mockResolvedValueOnce({
      data: listBody({ days: 2, rows: { tiktok: { ...active('tt12code', [2, 0, 0]), active: false, deactivated_at: '2026-12-10T15:00:00Z', deactivated_by: { id: 5, name: 'مسؤول تجريبي' } } } }),
    })
    renderSection({ item: item([stale]) })

    expect(await screen.findByTestId('link-inactive-note-tiktok')).toBeInTheDocument()
    expect(screen.getByTestId('platform-row-tiktok')).toHaveTextContent('موقوف')
    expect(screen.getByText(/خلال يومين/)).toBeInTheDocument()
  })

  it('the marketing manager deactivates after confirming, and activates again', async () => {
    get.mockResolvedValueOnce({ data: listBody({ can: { activateLinks: true }, rows: { instagram: active('ig12code', [5, 3, 0.6]) } }) })
    const { onLinkSaved } = renderSection()

    const row = await screen.findByTestId('platform-row-instagram')
    fireEvent.click(await within(row).findByRole('button', { name: 'إيقاف رابط إنستغرام' }))
    expect(screen.getByText('إيقاف رابط إنستغرام؟')).toBeInTheDocument()

    post.mockResolvedValueOnce({ data: { success: true, changed: true, data: { ...rawRow('instagram', 'إنستغرام', active('ig12code', [0, 0, null])), active: false, deactivated_at: '2026-12-16T10:00:00Z' } } })
    fireEvent.click(screen.getByRole('button', { name: 'إيقاف الرابط' }))

    await waitFor(() => expect(within(row).getByText('موقوف')).toBeInTheDocument())
    expect(post).toHaveBeenCalledWith('/marketing/materials/workshop/12/links/instagram/deactivate', {}, { skipErrorToast: true })
    expect(onLinkSaved).toHaveBeenCalledWith(expect.objectContaining({ platform: 'instagram', active: false }))
    expect(toasts.successToast).toHaveBeenCalledWith('تم إيقاف رابط إنستغرام')
    // the counts already attributed stay
    expect(screen.getByTestId('link-counts-instagram')).toHaveTextContent('المسجلون 5')

    post.mockResolvedValueOnce({ data: { success: true, changed: true, data: rawRow('instagram', 'إنستغرام', active('ig12code', [0, 0, null])) } })
    fireEvent.click(within(row).getByRole('button', { name: 'تفعيل رابط إنستغرام' }))
    await waitFor(() => expect(within(row).getByText('مفعّل')).toBeInTheDocument())
    expect(post).toHaveBeenLastCalledWith('/marketing/materials/workshop/12/links/instagram/activate', {}, { skipErrorToast: true })
  })

  it('a refused activation shows the Arabic reason on that row', async () => {
    get.mockResolvedValueOnce({ data: listBody({ can: { activateLinks: true }, rows: { instagram: { ...active('ig12code', [0, 0, null]), active: false } } }) })
    renderSection()
    const row = await screen.findByTestId('platform-row-instagram')

    post.mockRejectedValueOnce(err(403, { code: 'LINKS_ACTIVATE_FORBIDDEN' }))
    fireEvent.click(await within(row).findByRole('button', { name: 'تفعيل رابط إنستغرام' }))

    expect(await within(row).findByRole('alert')).toHaveTextContent('لمدير الإعلام والتسويق فقط')
  })

  it('creating follows can.manageLinks from the list once it answers (not the older ability)', async () => {
    get.mockResolvedValueOnce({ data: listBody({ can: { manageLinks: false } }) })
    renderSection({ canManageLinks: true })

    // before the list answers, the item ability stands in
    expect(screen.getByRole('status')).toHaveTextContent('جارٍ تحميل حالة الروابط ونتائجها')
    expect(screen.getByRole('button', { name: 'إنشاء رابط واتساب' })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: /^إنشاء رابط/ })).not.toBeInTheDocument())
  })

  it('a failed creation shows the server message on the row', async () => {
    get.mockResolvedValueOnce({ data: listBody() })
    renderSection()
    const row = await screen.findByTestId('platform-row-facebook')
    post.mockRejectedValueOnce(err(422, { code: 'VALIDATION_FAILED', message: 'المنصة غير مدعومة.' }))

    fireEvent.click(await within(row).findByRole('button', { name: 'إنشاء رابط فيسبوك' }))

    expect(await within(row).findByRole('alert')).toHaveTextContent('المنصة غير مدعومة.')
  })

  it('a failed list load says so and retries, keeping the item rows meanwhile', async () => {
    get.mockRejectedValueOnce(new Error('boom'))
    renderSection({ item: item([{ platform: 'whatsapp', platform_label: 'واتساب', code: 'wa12code', url: `${PAGE}?via=wa12code`, created_at: null }]) })

    expect(await screen.findByText('تعذّر تحميل حالة الروابط ونتائجها.')).toBeInTheDocument()
    expect(within(screen.getByTestId('platform-row-whatsapp')).getByText(`${PAGE}?via=wa12code`)).toBeInTheDocument()

    get.mockResolvedValueOnce({ data: listBody({ rows: { whatsapp: active('wa12code', [4, 2, 0.5]) } }) })
    fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }))

    expect(await screen.findByTestId('link-counts-whatsapp')).toHaveTextContent('المسجلون 4')
  })

  it('shows «الرابط العام», «غير معروف» and the totals from the program results', async () => {
    get.mockResolvedValueOnce({
      data: listBody({
        results: {
          available: true,
          rows: [
            { source: 'instagram', label: 'إنستغرام', kind: 'platform', registrations: 5, attendees: 3, attendance_rate: 0.6 },
            { source: 'public', label: 'الرابط العام', kind: 'public', registrations: 2, attendees: 1, attendance_rate: 0.5 },
            { source: 'unknown', label: 'غير معروف', kind: 'unknown', registrations: 1, attendees: 0, attendance_rate: 0 },
          ],
          totals: { registrations: 8, attendees: 4, attendance_rate: 0.5 },
        },
      }),
    })
    renderSection()

    const box = await screen.findByTestId('links-other-sources')
    expect(box).toHaveTextContent('الرابط العام:2')
    expect(box).toHaveTextContent('غير معروف:1')
    expect(box).toHaveTextContent('كل المسجلين:8')
    expect(box).toHaveTextContent('50%')
  })

  it('without the detail loaded nothing is fetched and no action is offered', () => {
    renderSection({ ready: false })
    expect(get).not.toHaveBeenCalled()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
