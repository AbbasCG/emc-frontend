import type { ReactNode } from 'react'
import { Check, Lock, X } from 'lucide-react'
import type { ProgramBlock } from '@/api/marketingContentApi'
import { durationLabel, MECCA_TIMEZONE, meccaNlTime, priceLabel } from './contentDisplay'
import { formatInZone } from '@/utils/userTimezone'
import { READING_LABEL } from './ReadableText'

/**
 * The campaign's EMC program, read-only: day (in Mecca), time in Mecca | the Netherlands, duration, price, trainer and whether
 * the program link is available. These values always come from the program record, never from the form.
 *
 * `variant="rows"` (the content card): the same facts as labelled rows, the start named by `dateLabel` («موعد الورشة») so it is
 * never taken for a piece's publish date. The default is the compact one-line strip of the add-content and workshop-plan windows.
 */
export default function ProgramFacts({
  program,
  variant = 'strip',
  dateLabel = 'موعد البرنامج',
}: {
  program: ProgramBlock | null
  variant?: 'strip' | 'rows'
  dateLabel?: string
}) {
  if (!program) {
    return (
      <p className="rounded-xl bg-ink-50 px-3 py-2 text-[12px] font-bold text-ink-500 ring-1 ring-ink-100">
        الحملة غير مرتبطة ببرنامج في سجل EMC؛ تُحدَّد المواعيد يدويًا.
      </p>
    )
  }
  // A date without a time is still shown (read at Mecca noon so the calendar day never shifts).
  const day = formatInZone(program.starts_at ?? (program.start_date ? `${program.start_date}T09:00:00Z` : ''), MECCA_TIMEZONE)
  const dayText = day ? `${day.dayName} ${day.dateLabel}` : 'تاريخ البرنامج غير محدد'
  const time = meccaNlTime(program.starts_at)
  const terms = [durationLabel(program.duration_minutes), priceLabel(program)].filter(Boolean).join(' · ')
  const unconfirmed = Boolean(program.starts_at) && !program.start_confirmed
  const link = (
    <span className={program.link_available ? 'inline-flex items-center gap-1 text-success' : 'inline-flex items-center gap-1 text-danger'}>
      {program.link_available ? <Check size={13} aria-hidden="true" /> : <X size={13} aria-hidden="true" />}
      {program.link_available ? 'رابط البرنامج متاح' : 'رابط البرنامج غير متاح'}
    </span>
  )

  if (variant === 'rows') {
    const rows: { label: string; value: ReactNode; testId?: string }[] = [
      {
        label: dateLabel,
        testId: 'program-date',
        value: (
          <>
            <span className="block">{dayText}</span>
            {time && <span className="block">{time}</span>}
            {unconfirmed && <span className="block text-[13px] text-accent-900">الموعد غير مؤكد بعد</span>}
          </>
        ),
      },
    ]
    if (terms) rows.push({ label: 'المدة والسعر', value: terms })
    if (program.trainer) rows.push({ label: 'المدرّب', value: program.trainer })
    rows.push({ label: 'رابط البرنامج', value: link })

    return (
      <div className="space-y-3" data-testid="program-facts">
        <p className="inline-flex items-center gap-1 text-[12px] font-bold text-ink-500">
          <Lock size={13} aria-hidden="true" />
          من سجل EMC
        </p>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {rows.map((r) => (
            <div key={r.label} className="min-w-0 space-y-0.5" data-testid={r.testId}>
              <dt className={READING_LABEL}>{r.label}</dt>
              <dd className="break-words text-[15px] font-bold leading-[1.7] text-navy">{r.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    )
  }

  const facts = [dayText, time, terms, program.trainer ?? ''].filter(Boolean)

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl bg-ink-50 px-3 py-2 text-[12px] font-bold text-ink-600 ring-1 ring-ink-100" data-testid="program-facts">
      <span className="inline-flex items-center gap-1 text-ink-500">
        <Lock size={13} aria-hidden="true" />
        من سجل EMC
      </span>
      {facts.map((f) => <span key={f}>{f}</span>)}
      {unconfirmed && <span className="text-accent-900">الموعد غير مؤكد بعد</span>}
      {link}
    </div>
  )
}
