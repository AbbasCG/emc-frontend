import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { WORKSHOP_IMAGE_ACCEPT, workshopImageProblem } from './flowLogic'

function formatSize(bytes: number): string {
  const mb = bytes / 1024 / 1024
  return mb >= 1 ? `${mb.toFixed(1)} ميجابايت` : `${Math.max(1, Math.round(bytes / 1024))} كيلوبايت`
}

/**
 * «صورة الورشة (اختياري)»: one image with a live preview, checked here for type and size. Leaving it empty is fine — the request is
 * sent without an image.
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
  const inputRef = useRef<HTMLInputElement>(null)
  const id = useId()
  const hintId = `${id}-hint`
  const errId = `${id}-error`
  const [localError, setLocalError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  // one object URL per chosen file, released when the file changes or the field unmounts
  const preview = useMemo(() => (file && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null), [file])
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview)
  }, [preview])

  const take = (raw: File | undefined) => {
    if (!raw) return
    const problem = workshopImageProblem(raw)
    if (problem) {
      setLocalError(problem)
      if (inputRef.current) inputRef.current.value = ''
      return
    }
    setLocalError(null)
    onChange(raw)
  }

  const remove = () => {
    onChange(null)
    setLocalError(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  const shownError = localError ?? error ?? null

  return (
    <div className="grid min-w-0 gap-2 text-right" data-testid="workshop-image-field">
      <div className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-1">
        <label htmlFor={id} className="text-sm font-bold text-deepBlue">صورة الورشة (اختياري)</label>
        <span id={hintId} className="min-w-0 flex-1 text-xs font-medium leading-relaxed text-slate-500">
          JPG أو PNG أو WEBP، بحد أقصى 5 ميجابايت. يمكنك إرسال الطلب بدون صورة.
        </span>
      </div>

      {file ?
        <div className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
          {preview ?
            <img src={preview} alt="معاينة صورة الورشة" className="h-20 w-32 shrink-0 rounded-lg object-cover ring-1 ring-slate-200" data-testid="workshop-image-preview" />
          : null}
          <div className="min-w-0 flex-1">
            <p dir="auto" className="truncate font-bold text-deepBlue" title={file.name}>{file.name}</p>
            <p className="text-xs font-medium text-slate-500">{formatSize(file.size)}</p>
          </div>
          <button
            type="button"
            onClick={remove}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm font-bold text-red-700 transition hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
          >
            <X size={16} aria-hidden="true" />
            إزالة الصورة
          </button>
        </div>
      : <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e: DragEvent<HTMLButtonElement>) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e: DragEvent<HTMLButtonElement>) => {
            e.preventDefault()
            setDragging(false)
            take(e.dataTransfer.files?.[0])
          }}
          aria-describedby={[hintId, shownError ? errId : ''].filter(Boolean).join(' ')}
          className={cn(
            'flex min-h-28 items-center justify-center gap-3 rounded-xl border border-dashed p-5 text-center outline-none transition emc-focus-ring',
            shownError ? 'border-red-300 bg-red-50' : dragging ? 'border-customOrange bg-amber-50' : 'border-amber-200 bg-white hover:border-customOrange hover:bg-amber-50',
          )}
        >
          <ImagePlus size={24} className={shownError ? 'text-red-600' : 'text-customOrange'} aria-hidden="true" />
          <span className="text-right">
            <span className={cn('block font-bold', shownError ? 'text-red-700' : 'text-deepBlue')}>اختر صورة للورشة</span>
            <span className="block text-sm font-medium text-slate-500">أو اسحبها إلى هذه المساحة</span>
          </span>
        </button>
      }

      <input
        ref={inputRef}
        id={id}
        type="file"
        name="workshop_image"
        accept={WORKSHOP_IMAGE_ACCEPT}
        onChange={(e: ChangeEvent<HTMLInputElement>) => take(e.target.files?.[0])}
        className="sr-only"
        aria-describedby={[hintId, shownError ? errId : ''].filter(Boolean).join(' ')}
        aria-invalid={Boolean(shownError) || undefined}
        data-testid="workshop-image-input"
      />

      {shownError ? <p id={errId} role="alert" className="text-xs font-bold text-red-700">{shownError}</p> : null}
    </div>
  )
}
