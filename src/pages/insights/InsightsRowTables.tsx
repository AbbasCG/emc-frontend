import type { ItemRow, RegistrationRow, RequestRow, StepRow } from '@/api/insightsApi'
import { StatePill, focusRing } from '@/components/programs-manager/dashboard/dashboardUi'
import { deliveryModeLabel, formatCount, formatDay, formatHours, formatInstant, formatRatio } from './insightsFormat'
import { GuardedLink, ScrollTable, td, th } from './InsightsParts'

/** «غير متاح لك»: the server sends no reason to a viewer who may not read it (or there is none). */
export const REASON_UNAVAILABLE = 'غير متاح لك'

const count = (n: number | null | undefined) => (n === null || n === undefined ? '—' : formatCount(n))

/** Program rows (programs, occupancy, executed programs). `onDetails` adds «التفاصيل» (the quality per-program window). */
export function ItemRowsTable({
  rows,
  tz,
  completeness = false,
  onDetails,
}: {
  rows: ItemRow[]
  tz: string
  completeness?: boolean
  onDetails?: (row: ItemRow) => void
}) {
  return (
    <ScrollTable label="البرامج" minWidth={completeness ? 'min-w-[64rem]' : 'min-w-[56rem]'}>
      <thead>
        <tr>
          <th scope="col" className={th}>البرنامج</th>
          <th scope="col" className={th}>النوع</th>
          <th scope="col" className={th}>الحالة</th>
          <th scope="col" className={th}>البداية</th>
          <th scope="col" className={th}>طريقة التنفيذ</th>
          <th scope="col" className={th}>السعة</th>
          <th scope="col" className={th}>التسجيلات</th>
          <th scope="col" className={th}>الحضور</th>
          <th scope="col" className={th}>نسبة الحضور</th>
          <th scope="col" className={th}>الإشغال</th>
          {completeness ? (
            <>
              <th scope="col" className={th}>كشوف بانتظار الاعتماد</th>
              <th scope="col" className={th}>تقييمات مستلمة / مرسلة</th>
            </>
          ) : null}
          <th scope="col" className={th}>طلب الورشة</th>
          {onDetails ? <th scope="col" className={th}><span className="sr-only">إجراء</span></th> : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={`${r.type}:${r.id}`} data-testid={`item-row-${r.type}-${r.id}`}>
            <td className={td}>
              <GuardedLink to={r.links?.program?.details_path} can={r.can_open_program} testId={`program-link-${r.type}-${r.id}`}>
                {r.title}
              </GuardedLink>
            </td>
            <td className={td}>{r.type_label}</td>
            <td className={td}>{r.state_label}</td>
            <td className={`${td} whitespace-nowrap`}>{formatInstant(r.starts_at, tz)}</td>
            <td className={td}>{deliveryModeLabel(r.delivery_mode)}</td>
            <td className={`${td} tabular-nums`}>{count(r.capacity)}</td>
            <td className={`${td} tabular-nums`}>{count(r.registrations)}</td>
            <td className={`${td} tabular-nums`}>{count(r.attendees)}</td>
            <td className={`${td} tabular-nums`} data-testid={`item-rate-${r.type}-${r.id}`}>{formatRatio(r.attendance_rate)}</td>
            <td className={`${td} tabular-nums`}>{formatRatio(r.occupancy_rate)}</td>
            {completeness ? (
              <>
                <td className={`${td} tabular-nums`}>{count(r.sheets_pending)}</td>
                <td className={`${td} tabular-nums`}>{`${count(r.evaluations_answered)} / ${count(r.evaluations_sent)}`}</td>
              </>
            ) : null}
            <td className={td}>
              {r.links?.workshop_request ? (
                <GuardedLink to={r.links.workshop_request.path} can={r.can_open_request} testId={`request-link-${r.links.workshop_request.id}`}>
                  {`#${r.links.workshop_request.id}`}
                </GuardedLink>
              ) : '—'}
            </td>
            {onDetails ? (
              <td className={td}>
                <button
                  type="button"
                  onClick={() => onDetails(r)}
                  className={`whitespace-nowrap rounded-lg border border-customBlue/30 px-2.5 py-1 text-[11px] font-black text-customBlue hover:bg-sky-50 ${focusRing}`}
                  data-testid={`item-details-${r.type}-${r.id}`}
                >
                  التفاصيل
                </button>
              </td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </ScrollTable>
  )
}

/** Workshop request rows. With `withReason` a rejected row shows its reason, or «غير متاح لك». */
export function RequestRowsTable({ rows, tz, withReason = false }: { rows: RequestRow[]; tz: string; withReason?: boolean }) {
  return (
    <ScrollTable label="طلبات الورش" minWidth="min-w-[48rem]">
      <thead>
        <tr>
          <th scope="col" className={th}>الطلب</th>
          <th scope="col" className={th}>المرحلة</th>
          <th scope="col" className={th}>طريقة التنفيذ</th>
          <th scope="col" className={th}>تاريخ التقديم</th>
          <th scope="col" className={th}>البرنامج المرتبط</th>
          {withReason ? <th scope="col" className={th}>سبب الرفض</th> : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} data-testid={`request-row-${r.id}`}>
            <td className={td}>
              <GuardedLink to={r.links?.workshop_request?.path} can={r.can_open_request} testId={`request-link-${r.id}`}>
                {`#${r.id} ${r.program_name}`}
              </GuardedLink>
            </td>
            <td className={td}>
              <StatePill tone={r.stage === 'rejected' ? 'rose' : r.stage === 'final_approved' ? 'green' : 'slate'}>{r.stage_label}</StatePill>
            </td>
            <td className={td}>{deliveryModeLabel(r.delivery_mode)}</td>
            <td className={`${td} whitespace-nowrap`}>{formatInstant(r.submitted_at, tz)}</td>
            <td className={td}>
              {r.linked_program ? (
                <GuardedLink to={r.links?.program?.details_path} can={r.can_open_program} testId={`program-link-${r.linked_program.type ?? 'course'}-${r.linked_program.id}`}>
                  {r.linked_program.title}
                </GuardedLink>
              ) : '—'}
            </td>
            {withReason ? (
              <td className={td}>{r.stage === 'rejected' ? (r.rejection_reason || REASON_UNAVAILABLE) : '—'}</td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </ScrollTable>
  )
}

/** One row per counted participant: no identity, only the program, the source and whether they attended. */
export function RegistrationRowsTable({ rows }: { rows: RegistrationRow[] }) {
  return (
    <ScrollTable label="التسجيلات" minWidth="min-w-[38rem]">
      <thead>
        <tr>
          <th scope="col" className={th}>رقم السجل</th>
          <th scope="col" className={th}>البرنامج</th>
          <th scope="col" className={th}>المصدر</th>
          <th scope="col" className={th}>الحضور</th>
          <th scope="col" className={th}>تاريخ التسجيل</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={`${r.row_kind}:${r.row_id}`} data-testid={`registration-row-${r.row_id}`}>
            <td className={`${td} tabular-nums`}>{`#${r.row_id}`}</td>
            <td className={td}>
              <GuardedLink to={r.links?.program?.details_path} can={r.can_open_program} testId={`program-link-${r.item.type}-${r.item.id}`}>
                {r.item.title}
              </GuardedLink>
            </td>
            <td className={td}>{r.source_label}</td>
            <td className={td}>{r.attended ? <StatePill tone="green">حضر</StatePill> : <StatePill tone="slate">لم يحضر</StatePill>}</td>
            <td className={`${td} whitespace-nowrap`} data-testid={`registration-day-${r.row_id}`}>{formatDay(r.registered_at)}</td>
          </tr>
        ))}
      </tbody>
    </ScrollTable>
  )
}

/** Workflow step decisions (reviews, decisions, rejections, step durations, cycle). */
export function StepRowsTable({
  rows,
  tz,
  withReason = false,
  withCycle = false,
}: {
  rows: StepRow[]
  tz: string
  withReason?: boolean
  withCycle?: boolean
}) {
  return (
    <ScrollTable label="قرارات المراحل" minWidth="min-w-[56rem]">
      <thead>
        <tr>
          <th scope="col" className={th}>الطلب</th>
          <th scope="col" className={th}>المرحلة</th>
          <th scope="col" className={th}>القرار</th>
          <th scope="col" className={th}>دخول المرحلة</th>
          <th scope="col" className={th}>تاريخ القرار</th>
          <th scope="col" className={th}>المدة</th>
          {withCycle ? <th scope="col" className={th}>زمن الدورة كاملة</th> : null}
          <th scope="col" className={th}>صاحب القرار</th>
          {withReason ? <th scope="col" className={th}>السبب</th> : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={`${r.workshop_request_id}:${r.step}:${i}`} data-testid={`step-row-${r.workshop_request_id}-${r.step}`}>
            <td className={td}>
              <GuardedLink to={r.links?.workshop_request?.path} can={r.can_open_request} testId={`request-link-${r.workshop_request_id}`}>
                {`#${r.workshop_request_id}${r.program_name ? ` ${r.program_name}` : ''}`}
              </GuardedLink>
            </td>
            <td className={td}>{r.step_label}</td>
            <td className={td}>{r.status_label}</td>
            <td className={`${td} whitespace-nowrap`}>{formatInstant(r.entered_at, tz)}</td>
            <td className={`${td} whitespace-nowrap`}>{formatInstant(r.decided_at, tz)}</td>
            <td className={`${td} whitespace-nowrap tabular-nums`}>{formatHours(r.duration_hours)}</td>
            {withCycle ? <td className={`${td} whitespace-nowrap tabular-nums`}>{formatHours(r.cycle_hours)}</td> : null}
            <td className={td}>{r.actor_name ?? '—'}</td>
            {withReason ? (
              <td className={td}>{r.status === 'rejected' ? (r.reason || REASON_UNAVAILABLE) : '—'}</td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </ScrollTable>
  )
}
