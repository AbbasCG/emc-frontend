import type { AssignmentAttachment } from '@/types/lms'

/* ── Late ───────────────────────────────────────────────────────────────────────────────────────────
 * The project's rule (AssignmentSubmissionStatus on the server): a submission is late when it was submitted AFTER the
 * assignment's due date. Both timestamps come with the row, so the instructor's screen applies the same comparison.
 */
export function isLateSubmission(dueDate: string | null | undefined, submittedAt: string | null | undefined): boolean {
  if (!dueDate || !submittedAt) return false
  const due = Date.parse(dueDate)
  const sent = Date.parse(submittedAt)
  if (Number.isNaN(due) || Number.isNaN(sent)) return false

  return sent > due
}

/* ── Score ──────────────────────────────────────────────────────────────────────────────────────────
 * A fixed, readable form for the score: `0 / 20`. «0» is a real grade (the instructor graded it zero) and is told apart
 * from a submission nobody has graded yet (`score == null`), which reads «لم يُقيَّم».
 */
function trimNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)))
}

export type ScoreView = { state: 'graded' | 'zero' | 'ungraded'; text: string }

export function scoreView(score: number | null | undefined, max: number | null | undefined): ScoreView {
  if (score == null || Number.isNaN(score)) return { state: 'ungraded', text: 'لم يُقيَّم' }
  const text = max != null && !Number.isNaN(max) ? `${trimNumber(score)} / ${trimNumber(max)}` : trimNumber(score)

  return { state: score === 0 ? 'zero' : 'graded', text }
}

/** Arabic-Indic and Persian digits typed into the score box are read as the digits they are. */
export function normalizeDigits(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/,/g, '.')
    .trim()
}

/** `null` for an empty box, NaN for something that is not a number. */
export function parseScoreInput(raw: string): number | null {
  const s = normalizeDigits(raw)
  if (s === '') return null

  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : Number.NaN
}

/* ── Files ──────────────────────────────────────────────────────────────────────────────────────────
 * What can be shown inside the review window. The server decides from the VERIFIED type (preview_kind); an older server that
 * does not say falls back to the mime type the attachment already carries: PDF, images and text. A Word file is only ever
 * previewed when the server says `document` (it needs the server's converter); Excel, PowerPoint and archives never preview.
 */
export type PreviewKind = 'pdf' | 'image' | 'text' | 'document'

export type FileFamily = 'pdf' | 'image' | 'text' | 'word' | 'sheet' | 'slides' | 'archive' | 'other'

const EXT_FAMILY: Record<string, FileFamily> = {
  pdf: 'pdf',
  jpg: 'image', jpeg: 'image', png: 'image', webp: 'image',
  txt: 'text', csv: 'text',
  doc: 'word', docx: 'word',
  xls: 'sheet', xlsx: 'sheet',
  ppt: 'slides', pptx: 'slides',
  zip: 'archive', rar: 'archive', '7z': 'archive',
}

const FAMILY_LABEL: Record<FileFamily, string> = {
  pdf: 'PDF',
  image: 'صورة',
  text: 'نص',
  word: 'مستند Word',
  sheet: 'جدول بيانات',
  slides: 'عرض تقديمي',
  archive: 'ملف مضغوط',
  other: 'ملف',
}

export function fileExtension(name: string): string {
  const i = name.lastIndexOf('.')

  return i > -1 ? name.slice(i + 1).toLowerCase() : ''
}

export function fileFamily(att: Pick<AssignmentAttachment, 'name' | 'mime'>): FileFamily {
  const byExt = EXT_FAMILY[fileExtension(att.name)]
  if (byExt) return byExt
  const mime = (att.mime ?? '').toLowerCase()
  if (mime === 'application/pdf') return 'pdf'
  if (mime.startsWith('image/') && !mime.includes('svg')) return 'image'
  if (mime === 'text/plain' || mime === 'text/csv') return 'text'

  return 'other'
}

export function fileTypeLabel(att: Pick<AssignmentAttachment, 'name' | 'mime'>): string {
  const ext = fileExtension(att.name)
  const family = fileFamily(att)
  if (family === 'archive' && ext) return `ملف مضغوط ‎.${ext}`
  if (family === 'other' && ext) return `ملف ‎.${ext}`

  return FAMILY_LABEL[family]
}

/** `null` = download only. */
export function previewKindOf(att: Pick<AssignmentAttachment, 'name' | 'mime' | 'preview_kind'>): PreviewKind | null {
  if (att.preview_kind !== undefined) return att.preview_kind ?? null
  const family = fileFamily(att)

  return family === 'pdf' || family === 'image' || family === 'text' ? family : null
}

/** Where the preview is requested: the server's preview endpoint, else the (authorized) download URL. */
export function previewUrlOf(att: Pick<AssignmentAttachment, 'download_url' | 'preview_url'>): string {
  return att.preview_url || att.download_url
}

/** Why a type cannot be shown, in words the instructor can use. */
export function unsupportedNote(att: Pick<AssignmentAttachment, 'name' | 'mime'>): string {
  const family = fileFamily(att)
  if (family === 'archive') return 'الملفات المضغوطة لا تُفتح داخل المنصة. نزّل الملف وافتحه على جهازك.'
  if (family === 'word') {
    return fileExtension(att.name) === 'docx'
      ? 'معاينة ملفات Word غير مفعّلة على الخادم حاليًا. نزّل الملف لفتحه على جهازك.'
      : 'صيغة Word القديمة (‎.doc) لا تُعرض داخل المنصة. نزّل الملف لفتحه، أو اطلب من الطالب رفعه بصيغة ‎.docx.'
  }
  if (family === 'sheet' || family === 'slides') return 'مستندات Office (Excel وPowerPoint) لا تُعرض داخل المنصة حفاظًا على خصوصية عمل الطالب. نزّل الملف لفتحه.'

  return 'نزّل الملف لفتحه على جهازك.'
}
