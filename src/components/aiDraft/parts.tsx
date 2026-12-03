import type { ReactNode } from 'react'
import { Check, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export function SectionHeading({ icon: Icon, children, aside }: { icon?: LucideIcon; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-2 text-xs font-black text-deepBlue">
        {Icon ? <Icon size={15} className="flex-none text-customBlue" aria-hidden="true" /> : null}
        <span className="min-w-0">{children}</span>
      </span>
      {aside}
    </div>
  )
}

type ToggleRowProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  children: ReactNode
  className?: string
}

/**
 * A real checkbox (so labels, keyboard and screen readers behave exactly as before) drawn as a rounded row with a
 * round check. The input is visually hidden; the row shows the focus ring.
 */
export function ToggleRow({ checked, onChange, disabled = false, children, className }: ToggleRowProps) {
  return (
    <label
      className={cn(
        'flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-xs font-bold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-customBlue/50 motion-reduce:transition-none',
        checked ? 'border-customBlue/40 bg-customBlue/[0.06] text-deepBlue' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300',
        disabled && 'cursor-not-allowed opacity-60',
        className,
      )}
    >
      <input type="checkbox" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span
        aria-hidden="true"
        className={cn('grid h-5 w-5 flex-none place-items-center rounded-full border-2 transition-colors motion-reduce:transition-none', checked ? 'border-customBlue bg-customBlue text-white' : 'border-slate-300 bg-white text-transparent')}
      >
        <Check size={12} strokeWidth={3.5} />
      </span>
      <span className="min-w-0 flex-1 leading-relaxed">{children}</span>
    </label>
  )
}
