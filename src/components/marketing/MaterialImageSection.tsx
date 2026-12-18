import { useId } from 'react'
import { Eye, ExternalLink } from 'lucide-react'
import { uploadMaterialImage, type MaterialItem } from '@/api/marketingMaterialsApi'
import { successToast } from '@/lib/toast'
import CoverImage from '@/components/ui/CoverImage'
import ImageUploadField from '@/components/ui/ImageUploadField'
import { TYPE_LABEL, visitorPageAction } from './materialFormat'

type Props = {
  item: MaterialItem
  canManageImages: boolean
  onUploaded: (item: MaterialItem) => void
}

/**
 * The item's cover (what the public page shows), shown whole: preview, upload / replace for a viewer with manage_images (guidance on
 * size, formats and the real limit before choosing; the chosen image previewed whole before «حفظ الصورة»), and the visitor page next
 * to it (the public page when published, else the protected preview). A new cover shows at once (versioned URL, no reload); a failed
 * upload keeps the previous cover on screen and says why, in the server's words.
 */
export default function MaterialImageSection({ item, canManageImages, onUploaded }: Props) {
  const headingId = useId()
  const heading = `صورة ${TYPE_LABEL[item.type] ?? item.type_label}`
  const visitor = visitorPageAction(item)

  return (
    <section aria-labelledby={`${headingId}-heading`} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`${headingId}-heading`} className="text-[15px] font-black text-deepBlue">{heading}</h3>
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

      {canManageImages ?
        <ImageUploadField
          kind="marketing_material"
          label={heading}
          hideLabel
          name="image"
          currentUrl={item.image_url}
          onUpload={async (file) => onUploaded(await uploadMaterialImage(item.type, item.id, file))}
          onUploaded={() => successToast('تم حفظ الصورة.')}
          confirmUpload
          inputAriaLabel="ملف الصورة الجديدة"
          chooseLabel="رفع صورة"
          testIds={{ preview: 'image-preview', current: 'image-current', error: 'image-error' }}
          previewClassName="max-w-none"
        />
      : <CoverImage
          src={item.image_url}
          cardSrc={item.image_card_url}
          variant="detail"
          alt={`${heading}: ${item.title}`}
          className="rounded-2xl border border-slate-200"
          imgTestId="image-current"
        />}
    </section>
  )
}
