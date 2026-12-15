import { CenteredDialog } from '@/components/ui/CenteredDialog'
import { sizeFromWidthClass } from '@/components/ui/centeredDialogSize'

interface QualityDrawerProps {
  open: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
  /** Old panel width (`max-w-*`); mapped to the centered window's size. */
  width?: string
}

/**
 * The quality pages' details window. It used to slide in from the screen edge; it now opens centered through the
 * platform's one window shell (CenteredDialog): focus trap and return, Escape for the top layer, page scroll lock.
 */
export function QualityDrawer({ open, onClose, title, children, width = 'max-w-lg' }: QualityDrawerProps) {
  return (
    <CenteredDialog open={open} onClose={onClose} title={title} size={sizeFromWidthClass(width)} bodyClassName="bg-white" testId="quality-drawer">
      {children}
    </CenteredDialog>
  )
}
