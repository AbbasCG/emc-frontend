import { useId, useRef, useState, type DragEvent } from 'react'
import { CheckCircle2, FileSpreadsheet, Info, Lock, UploadCloud } from 'lucide-react'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import EmcButton from '@/components/ui/EmcButton'
import { confirmImport, discardImport, toContentError, uploadImport, type ImportBatch, type ImportResult } from '@/api/marketingContentApi'
import { successToast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import CloseRequest from '../CloseRequest'
import { countLabel, NOUNS } from '../contentDisplay'
import ImportPreview from './ImportPreview'
import { ATTENTION_RESULTS, attentionList, confirmCounts, confirmPayload, hasApplicableRows, initialChoices, resultSentence, undecidedRows, type Choices, type RowChoice } from './importModel'

const STEPS = ['رفع الملف', 'معاينة ومطابقة', 'تأكيد الاستيراد'] as const
const ACCEPT = '.xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel'
/** A refusal that needs a new preview (the batch is gone or changed). */
const REPREVIEW_CODES = new Set(['IMPORT_DISCARDED', 'IMPORT_EXPIRED', 'IMPORT_NOT_FOUND'])

type ImportError = { message: string; cells: string[]; repreview: boolean }
const MAX_BYTES = 2 * 1024 * 1024

/**
 * «استيراد خطة Excel» (/dashboard/marketing/planner/import), three steps: upload (the server reads the sheet and answers a
 * preview batch; nothing is written), preview with the diffs and a decision for every ambiguous row, confirm. Approved /
 * published pieces are updated only when the user confirms each one. Leaving before confirm discards the batch.
 */
export default function ImportDialog({
  canImport = true,
  onClose,
  onImported,
  onGuardChange,
  closeSignal = 0,
}: {
  /** The module's `can.import`; null while it is not known yet (the dropzone shows; the server still refuses with 403). */
  canImport?: boolean | null
  onClose: () => void
  onImported: (result: ImportResult) => void
  onGuardChange?: (state: { busy: boolean; dirty: boolean }) => void
  closeSignal?: number
}) {
  const uid = useId()
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [file, setFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [batch, setBatch] = useState<ImportBatch | null>(null)
  const [choices, setChoices] = useState<Choices>({})
  const [ack, setAck] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setErrorState] = useState<ImportError | null>(null)
  const setError = (message: string | null) => setErrorState(message === null ? null : { message, cells: [], repreview: false })
  const fail = (e: unknown) => {
    const err = toContentError(e)
    setErrorState({ message: err.message, cells: err.cells, repreview: REPREVIEW_CODES.has(err.code) || err.status === 410 })
  }
  const [result, setResult] = useState<ImportResult | null>(null)
  const [dragOver, setDragOver] = useState(false)
  // Each upload gets a number: an answer to an older upload (a second file picked meanwhile) is discarded, never shown.
  const uploadSeq = useRef(0)

  const pick = async (f: File | undefined) => {
    if (!f || uploading) return
    setError(null)
    if (!/\.(xlsx|xls)$/i.test(f.name)) {
      setError('اختر ملف Excel (‎.xlsx أو ‎.xls).')

      return
    }
    if (f.size > MAX_BYTES) {
      setError('حجم الملف أكبر من 2 ميغابايت.')

      return
    }
    // A new file replaces the previous preview (which is discarded on the server).
    if (batch && batch.status === 'preview' && !result) void discardImport(batch.id).catch(() => undefined)
    await load(f)
  }

  /** Upload + read (also «إعادة المعاينة» of the same file after an expired / stale preview). */
  const load = async (f: File) => {
    setFile(f)
    setBatch(null)
    setResult(null)
    setStep(1)
    setUploading(true)
    setProgress(0)
    const seq = ++uploadSeq.current
    try {
      const b = await uploadImport(f, (p) => seq === uploadSeq.current && setProgress(p))
      if (seq !== uploadSeq.current) {
        if (b.status === 'preview') void discardImport(b.id).catch(() => undefined)

        return
      }
      if (b.status === 'failed') {
        setError('تعذّر تجهيز المعاينة لهذا الملف؛ أعد رفعه أو راجع أعمدته.')

        return
      }
      setBatch(b)
      setChoices(initialChoices(b))
      setAck(false)
    } catch (e) {
      if (seq === uploadSeq.current) fail(e)
    } finally {
      if (seq === uploadSeq.current) setUploading(false)
    }
  }

  const rePreview = () => {
    setErrorState(null)
    if (file) void load(file)
  }

  const close = () => {
    if (batch && batch.status === 'preview' && !result) void discardImport(batch.id).catch(() => undefined)
    onClose()
  }

  const onDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault()
    setDragOver(false)
    if (uploading) return
    void pick(e.dataTransfer.files?.[0])
  }

  const choose = (row: number, choice: RowChoice) => setChoices((c) => ({ ...c, [row]: choice }))
  const undecided = batch ? undecidedRows(batch, choices) : []
  const counts = batch ? confirmCounts(batch, choices) : { create: 0, update: 0, confirmed: 0, skipped: 0 }
  const total = counts.create + counts.update

  const skipUndecided = () => setChoices((c) => ({ ...c, ...Object.fromEntries(undecided.map((r) => [r.row, 'skip' as RowChoice])) }))

  const confirm = async () => {
    if (!batch) return
    const { decisions, confirmPieces } = confirmPayload(batch, choices)
    setBusy(true)
    setError(null)
    try {
      const res = await confirmImport(batch.id, decisions, confirmPieces)
      setResult(res)
      successToast('تم الاستيراد كمسودات.')
      onImported(res)
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const identical = batch?.identical === true
  // Nothing in the preview could be applied (all unchanged / cancelled): read-only, closed with «إغلاق».
  const nothingToApply = batch !== null && !hasApplicableRows(batch)
  const closeOnly = identical || nothingToApply
  // Only a preview with a row that could be applied is worth a «تجاهل التغييرات؟»; a failed upload, «لا تغييرات» or an
  // all-unchanged preview closes at once.
  const dirty = batch !== null && !nothingToApply && result === null
  const attention = result ? attentionList(result) : []
  const readOnly = canImport === false

  return (
    <CenteredDialog
      open
      onClose={close}
      title="استيراد خطة Excel"
      eyebrow="مخطط المحتوى"
      size="xl"
      busy={uploading || busy}
      dirty={dirty}
      onGuardChange={onGuardChange}
      testId="import-dialog"
      headerExtra={
        <ol aria-label="الخطوات" className="flex flex-wrap gap-3 text-[12px] font-bold">
          {STEPS.map((label, i) => {
            const n = (i + 1) as 1 | 2 | 3
            const state = result || n < step ? 'done' : n === step ? 'current' : 'next'

            return (
              <li key={label} aria-current={state === 'current' ? 'step' : undefined} className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={cn(
                    'inline-flex size-6 items-center justify-center rounded-full text-[11px] font-black',
                    state === 'done' ? 'bg-success/15 text-success' : state === 'current' ? 'bg-navy text-white' : 'bg-ink-100 text-ink-500',
                  )}
                >
                  {n}
                </span>
                <span className={state === 'current' ? 'text-navy' : 'text-ink-400'}>{label}</span>
              </li>
            )
          })}
        </ol>
      }
      footer={(requestClose) => (
        <>
          <CloseRequest signal={closeSignal} requestClose={requestClose} />
          {result ? (
            <div className="flex flex-wrap justify-end gap-2">
              {attention.length > 0 && file && <EmcButton variant="secondary" onClick={rePreview}>إعادة المعاينة</EmcButton>}
              <EmcButton variant="dark" onClick={onClose}>فتح مخطط المحتوى</EmcButton>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="truncate text-[12px] font-bold text-ink-400">{file?.name ?? ''}</span>
              <div className="flex flex-wrap gap-2">
                {step > 1 && !closeOnly && <EmcButton variant="secondary" onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2) : s))} disabled={busy}>رجوع</EmcButton>}
                {(step === 1 || closeOnly) && <EmcButton variant="secondary" onClick={requestClose} disabled={busy || uploading}>{(closeOnly && step === 2) || readOnly ? 'إغلاق' : 'إلغاء'}</EmcButton>}
                {step === 1 && !readOnly && <EmcButton variant="dark" onClick={() => setStep(2)} disabled={!batch || uploading}>التالي: معاينة ومطابقة</EmcButton>}
                {step === 2 && !closeOnly && <EmcButton variant="dark" onClick={() => setStep(3)} disabled={undecided.length > 0}>التالي: تأكيد الاستيراد</EmcButton>}
                {step === 3 && (
                  <EmcButton variant="dark" onClick={() => void confirm()} loading={busy} disabled={!ack || total === 0}>
                    {total > 0 ? `استيراد ${countLabel(total, NOUNS.draft, 'acc')}` : 'استيراد'}
                  </EmcButton>
                )}
              </div>
            </div>
          )}
        </>
      )}
    >
      {error && (
        <div role="alert" className="mb-4 space-y-1.5 rounded-xl bg-danger/10 px-3 py-2">
          <p className="text-[13px] font-bold text-danger">{error.message}</p>
          {error.cells.length > 0 && (
            <p className="text-[12px] font-bold text-danger">
              الخلايا: <span className="font-latin" dir="ltr">{error.cells.join('، ')}</span>
            </p>
          )}
          {error.repreview && file && <EmcButton size="sm" variant="secondary" onClick={rePreview}>إعادة المعاينة</EmcButton>}
        </div>
      )}

      {result && (
        <div className="space-y-3 py-6 text-center">
          <CheckCircle2 size={40} className="mx-auto text-success" aria-hidden="true" />
          <h3 className="text-lg font-black text-navy">تم الاستيراد</h3>
          <p className="text-[13px] font-bold text-ink-500">
            {resultSentence(result)}
          </p>
          {attention.length > 0 && (
            <div className="mx-auto max-w-xl space-y-2 rounded-2xl bg-accent-50 p-3 text-right ring-1 ring-accent-200" data-testid="import-attention">
              <p className="text-[13px] font-black text-accent-900">صفوف لم تُطبَّق: {attention.length}. أعد المعاينة لتراها بحالتها الحالية.</p>
              <ul className="space-y-1 text-[12px] font-bold text-accent-900">
                {attention.map((r) => (
                  <li key={r.row}>
                    الصف {r.row} · {ATTENTION_RESULTS[r.result]}
                    {r.message ? `: ${r.message}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {!result && step === 1 && readOnly && (
        <p className="flex items-start gap-2 rounded-xl bg-ink-50 px-3 py-3 text-[13px] font-bold text-ink-600 ring-1 ring-ink-100" data-testid="import-read-only">
          <Lock size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
          الاستيراد لمدير الإعلام والتسويق؛ يمكنك الاطلاع على المخطط وتصديره إن كان متاحًا لك.
        </p>
      )}

      {!result && step === 1 && !readOnly && (
        <div className="space-y-4">
          <label
            htmlFor={`${uid}-file`}
            onDragOver={(e) => {
              e.preventDefault()
              setDragOver(true)
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            className={cn(
              'flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-4 py-10 text-center transition focus-within:ring-2 focus-within:ring-brand-600 focus-within:ring-offset-2',
              uploading && 'cursor-wait opacity-70',
              dragOver ? 'border-brand-600 bg-brand-50' : 'border-ink-200 bg-ink-50 hover:border-brand-300',
            )}
          >
            <UploadCloud size={32} className="text-brand-600" aria-hidden="true" />
            <span className="text-[15px] font-black text-navy">اسحب ملف الخطة هنا أو اختره من جهازك</span>
            <span className="text-[12px] font-bold text-ink-400">ملف Excel ‎.xlsx أو ‎.xls · ورقة بأعمدة خطة المحتوى المعتمدة · حتى 2 ميغابايت</span>
            <span className="mt-1 inline-flex min-h-[40px] items-center rounded-xl bg-white px-4 text-[13px] font-black text-navy ring-1 ring-ink-200">اختيار ملف</span>
            <input
              id={`${uid}-file`}
              type="file"
              accept={ACCEPT}
              className="sr-only"
              disabled={uploading}
              onChange={(e) => {
                void pick(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
          {file && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-ink-100">
              <FileSpreadsheet size={22} className="text-success" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-latin text-[13px] font-black text-navy">{file.name}</p>
                <p className="text-[12px] font-bold text-ink-400" role="status">
                  {uploading ? `جارٍ الرفع والقراءة… ${progress}%` : batch ? countLabel(batch.summary.rows, NOUNS.row) : 'تعذّرت القراءة'}
                </p>
              </div>
              {batch && <span className="rounded-full bg-success/10 px-2.5 py-0.5 text-[11px] font-black text-success ring-1 ring-success/30">تمت القراءة</span>}
            </div>
          )}
          <p className="flex items-start gap-2 rounded-xl bg-brand-50 px-3 py-2 text-[13px] font-bold text-brand-700 ring-1 ring-brand-200">
            <Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
            الموعد والسعر ورابط البرنامج تُقرأ من سجل EMC عند المطابقة؛ قيم الملف تُستخدم للمقارنة فقط. لا يُكتب شيء قبل التأكيد.
          </p>
        </div>
      )}

      {!result && step === 2 && batch && identical && (
        <div className="space-y-2 py-8 text-center" data-testid="import-identical">
          <CheckCircle2 size={36} className="mx-auto text-success" aria-hidden="true" />
          <h3 className="text-lg font-black text-navy">لا تغييرات</h3>
          <p className="text-[13px] font-bold text-ink-500">الملف مطابق لما في مخطط المحتوى؛ لا شيء لاستيراده.</p>
        </div>
      )}

      {!result && step === 2 && batch && !identical && (
        <div className="space-y-3">
          {nothingToApply && (
            <p role="status" className="rounded-xl bg-ink-50 px-3 py-2 text-[13px] font-bold text-ink-600 ring-1 ring-ink-100" data-testid="import-nothing">
              لا شيء لاستيراده: كل صفوف الملف بلا تغيير أو لن تُستورد.
            </p>
          )}
          {undecided.length > 0 && (
            <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-accent-50 px-3 py-2 ring-1 ring-accent-200">
              <p className="text-[13px] font-bold text-accent-900">صفوف تحتاج قرارًا قبل المتابعة: {undecided.length}</p>
              <EmcButton size="sm" variant="secondary" onClick={skipUndecided}>تخطّي الصفوف غير المحسومة</EmcButton>
            </div>
          )}
          <ImportPreview batch={batch} choices={choices} onChoice={choose} />
        </div>
      )}

      {!result && step === 3 && batch && (
        <div className="space-y-4" data-testid="import-confirm">
          <dl className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-ink-100 text-[13px]">
            <div className="flex justify-between gap-2"><dt className="font-bold text-ink-500">قطع جديدة ستُنشأ كمسودات</dt><dd className="font-black text-navy">{counts.create}</dd></div>
            <div className="flex justify-between gap-2"><dt className="font-bold text-ink-500">قطع موجودة ستُحدَّث كمسودات</dt><dd className="font-black text-navy">{counts.update}</dd></div>
            {counts.confirmed > 0 && <div className="flex justify-between gap-2"><dt className="font-bold text-ink-500">منها قطع أكّدت تحديثها (معتمدة أو منشورة أو قيد المراجعة)</dt><dd className="font-black text-navy">{counts.confirmed}</dd></div>}
            <div className="flex justify-between gap-2"><dt className="font-bold text-ink-500">صفوف تُتخطّى</dt><dd className="font-black text-navy">{counts.skipped}</dd></div>
            <div className="flex justify-between gap-2 border-t border-ink-100 pt-2"><dt className="font-black text-navy">الإجمالي</dt><dd className="font-black text-navy">{countLabel(total, NOUNS.draft)}</dd></div>
          </dl>
          <label htmlFor={`${uid}-ack`} className="flex items-start gap-2 text-[13px] font-bold text-navy">
            <input id={`${uid}-ack`} type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-1 h-4 w-4 accent-navy" />
            فهمت أن المواد ستُحفظ كمسودات ولن تُنشر قبل اعتمادها
          </label>
        </div>
      )}
    </CenteredDialog>
  )
}
