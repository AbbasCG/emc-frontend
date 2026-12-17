import { describe, it, expect, vi, beforeAll } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import { CenteredModal } from '@/components/ui/CenteredModal'
import { NestedLayer } from '@/components/ui/NestedLayer'
import { sizeFromWidthClass } from '@/components/ui/centeredDialogSize'

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
})

/** A details window with a second window that can open over it (a form opened from the details). */
function Stack({ onCloseOuter = () => {}, onCloseInner = () => {}, nested = false }: { onCloseOuter?: () => void; onCloseInner?: () => void; nested?: boolean }) {
  const [outer, setOuter] = useState(false)
  const [inner, setInner] = useState(false)
  const [layer, setLayer] = useState(false)

  return (
    <div>
      <button type="button" onClick={() => setOuter(true)}>افتح التفاصيل</button>
      <CenteredDialog
        open={outer}
        onClose={() => {
          onCloseOuter()
          setOuter(false)
        }}
        title="تفاصيل المهمة"
        eyebrow="مهمة تشغيل"
        size="sm"
        testId="outer"
      >
        <button type="button" onClick={() => setInner(true)}>افتح النموذج</button>
        <button type="button" onClick={() => setLayer(true)}>افتح طبقة</button>
        <input aria-label="حقل" />
      </CenteredDialog>
      <CenteredDialog
        open={inner}
        onClose={() => {
          onCloseInner()
          setInner(false)
        }}
        title="نموذج فوق التفاصيل"
        size="md"
        testId="inner"
      >
        <button type="button">داخل النموذج</button>
      </CenteredDialog>
      {nested && layer ?
        <NestedLayer>
          <div role="alertdialog" aria-label="طبقة متداخلة">
            <button type="button" onClick={() => setLayer(false)}>أغلق الطبقة</button>
          </div>
        </NestedLayer>
      : null}
    </div>
  )
}

const openOuter = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'افتح التفاصيل' }))

  return screen.findByRole('dialog', { name: 'تفاصيل المهمة' })
}

describe('CenteredDialog — the one window shell', () => {
  it('opens centered (not from the screen edge), labelled, modal, sized by its prop, near full screen on mobile', async () => {
    render(<Stack />)
    const dlg = await openOuter()

    expect(dlg).toHaveAttribute('aria-modal', 'true')
    expect(dlg).toHaveAttribute('data-size', 'sm')
    expect(dlg.className).toContain('sm:w-[min(92vw,28rem)]')
    // centered by its wrapper, never pinned to an edge
    expect(dlg.parentElement).toHaveClass('fixed', 'inset-0', 'flex', 'items-center', 'justify-center')
    expect(dlg.className).not.toMatch(/inset-y-0|right-0|left-0/)
    // mobile: almost the whole screen, the body scrolls inside
    expect(dlg.className).toContain('h-[calc(100dvh-1rem)]')
    expect(dlg.className).toContain('sm:max-h-[94dvh]')
    expect(dlg.querySelector('.overflow-y-auto')).not.toBeNull()
    // RTL, in a portal on the body
    expect(dlg.parentElement).toHaveAttribute('dir', 'rtl')
    expect(dlg.closest('body > *')).not.toBe(screen.getByRole('button', { name: 'افتح التفاصيل' }).parentElement)
    expect(screen.getByText('مهمة تشغيل')).toBeInTheDocument()
  })

  it('the header always shows a close button, and it closes the window; focus returns to the opener', async () => {
    const onCloseOuter = vi.fn()
    render(<Stack onCloseOuter={onCloseOuter} />)
    const opener = screen.getByRole('button', { name: 'افتح التفاصيل' })
    opener.focus()
    const dlg = await openOuter()

    const close = screen.getByRole('button', { name: 'إغلاق النافذة' })
    expect(dlg.querySelector('header')).toContainElement(close)
    await userEvent.click(close)

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'تفاصيل المهمة' })).not.toBeInTheDocument())
    expect(onCloseOuter).toHaveBeenCalledTimes(1)
    expect(opener).toHaveFocus()
  })

  it('traps focus: focus starts on the first body control and Tab never leaves the window', async () => {
    render(<Stack />)
    const dlg = await openOuter()

    expect(screen.getByRole('button', { name: 'افتح النموذج' })).toHaveFocus()
    for (let i = 0; i < 8; i++) await userEvent.tab()
    expect(dlg.contains(document.activeElement)).toBe(true)
    for (let i = 0; i < 8; i++) await userEvent.tab({ shift: true })
    expect(dlg.contains(document.activeElement)).toBe(true)
  })

  it('locks the page scroll while open and restores it once', async () => {
    document.body.style.overflow = ''
    render(<Stack />)
    await openOuter()
    expect(document.body.style.overflow).toBe('hidden')

    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(document.body.style.overflow).toBe('')
  })

  it('Escape closes the TOP window only; a second Escape closes the one under it', async () => {
    const onCloseOuter = vi.fn()
    const onCloseInner = vi.fn()
    render(<Stack onCloseOuter={onCloseOuter} onCloseInner={onCloseInner} />)
    await openOuter()
    await userEvent.click(screen.getByRole('button', { name: 'افتح النموذج' }))
    expect(await screen.findByRole('dialog', { name: 'نموذج فوق التفاصيل' })).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'نموذج فوق التفاصيل' })).not.toBeInTheDocument())
    expect(onCloseInner).toHaveBeenCalledTimes(1)
    expect(onCloseOuter).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'تفاصيل المهمة' })).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'تفاصيل المهمة' })).not.toBeInTheDocument())
    expect(onCloseOuter).toHaveBeenCalledTimes(1)
  })

  it('while a nested layer is open, Escape and the backdrop leave the window alone', async () => {
    const onCloseOuter = vi.fn()
    render(<Stack nested onCloseOuter={onCloseOuter} />)
    const dlg = await openOuter()
    await userEvent.click(screen.getByRole('button', { name: 'افتح طبقة' }))
    expect(screen.getByRole('alertdialog', { name: 'طبقة متداخلة' })).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')
    fireEvent.mouseDown(dlg.parentElement!)
    fireEvent.mouseUp(dlg.parentElement!)
    expect(onCloseOuter).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'أغلق الطبقة' }))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(onCloseOuter).toHaveBeenCalledTimes(1))
  })

  it('an Escape another layer already handled (defaultPrevented) is ignored', async () => {
    const onCloseOuter = vi.fn()
    render(<Stack onCloseOuter={onCloseOuter} />)
    await openOuter()

    const handled = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true })
    handled.preventDefault()
    document.dispatchEvent(handled)

    expect(onCloseOuter).not.toHaveBeenCalled()
  })

  it('a backdrop press closes the top window only', async () => {
    const onCloseOuter = vi.fn()
    const onCloseInner = vi.fn()
    render(<Stack onCloseOuter={onCloseOuter} onCloseInner={onCloseInner} />)
    const outer = await openOuter()
    await userEvent.click(screen.getByRole('button', { name: 'افتح النموذج' }))
    await screen.findByRole('dialog', { name: 'نموذج فوق التفاصيل' })

    // a stray press on the lower window's backdrop does nothing while another window is above it
    fireEvent.mouseDown(outer.parentElement!)
    fireEvent.mouseUp(outer.parentElement!)
    expect(onCloseOuter).not.toHaveBeenCalled()

    const inner = screen.getByRole('dialog', { name: 'نموذج فوق التفاصيل' })
    fireEvent.mouseDown(inner.parentElement!)
    fireEvent.mouseUp(inner.parentElement!)
    await waitFor(() => expect(onCloseInner).toHaveBeenCalledTimes(1))
    expect(onCloseOuter).not.toHaveBeenCalled()
  })

  it('initialFocus="panel" focuses the window itself (read-only views), and closeLabel names the close button', async () => {
    render(
      <CenteredDialog open onClose={() => {}} title="للعرض فقط" initialFocus="panel" closeLabel="إغلاق">
        <a href="#x">رابط</a>
      </CenteredDialog>,
    )
    const dlg = await screen.findByRole('dialog', { name: 'للعرض فقط' })
    await waitFor(() => expect(dlg).toHaveFocus())
    expect(screen.getByRole('button', { name: 'إغلاق' })).toBeInTheDocument()
  })

  it('CenteredModal is the same shell (one component platform-wide)', () => {
    expect(CenteredModal).toBe(CenteredDialog)
  })
})

describe('sizeFromWidthClass — old side-panel widths map to the shell sizes', () => {
  it.each([
    [undefined, 'md'],
    ['max-w-md', 'sm'],
    ['max-w-md sm:max-w-lg', 'md'],
    ['max-w-xl sm:max-w-2xl', 'md'],
    ['max-w-xl sm:max-w-2xl lg:max-w-3xl', 'lg'],
    ['max-w-full sm:max-w-4xl lg:max-w-5xl', 'xl'],
    ['w-full', 'md'],
  ])('%s → %s', (cls, size) => {
    expect(sizeFromWidthClass(cls)).toBe(size)
  })
})

describe('CenteredDialog: centerInContent and the rounded layers', () => {
  it('opt-in: the backdrop row leaves the sidebar inset out from lg, and the window never grows past what remains', () => {
    const { unmount } = render(
      <CenteredDialog open onClose={() => {}} title="بطاقة" centerInContent testId="dlg">
        <p>محتوى</p>
      </CenteredDialog>,
    )
    const panel = screen.getByTestId('dlg')
    expect(panel.parentElement).toHaveClass('lg:pr-[calc(var(--emc-sidebar-inset,0px)+1.5rem)]')
    expect(panel).toHaveClass('max-w-full', 'isolate')
    // the sticky header keeps the panel's corners
    expect(panel.querySelector('header')).toHaveClass('rounded-t-[inherit]')
    unmount()

    render(
      <CenteredDialog open onClose={() => {}} title="نافذة" testId="dlg2">
        <p>محتوى</p>
      </CenteredDialog>,
    )
    expect(screen.getByTestId('dlg2').parentElement?.className).not.toContain('--emc-sidebar-inset')
    expect(screen.getByTestId('dlg2')).not.toHaveClass('max-w-full')
  })
})
