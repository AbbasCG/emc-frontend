import { X } from 'lucide-react'
import type { LateReason, Member, UnassignedFilter } from '@/api/marketingContentApi'
import { countLabel, NOUNS } from '../contentDisplay'
import { overviewFilterCount, type PlannerState } from './plannerQuery'

/**
 * The filters a planner URL got from an indicator of «نظرة عامة» (waiting for review, overdue, unassigned, one person's work,
 * a given set of pieces). They have no select of their own, so each one is a removable chip above the results.
 */

const LATE_REASON_LABELS: Record<LateReason, string> = {
  content_due: 'النص متأخر',
  design_due: 'التصميم متأخر',
  publish_due: 'النشر متأخر',
  proposed_due: 'مضى موعد النشر المقترح',
}

const UNASSIGNED_LABELS: Record<UnassignedFilter, string> = {
  content_owner: 'بلا مسؤول محتوى',
  designer: 'بلا مصمم',
  platform_owner: 'منصات بلا مسؤول',
  any: 'غير مُسندة',
}

export default function OverviewFilterChips({ state, members, onChange }: { state: PlannerState; members: Member[]; onChange: (patch: Partial<PlannerState>) => void }) {
  if (overviewFilterCount(state) === 0) return null
  const chips: { key: string; label: string; clear: Partial<PlannerState> }[] = []
  if (state.reviewerQueue) chips.push({ key: 'rq', label: state.reviewerQueue === 'mine' ? 'بانتظار مراجعتك' : 'بانتظار المراجعة', clear: { reviewerQueue: null } })
  if (state.overdue !== null) chips.push({ key: 'od', label: state.overdue ? 'متأخرة' : 'غير متأخرة', clear: { overdue: null } })
  if (state.unassigned) chips.push({ key: 'un', label: UNASSIGNED_LABELS[state.unassigned], clear: { unassigned: null } })
  if (state.assignee) {
    const name = members.find((m) => m.id === state.assignee)?.name
    chips.push({ key: 'as', label: name ? `أعمال ${name}` : 'أعمال شخص محدد', clear: { assignee: null } })
  }
  if (state.lateReason) chips.push({ key: 'lr', label: LATE_REASON_LABELS[state.lateReason], clear: { lateReason: null } })
  if (state.pieceIds.length > 0) chips.push({ key: 'ids', label: `قطع محددة: ${countLabel(state.pieceIds.length, NOUNS.piece)}`, clear: { pieceIds: [] } })

  return (
    <div role="group" aria-label="تصفية من النظرة العامة" className="mt-2.5 flex flex-wrap items-center gap-1.5">
      <span className="text-[12px] font-black text-ink-500">من النظرة العامة:</span>
      {chips.map((c) => (
        <span key={c.key} className="inline-flex min-h-[32px] items-center gap-1 rounded-full bg-brand-50 ps-3 pe-1 text-[12px] font-black text-brand-700 ring-1 ring-brand-200">
          {c.label}
          <button
            type="button"
            onClick={() => onChange(c.clear)}
            aria-label={`إزالة التصفية: ${c.label}`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-white emc-focus-ring"
          >
            <X size={13} aria-hidden="true" />
          </button>
        </span>
      ))}
    </div>
  )
}
