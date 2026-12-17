import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { axeCheck } from './axe'

/**
 * «مواد النشر والروابط» cards: the created links as small copy chips (logo, name, copy icon). A click copies the FULL registration
 * address with «تم نسخ رابط X»; a paused link is muted with «موقوف», reachable by keyboard and never copied; no link at all is one line
 * «لا توجد روابط بعد». Fake data only.
 */

const toast = vi.hoisted(() => ({ successToast: vi.fn(), errorToast: vi.fn() }))
vi.mock('@/lib/toast', () => toast)
const copied = vi.hoisted(() => ({ text: [] as string[], ok: true }))
vi.mock('@/components/operations/formAdmin/shareUrl', () => ({
  copyText: (t: string) => {
    copied.text.push(t)

    return Promise.resolve(copied.ok)
  },
}))

const { default: MaterialListItem } = await import('@/components/marketing/MaterialListItem')
type Item = Parameters<typeof MaterialListItem>[0]['item']

const link = (platform: string, label: string, over: Record<string, unknown> = {}) => ({
  platform,
  platform_label: label,
  code: `${platform}1`,
  url: `https://emc.test/workshops/excel?via=${platform}1`,
  created_at: null,
  exists: true,
  active: true,
  ...over,
})

const item = (links: unknown[], over: Partial<Item> = {}): Item =>
  ({
    key: 'workshop:12',
    type: 'workshop',
    type_label: 'ورشة',
    id: 12,
    title: 'ورشة الإكسل',
    slug: 'excel',
    status: 'published',
    date: { start_date: '2027-01-10', start_time: '18:00', end_date: null, source: 'program' },
    registration: { state: 'open', label: 'التسجيل مفتوح' },
    public_url: 'https://emc.test/workshops/excel',
    image_url: null,
    presenter: { name: null, photo_url: null, photo_downloadable: false, photo_source: null },
    links,
    can_have_links: true,
    workshop_request_id: null,
    created_at: null,
    ...over,
  }) as Item

const renderCard = (i: Item, onOpen = vi.fn()) => {
  const view = render(
    <ul>
      <MaterialListItem item={i} onOpen={onOpen} />
    </ul>,
  )

  return { ...view, onOpen }
}

beforeEach(() => {
  vi.clearAllMocks()
  copied.text = []
  copied.ok = true
})

describe('materials card link chips', () => {
  it('only created links show, in one wrapping row; a click copies the FULL address and names the platform', async () => {
    const { onOpen, container } = renderCard(item([link('whatsapp', 'واتساب'), link('instagram', 'إنستغرام'), link('tiktok', 'تيك توك', { exists: false, code: null, url: null })]))
    const list = screen.getByRole('list', { name: 'روابط التسجيل: ورشة الإكسل' })
    expect(list).toHaveClass('flex', 'flex-wrap')
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.queryByTestId('material-card-link-tiktok')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'نسخ رابط التسجيل — واتساب' }))
    await waitFor(() => expect(toast.successToast).toHaveBeenCalledWith('تم نسخ رابط واتساب'))
    expect(copied.text).toEqual(['https://emc.test/workshops/excel?via=whatsapp1'])
    // the chip sits above the card's «open» button: copying never opens the item
    expect(onOpen).not.toHaveBeenCalled()
    expect(await axeCheck(container)).toHaveNoViolations()
  })

  it('the address is the chip\'s description; its preview shows from sm only and lifts the chip over its neighbours', () => {
    renderCard(item([link('whatsapp', 'واتساب')]))
    const chip = screen.getByRole('button', { name: 'نسخ رابط التسجيل — واتساب' })
    expect(chip).toHaveAccessibleDescription('https://emc.test/workshops/excel?via=whatsapp1')
    const tip = screen.getByRole('tooltip', { hidden: true })
    expect(tip).toHaveAttribute('dir', 'ltr')
    expect(tip).toHaveClass('invisible', 'sm:group-hover/chip:visible', 'sm:group-focus-within/chip:visible')
    expect(tip.className).not.toMatch(/(^| )group-hover\/chip:visible/)
    expect(screen.getByTestId('material-card-link-whatsapp')).toHaveClass('hover:z-30', 'focus-within:z-30')
  })

  it('a chip near the screen\'s left edge opens its preview rightward', () => {
    renderCard(item([link('whatsapp', 'واتساب')]))
    const li = screen.getByTestId('material-card-link-whatsapp')
    const tip = screen.getByRole('tooltip', { hidden: true })
    expect(tip).toHaveClass('right-0')
    li.getBoundingClientRect = () => ({ right: 120, left: 40, top: 0, bottom: 0, width: 80, height: 32, x: 40, y: 0, toJSON: () => null })
    fireEvent.focus(screen.getByRole('button', { name: 'نسخ رابط التسجيل — واتساب' }))
    expect(tip).toHaveClass('left-0')
    expect(tip).toHaveAttribute('data-side', 'right')
  })

  it('a paused link: muted with «موقوف», reachable by keyboard (aria-disabled, not disabled), and a click copies nothing', () => {
    const { onOpen } = renderCard(item([link('instagram', 'إنستغرام', { active: false })]))
    const chip = screen.getByRole('button', { name: 'رابط التسجيل موقوف — إنستغرام' })
    expect(chip).toHaveAttribute('aria-disabled', 'true')
    expect(chip).not.toBeDisabled()
    expect(chip).toHaveTextContent('موقوف')
    chip.focus()
    expect(chip).toHaveFocus()
    fireEvent.click(chip)
    expect(copied.text).toEqual([])
    expect(toast.successToast).not.toHaveBeenCalled()
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('no created link: one line «لا توجد روابط بعد»; an item that cannot have links says so instead', () => {
    const first = renderCard(item([link('tiktok', 'تيك توك', { exists: false, code: null, url: null })]))
    expect(screen.getByText('لا توجد روابط بعد').tagName).toBe('P')
    expect(screen.queryByRole('list', { name: /روابط التسجيل/ })).toBeNull()
    first.unmount()

    renderCard(item([], { can_have_links: false }))
    expect(screen.queryByText('لا توجد روابط بعد')).toBeNull()
  })

  it('a failed copy tells to copy by hand', async () => {
    copied.ok = false
    renderCard(item([link('whatsapp', 'واتساب')]))
    fireEvent.click(screen.getByRole('button', { name: 'نسخ رابط التسجيل — واتساب' }))
    await waitFor(() => expect(toast.errorToast).toHaveBeenCalledWith('تعذّر النسخ. انسخ الرابط يدويًا.'))
  })
})
