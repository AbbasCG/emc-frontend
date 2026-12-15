import { useState } from 'react'
import { Eye, MailWarning, Send, ShieldAlert } from 'lucide-react'
import { SEND_REJECTION_FORBIDDEN, sendWorkshopRejectionNotice, type FlowRejection, type RejectionNotice } from '@/api/workshopRequestsApi'
import { cn } from '@/lib/utils'
import { formatFlowDateTime, REJECTION_SEND_READ_ONLY_NOTICE } from './flowFormat'
import { BTN_PRIMARY, FLOW_CARD, HINT, SECTION_TITLE, type RunFlowAction } from './flowUi'
import { RejectionNoticeEditor } from './RejectionNoticeEditor'

const NOTICE_TONE: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-800 ring-amber-200',
  sending: 'bg-sky-50 text-sky-800 ring-sky-200',
  sent: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  failed: 'bg-red-50 text-red-800 ring-red-200',
}
const NOTICE_FALLBACK_LABEL: Record<string, string> = {
  pending: 'بانتظار إبلاغ مقدم الطلب',
  sending: 'جارٍ الإرسال',
  sent: 'تم إبلاغ مقدم الطلب',
  failed: 'تعذّر الإرسال — أعد المحاولة',
}

export function NoticeChip({ notice }: { notice: RejectionNotice }) {
  if (!notice.status) return null
  return (
    <span className={cn('inline-flex rounded-lg px-2 py-0.5 text-[11px] font-black ring-1', NOTICE_TONE[notice.status])} data-testid="notice-chip">
      {notice.status_label ?? NOTICE_FALLBACK_LABEL[notice.status]}
    </span>
  )
}

/** What was sent, by whom and when — the requester's copy of the decision. */
export function SentNotice({ notice }: { notice: RejectionNotice }) {
  if (notice.status !== 'sent') return null
  return (
    <div className="space-y-1 rounded-2xl bg-emerald-50 px-4 py-3 ring-1 ring-emerald-200" data-testid="notice-sent">
      <p className="text-[12px] font-black text-emerald-800">
        أُرسل إلى مقدم الطلب{notice.sent_by ? ` بواسطة ${notice.sent_by.name}` : ''}
        {notice.sent_at ? <> — <time dateTime={notice.sent_at} className="tabular-nums">{formatFlowDateTime(notice.sent_at)}</time></> : null}
      </p>
      {notice.text ? <p className="whitespace-pre-wrap break-words text-[12px] font-semibold text-emerald-900">{notice.text}</p> : null}
    </div>
  )
}

/**
 * The rejected request, as the staff see it: the internal decision (who, where, when, why) and the requester notice's state. Only the
 * Quality & Governance manager and the active member he delegated (server flag `actions.can_send_rejection`) write the final text here
 * and send it; a failed delivery can be retried. A send the server refuses (403) closes the editor and leaves the panel read-only.
 */
export function RejectionPanel({
  requestId,
  rejection,
  canSend,
  busy,
  run,
}: {
  requestId: number
  rejection: FlowRejection
  canSend: boolean
  busy: boolean
  run: RunFlowAction
}) {
  const [editing, setEditing] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)
  // a refusal belongs to this request and this permission answer: a new request or a changed flag starts clean (reset during render)
  const refusalKey = `${requestId}:${canSend}`
  const [seenRefusalKey, setSeenRefusalKey] = useState(refusalKey)
  if (seenRefusalKey !== refusalKey) {
    setSeenRefusalKey(refusalKey)
    setRefused(null)
    setEditing(false)
  }
  const notice = rejection.notice
  const awaiting = notice.status === 'pending' || notice.status === 'failed'
  const sendable = canSend && refused === null && awaiting

  return (
    <section className={cn(FLOW_CARD, 'ring-red-200')} aria-labelledby="rejection-title" data-testid="rejection-panel">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
          <div className="min-w-0">
            <h2 id="rejection-title" className={SECTION_TITLE}>قرار الرفض (داخلي)</h2>
            {rejection.status_label ? <p className="text-[12px] font-bold text-red-700">{rejection.status_label}</p> : null}
          </div>
        </div>
        <NoticeChip notice={notice} />
      </div>

      <dl className="mt-4 grid grid-cols-1 gap-3 text-[12px] sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="font-black text-slate-500">المرحلة / الإدارة</dt>
          <dd className="break-words font-bold text-deepBlue">
            {rejection.step ? `المرحلة ${rejection.step}` : '—'}
            {rejection.department_label ? ` · ${rejection.department_label}` : ''}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="font-black text-slate-500">رفضه</dt>
          <dd className="break-words font-bold text-deepBlue">
            {rejection.rejected_by?.name ?? '—'}
            {rejection.rejected_at ? <> — <time dateTime={rejection.rejected_at} className="tabular-nums">{formatFlowDateTime(rejection.rejected_at)}</time></> : null}
          </dd>
        </div>
        <div className="min-w-0 sm:col-span-2">
          <dt className="font-black text-slate-500">السبب الأصلي</dt>
          <dd className="mt-1 whitespace-pre-wrap break-words rounded-xl bg-slate-50 px-3 py-2 font-semibold text-slate-700 ring-1 ring-slate-200" data-testid="rejection-reason">
            {rejection.reason || '—'}
          </dd>
        </div>
      </dl>

      <div className="mt-4 space-y-3">
        <SentNotice notice={notice} />
        {notice.status === 'failed' && notice.error && !editing ?
          <p className="flex items-start gap-2 text-[12px] font-bold text-red-700" role="alert">
            <MailWarning className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            تعذّر الإرسال: {notice.error}
          </p>
        : null}
        {notice.status === 'sending' ? <p className={HINT}>جارٍ إرسال القرار لمقدم الطلب…</p> : null}

        {refused ?
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-[12px] font-bold text-amber-800 ring-1 ring-amber-200" role="alert" data-testid="rejection-send-refused">
            {refused}
          </p>
        : !canSend && awaiting ?
          <p className="flex items-start gap-2 text-[12px] font-bold text-slate-600" data-testid="rejection-read-only">
            <Eye className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            {REJECTION_SEND_READ_ONLY_NOTICE}
          </p>
        : null}

        {sendable && !editing ?
          <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => setEditing(true)}>
            <Send className="h-4 w-4" aria-hidden="true" />
            {notice.status === 'failed' ? 'إعادة الإرسال إلى مقدم الطلب' : 'إرسال إلى مقدم الطلب'}
          </button>
        : null}

        {sendable && editing ?
          <RejectionNoticeEditor
            initialText={notice.text || rejection.reason || ''}
            busy={busy}
            failedError={notice.status === 'failed' ? notice.error : null}
            onCancel={() => setEditing(false)}
            onSend={async (finalText) => {
              const err = await run(() => sendWorkshopRejectionNotice(requestId, finalText))
              if (err && (err.status === 403 || err.code === SEND_REJECTION_FORBIDDEN)) {
                setEditing(false)
                setRefused(err.serverMessage ?? REJECTION_SEND_READ_ONLY_NOTICE)
                return null
              }
              if (!err) setEditing(false)
              return err ? err.message : null
            }}
          />
        : null}
      </div>
    </section>
  )
}
