import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { axeCheck } from './axe'

/**
 * Design round — platforms and links: the six platform marks are coloured TEXT badges (IG, FB, in, WA, TT, TG) whose accessible name
 * is the Arabic platform name; the `?via=` link is «رابط التسجيل للمنصة» (never «رابط النشر», never «(?via=)»), the post's own address
 * is «رابط المنشور»; «إدارة روابط الورشة» opens the same program in «مواد النشر والروابط» (`?item=<kind:id>`), only for a viewer who
 * may open that page. Fake data only.
 */

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))
const toast = vi.hoisted(() => ({ successToast: vi.fn(), errorToast: vi.fn() }))
vi.mock('@/lib/toast', () => toast)
const access = vi.hoisted(() => ({ allowed: (_p: string): boolean | null => null }))
vi.mock('@/contexts/PageAccessContext', () => ({ useOptionalPageAccess: () => ({ canAccessPath: (p: string) => access.allowed(p) }) }))

const api = await import('@/api/marketingContentApi')
const { PlatformMark, PlatformName } = await import('@/components/marketingContent/ContentBits')
const links = await import('@/components/marketingContent/card/workshopLinks')
const { default: VersionsTab } = await import('@/components/marketingContent/card/VersionsTab')

type Raw = Record<string, unknown>
type Detail = Parameters<typeof VersionsTab>[0]['detail']

const ok = (data: unknown, meta: Raw = {}) => Promise.resolve({ data: { success: true, data, meta } })

const detail = { piece: null, status: 'ready', loadError: null, busy: null, stale: null, reload: vi.fn(), accept: vi.fn(), markStale: vi.fn(), run: vi.fn() } as unknown as Detail

const piece = (campaign: Raw | null, over: Raw = {}) =>
  api.normalizePiece({
    id: 7,
    campaign,
    type: 'post',
    title: 'إعلان تجريبي',
    stage: 'scheduled',
    lock_version: 1,
    versions: [{ id: 70, platform: 'instagram', is_active: true, status: 'approved', text: 'نص', lock_version: 1, link: { url: 'https://emc.test/workshops/t?via=ab12', kind: 'platform', code: 'ab12' } }],
    can: { logPublish: { instagram: true } },
    ...over,
  })

function serveCampaign(item: Raw | null) {
  http.get.mockImplementation((url: string) => (url === '/marketing/content/campaigns/3' ? ok({ id: 3, title: 'حملة تجريبية', status: 'active', item }) : ok([])))
}

beforeEach(() => {
  vi.clearAllMocks()
  links.resetWorkshopLinksCache()
  access.allowed = () => null
})

describe('platform marks', () => {
  it.each([
    ['instagram', 'ig', 'إنستغرام'],
    ['facebook', 'fb', 'فيسبوك'],
    ['linkedin', 'li', 'لينكدإن'],
    ['whatsapp', 'wa', 'واتساب'],
    ['tiktok', 'tt', 'تيك توك'],
    ['telegram', 'tg', 'تيليجرام'],
  ] as const)('%s: official logo on its brand token «%s», accessible name «%s»', (platform, token, name) => {
    render(<PlatformMark platform={platform} />)
    const mark = screen.getByRole('img', { name })
    expect(mark.className).toContain(`bg-platform-${token}`)
    // simple-icons has no LinkedIn: it keeps the «in» lettermark; the others draw the logo.
    if (platform === 'linkedin') expect(mark).toHaveTextContent('in')
    else expect(mark.querySelector('svg path')).not.toBeNull()
  })

  it('a muted mark says so; a decorative one is hidden beside a written name; an unknown source renders nothing', () => {
    const { container } = render(
      <>
        <PlatformMark platform="tiktok" muted />
        <PlatformName platform="whatsapp" />
        <PlatformName platform="public" label="الرابط العام" />
        <PlatformMark platform="public" />
      </>,
    )
    expect(screen.getByRole('img', { name: 'تيك توك (غير مفعّلة)' })).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'واتساب' })).toBeNull()
    expect(screen.getByText('واتساب')).toBeInTheDocument()
    expect(screen.getByText('الرابط العام')).toBeInTheDocument()
    // The mark and the decorative logo beside «واتساب»; nothing for «الرابط العام».
    expect(container.querySelectorAll('[data-platform]')).toHaveLength(2)
  })
})

describe('registration link vs post link, and «إدارة روابط الورشة»', () => {
  it('names the ?via= link «رابط التسجيل للمنصة» and the post address «رابط المنشور»; opens the same workshop in the materials page', async () => {
    serveCampaign({ type: 'course', id: 12, title: 'ورشة تجريبية', kind: 'workshop' })
    const { container } = render(
      <MemoryRouter>
        <VersionsTab piece={piece({ id: 3, title: 'حملة تجريبية', linked_to_program: true })} detail={detail} />
      </MemoryRouter>,
    )
    const block = screen.getByTestId('version-link')
    expect(block).toHaveTextContent('رابط التسجيل للمنصة')
    expect(block.textContent).not.toMatch(/رابط النشر|\(\?via=\)/)
    expect(screen.getByRole('textbox', { name: /رابط المنشور/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'بعد النشر اليدوي' })).toBeInTheDocument()

    const manage = await within(block).findByRole('link', { name: /^إدارة روابط الورشة\s*\(تفتح في تبويب جديد\)$/ })
    expect(manage).toHaveAttribute('href', '/dashboard/marketing/materials?item=workshop:12')
    // A new tab: the card's unsaved text is never lost by leaving it.
    expect(manage).toHaveAttribute('target', '_blank')
    expect(manage).toHaveAttribute('rel', 'noopener')
    // The address has its own line (not squeezed beside the label and the buttons).
    expect(within(block).getByTestId('version-link-url')).toHaveClass('break-all')
    expect(http.get).toHaveBeenCalledWith('/marketing/content/campaigns/3', expect.anything())
    expect(await axeCheck(container)).toHaveNoViolations()
  })

  it('no button without page access to the materials page, nor for a campaign without a program', async () => {
    serveCampaign({ type: 'course', id: 12, title: 'ورشة', kind: 'workshop' })
    access.allowed = (p) => (p === '/dashboard/marketing/materials' ? false : null)
    const first = render(
      <MemoryRouter>
        <VersionsTab piece={piece({ id: 3, title: 'حملة', linked_to_program: true })} detail={detail} />
      </MemoryRouter>,
    )
    await waitFor(() => expect(screen.getByTestId('version-link')).toBeInTheDocument())
    expect(screen.queryByRole('link', { name: /إدارة روابط/ })).toBeNull()
    expect(http.get).not.toHaveBeenCalled()
    first.unmount()

    access.allowed = () => true
    render(
      <MemoryRouter>
        <VersionsTab piece={piece({ id: 3, title: 'حملة', linked_to_program: false })} detail={detail} />
      </MemoryRouter>,
    )
    expect(screen.queryByRole('link', { name: /إدارة روابط/ })).toBeNull()
    expect(http.get).not.toHaveBeenCalled()
  })

  it('the link is named by the program kind (course / path)', async () => {
    serveCampaign({ type: 'learning_path', id: 9, title: 'مسار', kind: 'path' })
    render(
      <MemoryRouter>
        <VersionsTab piece={piece({ id: 3, title: 'حملة', linked_to_program: true })} detail={detail} />
      </MemoryRouter>,
    )
    const manage = await screen.findByRole('link', { name: /^إدارة روابط المسار\s*\(تفتح في تبويب جديد\)$/ })
    expect(manage).toHaveAttribute('href', '/dashboard/marketing/materials?item=path:9')
    expect(links.PROGRAM_LINKS_LABELS.course).toBe('إدارة روابط الدورة')
  })

  it('workshopLinksHref keeps to the materials kinds', () => {
    expect(links.workshopLinksHref({ type: 'learning_path', id: 4, title: null, kind: 'path' })).toBe('/dashboard/marketing/materials?item=path:4')
    expect(links.workshopLinksHref({ type: 'course', id: 5, title: null, kind: 'course' })).toBe('/dashboard/marketing/materials?item=course:5')
    expect(links.workshopLinksHref({ type: 'course', id: 5, title: null, kind: null })).toBeNull()
    expect(links.workshopLinksHref(null)).toBeNull()
  })
})

describe('«نسخ النص» of a platform carries that platform\'s link', () => {
  const write = vi.fn((_t: string) => Promise.resolve())
  beforeEach(() => {
    write.mockClear()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true })
  })

  const withText = (text: string, link: Raw) => ({ versions: [{ id: 70, platform: 'instagram', is_active: true, status: 'approved', text, lock_version: 1, link }] })

  it('the public page in the text becomes the platform link; the toast and the preview name it', async () => {
    serveCampaign({ type: 'course', id: 12, title: 'ورشة', kind: 'workshop' })
    render(
      <MemoryRouter>
        <VersionsTab piece={piece({ id: 3, title: 'حملة', linked_to_program: true }, withText('سجّل الآن: https://emc.test/workshops/t', { url: 'https://emc.test/workshops/t?via=ab12', kind: 'platform', code: 'ab12' }))} detail={detail} />
      </MemoryRouter>,
    )
    const box = screen.getByTestId('platform-copy')
    expect(within(box).getByTestId('platform-copy-link')).toHaveTextContent('https://emc.test/workshops/t?via=ab12')
    fireEvent.click(within(box).getByRole('button', { name: 'نسخ نص إنستغرام' }))
    await waitFor(() => expect(write).toHaveBeenCalledWith('سجّل الآن: https://emc.test/workshops/t?via=ab12'))
    expect(toast.successToast).toHaveBeenCalledWith('تم النسخ مع رابط إنستغرام.')
    expect(within(box).queryByRole('note')).toBeNull()
  })

  it('a paused platform link: the copy keeps the public page and says it will not count for the platform, with «إدارة الروابط»', async () => {
    http.get.mockImplementation((url: string) => {
      if (url === '/marketing/content/campaigns/3') return ok({ id: 3, title: 'حملة', status: 'active', item: { type: 'course', id: 12, title: 'ورشة', kind: 'workshop' } })
      if (url === '/marketing/materials/workshop/12/links') return ok([{ platform: 'instagram', exists: true, code: 'ab12', url: 'https://emc.test/workshops/t?via=ab12', active: false }])

      return ok([])
    })
    render(
      <MemoryRouter>
        <VersionsTab piece={piece({ id: 3, title: 'حملة', linked_to_program: true }, withText('نص بلا رابط', { url: 'https://emc.test/workshops/t', kind: 'public', code: null }))} detail={detail} />
      </MemoryRouter>,
    )
    const box = screen.getByTestId('platform-copy')
    expect(await within(box).findByText(/رابط إنستغرام موقوف — النسخة لن تُنسب للمنصة/)).toBeInTheDocument()
    expect(await within(box).findByRole('link', { name: /إدارة الروابط/ })).toHaveAttribute('href', '/dashboard/marketing/materials?item=workshop:12')
    fireEvent.click(within(box).getByRole('button', { name: 'نسخ نص إنستغرام' }))
    await waitFor(() => expect(write).toHaveBeenCalledWith('نص بلا رابط\nhttps://emc.test/workshops/t'))
    expect(toast.successToast).toHaveBeenCalledWith('تم النسخ مع الرابط العام.')
  })

  it('coming back to the tab (after «إدارة الروابط» in a new one) reads the campaign and its links again', async () => {
    serveCampaign({ type: 'course', id: 12, title: 'ورشة', kind: 'workshop' })
    render(
      <MemoryRouter>
        <VersionsTab piece={piece({ id: 3, title: 'حملة', linked_to_program: true })} detail={detail} />
      </MemoryRouter>,
    )
    await screen.findByRole('link', { name: /^إدارة روابط الورشة/ })
    const reads = () => http.get.mock.calls.filter(([u]) => u === '/marketing/content/campaigns/3').length
    expect(reads()).toBe(1)
    window.dispatchEvent(new Event('focus'))
    await waitFor(() => expect(reads()).toBe(2))
    // focus and visibility arrive together: the second within a second is ignored
    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise((r) => setTimeout(r, 20))
    expect(reads()).toBe(2)
    // the button stays while the new answer arrives
    expect(screen.getByRole('link', { name: /^إدارة روابط الورشة/ })).toBeInTheDocument()
  })
})
