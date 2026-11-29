import { AMBASSADOR_OWN_STATUS_LABELS, type AmbassadorProfileStatus } from '@/api/ambassadorProfileApi'

const TONE: Record<AmbassadorProfileStatus, { badge: string; dot: string }> = {
  unknown: { badge: 'bg-slate-100 text-slate-600 ring-slate-200', dot: 'bg-slate-400' },
  active: { badge: 'bg-emerald-50 text-emerald-800 ring-emerald-200', dot: 'bg-emerald-500' },
  paused: { badge: 'bg-amber-50 text-amber-800 ring-amber-200', dot: 'bg-amber-500' },
  former: { badge: 'bg-slate-100 text-slate-600 ring-slate-200', dot: 'bg-slate-400' },
}

/** The ambassador's own status: the NAME is always written next to the colour, so colour is never the only signal. */
export function AmbassadorStatusBadge({ status, label }: { status: AmbassadorProfileStatus; label?: string }) {
  const tone = TONE[status]

  return (
    <span
      data-testid="ambassador-status-badge"
      data-status={status}
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-black ring-1 ring-inset ${tone.badge}`}
    >
      <span className={`h-2 w-2 rounded-full ${tone.dot}`} aria-hidden />
      {label ?? (status === 'unknown' ? 'غير معروفة' : AMBASSADOR_OWN_STATUS_LABELS[status])}
    </span>
  )
}
