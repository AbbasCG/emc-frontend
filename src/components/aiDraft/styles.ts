import { cn } from '@/lib/utils'

/** One visual language for the whole dialog: white rounded surfaces on the modal's soft slate body. */
export const CARD = 'rounded-2xl border border-slate-200 bg-white p-4'

export const FOCUS_RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/50 focus-visible:ring-offset-1'

/** Quiet outline button used for every secondary action (toolbar, back, pick another image). */
export const BTN_SECONDARY = cn(
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-black text-slate-700 transition-colors hover:border-slate-400 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none sm:min-h-10',
  FOCUS_RING,
)

/** The one filled action of a row. */
export const BTN_PRIMARY = cn(
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-deepBlue px-6 text-sm font-black text-white transition-colors hover:bg-deepBlue/90 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none',
  FOCUS_RING,
)

/** The quiet «إلغاء». */
export const BTN_QUIET = cn(
  'inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none',
  FOCUS_RING,
)
