import { useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle, ChevronLeft, ChevronRight, Lightbulb, RefreshCw } from 'lucide-react'
import {
  fetchSuggestionImpact,
  isSuggestionImpactForbidden,
  type SourceCounts,
  type SuggestionImpact,
  type SuggestionImpactDefinitions,
  type SuggestionImpactFilters,
} from '@/api/programsSuggestionsOverviewApi'
import { formatAmsterdamDMY } from '@/utils/amsterdamTime'
import { formatCount } from './attendanceOverviewFilters'

const PER_PAGE = 10

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue'

const SOURCE_LABELS: { key: keyof SourceCounts; label: string }[] = [
  { key: 'dashboard_suggestion', label: 'اقتراح اللوحة' },
  { key: 'whatsapp', label: 'واتساب' },
  { key: 'share_link', label: 'رابط المشاركة' },
  { key: 'other', label: 'أخرى' },
  { key: 'unknown', label: 'غير معروف' },
]

type Load = { key: string; kind: 'ok'; data: SuggestionImpact } | { key: string; kind: 'error' } | { key: string; kind: 'forbidden' }

/**
 * «أثر اقتراحات الورش» on the programs manager dashboard: aggregate counts only (never a list of people), per workshop, with the totals
 * over every matching workshop. Optional period, server pagination. A caller without access (403) never sees the section.
 */
export default function ProgramsSuggestionImpact() {
  const [filters, setFilters] = useState<SuggestionImpactFilters>({ from: null, to: null, page: 1, perPage: PER_PAGE })
  const [attempt, setAttempt] = useState(0)
  const key = `${filters.from ?? ''}|${filters.to ?? ''}|${filters.page}|${attempt}`
  const [result, setResult] = useState<Load | null>(null)
  const [shown, setShown] = useState<SuggestionImpact | null>(null)

  useEffect(() => {
    let alive = true
    fetchSuggestionImpact(filters).then(
      (data) => {
        if (!alive) return
        setResult({ key, kind: 'ok', data })
        setShown(data)
      },
      (err: unknown) => {
        if (alive) setResult({ key, kind: isSuggestionImpactForbidden(err) ? 'forbidden' : 'error' })
      },
    )

    return () => {
      alive = false
    }
  }, [filters, key])

  const current = result?.key === key ? result : null
  if (result?.kind === 'forbidden') return null
  const loading = current === null
  const failed = current?.kind === 'error'
  const data = current?.kind === 'ok' ? current.data : shown
  const setPeriod = (next: Partial<SuggestionImpactFilters>) => setFilters((f) => ({ ...f, ...next, page: 1 }))

  return (
    <section
      aria-labelledby="suggestion-impact-title"
      data-testid="suggestion-impact"
      className="rounded-2xl border border-navy/6 bg-white p-4 shadow-[0_1px_3px_rgba(12,42,75,0.06),0_8px_24px_-8px_rgba(12,42,75,0.08)] sm:p-5"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-[10px] font-black tracking-[0.12em] text-customBlue">
            <Lightbulb size={12} aria-hidden /> أثر اقتراحات الورش
          </p>
          <h2 id="suggestion-impact-title" className="mt-1 text-base font-black text-navy">
            هل تقود اقتراحات لوحة المتعلّم إلى تسجيل وحضور؟
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setAttempt((a) => a + 1)}
          disabled={loading}
          className={`inline-flex items-center gap-1.5 rounded-lg border border-navy/10 px-3 py-1.5 text-[11px] font-black text-navy/75 transition hover:bg-slate-50 disabled:opacity-60 ${focusRing}`}
        >
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} aria-hidden /> تحديث
        </button>
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-2 rounded-xl border border-navy/6 bg-slate-50/70 p-3" role="group" aria-label="فترة أثر الاقتراحات">
        <label className="flex flex-col gap-1 text-[10px] font-black text-navy/55">
          من
          <input
            type="date"
            value={filters.from ?? ''}
            max={filters.to ?? undefined}
            onChange={(e) => setPeriod({ from: e.target.value || null })}
            className={`h-9 rounded-lg border border-navy/12 bg-white px-2 text-[12px] font-bold text-navy ${focusRing}`}
            data-testid="impact-from"
          />
        </label>
        <label className="flex flex-col gap-1 text-[10px] font-black text-navy/55">
          إلى
          <input
            type="date"
            value={filters.to ?? ''}
            min={filters.from ?? undefined}
            onChange={(e) => setPeriod({ to: e.target.value || null })}
            className={`h-9 rounded-lg border border-navy/12 bg-white px-2 text-[12px] font-bold text-navy ${focusRing}`}
            data-testid="impact-to"
          />
        </label>
        {filters.from || filters.to ?
          <button type="button" onClick={() => setPeriod({ from: null, to: null })} className={`h-9 rounded-lg px-3 text-[11px] font-black text-navy/70 hover:bg-white ${focusRing}`}>
            كل الفترات
          </button>
        : null}
      </div>

      {failed && data === null ?
        <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-rose-200 bg-rose-50/70 px-5 py-8 text-center">
          <AlertTriangle size={22} className="text-rose-500" aria-hidden />
          <p className="text-[13px] font-bold text-rose-900">تعذّر تحميل أثر الاقتراحات.</p>
          <button type="button" onClick={() => setAttempt((a) => a + 1)} className={`inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-[11px] font-black text-white hover:bg-rose-700 ${focusRing}`}>
            <RefreshCw size={12} aria-hidden /> إعادة المحاولة
          </button>
        </div>
      : data === null ?
        <div role="status" aria-label="جارٍ تحميل أثر الاقتراحات" className="grid animate-pulse grid-cols-2 gap-2 sm:grid-cols-4" data-testid="impact-skeleton">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-[5rem] rounded-xl bg-navy/8" />)}
        </div>
      : <div className={`space-y-4 transition-opacity ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
          {failed ?
            <p role="alert" className="text-[11px] font-bold text-rose-700">تعذّر التحديث؛ المعروض آخر بيانات محمّلة.</p>
          : null}
          <dl className={`grid grid-cols-2 gap-2 ${data.totals.engaged !== null ? 'sm:grid-cols-3 lg:grid-cols-5' : 'sm:grid-cols-4'}`}>
            <Tile label="شاهدوا اقتراحًا" value={data.totals.viewers} hint="مستخدمون مختلفون" testId="impact-total-viewers" />
            {data.totals.engaged !== null ?
              <Tile label="نقروا على الاقتراح" value={data.totals.engaged} hint="نقرة مسجّلة على زر الاقتراح" testId="impact-total-engaged" />
            : null}
            <Tile label="سجّلوا عبر الاقتراح" value={data.totals.registeredViaSuggestion} hint="تسجيل مكتمل" testId="impact-total-registered" />
            <Tile label="تسجيل قيد الانتظار" value={data.totals.pendingViaSuggestion} hint="دفع أو موافقة" testId="impact-total-pending" />
            <Tile label="انضموا بعد التسجيل" value={data.totals.joinedAfter} hint="من المسجلين عبر الاقتراح" testId="impact-total-joined" />
          </dl>
          <p className="text-[11px] font-bold text-navy/60" data-testid="impact-total-sources">
            مصادر التسجيلات المكتملة:{' '}
            {SOURCE_LABELS.map((s) => `${s.label} ${formatCount(data.totals.bySource[s.key])}`).join(' · ')}
          </p>

          {data.definitions ? <DefinitionsNote definitions={data.definitions} /> : null}

          {data.rows.length === 0 ?
            <p className="rounded-xl border border-dashed border-navy/12 bg-slate-50/80 px-5 py-6 text-center text-[13px] font-bold text-navy/65" data-testid="impact-empty">
              لا توجد في هذه الفترة ورش شوهد اقتراحها أو نُقر عليه أو سُجّل فيها عبر الاقتراح.
            </p>
          : <ImpactList data={data} />}

          {data.pagination.lastPage > 1 || filters.page > 1 ?
            <nav aria-label="صفحات أثر الاقتراحات" className="flex flex-wrap items-center justify-between gap-2">
              <PageButton disabled={loading || filters.page <= 1} onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}>
                <ChevronRight size={13} aria-hidden /> السابق
              </PageButton>
              <span className="text-[11px] font-bold text-navy/55">
                صفحة {formatCount(filters.page)} من {formatCount(data.pagination.lastPage)} · {formatCount(data.pagination.total)} ورشة
              </span>
              <PageButton disabled={loading || filters.page >= data.pagination.lastPage} onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}>
                التالي <ChevronLeft size={13} aria-hidden />
              </PageButton>
            </nav>
          : null}
        </div>
      }
    </section>
  )
}

function Tile({ label, value, hint, testId }: { label: string; value: number; hint: string; testId: string }) {
  return (
    <div className="flex min-h-[5rem] flex-col justify-between rounded-xl border border-navy/8 bg-white p-3" data-testid={testId}>
      <dt className="text-[11px] font-black text-navy/55">{label}</dt>
      <dd className="mt-1 text-xl font-black tabular-nums text-navy">{formatCount(value)}</dd>
      <dd className="text-[10px] font-medium text-navy/45">{hint}</dd>
    </div>
  )
}

function PageButton({ disabled, onClick, children }: { disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-9 items-center gap-1 rounded-lg border border-navy/10 px-3 text-[11px] font-black text-navy/75 hover:bg-slate-50 disabled:opacity-40 ${focusRing}`}
    >
      {children}
    </button>
  )
}

/** The server's text without a leading «<label>:» (it may or may not start with it), so the label is never printed twice. */
function withoutLeadingLabel(text: string, label: string): string {
  const t = text.trim()
  if (!t.startsWith(label)) return t
  const rest = t.slice(label.length).trimStart()
  if (!/^[:：،-]/.test(rest)) return t // the text merely begins with the same words: keep it whole
  const body = rest.slice(1).trim()
  return body || t
}

/** «كيف تُحسب هذه الأرقام»: the server's own definitions, only those it sent, labelled once like the source chips. */
function DefinitionsNote({ definitions }: { definitions: SuggestionImpactDefinitions }) {
  const items = SOURCE_LABELS.flatMap((s) => {
    const raw = s.key === 'dashboard_suggestion' || s.key === 'whatsapp' || s.key === 'share_link' ? definitions[s.key] : undefined
    return raw ? [{ key: s.key, label: s.label, text: withoutLeadingLabel(raw, s.label) }] : []
  })
  if (items.length === 0) return null

  return (
    <section aria-labelledby="impact-definitions-title" className="rounded-xl border border-navy/8 bg-slate-50/70 p-3" data-testid="impact-definitions">
      <h3 id="impact-definitions-title" className="text-[11px] font-black text-navy/70">كيف تُحسب هذه الأرقام</h3>
      <dl className="mt-1.5 space-y-1">
        {items.map((d) => (
          <div key={d.key} className="text-[11px] leading-5 text-navy/70" data-testid={`impact-definition-${d.key}`}>
            <dt className="inline font-black text-navy/80">{d.label}: </dt>
            <dd className="inline font-medium">{d.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function ImpactList({ data }: { data: SuggestionImpact }) {
  const th = 'px-2 py-2 text-[10px] font-black text-navy/55'
  const td = 'px-2 py-2 text-[12px] font-bold tabular-nums text-navy'
  // the «نقروا» column only when the server reports it (an older server never sends `engaged`)
  const showEngaged = data.totals.engaged !== null || data.rows.some((r) => r.engaged !== null)

  return (
    <>
      {/* wide screens: one table row per workshop */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-right" data-testid="impact-table">
          <caption className="sr-only">أثر اقتراحات الورش لكل ورشة</caption>
          <thead className="border-b border-navy/8">
            <tr>
              <th scope="col" className={th}>الورشة</th>
              <th scope="col" className={th}>شاهدوا</th>
              {showEngaged ? <th scope="col" className={th}>نقروا على الاقتراح</th> : null}
              <th scope="col" className={th}>سجّلوا عبر الاقتراح</th>
              <th scope="col" className={th}>قيد الانتظار</th>
              <th scope="col" className={th}>انضموا بعدها</th>
              <th scope="col" className={th}>مصادر التسجيل المكتمل</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-navy/6">
            {data.rows.map((r) => (
              <tr key={r.course.id} data-testid="impact-row">
                <th scope="row" className="px-2 py-2 text-right">
                  <span className="block text-[12px] font-black text-navy">{r.course.title}</span>
                  {r.startsAt ? <span className="text-[10px] font-medium text-navy/50">{formatAmsterdamDMY(r.startsAt)}</span> : null}
                </th>
                <td className={td}>{formatCount(r.viewers)}</td>
                {showEngaged ? <td className={td} data-testid="impact-row-engaged">{formatCount(r.engaged ?? 0)}</td> : null}
                <td className={td}>{formatCount(r.registeredViaSuggestion)}</td>
                <td className={td}>{formatCount(r.pendingViaSuggestion)}</td>
                <td className={td}>{formatCount(r.joinedAfter)}</td>
                <td className="px-2 py-2"><SourceChips counts={r.bySource} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* phones: one card per workshop */}
      <ul className="space-y-2 md:hidden">
        {data.rows.map((r) => (
          <li key={r.course.id} className="rounded-xl border border-navy/8 p-3" data-testid="impact-card">
            <p className="text-[13px] font-black text-navy">{r.course.title}</p>
            {r.startsAt ? <p className="text-[10px] font-medium text-navy/50">{formatAmsterdamDMY(r.startsAt)}</p> : null}
            <dl className="mt-2 grid grid-cols-2 gap-1 text-center">
              {(
                [
                  ['شاهدوا', r.viewers],
                  ...(showEngaged ? [['نقروا على الاقتراح', r.engaged ?? 0]] : []),
                  ['سجّلوا عبر الاقتراح', r.registeredViaSuggestion],
                  ['قيد الانتظار', r.pendingViaSuggestion],
                  ['انضموا بعدها', r.joinedAfter],
                ] as [string, number][]
              ).map(([label, value]) => (
                <div key={label} className="rounded-lg bg-slate-50 py-1.5">
                  <dt className="text-[10px] font-bold text-navy/50">{label}</dt>
                  <dd className="text-[13px] font-black tabular-nums text-navy">{formatCount(value)}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-2"><SourceChips counts={r.bySource} /></div>
          </li>
        ))}
      </ul>
    </>
  )
}

function SourceChips({ counts }: { counts: SourceCounts }) {
  return (
    <ul className="flex flex-wrap gap-1" aria-label="مصادر التسجيل المكتمل">
      {SOURCE_LABELS.map((s) => (
        <li key={s.key} className="rounded-md bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold text-navy/70 ring-1 ring-navy/6">
          {s.label}: <span className="tabular-nums">{formatCount(counts[s.key])}</span>
        </li>
      ))}
    </ul>
  )
}
