import { Lock } from 'lucide-react'
import type { DelegationSource } from '@/api/departmentDelegationApi'
import { formatDate } from '@/utils/dateTime'
import { cn } from '@/lib/utils'

/**
 * Where a member's permission comes from, one chip per server-reported source. The text is always the server's `label_ar`
 * («من الإدارة المركزية»، «من إدارة أخرى» …); a read-only source carries a lock so the manager sees at a glance that this
 * page cannot change it.
 */

const TONE: Record<string, string> = {
  this_department: 'border-brand-200 bg-brand-50 text-brand-700',
  other_department: 'border-dashed border-brand-300 bg-white text-brand-700',
  central_grant: 'border-slate-200 bg-slate-50 text-slate-700',
  role_default: 'border-slate-200 bg-slate-50 text-slate-700',
  central_deny: 'border-red-200 bg-red-50 text-red-800',
  legacy_delegation: 'border-amber-200 bg-amber-50 text-amber-800',
}

function describe(source: DelegationSource): string {
  const parts: string[] = [source.label_ar]
  if (source.department?.name_ar) parts.push(`الإدارة: ${source.department.name_ar}`)
  if (source.granted_by?.name) parts.push(`بواسطة: ${source.granted_by.name}`)
  if (source.granted_at) parts.push(`التاريخ: ${formatDate(source.granted_at)}`)
  if (source.live === false) parts.push('موقوف')
  if (source.read_only) parts.push('للعرض فقط')
  return parts.join(' · ')
}

export default function DelegationSourceChips({ sources }: { sources: DelegationSource[] }) {
  if (sources.length === 0) return null

  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="مصادر الصلاحية">
      {sources.map((s, i) => {
        const showDept = s.department?.name_ar && !s.label_ar.includes(s.department.name_ar)
        return (
          <li
            key={`${s.type}-${s.department?.id ?? 'x'}-${i}`}
            title={describe(s)}
            data-source-type={s.type}
            className={cn(
              'inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold leading-5',
              TONE[s.type] ?? 'border-slate-200 bg-white text-slate-700',
              s.live === false && 'opacity-70 line-through decoration-1',
            )}
          >
            {s.read_only ? <Lock className="h-3 w-3 shrink-0" aria-hidden /> : null}
            <span className="min-w-0 break-words">
              {s.label_ar}
              {showDept ? ` · ${s.department!.name_ar}` : ''}
            </span>
            {s.read_only ? <span className="sr-only">(للعرض فقط)</span> : null}
          </li>
        )
      })}
    </ul>
  )
}
