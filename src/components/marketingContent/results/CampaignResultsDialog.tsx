import { useId, useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { BarChart3, ExternalLink, Info, RotateCcw } from 'lucide-react'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import EmcButton from '@/components/ui/EmcButton'
import {
  fetchCampaignResults,
  programCrossCheckHref,
  qualityCrossCheckHref,
  SOURCE_LABELS,
  type CampaignResults,
  type ResultsBlock,
  type ResultsRow,
} from '@/api/marketingResultsApi'
import { toContentError } from '@/api/marketingContentApi'
import { formatRate } from '@/components/marketing/materialFormat'
import { formatEnglishCount } from '@/utils/formatEnglishNumber'
import { cn } from '@/lib/utils'
import { useOptionalPageAccess } from '@/contexts/PageAccessContext'
import { meccaNlAt, viewerTimezone } from '../contentDisplay'
import { rangeError, readResultsPlatform, readResultsRange, ZONE_LABELS } from './resultsModel'
import { PlatformName } from '../ContentBits'

type Load = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: CampaignResults }

const inputClass =
  'min-h-[40px] w-full rounded-xl border border-ink-200 bg-white px-3 font-latin text-[13px] font-bold text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200'

/**
 * «نتائج الحملة» (/dashboard/marketing/planner/campaigns/:id/results — a window over the planner, opened from the planner's campaign
 * bar and from the overview's campaign rows). Registrations, attendance and attendance rate per platform of the campaign's program, with
 * «الرابط العام» and «غير معروف» and the totals, for an optional day range (`from`, `to`, `tz` in the address, so the overview opens it
 * with the same scope). The numbers are the Programs / Quality dashboards' own (same metrics core): a note says so and links there.
 */
export default function CampaignResultsDialog({ campaignId, onClose }: { campaignId: number; onClose: () => void }) {
  const uid = useId()
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const range = readResultsRange(params, viewerTimezone())
  const platform = readResultsPlatform(params)
  const invalid = rangeError(range.from, range.to)
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const key = `${campaignId}|${range.from ?? ''}|${range.to ?? ''}|${range.tz}|${attempt}`
  const [seen, setSeen] = useState(key)
  if (seen !== key) {
    setSeen(key)
    setLoad({ status: 'loading' })
  }

  useEffect(() => {
    if (invalid) return
    const ctrl = new AbortController()
    fetchCampaignResults(campaignId, { from: range.from, to: range.to, tz: range.tz }, ctrl.signal).then(
      (data) => !ctrl.signal.aborted && setLoad({ status: 'ready', data }),
      (e: unknown) => !ctrl.signal.aborted && setLoad({ status: 'error', message: toContentError(e).message }),
    )

    return () => ctrl.abort()
    // `key` carries every input of the read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, invalid])

  const setDay = (name: 'from' | 'to', value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    if (!next.get('tz')) next.set('tz', range.tz)
    setParams(next, { replace: true, preventScrollReset: true, state: location.state })
  }
  const clearRange = () => {
    const next = new URLSearchParams(params)
    next.delete('from')
    next.delete('to')
    setParams(next, { replace: true, preventScrollReset: true, state: location.state })
  }

  const data = load.status === 'ready' ? load.data : null
  const title = data?.campaign?.title ?? ''

  return (
    <CenteredDialog
      open
      onClose={onClose}
      title="نتائج الحملة"
      eyebrow={title ? `الحملة: ${title}` : 'الإعلام والتسويق'}
      size="lg"
      testId="campaign-results-dialog"
      closeLabel="إغلاق"
      // A results view: focus the window, not the «من يوم» date field (which would open the date picker on a phone).
      initialFocus="panel"
      bodyClassName="space-y-5"
    >
      <form aria-label="فترة النتائج" onSubmit={(e) => e.preventDefault()} className="grid gap-2.5 rounded-2xl bg-ink-50 p-3 ring-1 ring-ink-100 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-from`}>
          من يوم
          <input id={`${uid}-from`} type="date" dir="ltr" className={inputClass} value={range.from ?? ''} max={range.to ?? undefined} onChange={(e) => setDay('from', e.target.value)} />
        </label>
        <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-to`}>
          إلى يوم
          <input id={`${uid}-to`} type="date" dir="ltr" className={inputClass} value={range.to ?? ''} min={range.from ?? undefined} onChange={(e) => setDay('to', e.target.value)} />
        </label>
        <button
          type="button"
          onClick={clearRange}
          disabled={!range.from && !range.to}
          className="min-h-[40px] rounded-xl bg-white px-3 text-[13px] font-black text-navy ring-1 ring-ink-200 hover:bg-ink-50 disabled:opacity-50 emc-focus-ring"
        >
          كل الفترات
        </button>
        <p className="text-[12px] font-bold leading-relaxed text-ink-600 sm:col-span-3">
          {range.from || range.to ? 'يُحسب البرنامج في الفترة إذا بدأ أحد لقاءاته فيها، ثم تُعرض أرقامه كاملة' : 'منذ بداية البرنامج'}
          {' · '}الأيام بتوقيت {ZONE_LABELS[range.tz] ?? range.tz}.
        </p>
        {invalid && (
          <p role="alert" className="text-[12px] font-black text-danger sm:col-span-3">{invalid}</p>
        )}
      </form>

      {!invalid && load.status === 'loading' && (
        <div role="status" aria-label="جارٍ تحميل نتائج الحملة" className="space-y-2">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-10 animate-pulse rounded-xl bg-ink-50 ring-1 ring-ink-100" />)}
        </div>
      )}
      {!invalid && load.status === 'error' && (
        <div role="alert" className="rounded-2xl bg-white p-6 text-center ring-1 ring-ink-100">
          <p className="text-sm font-black text-danger">{load.message}</p>
          <EmcButton className="mt-3" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
            <RotateCcw size={15} aria-hidden="true" />
            إعادة المحاولة
          </EmcButton>
        </div>
      )}
      {!invalid && data && !data.available && (
        <p role="note" data-testid="results-unavailable" className="rounded-2xl bg-ink-50 px-4 py-6 text-center text-[14px] font-bold leading-relaxed text-ink-600 ring-1 ring-ink-100">
          {data.message}
        </p>
      )}
      {!invalid && data && data.available && <ResultsBody block={data} platform={platform} />}
    </CenteredDialog>
  )
}

function LinkState({ row }: { row: ResultsRow }) {
  if (row.kind !== 'platform') return <span className="text-ink-500">—</span>
  if (!row.link) return <span className="text-[12px] font-bold text-ink-600">بلا رابط</span>

  return row.link.active ?
      <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[12px] font-black text-brand-700 ring-1 ring-brand-200">مفعّل</span>
    : <span className="rounded-full bg-accent-50 px-2 py-0.5 text-[12px] font-black text-accent-900 ring-1 ring-accent-200" title={row.link.deactivatedAt ? `أُوقف ${meccaNlAt(row.link.deactivatedAt)}` : undefined}>
        موقوف
      </span>
}

const DEFINITION_LABELS: ReadonlyArray<[string, string]> = [
  ['registrations', 'المسجلون'],
  ['attendees', 'الحاضرون'],
  ['attendance_rate', 'نسبة الحضور'],
  ['public', 'الرابط العام'],
  ['unknown', 'غير معروف'],
  ['period', 'الفترة'],
  ['dashboards_scope', 'لوحتا البرامج والجودة'],
]

function ResultsBody({ block, platform }: { block: ResultsBlock; platform: string | null }) {
  // a link the viewer cannot open is a dead end: shown only when the viewer's page access allows it
  const access = useOptionalPageAccess()
  const open = (href: string | null) => (href && access?.canAccessPath(href.split('?')[0]) === true ? href : null)
  const programHref = open(programCrossCheckHref(block))
  const qualityHref = open(qualityCrossCheckHref(block))
  const platformLabel = platform ? (SOURCE_LABELS[platform] ?? platform) : null
  const definitions = DEFINITION_LABELS.filter(([k]) => block.definitions[k])

  return (
    <div className="space-y-4">
      {block.program && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] font-bold text-ink-600">
          <BarChart3 size={15} className="text-brand-600" aria-hidden="true" />
          البرنامج: <span className="font-black text-navy">{block.program.title || '—'}</span>
          {block.program.publicUrl && (
            <a href={block.program.publicUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[36px] items-center gap-1 rounded-md text-brand-700 hover:underline emc-focus-ring">
              <ExternalLink size={13} aria-hidden="true" />
              الصفحة العامة
            </a>
          )}
        </p>
      )}

      {/* The notices about this read sit together, right above the table they qualify. */}
      {(!block.inPeriod || platformLabel) && (
        <div className="space-y-2">
          {!block.inPeriod && (
            <p role="note" className="rounded-xl bg-accent-50 px-3 py-2.5 text-[13px] font-bold leading-relaxed text-accent-900 ring-1 ring-accent-200">
              لا لقاء لهذا البرنامج يبدأ في هذه الفترة، فكل الأرقام صفر (القاعدة نفسها في لوحتي البرامج والجودة).
            </p>
          )}

          {platformLabel && (
            <p role="note" data-testid="results-platform-note" className="rounded-xl bg-brand-50 px-3 py-2.5 text-[13px] font-bold leading-relaxed text-ink-700 ring-1 ring-brand-100">
              فُتحت النتائج مضيّقةً على {platformLabel}: صفّها مميَّز، والجدول يعرض كل المصادر.
            </p>
          )}
        </div>
      )}

      <div className="relative overflow-x-auto rounded-2xl ring-1 ring-ink-100">
        <table className="w-full min-w-[30rem] text-right text-[13px]">
          <caption className="sr-only">التسجيلات والحضور حسب منصة رابط التسجيل</caption>
          <thead className="bg-ink-50 text-ink-600">
            <tr>
              <th scope="col" className="px-3 py-2.5 font-black">المصدر</th>
              <th scope="col" className="px-3 py-2.5 font-black">الرابط</th>
              <th scope="col" className="px-3 py-2.5 font-black">المسجلون</th>
              <th scope="col" className="px-3 py-2.5 font-black">الحاضرون</th>
              <th scope="col" className="px-3 py-2.5 font-black">نسبة الحضور</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100 text-navy">
            {block.rows.map((row) => (
              <tr
                key={row.source}
                data-testid={`results-row-${row.source}`}
                aria-current={row.source === platform ? 'true' : undefined}
                className={cn(row.kind !== 'platform' && 'bg-ink-50/50', row.source === platform && 'bg-brand-50 ring-1 ring-inset ring-brand-200')}
              >
                <th scope="row" className="px-3 py-2.5 font-black"><PlatformName platform={row.source} label={row.label} /></th>
                <td className="px-3 py-2.5"><LinkState row={row} /></td>
                <td className="px-3 py-2.5 font-latin tabular-nums" dir="ltr">{formatEnglishCount(row.registrations)}</td>
                <td className="px-3 py-2.5 font-latin tabular-nums" dir="ltr">{formatEnglishCount(row.attendees)}</td>
                <td className="px-3 py-2.5 font-latin tabular-nums" dir="ltr">{formatRate(row.attendanceRate)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-ink-200 bg-ink-50 font-black text-navy">
            <tr data-testid="results-row-totals">
              <th scope="row" className="px-3 py-2.5">الإجمالي</th>
              <td className="px-3 py-2.5" />
              <td className="px-3 py-2.5 font-latin tabular-nums" dir="ltr">{formatEnglishCount(block.totals.registrations)}</td>
              <td className="px-3 py-2.5 font-latin tabular-nums" dir="ltr">{formatEnglishCount(block.totals.attendees)}</td>
              <td className="px-3 py-2.5 font-latin tabular-nums" dir="ltr">{formatRate(block.totals.attendanceRate)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {definitions.length > 0 && (
        <dl className="space-y-1 rounded-xl bg-ink-50 px-3 py-3 text-[13px] leading-relaxed text-ink-700">
          {definitions.map(([k, label]) => (
            <div key={k}>
              <dt className="inline font-black text-navy">{label}: </dt>
              <dd className="inline">{block.definitions[k]}</dd>
            </div>
          ))}
        </dl>
      )}

      <div role="note" data-testid="results-cross-check" className="flex gap-2 rounded-xl bg-brand-50 px-3 py-3 text-[13px] font-bold leading-relaxed text-ink-700 ring-1 ring-brand-100">
        <Info size={15} className="mt-1 shrink-0 text-brand-600" aria-hidden="true" />
        <div className="max-w-[70ch] space-y-1.5">
          <p>
            الأرقام من المصدر نفسه الذي تقرأ منه «البرامج» و«الجودة» (التسجيلات الفعّالة، شخص واحد لكل تسجيل، والحضور المثبت في لقاء واحد على الأقل)، فتطابقها.
            {!block.inDashboardsScope && ' لكن لوحتي البرامج والجودة لا تعرضان هذا البرنامج الآن (لا لقاءات له أو غير منشور).'}
          </p>
          {(programHref || qualityHref) ?
            <p className="flex flex-wrap gap-x-3 gap-y-1">
              {programHref && <Link to={programHref} className="inline-flex min-h-[36px] items-center rounded-md text-brand-700 underline-offset-2 hover:underline emc-focus-ring">فتح البرنامج في «مؤشرات البرامج»</Link>}
              {qualityHref && <Link to={qualityHref} className="inline-flex min-h-[36px] items-center rounded-md text-brand-700 underline-offset-2 hover:underline emc-focus-ring">فتح البرنامج في «مؤشرات الجودة»</Link>}
            </p>
          : <p data-testid="results-cross-check-filter">
              للمطابقة في «البرامج» و«الجودة»: البرنامج «{block.program?.title || '—'}»
              {block.period?.from || block.period?.to ? ` في الفترة ${block.period?.from ?? '…'} – ${block.period?.to ?? '…'}` : '، كل الفترة'}
              {`، بتوقيت ${ZONE_LABELS[block.timezone] ?? block.timezone}.`}
            </p>
          }
        </div>
      </div>

      {block.generatedAt && <p className="text-[12px] font-bold text-ink-500">حُدّثت {meccaNlAt(block.generatedAt)}</p>}
    </div>
  )
}
