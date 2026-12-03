import { lazy, Suspense, useState } from 'react'
import { Sparkles } from 'lucide-react'
import type { AiDraftKind, AiDraftTicketCategory } from '@/api/aiDraftApi'
import type { AppliedDraft } from './compose'
import { useAiDraftStatus } from './useAiDraftStatus'

// The dialog (and, behind it, the OCR engine) is loaded only when someone opens it: the form pays for the button alone.
const AiDraftDialog = lazy(() => import('./AiDraftDialog'))

type Props = {
  kind: AiDraftKind
  /** The form's current description: the starting text of the dialog (it is edited there, not in the form). */
  description: string
  category?: AiDraftTicketCategory
  /** The image attachments currently on the form, as local files. */
  images: ReadonlyArray<{ id: string; file: File }>
  /** Called with the chosen title / description only after the user presses «استخدام الصياغة». */
  onApply: (applied: AppliedDraft) => void
  className?: string
}

/**
 * «صياغة بالذكاء الاصطناعي»: shown only when the server says the feature is on AND this user may use it for this
 * kind of form. Everything else (no permission, feature off, status call failed, still loading) renders nothing.
 */
export default function AiDraftButton({ kind, description, category, images, onApply, className }: Props) {
  const status = useAiDraftStatus()
  const [open, setOpen] = useState(false)

  if (!status || !status.enabled || !status.can[kind]) return null

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-testid="ai-draft-button"
        className={
          className ??
          'inline-flex items-center gap-1.5 rounded-lg border border-customBlue/30 bg-customBlue/10 px-2.5 py-1 text-[11px] font-black text-customBlue transition hover:bg-customBlue/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40'
        }
      >
        <Sparkles size={13} aria-hidden="true" />
        صياغة بالذكاء الاصطناعي
      </button>

      {open ? (
        <Suspense fallback={null}>
          <AiDraftDialog
            kind={kind}
            text={description}
            category={category}
            images={images}
            limits={status.limits}
            onClose={() => setOpen(false)}
            onApply={(applied) => {
              onApply(applied)
              setOpen(false)
            }}
          />
        </Suspense>
      ) : null}
    </>
  )
}
