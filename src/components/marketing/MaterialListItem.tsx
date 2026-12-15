import { CalendarDays, ChevronLeft, ImageIcon } from 'lucide-react'
import type { MaterialItem } from '@/api/marketingMaterialsApi'
import { materialDateLabel, registrationTone, TYPE_LABEL } from './materialFormat'

type Props = {
  item: MaterialItem
  onOpen: (item: MaterialItem) => void
}

/** One row of «مواد النشر والروابط»: thumbnail, type, title, approved date and registration state; the whole row opens the detail. */
export default function MaterialListItem({ item, onOpen }: Props) {
  const typeLabel = TYPE_LABEL[item.type] ?? item.type_label

  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(item)}
        aria-label={`${typeLabel}: ${item.title}، فتح التفاصيل`}
        data-testid={`material-row-${item.key}`}
        className="group flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-right transition hover:border-customBlue/40 hover:shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue sm:gap-4"
      >
        <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-slate-100 text-slate-400 sm:size-20">
          {item.image_url ?
            <img src={item.image_url} alt="" loading="lazy" className="size-full object-cover" />
          : <ImageIcon className="size-6" aria-hidden />}
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex rounded-full bg-customBlue/10 px-2 py-0.5 text-[11px] font-black text-customBlue">{typeLabel}</span>
            <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-black ${registrationTone(item.registration?.state ?? 'none')}`}>
              {item.registration?.label || 'لا يوجد تسجيل عام'}
            </span>
          </span>
          <span className="mt-1 block break-words text-sm font-black leading-snug text-deepBlue">{item.title}</span>
          <span className="mt-1 flex items-center gap-1 text-[11px] font-bold text-slate-500">
            <CalendarDays className="size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0">{materialDateLabel(item.date)}</span>
          </span>
        </span>

        <ChevronLeft className="size-5 shrink-0 text-slate-300 transition group-hover:text-customBlue" aria-hidden />
      </button>
    </li>
  )
}
