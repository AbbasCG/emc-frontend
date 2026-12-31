import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import rawToast from 'react-hot-toast'
import AppToaster from '@/components/feedback/AppToaster'
import toast, { errorToast, infoToast, loadingToast, successToast, warningToast } from '@/lib/toast'

const CLOSE = { name: 'إغلاق الرسالة' }

/** The positioned wrapper of one toast (a direct child of the toaster container). */
function wrapperOf(message: string): HTMLElement {
  let el = screen.getByText(message)
  while (el.parentElement && !el.parentElement.hasAttribute('data-rht-toaster')) el = el.parentElement
  return el
}

const closeButtonOf = (message: string) => within(wrapperOf(message)).getByRole('button', CLOSE)

describe('AppToaster', () => {
  beforeEach(() => {
    // jsdom has no matchMedia; the library reads prefers-reduced-motion from it
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
  })

  afterEach(() => {
    vi.useRealTimers()
    // the toast store is module-global: leave nothing (and no pause) for the next test
    act(() => rawToast.remove())
  })

  afterAll(() => vi.unstubAllGlobals())

  it('the X closes only its own message, on success and on error', async () => {
    const user = userEvent.setup()
    render(<AppToaster />)
    act(() => {
      successToast('تم الحفظ')
      errorToast('فشل الحذف')
    })

    await user.click(closeButtonOf('تم الحفظ'))
    await waitFor(() => expect(screen.queryByText('تم الحفظ')).not.toBeInTheDocument(), { timeout: 3000 })
    expect(screen.getByText('فشل الحذف')).toBeInTheDocument()

    await user.click(closeButtonOf('فشل الحذف'))
    await waitFor(() => expect(screen.queryByText('فشل الحذف')).not.toBeInTheDocument(), { timeout: 3000 })
  })

  it('works from the keyboard, and the button is not part of the announced message', async () => {
    const user = userEvent.setup()
    render(<AppToaster />)
    act(() => { successToast('تم الحفظ') })

    expect(within(screen.getByRole('status')).queryByRole('button')).toBeNull()
    await user.tab()
    expect(closeButtonOf('تم الحفظ')).toHaveFocus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.queryByText('تم الحفظ')).not.toBeInTheDocument(), { timeout: 3000 })
  })

  it('clicking the X does not take the focus from the field in use', async () => {
    const user = userEvent.setup()
    render(<><input aria-label="حقل" /><AppToaster /></>)
    act(() => { successToast('تم الحفظ') })
    await user.click(screen.getByLabelText('حقل'))
    await user.click(closeButtonOf('تم الحفظ'))
    expect(screen.getByLabelText('حقل')).toHaveFocus()
    await waitFor(() => expect(screen.queryByText('تم الحفظ')).not.toBeInTheDocument(), { timeout: 3000 })
  })

  it('a tap closes; a finger that slid off the X does not', () => {
    vi.useFakeTimers()
    render(<AppToaster />)
    act(() => { errorToast('فشل الحذف') })
    const close = closeButtonOf('فشل الحذف')
    let under: Element = document.body
    document.elementFromPoint = () => under // not implemented by jsdom
    const lift = () => fireEvent.touchEnd(close, { changedTouches: [{ clientX: 40, clientY: 40 }] })
    try {
      expect(lift()).toBe(true) // untouched
      act(() => { vi.advanceTimersByTime(1100) })
      expect(screen.getByText('فشل الحذف')).toBeInTheDocument()

      under = close
      expect(lift()).toBe(false) // default prevented: no emulated mouse events follow
      act(() => { vi.advanceTimersByTime(1100) })
      expect(screen.queryByText('فشل الحذف')).not.toBeInTheDocument()
    } finally {
      delete (document as Partial<Document>).elementFromPoint
    }
  })

  it('warning and info have the X; loading gets it only once its result replaces it', () => {
    render(<AppToaster />)
    let id = ''
    act(() => {
      warningToast('تنبيه')
      infoToast('معلومة')
      id = loadingToast('جاري الحفظ')
    })
    expect(closeButtonOf('تنبيه')).toBeInTheDocument()
    expect(closeButtonOf('معلومة')).toBeInTheDocument()
    expect(within(wrapperOf('جاري الحفظ')).queryByRole('button')).toBeNull()

    act(() => { successToast('تم الحفظ', id) })
    expect(screen.queryByText('جاري الحفظ')).not.toBeInTheDocument()
    expect(closeButtonOf('تم الحفظ')).toBeInTheDocument()
  })

  it('closing the hovered message does not leave the auto-hide of the others paused', () => {
    vi.useFakeTimers()
    render(<AppToaster />)
    act(() => {
      successToast('الأولى')
      successToast('الثانية')
    })
    const close = closeButtonOf('الأولى')
    fireEvent.mouseOver(close) // pauses every timer; no mouseout follows once the element is gone
    act(() => { vi.advanceTimersByTime(8000) })
    expect(screen.getByText('الثانية')).toBeInTheDocument()

    fireEvent.click(close)
    act(() => { vi.advanceTimersByTime(5100) }) // its own 5 s
    act(() => { vi.advanceTimersByTime(1100) }) // the library's removal delay
    expect(screen.queryByText('الثانية')).not.toBeInTheDocument()
  })

  it('sits at the physical left whatever the page direction, above dialogs, with rtl messages', () => {
    render(<div dir="rtl"><AppToaster /></div>)
    act(() => { successToast('تم الحفظ') })
    const wrapper = wrapperOf('تم الحفظ')
    const container = wrapper.parentElement as HTMLElement
    expect(container.style.direction).toBe('ltr')
    expect(container.style.zIndex).toBe('var(--z-toast)')
    expect(wrapper.style.top).toBe('0px')
    expect(wrapper.style.justifyContent).toBe('') // flex-start in an ltr container = left
    expect((wrapper.firstElementChild as HTMLElement).style.direction).toBe('rtl')
  })

  it('keeps a per-message bottom-center position', () => {
    render(<AppToaster />)
    act(() => { toast.error('لم يُرسل الطلب', { position: 'bottom-center' }) })
    const wrapper = wrapperOf('لم يُرسل الطلب')
    expect(wrapper.style.bottom).toBe('0px')
    expect(wrapper.style.top).toBe('')
    expect(wrapper.style.justifyContent).toBe('center')
    expect(closeButtonOf('لم يُرسل الطلب')).toBeInTheDocument()
  })
})
