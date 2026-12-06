import { useCallback, useState } from 'react'
import { fetchAdminProgramNotifications, NOTIFICATION_TYPE_AR, type NotificationRow, type NotificationStatus, type SnapshotMeeting } from '@/api/programAdminApi'
import { useFetch } from '@/hooks/useFetch'
import { formatInZone } from '@/utils/userTimezone'
import { Pill, SectionState } from './detailsUi'
import { NL_ZONE_NOTE, nlStamp } from './detailsFormat'

const STATUS_AR: Record<NotificationStatus, string> = {
  pending: 'قيد الانتظار',
  queued: 'في الطابور',
  sent: 'أُرسل',
  failed: 'فشل',
  skipped: 'تُخطّي',
}

const STATUS_TONE: Record<NotificationStatus, 'slate' | 'blue' | 'green' | 'rose' | 'amber'> = {
  pending: 'amber',
  queued: 'blue',
  sent: 'green',
  failed: 'rose',
  skipped: 'slate',
}

function meetingLine(m: SnapshotMeeting): string {
  const z = formatInZone(m.startsAtUtc, 'Europe/Amsterdam', m.endsAtUtc)
  if (!z) return '—'

  return `${m.sequence ? `اللقاء ${m.sequence}: ` : ''}${z.dayName} ${z.dateLabel} · ${z.startLabel}${z.endLabel ? `–${z.endLabel}` : ''}`
}

function Snapshot({ snapshot }: { snapshot: NonNullable<NotificationRow['snapshot']> }) {
  return (
    <div className="mt-2 grid gap-2 rounded-xl bg-slate-50 p-2.5 text-[11px] font-semibold text-deepBlue/75 sm:grid-cols-2" data-testid="schedule-snapshot">
      {snapshot.previous.length > 0 ? (
        <div>
          <p className="mb-0.5 font-black text-rose-700">الموعد السابق</p>
          <ul className="space-y-0.5">
            {snapshot.previous.map((m, i) => (
              <li key={i} className="line-through decoration-rose-300">
                {meetingLine(m)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {snapshot.next.length > 0 ? (
        <div>
          <p className="mb-0.5 font-black text-emerald-700">الموعد الجديد</p>
          <ul className="space-y-0.5">
            {snapshot.next.map((m, i) => (
              <li key={i}>{meetingLine(m)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="text-[10px] text-deepBlue/45 sm:col-span-2">{NL_ZONE_NOTE}</p>
    </div>
  )
}

/** «الإشعارات»: every mail the journey sent (or tried to) for this program, with its outcome. Filter by type. */
export default function NotificationsSection({ courseId }: { courseId: number }) {
  const [type, setType] = useState('')
  const { data, loading, error, refetch } = useFetch(() => fetchAdminProgramNotifications(courseId, type || undefined), [courseId, type])
  const retry = useCallback(() => void refetch(), [refetch])

  return (
    <div className="space-y-4" data-testid="notifications-section">
      <label className="block max-w-xs">
        <span className="mb-1 block text-[11px] font-black text-deepBlue/55">نوع الإشعار</span>
        <select
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[12px] font-bold text-deepBlue outline-none focus:border-customBlue focus:ring-4 focus:ring-sky-100"
        >
          <option value="">كل الأنواع</option>
          {Object.entries(NOTIFICATION_TYPE_AR).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>

      <SectionState
        loading={loading}
        error={error != null}
        empty={!data || data.length === 0}
        emptyTitle={type ? 'لا إشعارات من هذا النوع' : 'لا إشعارات بعد'}
        emptyHint="تظهر هنا رسائل تأكيد الجدول والتسجيل والتقييم حين تُرسل."
        errorTitle="تعذّر تحميل الإشعارات"
        onRetry={retry}
      >
        <ul className="space-y-2" aria-label="الإشعارات">
          {(data ?? []).map((n) => (
            <li key={n.id} className="rounded-2xl border border-slate-200/80 bg-white px-3.5 py-3" data-testid={`notification-${n.id}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[13px] font-black text-deepBlue">{n.typeLabel}</p>
                  <p className="break-words text-[12px] font-semibold text-deepBlue/70">{n.recipientName ?? '—'}</p>
                  <p dir="ltr" className="break-all text-right text-[11px] font-semibold text-deepBlue/50">
                    {n.recipientEmail}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Pill tone={STATUS_TONE[n.status]}>{STATUS_AR[n.status]}</Pill>
                  {n.sentAt ? <span className="text-[10px] font-semibold text-deepBlue/45">{nlStamp(n.sentAt)}</span> : null}
                </div>
              </div>
              {n.status === 'failed' ? (
                <p role="alert" className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-[12px] font-bold leading-relaxed text-rose-800">
                  سبب الفشل: {n.error ?? 'غير معروف'}
                </p>
              ) : null}
              {n.snapshot ? <Snapshot snapshot={n.snapshot} /> : null}
            </li>
          ))}
        </ul>
      </SectionState>
    </div>
  )
}
