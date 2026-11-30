import { useRef, useState } from 'react'
import { BadgeCheck, Loader2 } from 'lucide-react'
import { promiseToast } from '@/lib/toast'
import ConfirmDialog from '@/components/feedback/ConfirmDialog'
import { CardShell, InfoRow } from '@/components/detailModal/detailModalUi'
import {
  AMBASSADOR_ACCOUNT_STATE_LABELS,
  AmbassadorActivationError,
  activateAmbassadorAccount,
  linkAmbassadorAccount,
  fetchAmbassadorApplication,
  type AmbassadorApplication,
} from '@/api/ambassadorApplicationApi'
import { getApiErrorMessage } from '@/api/apiErrors'
import { adminRoleLabelAr } from '@/pages/super-admin/users/assignableRoles'
import { formatDateTime } from '@/utils/dateTime'

const BLOCKER_TEXT: Record<string, string> = {
  status_not_active: 'حالة السفير ليست «نشط»؛ غيّرها أولًا.',
  no_account: 'لا يوجد حساب مرتبط بعد («بانتظار ربط الحساب»).',
  account_inactive: 'الحساب المرتبط غير نشط.',
  email_unverified: 'بريد الحساب المرتبط غير موثَّق؛ لا يُفعَّل حساب لم تتحقق ملكيته.',
}

const EMAIL_KIND_TEXT: Record<string, string> = {
  pending_link: 'إشعار القبول وانتظار ربط الحساب',
  pending_activation: 'إشعار القبول بانتظار التفعيل',
  activated: 'رسالة تفعيل الملف',
}

/** The message's state straight from the email log: queued, sent, failed, or held back by the email settings. */
function emailStatusText(status: string | null): { text: string; tone: string } {
  if (status === 'sent' || status === 'delivered') return { text: 'أُرسلت', tone: 'text-emerald-700' }
  if (status === 'failed' || status === 'bounced') return { text: 'فشل الإرسال', tone: 'text-rose-700' }
  if (status === 'pending' || status === 'queued') return { text: 'في طابور الإرسال', tone: 'text-amber-700' }
  if (status) return { text: 'لم تُرسل (إعدادات البريد)', tone: 'text-slate-600' }

  return { text: 'لم تُرسل بعد', tone: 'text-slate-500' }
}

/**
 * «تفعيل حساب السفير» in the ambassador details: the linked account with its role and email verification, what activation is waiting
 * for, the state of the acceptance message, and (for someone who holds `ambassadors.activate_account`) the action itself.
 *
 * The system stores ONE role per account, so activating an account REPLACES its role; for a learner (`student`) that is silent, for any
 * other role the person must confirm explicitly, and the server refuses without that confirmation. The panel arrives only for a viewer
 * the server allows (`activation`); the action is idempotent, so a second press changes nothing and sends nothing more.
 */
export default function AmbassadorActivationCard({ app, onUpdated }: { app: AmbassadorApplication; onUpdated: (updated: AmbassadorApplication) => void }) {
  const panel = app.activation ?? null
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // A synchronous guard: two quick presses in the same tick must still send ONE request (state updates are not instant).
  const busy = useRef(false)
  // An ownership the server could not prove needs the admin's explicit confirmation that THEY verified it.
  const [ownershipChecked, setOwnershipChecked] = useState(false)
  // «ربط الحساب»: the account the admin verified (its exact email), their attestation, and the request state.
  const [linkEmail, setLinkEmail] = useState('')
  const [linkChecked, setLinkChecked] = useState(false)
  const [linking, setLinking] = useState(false)
  const linkBusy = useRef(false)

  if (!panel) return null

  const account = panel.account
  const roleText = account?.role ? adminRoleLabelAr(account.role) : null
  const state = panel.state
  const mail = emailStatusText(panel.email.status)
  const replacing = panel.requires_role_confirmation
  const needsOwnership = panel.requires_ownership_confirmation && state !== 'activated'

  async function run() {
    if (busy.current) return
    busy.current = true
    setConfirming(false)
    setSaving(true)
    setError(null)
    try {
      await promiseToast(activateAmbassadorAccount(app.id, replacing, replacing ? (account?.role ?? null) : null, needsOwnership && ownershipChecked), {
        loading: 'جاري تفعيل حساب السفير...', success: (r) => (r.already ? 'الحساب مفعَّل من قبل؛ لم يتغير شيء' : 'تم تفعيل حساب السفير'), error: 'تعذّر تفعيل حساب السفير.',
      })
      try {
        onUpdated(await fetchAmbassadorApplication(app.id))
      } catch {
        // the activation itself succeeded: only the refresh failed
        setError('تم التفعيل، لكن تعذّر تحديث البيانات المعروضة. أعد فتح النافذة.')
      }
    } catch (e) {
      setError(e instanceof AmbassadorActivationError ? e.message : getApiErrorMessage(e))
    } finally {
      busy.current = false
      setSaving(false)
      setOwnershipChecked(false)   // a confirmation covers ONE attempt, never the next one
    }
  }

  async function link() {
    if (linkBusy.current || !linkChecked || !linkEmail.trim()) return
    linkBusy.current = true
    setLinking(true)
    setError(null)
    try {
      await promiseToast(linkAmbassadorAccount(app.id, { email: linkEmail }, true), {
        loading: 'جاري ربط الحساب...', success: (r) => (r.already ? 'الحساب مرتبط من قبل؛ لم يتغير شيء' : 'تم ربط الحساب'), error: 'تعذّر ربط الحساب.',
      })
      setLinkEmail('')
      try {
        onUpdated(await fetchAmbassadorApplication(app.id))
      } catch {
        setError('تم الربط، لكن تعذّر تحديث البيانات المعروضة. أعد فتح النافذة.')
      }
    } catch (e) {
      setError(e instanceof AmbassadorActivationError ? e.message : getApiErrorMessage(e))
    } finally {
      linkBusy.current = false
      setLinking(false)
      setLinkChecked(false)   // the attestation covers ONE attempt
    }
  }

  return (
    <CardShell title="تفعيل حساب السفير" icon={BadgeCheck}>
      <div data-testid="ambassador-activation-card" className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-[12px] font-bold text-slate-500">
          الحالة:
          <span
            data-testid="ambassador-account-state"
            data-state={state ?? ''}
            className={`inline-flex items-center rounded-full px-3 py-1 text-[12px] font-black ring-1 ring-inset ${
              state === 'activated' ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-amber-50 text-amber-800 ring-amber-200'
            }`}
          >
            {state ? AMBASSADOR_ACCOUNT_STATE_LABELS[state] : '—'}
          </span>
        </div>

        <div>
          <InfoRow
            label="الحساب المرتبط"
            value={account ? [account.name, account.email].filter(Boolean).join(' · ') || `حساب رقم ${account.id}` : 'غير مرتبط بحساب بعد'}
          />
          <InfoRow label="دور الحساب الحالي" value={roleText} />
          <InfoRow label="توثيق البريد" value={account ? (account.email_verified ? 'موثَّق' : 'غير موثَّق') : null} />
          {panel.submitter ?
            <InfoRow
              label="قدّم الطلب من حساب"
              value={`${panel.submitter.name ?? `حساب رقم ${panel.submitter.id}`}${panel.submitter.verified_source ? '' : ' (مصدر غير موثوق)'}`}
            />
          : null}
          {state === 'activated' ? null : <InfoRow
            label="ملكية الحساب"
            value={
              panel.ownership === 'proven' ? 'مثبتة: قُدِّم الطلب من داخل الحساب نفسه'
              : panel.ownership === 'unproven' ? 'غير مثبتة: لم يُقدَّم الطلب من داخل هذا الحساب (يلزم تحقق المشرف)'
              : null
            }
          />}
          {state === 'activated' ?
            <>
              <InfoRow label="فُعِّل بواسطة" value={[panel.activated_by, panel.activated_at ? formatDateTime(panel.activated_at) : null].filter(Boolean).join(' · ') || null} />
              <InfoRow label="الدور قبل التغيير وبعده" value={panel.role_before ? `${adminRoleLabelAr(panel.role_before)} ← سفير` : null} />
            </>
          : null}
          <InfoRow
            label="رسالة القبول"
            last
            value={
              <span data-testid="ambassador-email-state">
                {panel.email.kind ? `${EMAIL_KIND_TEXT[panel.email.kind] ?? panel.email.kind} · ` : ''}
                <span className={`font-black ${mail.tone}`}>{mail.text}</span>
                {panel.email.error ? <span className="block text-[11px] font-semibold text-rose-600">{panel.email.error}</span> : null}
              </span>
            }
          />
        </div>

        {state !== 'activated' && panel.blockers.length > 0 ?
          <ul className="space-y-1 rounded-xl bg-slate-50 px-3 py-2.5 text-[12px] font-bold leading-6 text-slate-600">
            {panel.blockers.map((b) => <li key={b}>{BLOCKER_TEXT[b] ?? b}</li>)}
          </ul>
        : null}

        {replacing && state !== 'activated' ?
          <p role="note" className="rounded-xl bg-amber-50 px-3 py-2.5 text-[12px] font-bold leading-6 text-amber-900">
            النظام يخزّن دورًا واحدًا لكل حساب. يحمل هذا الحساب الدور «{roleText}»، واستبداله بـ«سفير» يغيّر صلاحيات الحساب، ولذلك يلزم تأكيد صريح قبل التفعيل.
          </p>
        : null}

        {panel.can_link ?
          <div data-testid="ambassador-link-form" className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
            <p className="text-[12px] font-black text-deepBlue">ربط حساب بهذا السفير</p>
            <p className="text-[11px] font-semibold leading-5 text-slate-500">
              لا يُربط حساب لمجرد تطابق البريد. تحقّق أولًا أن مقدّم الطلب يملك الحساب، ثم أدخل بريد الحساب الكامل.
            </p>
            <label className="block text-[11px] font-bold text-slate-600">
              بريد الحساب
              <input
                type="email"
                dir="ltr"
                data-testid="ambassador-link-email"
                value={linkEmail}
                onChange={(e) => setLinkEmail(e.target.value)}
                disabled={linking}
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[13px] font-semibold text-deepBlue"
              />
            </label>
            <label className="flex items-start gap-2.5 text-[12px] font-bold leading-6 text-amber-900">
              <input
                type="checkbox"
                data-testid="ambassador-link-check"
                checked={linkChecked}
                onChange={(e) => setLinkChecked(e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0 accent-customBlue"
              />
              <span>تحقّقتُ من أن مقدّم الطلب يملك هذا الحساب، وأتحمّل مسؤولية الربط.</span>
            </label>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void link()}
                disabled={linking || !linkChecked || !linkEmail.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-customBlue px-4 py-2.5 text-[12px] font-black text-white transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {linking ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
                ربط الحساب
              </button>
            </div>
          </div>
        : null}

        {needsOwnership && panel.can_activate ?
          <label className="flex items-start gap-2.5 rounded-xl bg-amber-50 px-3 py-2.5 text-[12px] font-bold leading-6 text-amber-900">
            <input
              type="checkbox"
              data-testid="ambassador-ownership-check"
              checked={ownershipChecked}
              onChange={(e) => setOwnershipChecked(e.target.checked)}
              className="mt-1 h-4 w-4 shrink-0 accent-customBlue"
            />
            <span>تحقّقتُ من أن مقدّم الطلب يملك هذا الحساب (تواصلتُ معه عبر بريد الحساب أو تأكدتُ من هويته)، وأتحمّل مسؤولية التفعيل.</span>
          </label>
        : null}

        {error ? <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-[12px] font-bold text-rose-700">{error}</p> : null}

        {panel.can_activate ?
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={saving || (needsOwnership && !ownershipChecked)}
              className="inline-flex items-center gap-2 rounded-xl bg-customBlue px-4 py-2.5 text-[12px] font-black text-white transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
              تفعيل حساب السفير
            </button>
          </div>
        : null}
      </div>

      <ConfirmDialog
        open={confirming}
        title={replacing ? 'استبدال دور الحساب وتفعيله' : 'تفعيل حساب السفير'}
        description={
          replacing ?
            `النظام يخزّن دورًا واحدًا لكل حساب. سيُستبدل الدور «${roleText}» بـ«سفير» وتتغيّر صلاحيات الحساب. ثم يُفعَّل الملف وتُرسل رسالة التفعيل مرة واحدة.`
          : `سيصبح دور الحساب «سفير» ويُفعَّل الملف وتُرسل رسالة التفعيل مرة واحدة. سجلاته التعليمية (الدورات والشهادات والفواتير) تبقى كما هي.`
        }
        confirmLabel={replacing ? 'استبدال الدور وتفعيل الحساب' : 'تفعيل الحساب'}
        cancelLabel="إلغاء"
        variant={replacing ? 'danger' : 'primary'}
        onConfirm={() => void run()}
        onCancel={() => setConfirming(false)}
      />
    </CardShell>
  )
}
