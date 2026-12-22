import type { ReactNode } from 'react'
import { Loader2, RefreshCw, Send, X } from 'lucide-react'
import { formatDateTime } from '@/utils/dateTime'
import type { InvitationPanel, InvitationState } from '@/api/instructorInvitationApi'
import { MAIL_TEXT, STATE_TONE } from '@/components/programs/instructorInvitationShared'

export function InvitationStateBadge({ panel, testId = 'instructor-invitation-state' }: { panel: InvitationPanel; testId?: string }) {
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-black ring-1 ${STATE_TONE[panel.state]}`} data-testid={testId}>
      {panel.stateLabel}
    </span>
  )
}

type CardProps = {
  panel: InvitationPanel
  /** The card's heading. */
  title?: string
  /** What each state means here (course form vs. instructors page). */
  notes: Partial<Record<InvitationState, string>>
  acting: 'resend' | 'cancel' | null
  onResend: () => void
  /** Asks for the cancel confirmation (the caller owns the ConfirmDialog). */
  onCancel: () => void
  /** «تحديث الحالة»; omitted = no refresh button. */
  onRefresh?: () => void
  refreshing?: boolean
  error?: string | null
  /** Extra lines under the state note (e.g. the course form's «اخترتَ مدربًا آخر»). */
  children?: ReactNode
}

/**
 * One invitation: its state and the message delivery state on separate lines (a pending invitation whose message failed is a different
 * problem), the dates, the review reason, and resend / cancel only when the server says `can`.
 */
export function InvitationPanelCard({ panel, title = 'دعوة المدرب', notes, acting, onResend, onCancel, onRefresh, refreshing = false, error, children }: CardProps) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 text-right shadow-sm" data-testid="instructor-invitation-panel" data-state={panel.state}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-black text-deepBlue">{title}</p>
        <InvitationStateBadge panel={panel} />
      </div>
      <p className="mt-2 break-all text-xs font-semibold text-slate-600">
        البريد: <bdi dir="ltr" className="font-black text-deepBlue">{panel.email}</bdi>
      </p>
      <dl className="mt-2 grid gap-1 text-[11px] font-semibold text-slate-500 sm:grid-cols-2">
        {panel.createdAt ?
          <div className="min-w-0 sm:col-span-2">
            أُنشئت: {formatDateTime(panel.createdAt)}
            {panel.createdBy ?
              <>
                {' · '}
                <span className="inline-block max-w-[14rem] truncate whitespace-nowrap align-bottom" title={panel.createdBy}>{panel.createdBy}</span>
              </>
            : null}
          </div>
        : null}
        {panel.state === 'pending' && panel.expiresAt ? <div>تنتهي: {formatDateTime(panel.expiresAt)}</div> : null}
        {panel.completedAt ? <div>اكتملت: {formatDateTime(panel.completedAt)}</div> : null}
        {panel.cancelledAt ? <div>أُلغيت: {formatDateTime(panel.cancelledAt)}</div> : null}
      </dl>

      <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600" data-testid="instructor-invitation-mail" data-mail-state={panel.mail.state}>
        حالة الرسالة: <span className={`font-black ${MAIL_TEXT[panel.mail.state].tone}`}>{MAIL_TEXT[panel.mail.state].text}</span>
        {panel.mail.state === 'failed' && panel.mail.error ? <span className="mt-1 block text-[11px] font-semibold text-rose-600">{panel.mail.error}</span> : null}
      </div>

      {notes[panel.state] ? <p className="mt-3 text-[11px] font-semibold leading-6 text-slate-600">{notes[panel.state]}</p> : null}
      {panel.state === 'needs_review' && panel.review?.reasonAr ?
        <p className="mt-1 text-[11px] font-black leading-6 text-orange-800" data-testid="instructor-invitation-review-reason">
          سبب المراجعة: {panel.review.reasonAr}
        </p>
      : null}
      {children}
      {error ?
        <p role="alert" className="mt-2 text-[11px] font-bold text-rose-600">{error}</p>
      : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {panel.can.resend ?
          <button
            type="button"
            onClick={onResend}
            disabled={acting !== null}
            data-testid="instructor-invitation-resend"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-deepBlue px-3 py-2 text-xs font-black text-white transition focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/50 disabled:opacity-50"
          >
            {acting === 'resend' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Send className="h-3.5 w-3.5" aria-hidden />}
            إعادة إرسال الدعوة
          </button>
        : null}
        {panel.can.cancel ?
          <button
            type="button"
            onClick={onCancel}
            disabled={acting !== null}
            data-testid="instructor-invitation-cancel"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-black text-rose-700 transition hover:bg-rose-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 disabled:opacity-50"
          >
            {acting === 'cancel' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <X className="h-3.5 w-3.5" aria-hidden />}
            إلغاء الدعوة
          </button>
        : null}
        {onRefresh ?
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            data-testid="instructor-invitation-refresh"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black text-customBlue transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden />
            تحديث الحالة
          </button>
        : null}
      </div>
    </div>
  )
}
