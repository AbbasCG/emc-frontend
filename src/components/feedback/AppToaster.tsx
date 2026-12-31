import type { TouchEvent } from 'react'
import toast, { ToastBar, Toaster } from 'react-hot-toast'
import { X } from 'lucide-react'

/**
 * Closes one toast. The library pauses every timer while the pointer is over a toast and resumes on
 * mouseleave, which never comes when the hovered toast is removed, so the leave is reported here;
 * otherwise later toasts would stay until closed by hand.
 */
function closeToast(button: HTMLButtonElement, id: string) {
  toast.dismiss(id)
  button.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }))
}

/**
 * A tap is handled here, without the mouse events the browser derives from it: they leave a "hover" at
 * the tapped point, and the next toast moving up under it would pause there. A finger that slid off
 * the button cancels, as with a click.
 */
function closeToastOnTap(event: TouchEvent<HTMLButtonElement>, id: string) {
  const touch = event.changedTouches[0]
  if (!event.currentTarget.contains(document.elementFromPoint(touch.clientX, touch.clientY))) return
  event.preventDefault()
  closeToast(event.currentTarget, id)
}

/**
 * Global toast host — mount once inside BrowserRouter.
 * Uses react-hot-toast with EMC branding and RTL support.
 *
 * Placement is the physical top-left: the library lays toasts out with flex-start for "left", so the
 * container is ltr whatever the page direction is, and each toast is rtl again.
 */
export default function AppToaster() {
  return (
    <Toaster
      position="top-left"
      reverseOrder={false}
      containerStyle={{ zIndex: 'var(--z-toast)', direction: 'ltr' }}
      toastOptions={{
        duration: 5000,
        style: {
          fontFamily: 'inherit',
          direction: 'rtl',
          textAlign: 'right',
          borderRadius: '16px',
          border: '1px solid rgba(12,42,75,0.07)',
          boxShadow: '0 22px 50px -24px rgba(6,24,44,0.22), 0 2px 6px -1px rgba(6,24,44,0.05)',
          padding: '13px 18px',
          color: '#0C2A4B',
          background: '#ffffff',
          fontSize: '14px',
          fontWeight: '600',
          maxWidth: '420px',
          lineHeight: '1.65',
          overflowWrap: 'anywhere',
        },
        success: {
          iconTheme: { primary: '#22c55e', secondary: '#ffffff' },
        },
        error: {
          iconTheme: { primary: '#ef4444', secondary: '#ffffff' },
          duration: 6000,
        },
        loading: {
          iconTheme: { primary: '#0077B6', secondary: '#ffffff' },
          duration: Infinity,
        },
      }}
    >
      {(t) => (
        <ToastBar toast={t}>
          {({ icon, message }) => (
            <>
              {icon}
              {message}
              {/* Outside the message, which is the live region: screen readers do not read the button with it. */}
              {t.type !== 'loading' && (
                <button
                  type="button"
                  aria-label="إغلاق الرسالة"
                  onMouseDown={(event) => event.preventDefault()} // keeps focus in the open dialog or field
                  onClick={(event) => closeToast(event.currentTarget, t.id)}
                  onTouchEnd={(event) => closeToastOnTap(event, t.id)}
                  className="-my-1 -me-2 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </>
          )}
        </ToastBar>
      )}
    </Toaster>
  )
}
