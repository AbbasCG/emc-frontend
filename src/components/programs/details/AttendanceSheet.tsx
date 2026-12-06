import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { Link } from 'react-router'
import { AlertTriangle, CheckCircle2, Info, Lock, RefreshCw, Save, Search, ShieldAlert } from 'lucide-react'
import toast from '@/lib/toast'
import { cn } from '@/lib/utils'
import { useFetchRetained } from '@/hooks/useFetchRetained'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import ConfirmDialog from '@/components/feedback/ConfirmDialog'
import {
  INCOMPLETE_SHEET_AR,
  ProgramAttendanceError,
  isMarkable,
  outsideReason,
  toAttendanceError,
  type AdminOccurrence,
  type AttendanceAdapter,
  type AttendanceRowState,
  type AttendanceSheetData,
  type AttendanceSheetRow,
  type AttendanceStatus,
  type CourseMarkStatus,
} from '@/api/programAdminApi'
import { ErrorPanel, LoadingPanel } from '@/pages/super-admin/crud/shared/States'
import { Pill, RefreshFailedNotice } from './detailsUi'
import { NL_ZONE_NOTE, formatCount, matchesSearch, nlStamp } from './detailsFormat'
import AttendanceCard from './AttendanceCard'

/** Unsaved status choices of one sheet, by participant. A cleared choice is never stored: it is simply removed. */
export type AttendanceDraft = Record<number, AttendanceStatus | ''>

export type AttendanceSheetProps = {
  adapter: AttendanceAdapter
  occurrence: AdminOccurrence
  /** May confirm a saved course sheet it cannot edit (a sheet locked by the legacy screen). */
  canApprove: boolean
  /** Nothing can be changed (a viewer who may only look). */
  readOnly?: boolean
  /** A programs manager: may keep editing a course sheet after it was confirmed. */
  isManager?: boolean
  /** Where «back» goes when the server refuses the whole sheet (403). */
  backHref?: string
  backLabel?: string
  /** Called after a successful save, so the page can refresh its counts. */
  onChanged?: () => void
  /**
   * The unsaved choices, owned by the parent so they survive switching meeting or tab. Without it the sheet keeps its own
   * (they then last as long as the sheet).
   */
  draft?: AttendanceDraft
  onDraftChange?: Dispatch<SetStateAction<AttendanceDraft>>
}

export function AttendanceDeniedPanel({ error, backHref, backLabel }: { error: ProgramAttendanceError; backHref: string; backLabel: string }) {
  return (
    <div role="alert" className="space-y-3 rounded-3xl border border-amber-200 bg-amber-50/80 p-5 text-right" data-testid="attendance-denied" data-code={error.code}>
      <p className="flex items-center gap-2 text-[14px] font-black text-amber-900">
        <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden />
        لا يمكن عرض كشف الحضور
      </p>
      <p className="text-[13px] font-semibold leading-relaxed text-amber-900/90">{error.message}</p>
      <Link to={backHref} className="inline-flex items-center rounded-xl bg-deepBlue px-4 py-2 text-[12px] font-black text-white transition hover:bg-customBlue">
        {backLabel}
      </Link>
    </div>
  )
}

type FilterKey = 'all' | 'present' | 'absent' | 'unmarked' | 'not_joined' | 'other' | 'unregistered'

/** The chip a card counts under. A row outside the registered-with-account set has its own chip, so the others add up. */
function filterOf(state: AttendanceRowState | null, markable: boolean): Exclude<FilterKey, 'all'> {
  if (!markable || state === null) return 'unregistered'
  if (state === 'present') return 'present'
  if (state === 'absent') return 'absent'
  if (state === 'unmarked') return 'unmarked'
  if (state === 'not_joined' || state === 'not_joined_yet') return 'not_joined'

  return 'other'
}

/** The card state of a workshop participant: the server's word when it is a workshop state, otherwise derived from the row. */
function workshopState(row: AttendanceSheetRow, ended: boolean): AttendanceRowState {
  const s = row.state
  const recorded = row.attendance?.status
  if (s === 'present' || recorded === 'present' || s === 'late' || recorded === 'late') return s === 'late' || recorded === 'late' ? 'late' : 'present'
  if (s === 'not_joined_yet' && !ended) return 'not_joined_yet'

  return ended ? 'not_joined' : 'not_joined_yet'
}

/** How often an open sheet re-reads the clock, so a meeting loaded as «upcoming» turns «started» (and «ended») without a reload. */
export const CLOCK_TICK_MS = 30_000

/**
 * The time line of a meeting. The server's `meeting_state` was true when the sheet was LOADED: it may only move forward with the clock
 * (upcoming → started → ended), never back. Without it, the meeting's own UTC times decide.
 */
function meetingClock(data: AttendanceSheetData, occurrence: AdminOccurrence, now: number): { started: boolean; ended: boolean } {
  const occ = data.occurrence ?? occurrence
  const startsAt = Date.parse(occ.startsAtUtc)
  const endsAt = Date.parse(occ.endsAtUtc)
  const byClock = { started: now >= startsAt, ended: now >= endsAt }
  const s = data.meetingState
  if (s === 'ended') return { started: true, ended: true }
  if (s === 'live') return { started: true, ended: byClock.ended }

  return byClock
}

/**
 * The attendance of ONE meeting as a card grid, for both doors (programs managers, and the instructor of a course): the door is the
 * `adapter`.
 * - A WORKSHOP (`mode: auto`) is recorded by the EMC join and is read-only for everybody: «حاضر» (عبر EMC + first join), «لم ينضم بعد»
 *   before the end, «لم ينضم» after it. No save, no approval, no direct record.
 * - A COURSE (`mode: manual`) is marked «حاضر» / «غائب» per participant and saved by ONE button: before the start it is a draft
 *   («حفظ كمسودة»); at/after the start «حفظ الكشف» confirms it, and every participant must have a status (INCOMPLETE_SHEET highlights the
 *   rest). After confirmation only programs management edits it. A join attempt is shown as a reference only.
 */
export default function AttendanceSheet({ adapter, occurrence, canApprove, readOnly = false, isManager = false, backHref = '/dashboard/instructor/courses', backLabel = 'العودة إلى دوراتي', onChanged, draft: draftProp, onDraftChange }: AttendanceSheetProps) {
  const occurrenceId = occurrence.id
  const { data: loaded, loading, error: loadFailure, refreshError, refetch } = useFetchRetained(() => adapter.load(occurrenceId), [adapter, occurrenceId])
  // the answer of the last save replaces what was loaded, until the sheet is read again
  const [fresh, setFresh] = useState<{ source: AttendanceSheetData | null; data: AttendanceSheetData } | null>(null)
  const data = fresh && fresh.source === loaded ? fresh.data : loaded
  const error = loadFailure != null ? toAttendanceError(loadFailure) : null
  const [ownDraft, setOwnDraft] = useState<AttendanceDraft>({})
  const draft = draftProp ?? ownDraft
  const setDraft = onDraftChange ?? setOwnDraft
  const [busy, setBusy] = useState<'save' | 'confirm' | null>(null)
  const [confirmOpen, setConfirmOpen] = useState<'save' | 'confirm' | null>(null)
  const [missingIds, setMissingIds] = useState<number[]>([])
  const [query, setQuery] = useState('')
  const debouncedQuery = useDebouncedValue(query, 250)
  const [filter, setFilter] = useState<FilterKey>('all')
  const [now, setNow] = useState(() => Date.now())
  const load = useCallback(() => void refetch(), [refetch])

  const workshop = data?.mode === 'auto'
  const manual = data?.mode === 'manual'
  const cancelled = occurrence.status === 'cancelled' || data?.meetingState === 'cancelled'
  const confirmed = data?.sheet.confirmed === true
  // saved and locked by the legacy screen, not confirmed yet: only programs management may still correct a row
  const legacyLocked = manual && !confirmed && data?.sheet.legacyLocked === true
  const legacyReadOnly = legacyLocked && !isManager
  const clock = data ? meetingClock(data, occurrence, now) : { started: false, ended: false }
  // keep the clock moving while the meeting has not ended: «حفظ كمسودة» becomes «حفظ الكشف» at the start, without a reload
  const ticking = data !== null && !clock.ended && !cancelled
  useEffect(() => {
    if (!ticking) return
    const id = window.setInterval(() => setNow(Date.now()), CLOCK_TICK_MS)

    return () => window.clearInterval(id)
  }, [ticking])
  // the server decides (`can_edit` / `can_save`); the screen never widens it
  const blocked = readOnly || cancelled || !manual || legacyReadOnly || (confirmed && !isManager)
  const canEdit = !blocked && data?.canEdit === true
  const canSave = !blocked && data?.canSave === true
  const rowsLocked = !canEdit

  const markOf = useCallback(
    (r: AttendanceSheetRow): AttendanceStatus | '' => {
      const saved = r.attendance?.status ?? ''
      // a read-only card shows what is saved, never an unsaved choice
      if (rowsLocked) return saved
      const d = draft[r.userId]

      return d !== undefined && d !== '' ? d : saved
    },
    [draft, rowsLocked],
  )

  const dirty = useMemo(() => {
    // rows this person may not change never count as pending
    if (!data || rowsLocked) return [] as AttendanceSheetRow[]

    return data.rows.filter(isMarkable).filter((r) => {
      const d = draft[r.userId]

      return d !== undefined && d !== '' && d !== (r.attendance?.status ?? '')
    })
  }, [data, draft, rowsLocked])

  // a choice kept for rows this person can no longer change can never be saved: drop it
  const hasDraft = Object.keys(draft).length > 0
  useEffect(() => {
    if (data && rowsLocked && hasDraft) setDraft({})
  }, [data, rowsLocked, hasDraft, setDraft])

  /** null: a row outside the registered-with-account set that has no recorded status (it shows only «غير مسجّل» / «ضيف بلا حساب»). */
  const stateOf = useCallback(
    (r: AttendanceSheetRow): AttendanceRowState | null => {
      if (!isMarkable(r)) {
        const saved = r.attendance?.status

        return saved ?? (workshop && r.state === 'present' ? 'present' : null)
      }
      if (workshop) return workshopState(r, clock.ended)
      const m = markOf(r)

      return m === '' ? 'unmarked' : m
    },
    [workshop, clock.ended, markOf],
  )

  const cards = useMemo(() => (data ? data.rows.map((r) => ({ row: r, state: stateOf(r), markable: isMarkable(r) })) : []), [data, stateOf])

  const counts = useMemo(() => {
    const c: Record<FilterKey, number> = { all: cards.length, present: 0, absent: 0, unmarked: 0, not_joined: 0, other: 0, unregistered: 0 }
    for (const card of cards) c[filterOf(card.state, card.markable)] += 1

    return c
  }, [cards])

  const visible = useMemo(
    () => cards.filter((c) => (filter === 'all' || filterOf(c.state, c.markable) === filter) && matchesSearch(debouncedQuery, c.row.name, c.row.email)),
    [cards, filter, debouncedQuery],
  )

  // a highlighted participant stops being «missing» as soon as a status is chosen
  const missing = useMemo(() => new Set(missingIds.filter((id) => cards.some((c) => c.markable && c.row.userId === id && c.state === 'unmarked'))), [missingIds, cards])

  const chooseStatus = (row: AttendanceSheetRow, value: CourseMarkStatus) => {
    setDraft((d) => {
      const copy = { ...d }
      if (value === (row.attendance?.status ?? '')) delete copy[row.userId]
      else copy[row.userId] = value

      return copy
    })
  }

  const apply = (next: AttendanceSheetData, savedIds: number[]) => {
    setFresh({ source: loaded, data: next })
    setDraft((d) => {
      const copy = { ...d }
      for (const id of savedIds) delete copy[id]

      return copy
    })
    setMissingIds([])
    onChanged?.()
  }

  const failed = (e: unknown) => {
    const err = toAttendanceError(e)
    if (err.code === 'INCOMPLETE_SHEET') {
      setMissingIds(err.missingUserIds)
      setFilter('all')
    }
    toast.error(err.message)
    // the sheet was confirmed / locked behind the screen's back, or it is a workshop: read it again so the page shows what the server holds
    if (err.code === 'LOCKED' || err.code === 'ATTENDANCE_LOCKED' || err.code === 'WORKSHOP_ATTENDANCE_AUTOMATIC' || err.code === 'ATTENDANCE_FROM_EMC') load()
  }

  /** Every registered participant with an account must have a status before a confirmed save; otherwise highlight who is left, send nothing. */
  const unmarkedNow = (): number[] => (data ? data.rows.filter((r) => isMarkable(r) && markOf(r) === '').map((r) => r.userId) : [])

  const runSave = async () => {
    if (!data || busy !== null) return
    setConfirmOpen(null)
    setBusy('save')
    try {
      const before = data.sheet.confirmed
      if (dirty.length > 0) {
        const next = await adapter.save(
          occurrenceId,
          dirty.map((r) => ({ userId: r.userId, status: draft[r.userId] as AttendanceStatus, source: 'sheet' as const })),
        )
        apply(next, dirty.map((r) => r.userId))
        toast.success(next.sheet.confirmed && !before ? 'حُفظ الكشف وأُكِّد' : clock.started ? 'تم حفظ الكشف' : 'حُفظ الكشف كمسودة')
      } else {
        // nothing changed, the meeting started and the sheet is not confirmed: confirm what is saved
        apply(await adapter.approve(occurrenceId), [])
        setDraft({})
        toast.success('حُفظ الكشف وأُكِّد')
      }
    } catch (e) {
      failed(e)
    } finally {
      setBusy(null)
    }
  }

  const runConfirm = async () => {
    setConfirmOpen(null)
    setBusy('confirm')
    try {
      apply(await adapter.approve(occurrenceId), [])
      setDraft({})
      toast.success('أُكِّد الكشف المحفوظ')
    } catch (e) {
      failed(e)
    } finally {
      setBusy(null)
    }
  }

  const requestSave = () => {
    if (!data || busy !== null) return
    if (clock.started) {
      const left = unmarkedNow()
      if (left.length > 0) {
        setMissingIds(left)
        setFilter('all')

        return
      }
      // the first confirmation tells every participant: ask once
      if (!data.sheet.confirmed) {
        setConfirmOpen('save')

        return
      }
    }
    void runSave()
  }

  if (loading && !data) return <LoadingPanel label="جارٍ تحميل كشف الحضور…" />
  if (error) {
    return error.code === 'WORKSHOP_ATTENDANCE_RESTRICTED' || error.code === 'FORBIDDEN' ? (
      <AttendanceDeniedPanel error={error} backHref={backHref} backLabel={backLabel} />
    ) : (
      <div className="space-y-3">
        <ErrorPanel title="تعذّر تحميل كشف الحضور" hint={error.message} />
        <button type="button" onClick={load} className="inline-flex items-center gap-2 rounded-xl bg-customBlue px-4 py-2 text-[12px] font-black text-white">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          إعادة المحاولة
        </button>
      </div>
    )
  }
  if (!data) return null

  // every figure is counted on ONE set, the registered participants with an account (the server's set for «لم ينضم» and INCOMPLETE_SHEET),
  // so «حضر X من Y · لم ينضم Z» adds up; the rest is said apart
  const registered = cards.filter((c) => c.markable).length
  const guests = cards.filter((c) => outsideReason(c.row) === 'guest').length
  const unregistered = cards.filter((c) => outsideReason(c.row) === 'unregistered').length
  const otherClass = cards.filter((c) => outsideReason(c.row) === 'other_class').length
  const notJoinedWord = clock.ended ? 'لم ينضم' : 'لم ينضم بعد'
  const presentCount = counts.present + cards.filter((c) => c.markable && c.state === 'late').length
  const outside = [
    otherClass > 0 ? ` · ${formatCount(otherClass)} ليس من صف هذا اللقاء` : '',
    unregistered > 0 ? ` · ${formatCount(unregistered)} غير مسجّل` : '',
    guests > 0 ? ` · ${formatCount(guests)} ضيف بلا حساب` : '',
  ].join('')
  const unregisteredChip = counts.unregistered > 0 ? [{ key: 'unregistered' as const, label: 'خارج الكشف' }] : []
  const chips: ReadonlyArray<{ key: FilterKey; label: string }> = workshop
    ? [
        { key: 'all', label: 'الكل' },
        { key: 'present', label: 'حاضر' },
        { key: 'not_joined', label: notJoinedWord },
        ...unregisteredChip,
      ]
    : [
        { key: 'all', label: 'الكل' },
        { key: 'present', label: 'حاضر' },
        { key: 'absent', label: 'غائب' },
        { key: 'unmarked', label: 'لم تُحدَّد' },
        ...(counts.other > 0 ? [{ key: 'other' as const, label: 'حالات أخرى' }] : []),
        ...unregisteredChip,
      ]

  const saveEnabled = canSave && busy === null && (dirty.length > 0 || (clock.started && !confirmed))
  const showConfirmSaved = manual && legacyReadOnly && canApprove && !readOnly && !cancelled && clock.started && !confirmed

  return (
    <div className="space-y-4 text-right" data-testid="attendance-sheet" data-mode={data.mode ?? 'unknown'}>
      {refreshError != null ? <RefreshFailedNotice onRetry={load} what="كشف الحضور" /> : null}

      {/* sheet state + summary */}
      <div className="flex flex-wrap items-center gap-2">
        {workshop ? (
          <Pill tone="blue">حضور تلقائي عبر EMC</Pill>
        ) : manual ? (
          confirmed ? (
            <span className="inline-flex flex-wrap items-center gap-1.5" data-testid="confirmed-info">
              <Pill tone="green">
                <CheckCircle2 className="h-3 w-3" aria-hidden />
                محفوظ ومؤكد
              </Pill>{' '}
              <span className="text-[11px] font-bold text-deepBlue/60">
                · بواسطة {data.sheet.confirmedBy?.name ?? '—'} · {nlStamp(data.sheet.confirmedAt)} {NL_ZONE_NOTE}
              </span>
            </span>
          ) : clock.started || data.sheet.awaitingSave ? (
            <Pill tone="amber">بانتظار حفظ الكشف</Pill>
          ) : (
            <Pill tone="slate">مسودة</Pill>
          )
        ) : null}
      </div>

      <p className="text-[13px] font-black text-deepBlue" data-testid="attendance-summary">
        {workshop ? (
          <>
            حضر {formatCount(presentCount)} من {formatCount(registered)} · {notJoinedWord} {formatCount(counts.not_joined)}
            {outside}
          </>
        ) : (
          <>
            حاضر {formatCount(presentCount)} · غائب {formatCount(counts.absent)} · لم تُحدَّد {formatCount(counts.unmarked)} · من {formatCount(registered)}
            {outside}
          </>
        )}
      </p>

      {workshop ? (
        <p role="note" className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-[12px] font-bold text-sky-900" data-testid="workshop-auto-note">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          يُسجَّل حضور الورشة تلقائيًا عند الانضمام عبر EMC، والكشف للاطلاع فقط ولا يُعدَّل يدويًا.
        </p>
      ) : manual && canEdit ? (
        <p className="text-[11px] font-semibold leading-relaxed text-deepBlue/60">
          حدّد «حاضر» أو «غائب» لكل مشارك. قبل بدء اللقاء يُحفظ الكشف كمسودة، وبعد بدئه يُحفظ ويُؤكَّد بشرط تحديد حالة الجميع. ضغطة «انضم الآن» مرجع فقط ولا تُعدّ حضورًا.
        </p>
      ) : null}

      {cancelled ? <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] font-bold text-rose-800">هذا اللقاء ملغى: الكشف للاطلاع فقط.</p> : null}
      {manual && confirmed && !isManager && !readOnly ? (
        <p role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] font-bold text-amber-900" data-testid="locked-note">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          حُفظ الكشف وأُكِّد، ولا يُعدَّل بعد ذلك إلا من إدارة البرامج.
        </p>
      ) : null}
      {legacyLocked && !cancelled ? (
        <p role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] font-bold text-amber-900" data-testid="legacy-locked-note">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            حُفظ هذا الكشف من شاشة الحضور القديمة وقُفل.
            {canApprove && !readOnly ? ' راجع الحالات ثم أكّده.' : ' بانتظار تأكيده من المخوّلين.'}
            {isManager ? null : ' تعديل الحالات متاح لفريق البرامج فقط.'}
          </span>
        </p>
      ) : null}

      {missing.size > 0 ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-[12px] font-bold text-rose-800" data-testid="incomplete-alert">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            {INCOMPLETE_SHEET_AR} (المتبقّي: {formatCount(missing.size)})
          </span>
          <button
            type="button"
            onClick={() => setFilter('unmarked')}
            className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-black text-rose-800 hover:bg-rose-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-600"
          >
            عرض غير المحدَّدين
          </button>
        </div>
      ) : null}

      {/* toolbar: search + status filter */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <label htmlFor={`att-search-${occurrenceId}`} className="sr-only">
            ابحث بالاسم أو البريد
          </label>
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-deepBlue/40" aria-hidden />
          <input
            id={`att-search-${occurrenceId}`}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث بالاسم أو البريد"
            autoComplete="off"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white pe-3 ps-9 text-[12px] font-bold text-deepBlue outline-none focus:border-customBlue focus:ring-4 focus:ring-sky-100"
          />
        </div>
        <div role="group" aria-label="تصفية حسب الحالة" className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              aria-pressed={filter === c.key}
              onClick={() => setFilter(c.key)}
              data-testid={`filter-${c.key}`}
              className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[12px] font-black transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue',
                filter === c.key ? 'border-customBlue bg-customBlue text-white' : 'border-slate-200 bg-white text-deepBlue hover:bg-slate-50',
              )}
            >
              {c.label}
              <span className="font-mono tabular-nums">{formatCount(counts[c.key])}</span>
            </button>
          ))}
        </div>
      </div>

      <p className="sr-only" aria-live="polite">
        يظهر {formatCount(visible.length)} من {formatCount(cards.length)}
      </p>

      {cards.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-[13px] font-bold text-deepBlue/55">لا يوجد مسجّلون في هذا اللقاء بعد.</p>
      ) : visible.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-[13px] font-bold text-deepBlue/55" data-testid="no-match">
          لا يوجد مشاركون يطابقون البحث أو التصفية.
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5" aria-label="المشاركون" data-testid="attendance-grid">
          {visible.map(({ row, state, markable }) => {
            const mark = markOf(row)

            return (
              <AttendanceCard
                key={row.userId}
                row={row}
                workshop={workshop}
                state={state}
                mark={mark === 'present' || mark === 'absent' ? mark : ''}
                // a participant outside the registered-with-account set is never marked here
                editable={canEdit && markable}
                disabled={busy !== null}
                missing={missing.has(row.userId)}
                unsaved={!rowsLocked && dirty.some((d) => d.userId === row.userId)}
                onMark={(v) => chooseStatus(row, v)}
              />
            )
          })}
        </ul>
      )}

      <p className="text-[11px] font-semibold text-deepBlue/50">الأوقات {NL_ZONE_NOTE}، بنظام 24 ساعة.</p>

      {/* one action bar: the save of a course sheet, or confirming a sheet saved by the legacy screen */}
      {canSave || showConfirmSaved ? (
        <div className="sticky bottom-2 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white/95 p-2.5 shadow-lg backdrop-blur">
          {canSave ? (
            <button
              type="button"
              disabled={!saveEnabled}
              aria-busy={busy === 'save'}
              onClick={requestSave}
              data-testid="save-sheet"
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-customOrange px-5 text-[13px] font-black text-white shadow-sm transition hover:brightness-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue disabled:opacity-50 sm:flex-none"
            >
              {busy === 'save' ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
              {clock.started ? 'حفظ الكشف' : 'حفظ كمسودة'}
              {dirty.length > 0 ? ` (${dirty.length})` : ''}
            </button>
          ) : null}
          {showConfirmSaved ? (
            <button
              type="button"
              disabled={busy !== null}
              aria-busy={busy === 'confirm'}
              onClick={() => setConfirmOpen('confirm')}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-deepBlue px-5 text-[13px] font-black text-white transition hover:bg-customBlue disabled:opacity-50 sm:flex-none"
            >
              {busy === 'confirm' ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />}
              تأكيد الكشف المحفوظ
            </button>
          ) : null}
          {dirty.length > 0 ? <span className="text-[11px] font-black text-amber-700">تغييرات غير محفوظة</span> : null}
        </div>
      ) : null}

      {confirmOpen ? (
        <ConfirmDialog
          open
          variant="primary"
          title={confirmOpen === 'save' ? 'حفظ الكشف وتأكيده؟' : 'تأكيد الكشف المحفوظ؟'}
          description="بعد التأكيد لا يُعدَّل الكشف إلا من إدارة البرامج، ويُبلَّغ الحاضرون بتسجيل حضورهم ويُبنى عليه إرسال دعوات التقييم. تأكد من حالات الجميع."
          confirmLabel={confirmOpen === 'save' ? 'حفظ الكشف' : 'تأكيد الكشف'}
          cancelLabel="رجوع"
          onConfirm={() => void (confirmOpen === 'save' ? runSave() : runConfirm())}
          onCancel={() => setConfirmOpen(null)}
        />
      ) : null}
    </div>
  )
}
