import type React from 'react'
import { ClipboardList, Ticket as TicketIcon } from 'lucide-react'

// Small pieces shared by the ticket half and the task half of «مساحة العمل المكلّف بها», so both read as one page.
// Brand V2.2 tokens only (raw hex is lint-forbidden).

export function StatCard({
  label,
  value,
  icon,
  tone,
}: {
  label: string
  value: number
  icon: React.ReactNode
  tone: string
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone}`}>
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-2xl font-extrabold leading-none text-navy">{value}</p>
        <p className="mt-1 truncate text-[11px] text-muted-500">{label}</p>
      </div>
    </div>
  )
}

export function SectionTitle({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <h3 className="mb-3 flex items-center gap-2 text-xs font-bold text-navy">
      <span className="text-brand-500">{icon}</span>
      {children}
    </h3>
  )
}

export function InfoRow({ label, value }: { label: string; value?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2 text-xs">
      <dt className="shrink-0 text-muted-500">{label}</dt>
      <dd className="min-w-0 break-words text-left font-semibold text-navy">
        {value || <span className="font-normal text-slate-300">—</span>}
      </dd>
    </div>
  )
}

/** The «مهمة» / «تذكرة» badge. Shown only when the server says the list holds both kinds (a technology member). */
export function WorkspaceKindBadge({ kind, onDark = false }: { kind: 'task' | 'ticket'; onDark?: boolean }) {
  const isTicket = kind === 'ticket'
  const tone = onDark
    ? 'bg-white/15 text-white'
    : isTicket
      ? 'bg-navy/10 text-navy'
      : 'bg-brand-500/10 text-brand-600'

  return (
    <span
      data-testid="kind-badge"
      data-kind={kind}
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${tone}`}
    >
      {isTicket ? <TicketIcon className="h-3 w-3" aria-hidden="true" /> : <ClipboardList className="h-3 w-3" aria-hidden="true" />}
      {isTicket ? 'تذكرة' : 'مهمة'}
    </span>
  )
}
