import type { ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { hasInternalNote } from './internalNotesText'

/**
 * Team-only warnings inside the editors: shown next to a field, never part of its value, so they never reach copy-ready text.
 * `EditorNote` is a compact note (role="note"); `InternalNoteWarning` flags a field that still holds a legacy bracket placeholder.
 */

export function EditorNote({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p role="note" className={cn('flex items-start gap-1.5 rounded-lg bg-accent-50 px-2 py-1 text-[12px] font-bold text-accent-900 ring-1 ring-accent-200', className)}>
      <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

/** Under a field whose text still contains an old «[… غير مسجل …]» placeholder (it is left out of every copy). */
export function InternalNoteWarning({ text }: { text: string | null | undefined }) {
  if (!hasInternalNote(text)) return null

  return <EditorNote>يحتوي النص على ملاحظة داخلية، احذفها قبل النشر.</EditorNote>
}
