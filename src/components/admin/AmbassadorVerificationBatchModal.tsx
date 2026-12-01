import { useEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Loader2, MailCheck } from 'lucide-react'
import { CenteredModal } from '@/components/ui/CenteredModal'
import {
  AmbassadorActivationError,
  previewAmbassadorVerificationBatch,
  sendAmbassadorVerificationBatch,
  type VerificationBatchPreview,
  type VerificationBatchResult,
} from '@/api/ambassadorApplicationApi'
import { getApiErrorMessage } from '@/api/apiErrors'

/** One id for THIS dialog: pressing «إرسال» twice, or retrying after a lost answer, is the same request and sends nothing new. */
/** An axios failure is also an Error, but its message is English: only the server's own Arabic refusal is shown as is. */
function errorText(e: unknown): string {
  return e instanceof AmbassadorActivationError && e.message ? e.message : getApiErrorMessage(e)
}

function newRequestId(): string {
  const c = typeof crypto !== 'undefined' ? crypto : undefined
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  const bytes = new Uint8Array(16)
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes)
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)

  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

type View =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'preview'; data: VerificationBatchPreview }
  | { kind: 'sending'; data: VerificationBatchPreview }
  | { kind: 'done'; result: VerificationBatchResult }

/** Names listed under one reason, never an endless wall. */
const NAMES_SHOWN = 6

function groupByReason(items: { id: number; name: string | null; reason: string; label: string }[]) {
  const groups = new Map<string, { label: string; names: string[]; count: number }>()
  for (const it of items) {
    const g = groups.get(it.reason) ?? { label: it.label, names: [], count: 0 }
    g.count += 1
    if (it.name) g.names.push(it.name)
    groups.set(it.reason, g)
  }

  return [...groups.entries()].map(([reason, g]) => ({ reason, ...g }))
}

/**
 * «إرسال التوثيق للمحدّدين»: first shows HOW MANY of the selected records are eligible and how many are excluded, and why (nothing is sent
 * by looking), then sends only to the eligible ones. Sending changes no role and activates no profile. The server decides again at send
 * time, so what the person confirmed is a preview, not a promise; the answer says exactly what was sent.
 */
export default function AmbassadorVerificationBatchModal({ ids, onClose, onSent }: { ids: number[]; onClose: () => void; onSent: (sent: number) => void }) {
  const [view, setView] = useState<View>({ kind: 'loading' })
  const requestId = useRef<string>(newRequestId())
  const busy = useRef(false)
  // the selection the preview was made for: later changes to the page's selection must not change what this dialog sends
  const selection = useRef<number[]>(ids)

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const data = await previewAmbassadorVerificationBatch(selection.current)
        if (alive) setView({ kind: 'preview', data })
      } catch (e) {
        if (alive) setView({ kind: 'error', message: errorText(e) })
      }
    })()

    return () => {
      alive = false
    }
  }, [])

  async function send(data: VerificationBatchPreview) {
    if (busy.current || data.eligible === 0) return
    busy.current = true
    setView({ kind: 'sending', data })
    try {
      const result = await sendAmbassadorVerificationBatch(selection.current, requestId.current)
      setView({ kind: 'done', result })
      onSent(result.sent)
    } catch (e) {
      setView({ kind: 'error', message: errorText(e) })
    } finally {
      busy.current = false
    }
  }

  const sending = view.kind === 'sending'
  const data = view.kind === 'preview' || view.kind === 'sending' ? view.data : null

  return (
    <CenteredModal
      open
      onClose={onClose}
      title="إرسال التوثيق للمحدّدين"
      subtitle="رسالة توثيق البريد الإلكتروني للحسابات الموجودة ببريد غير موثَّق"
      size="md"
      busy={sending}
      testId="ambassador-verification-batch"
      footer={(requestClose) => (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={requestClose}
            disabled={sending}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-[13px] font-black text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
          >
            {view.kind === 'done' ? 'إغلاق' : 'إلغاء'}
          </button>
          {data ?
            <button
              type="button"
              data-testid="ambassador-batch-send"
              onClick={() => void send(data)}
              disabled={sending || data.eligible === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-customBlue px-4 py-2.5 text-[13px] font-black text-white transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <MailCheck className="h-4 w-4" aria-hidden />}
              إرسال التوثيق إلى {data.eligible}
            </button>
          : null}
        </div>
      )}
    >
      <div className="space-y-4 text-right" data-testid="ambassador-batch-body">
        {view.kind === 'loading' ?
          <div role="status" className="flex items-center justify-center gap-3 py-10 text-[13px] font-bold text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-customBlue" aria-hidden />
            جارٍ حساب المؤهلين للإرسال…
          </div>
        : view.kind === 'error' ?
          <p role="alert" data-testid="ambassador-batch-error" className="flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-3 text-[13px] font-bold leading-6 text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            {view.message}
          </p>
        : view.kind === 'done' ?
          <div data-testid="ambassador-batch-result" className="space-y-3">
            <p role="status" className="flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-3 text-[13px] font-black leading-6 text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {view.result.replayed ? 'هذا الطلب نُفّذ من قبل؛ لم يُرسل شيء جديد. ' : ''}أُرسلت {view.result.sent} رسالة توثيق، واستُبعد {view.result.excluded}.
            </p>
            {view.result.excluded > 0 ?
              <div className="space-y-2" data-testid="ambassador-batch-result-excluded">
                <p className="text-[12px] font-black text-deepBlue">المستبعدون عند الإرسال</p>
                <ul className="space-y-1 text-[12px] font-semibold text-slate-600">
                  {groupByReason(view.result.results.filter((r) => !r.sent).map((r) => ({ id: r.id, name: r.name, reason: r.reason ?? 'other', label: r.label ?? '' }))).map((g) => (
                    <li key={g.reason}>
                      <span className="font-black text-slate-700">{g.label || g.reason}</span> ({g.count})
                    </li>
                  ))}
                </ul>
              </div>
            : null}
          </div>
        : data ?
          <>
            <dl className="grid grid-cols-3 gap-2 text-center" data-testid="ambassador-batch-counts">
              <div className="rounded-xl bg-slate-50 px-2 py-3">
                <dt className="text-[11px] font-bold text-slate-500">المحدّدون</dt>
                <dd data-testid="ambassador-batch-total" className="text-xl font-black text-deepBlue">{data.total}</dd>
              </div>
              <div className="rounded-xl bg-emerald-50 px-2 py-3">
                <dt className="text-[11px] font-bold text-emerald-700">مؤهَّلون</dt>
                <dd data-testid="ambassador-batch-eligible" className="text-xl font-black text-emerald-800">{data.eligible}</dd>
              </div>
              <div className="rounded-xl bg-amber-50 px-2 py-3">
                <dt className="text-[11px] font-bold text-amber-700">مستبعَدون</dt>
                <dd data-testid="ambassador-batch-excluded" className="text-xl font-black text-amber-800">{data.excluded}</dd>
              </div>
            </dl>

            {data.excluded > 0 ?
              <div className="space-y-2.5" data-testid="ambassador-batch-reasons">
                <p className="text-[12px] font-black text-deepBlue">سبب الاستبعاد</p>
                <ul className="space-y-2">
                  {groupByReason(data.excludedItems).map((g) => (
                    <li key={g.reason} data-testid="ambassador-batch-reason" className="rounded-xl border border-slate-200 px-3 py-2.5">
                      <p className="text-[12px] font-black text-slate-700">{g.label || g.reason} <span className="font-bold text-slate-500">({g.count})</span></p>
                      {g.names.length > 0 ?
                        <p className="mt-0.5 text-[11px] font-semibold leading-5 text-slate-500">
                          {g.names.slice(0, NAMES_SHOWN).join('، ')}
                          {g.names.length > NAMES_SHOWN ? ` و${g.names.length - NAMES_SHOWN} آخرين` : ''}
                        </p>
                      : null}
                    </li>
                  ))}
                </ul>
              </div>
            : null}

            <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-[12px] font-semibold leading-6 text-slate-600">
              تُرسل رسالة التوثيق المعتمدة في المنصة (رابط موقَّع ينتهي) إلى المؤهَّلين فقط. لا يتغير دور أي حساب ولا يُفعَّل أي ملف سفير،
              ولا تتكرر الرسالة لمن أُرسلت له مؤخرًا أو عند إعادة الطلب نفسه.
              {data.eligible === 0 ? ' لا يوجد مؤهَّلون في هذا التحديد.' : ''}
            </p>
          </>
        : null}
      </div>
    </CenteredModal>
  )
}
