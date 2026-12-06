import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { Link } from 'react-router'
import { CheckCircle2, Lock, RefreshCw, Save, ShieldAlert, UserCheck } from 'lucide-react'
import toast from '@/lib/toast'
import { useFetchRetained } from '@/hooks/useFetchRetained'
import ConfirmDialog from '@/components/feedback/ConfirmDialog'
import {
  ATTENDANCE_STATUSES,
  ATTENDANCE_STATUS_AR,
  ProgramAttendanceError,
  toAttendanceError,
  type AdminOccurrence,
  type AttendanceAdapter,
  type AttendanceSheetData,
  type AttendanceSheetRow,
  type AttendanceStatus,
} from '@/api/programAdminApi'
import { ErrorPanel, LoadingPanel } from '@/pages/super-admin/crud/shared/States'
import { Pill, RefreshFailedNotice, RegistrationBadge } from './detailsUi'
import { tablistKeyDown } from './tablistKeys'
import { NL_ZONE_NOTE, formatCount, nlStamp } from './detailsFormat'

type GroupKey = 'registered' | 'triedJoin' | 'confirmed'

const GROUPS: ReadonlyArray<{ key: GroupKey; label: string; hint: string }> = [
  { key: 'registered', label: 'المسجّلون', hint: 'كل من له تسجيل فعّال في البرنامج. من هنا تحدّد حالة حضور كل مشارك.' },
  { key: 'triedJoin', label: 'حاولوا الانضمام', hint: 'من نقر زر الانضمام (محاولة واحدة لكل مشارك مهما كرّر). المحاولة وحدها لا تعني حضورًا.' },
  { key: 'confirmed', label: 'الحضور المؤكد', hint: 'من سجّلت له حالة حاضر أو متأخر في هذا الكشف.' },
]

/** Unsaved status choices of one sheet, by participant. A cleared choice is never stored: it is simply removed. */
export type AttendanceDraft = Record<number, AttendanceStatus | ''>

export type AttendanceSheetProps = {
  adapter: AttendanceAdapter
  occurrence: AdminOccurrence
  /** Shows «اعتماد الكشف». */
  canApprove: boolean
  /** Nothing can be changed (a viewer who may only look). */
  readOnly?: boolean
  /** A programs manager: may keep editing after the sheet was approved. */
  isManager?: boolean
  /** Where «back» goes when the server refuses the whole sheet (403). */
  backHref?: string
  backLabel?: string
  /** Called after a successful save or approval, so the page can refresh its counts. */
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

function JoinAttemptLine({ row }: { row: AttendanceSheetRow }) {
  const a = row.joinAttempt
  if (!a) return <span className="text-[11px] font-semibold text-deepBlue/40">لم يحاول الانضمام</span>

  return (
    <span className="text-[11px] font-semibold text-deepBlue/65">
      <span className="font-mono font-black tabular-nums text-deepBlue">{formatCount(a.count)}</span> {a.count === 1 ? 'محاولة' : 'محاولات'} · أولها {nlStamp(a.firstAt)} · آخرها {nlStamp(a.lastAt)}
    </span>
  )
}

/**
 * The attendance sheet of ONE meeting. One component for both doors (programs managers, and the instructor of a course): the door is the
 * `adapter`. Three distinct groups (registered / tried to join / confirmed), a status per participant, a direct record for someone who is in
 * the meeting, «حفظ الكشف», and «اعتماد الكشف» behind a confirmation. After approval only a manager (`isManager`) may keep editing.
 */
export default function AttendanceSheet({ adapter, occurrence, canApprove, readOnly = false, isManager = false, backHref = '/dashboard/instructor/courses', backLabel = 'العودة إلى دوراتي', onChanged, draft: draftProp, onDraftChange }: AttendanceSheetProps) {
  const occurrenceId = occurrence.id
  const { data: loaded, loading, error: loadFailure, refreshError, refetch } = useFetchRetained(() => adapter.load(occurrenceId), [adapter, occurrenceId])
  // the answer of the last save / approval replaces what was loaded, until the sheet is read again
  const [fresh, setFresh] = useState<{ source: AttendanceSheetData | null; data: AttendanceSheetData } | null>(null)
  const data = fresh && fresh.source === loaded ? fresh.data : loaded
  const error = loadFailure != null ? toAttendanceError(loadFailure) : null
  const [group, setGroup] = useState<GroupKey>('registered')
  const [ownDraft, setOwnDraft] = useState<AttendanceDraft>({})
  const draft = draftProp ?? ownDraft
  const setDraft = onDraftChange ?? setOwnDraft
  const [busy, setBusy] = useState<'save' | 'approve' | number | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const load = useCallback(() => void refetch(), [refetch])

  const approved = data?.sheet.status === 'approved'
  const cancelled = occurrence.status === 'cancelled'
  const locked = readOnly || cancelled || (approved && !isManager)
  // saved and locked by the legacy screen, not approved yet: only programs management may still correct a row, but approval stays open
  const legacyLocked = !approved && data?.sheet.legacyLocked === true
  const legacyReadOnly = legacyLocked && !isManager
  const rowsLocked = locked || legacyReadOnly

  const dirty = useMemo(() => {
    // rows this person may not change never count as pending, so a stale draft cannot hold «اعتماد الكشف» back
    if (!data || rowsLocked) return [] as AttendanceSheetRow[]

    return data.rows.filter((r) => {
      const d = draft[r.userId]

      return d !== undefined && d !== '' && d !== (r.attendance?.status ?? '')
    })
  }, [data, draft, rowsLocked])

  // a choice kept for rows this person can no longer change can never be saved: drop it, so the meeting picker does not keep showing
  // «تغييرات غير محفوظة» for it (also after the sheet was approved here or behind this screen's back)
  const hasDraft = Object.keys(draft).length > 0
  useEffect(() => {
    if (data && rowsLocked && hasDraft) setDraft({})
  }, [data, rowsLocked, hasDraft, setDraft])

  const byId = useMemo(() => new Map((data?.rows ?? []).map((r) => [r.userId, r])), [data])
  const visibleRows = useMemo(() => {
    if (!data) return []
    const ids = group === 'registered' ? data.groups.registered : group === 'triedJoin' ? data.groups.triedJoin : data.groups.confirmed

    return ids.map((id) => byId.get(id)).filter((r): r is AttendanceSheetRow => r !== undefined)
  }, [data, group, byId])

  /** Stores a choice only when it differs from what the server has; choosing the recorded value (or nothing) drops the draft entry. */
  const chooseStatus = (row: AttendanceSheetRow, value: AttendanceStatus | '') => {
    setDraft((d) => {
      const copy = { ...d }
      if (value === '' || value === (row.attendance?.status ?? '')) delete copy[row.userId]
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
    onChanged?.()
  }

  const failed = (e: unknown) => {
    const err = toAttendanceError(e)
    toast.error(err.message)
    // the sheet was approved / locked behind the screen's back: read it again so the page shows what the server holds
    if (err.code === 'LOCKED' || err.code === 'ATTENDANCE_LOCKED') load()
  }

  const save = async () => {
    if (dirty.length === 0 || busy !== null) return
    setBusy('save')
    try {
      const next = await adapter.save(
        occurrenceId,
        dirty.map((r) => ({ userId: r.userId, status: draft[r.userId] as AttendanceStatus, source: 'sheet' as const })),
      )
      apply(next, dirty.map((r) => r.userId))
      toast.success('تم حفظ الكشف')
    } catch (e) {
      failed(e)
    } finally {
      setBusy(null)
    }
  }

  const recordDirect = async (row: AttendanceSheetRow) => {
    if (busy !== null) return
    setBusy(row.userId)
    try {
      const next = await adapter.save(occurrenceId, [{ userId: row.userId, status: 'present', source: 'direct' }])
      apply(next, [row.userId])
      toast.success(`سُجّل حضور ${row.name} مباشرةً`)
    } catch (e) {
      failed(e)
    } finally {
      setBusy(null)
    }
  }

  const approve = async () => {
    setConfirmOpen(false)
    setBusy('approve')
    try {
      apply(await adapter.approve(occurrenceId), [])
      // what was approved is what the server holds: nothing of this meeting is pending any more
      setDraft({})
      toast.success('اعتُمد الكشف')
    } catch (e) {
      failed(e)
    } finally {
      setBusy(null)
    }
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

  const counts: Record<GroupKey, number> = { registered: data.summary.registered, triedJoin: data.summary.triedJoin, confirmed: data.summary.confirmed }
  const activeGroup = GROUPS.find((g) => g.key === group) ?? GROUPS[0]

  return (
    <div className="space-y-4 text-right" data-testid="attendance-sheet">
      {refreshError != null ? <RefreshFailedNotice onRetry={load} what="كشف الحضور" /> : null}

      {/* sheet state */}
      <div className="flex flex-wrap items-center gap-2">
        {approved ? (
          <Pill tone="green">
            <CheckCircle2 className="h-3 w-3" aria-hidden />
            الكشف معتمد
          </Pill>
        ) : (
          <Pill tone="amber">مسودة (غير معتمد)</Pill>
        )}
        {approved ? (
          <span className="text-[11px] font-bold text-deepBlue/60" data-testid="approval-info">
            اعتمده {data.sheet.approvedBy?.name ?? '—'} · {nlStamp(data.sheet.approvedAt)} {NL_ZONE_NOTE}
          </span>
        ) : null}
      </div>

      {cancelled ? <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] font-bold text-rose-800">هذا اللقاء ملغى: الكشف للاطلاع فقط.</p> : null}
      {approved && !isManager && !readOnly ? (
        <p role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] font-bold text-amber-900" data-testid="locked-note">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          اعتُمد الكشف ولا يمكن تعديله إلا من إدارة البرامج.
        </p>
      ) : null}
      {legacyLocked && !cancelled ? (
        <p role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] font-bold text-amber-900" data-testid="legacy-locked-note">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            حُفظ هذا الكشف من شاشة الحضور القديمة وقُفل.
            {canApprove && !readOnly ? ' راجع الحالات ثم اعتمده.' : ' بانتظار اعتماده من المخوّلين.'}
            {isManager ? null : ' تعديل الحالات متاح لفريق البرامج فقط.'}
          </span>
        </p>
      ) : null}

      {/* three distinct groups */}
      <div role="tablist" aria-label="مجموعات الكشف" className="grid grid-cols-3 gap-2">
        {GROUPS.map((g, i) => (
          <button
            key={g.key}
            type="button"
            role="tab"
            id={`att-tab-${g.key}`}
            aria-selected={group === g.key}
            aria-controls="att-panel"
            tabIndex={group === g.key ? 0 : -1}
            onClick={() => setGroup(g.key)}
            onKeyDown={(e) => tablistKeyDown(e, i, GROUPS.length, (n) => setGroup(GROUPS[n].key), (n) => `att-tab-${GROUPS[n].key}`)}
            className={`min-w-0 rounded-2xl border px-2 py-2.5 text-center transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-customBlue ${
              group === g.key ? 'border-customBlue bg-customBlue text-white shadow-sm' : 'border-slate-200 bg-white text-deepBlue hover:bg-slate-50'
            }`}
          >
            <span className="block font-mono text-lg font-black tabular-nums">{formatCount(counts[g.key])}</span>
            <span className="block text-[11px] font-black leading-snug">{g.label}</span>
          </button>
        ))}
      </div>
      <p className="text-[11px] font-semibold leading-relaxed text-deepBlue/55">{activeGroup.hint}</p>

      <div role="tabpanel" id="att-panel" aria-labelledby={`att-tab-${group}`}>
        {visibleRows.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-[13px] font-bold text-deepBlue/55">
            {group === 'registered' ? 'لا يوجد مسجّلون في هذا اللقاء بعد.' : group === 'triedJoin' ? 'لم يحاول أحد الانضمام بعد.' : 'لم يُسجَّل حضور مؤكد بعد.'}
          </p>
        ) : (
          <ul className="space-y-2" aria-label={activeGroup.label}>
            {visibleRows.map((r) => {
              // a read-only row shows what is saved, never an unsaved choice: what the reviewer sees is exactly what «اعتماد الكشف» approves
              const saved = r.attendance?.status ?? ''
              const current = rowsLocked ? saved : (draft[r.userId] ?? saved)
              const confirmed = r.attendance?.status === 'present' || r.attendance?.status === 'late'

              return (
                <li key={r.userId} className="rounded-2xl border border-slate-200/80 bg-white px-3.5 py-3" data-testid={`att-row-${r.userId}`}>
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <p id={`att-name-${r.userId}`} className="break-words text-[13px] font-black text-deepBlue">{r.name}</p>
                      {r.email ? (
                        <p dir="ltr" className="break-all text-right text-[11px] font-semibold text-deepBlue/50">
                          {r.email}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <RegistrationBadge status={r.registrationStatus} />
                        {confirmed ? <Pill tone="green">حضور مؤكد{r.attendance?.source === 'direct' ? ' · مباشر' : ''}</Pill> : null}
                      </div>
                      {group !== 'registered' || r.joinAttempt ? <p><JoinAttemptLine row={r} /></p> : null}
                      {group === 'confirmed' && r.attendance ? (
                        <p className="text-[11px] font-semibold text-deepBlue/60">
                          {ATTENDANCE_STATUS_AR[r.attendance.status]} · سجّله {r.attendance.confirmedBy?.name ?? '—'} · {nlStamp(r.attendance.confirmedAt)}
                        </p>
                      ) : null}
                    </div>

                    {group === 'confirmed' ? null : (
                      <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                        {group === 'registered' ? (
                          <select
                            value={current}
                            disabled={rowsLocked || busy !== null}
                            onChange={(e) => chooseStatus(r, e.target.value as AttendanceStatus | '')}
                            aria-label={`حالة حضور ${r.name}`}
                            className="h-10 min-w-[8.5rem] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-[12px] font-bold text-deepBlue outline-none focus:border-customBlue focus:ring-4 focus:ring-sky-100 disabled:bg-slate-50 disabled:opacity-70 sm:flex-none"
                          >
                            {/* a status that was already recorded cannot be «un-chosen» here: the empty option only exists while nothing is recorded */}
                            <option value="" disabled={Boolean(r.attendance)}>— اختر —</option>
                            {ATTENDANCE_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {ATTENDANCE_STATUS_AR[s]}
                              </option>
                            ))}
                          </select>
                        ) : r.attendance ? (
                          <Pill tone={confirmed ? 'green' : 'slate'}>{ATTENDANCE_STATUS_AR[r.attendance.status]}</Pill>
                        ) : null}
                        {!rowsLocked && !confirmed ? (
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => void recordDirect(r)}
                            aria-describedby={`att-name-${r.userId}`}
                            aria-busy={busy === r.userId}
                            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-[12px] font-black text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
                          >
                            <UserCheck className="h-4 w-4" aria-hidden />
                            تسجيل حضور مباشر
                          </button>
                        ) : null}
                      </div>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <p className="text-[11px] font-semibold text-deepBlue/50">أوقات المحاولات والاعتماد {NL_ZONE_NOTE}.</p>

      {/* actions */}
      {/* a legacy-locked sheet keeps the bar for «اعتماد الكشف» only, and only for someone who may approve */}
      {!readOnly && !cancelled && !(legacyReadOnly && !canApprove) ? (
        <div className="sticky bottom-2 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white/95 p-2.5 shadow-lg backdrop-blur">
          {legacyReadOnly ? null : (
            <button
              type="button"
              disabled={locked || dirty.length === 0 || busy !== null}
              aria-busy={busy === 'save'}
              onClick={() => void save()}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-customOrange px-5 text-[13px] font-black text-white shadow-sm transition hover:brightness-105 disabled:opacity-50 sm:flex-none"
            >
              {busy === 'save' ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
              حفظ الكشف{dirty.length > 0 ? ` (${dirty.length})` : ''}
            </button>
          )}
          {canApprove && !approved ? (
            <button
              type="button"
              // `locked` (view-only, cancelled, approved) — never the legacy read-only rows, which must not block approval
              disabled={locked || dirty.length > 0 || busy !== null || data.rows.length === 0}
              aria-busy={busy === 'approve'}
              onClick={() => setConfirmOpen(true)}
              title={dirty.length > 0 ? 'احفظ التعديلات أولًا ثم اعتمد' : undefined}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-deepBlue px-5 text-[13px] font-black text-white transition hover:bg-customBlue disabled:opacity-50 sm:flex-none"
            >
              {busy === 'approve' ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />}
              اعتماد الكشف
            </button>
          ) : null}
          {dirty.length > 0 ? <span className="text-[11px] font-black text-amber-700">تغييرات غير محفوظة</span> : null}
        </div>
      ) : null}

      {confirmOpen ? (
        <ConfirmDialog
          open
          variant="primary"
          title="اعتماد كشف الحضور؟"
          description="بعد الاعتماد لا يُعدَّل الكشف إلا من إدارة البرامج، ويُبنى عليه إرسال دعوات التقييم لمن حضر. تأكد من حالات الجميع."
          confirmLabel="اعتماد الكشف"
          cancelLabel="رجوع"
          onConfirm={() => void approve()}
          onCancel={() => setConfirmOpen(false)}
        />
      ) : null}
    </div>
  )
}
