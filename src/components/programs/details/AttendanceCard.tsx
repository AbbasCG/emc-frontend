import { AlertTriangle, CheckCircle2, CircleDashed, Clock, MousePointerClick, UserMinus, UserX, XCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { formatAmsterdamTime24 } from '@/utils/amsterdamTime'
import { ATTENDANCE_SOURCE_AR, outsideReason, type AttendanceRowState, type OutsideReason, type AttendanceSheetRow, type CourseMarkStatus } from '@/api/programAdminApi'
import { nlStamp, timesLabel } from './detailsFormat'

/** What a card's badge says. A colour is never the only cue: every state has its own word and icon. */
const ROW_STATE_AR: Record<AttendanceRowState, string> = {
  present: 'حاضر',
  absent: 'غائب',
  late: 'متأخر',
  excused: 'معذور',
  unmarked: 'لم تُحدَّد',
  not_joined_yet: 'لم ينضم بعد',
  not_joined: 'لم ينضم',
}

const STATE_STYLE: Record<AttendanceRowState, { cls: string; Icon: typeof Clock }> = {
  present: { cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200', Icon: CheckCircle2 },
  absent: { cls: 'bg-rose-50 text-rose-800 ring-rose-200', Icon: XCircle },
  late: { cls: 'bg-amber-50 text-amber-800 ring-amber-200', Icon: Clock },
  excused: { cls: 'bg-slate-100 text-slate-700 ring-slate-200', Icon: CircleDashed },
  unmarked: { cls: 'bg-slate-100 text-slate-700 ring-slate-200', Icon: CircleDashed },
  not_joined_yet: { cls: 'bg-sky-50 text-sky-800 ring-sky-200', Icon: Clock },
  not_joined: { cls: 'bg-rose-50 text-rose-800 ring-rose-200', Icon: UserX },
}

export function StateBadge({ state }: { state: AttendanceRowState }) {
  const { cls, Icon } = STATE_STYLE[state]

  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black ring-1', cls)} data-testid="state-badge" data-state={state}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {ROW_STATE_AR[state]}
    </span>
  )
}

/** «غير مسجّل» (no active registration) or «ضيف بلا حساب» (no account): read-only, never counted as one to mark. */
const OUTSIDE_AR: Record<OutsideReason, string> = { guest: 'ضيف بلا حساب', unregistered: 'غير مسجّل', other_class: 'ليس من صف هذا اللقاء' }

function OutsideBadge({ reason }: { reason: OutsideReason }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-violet-50 px-2.5 py-0.5 text-[11px] font-black text-violet-800 ring-1 ring-violet-200" data-testid="outside-badge" data-reason={reason}>
      <UserMinus className="h-3.5 w-3.5" aria-hidden />
      {OUTSIDE_AR[reason]}
    </span>
  )
}

function Time({ iso }: { iso: string }) {
  const t = formatAmsterdamTime24(iso)

  return t ? (
    <time dateTime={iso} title={nlStamp(iso)} className="font-mono font-black tabular-nums text-deepBlue">
      {t}
    </time>
  ) : (
    <span>—</span>
  )
}

const MARK_OPTIONS: ReadonlyArray<{ value: CourseMarkStatus; label: string; on: string }> = [
  { value: 'present', label: 'حاضر', on: 'peer-checked:border-emerald-600 peer-checked:bg-emerald-600 peer-checked:text-white' },
  { value: 'absent', label: 'غائب', on: 'peer-checked:border-rose-600 peer-checked:bg-rose-600 peer-checked:text-white' },
]

export type AttendanceCardProps = {
  row: AttendanceSheetRow
  /** A workshop (automatic attendance) card, or a course card. */
  workshop: boolean
  /** null: a row outside the registered-with-account set with no recorded status (only its «غير مسجّل» / «ضيف» badge shows). */
  state: AttendanceRowState | null
  /** The status chosen on the card now (saved or unsaved), for the two-option control. */
  mark: CourseMarkStatus | ''
  /** Shows the «حاضر» / «غائب» control. */
  editable: boolean
  disabled?: boolean
  /** A confirmed save was refused because this participant has no status yet. */
  missing?: boolean
  /** The choice differs from what the server holds. */
  unsaved?: boolean
  onMark?: (value: CourseMarkStatus) => void
}

/** One participant of one meeting: name, email, state badge, join time and source; on an editable course sheet, «حاضر» / «غائب». */
export default function AttendanceCard({ row, workshop, state, mark, editable, disabled = false, missing = false, unsaved = false, onMark }: AttendanceCardProps) {
  const nameId = `att-name-${row.userId}`
  const outside = outsideReason(row)
  const att = row.attendance
  const source = row.source ?? att?.source ?? null
  const joinedAt = row.joinedAt ?? (source === 'emc' ? (att?.confirmedAt ?? null) : null)
  const attempt = row.joinAttempt
  const attemptAt = attempt?.firstAt ?? row.joinedAt

  let details: ReactNode = null
  if (workshop) {
    details =
      state === 'present' || state === 'late' ? (
        <p className="text-[11px] font-semibold text-deepBlue/65">
          {source ? <span className="font-black text-emerald-800">{ATTENDANCE_SOURCE_AR[source]}</span> : null}
          {joinedAt ? (
            <>
              {source ? ' · ' : null}أول انضمام <Time iso={joinedAt} />
            </>
          ) : null}
        </p>
      ) : null
  }

  return (
    <li
      className={cn(
        'flex min-w-0 flex-col gap-2.5 rounded-2xl border bg-white p-3.5 text-right shadow-sm',
        missing ? 'border-rose-400 ring-2 ring-rose-300' : 'border-slate-200/80',
      )}
      data-testid={`att-card-${row.userId}`}
      data-state={state ?? 'none'}
      data-outside={outside ?? undefined}
      data-missing={missing ? 'true' : undefined}
    >
      <div className="space-y-0.5">
        <div className="flex items-start justify-between gap-2">
          <p id={nameId} className="min-w-0 break-words text-[13px] font-black leading-snug text-deepBlue">
            {row.name}
          </p>
          <span className="flex shrink-0 flex-col items-end gap-1">
            {state !== null ? <StateBadge state={state} /> : null}
            {outside ? <OutsideBadge reason={outside} /> : null}
          </span>
        </div>
        {/* the email takes the card's full width (not squeezed beside the badge) and wraps only where it must */}
        {row.email ? (
          <p dir="ltr" className="text-right text-[11px] font-semibold text-deepBlue/50 [overflow-wrap:anywhere]">
            {row.email}
          </p>
        ) : null}
      </div>

      {details}

      {workshop ? null : (
        <>
          {/* the join attempt is a reference only, never attendance */}
          <p className="flex items-start gap-1 text-[11px] font-semibold text-deepBlue/60" data-testid="join-reference">
            <MousePointerClick className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            {attempt ? (
              <span>
                <span className="sr-only">مرجع فقط وليس حضورًا: </span>ضغط انضم الآن {attemptAt ? <Time iso={attemptAt} /> : null} · {timesLabel(attempt.count)}
              </span>
            ) : (
              <span>لم يضغط «انضم الآن»</span>
            )}
          </p>
          {att ? (
            <p className="text-[11px] font-semibold text-deepBlue/55" data-testid="set-by">
              سجّله {att.confirmedBy?.name ?? '—'} · {nlStamp(att.confirmedAt)}
              {source ? ` · ${ATTENDANCE_SOURCE_AR[source]}` : ''}
            </p>
          ) : null}
        </>
      )}

      {editable ? (
        <fieldset className="mt-auto" disabled={disabled}>
          <legend className="sr-only">حالة حضور {row.name}</legend>
          <div className="grid grid-cols-2 gap-2">
            {MARK_OPTIONS.map((o) => (
              <label key={o.value} className="relative cursor-pointer">
                <input
                  type="radio"
                  name={`att-mark-${row.userId}`}
                  value={o.value}
                  checked={mark === o.value}
                  onChange={() => onMark?.(o.value)}
                  className="peer sr-only"
                />
                <span
                  className={cn(
                    'flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-[12px] font-black text-deepBlue transition',
                    'hover:bg-slate-50 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-customBlue peer-disabled:cursor-not-allowed peer-disabled:opacity-60',
                    o.on,
                  )}
                >
                  {o.label}
                </span>
              </label>
            ))}
          </div>
          {unsaved ? <p className="mt-1 text-[10px] font-black text-amber-700">غير محفوظ</p> : null}
        </fieldset>
      ) : null}

      {missing ? (
        <p className="flex items-center gap-1 text-[11px] font-black text-rose-700">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
          مطلوب: اختر «حاضر» أو «غائب»
        </p>
      ) : null}
    </li>
  )
}
