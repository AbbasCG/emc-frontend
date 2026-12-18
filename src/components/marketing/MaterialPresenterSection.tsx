import { useState } from 'react'
import { Download, Loader2, UserRound } from 'lucide-react'
import {
  downloadPresenterPhoto,
  PRESENTER_PHOTO_UNAVAILABLE,
  PresenterPhotoError,
  type MaterialItem,
} from '@/api/marketingMaterialsApi'
import { errorToast } from '@/lib/toast'

type Props = { item: MaterialItem }

/** «مقدم البرنامج»: the presenter's name and photo, with the photo as a download for the design team. */
export default function MaterialPresenterSection({ item }: Props) {
  const [downloading, setDownloading] = useState(false)
  const [missing, setMissing] = useState(false)
  const { presenter } = item
  const name = presenter?.name?.trim() || null
  const canDownload = presenter?.photo_downloadable === true && !missing

  async function download() {
    setDownloading(true)
    try {
      await downloadPresenterPhoto(item.type, item.id)
    } catch (e) {
      const message = e instanceof PresenterPhotoError ? e.message : 'تعذّر تنزيل صورة المقدم. حاول مرة أخرى.'
      if (message === PRESENTER_PHOTO_UNAVAILABLE) setMissing(true)
      else errorToast(message)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <section aria-labelledby="material-presenter-heading" className="space-y-3">
      <h3 id="material-presenter-heading" className="text-[15px] font-black text-deepBlue">مقدم البرنامج</h3>
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3">
        {presenter?.photo_url && !missing ?
          <img src={presenter.photo_url} alt={name ? `صورة ${name}` : 'صورة المقدم'} className="size-14 shrink-0 rounded-2xl object-cover" />
        : <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-slate-100 text-slate-500" aria-hidden>
            <UserRound className="size-6" />
          </span>}
        <div className="min-w-0 flex-1">
          <p className="break-words text-[15px] font-black text-deepBlue">{name ?? 'لم يُحدَّد المقدم'}</p>
          {canDownload ? null : (
            <p className="mt-0.5 text-[13px] font-bold text-ink-600" data-testid="presenter-photo-missing">{PRESENTER_PHOTO_UNAVAILABLE}</p>
          )}
        </div>
        {canDownload ?
          <button
            type="button"
            onClick={() => void download()}
            disabled={downloading}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-customBlue/30 bg-customBlue/[0.08] px-3 py-1.5 text-xs font-black text-deepBlue hover:bg-customBlue/15 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue"
          >
            {downloading ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Download className="size-3.5" aria-hidden />}
            تنزيل صورة المقدم
          </button>
        : null}
      </div>
    </section>
  )
}
