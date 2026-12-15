import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { AlertTriangle, Info, Loader2, RotateCcw, ShieldCheck } from 'lucide-react'
import type { DelegationMember, DelegationMemberPermission } from '@/api/departmentDelegationApi'
import DelegationSourceChips from '@/components/department/DelegationSourceChips'
import { cn } from '@/lib/utils'

/**
 * One active member of the department and the department's catalog permissions for them.
 *
 * The switch is enabled only where the SERVER says this manager may act (`can_grant` when off, `can_revoke` when on) and never on
 * a protected account. Every change passes through an inline confirmation (no window.confirm); the row is then replaced by the
 * row the server returns — there is no optimistic state.
 */

export type PermissionAction = { kind: 'grant' | 'revoke'; regrant?: boolean }

type Props = {
  member: DelegationMember
  /** `${memberId}:${permissionKey}` of the request in flight, if any. */
  busyKey: string | null
  /** Server messages from the last failed action, keyed `${memberId}:${permissionKey}`. */
  errors: Record<string, string>
  onGrant: (member: DelegationMember, permission: DelegationMemberPermission, reason: string) => Promise<boolean>
  onRevoke: (member: DelegationMember, permission: DelegationMemberPermission) => Promise<boolean>
}

function actionKey(memberId: number, permissionKey: string): string {
  return `${memberId}:${permissionKey}`
}

function domId(memberId: number, permissionKey: string): string {
  return `dmp-${memberId}-${permissionKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return parts.slice(0, 2).map((p) => p.charAt(0)).join('') || '؟'
}

function MemberAvatar({ name, url }: { name: string; url: string | null }) {
  const [broken, setBroken] = useState(false)
  if (url && !broken) {
    return (
      <img
        src={url}
        alt=""
        loading="lazy"
        onError={() => setBroken(true)}
        className="h-11 w-11 shrink-0 rounded-full border border-slate-200 object-cover"
      />
    )
  }
  return (
    <span
      aria-hidden
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-black text-brand-700"
    >
      {initials(name)}
    </span>
  )
}

function canAct(member: DelegationMember, p: DelegationMemberPermission): boolean {
  if (member.is_protected) return false
  return p.granted ? p.can_revoke : p.can_grant
}

function PermissionSwitch({
  id,
  checked,
  disabled,
  busy,
  label,
  describedBy,
  onToggle,
}: {
  id: string
  checked: boolean
  disabled: boolean
  busy: boolean
  label: string
  describedBy?: string
  onToggle: () => void
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={describedBy}
      aria-busy={busy || undefined}
      disabled={disabled || busy}
      onClick={onToggle}
      className={cn(
        'relative flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue focus-visible:ring-offset-2',
        checked ? 'justify-end bg-customBlue' : 'justify-start bg-slate-300',
        (disabled || busy) && 'cursor-not-allowed opacity-50',
      )}
    >
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white shadow-sm">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-500" aria-hidden /> : null}
      </span>
    </button>
  )
}

export default function MemberPermissionCard({ member, busyKey, errors, onGrant, onRevoke }: Props) {
  const [confirm, setConfirm] = useState<{ key: string; action: PermissionAction } | null>(null)
  const [reason, setReason] = useState('')
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (confirm) confirmButtonRef.current?.focus()
  }, [confirm])

  const grantedCount = member.permissions.filter((p) => p.granted).length

  const open = (p: DelegationMemberPermission, action: PermissionAction) => {
    setReason('')
    setConfirm({ key: p.key, action })
  }

  const close = (p: DelegationMemberPermission) => {
    setConfirm(null)
    setReason('')
    // Keyboard users land back on the control they started from.
    requestAnimationFrame(() => document.getElementById(domId(member.id, p.key))?.focus())
  }

  const submit = async (p: DelegationMemberPermission, action: PermissionAction) => {
    setConfirm(null)
    if (action.kind === 'grant') await onGrant(member, p, reason)
    else await onRevoke(member, p)
    setReason('')
  }

  const onConfirmKeyDown = (e: KeyboardEvent<HTMLDivElement>, p: DelegationMemberPermission) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      close(p)
    }
  }

  return (
    <article
      data-member-id={member.id}
      aria-labelledby={`dmp-member-${member.id}`}
      className="rounded-2xl border border-slate-200 bg-white shadow-emc-xs"
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3">
        <MemberAvatar name={member.name} url={member.avatar_url} />
        <div className="min-w-0 flex-1">
          <h3 id={`dmp-member-${member.id}`} className="break-words text-[15px] font-black text-navy">
            {member.name}
          </h3>
          <p dir="ltr" className="break-all text-right text-xs font-semibold text-slate-500">
            {member.email}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {member.is_protected ?
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
              حساب محمي — للعرض فقط
            </span>
          : null}
          {member.permissions.length > 0 ?
            <span className="rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-bold text-brand-700">
              {grantedCount} من {member.permissions.length} مفعّلة
            </span>
          : null}
        </div>
      </header>

      {member.permissions.length === 0 ?
        <p className="px-4 py-4 text-xs font-semibold text-slate-500">لا توجد صلاحيات من قائمة الإدارة لهذا العضو.</p>
      : <ul className="divide-y divide-slate-100">
          {member.permissions.map((p) => {
            const k = actionKey(member.id, p.key)
            const busy = busyKey === k
            const actionable = canAct(member, p)
            const stopped = p.department_grant !== null && !p.department_grant.live
            const canRegrant = stopped && p.can_grant && !member.is_protected
            const pending = confirm?.key === p.key ? confirm.action : null
            const error = errors[k]
            const descId = `${domId(member.id, p.key)}-desc`

            return (
              <li key={p.key} data-permission-key={p.key} className="px-4 py-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="break-words text-sm font-bold text-navy">{p.label_ar}</p>
                    {p.description_ar ?
                      <p id={descId} className="break-words text-xs font-medium leading-relaxed text-slate-500">
                        {p.description_ar}
                      </p>
                    : null}
                    <DelegationSourceChips sources={p.sources} />

                    {stopped ?
                      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden />
                        <span className="min-w-0 flex-1 text-xs font-bold text-amber-900">
                          {p.department_grant?.status_ar || 'التفويض من إدارتك موقوف حاليًا.'}
                        </span>
                        {canRegrant ?
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => open(p, { kind: 'grant', regrant: true })}
                            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 text-xs font-bold text-amber-900 transition hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                            إعادة المنح
                          </button>
                        : null}
                      </div>
                    : null}

                    {!actionable && p.blocked_reason_ar ?
                      <p className="flex items-start gap-1.5 text-xs font-semibold leading-relaxed text-slate-600">
                        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                        <span className="min-w-0">{p.blocked_reason_ar}</span>
                      </p>
                    : null}

                    {error ?
                      <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-800">
                        {error}
                      </p>
                    : null}
                  </div>

                  <div className="flex shrink-0 items-center gap-2 self-end sm:self-start">
                    <span className={cn('text-xs font-bold', p.granted ? 'text-customBlue' : 'text-slate-500')}>
                      {p.granted ? 'مفعّلة' : 'غير مفعّلة'}
                    </span>
                    <PermissionSwitch
                      id={domId(member.id, p.key)}
                      checked={p.granted}
                      disabled={!actionable || pending !== null}
                      busy={busy}
                      label={`${p.label_ar} — ${member.name}`}
                      describedBy={p.description_ar ? descId : undefined}
                      onToggle={() => open(p, { kind: p.granted ? 'revoke' : 'grant' })}
                    />
                  </div>
                </div>

                {pending ?
                  <div
                    role="group"
                    aria-label={pending.kind === 'grant' ? 'تأكيد المنح' : 'تأكيد السحب'}
                    onKeyDown={(e) => onConfirmKeyDown(e, p)}
                    className={cn(
                      'mt-3 space-y-3 rounded-xl border px-3 py-3',
                      pending.kind === 'grant' ? 'border-brand-200 bg-brand-50/60' : 'border-red-200 bg-red-50/70',
                    )}
                  >
                    <p className="text-xs font-bold leading-relaxed text-navy">
                      {pending.kind === 'grant' ?
                        `${pending.regrant ? 'إعادة منح' : 'منح'} «${p.label_ar}» لـ ${member.name}؟`
                      : `سحب «${p.label_ar}» من ${member.name}؟ يُسحب التفويض الممنوح من إدارتك فقط.`}
                    </p>

                    {pending.kind === 'grant' ?
                      <div className="space-y-1">
                        <label htmlFor={`${domId(member.id, p.key)}-reason`} className="block text-[11px] font-bold text-slate-600">
                          السبب (اختياري)
                        </label>
                        <input
                          id={`${domId(member.id, p.key)}-reason`}
                          type="text"
                          value={reason}
                          maxLength={500}
                          onChange={(e) => setReason(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              void submit(p, pending)
                            }
                          }}
                          placeholder="مثال: لتغطية مهام الفصل الحالي"
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-customBlue focus:ring-2 focus:ring-customBlue/20"
                        />
                      </div>
                    : null}

                    <div className="flex flex-wrap gap-2">
                      <button
                        ref={confirmButtonRef}
                        type="button"
                        onClick={() => void submit(p, pending)}
                        className={cn(
                          'inline-flex min-h-[36px] items-center rounded-lg px-4 text-xs font-bold text-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
                          pending.kind === 'grant' ?
                            'bg-customBlue hover:bg-brand-600 focus-visible:ring-customBlue'
                          : 'bg-red-600 hover:bg-red-700 focus-visible:ring-red-600',
                        )}
                      >
                        {pending.kind === 'grant' ? 'تأكيد المنح' : 'تأكيد السحب'}
                      </button>
                      <button
                        type="button"
                        onClick={() => close(p)}
                        className="inline-flex min-h-[36px] items-center rounded-lg border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue"
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>
                : null}
              </li>
            )
          })}
        </ul>
      }
    </article>
  )
}
