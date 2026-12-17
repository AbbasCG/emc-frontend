import { Check, Lock, X } from 'lucide-react'
import type { ProgramBlock } from '@/api/marketingContentApi'
import { durationLabel, MECCA_TIMEZONE, meccaNlTime, priceLabel } from './contentDisplay'
import { formatInZone } from '@/utils/userTimezone'

/**
 * The campaign's EMC program, read-only: day (in Mecca), time in Mecca | the Netherlands, duration, price, trainer and whether
 * the program link is available. These values always come from the program record, never from the form.
 */
export default function ProgramFacts({ program }: { program: ProgramBlock | null }) {
  if (!program) {
    return (
      <p className="rounded-xl bg-ink-50 px-3 py-2 text-[12px] font-bold text-ink-500 ring-1 ring-ink-100">
        الحملة غير مرتبطة ببرنامج في سجل EMC؛ تُحدَّد المواعيد يدويًا.
      </p>
    )
  }
  // A date without a time is still shown (read at Mecca noon so the calendar day never shifts).
  const day = formatInZone(program.starts_at ?? (program.start_date ? `${program.start_date}T09:00:00Z` : ''), MECCA_TIMEZONE)
  const facts = [
    day ? `${day.dayName} ${day.dateLabel}` : 'تاريخ البرنامج غير محدد',
    meccaNlTime(program.starts_at),
    [durationLabel(program.duration_minutes), priceLabel(program)].filter(Boolean).join(' · '),
    program.trainer ?? '',
  ].filter(Boolean)

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl bg-ink-50 px-3 py-2 text-[12px] font-bold text-ink-600 ring-1 ring-ink-100" data-testid="program-facts">
      <span className="inline-flex items-center gap-1 text-ink-500">
        <Lock size={13} aria-hidden="true" />
        من سجل EMC
      </span>
      {facts.map((f) => <span key={f}>{f}</span>)}
      {program.starts_at && !program.start_confirmed && <span className="text-accent-900">الموعد غير مؤكد بعد</span>}
      <span className={program.link_available ? 'inline-flex items-center gap-1 text-success' : 'inline-flex items-center gap-1 text-danger'}>
        {program.link_available ? <Check size={13} aria-hidden="true" /> : <X size={13} aria-hidden="true" />}
        {program.link_available ? 'رابط البرنامج متاح' : 'رابط البرنامج غير متاح'}
      </span>
    </div>
  )
}
