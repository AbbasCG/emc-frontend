import ImageUploadField from '@/components/ui/ImageUploadField'
import { WORKSHOP_IMAGE_TYPES } from './flowLogic'

const EXTENSIONS = ['jpg', 'jpeg', ...WORKSHOP_IMAGE_TYPES.map((t) => t.replace('image/', '')).filter((e) => e !== 'jpeg')]

/**
 * «صورة الورشة (اختياري)»: one cover image, guided before it is chosen (recommended 1600×900, formats, the real 5 MB limit), checked
 * here for type and size with the server's rule, and previewed WHOLE before the request is sent. Leaving it empty is fine — the request
 * is sent without an image.
 */
export function WorkshopImageField({
  file,
  onChange,
  error,
}: {
  file: File | null
  onChange: (file: File | null) => void
  /** A server-side error for `workshop_image`. */
  error?: string
}) {
  return (
    <div data-testid="workshop-image-field" className="min-w-0">
      <ImageUploadField
        kind="program_cover"
        label="صورة الورشة (اختياري)"
        name="workshop_image"
        file={file}
        onFileChange={onChange}
        error={error}
        extensions={EXTENSIONS}
        hint="يمكنك إرسال الطلب بدون صورة."
        previewAlt="معاينة صورة الورشة"
        testIds={{ input: 'workshop-image-input', preview: 'workshop-image-preview' }}
      />
    </div>
  )
}
