import { cn } from '@/lib/utils'
import type { FlowActionResult, WorkshopFlowError } from '@/api/workshopRequestsApi'

export const FOCUS = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/60 focus-visible:ring-offset-2'

/** One card language for the request page (white surface, soft navy shadow — same as the detail sections). */
export const FLOW_CARD = 'rounded-3xl border border-white/70 bg-white/90 p-5 shadow-sm ring-1 ring-slate-200/60 sm:p-6'

const BTN_BASE = cn(
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl px-5 text-[13px] font-black transition-colors disabled:cursor-not-allowed disabled:opacity-55 motion-reduce:transition-none',
  FOCUS,
)

export const BTN_APPROVE = cn(BTN_BASE, 'bg-emerald-600 text-white hover:bg-emerald-700')
export const BTN_REJECT = cn(BTN_BASE, 'bg-red-600 text-white hover:bg-red-700')
export const BTN_PRIMARY = cn(BTN_BASE, 'bg-deepBlue text-white hover:bg-deepBlue/90')
export const BTN_SECONDARY = cn(BTN_BASE, 'border border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50')
export const BTN_QUIET = cn(BTN_BASE, 'px-4 text-slate-600 hover:bg-slate-100')

export const FIELD = cn(
  'w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-[13px] font-semibold text-slate-700 placeholder:text-slate-400 focus:border-customBlue/60 focus:outline-none focus:ring-2 focus:ring-customBlue/20',
)

export const SECTION_TITLE = 'text-[15px] font-black text-deepBlue'
export const LABEL = 'block text-[13px] font-black text-deepBlue'
export const HINT = 'text-[12px] font-semibold text-slate-500'

/**
 * Runs one path action for a panel. The page owns it: it disables every action while one is in flight, applies the request the
 * server answered with, refetches and explains a 409 «already processed». It resolves to the error a panel should show inline,
 * or null when there is nothing left for the panel to say.
 */
export type RunFlowAction = (call: () => Promise<FlowActionResult>) => Promise<WorkshopFlowError | null>
