import { useId, useState } from 'react'
import { Loader2, Send } from 'lucide-react'
import { REJECTION_TEXT_MAX, REJECTION_TEXT_MIN } from '@/api/workshopRequestsApi'
import { cn } from '@/lib/utils'
import { BTN_PRIMARY, BTN_QUIET, FIELD, HINT, LABEL } from './flowUi'

/**
 * The final text the requester receives with the rejection decision. Prefilled with the internal reason (editable), because the
 * requester sees ONLY the decision and this text. `onSend` resolves to an error message to show, or null once it is sent.
 */
export function RejectionNoticeEditor({
  initialText,
  busy,
  failedError,
  onSend,
  onCancel,
}: {
  initialText: string
  busy: boolean
  /** The last delivery failure, shown above the retry. */
  failedError?: string | null
  onSend: (finalText: string) => Promise<string | null>
  onCancel: () => void
}) {
  const [value, setValue] = useState(initialText)
  const [error, setError] = useState<string | null>(null)
  const id = useId()
  const errId = useId()
  const noteId = useId()

  async function send() {
    const t = value.trim()
    if (t.length < REJECTION_TEXT_MIN) {
      setError('اكتب نص الرفض الذي سيصل إلى مقدم الطلب.')
      return
    }
    if (t.length > REJECTION_TEXT_MAX) {
      setError('نص الرفض طويل جدًا.')
      return
    }
    setError(null)
    const err = await onSend(t)
    if (err) setError(err)
  }

  return (
    <div className="space-y-3 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200" data-testid="rejection-notice-editor">
      <label htmlFor={id} className={LABEL}>نص الإبلاغ لمقدم الطلب</label>
      <p id={noteId} className={HINT}>يصل مقدم الطلب قرار الرفض وهذا النص فقط؛ لا يرى أسماء المراجعين ولا الملاحظات الداخلية.</p>
      <textarea
        id={id}
        rows={6}
        className={cn(FIELD, 'bg-white')}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={REJECTION_TEXT_MAX}
        aria-describedby={[noteId, error ? errId : ''].filter(Boolean).join(' ')}
        aria-invalid={Boolean(error) || undefined}
      />
      <p className="text-start text-[11px] font-semibold tabular-nums text-slate-400">
        {value.trim().length.toLocaleString('en-US')} / {REJECTION_TEXT_MAX.toLocaleString('en-US')}
      </p>
      {failedError && !error ?
        <p className="text-[12px] font-bold text-red-700" role="alert">تعذّر الإرسال السابق: {failedError}</p>
      : null}
      {error ? <p id={errId} className="text-[12px] font-bold text-red-700" role="alert">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void send()}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
          {failedError ? 'إعادة الإرسال' : 'إرسال'}
        </button>
        <button type="button" className={BTN_QUIET} disabled={busy} onClick={onCancel}>إلغاء</button>
      </div>
    </div>
  )
}
