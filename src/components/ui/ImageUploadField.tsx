import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { DragEvent, ReactNode } from 'react'
import { ImagePlus, Info, Loader2, Trash2, Upload, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useImageUploadSpec } from '@/api/imageUploadSpecsApi'
import {
  formatImageExtensions,
  formatMaxKb,
  formatRatio,
  imageAcceptAttribute,
  imageFileProblem,
  imageUploadErrorMessage,
  RATIO_MISMATCH_HINT,
  ratioDiffersNoticeably,
  type ImageUploadKind,
} from '@/utils/imageUploadSpecs'
import { compressImage, isCompressibleImage } from '@/utils/compressImage'
import { errorToast } from '@/lib/toast'
import type { ImageContext } from '@/utils/compressImage'

export type ImageUploadFieldTestIds = {
  input?: string
  preview?: string
  current?: string
  error?: string
  guidance?: string
  ratioHint?: string
}

type ImageUploadFieldProps = {
  kind: ImageUploadKind
  label: ReactNode
  name?: string
  /** Controlled picked (unsaved) file. Leave undefined to let the field keep it (immediate-upload mode). */
  file?: File | null
  onFileChange?: (file: File | null) => void
  /** The image saved now — shown whole until a new one is picked, and again after a failed save. */
  currentUrl?: string | null
  /**
   * Immediate mode: called with the picked file (at once, or after «حفظ الصورة» when `confirmUpload`). On failure the field shows an
   * Arabic message and goes back to `currentUrl`; on success the parent updates `currentUrl`.
   */
  onUpload?: (file: File) => Promise<unknown>
  confirmUpload?: boolean
  /** Offer «إزالة الصورة» for the saved image. */
  onRemoveCurrent?: () => void
  /** A server-side error for this field (deferred mode). */
  error?: string | null
  required?: boolean
  disabled?: boolean
  /** The endpoint's own limit when it is lower than the kind's (e.g. the ambassador photo: 2 MB). */
  maxKb?: number
  /** The endpoint's own formats when they differ from the kind's (extensions, no dot). */
  extensions?: string[]
  /** Compress jpg / png / webp in the browser with this profile before handing the file over. */
  compress?: ImageContext
  /** Extra line under the guidance. */
  hint?: ReactNode
  /** Classes of the preview frame (width). */
  previewClassName?: string
  testIds?: ImageUploadFieldTestIds
  /** Accessible name of the preview image. */
  previewAlt?: string
  /** Accessible name of the (hidden) file input when it must differ from the visible label. */
  inputAriaLabel?: string
  /** Wording of the pick buttons. */
  chooseLabel?: string
  replaceLabel?: string
  /** Called after a successful immediate upload (e.g. a toast). */
  onUploaded?: () => void
  /** Hide the visible label (the section already has a heading). */
  hideLabel?: boolean
}

const DEFAULT_TEST_IDS: Required<ImageUploadFieldTestIds> = {
  input: 'image-upload-input',
  preview: 'image-upload-preview',
  current: 'image-upload-current',
  error: 'image-upload-error',
  guidance: 'image-upload-guidance',
  ratioHint: 'image-upload-ratio-hint',
}

/**
 * One image field for every upload: BEFORE a file is chosen it says the recommended size and ratio, the accepted formats and the real
 * maximum size (live from `GET /api/image-upload-specs`, static fallback with the same numbers); it checks type and size in the
 * browser with the same rule; it previews the chosen image WHOLE (contained, never cropped) before anything is saved, and says gently
 * when its shape differs from the recommended one; and a failed save never clears the image that was there.
 */
export default function ImageUploadField({
  kind,
  label,
  name,
  file: controlledFile,
  onFileChange,
  currentUrl,
  onUpload,
  confirmUpload = false,
  onRemoveCurrent,
  error,
  required = false,
  disabled = false,
  maxKb,
  extensions,
  compress,
  hint,
  previewClassName,
  testIds,
  previewAlt,
  inputAriaLabel,
  chooseLabel = 'اضغط لاختيار صورة',
  replaceLabel = 'استبدال الصورة',
  onUploaded,
  hideLabel = false,
}: ImageUploadFieldProps) {
  const ids = { ...DEFAULT_TEST_IDS, ...testIds }
  const baseSpec = useImageUploadSpec(kind)
  const spec = useMemo(
    () => ({
      ...baseSpec,
      max_kb: maxKb ?? baseSpec.max_kb,
      extensions: extensions?.length ? extensions : baseSpec.extensions,
    }),
    [baseSpec, maxKb, extensions],
  )
  const inputRef = useRef<HTMLInputElement>(null)
  const reactId = useId()
  const inputId = `${name ?? 'image'}-${reactId}`
  const guidanceId = `${inputId}-guidance`
  const errorId = `${inputId}-error`

  const isControlled = controlledFile !== undefined
  const [internalFile, setInternalFile] = useState<File | null>(null)
  const picked = isControlled ? controlledFile : internalFile
  const [localError, setLocalError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'idle' | 'compressing' | 'uploading'>('idle')
  const [dragging, setDragging] = useState(false)
  const [dims, setDims] = useState<{ file: File; w: number; h: number } | null>(null)

  // One object URL per picked file, made and released by the same effect: a StrictMode remount (or any re-run) makes a fresh
  // URL after revoking the old one, so the preview never points at a revoked URL. A stale entry (another file) is ignored.
  const [previewEntry, setPreviewEntry] = useState<{ file: File; url: string } | null>(null)
  useEffect(() => {
    if (!picked || typeof URL.createObjectURL !== 'function') return
    const url = URL.createObjectURL(picked)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL is an external resource owned by this effect; state only exposes it to render
    setPreviewEntry({ file: picked, url })
    return () => URL.revokeObjectURL(url)
  }, [picked])
  const preview = picked && previewEntry?.file === picked ? previewEntry.url : null

  // busy is also kept in a ref: a drop or a pick that lands while compressing/uploading is ignored (immediate mode must never start
  // a second upload), and the ref is current even inside a handler created before the last render
  const busyRef = useRef(false)
  // a failure that lands after the field closed (its dialog was dismissed mid-upload) still has to reach the person
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const current = currentUrl && String(currentUrl).trim() ? String(currentUrl).trim() : null
  const shownSrc = preview ?? current
  const showingPick = Boolean(preview)
  const ratioHint =
    showingPick && dims && dims.file === picked && ratioDiffersNoticeably(dims.w, dims.h, spec.ratio) ? RATIO_MISMATCH_HINT : null

  const ratioText = formatRatio(spec)
  const frameRatio = spec.ratio ?? 16 / 9
  const accept = imageAcceptAttribute(spec.extensions)

  const setPicked = (f: File | null) => {
    if (!isControlled) setInternalFile(f)
    onFileChange?.(f)
  }

  const runUpload = async (f: File) => {
    if (!onUpload || busyRef.current) return
    busyRef.current = true
    setBusy('uploading')
    setLocalError(null)
    try {
      await onUpload(f)
      setPicked(null)
      onUploaded?.()
    } catch (e) {
      const message = imageUploadErrorMessage(e)
      if (!mountedRef.current) {
        errorToast(message)
        return
      }
      // the server kept the previous image: drop the local preview so the screen shows what is really saved
      setPicked(null)
      setLocalError(message)
    } finally {
      busyRef.current = false
      if (mountedRef.current) setBusy('idle')
    }
  }

  const take = async (raw: File | undefined | null) => {
    if (inputRef.current) inputRef.current.value = ''
    if (!raw || disabled || busyRef.current) return
    const typeProblem = imageFileProblem(raw, { extensions: spec.extensions, max_kb: Number.MAX_SAFE_INTEGER })
    if (typeProblem) {
      setLocalError(typeProblem)
      return
    }
    let chosen = raw
    if (compress && isCompressibleImage(raw)) {
      busyRef.current = true
      setBusy('compressing')
      try {
        chosen = (await compressImage(raw, undefined, compress)).file
      } catch {
        chosen = raw
      } finally {
        busyRef.current = false
        setBusy('idle')
      }
    }
    const sizeProblem = imageFileProblem(chosen, spec)
    if (sizeProblem) {
      setLocalError(sizeProblem)
      return
    }
    setLocalError(null)
    setDims(null)
    setPicked(chosen)
    if (onUpload && !confirmUpload) await runUpload(chosen)
  }

  const clearPick = () => {
    setPicked(null)
    setLocalError(null)
  }

  const onDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault()
    setDragging(false)
    void take(e.dataTransfer.files?.[0])
  }

  const shownError = localError ?? error ?? null
  const describedBy = [guidanceId, shownError ? errorId : ''].filter(Boolean).join(' ')
  const working = busy !== 'idle'
  const buttonBase =
    'inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black transition disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue'

  return (
    <div className="grid min-w-0 gap-2 text-right" data-image-kind={kind}>
      <label htmlFor={inputId} className={cn('text-sm font-bold text-deepBlue', hideLabel && 'sr-only')}>
        {label}
        {required ? <span className="text-red-600"> *</span> : null}
      </label>

      {/* Guidance — visible before anything is chosen */}
      <ul
        id={guidanceId}
        className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 rounded-xl bg-[var(--emc-surface-sunk)] px-3 py-2 text-[11px] font-semibold leading-relaxed text-slate-600"
        data-testid={ids.guidance}
      >
        <li>
          المقاس الموصى به: <span dir="ltr">{spec.recommended_width}×{spec.recommended_height}</span> بكسل
          {ratioText ? <> (نسبة <span dir="ltr">{ratioText}</span>)</> : null}
        </li>
        <li>الصيغ: {formatImageExtensions(spec.extensions)}</li>
        <li>الحد الأقصى: {formatMaxKb(spec.max_kb)}</li>
        {kind === 'logo' ? <li>يُفضّل PNG أو WEBP أو SVG بخلفية شفافة</li> : null}
        {hint ? <li className="basis-full">{hint}</li> : null}
      </ul>

      {shownSrc ?
        <div className={cn('grid min-w-0 gap-2', previewClassName ?? 'max-w-md')}>
          <div
            className="relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-[var(--emc-surface-sunk)]"
            style={{ aspectRatio: String(frameRatio) }}
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <img
              key={shownSrc}
              src={shownSrc}
              alt={previewAlt ?? (showingPick ? 'معاينة الصورة المختارة' : 'الصورة الحالية')}
              className={cn('absolute inset-0 h-full w-full object-contain', working && 'opacity-60')}
              data-testid={showingPick ? ids.preview : ids.current}
              onLoad={(e) => {
                if (!showingPick || !picked) return
                const img = e.currentTarget
                if (img.naturalWidth > 0 && img.naturalHeight > 0) setDims({ file: picked, w: img.naturalWidth, h: img.naturalHeight })
              }}
            />
            {dragging ? <div className="pointer-events-none absolute inset-0 rounded-2xl ring-4 ring-inset ring-customOrange/60" /> : null}
          </div>
          {showingPick && picked ?
            <p dir="auto" className="truncate text-[11px] font-semibold text-slate-500" title={picked.name}>
              {picked.name} · {formatMaxKb(Math.max(1, Math.round(picked.size / 1024)))}
              {!onUpload ? ' · لم تُحفظ بعد' : null}
            </p>
          : null}
          <div className="flex flex-wrap items-center gap-2">
            {onUpload && confirmUpload && showingPick ?
              <>
                <button
                  type="button"
                  onClick={() => picked && void runUpload(picked)}
                  disabled={working || disabled}
                  className={cn(buttonBase, 'bg-deepBlue text-white hover:bg-customBlue')}
                >
                  {busy === 'uploading' ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Upload className="size-3.5" aria-hidden />}
                  {busy === 'uploading' ? 'جارٍ الحفظ…' : 'حفظ الصورة'}
                </button>
                <button type="button" onClick={clearPick} disabled={working} className={cn(buttonBase, 'border border-slate-200 text-deepBlue hover:bg-slate-50')}>
                  <X className="size-3.5" aria-hidden />
                  إلغاء
                </button>
              </>
            : <>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={working || disabled}
                  className={cn(buttonBase, 'border border-customBlue/30 bg-customBlue/[0.08] text-deepBlue hover:bg-customBlue/15')}
                >
                  <ImagePlus className="size-3.5" aria-hidden />
                  {showingPick ? 'اختيار صورة أخرى' : replaceLabel}
                </button>
                {showingPick && !onUpload ?
                  <button type="button" onClick={clearPick} disabled={working} className={cn(buttonBase, 'text-red-700 hover:bg-red-50')}>
                    <X className="size-3.5" aria-hidden />
                    {current ? 'التراجع عن الاختيار' : 'إزالة الصورة'}
                  </button>
                : null}
                {!showingPick && onRemoveCurrent ?
                  <button type="button" onClick={onRemoveCurrent} disabled={working || disabled} className={cn(buttonBase, 'text-red-700 hover:bg-red-50')}>
                    <Trash2 className="size-3.5" aria-hidden />
                    إزالة الصورة
                  </button>
                : null}
              </>}
            {busy === 'uploading' && !(onUpload && confirmUpload) ?
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500" role="status">
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                جارٍ رفع الصورة…
              </span>
            : null}
            {busy === 'compressing' ?
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500" role="status">
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                جارٍ تجهيز الصورة…
              </span>
            : null}
          </div>
        </div>
      : <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          disabled={working || disabled}
          aria-describedby={describedBy}
          className={cn(
            'flex min-h-28 w-full max-w-md items-center justify-center gap-3 rounded-2xl border border-dashed p-5 text-center outline-none transition emc-focus-ring disabled:cursor-not-allowed disabled:opacity-60',
            shownError ? 'border-red-300 bg-red-50' : dragging ? 'border-customOrange bg-amber-50' : 'border-slate-300 bg-white hover:border-customOrange hover:bg-amber-50',
          )}
        >
          {working ?
            <Loader2 size={22} className="animate-spin text-customBlue" aria-hidden="true" />
          : <ImagePlus size={24} className={shownError ? 'text-red-600' : 'text-customOrange'} aria-hidden="true" />}
          <span className="text-right">
            <span className={cn('block font-bold', shownError ? 'text-red-700' : 'text-deepBlue')}>
              {working ? 'جارٍ تجهيز الصورة…' : chooseLabel}
            </span>
            {/* a pointer hint only: kept out of the button's name, which stays the action */}
            <span className="block text-sm font-medium text-slate-500" aria-hidden="true">أو اسحبها إلى هذه المساحة</span>
          </span>
        </button>}

      <input
        ref={inputRef}
        id={inputId}
        type="file"
        name={name}
        accept={accept}
        required={required && !shownSrc}
        disabled={disabled}
        onChange={(e) => void take(e.target.files?.[0])}
        className="sr-only"
        tabIndex={-1}
        aria-describedby={describedBy}
        aria-label={inputAriaLabel}
        aria-invalid={Boolean(shownError) || undefined}
        data-testid={ids.input}
      />

      {ratioHint ?
        <p className="flex items-start gap-1.5 rounded-xl bg-customBlue/[0.06] px-3 py-2 text-xs font-semibold text-deepBlue" role="status" data-testid={ids.ratioHint}>
          <Info className="mt-0.5 size-3.5 shrink-0 text-customBlue" aria-hidden />
          {ratioHint}
        </p>
      : null}

      {shownError ?
        <p id={errorId} role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-bold text-red-700" data-testid={ids.error}>
          {shownError}
        </p>
      : null}
    </div>
  )
}
