import type { ReactNode } from 'react'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import { sizeFromWidthClass } from '@/components/ui/centeredDialogSize'

type CrudDrawerProps = {
  open: boolean
  title: string
  subtitle?: string
  onClose: () => void
  children: ReactNode
  footerSlot?: ReactNode
  /** Old panel width (`max-w-*` classes); mapped to the centered window's size. */
  widthClassName?: string
}

/**
 * Details / edit window of the admin CRUD pages. It used to be an RTL slide-over from the screen edge; it now opens
 * centered through the platform's one window shell (CenteredDialog): sticky header with the close button, internal
 * scroll, focus trap and return, Escape for the top layer only, page scroll lock. The API is unchanged.
 */
export function CrudDrawer({
  open,
  title,
  subtitle,
  onClose,
  children,
  footerSlot,
  widthClassName = 'max-w-md sm:max-w-lg',
}: CrudDrawerProps) {
  return (
    <CenteredDialog
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      size={sizeFromWidthClass(widthClassName)}
      closeLabel="إغلاق اللوحة"
      footer={footerSlot ? <div className="text-right">{footerSlot}</div> : undefined}
      bodyClassName="bg-white text-right"
    >
      {children}
    </CenteredDialog>
  )
}
