import { useRef, useState } from 'react'
import { BadgeCheck, Loader2, MailCheck, UserPlus } from 'lucide-react'
import { promiseToast } from '@/lib/toast'
import ConfirmDialog from '@/components/feedback/ConfirmDialog'
import { CardShell, InfoRow } from '@/components/detailModal/detailModalUi'
import {
  AMBASSADOR_ACCOUNT_STATE_LABELS,
  AmbassadorActivationError,
  activateAmbassadorAccount,
  inviteAmbassadorAccount,
  linkAmbassadorAccount,
  fetchAmbassadorApplication,
  cancelAmbassadorInvitation,
  resendAmbassadorInvitation,
  sendAmbassadorVerification,
  type AmbassadorApplication,
  type AmbassadorEmailMatch,
  type AmbassadorMailState,
} from '@/api/ambassadorApplicationApi'
import { getApiErrorMessage } from '@/api/apiErrors'
import { adminRoleLabelAr } from '@/pages/super-admin/users/assignableRoles'
import { formatDateTime } from '@/utils/dateTime'

const BLOCKER_TEXT: Record<string, string> = {
  status_not_active: 'حالة السفير ليست «نشط»؛ غيّرها أولًا.',
  no_account: 'لا يوجد حساب مرتبط بعد («بانتظار ربط الحساب»).',
  account_inactive: 'الحساب المرتبط غير نشط.',
  email_unverified: 'بريد الحساب المرتبط غير موثَّق؛ لا يُفعَّل حساب لم تتحقق ملكيته.',
  invitation_pending: 'أُنشئ الحساب بدعوة لم تكتمل؛ يُفعَّل الملف تلقائيًا عندما يعيّن صاحبه كلمة المرور.',
}

const EMAIL_KIND_TEXT: Record<string, string> = {
  pending_link: 'إشعار القبول وانتظار ربط الحساب',
  pending_activation: 'إشعار القبول بانتظار التفعيل',
  activated: 'رسالة تفعيل الملف',
  invitation: 'دعوة إكمال الحساب',
}

/** Why a verification message cannot be sent now, in the words the details screen uses. */
const VERIFICATION_REASON_TEXT: Record<string, string> = {
  ambassador_not_active: 'السفير غير نشط (متوقف أو لم يعد سفيرًا).',
  no_account: 'لا يوجد حساب مرتبط أو مطابق للبريد.',
  ambiguous_match: 'أكثر من حساب يطابق البريد؛ راجعها يدويًا.',
  invitation_pending: 'الحساب أُنشئ بدعوة لم تكتمل؛ يُوثَّق بريده عند إكمالها.',
  account_inactive: 'الحساب غير نشط أو محذوف.',
  already_verified: 'البريد موثَّق مسبقًا.',
  no_email: 'لا يوجد بريد للحساب.',
  forbidden_target: 'حساب مدير نظام: لا يرسل له غير المشرف الأعلى.',
  disabled: 'إرسال رسائل التوثيق متوقف من إعدادات البريد.',
  recently_sent: 'أُرسلت رسالة توثيق مؤخرًا؛ انتظر قليلًا قبل إرسال أخرى.',
  throttled: 'تجاوز حد الإرسال لهذا الحساب؛ حاول لاحقًا.',
}

const INVITATION_STATE_TEXT: Record<string, { text: string; tone: string }> = {
  open: { text: 'مفتوحة (لم تكتمل)', tone: 'text-amber-700' },
  expired: { text: 'انتهت صلاحية الرابط', tone: 'text-rose-700' },
  completed: { text: 'اكتملت', tone: 'text-emerald-700' },
  revoked: { text: 'استُبدلت برابط أحدث', tone: 'text-slate-600' },
}

/** The message's state straight from the email log: queued, sent, failed, or held back by the email settings. */
function emailStatusText(status: string | null): { text: string; tone: string } {
  if (status === 'sent' || status === 'delivered') return { text: 'أُرسلت', tone: 'text-emerald-700' }
  if (status === 'failed' || status === 'bounced') return { text: 'فشل الإرسال', tone: 'text-rose-700' }
  if (status === 'pending' || status === 'queued') return { text: 'في طابور الإرسال', tone: 'text-amber-700' }
  if (status) return { text: 'لم تُرسل (إعدادات البريد)', tone: 'text-slate-600' }

  return { text: 'لم تُرسل بعد', tone: 'text-slate-500' }
}

function MailLine({ mail, testId, prefix }: { mail: AmbassadorMailState; testId: string; prefix?: string }) {
  const s = emailStatusText(mail.status)

  return (
    <span data-testid={testId}>
      {prefix ? `${prefix} · ` : ''}
      <span className={`font-black ${s.tone}`}>{s.text}</span>
      {mail.error ? <span className="block text-[11px] font-semibold text-rose-600">{mail.error}</span> : null}
    </span>
  )
}

function accountLine(m: AmbassadorEmailMatch): string {
  return [
    m.name,
    m.email,
    m.role ? `الدور: ${adminRoleLabelAr(m.role)}` : null,
    m.email_verified ? 'بريده موثَّق' : 'بريده غير موثَّق',
    m.deleted ? 'محذوف' : m.is_active ? 'نشط' : 'غير نشط',
  ].filter(Boolean).join(' · ')
}

type Pending = 'activate' | 'invite' | 'verify' | 'resend' | 'cancel' | null

/**
 * «تفعيل حساب السفير» in the ambassador details: the application's state, whether an account exists, its role and email verification, the
 * invitation or verification message and its state in the email log, and (for someone who holds `ambassadors.activate_account`) the
 * actions: create the account and send an invitation, send a verification message, link, activate.
 *
 * Every action goes through the server, which re-checks everything; the screen only shows what the server says is possible (`can_*`),
 * explains what will happen before it does, and never offers a second press while one is running.
 */
export default function AmbassadorActivationCard({ app, onUpdated }: { app: AmbassadorApplication; onUpdated: (updated: AmbassadorApplication) => void }) {
  const panel = app.activation ?? null
  const [confirming, setConfirming] = useState<Pending>(null)
  const [running, setRunning] = useState<Pending>(null)
  const [error, setError] = useState<string | null>(null)
  // accounts the server wants a person to REVIEW after refusing to create a new one
  const [reviewAccounts, setReviewAccounts] = useState<AmbassadorEmailMatch[]>([])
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
  const inv = panel.invitation
  const ver = panel.verification
  const matches = account ? [] : panel.email_matches
  const savingAny = running !== null

  /** One guarded action: the server decides, the screen shows its answer and then reads the record again. */
  async function perform<T>(kind: Exclude<Pending, null>, action: () => Promise<T>, messages: { loading: string; success: string | ((data: T) => string); error: string }, after?: () => void) {
    if (busy.current) return
    busy.current = true
    setConfirming(null)
    setRunning(kind)
    setError(null)
    setReviewAccounts([])
    try {
      await promiseToast(action(), messages)
      after?.()
      try {
        onUpdated(await fetchAmbassadorApplication(app.id))
      } catch {
        // the action itself succeeded: only the refresh failed
        setError('تمت العملية، لكن تعذّر تحديث البيانات المعروضة. أعد فتح النافذة.')
      }
    } catch (e) {
      if (e instanceof AmbassadorActivationError) {
        setError(e.message)
        setReviewAccounts(e.accounts)
      } else {
        setError(getApiErrorMessage(e))
      }
    } finally {
      busy.current = false
      setRunning(null)
    }
  }

  async function run() {
    await perform(
      'activate',
      () => activateAmbassadorAccount(app.id, replacing, replacing ? (account?.role ?? null) : null, needsOwnership && ownershipChecked),
      { loading: 'جاري تفعيل حساب السفير...', success: 'تم تفعيل حساب السفير', error: 'تعذّر تفعيل حساب السفير.' },
      () => setOwnershipChecked(false),   // a confirmation covers ONE attempt, never the next one
    )
    setOwnershipChecked(false)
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

  const primaryBtn =
    'inline-flex items-center gap-2 rounded-xl bg-customBlue px-4 py-2.5 text-[12px] font-black text-white transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-40'
  const ghostBtn =
    'inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-[12px] font-black text-deepBlue transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40'
  const spinner = (k: Pending) => (running === k ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null)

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
          {inv ?
            <InfoRow
              label="الدعوة"
              value={
                <span data-testid="ambassador-invitation-state" data-state={inv.state}>
                  <span className={`font-black ${INVITATION_STATE_TEXT[inv.state]?.tone ?? ''}`}>{INVITATION_STATE_TEXT[inv.state]?.text ?? inv.state}</span>
                  {inv.created_by ? ` · أرسلها ${inv.created_by}` : ''}
                  {inv.created_at ? ` · ${formatDateTime(inv.created_at)}` : ''}
                  {inv.state === 'completed' && inv.used_at ? ` · اكتملت ${formatDateTime(inv.used_at)}` : ''}
                  {(inv.state === 'open' || inv.state === 'expired') && inv.expires_at ? ` · تنتهي ${formatDateTime(inv.expires_at)}` : ''}
                  <span className="block"><MailLine mail={inv.email} testId="ambassador-invitation-mail" prefix="الرسالة" /></span>
                </span>
              }
            />
          : null}
          {ver?.last ?
            <InfoRow
              label="رسالة توثيق البريد"
              value={
                <span data-testid="ambassador-verification-last">
                  <MailLine mail={ver.last} testId="ambassador-verification-mail" />
                  {ver.last.by ? ` · أرسلها ${ver.last.by}` : ''}
                  {ver.last.queued_at ? ` · ${formatDateTime(ver.last.queued_at)}` : ''}
                </span>
              }
            />
          : null}
          {panel.submitter ?
            <InfoRow
              label="قدّم الطلب من حساب"
              value={`${panel.submitter.name ?? `حساب رقم ${panel.submitter.id}`}${panel.submitter.verified_source ? '' : ' (مصدر غير موثوق)'}`}
            />
          : null}
          {state === 'activated' || state === 'pending_invitation' ? null : <InfoRow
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

        {/* An account already uses the application's email: shown for REVIEW; no new account is created. */}
        {matches.length > 0 || reviewAccounts.length > 0 ?
          <div data-testid="ambassador-email-matches" className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-[12px] leading-6 text-amber-900">
            <p className="font-black">يوجد حساب ببريد هذا الطلب مسبقًا، فلا يُنشأ حساب جديد.</p>
            <ul className="space-y-1.5 font-bold">
              {(matches.length > 0 ? matches : reviewAccounts).map((m) => (
                <li key={m.id} data-testid="ambassador-email-match">
                  {accountLine(m)}
                  {m.role && m.role !== 'student' && m.role !== 'ambassador' ? (
                    <span className="block text-[11px] font-semibold">تفعيل هذا الحساب سفيرًا سيستبدل دوره «{adminRoleLabelAr(m.role)}» وسيُطلب منك تأكيد ذلك.</span>
                  ) : null}
                </li>
              ))}
            </ul>
            <p className="font-semibold">
              راجع الحساب: إن كان لصاحب الطلب فتحقّق من ملكيته ثم اربطه أدناه (يلزم بريد موثَّق)، وإن كان بريده غير موثَّق فأرسل له رسالة توثيق أولًا.
              وإن تعدّدت الحسابات المطابقة فاربط الصحيح يدويًا.
            </p>
          </div>
        : null}

        {panel.can_invite ?
          <div data-testid="ambassador-invite-box" className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
            <p className="text-[12px] font-black text-deepBlue">لا يملك هذا السفير حسابًا</p>
            <p className="text-[11px] font-semibold leading-5 text-slate-500">
              يُنشأ له حساب بالدور «سفير» ببريد الطلب، ويبقى الدخول وملف السفير معلّقين حتى يكمل الدعوة بتعيين كلمة مرور. تصله رسالة عربية فيها رابط
              آمن يعمل مرة واحدة وينتهي، ولا نرسل كلمة مرور.
            </p>
            <div className="flex justify-end">
              <button type="button" data-testid="ambassador-invite-button" onClick={() => setConfirming('invite')} disabled={savingAny} className={primaryBtn}>
                {spinner('invite') ?? <UserPlus className="h-3.5 w-3.5" aria-hidden />}
                إنشاء حساب سفير وإرسال دعوة
              </button>
            </div>
          </div>
        : null}

        {inv?.can_resend ?
          <div data-testid="ambassador-resend-box" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5">
            <p className="text-[11px] font-semibold leading-5 text-slate-500">
              {inv.state === 'expired' ? 'انتهت صلاحية الرابط.' : 'لم تكتمل الدعوة بعد.'} يمكنك إرسال رابط جديد، ويتوقف الرابط السابق عن العمل.
            </p>
            <button type="button" data-testid="ambassador-resend-button" onClick={() => setConfirming('resend')} disabled={savingAny} className={ghostBtn}>
              {spinner('resend')}
              إرسال رابط جديد
            </button>
          </div>
        : null}

        {inv?.can_cancel ?
          <div data-testid="ambassador-cancel-box" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5">
            <p className="text-[11px] font-semibold leading-5 text-slate-500">
              لن تُكمل هذه الدعوة؟ يمكنك إلغاؤها لتحرير السجل (يُحذف الحساب إن لم يُستخدم قط).
            </p>
            <button type="button" data-testid="ambassador-cancel-button" onClick={() => setConfirming('cancel')} disabled={savingAny} className={ghostBtn}>
              {spinner('cancel')}
              إلغاء الدعوة
            </button>
          </div>
        : null}

        {ver ?
          <div data-testid="ambassador-verification-box" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5">
            <p className="text-[11px] font-semibold leading-5 text-slate-500">
              {ver.can_send ?
                'بريد الحساب غير موثَّق. إرسال رسالة التوثيق لا يغيّر الدور ولا يُفعّل ملف السفير؛ بعد التوثيق يُستكمل الربط أو التفعيل بقواعد الملكية نفسها.'
              : (ver.reason ? (VERIFICATION_REASON_TEXT[ver.reason] ?? ver.reason) : '')}
            </p>
            {ver.can_send ?
              <button type="button" data-testid="ambassador-verification-button" onClick={() => setConfirming('verify')} disabled={savingAny} className={ghostBtn}>
                {spinner('verify') ?? <MailCheck className="h-3.5 w-3.5" aria-hidden />}
                إرسال رسالة توثيق البريد
              </button>
            : null}
          </div>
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
                className={primaryBtn}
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
              onClick={() => setConfirming('activate')}
              disabled={savingAny || (needsOwnership && !ownershipChecked)}
              className={primaryBtn}
            >
              {spinner('activate')}
              تفعيل حساب السفير
            </button>
          </div>
        : null}
      </div>

      {confirming === 'activate' ?
        <ConfirmDialog
        open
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
        onCancel={() => setConfirming(null)}
      />
      : null}

      {confirming === 'invite' ?
        <ConfirmDialog
        open
        title="إنشاء حساب سفير وإرسال دعوة"
        description={`سيُنشأ حساب بالدور «سفير» ببريد الطلب (${app.email}). لا يستطيع صاحبه الدخول ولا يظهر ملفه حتى يفتح الرابط الذي سيصله ويعيّن كلمة مرور؛ عندها يُوثَّق بريده ويُفعَّل ملفه. تُرسل رسالة واحدة، والرابط يعمل مرة واحدة وينتهي. إن ظهر حساب بالبريد نفسه عند الإنشاء فلن يُنشأ شيء.`}
        confirmLabel="إنشاء الحساب وإرسال الدعوة"
        cancelLabel="إلغاء"
        variant="primary"
        onConfirm={() => void perform('invite', () => inviteAmbassadorAccount(app.id), { loading: 'جاري إنشاء الحساب وإرسال الدعوة...', success: (r) => (r.mailQueued ? 'أُنشئ الحساب وأُرسلت الدعوة' : 'أُنشئ الحساب لكن تعذّر إدراج رسالة الدعوة. أرسل رابطًا جديدًا.'), error: 'تعذّر إنشاء الحساب.' })}
        onCancel={() => setConfirming(null)}
      />
      : null}

      {confirming === 'resend' ?
        <ConfirmDialog
        open
        title="إرسال رابط دعوة جديد"
        description="يُرسل رابط جديد ويتوقف الرابط السابق عن العمل فورًا. لا يتغير شيء آخر."
        confirmLabel="إرسال الرابط الجديد"
        cancelLabel="إلغاء"
        variant="primary"
        onConfirm={() => void perform('resend', () => resendAmbassadorInvitation(app.id), { loading: 'جاري إرسال الرابط...', success: 'أُرسل رابط جديد', error: 'تعذّر إرسال الرابط.' })}
        onCancel={() => setConfirming(null)}
      />
      : null}

      {confirming === 'cancel' ?
        <ConfirmDialog
        open
        title="إلغاء الدعوة"
        description="يتوقف رابط الدعوة عن العمل فورًا ويُفكّ ارتباط السجل بالحساب. إن كان الحساب أُنشئ بهذه الدعوة ولم يُستخدم قط (غير موثَّق ولم يسجّل دخولًا) فيُحذف ويصبح البريد متاحًا من جديد. بعدها يمكنك إنشاء دعوة جديدة أو ربط حساب آخر."
        confirmLabel="إلغاء الدعوة"
        cancelLabel="تراجع"
        variant="danger"
        onConfirm={() => void perform('cancel', () => cancelAmbassadorInvitation(app.id), { loading: 'جاري إلغاء الدعوة...', success: 'أُلغيت الدعوة', error: 'تعذّر إلغاء الدعوة.' })}
        onCancel={() => setConfirming(null)}
      />
      : null}

      {confirming === 'verify' ?
        <ConfirmDialog
        open
        title="إرسال رسالة توثيق البريد"
        description={`تُرسل رسالة توثيق إلى ${account?.email ?? app.email}. لا يتغير دور الحساب ولا يُفعَّل ملف السفير بإرسالها.`}
        confirmLabel="إرسال رسالة التوثيق"
        cancelLabel="إلغاء"
        variant="primary"
        onConfirm={() => void perform('verify', () => sendAmbassadorVerification(app.id), { loading: 'جاري إرسال رسالة التوثيق...', success: 'أُرسلت رسالة التوثيق', error: 'تعذّر إرسال رسالة التوثيق.' })}
        onCancel={() => setConfirming(null)}
      />
      : null}
    </CardShell>
  )
}
