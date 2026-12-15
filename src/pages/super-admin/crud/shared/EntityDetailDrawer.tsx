import { useMemo, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import { sizeFromWidthClass } from '@/components/ui/centeredDialogSize'

export type EntityDetailTab = {
  id: string
  labelAr: string
  content: ReactNode
}

export function EntityDetailSection(props: {
  title: string
  icon?: ReactNode
  children: ReactNode
  className?: string
}) {
  const { title, icon, children, className } = props
  return (
    <section
      dir="rtl"
      className={cn(
        'rounded-2xl border border-ink-100/80 bg-gradient-to-bl from-white via-white to-slate-50/90 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] ring-1 ring-white/90',
        className,
      )}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-ink-100/70 pb-2 rtl:flex-row-reverse">
        <h3 className="text-[12px] font-black uppercase tracking-wide text-deepBlue">{title}</h3>
        {icon ? <span className="text-muted-500">{icon}</span> : null}
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  )
}

export function EntityDetailField(props: {
  label: string
  value: ReactNode
  className?: string
}) {
  const { label, value, className } = props
  return (
    <div
      className={cn(
        'rounded-xl border border-ink-100/65 bg-white/95 px-3 py-2.5 text-right shadow-sm rtl:text-right',
        className,
      )}
    >
      <dt className="text-[10px] font-black uppercase tracking-wide text-muted-500">{label}</dt>
      <dd className="mt-1 text-[13px] font-semibold leading-snug text-deepBlue">{value}</dd>
    </div>
  )
}

type EntityDetailDrawerProps = {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  avatar?: ReactNode
  badges?: ReactNode
  /** When empty, body renders `fallback` or nothing */
  tabs?: EntityDetailTab[]
  /** Shown when tabs undefined or empty */
  children?: ReactNode
  footerSlot?: ReactNode
  widthClassName?: string
  defaultTabId?: string
  /** When false, body does not scroll — child handles layout (e.g. embedded form with sticky footer) */
  scrollBody?: boolean
}

/**
 * Large “view details” window — prefer over small CrudModal for read-only inspection. It used to slide in from the
 * screen edge; it now opens centered through the platform's one window shell (CenteredDialog). The API is unchanged:
 * `widthClassName` is mapped to the window's size, the avatar / badges / tabs sit in its sticky header.
 */
export function EntityDetailDrawer({
  open,
  onClose,
  title,
  subtitle,
  avatar,
  badges,
  tabs,
  children,
  footerSlot,
  widthClassName = 'max-w-full sm:max-w-4xl lg:max-w-5xl',
  defaultTabId,
  scrollBody = true,
}: EntityDetailDrawerProps) {
  const orderedTabs = tabs ?? []
  const [active, setActive] = useState(() => defaultTabId ?? orderedTabs[0]?.id ?? '')

  const activeContent = useMemo(() => {
    if (!orderedTabs.length) return children ?? null
    return orderedTabs.find((t) => t.id === active)?.content ?? orderedTabs[0]?.content ?? children
  }, [orderedTabs, active, children])

  // Reset to the default tab during render when the drawer opens or the entity behind
  // it changes — react.dev "adjusting state when a prop changes". The `active` initial
  // value above already covers the first pass, so `seenTarget` starts at the current
  // props and only later changes trigger a reset (same trigger set as the effect this
  // replaces, `tabs` compared by identity exactly as its dep array did).
  const [seenTarget, setSeenTarget] = useState({ open, title, defaultTabId, tabs })
  if (
    seenTarget.open !== open ||
    seenTarget.title !== title ||
    seenTarget.defaultTabId !== defaultTabId ||
    seenTarget.tabs !== tabs
  ) {
    setSeenTarget({ open, title, defaultTabId, tabs })
    if (open) {
      const list = tabs ?? []
      setActive(defaultTabId ?? list[0]?.id ?? '')
    }
  }

  return (
    <CenteredDialog
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      leading={avatar}
      size={sizeFromWidthClass(widthClassName, 'xl')}
      closeLabel="إغلاق اللوحة"
      scrollBody={scrollBody}
      scrollResetKey={active}
      headerExtra={
        badges || orderedTabs.length > 1 ?
          <>
            {badges ? <div className="flex flex-wrap justify-end gap-2">{badges}</div> : null}
            {orderedTabs.length > 1 ?
              <div className={cn('flex flex-wrap gap-1 rounded-2xl border border-ink-100/80 bg-slate-50/80 p-1', badges ? 'mt-3' : null)}>
                {orderedTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActive(t.id)}
                    aria-pressed={active === t.id}
                    className={cn(
                      'rounded-xl px-3 py-2 text-[11px] font-black transition',
                      active === t.id ?
                        'bg-white text-deepBlue shadow-sm ring-1 ring-ink-100'
                      : 'text-muted-600 hover:text-deepBlue',
                    )}
                  >
                    {t.labelAr}
                  </button>
                ))}
              </div>
            : null}
          </>
        : null
      }
      footer={footerSlot ? <div className="text-right">{footerSlot}</div> : undefined}
      bodyClassName={cn('bg-white text-right', scrollBody ? null : 'py-3')}
    >
      {activeContent}
    </CenteredDialog>
  )
}
