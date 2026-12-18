import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Check, ChevronDown, Loader2, Search } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * A filter drop-down for the planner and the overview: a button that opens a list of options, with a typed search inside when
 * `searchable` (long lists: campaigns, people). ARIA combobox pattern: the search field is the combobox, the list a listbox, the
 * highlighted option followed with `aria-activedescendant`. Arrow keys move, Enter picks, Escape closes and gives focus back to the
 * button. `onSearch` lets the caller also ask the server (debounced by the caller); the shown options are filtered here either way.
 * An option may render its own content (`render`, e.g. a platform badge + name) and a second line (`sub`, e.g. a campaign's date, so
 * two campaigns with the same title can be told apart). An option may be `disabled` (listed, read, not pickable), and the whole
 * picker may be `disabled` (e.g. while its list loads or a save runs).
 */

export interface FilterOption {
  value: string
  label: string
  /** A second, quieter line (e.g. the program date). */
  sub?: string
  /** Custom content in the list and on the button (the `label` is still what is searched and read). */
  render?: ReactNode
  /** Shown but not pickable (say why in `sub`, e.g. «(أنت) — لا يمكن الإسناد لنفسك»). */
  disabled?: boolean
}

const fold = (s: string) =>
  s
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // tashkeel and tatweel
    .replace(/[أإآ]/g, 'ا')
    .replace(/[ىئ]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ة/g, 'ه')
    .toLowerCase()
    .trim()

function filterOptions(options: FilterOption[], query: string): FilterOption[] {
  const q = fold(query)
  if (!q) return options

  return options.filter((o) => fold(`${o.label} ${o.sub ?? ''}`).includes(q))
}

export default function FilterSelect({
  label,
  value,
  options,
  onChange,
  allLabel,
  searchable = false,
  searchPlaceholder = 'اكتب للبحث…',
  onSearch,
  loading = false,
  disabled = false,
  className,
}: {
  label: string
  value: string | null
  options: FilterOption[]
  onChange: (value: string | null) => void
  /** The «everything» option at the top (e.g. «كل الحملات»). */
  allLabel: string
  searchable?: boolean
  searchPlaceholder?: string
  onSearch?: (query: string) => void
  loading?: boolean
  disabled?: boolean
  className?: string
}) {
  const uid = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)

  const all: FilterOption = useMemo(() => ({ value: '', label: allLabel }), [allLabel])
  const shown = useMemo(() => {
    const list = filterOptions(options, query)

    return query.trim() ? list : [all, ...list]
  }, [options, query, all])
  const selected = options.find((o) => o.value === value) ?? null
  // The highlighted row, kept inside the list when it shrinks (a server search answering with fewer options).
  const current = shown.length > 0 ? Math.min(active, shown.length - 1) : -1

  // Every way of closing forgets the typed search, here and at the caller (its server search).
  const dismiss = () => {
    setOpen(false)
    setQuery('')
    onSearch?.('')
  }
  const close = (focusButton = true) => {
    dismiss()
    if (focusButton) buttonRef.current?.focus()
  }
  const pick = (o: FilterOption) => {
    if (o.disabled) return
    onChange(o.value === '' ? null : o.value)
    close()
  }

  // Outside click closes (without stealing focus).
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) dismiss()
    }
    document.addEventListener('mousedown', onDown)

    return () => document.removeEventListener('mousedown', onDown)
    // `dismiss` only sets state and calls the latest onSearch; re-binding on every render is not needed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Keep the list on screen. Sideways: it opens under the button from its start edge (right in RTL) and is shifted back inside the
  // viewport when that would cross an edge (a filter in the left column of a phone grid). Up and down: when there is not enough room
  // below (a filter low on a phone screen) it opens above if there is more room there, and the list is capped to the room it has.
  // Measured on open, so it works in any column and at any scroll position.
  useLayoutEffect(() => {
    const el = popupRef.current
    const list = listRef.current
    const button = buttonRef.current
    if (!open || !el || !list || !button) return
    const margin = 8
    el.style.translate = ''
    el.style.top = ''
    el.style.bottom = ''
    el.style.marginBottom = ''
    list.style.maxHeight = ''

    const b = button.getBoundingClientRect()
    const below = window.innerHeight - b.bottom - margin
    const above = b.top - margin
    const r = el.getBoundingClientRect()
    const chrome = r.height - list.getBoundingClientRect().height
    let room = below
    if (r.height > below && above > below) {
      el.style.top = 'auto'
      el.style.bottom = '100%'
      el.style.marginBottom = '0.25rem'
      room = above
    }
    if (r.height > room && room - chrome > 0) list.style.maxHeight = `${Math.max(120, room - chrome)}px`

    const w = el.getBoundingClientRect()
    const dx = w.left < margin ? margin - w.left : w.right > window.innerWidth - margin ? window.innerWidth - margin - w.right : 0
    if (dx) el.style.translate = `${dx}px 0`
  }, [open])

  // Opening focuses the search (or the list) and highlights the current value.
  useEffect(() => {
    if (!open) return
    if (searchable) searchRef.current?.focus()
    else listRef.current?.focus()
  }, [open, searchable])

  useEffect(() => {
    if (!open) return
    document.getElementById(`${uid}-opt-${current}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [current, open, uid])

  const openList = () => {
    const i = [all, ...options].findIndex((o) => o.value === (value ?? ''))
    setActive(Math.max(0, i))
    setOpen(true)
  }

  const onKeys = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive(Math.min(shown.length - 1, current + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive(Math.max(0, current - 1))
    } else if (e.key === 'Home' && !searchable) {
      e.preventDefault()
      setActive(0)
    } else if (e.key === 'End' && !searchable) {
      e.preventDefault()
      setActive(shown.length - 1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const o = shown[current]
      if (o) pick(o)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      close()
    } else if (e.key === 'Tab') {
      dismiss()
    }
  }

  const listId = `${uid}-list`
  const activeId = current >= 0 ? `${uid}-opt-${current}` : undefined

  return (
    <div ref={rootRef} className={cn('relative grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-[12px] font-black text-ink-500', className)}>
      <span id={`${uid}-label`}>{label}</span>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${uid}-label ${uid}-value`}
        disabled={disabled}
        onClick={() => (open ? close() : openList())}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault()
            openList()
          }
        }}
        className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl border border-ink-200 bg-white px-3 text-start text-[13px] font-bold text-navy hover:border-ink-300 emc-focus-ring disabled:cursor-not-allowed disabled:bg-ink-50 disabled:text-ink-500"
      >
        <span id={`${uid}-value`} className="min-w-0 truncate">
          {selected ? (selected.render ?? selected.label) : value ? 'المختار' : allLabel}
        </span>
        <ChevronDown size={16} aria-hidden="true" className={cn('shrink-0 text-ink-400 transition', open && 'rotate-180')} />
      </button>

      {open && (
        <div
          ref={popupRef}
          className="absolute start-0 top-full z-30 mt-1 w-[max(100%,16rem)] max-w-[calc(100vw-1rem)] rounded-xl bg-white p-1.5 shadow-emc-md ring-1 ring-ink-200"
          data-testid="filter-select-popup"
        >
          {searchable && (
            <div className="relative mb-1.5">
              <Search size={15} aria-hidden="true" className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-ink-400" />
              <input
                ref={searchRef}
                type="search"
                role="combobox"
                aria-label={`بحث في ${label}`}
                aria-expanded="true"
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={activeId}
                value={query}
                placeholder={searchPlaceholder}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setActive(0)
                  onSearch?.(e.target.value)
                }}
                onKeyDown={onKeys}
                className="min-h-[38px] w-full rounded-lg border border-ink-200 bg-white ps-8 pe-2 text-[13px] font-bold text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200"
              />
            </div>
          )}
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={label}
            tabIndex={searchable ? -1 : 0}
            aria-activedescendant={searchable ? undefined : activeId}
            onKeyDown={searchable ? undefined : onKeys}
            className="max-h-[min(22rem,60dvh)] overflow-y-auto outline-none"
          >
            {shown.map((o, i) => {
              const on = (value ?? '') === o.value

              return (
                <li
                  key={o.value || '__all'}
                  id={`${uid}-opt-${i}`}
                  role="option"
                  aria-selected={on}
                  aria-disabled={o.disabled || undefined}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(o)}
                  onMouseEnter={() => setActive(i)}
                  className={cn(
                    'flex cursor-pointer items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-[13px] font-bold text-navy',
                    i === current && 'bg-brand-50',
                    o.disabled && 'cursor-not-allowed text-ink-500',
                  )}
                >
                  <span className="min-w-0">
                    <span className="block">{o.render ?? o.label}</span>
                    {o.sub && <span className="mt-0.5 block text-[11px] font-bold text-ink-400">{o.sub}</span>}
                  </span>
                  {on && <Check size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-brand-600" />}
                </li>
              )
            })}
            {shown.length === 0 && !loading && <li role="presentation" className="px-2.5 py-3 text-center text-[12px] font-bold text-ink-400">لا نتائج.</li>}
            {loading && (
              <li role="presentation" className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-[12px] font-bold text-ink-400">
                <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                جارٍ البحث…
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  )
}
