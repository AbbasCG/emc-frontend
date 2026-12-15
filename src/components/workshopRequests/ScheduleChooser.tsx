import { CalendarCheck2, CalendarPlus } from 'lucide-react'
import type { FlowSchedule } from '@/api/workshopRequestsApi'
import EmcDatePicker from '@/components/ui/EmcDatePicker'
import EmcTimePicker from '@/components/ui/EmcTimePicker'
import { cn } from '@/lib/utils'
import { OPTION_ORDINAL, formatFlowDate, formatFlowDateTime } from './flowFormat'
import { FOCUS, HINT } from './flowUi'
import type { ScheduleChoice } from './flowLogic'

/** The schedule the operations step saved: what, and who set it when. The requester's options stay visible elsewhere. */
export function SavedSchedule({ schedule }: { schedule: FlowSchedule }) {
  if (!schedule.approved_date) return null
  const source =
    schedule.approved_date_option ? `الخيار ${OPTION_ORDINAL[schedule.approved_date_option - 1] ?? schedule.approved_date_option} من مقترحات مقدم الطلب` : 'موعد جديد'
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-emerald-50 px-4 py-3 ring-1 ring-emerald-200" data-testid="saved-schedule">
      <CalendarCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
      <div className="min-w-0 text-right">
        <p className="text-[13px] font-black text-emerald-800">
          الموعد المعتمد: {formatFlowDate(schedule.approved_date)}
          {schedule.approved_time ? <span className="tabular-nums"> · {schedule.approved_time}</span> : null}
        </p>
        <p className="text-[11px] font-semibold text-emerald-700">{source}</p>
        {schedule.set_by ?
          <p className="text-[11px] font-semibold text-emerald-700">
            حدّده: {schedule.set_by.name}
            {schedule.set_at ? <> — <time dateTime={schedule.set_at} className="tabular-nums">{formatFlowDateTime(schedule.set_at)}</time></> : null}
          </p>
        : null}
      </div>
    </div>
  )
}

/**
 * The operations step's schedule: one of the requester's three proposals, or «موعد جديد» (date + optional time). Radio inputs, so
 * the choice is reachable and announced by keyboard and screen reader; options without a date are disabled.
 */
export function ScheduleChooser({
  schedule,
  value,
  onChange,
  disabled,
  error,
}: {
  schedule: FlowSchedule
  value: ScheduleChoice
  onChange: (next: ScheduleChoice) => void
  disabled?: boolean
  error?: string | null
}) {
  const options = schedule.options.length ? schedule.options : [1, 2, 3].map((n) => ({ option: n, date: null, time: null }))
  const custom = value?.kind === 'custom' ? value : null
  const radioCard = (checked: boolean, off: boolean) =>
    cn(
      'flex min-h-14 cursor-pointer items-start gap-3 rounded-2xl border p-3 text-right transition-colors motion-reduce:transition-none',
      'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-customBlue/60',
      checked ? 'border-emerald-400 bg-emerald-50 ring-1 ring-emerald-300' : 'border-slate-200 bg-white hover:border-customBlue/40',
      off && 'cursor-not-allowed opacity-50',
    )

  return (
    <fieldset className="min-w-0" disabled={disabled} data-testid="schedule-chooser">
      <legend className="text-[13px] font-black text-deepBlue">موعد الورشة</legend>
      <p className={cn(HINT, 'mt-0.5')}>اختر أحد المواعيد التي اقترحها مقدم الطلب، أو حدّد موعدًا جديدًا. تبقى المقترحات الأصلية كما هي.</p>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map((o) => {
          const off = !o.date
          const checked = value?.kind === 'option' && value.option === o.option
          return (
            <label key={o.option} className={radioCard(checked, off)}>
              <input
                type="radio"
                name="workshop-schedule"
                className={cn('mt-1 h-4 w-4 shrink-0 accent-emerald-600', FOCUS)}
                checked={checked}
                disabled={off}
                onChange={() => onChange({ kind: 'option', option: o.option })}
                aria-label={`الخيار ${OPTION_ORDINAL[o.option - 1] ?? o.option}${o.date ? `: ${formatFlowDate(o.date)}${o.time ? ` ${o.time}` : ''}` : ' (غير متاح)'}`}
              />
              <span className="min-w-0">
                <span className="block text-[11px] font-black text-customBlue">الخيار {OPTION_ORDINAL[o.option - 1] ?? o.option}</span>
                <span className="block text-[13px] font-black text-deepBlue">{o.date ? formatFlowDate(o.date) : 'لم يُقترح'}</span>
                {o.time ? <span className="block text-[12px] font-semibold tabular-nums text-slate-500">{o.time}</span> : null}
              </span>
            </label>
          )
        })}
        <label className={radioCard(custom !== null, false)}>
          <input
            type="radio"
            name="workshop-schedule"
            className={cn('mt-1 h-4 w-4 shrink-0 accent-emerald-600', FOCUS)}
            checked={custom !== null}
            onChange={() => onChange({ kind: 'custom', date: '', time: '' })}
            aria-label="موعد جديد"
          />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 text-[13px] font-black text-deepBlue">
              <CalendarPlus className="h-4 w-4 text-customBlue" aria-hidden="true" />
              موعد جديد
            </span>
            <span className="block text-[12px] font-semibold text-slate-500">تاريخ ووقت غير المقترحة</span>
          </span>
        </label>
      </div>

      {custom ?
        <div className="mt-3 grid grid-cols-1 gap-3 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200 sm:grid-cols-2" data-testid="custom-schedule">
          <EmcDatePicker
            label="تاريخ الموعد"
            layout="stacked"
            required
            value={custom.date}
            showPresets={false}
            onChange={(date) => onChange({ ...custom, date })}
          />
          <EmcTimePicker label="وقت البداية (اختياري)" value={custom.time} onChange={(time) => onChange({ ...custom, time })} />
        </div>
      : null}

      {error ? <p className="mt-2 text-[12px] font-bold text-red-700" role="alert">{error}</p> : null}
    </fieldset>
  )
}
