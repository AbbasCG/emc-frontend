import { useEffect, useRef, useState } from 'react'
import { History, Loader2 } from 'lucide-react'
import type { DelegationFormerMember } from '@/api/departmentDelegationApi'
import { formatDate } from '@/utils/dateTime'

/**
 * «أعضاء سابقون لديهم تفويض» — people who left the department but still hold a grant made by it. The only action is revoke,
 * confirmed inline.
 */

type Props = {
  members: DelegationFormerMember[]
  busyKey: string | null
  errors: Record<string, string>
  onRevoke: (member: DelegationFormerMember, permissionKey: string, labelAr: string) => Promise<boolean>
}

function formerKey(memberId: number, permissionKey: string): string {
  return `former:${memberId}:${permissionKey}`
}

export default function FormerMembersSection({ members, busyKey, errors, onRevoke }: Props) {
  const [confirm, setConfirm] = useState<string | null>(null)
  const confirmRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (confirm) confirmRef.current?.focus()
  }, [confirm])

  if (members.length === 0) return null

  return (
    <section aria-labelledby="dmp-former-title" className="space-y-3">
      <div>
        <h2 id="dmp-former-title" className="flex items-center gap-2 text-base font-black text-navy">
          <History className="h-4 w-4 text-slate-400" aria-hidden />
          أعضاء سابقون لديهم تفويض
        </h2>
        <p className="mt-1 text-xs font-semibold leading-relaxed text-slate-500">
          غادروا الإدارة وما زالوا يحملون صلاحيات منحتها إدارتك. اسحبها إن لم تعد لازمة.
        </p>
      </div>

      <ul className="space-y-3">
        {members.map((m) => (
          <li key={m.id} data-former-member-id={m.id} className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-3">
            <p className="break-words text-sm font-black text-navy">{m.name}</p>
            <p dir="ltr" className="break-all text-right text-xs font-semibold text-slate-500">
              {m.email}
            </p>

            <ul className="mt-3 space-y-2">
              {m.permissions.map((p) => {
                const k = formerKey(m.id, p.key)
                const busy = busyKey === k
                const confirming = confirm === k
                return (
                  <li key={p.key} data-permission-key={p.key} className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="break-words text-xs font-bold text-navy">{p.label_ar}</p>
                        {p.granted_at ?
                          <p className="text-[11px] font-semibold text-slate-500">منذ {formatDate(p.granted_at)}</p>
                        : null}
                      </div>
                      {!confirming ?
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirm(k)}
                          aria-label={`سحب «${p.label_ar}» من ${m.name}`}
                          className="inline-flex min-h-[34px] items-center justify-center gap-1.5 self-start rounded-lg border border-red-200 bg-white px-3 text-xs font-bold text-red-700 transition hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-50 sm:self-auto"
                        >
                          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
                          سحب
                        </button>
                      : null}
                    </div>

                    {confirming ?
                      <div
                        role="group"
                        aria-label="تأكيد السحب"
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setConfirm(null)
                        }}
                        className="mt-2 space-y-2 rounded-lg border border-red-200 bg-red-50/70 px-3 py-2"
                      >
                        <p className="text-xs font-bold text-navy">سحب «{p.label_ar}» من {m.name}؟</p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            ref={confirmRef}
                            type="button"
                            onClick={() => {
                              setConfirm(null)
                              void onRevoke(m, p.key, p.label_ar)
                            }}
                            className="inline-flex min-h-[34px] items-center rounded-lg bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"
                          >
                            تأكيد السحب
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirm(null)}
                            className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue"
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    : null}

                    {errors[k] ?
                      <p role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-800">
                        {errors[k]}
                      </p>
                    : null}
                  </li>
                )
              })}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  )
}
