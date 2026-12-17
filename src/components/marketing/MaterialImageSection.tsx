import { useEffect, useId, useRef, useState } from 'react'
import { Eye, ExternalLink, ImageIcon, Loader2, Upload, X } from 'lucide-react'
import {
  MATERIAL_IMAGE_ACCEPT,
  materialImageError,
  uploadMaterialImage,
  type MaterialItem,
} from '@/api/marketingMaterialsApi'
import { getApiErrorMessage } from '@/api/apiErrors'
import { successToast } from '@/lib/toast'
import { TYPE_LABEL, visitorPageAction } from './materialFormat'

type Props = {
  item: MaterialItem
  canManageImages: boolean
  onUploaded: (item: MaterialItem) => void
}

/**
 * The item's cover (what the public page shows): preview, upload / replace for a viewer with manage_images, and the visitor page next
 * to it (the public page when published, else the protected preview). A new cover shows at once (versioned URL, no reload); a failed
 * upload keeps the previous cover on screen and says why, in the server's words.
 */
export default function MaterialImageSection({ item, canManageImages, onUploaded }: Props) {
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  // the chosen file and its preview URL, made together in the event handler; the URL is revoked when the choice is replaced or dropped
  const [choice, setChoice] = useState<{ file: File; url: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const heading = `صورة ${TYPE_LABEL[item.type] ?? item.type_label}`

  useEffect(() => {
    if (!choice) return
    const { url } = choice

    return () => URL.revokeObjectURL(url)
  }, [choice])
  const file = choice?.file ?? null
  const preview = choice?.url ?? null

  function choose(next: File | null | undefined) {
    if (!next) return
    const problem = materialImageError(next)
    if (problem) {
      setError(problem)
      setChoice(null)
    } else {
      setError(null)
      setChoice({ file: next, url: URL.createObjectURL(next) })
    }
    if (inputRef.current) inputRef.current.value = ''
  }

  function cancel() {
    setChoice(null)
    setError(null)
  }

  async function save() {
    if (!file) return
    setSaving(true)
    setError(null)
    try {
      const updated = await uploadMaterialImage(item.type, item.id, file)
      setChoice(null)
      onUploaded(updated)
      successToast('تم حفظ الصورة.')
    } catch (e) {
      // the server kept the previous cover: drop the local preview so the screen shows what is really saved
      setChoice(null)
      setError(getApiErrorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  const shown = preview ?? item.image_url
  const visitor = visitorPageAction(item)

  return (
    <section aria-labelledby={`${inputId}-heading`} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`${inputId}-heading`} className="text-sm font-black text-deepBlue">{heading}</h3>
        {visitor ?
          <a
            href={visitor.href}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="visitor-page-link"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-black text-deepBlue hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue"
          >
            {visitor.kind === 'public' ? <ExternalLink className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
            {visitor.label}
            <span className="sr-only"> (تفتح في نافذة جديدة)</span>
          </a>
        : null}
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
        {shown ?
          <img
            src={shown}
            alt={preview ? 'معاينة الصورة المختارة' : `${heading}: ${item.title}`}
            className="aspect-video w-full object-cover"
            data-testid={preview ? 'image-preview' : 'image-current'}
          />
        : <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 text-slate-500">
            <ImageIcon className="size-8" aria-hidden />
            <p className="text-xs font-bold">لا توجد صورة بعد</p>
          </div>}
      </div>

      {error ?
        <p role="alert" className="rounded-xl bg-accent-50 px-3 py-2 text-xs font-bold text-accent-800" data-testid="image-error">{error}</p>
      : null}

      {canManageImages ?
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept={MATERIAL_IMAGE_ACCEPT}
            className="sr-only"
            // The visible button opens this picker; the field has its own name and stays out of the Tab order (one control, one name).
            tabIndex={-1}
            aria-label="ملف الصورة الجديدة"
            onChange={(e) => choose(e.target.files?.[0])}
            disabled={saving}
          />
          {file ?
            <>
              <button
                type="button"
                onClick={() => void save()}
                disabled={saving}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-deepBlue px-4 py-2 text-xs font-black text-white hover:bg-customBlue disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue"
              >
                {saving ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Upload className="size-3.5" aria-hidden />}
                {saving ? 'جارٍ الحفظ…' : 'حفظ الصورة'}
              </button>
              <button
                type="button"
                onClick={cancel}
                disabled={saving}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-black text-deepBlue hover:bg-slate-50 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue"
              >
                <X className="size-3.5" aria-hidden />
                إلغاء
              </button>
            </>
          : <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-customBlue/30 bg-customBlue/[0.08] px-4 py-2 text-xs font-black text-deepBlue hover:bg-customBlue/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue"
            >
              <Upload className="size-3.5" aria-hidden />
              {item.image_url ? 'استبدال الصورة' : 'رفع صورة'}
            </button>}
          <p className="w-full text-[11px] font-semibold text-slate-500">JPG أو PNG أو WEBP أو GIF، حتى 4 ميجابايت.</p>
        </div>
      : null}
    </section>
  )
}
