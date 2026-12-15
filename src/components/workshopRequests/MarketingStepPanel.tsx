import { useState } from 'react'
import { Link } from 'react-router'
import { CheckCheck, KanbanSquare, Loader2, Megaphone } from 'lucide-react'
import { acknowledgeWorkshopRequestMarketing, type WorkshopRequestFlow } from '@/api/workshopRequestsApi'
import { TASK_STATUS_AR } from '@/data/operationsLabels'
import type { TaskStatus } from '@/types/operations'
import { ACCEPTANCE_AR, MARKETING_STEP, boardTaskPath, formatFlowDateTime } from './flowFormat'
import { BTN_APPROVE, BTN_PRIMARY, BTN_QUIET, HINT, type RunFlowAction } from './flowUi'

/** «أكّد التسويق الاطلاع: الاسم — الوقت», once the marketing step has been acknowledged. */
export function MarketingAcknowledgement({ flow }: { flow: WorkshopRequestFlow }) {
  if (!flow.marketing_acknowledged_by && !flow.marketing_acknowledged_at) return null
  return (
    <p className="rounded-2xl bg-brand-50 px-4 py-2.5 text-[12px] font-bold text-brand-700 ring-1 ring-brand-200" data-testid="marketing-acknowledged">
      أكّد التسويق الاطلاع: {flow.marketing_acknowledged_by?.name ?? '—'}
      {flow.marketing_acknowledged_at ?
        <> — <time dateTime={flow.marketing_acknowledged_at} className="tabular-nums">{formatFlowDateTime(flow.marketing_acknowledged_at)}</time></>
      : null}
    </p>
  )
}

/**
 * Step 5 (media & marketing) has no approve and no reject: the department works on its board task, then confirms it has seen the
 * request and passes it to the quality final review. The task's state is shown read-only; the task itself opens on the board.
 */
export function MarketingStepPanel({
  requestId,
  flow,
  busy,
  run,
}: {
  requestId: number
  flow: WorkshopRequestFlow
  busy: boolean
  run: RunFlowAction
}) {
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const task = flow.marketing_task
  const atMarketing = flow.current_step === MARKETING_STEP && !flow.is_closed

  async function acknowledge() {
    setError(null)
    const err = await run(() => acknowledgeWorkshopRequestMarketing(requestId, MARKETING_STEP))
    if (err) setError(err.message)
    else setConfirming(false)
  }

  return (
    <div className="space-y-4" data-testid="marketing-step-panel">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-2xl bg-customBlue/10 text-customBlue">
          <Megaphone className="h-4 w-4" aria-hidden="true" />
        </span>
        <p className={HINT}>
          مرحلة الإعلام والتسويق لا تتضمن قبولًا أو رفضًا: يعمل الفريق على مهمة التسويق في لوحة التشغيل، ثم يؤكد الاطلاع ليصل الطلب إلى المراجعة النهائية للجودة.
        </p>
      </div>

      {task ?
        <dl className="grid grid-cols-1 gap-2 rounded-2xl bg-slate-50 p-3 text-[12px] ring-1 ring-slate-200 sm:grid-cols-3" data-testid="marketing-task-summary">
          <div className="min-w-0 sm:col-span-3">
            <dt className="font-black text-slate-500">مهمة التسويق</dt>
            <dd className="break-words font-black text-deepBlue">{task.title || `#${task.id}`}</dd>
          </div>
          <div>
            <dt className="font-black text-slate-500">الحالة على اللوحة</dt>
            <dd className="font-bold text-deepBlue">{task.status ? (TASK_STATUS_AR[task.status as TaskStatus] ?? task.status) : '—'}</dd>
          </div>
          <div>
            <dt className="font-black text-slate-500">القبول</dt>
            <dd className="font-bold text-deepBlue">{task.acceptance_status ? (ACCEPTANCE_AR[task.acceptance_status] ?? task.acceptance_status) : '—'}</dd>
          </div>
          <div className="min-w-0">
            <dt className="font-black text-slate-500">المكلّف</dt>
            <dd className="break-words font-bold text-deepBlue">{task.assigned_to_name ?? 'غير مسندة بعد'}</dd>
          </div>
        </dl>
      : atMarketing ?
        <p className={HINT}>لا تظهر لك مهمة التسويق المرتبطة بهذا الطلب.</p>
      : null}

      <MarketingAcknowledgement flow={flow} />

      <div className="flex flex-wrap gap-2">
        {task && flow.actions.can_open_marketing_task ?
          <Link to={boardTaskPath(task.id)} className={BTN_PRIMARY} data-testid="open-marketing-task">
            <KanbanSquare className="h-4 w-4" aria-hidden="true" />
            فتح مهمة التسويق
          </Link>
        : null}
        {flow.actions.can_marketing_acknowledge && !confirming ?
          <button type="button" className={BTN_APPROVE} disabled={busy} onClick={() => setConfirming(true)}>
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            تم الاطلاع وإرسال للجودة
          </button>
        : null}
      </div>

      {flow.actions.can_marketing_acknowledge && confirming ?
        <div className="space-y-3 rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200" role="group" aria-label="تأكيد الاطلاع">
          <p className="text-[13px] font-black text-emerald-800">تأكيد الاطلاع وتمرير الطلب إلى إدارة الجودة والحوكمة للمراجعة النهائية؟</p>
          {error ? <p className="text-[12px] font-bold text-red-700" role="alert">{error}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_APPROVE} disabled={busy} onClick={() => void acknowledge()}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCheck className="h-4 w-4" aria-hidden="true" />}
              تأكيد
            </button>
            <button type="button" className={BTN_QUIET} disabled={busy} onClick={() => { setConfirming(false); setError(null) }}>
              إلغاء
            </button>
          </div>
        </div>
      : null}
    </div>
  )
}
