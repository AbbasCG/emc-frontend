import { AlertTriangle, EyeOff, Image as ImageIcon, Loader2, ShieldCheck } from 'lucide-react'
import RedactionCanvas from './RedactionCanvas'
import { countByCategory, IMAGE_ALERT_AR } from './privateData'
import type { ImageGate } from './useImageGate'

export const IMAGE_SEND_SENTENCE_AR = 'سيُرسل الوصف والصورة المختارة إلى Claude لتحسين الصياغة'

export const PRIVACY_WARNING_AR =
  'راجع الصورة قبل الإرسال. قد تحتوي لقطة الشاشة على بيانات خاصة، مثل أسماء الطلاب أو عناوين البريد أو أرقام الهواتف. ستُرسل الصورة الظاهرة في المعاينة مع وصفك إلى Claude عند التأكيد'

export const OCR_FAILED_AR = 'تعذّر فحص الصورة تلقائيًا. راجعها يدويًا واطمس أي بيانات خاصة قبل الإرسال'

type Props = {
  gate: ImageGate
  /** The attachments the user may pick from (images only), with a thumbnail URL each. */
  choices: ReadonlyArray<{ id: string; name: string; thumb: string }>
  disabled: boolean
  onTextOnly: () => void
}

/** Everything the user sees and does about the screenshot BEFORE anything can be sent. */
export default function ImageGatePanel({ gate, choices, disabled, onTextOnly }: Props) {
  const { scan, size, findings, uncovered, rects } = gate
  const alerts = countByCategory(findings)
  const scanning = scan.state === 'scanning'
  const canPrepare = !disabled && !!size && !scanning && uncovered.length === 0 && !gate.preparing

  return (
    <section aria-label="الصورة المرفقة بالصياغة" className="space-y-3" data-testid="image-gate">
      {/* Permanent: shown whenever the image option is chosen, whatever the scan finds. */}
      <div role="note" data-testid="ai-privacy-warning" className="flex gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-[12px] font-bold leading-relaxed text-amber-900">
        <AlertTriangle size={16} className="mt-0.5 flex-none" aria-hidden="true" />
        <p>{PRIVACY_WARNING_AR}</p>
      </div>
      <p className="text-[12px] font-bold text-deepBlue" data-testid="ai-send-sentence">
        {IMAGE_SEND_SENTENCE_AR}
      </p>

      {gate.selectedId === null ? (
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="mb-2 text-xs font-black text-deepBlue">اختر صورة واحدة من المرفقات</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {choices.map((c) => (
              <button
                key={c.id}
                type="button"
                disabled={disabled}
                onClick={() => gate.choose(c.id)}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white text-right transition hover:border-customBlue focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40 disabled:opacity-50"
              >
                {c.thumb ? <img src={c.thumb} alt="" className="h-24 w-full bg-slate-50 object-cover" /> : <div className="grid h-24 place-items-center bg-slate-50"><ImageIcon size={20} aria-hidden="true" /></div>}
                <span className="block truncate px-2 py-1.5 text-[11px] font-bold text-slate-700">{c.name}</span>
              </button>
            ))}
          </div>
          {choices.length === 1 ? <p className="mt-2 text-[11px] text-slate-500">لا توجد صور مرفقة أخرى. أضف صورة إلى المرفقات ثم افتح النافذة من جديد لاختيارها.</p> : null}
        </div>
      ) : (
        <>
          <div aria-live="polite" className="space-y-2" data-testid="scan-status">
            {scanning ? (
              <p className="flex items-center gap-2 text-xs font-bold text-slate-600">
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                جارٍ فحص الصورة محليًا على جهازك…
              </p>
            ) : null}
            {scan.state === 'failed' ? (
              <p role="alert" data-testid="ocr-failed" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-black text-amber-900">
                {OCR_FAILED_AR}
              </p>
            ) : null}
            {scan.state === 'done' && alerts.length === 0 ? (
              <p className="flex items-center gap-2 text-xs font-bold text-slate-600" data-testid="nothing-detected">
                <ShieldCheck size={14} className="text-emerald-600" aria-hidden="true" />
                لم نرصد بيانات خاصة تلقائيًا. هذا لا يغني عن مراجعتك للصورة بنفسك.
              </p>
            ) : null}
            {alerts.map(({ category, count }) => (
              <p key={category} role="alert" data-testid={`alert-${category}`} className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-black text-rose-800">
                {IMAGE_ALERT_AR[category]}
                {count > 1 ? ` (${count} مواضع)` : ''}
              </p>
            ))}
          </div>

          {gate.unreadable ? (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-black text-rose-800">
              تعذّرت قراءة هذه الصورة. اختر صورة أخرى أو اختر تحسين النص فقط.
            </p>
          ) : size && gate.originalUrl ? (
            <RedactionCanvas src={gate.originalUrl} width={size.width} height={size.height} findings={findings} rects={rects} onChange={gate.setRects} disabled={disabled} />
          ) : (
            <div className="h-40 animate-pulse rounded-xl bg-slate-200" aria-hidden="true" />
          )}

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-500">اسحب فوق الصورة لرسم مربع أسود يخفي أي بيانات خاصة.</span>
            {uncovered.length > 0 ? (
              <button type="button" disabled={disabled} onClick={gate.coverFlagged} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-black text-rose-700 hover:bg-rose-50 disabled:opacity-50">
                <EyeOff size={13} aria-hidden="true" />
                طمس المناطق المرصودة
              </button>
            ) : null}
            {rects.length > 0 ? (
              <button type="button" disabled={disabled} onClick={gate.clearRects} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50">
                مسح كل المربعات
              </button>
            ) : null}
          </div>

          {uncovered.length > 0 ? (
            <p role="status" data-testid="uncovered-notice" className="text-[11px] font-black text-rose-700">
              بقيت {uncovered.length} {uncovered.length === 1 ? 'منطقة مرصودة غير مغطّاة' : 'مناطق مرصودة غير مغطّاة'}. غطِّها بمربع أسود قبل الإرسال.
            </p>
          ) : null}

          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <button
              type="button"
              disabled={!canPrepare}
              onClick={() => void gate.prepare()}
              className="inline-flex items-center gap-2 rounded-xl bg-customBlue px-4 py-2 text-xs font-black text-white transition hover:bg-customBlue/90 disabled:opacity-50"
            >
              {gate.preparing ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <ShieldCheck size={14} aria-hidden="true" />}
              {gate.copy ? 'تحديث النسخة النهائية' : 'تجهيز النسخة النهائية ومعاينتها'}
            </button>
            {gate.prepareError ? (
              <p role="alert" className="mt-2 text-[11px] font-black text-rose-700">
                {gate.prepareError}
              </p>
            ) : null}

            {gate.copy ? (
              <div className="mt-3 space-y-2" data-testid="final-copy">
                <p className="text-xs font-black text-deepBlue">النسخة التي ستُرسل (بعد الطمس)</p>
                {gate.copy.url ? <img src={gate.copy.url} alt="النسخة النهائية من الصورة بعد الطمس" className="mx-auto block h-auto max-h-[40vh] w-auto max-w-full rounded-lg border border-slate-200" /> : null}
                <label className="flex cursor-pointer items-start gap-2 text-xs font-bold text-slate-800">
                  <input type="checkbox" checked={gate.confirmed} disabled={disabled} onChange={(e) => gate.setConfirmed(e.target.checked)} className="mt-0.5 h-4 w-4 accent-customBlue" />
                  <span>راجعت النسخة أعلاه وأوافق على إرسالها مع الوصف إلى Claude</span>
                </label>
              </div>
            ) : (
              <p className="mt-2 text-[11px] text-slate-500">لن يُرسل شيء قبل أن تعاين النسخة النهائية وتؤكّد.</p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={disabled} onClick={() => gate.choose(null)} className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-black text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              اختيار صورة أخرى
            </button>
            <button type="button" disabled={disabled} onClick={onTextOnly} className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-black text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              تحسين النص فقط
            </button>
          </div>
        </>
      )}

      {/* Also reachable from the picker, where the other two options are not shown. */}
      {gate.selectedId === null ? (
        <div>
          <button type="button" disabled={disabled} onClick={onTextOnly} className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-black text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            تحسين النص فقط
          </button>
        </div>
      ) : null}
    </section>
  )
}
