import { BadgeCheck, Check, Clock, Eye, SkipForward, User, XCircle } from 'lucide-react'
import type { FlowStep, WorkshopRequestFlow } from '@/api/workshopRequestsApi'
import { cn } from '@/lib/utils'
import { FINAL_QUALITY_STEP, MARKETING_STEP, formatFlowDateTime, stepChip } from './flowFormat'
import { SECTION_TITLE } from './flowUi'

function StepMarker({ step }: { step: FlowStep }) {
  const s = step.status
  const base = 'relative z-10 grid h-10 w-10 shrink-0 place-items-center rounded-2xl text-[12px] font-black ring-4 ring-white'
  if (s === 'approved') return <span className={cn(base, 'bg-emerald-600 text-white')}><Check className="h-5 w-5" aria-hidden="true" /></span>
  if (s === 'rejected') return <span className={cn(base, 'bg-red-600 text-white')}><XCircle className="h-5 w-5" aria-hidden="true" /></span>
  if (s === 'skipped') return <span className={cn(base, 'bg-sky-100 text-sky-700')}><SkipForward className="h-4 w-4" aria-hidden="true" /></span>
  if (s === 'acknowledged') return <span className={cn(base, 'bg-brand-600 text-white')}><Eye className="h-4 w-4" aria-hidden="true" /></span>
  if (step.is_current) return <span className={cn(base, 'bg-customOrange text-white shadow-md')}><Clock className="h-4 w-4" aria-hidden="true" /></span>
  return <span className={cn(base, 'bg-slate-100 text-slate-500')}>{step.number}</span>
}

/**
 * «تسلسل الطلب»: the seven steps as the server reports them, each with its chip, who acted and when. The headline is the server's
 * own status sentence; a free workshop shows the finance step as skipped, so every viewer sees why it was not reviewed.
 */
export function WorkshopFlowTimeline({ flow }: { flow: WorkshopRequestFlow }) {
  const finalApproved = flow.workflow_status === 'final_approved'

  return (
    <section aria-labelledby="flow-timeline-title" data-testid="flow-timeline">
      <h2 id="flow-timeline-title" className={SECTION_TITLE}>تسلسل الطلب</h2>
      {flow.status_label ?
        <p className="mt-1.5 text-[13px] font-bold text-slate-600" data-testid="flow-status-label">{flow.status_label}</p>
      : null}

      {finalApproved ?
        <div className="mt-4 flex items-start gap-3 rounded-2xl bg-emerald-50 px-4 py-3 ring-1 ring-emerald-200" role="status" data-testid="final-approved-banner">
          <BadgeCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[14px] font-black text-emerald-800">معتمد نهائيًا</p>
            <p className="text-[12px] font-semibold text-emerald-700">الورشة جاهزة للتنفيذ</p>
          </div>
        </div>
      : null}

      <ol className="relative mt-5 space-y-5">
        <span className="absolute bottom-6 end-[19px] top-2 w-0.5 bg-slate-200" aria-hidden="true" />
        {flow.steps.map((step) => {
          const chip = stepChip(step.status, step.status_label)
          const actor = step.actor?.name ?? step.actor_name
          const isFinalQuality = step.number === FINAL_QUALITY_STEP
          return (
            <li key={step.number} className="relative flex items-start gap-3" data-testid={`flow-step-${step.number}`} aria-current={step.is_current ? 'step' : undefined}>
              <StepMarker step={step} />
              <div className="min-w-0 flex-1 text-right">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p className={cn('break-words text-[13px] font-black', step.is_current ? 'text-customBlue' : 'text-deepBlue')}>
                    <span className="text-slate-400">{step.number}.</span> {step.label}
                  </p>
                  {isFinalQuality ?
                    <span className="rounded-lg bg-brand-50 px-2 py-0.5 text-[10px] font-black text-brand-700 ring-1 ring-brand-200">مراجعة نهائية</span>
                  : null}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className={cn('rounded-lg px-2 py-0.5 text-[11px] font-black ring-1', chip.tone)} data-testid="step-chip">
                    {chip.label}
                  </span>
                  {step.is_current ?
                    <span className="text-[11px] font-black text-customBlue">المرحلة الحالية</span>
                  : null}
                </div>
                {actor || step.acted_at ?
                  <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] font-semibold text-slate-500">
                    {actor ?
                      <span className="inline-flex items-center gap-1">
                        <User className="h-3 w-3" aria-hidden="true" />
                        {step.number === MARKETING_STEP && step.status === 'acknowledged' ? `أكّد الاطلاع: ${actor}` : actor}
                      </span>
                    : null}
                    {step.acted_at ? <time dateTime={step.acted_at} className="tabular-nums">{formatFlowDateTime(step.acted_at)}</time> : null}
                  </p>
                : null}
                {step.notes && step.notes !== chip.label ?
                  <p className="mt-1.5 whitespace-pre-wrap break-words rounded-xl bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200/80">
                    {step.notes}
                  </p>
                : null}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
