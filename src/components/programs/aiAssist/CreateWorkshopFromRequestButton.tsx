import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { FilePlus2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { FOCUS_RING } from '@/components/aiDraft/styles'
import { usePageAccess } from '@/contexts/PageAccessContext'
import { fetchWorkshopRequestProgramPrefill } from '@/api/workshopRequestsApi'

const PROGRAMS_CONSOLE_PATH = '/dashboard/admin/programs'

const workshopDraftFromRequestPath = (requestId: number) => `${PROGRAMS_CONSOLE_PATH}?from_request=${requestId}`

/** The workflow step owned by «إدارة البرامج والمسارات»: the only step where a workshop draft is made from the request. */
const PROGRAMS_REQUEST_STEP = 2

/**
 * «إنشاء مسودة ورشة من الطلب» on a workshop request. Shown only while the request is at the programs step (step 2) and not
 * rejected, to whoever may open the programs console (the same page-access decision as the route) AND may create a program
 * from this request (the prefill endpoint answers 403 otherwise; it is not even asked outside that step). It only navigates:
 * the form opens as a new workshop on «المدرب والجدولة», and nothing is saved until the manager presses a save button there.
 * Once the request is linked to a program (`flow.linked_program`) the button is not shown: a second program from the same request
 * would be refused (409 WORKSHOP_REQUEST_ALREADY_LINKED), and the request page shows the linked program instead.
 */
export function CreateWorkshopFromRequestButton({
  requestId,
  currentStep,
  rejected = false,
  linkedProgramId = null,
  className,
}: {
  requestId: number
  /** The request's `current_step` (1..7). */
  currentStep: number | null | undefined
  rejected?: boolean
  /** The program already linked to the request (`flow.linked_program.id`), if any. */
  linkedProgramId?: number | null
  className?: string
}) {
  const navigate = useNavigate()
  const { canAccessPath } = usePageAccess()
  const atProgramsStep = currentStep === PROGRAMS_REQUEST_STEP && !rejected && !(linkedProgramId != null && linkedProgramId > 0)
  const mayOpenConsole = atProgramsStep && canAccessPath(PROGRAMS_CONSOLE_PATH) === true
  const [allowed, setAllowed] = useState<boolean | null>(null)

  useEffect(() => {
    if (!mayOpenConsole || !(requestId > 0)) return
    const ctrl = new AbortController()
    void fetchWorkshopRequestProgramPrefill(requestId, ctrl.signal).then((res) => {
      if (ctrl.signal.aborted || (!res.ok && res.aborted)) return
      // only a refusal hides the button; a passing failure leaves it (the form says what went wrong)
      setAllowed(res.ok || res.status !== 403)
    })
    return () => ctrl.abort()
  }, [mayOpenConsole, requestId])

  if (!mayOpenConsole || allowed !== true) return null

  return (
    <button
      type="button"
      onClick={() => navigate(workshopDraftFromRequestPath(requestId))}
      className={cn(
        'inline-flex min-h-11 items-center gap-2 rounded-2xl bg-white px-5 py-2.5 text-[13px] font-black text-deepBlue shadow-sm ring-1 ring-white/40 transition hover:bg-slate-100 motion-reduce:transition-none',
        FOCUS_RING,
        className,
      )}
    >
      <FilePlus2 className="h-4 w-4" aria-hidden="true" />
      إنشاء مسودة ورشة من الطلب
    </button>
  )
}
