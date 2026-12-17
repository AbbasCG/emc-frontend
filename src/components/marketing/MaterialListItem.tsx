import { CalendarDays, ChevronLeft, Copy, ImageIcon } from 'lucide-react'
import type { MaterialItem, MaterialLink } from '@/api/marketingMaterialsApi'
import { PlatformName } from '@/components/marketingContent/ContentBits'
import { copyText } from '@/components/operations/formAdmin/shareUrl'
import { errorToast, successToast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import { LINK_UNAVAILABLE_LABEL, materialDateLabel, registrationTone, TYPE_LABEL } from './materialFormat'

export type MaterialsView = 'grid' | 'list'

type Props = {
  item: MaterialItem
  onOpen: (item: MaterialItem) => void
  /** «شبكة»: a card in a grid (the links under the title); «قائمة»: one row (the links beside it from md up). */
  view?: MaterialsView
}

/** The platform links already created for the item (the list answer carries them; the detail keeps the row in step). */
const createdLinks = (item: MaterialItem): MaterialLink[] => item.links.filter((l) => (l.exists ?? Boolean(l.code)) && Boolean(l.url))

function LinkLine({ link }: { link: MaterialLink }) {
  const active = link.active !== false
  const url = link.url as string
  const copy = async () => {
    if (await copyText(url)) successToast(`تم نسخ رابط ${link.platform_label}`)
    else errorToast('تعذّر النسخ. انسخ الرابط يدويًا.')
  }

  return (
    <li className="min-w-0" data-testid={`material-card-link-${link.platform}`}>
      <div className="flex min-h-8 items-center gap-2">
        <PlatformName platform={link.platform} label={link.platform_label} className="min-w-0 flex-1 truncate text-[12px] font-black text-deepBlue" />
        <span
          className={cn(
            'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-black ring-1',
            active ? 'bg-success/10 text-success ring-success/30' : 'bg-ink-50 text-ink-500 ring-ink-200',
          )}
        >
          {active ? 'مفعّل' : 'موقوف'}
        </span>
        {active && (
          // Above the card's stretched «open» button (z-10), so it copies without opening the item.
          <button
            type="button"
            onClick={() => void copy()}
            aria-label={`نسخ رابط ${link.platform_label}`}
            className="relative z-10 inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[12px] font-black text-brand-700 ring-1 ring-ink-200 hover:bg-brand-50 emc-focus-ring"
          >
            <Copy size={14} strokeWidth={1.8} aria-hidden="true" />
            نسخ الرابط
          </button>
        )}
      </div>
      {/* One line, cut visually; the full address is in the tooltip (above the stretched button) and is what the button copies. */}
      <p dir="ltr" title={url} className={cn('relative z-10 truncate text-left font-latin text-[11px] font-semibold', active ? 'text-ink-500' : 'text-ink-400 line-through')}>
        {url}
      </p>
    </li>
  )
}

function Links({ item }: { item: MaterialItem }) {
  const links = createdLinks(item)
  if (!item.can_have_links && links.length === 0) return <p className="text-[11px] font-bold text-ink-400">{LINK_UNAVAILABLE_LABEL}</p>
  if (links.length === 0) return <p className="text-[11px] font-bold text-ink-400">لا روابط تسجيل للمنصات بعد</p>

  return (
    <ul aria-label={`روابط التسجيل: ${item.title}`} className="space-y-2">
      {links.map((l) => <LinkLine key={l.platform} link={l} />)}
    </ul>
  )
}

/**
 * One item of «مواد النشر والروابط»: thumbnail, type, registration state, title, approved date, and the registration links already
 * made for it (platform, «مفعّل» / «موقوف», «نسخ الرابط» for an active one). The title's button stretches over the card and opens the
 * detail; the copy buttons sit above it and never open it.
 */
export default function MaterialListItem({ item, onOpen, view = 'grid' }: Props) {
  const typeLabel = TYPE_LABEL[item.type] ?? item.type_label
  const grid = view === 'grid'

  return (
    <li
      className={cn(
        'group relative min-w-0 rounded-2xl border border-slate-200 bg-white p-4 transition-colors hover:border-customBlue/40 has-[[data-open]:focus-visible]:outline has-[[data-open]:focus-visible]:outline-2 has-[[data-open]:focus-visible]:outline-offset-2 has-[[data-open]:focus-visible]:outline-customBlue',
        grid ? 'flex flex-col gap-3' : 'grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] md:items-start md:gap-6',
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-slate-100 text-slate-400">
          {item.image_url ?
            <img src={item.image_url} alt="" loading="lazy" className="size-full object-cover" />
          : <ImageIcon className="size-6" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex rounded-full bg-customBlue/10 px-2 py-0.5 text-[11px] font-black text-customBlue">{typeLabel}</span>
            <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-black ${registrationTone(item.registration?.state ?? 'none')}`}>
              {item.registration?.label || 'لا يوجد تسجيل عام'}
            </span>
          </div>
          <button
            type="button"
            data-open=""
            onClick={() => onOpen(item)}
            aria-label={`${typeLabel}: ${item.title}، فتح التفاصيل`}
            data-testid={`material-row-${item.key}`}
            className="mt-1 block w-full text-right text-sm font-black leading-snug text-deepBlue outline-none after:absolute after:inset-0 after:rounded-2xl after:content-['']"
          >
            <span className="line-clamp-2 break-words">{item.title}</span>
          </button>
          <p className="mt-1 flex items-center gap-1 text-[11px] font-bold text-slate-500">
            <CalendarDays className="size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0">{materialDateLabel(item.date)}</span>
          </p>
        </div>
        {!grid && <ChevronLeft className="mt-1 size-5 shrink-0 text-slate-300 transition-colors group-hover:text-customBlue md:hidden" aria-hidden />}
      </div>

      <div className={cn('min-w-0', grid ? 'border-t border-slate-100 pt-3' : 'border-t border-slate-100 pt-3 md:border-t-0 md:pt-0')}>
        <Links item={item} />
      </div>
    </li>
  )
}
