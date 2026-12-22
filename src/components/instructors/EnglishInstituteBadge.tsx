import { Languages } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * «المعهد الإنجليزي»: an icon AND text (never colour alone). `tone="dark"` for dark heroes.
 * Shown only from `is_english_instructor`, never from the free-text specialization.
 */
export default function EnglishInstituteBadge({
  tone = 'light',
  size = 'sm',
  label = 'المعهد الإنجليزي',
  className,
}: {
  tone?: 'light' | 'dark'
  size?: 'sm' | 'md'
  label?: string
  className?: string
}) {
  return (
    <span
      data-testid="english-institute-badge"
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full border font-black leading-none',
        size === 'md' ? 'px-3 py-1.5 text-[12px]' : 'px-2.5 py-1 text-[11px]',
        tone === 'dark'
          ? 'border-white/30 bg-white/15 text-white'
          : 'border-emerald-300 bg-emerald-50 text-emerald-900',
        className,
      )}
    >
      <Languages className={size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5'} aria-hidden />
      {label}
    </span>
  )
}
