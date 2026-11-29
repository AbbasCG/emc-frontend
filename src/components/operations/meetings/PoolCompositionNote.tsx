import { Info } from 'lucide-react'
import type { PoolComposition } from '@/api/meetingsApi'

type Props = {
  composition: PoolComposition | null | undefined
  /** Whose people these are: «هذا الاجتماع» · «الإدارة» · «نطاقك». */
  subject: string
  /** What the eligible people can be used for, with its preposition: «لتسجيل الحضور» · «للدعوة». */
  purpose: string
}

/**
 * Says WHY a list is shorter than the group it came from. The server counts, among the people who belong to the audience, those the
 * eligibility rules leave out (an LMS-only student account, an inactive account). Without this a list of 40 next to a roster of 50 looks
 * like a list that was cut off. Renders nothing when nobody was left out.
 */
export function PoolCompositionNote({ composition, subject, purpose }: Props) {
  if (!composition || composition.audienceTotal <= composition.eligible) return null

  const reasons = [
    composition.students > 0 ? `حسابات طلاب (${composition.students})` : null,
    composition.inactive > 0 ? `حسابات غير نشطة (${composition.inactive})` : null,
  ].filter((r): r is string => r !== null)

  return (
    <p data-testid="pool-composition" className="flex items-start gap-2 rounded-2xl bg-accent-50 px-3.5 py-2.5 text-[11px] font-bold leading-6 text-accent-800">
      <Info size={14} className="mt-1 shrink-0" aria-hidden="true" />
      <span>
        يضم {subject} {composition.audienceTotal} عضوًا، والمؤهلون {purpose} منهم {composition.eligible}.
        {reasons.length > 0 && <> المستبعدون: {reasons.join(' و')}.</>}
      </span>
    </p>
  )
}
