import CoverImage from '@/components/ui/CoverImage'
import { useId, useState, type SyntheticEvent } from 'react'
import { CalendarDays, ChevronLeft, Copy, ImageIcon } from 'lucide-react'
import type { MaterialItem, MaterialLink } from '@/api/marketingMaterialsApi'
import { PlatformMark } from '@/components/marketingContent/ContentBits'
import { copyText } from '@/components/operations/formAdmin/shareUrl'
import { errorToast, successToast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import { useScheduleNow } from '@/hooks/useScheduleNow'
import { LINK_UNAVAILABLE_LABEL, materialDateLabel, materialScheduleLabel, registrationTone, TYPE_LABEL } from './materialFormat'

export type MaterialsView = 'grid' | 'list'

type Props = {
  item: MaterialItem
  onOpen: (item: MaterialItem) => void
  /** «شبكة»: a card in a grid (the links under the title); «قائمة»: one row (the links beside it from md up). */
  view?: MaterialsView
  /** The page's schedule clock (one clock per page); default: the shared clock. */
  nowMs?: number
}

/** The platform links already created for the item (the list answer carries them; the detail keeps the row in step). */
const createdLinks = (item: MaterialItem): MaterialLink[] => item.links.filter((l) => (l.exists ?? Boolean(l.code)) && Boolean(l.url))

/** The preview's widest size (20rem) plus a margin: a chip closer than this to the screen's left edge opens its preview rightward. */
const PREVIEW_ROOM_PX = 336

/**
 * One created link as a small chip: logo, platform name, copy icon. A click copies the FULL registration address. From `sm` up the
 * address is previewed on hover or keyboard focus, opening toward the side with room; it is always the chip's accessible description,
 * and the card's detail window shows it in full (on a phone that window is the place to read it). A paused link keeps its chip, muted
 * with «موقوف»: it stays reachable by keyboard (`aria-disabled`, never `disabled`) and a click does nothing.
 */
function LinkChip({ link, describedBy }: { link: MaterialLink; describedBy: string }) {
  const active = link.active !== false
  const url = link.url as string
  const [toRight, setToRight] = useState(false)
  // measured when the preview is about to show: the chip's right edge minus the preview's width must stay on screen
  const place = (e: SyntheticEvent<HTMLElement>) => setToRight(e.currentTarget.getBoundingClientRect().right < PREVIEW_ROOM_PX)
  const copy = async () => {
    if (await copyText(url)) successToast(`تم نسخ رابط ${link.platform_label}`)
    else errorToast('تعذّر النسخ. انسخ الرابط يدويًا.')
  }

  if (!active) {
    return (
      <li className="relative z-10" title="الرابط موقوف، لا يمكن نسخه" data-testid={`material-card-link-${link.platform}`}>
        <button
          type="button"
          aria-disabled="true"
          onClick={(e) => e.preventDefault()}
          aria-label={`رابط التسجيل موقوف — ${link.platform_label}`}
          className="inline-flex min-h-9 cursor-not-allowed items-center gap-1.5 rounded-lg bg-ink-50 px-2.5 text-[12px] font-black text-ink-500 ring-1 ring-ink-100 emc-focus-ring"
        >
          <PlatformMark platform={link.platform} muted decorative className="size-4 rounded-[4px]" />
          {link.platform_label}
          <span className="rounded-full bg-white px-1.5 py-px text-[10px] font-black text-ink-500 ring-1 ring-ink-200">موقوف</span>
        </button>
      </li>
    )
  }

  return (
    // Above the card's stretched «open» button (z-10), so a click copies without opening the item; raised over the neighbouring
    // chips while its preview shows.
    <li className="group/chip relative z-10 hover:z-30 focus-within:z-30" data-testid={`material-card-link-${link.platform}`} onPointerEnter={place} onFocus={place}>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={`نسخ رابط التسجيل — ${link.platform_label}`}
        aria-describedby={describedBy}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white px-2.5 text-[12px] font-black text-deepBlue ring-1 ring-ink-200 transition-colors hover:bg-brand-50 hover:ring-brand-200 emc-focus-ring"
      >
        <PlatformMark platform={link.platform} decorative className="size-4 rounded-[4px]" />
        {link.platform_label}
        <Copy size={14} strokeWidth={1.8} className="text-ink-400 group-hover/chip:text-brand-700" aria-hidden="true" />
      </button>
      {/* Anchored by the chip's right edge (physical `right-0`: the address itself is `dir="ltr"`, so `start-0` would flip to the
          left) and opening toward the card's inside, never under the sidebar; a chip near the screen's left edge anchors by its left
          edge instead. Shown from `sm` only: on a phone the detail window shows the address. */}
      <span
        id={describedBy}
        role="tooltip"
        dir="ltr"
        data-side={toRight ? 'right' : 'left'}
        className={cn(
          'pointer-events-none invisible absolute top-full z-20 mt-1 w-max max-w-[min(20rem,80vw)] break-all rounded-lg bg-navy px-2 py-1 text-left font-latin text-[11px] font-semibold text-white opacity-0 shadow-emc-xs transition-opacity sm:group-focus-within/chip:visible sm:group-focus-within/chip:opacity-100 sm:group-hover/chip:visible sm:group-hover/chip:opacity-100',
          toRight ? 'left-0' : 'right-0',
        )}
      >
        {url}
      </span>
    </li>
  )
}

function Links({ item }: { item: MaterialItem }) {
  const uid = useId()
  const links = createdLinks(item)
  if (!item.can_have_links && links.length === 0) return <p className="text-[12px] font-bold text-ink-500">{LINK_UNAVAILABLE_LABEL}</p>
  if (links.length === 0) return <p className="text-[12px] font-bold text-ink-500">لا توجد روابط بعد</p>

  return (
    <ul aria-label={`روابط التسجيل: ${item.title}`} className="flex flex-wrap gap-1.5">
      {links.map((l) => <LinkChip key={l.platform} link={l} describedBy={`${uid}-${l.platform}`} />)}
    </ul>
  )
}

/**
 * One item of «مواد النشر والروابط»: thumbnail, type, registration state, title, approved date, and the registration links already
 * made for it as copy chips (a paused one muted with «موقوف»). The title's button stretches over the card and opens the
 * detail; the copy buttons sit above it and never open it.
 */
export default function MaterialListItem({ item, onOpen, view = 'grid', nowMs: pageNowMs }: Props) {
  const typeLabel = TYPE_LABEL[item.type] ?? item.type_label
  const grid = view === 'grid'
  const ownNowMs = useScheduleNow()
  const scheduleLabel = materialScheduleLabel(item, pageNowMs ?? ownNowMs)

  return (
    <li
      className={cn(
        'group relative min-w-0 rounded-2xl border border-slate-200 bg-white p-4 transition-colors hover:border-customBlue/40 has-[[data-open]:focus-visible]:outline has-[[data-open]:focus-visible]:outline-2 has-[[data-open]:focus-visible]:outline-offset-2 has-[[data-open]:focus-visible]:outline-customBlue',
        grid ? 'flex flex-col gap-3' : 'grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] md:items-start md:gap-6',
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        {item.image_url ?
          <CoverImage src={item.image_url} cardSrc={item.image_card_url} alt="" className="w-24 shrink-0 rounded-xl" />
        : <span className="grid aspect-video w-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-slate-100 text-slate-400">
            <ImageIcon className="size-6" aria-hidden />
          </span>}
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
            className="mt-1.5 block w-full text-right text-[15px] font-black leading-snug text-deepBlue outline-none after:absolute after:inset-0 after:rounded-2xl after:content-['']"
          >
            <span className="line-clamp-2 break-words">{item.title}</span>
          </button>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[12px] font-bold text-ink-600">
            <CalendarDays className="size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0">{materialDateLabel(item.date)}</span>
            {scheduleLabel ? <span data-testid="material-schedule-status" className="shrink-0 text-ink-500">· {scheduleLabel}</span> : null}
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
