import { useCallback, useEffect, useState } from 'react'
import { BarChart3, Info, Loader2, RotateCcw } from 'lucide-react'
import { fetchRegistrationSourceReport, type MaterialType, type RegistrationSourceReport as Report } from '@/api/marketingMaterialsApi'
import { formatEnglishCount } from '@/utils/formatEnglishNumber'
import { formatRate } from './materialFormat'
import { PlatformName } from '@/components/marketingContent/ContentBits'

type Props = {
  type: MaterialType
  id: number
  className?: string
}

type State =
  | { kind: 'loading' }
  | { kind: 'hidden' }
  | { kind: 'error' }
  | { kind: 'ready'; report: Report }

const DEFINITION_ORDER: ReadonlyArray<[string, string]> = [
  ['registrations', 'المسجلون'],
  ['attendees', 'الحاضرون'],
  ['attendance_rate', 'نسبة الحضور'],
  ['unknown', 'غير معروف'],
]

/**
 * «مصدر رابط التسجيل»: registrations, attendees and attendance rate per platform link of one workshop / course / path.
 * Shown only to a viewer the server lets read it (`registration_sources.view`): a 403 hides the whole section.
 */
export default function RegistrationSourceReport({ type, id, className = '' }: Props) {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)

  // Re-arm the loading state during render when the item changes (react.dev "adjusting state when a prop changes").
  const [seen, setSeen] = useState({ type, id, attempt })
  if (seen.type !== type || seen.id !== id || seen.attempt !== attempt) {
    setSeen({ type, id, attempt })
    setState({ kind: 'loading' })
  }

  useEffect(() => {
    let alive = true
    fetchRegistrationSourceReport(type, id).then(
      (report) => {
        if (alive) setState(report ? { kind: 'ready', report } : { kind: 'hidden' })
      },
      () => {
        if (alive) setState({ kind: 'error' })
      },
    )

    return () => {
      alive = false
    }
  }, [type, id, attempt])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  if (state.kind === 'hidden') return null

  return (
    <section
      aria-labelledby={`registration-sources-${type}-${id}`}
      data-testid="registration-source-report"
      className={`rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 ${className}`}
    >
      <header className="mb-3 flex items-center gap-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-customBlue/10 text-customBlue" aria-hidden>
          <BarChart3 className="size-4" />
        </span>
        <h3 id={`registration-sources-${type}-${id}`} className="text-[15px] font-black text-deepBlue">
          مصدر رابط التسجيل
        </h3>
      </header>

      {state.kind === 'loading' ?
        <div className="flex items-center justify-center gap-2 py-8 text-[13px] font-bold text-ink-600" role="status">
          <Loader2 className="size-4 animate-spin text-customBlue" aria-hidden />
          جارٍ تحميل التقرير…
        </div>
      : state.kind === 'error' ?
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-accent-50 px-4 py-3" role="alert">
          <p className="text-[13px] font-bold text-accent-800">تعذّر تحميل تقرير مصدر رابط التسجيل.</p>
          <button
            type="button"
            onClick={retry}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-accent-200 bg-white px-3 py-1.5 text-xs font-black text-deepBlue hover:bg-accent-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-customBlue"
          >
            <RotateCcw className="size-3.5" aria-hidden />
            إعادة المحاولة
          </button>
        </div>
      : <ReportTable report={state.report} />}
    </section>
  )
}

function ReportTable({ report }: { report: Report }) {
  const definitions = DEFINITION_ORDER.filter(([key]) => typeof report.definitions[key] === 'string' && report.definitions[key] !== '')

  return (
    <>
      <div className="relative overflow-x-auto rounded-xl border border-slate-100">
        <table className="w-full min-w-[18rem] text-right text-[13px]">
          <caption className="sr-only">التسجيلات والحضور حسب مصدر رابط التسجيل</caption>
          <thead className="bg-slate-50 text-ink-600">
            <tr>
              <th scope="col" className="px-3 py-2.5 font-black">المصدر</th>
              <th scope="col" className="px-3 py-2.5 font-black">المسجلون</th>
              <th scope="col" className="px-3 py-2.5 font-black">الحاضرون</th>
              <th scope="col" className="px-3 py-2.5 font-black">نسبة الحضور</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-deepBlue">
            {report.sources.map((row) => (
              <tr key={row.source} data-testid={`source-row-${row.source}`}>
                <th scope="row" className="px-3 py-2.5 font-bold"><PlatformName platform={row.source} label={row.label} /></th>
                <td className="px-3 py-2.5 tabular-nums" dir="ltr">{formatEnglishCount(row.registrations)}</td>
                <td className="px-3 py-2.5 tabular-nums" dir="ltr">{formatEnglishCount(row.attendees)}</td>
                <td className="px-3 py-2.5 tabular-nums" dir="ltr">{formatRate(row.attendance_rate)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-black text-deepBlue">
            <tr data-testid="source-row-totals">
              <th scope="row" className="px-3 py-2.5">الإجمالي</th>
              <td className="px-3 py-2.5 tabular-nums" dir="ltr">{formatEnglishCount(report.totals.registrations)}</td>
              <td className="px-3 py-2.5 tabular-nums" dir="ltr">{formatEnglishCount(report.totals.attendees)}</td>
              <td className="px-3 py-2.5 tabular-nums" dir="ltr">{formatRate(report.totals.attendance_rate)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {definitions.length > 0 ?
        <div className="mt-3 flex gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-[13px] leading-relaxed text-ink-700">
          <Info className="mt-1 size-3.5 shrink-0 text-customBlue" aria-hidden />
          <dl className="max-w-[70ch] space-y-1">
            {definitions.map(([key, label]) => (
              <div key={key}>
                <dt className="inline font-black text-deepBlue">{label}: </dt>
                <dd className="inline">{report.definitions[key]}</dd>
              </div>
            ))}
          </dl>
        </div>
      : null}
    </>
  )
}
