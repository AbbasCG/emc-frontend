import { useState } from 'react'
import { Archive, File as FileIcon, FileImage, FileSpreadsheet, FileText, Presentation, Paperclip } from 'lucide-react'
import { formatFileSize } from '@/lib/assignmentUploadRules'
import type { AssignmentAttachment } from '@/types/lms'
import { fileFamily, fileTypeLabel, previewKindOf, type FileFamily } from '@/utils/submissionReview'
import SubmissionFilePreview from './SubmissionFilePreview'

const FAMILY_ICON: Record<FileFamily, typeof FileIcon> = {
  pdf: FileText,
  text: FileText,
  word: FileText,
  image: FileImage,
  sheet: FileSpreadsheet,
  slides: Presentation,
  archive: Archive,
  other: FileIcon,
}

/**
 * The student's files: every file is listed with its name, type and size; the selected one is shown right below. The first file
 * that can be shown opens by itself, so the instructor sees the work before touching anything.
 *
 * The preview is keyed by submission + file: moving to another submission (or another file) can never leave the previous
 * file's preview on screen.
 */
export default function SubmissionAttachments({ submissionId, attachments }: { submissionId: number; attachments: readonly AssignmentAttachment[] }) {
  const firstShowable = attachments.find((a) => previewKindOf(a) != null) ?? attachments[0]
  const [pickedId, setPickedId] = useState<AssignmentAttachment['id'] | null>(null)
  const [seenSubmission, setSeenSubmission] = useState(submissionId)
  if (seenSubmission !== submissionId) {
    setSeenSubmission(submissionId)
    setPickedId(null)
  }

  if (attachments.length === 0) {
    return (
      <p data-testid="no-attachments" className="rounded-xl border border-dashed border-detail-line bg-slate-50 px-4 py-6 text-center text-[13px] font-semibold text-slate-500">
        لم يرفق الطالب أي ملفات مع هذا التسليم.
      </p>
    )
  }

  const selected = attachments.find((a) => a.id === pickedId) ?? firstShowable

  return (
    <div className="space-y-3">
      <ul aria-label="ملفات التسليم" className="grid gap-2 sm:grid-cols-2">
        {attachments.map((att) => {
          const Icon = FAMILY_ICON[fileFamily(att)]
          const active = att.id === selected?.id
          const showable = previewKindOf(att) != null

          return (
            <li key={String(att.id)}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => setPickedId(att.id)}
                className={`flex min-h-12 w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-right transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40 ${
                  active ? 'border-customBlue bg-customBlue/[0.06]' : 'border-detail-line bg-white hover:border-customBlue/40'
                }`}
              >
                <Icon className={`h-5 w-5 shrink-0 ${active ? 'text-customBlue' : 'text-slate-400'}`} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span dir="auto" title={att.name} className="block truncate text-[13px] font-black text-deepBlue">
                    {att.name}
                  </span>
                  <span className="block text-[11px] font-semibold text-slate-500">
                    {fileTypeLabel(att)}
                    {att.size != null ? <span className="tabular-nums"> · {formatFileSize(att.size)}</span> : null}
                  </span>
                </span>
                {showable ?
                  <span className="shrink-0 rounded-full bg-customBlue/10 px-2 py-0.5 text-[10px] font-black text-customBlue">معاينة</span>
                : <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black text-slate-500">تنزيل فقط</span>}
              </button>
            </li>
          )
        })}
      </ul>

      {selected ? <SubmissionFilePreview key={`${submissionId}:${String(selected.id)}`} attachment={selected} /> : null}
    </div>
  )
}

export function AttachmentsHeading({ count }: { count: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Paperclip className="h-4 w-4 text-customBlue" aria-hidden />
      المرفقات
      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-black tabular-nums text-slate-600">{count}</span>
    </span>
  )
}
