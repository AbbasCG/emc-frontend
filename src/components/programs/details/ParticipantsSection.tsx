import { useCallback, useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { fetchAdminProgramParticipants, ATTENDANCE_STATUS_AR, type AdminOccurrence, type AttendanceRecord, type ParticipantRow } from '@/api/programAdminApi'
import { useFetch } from '@/hooks/useFetch'
import { Pill, RegistrationBadge, SectionState } from './detailsUi'
import { NL_ZONE_NOTE, formatCount, meetingName, nlStamp } from './detailsFormat'

const STATUS_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '', label: 'كل الحالات' },
  { value: 'registered', label: 'مسجّل' },
  { value: 'pending_payment', label: 'بانتظار الدفع' },
  { value: 'payment_confirmed', label: 'مدفوع ومؤكّد' },
  { value: 'cancelled', label: 'ملغي' },
]

function AttendanceCell({ attendance }: { attendance: AttendanceRecord | null }) {
  if (!attendance) return <span className="text-[12px] font-semibold text-deepBlue/40">—</span>
  const confirmed = attendance.status === 'present' || attendance.status === 'late'

  return (
    <span className="flex flex-col items-start gap-0.5">
      <Pill tone={confirmed ? 'green' : attendance.status === 'absent' ? 'rose' : 'blue'}>
        {confirmed ? 'حضور مؤكد' : ATTENDANCE_STATUS_AR[attendance.status]}
        {attendance.status === 'late' ? ' (متأخر)' : ''}
      </Pill>
      {attendance.confirmedAt ? <span className="text-[10px] font-semibold text-deepBlue/45">{nlStamp(attendance.confirmedAt)}</span> : null}
    </span>
  )
}

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <span className="mb-0.5 block text-[10px] font-black text-deepBlue/40 md:hidden">{label}</span>
      {children}
    </div>
  )
}

export function Row({ row }: { row: ParticipantRow }) {
  const attempt = row.joinAttempt

  return (
    <li className="grid gap-2 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1.2fr)] md:items-center md:gap-4 md:rounded-xl">
      <Cell label="المشارك">
        <p className="break-words text-[13px] font-black text-deepBlue">{row.name}</p>
        {/* a delegated holder gets no contact data: a dash, never an empty gap or the word «null» */}
        <p dir="ltr" className="break-all text-right text-[11px] font-semibold text-deepBlue/50" data-testid="participant-email">
          {row.email ?? '—'}
        </p>
      </Cell>
      <Cell label="حالة التسجيل">
        <RegistrationBadge status={row.registrationStatus} label={row.registrationStatusLabel} />
      </Cell>
      <Cell label="محاولات الانضمام">
        {attempt ? (
          <div className="space-y-0.5 text-[12px] font-semibold text-deepBlue/70">
            <p className="font-black text-deepBlue">
              <span className="font-mono tabular-nums">{formatCount(attempt.count)}</span> {attempt.count === 1 ? 'محاولة' : 'محاولات'}
            </p>
            <p className="text-[11px]">أولها: {nlStamp(attempt.firstAt)}</p>
            <p className="text-[11px]">آخرها: {nlStamp(attempt.lastAt)}</p>
          </div>
        ) : (
          <span className="text-[12px] font-semibold text-deepBlue/40">لم يحاول</span>
        )}
      </Cell>
      <Cell label="الحضور المؤكد">
        <AttendanceCell attendance={row.attendance} />
      </Cell>
    </li>
  )
}

/** «المشاركون»: who is registered, who tried to join and who is confirmed present; filter by meeting and registration status, search, pages. */
export default function ParticipantsSection({ courseId, occurrences }: { courseId: number; occurrences: AdminOccurrence[] }) {
  const [filters, setFilters] = useState<{ occurrence: number | null; status: string; q: string; page: number }>({ occurrence: null, status: '', q: '', page: 1 })
  const [search, setSearch] = useState('')
  const { occurrence, status, q, page } = filters

  // typing does not hit the server on every key; a new search starts from page 1
  useEffect(() => {
    const t = window.setTimeout(() => {
      const next = search.trim()
      setFilters((f) => (f.q === next ? f : { ...f, q: next, page: 1 }))
    }, 350)

    return () => window.clearTimeout(t)
  }, [search])

  const { data, loading, error, refetch } = useFetch(() => fetchAdminProgramParticipants(courseId, { occurrence, status, q, page }), [courseId, occurrence, status, q, page])
  const retry = useCallback(() => void refetch(), [refetch])
  const filtering = occurrence !== null || status !== '' || q !== ''
  const showMeetings = occurrences.length > 1

  return (
    <div className="space-y-4" data-testid="participants-section">
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_14rem_14rem]">
        <label className="relative block">
          <span className="sr-only">بحث بالاسم أو البريد</span>
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالاسم أو البريد…"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white pr-9 pl-3 text-[12px] font-semibold text-deepBlue outline-none placeholder:text-slate-400 focus:border-customBlue focus:ring-4 focus:ring-sky-100"
          />
        </label>
        <label className="block">
          <span className="sr-only">حالة التسجيل</span>
          <select
            value={status}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value, page: 1 }))}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[12px] font-bold text-deepBlue outline-none focus:border-customBlue focus:ring-4 focus:ring-sky-100"
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        {showMeetings ? (
          <label className="block">
            <span className="sr-only">اللقاء</span>
            <select
              value={occurrence ?? ''}
              onChange={(e) => setFilters((f) => ({ ...f, occurrence: e.target.value === '' ? null : Number(e.target.value), page: 1 }))}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[12px] font-bold text-deepBlue outline-none focus:border-customBlue focus:ring-4 focus:ring-sky-100"
            >
              <option value="">كل اللقاءات</option>
              {occurrences.map((o) => (
                <option key={o.id} value={o.id}>
                  {meetingName(o)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      <p className="text-[11px] font-semibold text-deepBlue/50">أوقات المحاولات والحضور {NL_ZONE_NOTE}. المشارك الواحد يُحتسب له محاولة انضمام واحدة لكل لقاء مهما نقر.</p>

      <SectionState
        loading={loading}
        error={error != null}
        empty={!data || data.rows.length === 0}
        emptyTitle={filtering ? 'لا نتائج مطابقة' : 'لا يوجد مشاركون بعد'}
        emptyHint={filtering ? 'غيّر البحث أو الفلتر.' : 'يظهر هنا من يسجّل في البرنامج.'}
        errorTitle="تعذّر تحميل المشاركين"
        onRetry={retry}
      >
        {data ? (
          <>
            <div role="presentation" className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1.2fr)] gap-4 px-3.5 text-[11px] font-black text-deepBlue/45 md:grid">
              <span>المشارك</span>
              <span>حالة التسجيل</span>
              <span>محاولات الانضمام</span>
              <span>الحضور المؤكد</span>
            </div>
            <ul className="space-y-2" aria-label="المشاركون">
              {data.rows.map((r, i) => (
                <Row key={`${r.userId ?? 'x'}-${i}`} row={r} />
              ))}
            </ul>
            <nav className="flex flex-wrap items-center justify-between gap-2 pt-1" aria-label="الصفحات">
              <p className="text-[12px] font-bold text-deepBlue/60">
                الإجمالي <span className="font-mono tabular-nums">{formatCount(data.total)}</span> · صفحة <span className="font-mono tabular-nums">{data.page}</span> من{' '}
                <span className="font-mono tabular-nums">{data.lastPage}</span>
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={data.page <= 1}
                  onClick={() => setFilters((f) => ({ ...f, page: Math.max(1, f.page - 1) }))}
                  className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-[12px] font-black text-deepBlue disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden />
                  السابق
                </button>
                <button
                  type="button"
                  disabled={data.page >= data.lastPage}
                  onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
                  className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-[12px] font-black text-deepBlue disabled:opacity-40"
                >
                  التالي
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </nav>
          </>
        ) : null}
      </SectionState>
    </div>
  )
}
