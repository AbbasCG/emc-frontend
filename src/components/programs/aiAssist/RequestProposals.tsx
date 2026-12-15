import { useState } from 'react'
import { CalendarClock, Check, CreditCard, FileInput, Search, UserRound } from 'lucide-react'
import { cn } from '@/lib/utils'
import { FOCUS_RING } from '@/components/aiDraft/styles'
import type { PrefillNeedsDecision, PrefillScheduleOption } from '@/api/workshopRequestsApi'
import { formatProposedDate, parseProposedTimeRange, proposedDay } from './requestProposalTime'

/**
 * What a workshop request only PROPOSES (dates, price, trainer), shown next to the field it belongs to in the form's own
 * step. Nothing is written by showing it: each block writes the form's state only when its «استخدام …» button is pressed,
 * through the form's own setters (so the form's rules — the workshop's same-day end, the end-time autofill — apply). The
 * proposal stays on screen for reference and is never applied again by itself. Nothing here saves anything.
 */

type ScheduleProposal = Extract<PrefillNeedsDecision, { field: 'schedule' }>
type PriceProposal = Extract<PrefillNeedsDecision, { field: 'price' }>
type InstructorProposal = Extract<PrefillNeedsDecision, { field: 'instructor' }>

const ORDINAL = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس']

const BOX = 'rounded-2xl border border-customBlue/25 bg-customBlue/[0.05] p-3 text-xs font-semibold leading-relaxed text-navy'
const BTN = cn(
  'inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-customBlue/35 bg-white px-3 text-xs font-black text-deepBlue transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none sm:min-h-9',
  FOCUS_RING,
)

function Heading({ icon: Icon, children }: { icon: typeof CalendarClock; children: string }) {
  return (
    <p className="flex flex-wrap items-center gap-2 font-black text-navy">
      <Icon size={14} className="text-customBlue" aria-hidden="true" />
      {children}
      <span className="inline-flex items-center gap-1 rounded-full border border-customBlue/30 bg-white px-2 py-0.5 text-[10px] font-black text-customBlue">
        <FileInput size={11} aria-hidden="true" />
        من طلب الورشة
      </span>
    </p>
  )
}

export type ProposedScheduleChoice = { date: string; start: string | null; end: string | null }

/** «الموعد المقترح في طلب الورشة» next to the date / time inputs of the scheduling step. */
export function ProposedSchedule({
  proposal,
  currentDate,
  currentStart,
  onUse,
}: {
  proposal: ScheduleProposal
  currentDate: string
  currentStart: string
  onUse: (choice: ProposedScheduleChoice) => void
}) {
  const [used, setUsed] = useState('')
  // the option chosen in the request first, then the others in their order
  const options = [...proposal.options].sort((a, b) => Number(b.option === proposal.selectedOption) - Number(a.option === proposal.selectedOption))
  const several = options.length > 1

  const use = (o: PrefillScheduleOption) => {
    const date = proposedDay(o.date)
    if (!date) return
    const { start, end } = parseProposedTimeRange(o.time)
    onUse({ date, start, end })
    setUsed(`استُخدم الموعد المقترح: ${formatProposedDate(o.date)}${start ? ` · ${start}${end ? `–${end}` : ''}` : '. اختر الوقت بنفسك.'}`)
  }

  return (
    <section aria-label="الموعد المقترح في طلب الورشة" data-testid="proposed-schedule" className={cn(BOX, 'mt-4')}>
      <Heading icon={CalendarClock}>الموعد المقترح في طلب الورشة</Heading>
      <p className="mt-1 text-[11px] font-bold text-slate-600" data-testid="proposed-schedule-timezone">
        الوقت كما كتبه مقدّم الطلب، ويُعامل بتوقيت هولندا عند الاستخدام
      </p>
      <ul className="mt-2 space-y-2">
        {options.map((o) => {
          const day = proposedDay(o.date)
          const { start } = parseProposedTimeRange(o.time)
          const isCurrent = day !== '' && day === currentDate && (!start || start === currentStart)
          return (
            <li key={o.option} data-testid={`proposed-schedule-option-${o.option}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-slate-200">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {several ? <span className="text-slate-600">الخيار {ORDINAL[o.option - 1] ?? o.option}:</span> : null}
                <span className="font-black">{formatProposedDate(o.date) || '—'}</span>
                {o.time ?
                  <bdi dir="auto" className="tabular-nums text-slate-700">
                    {o.time}
                  </bdi>
                : <span className="text-slate-500">بدون وقت</span>}
                {proposal.selectedOption === o.option ? <span className="rounded-full bg-customBlue/10 px-1.5 text-[10px] font-black text-customBlue">المختار في الطلب</span> : null}
                {isCurrent ?
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 text-[10px] font-black text-emerald-800">
                    <Check size={10} aria-hidden="true" />
                    مطابق للموعد الحالي
                  </span>
                : null}
              </span>
              {day ?
                <button
                  type="button"
                  onClick={() => use(o)}
                  className={BTN}
                  aria-label={several ? `استخدام الموعد المقترح: الخيار ${ORDINAL[o.option - 1] ?? o.option}` : 'استخدام الموعد المقترح'}
                >
                  استخدام الموعد المقترح
                </button>
              : null}
            </li>
          )
        })}
      </ul>
      <p className="mt-2 text-[11px] font-bold text-slate-600">يمكنك اختيار تاريخ أو وقت آخر من الحقول؛ يبقى المقترح هنا للرجوع إليه ولا يُطبَّق إلا بالضغط على الزر. تأكيد الموعد خطوة مستقلة كما هي.</p>
      <p className="sr-only" aria-live="polite" data-testid="proposed-schedule-status">
        {used}
      </p>
    </section>
  )
}

/** «المدرب المقترح في طلب الورشة» next to the trainer picker: it only fills the SEARCH box (no trainer is chosen by it). */
export function ProposedInstructor({ proposal, onSearch }: { proposal: InstructorProposal; onSearch: (name: string) => void }) {
  return (
    <div data-testid="proposed-instructor" className={BOX}>
      <Heading icon={UserRound}>المدرب المقترح في طلب الورشة</Heading>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
        <span>
          <span className="font-black">{proposal.name}</span>
          {proposal.jobTitle ? <span className="text-slate-600"> — {proposal.jobTitle}</span> : null}
        </span>
        <button type="button" onClick={() => onSearch(proposal.name)} className={BTN}>
          <Search size={13} aria-hidden="true" />
          البحث عنه في القائمة
        </button>
      </div>
      <p className="mt-1 text-[11px] font-bold text-slate-600">اختر المدرب من النتائج أو ادعُه إن لم يكن في القائمة.</p>
    </div>
  )
}

/** «رسوم الحضور المقترحة في طلب الورشة» next to the price field. */
export function ProposedPrice({ proposal, current, onUse }: { proposal: PriceProposal; current: { free: boolean; price: string }; onUse: (free: boolean, price: string) => void }) {
  const amount = proposal.amount != null && proposal.amount > 0 ? String(proposal.amount) : ''
  const usable = proposal.type === 'free' || amount !== ''
  const isCurrent = proposal.type === 'free' ? current.free : !current.free && Number(current.price) === Number(amount)
  return (
    <div data-testid="proposed-price" className={BOX}>
      <Heading icon={CreditCard}>السعر المقترح في طلب الورشة</Heading>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
        <span className="font-black">{proposal.type === 'free' ? 'مجاني' : `مدفوع${amount ? ` — ${amount}` : ''}`}</span>
        {usable && !isCurrent ?
          <button type="button" onClick={() => onUse(proposal.type === 'free', amount)} className={BTN}>
            استخدام السعر المقترح
          </button>
        : isCurrent ?
          <span className="inline-flex items-center gap-1 text-[11px] font-black text-emerald-800">
            <Check size={12} aria-hidden="true" />
            مطابق للسعر الحالي
          </span>
        : null}
      </div>
    </div>
  )
}
