import { useState } from 'react'
import { Loader2, ShieldCheck } from 'lucide-react'
import { promiseToast } from '@/lib/toast'
import { CardShell, InfoRow } from '@/components/detailModal/detailModalUi'
import { AMBASSADOR_OWN_STATUSES, AMBASSADOR_OWN_STATUS_LABELS, type AmbassadorOwnStatus } from '@/api/ambassadorProfileApi'
import { updateAmbassadorOwnStatus, type AmbassadorApplication } from '@/api/ambassadorApplicationApi'
import { getApiErrorMessage } from '@/api/apiErrors'
import { AmbassadorStatusBadge } from '@/components/ambassador/AmbassadorStatusBadge'

const inputCls = 'w-full rounded-xl border border-detail-line bg-white px-3 text-[13px] font-bold text-deepBlue outline-none transition focus:border-customBlue focus:ring-2 focus:ring-customBlue/20 disabled:opacity-60'

/**
 * «حالة السفير» inside the ambassador details: the ambassador's OWN status (active / paused / no longer an ambassador), kept apart from
 * the application's status and from the account's sign-in. Rendered ONLY for a viewer the server says may change it
 * (`can_change_ambassador_status`, the `ambassadors.change_status` permission): the field and its save follow that permission, and
 * the server refuses the request from anyone else.
 */
export default function AmbassadorOwnStatusCard({ app, onUpdated }: { app: AmbassadorApplication; onUpdated: (updated: AmbassadorApplication) => void }) {
  const current = app.ambassador_status ?? null
  const [selected, setSelected] = useState<AmbassadorOwnStatus>(current ?? 'active')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Re-seed the control whenever the server hands back a different status (adjusting state when a prop changes).
  const [seen, setSeen] = useState(current)
  if (seen !== current) {
    setSeen(current)
    setSelected(current ?? 'active')
    setReason('')
  }

  if (!app.can_change_ambassador_status) return null

  const account = app.linked_account
  const accountText = account ? [account.name, account.email].filter(Boolean).join(' · ') || `حساب رقم ${account.id}` : 'غير مرتبط بحساب بعد'

  async function save() {
    if (saving || !current || selected === current) return
    setSaving(true)
    setError(null)
    try {
      const patch = await promiseToast(updateAmbassadorOwnStatus(app.id, selected, reason.trim() || undefined), {
        loading: 'جاري الحفظ...', success: 'تم تحديث حالة السفير', error: 'تعذّر تحديث حالة السفير.',
      })
      onUpdated({ ...app, ...patch })
      setReason('')
    } catch (e) {
      setError(getApiErrorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <CardShell title="حالة السفير" icon={ShieldCheck}>
      <div data-testid="ambassador-own-status-card" className="space-y-3">
        <div>
          <InfoRow label="رقم السفير" value={app.ambassador_number ? <span dir="ltr">{app.ambassador_number}</span> : null} />
          <InfoRow label="الحساب المرتبط" value={accountText} last />
        </div>

        {!current ? (
          <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-[12px] font-bold leading-6 text-slate-500">
            هذا الطلب ليس لسفير معتمد بعد. تظهر حالة السفير بعد اعتماد الطلب.
          </p>
        ) : (
          <>
            <div className="flex items-center gap-2 text-[12px] font-bold text-slate-500">
              الحالة الحالية: <AmbassadorStatusBadge status={current} />
            </div>

            <div>
              <label htmlFor="ambassador-own-status-select" className="mb-1.5 block text-[12px] font-black text-deepBlue">حالة السفير</label>
              <select
                id="ambassador-own-status-select"
                value={selected}
                disabled={saving}
                onChange={(e) => setSelected(e.target.value as AmbassadorOwnStatus)}
                dir="rtl"
                className={`${inputCls} h-11`}
              >
                {AMBASSADOR_OWN_STATUSES.map((s) => <option key={s} value={s}>{AMBASSADOR_OWN_STATUS_LABELS[s]}</option>)}
              </select>
            </div>

            <div>
              <label htmlFor="ambassador-own-status-reason" className="mb-1.5 block text-[12px] font-black text-deepBlue">السبب (اختياري)</label>
              <textarea
                id="ambassador-own-status-reason"
                value={reason}
                disabled={saving}
                onChange={(e) => setReason(e.target.value)}
                rows={2}
                placeholder="سبب تغيير حالة السفير، يُحفظ في سجل التدقيق..."
                className={`${inputCls} resize-none py-2.5 font-medium`}
              />
            </div>

            {error ? <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-[12px] font-bold text-rose-700">{error}</p> : null}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 flex-1 text-[11px] font-semibold leading-5 text-slate-500">
                حالة السفير منفصلة عن حالة الطلب وعن حالة الحساب؛ لا تغيّر دخول الحساب ولا أدواره. يُسجَّل كل تغيير في سجل التدقيق.
              </p>
              <button
                type="button"
                onClick={() => void save()}
                disabled={saving || selected === current}
                className="inline-flex items-center gap-2 rounded-xl bg-customBlue px-4 py-2.5 text-[12px] font-black text-white transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
                حفظ حالة السفير
              </button>
            </div>
          </>
        )}
      </div>
    </CardShell>
  )
}
