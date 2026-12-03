import type { HTMLAttributes, ReactNode } from 'react'
import { Check, Eraser, EyeOff, FileText, Image as ImageIcon, Loader2, Lock, RefreshCw, ScanSearch, ShieldAlert, ShieldCheck, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'
import RedactionCanvas from './RedactionCanvas'
import { BTN_SECONDARY, CARD, FOCUS_RING } from './styles'
import { SectionHeading, ToggleRow } from './parts'
import { countByCategory, IMAGE_ALERT_AR } from './privateData'
import type { ImageGate } from './useImageGate'

export const IMAGE_SEND_SENTENCE_AR = 'سيُرسل الوصف والصورة المختارة للذكاء الاصطناعي لتحسين الصياغة'

export const PRIVACY_WARNING_AR =
  'راجع الصورة قبل الإرسال. قد تحتوي لقطة الشاشة على بيانات خاصة، مثل أسماء الطلاب أو عناوين البريد أو أرقام الهواتف. ستُرسل الصورة الظاهرة في المعاينة مع وصفك للذكاء الاصطناعي عند التأكيد'

export const OCR_FAILED_AR = 'تعذّر فحص الصورة تلقائيًا. راجعها يدويًا واطمس أي بيانات خاصة قبل الإرسال'

type Props = {
  gate: ImageGate
  /** The attachments the user may pick from (images only), with a thumbnail URL each. */
  choices: ReadonlyArray<{ id: string; name: string; thumb: string }>
  disabled: boolean
  onTextOnly: () => void
}

type StepState = 'done' | 'current' | 'pending'

const STEP_STATE_AR: Record<StepState, string> = { done: 'مكتملة', current: 'الخطوة الحالية', pending: 'لم تبدأ بعد' }

/** فحص → طمس → مراجعة النسخة النهائية: where the user is, derived from the gate (nothing is stored). */
function Stepper({ steps }: { steps: ReadonlyArray<{ label: string; state: StepState }> }) {
  return (
    <ol className="grid grid-cols-3 gap-2" data-testid="gate-steps">
      {steps.map((s, i) => (
        <li
          key={s.label}
          aria-current={s.state === 'current' ? 'step' : undefined}
          className={cn(
            'flex min-w-0 flex-col items-center gap-1.5 rounded-xl border px-2 py-2.5 text-center sm:flex-row sm:justify-center sm:gap-2 sm:text-start',
            s.state === 'current' && 'border-customBlue/40 bg-customBlue/[0.07] text-deepBlue',
            s.state === 'done' && 'border-emerald-200 bg-emerald-50 text-emerald-800',
            s.state === 'pending' && 'border-slate-200 bg-white text-slate-500',
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'grid h-6 w-6 flex-none place-items-center rounded-full text-[11px] font-black',
              s.state === 'current' && 'bg-customBlue text-white',
              s.state === 'done' && 'bg-emerald-600 text-white',
              s.state === 'pending' && 'bg-slate-100 text-slate-500',
            )}
          >
            {s.state === 'done' ? <Check size={13} strokeWidth={3.5} /> : i + 1}
          </span>
          <span className="min-w-0 text-[11px] font-black leading-snug">
            {s.label}
            <span className="sr-only"> ({STEP_STATE_AR[s.state]})</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

/** A compact status row: icon + one line of text, tinted by tone. */
function Notice({ tone, icon: Icon, spin = false, children, ...rest }: { tone: 'rose' | 'amber' | 'slate' | 'emerald'; icon: typeof Lock; spin?: boolean; children: ReactNode } & HTMLAttributes<HTMLDivElement>) {
  const tones = {
    rose: 'border-rose-200 bg-rose-50 text-rose-800',
    amber: 'border-amber-300 bg-amber-50 text-amber-900',
    slate: 'border-slate-200 bg-slate-50 text-slate-700',
    emerald: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  } as const

  return (
    <div className={cn('flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-bold leading-relaxed', tones[tone])} {...rest}>
      <Icon size={15} className={cn('mt-0.5 flex-none', spin && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />
      <span className="min-w-0 flex-1">{children}</span>
    </div>
  )
}

/** Everything the user sees and does about the screenshot BEFORE anything can be sent. */
export default function ImageGatePanel({ gate, choices, disabled, onTextOnly }: Props) {
  const { scan, size, findings, uncovered, rects } = gate
  const alerts = countByCategory(findings)
  const scanning = scan.state === 'scanning'
  const canPrepare = !disabled && !!size && !scanning && uncovered.length === 0 && !gate.preparing

  const scanFinished = scan.state === 'done' || scan.state === 'failed'
  const steps: Array<{ label: string; state: StepState }> = [
    { label: 'فحص', state: scanFinished ? 'done' : 'current' },
    { label: 'طمس', state: !scanFinished ? 'pending' : uncovered.length === 0 ? 'done' : 'current' },
    { label: 'مراجعة النسخة النهائية', state: !scanFinished || uncovered.length > 0 ? 'pending' : gate.copy && gate.confirmed ? 'done' : 'current' },
  ]

  return (
    <section aria-label="الصورة المرفقة بالصياغة" className="space-y-3" data-testid="image-gate">
      {/* Permanent: shown whenever the image option is chosen, whatever the scan finds. */}
      <div role="note" data-testid="ai-privacy-warning" className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-bold leading-relaxed text-amber-900">
        <span aria-hidden="true" className="grid h-8 w-8 flex-none place-items-center rounded-xl bg-amber-100 text-amber-800">
          <ShieldAlert size={18} />
        </span>
        <p className="min-w-0 flex-1 pt-1">{PRIVACY_WARNING_AR}</p>
      </div>

      <p className="flex items-center gap-2 px-1 text-xs font-bold text-deepBlue" data-testid="ai-send-sentence">
        <Lock size={13} className="flex-none text-customBlue" aria-hidden="true" />
        <span>{IMAGE_SEND_SENTENCE_AR}</span>
      </p>

      {gate.selectedId === null ? (
        <div className={CARD}>
          <SectionHeading icon={ImageIcon}>اختر صورة واحدة من المرفقات</SectionHeading>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {choices.map((c) => (
              <button
                key={c.id}
                type="button"
                disabled={disabled}
                onClick={() => gate.choose(c.id)}
                className={cn('min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white text-start transition-colors hover:border-customBlue disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none', FOCUS_RING)}
              >
                {c.thumb ? (
                  <img src={c.thumb} alt="" className="h-24 w-full bg-slate-100 object-cover" />
                ) : (
                  <div className="grid h-24 place-items-center bg-slate-100 text-slate-500">
                    <ImageIcon size={20} aria-hidden="true" />
                  </div>
                )}
                <span className="block truncate px-2.5 py-2 text-[11px] font-bold text-slate-700">{c.name}</span>
              </button>
            ))}
          </div>
          {choices.length === 1 ? <p className="mt-3 text-[11px] font-medium text-slate-600">لا توجد صور مرفقة أخرى. أضف صورة إلى المرفقات ثم افتح النافذة من جديد لاختيارها.</p> : null}
        </div>
      ) : (
        <>
          {gate.unreadable ? null : <Stepper steps={steps} />}

          <div aria-live="polite" className="space-y-2" data-testid="scan-status">
            {scanning ? (
              <Notice tone="slate" icon={Loader2} spin>
                جارٍ فحص الصورة محليًا على جهازك…
              </Notice>
            ) : null}
            {scan.state === 'failed' ? (
              <Notice tone="amber" icon={TriangleAlert} role="alert" data-testid="ocr-failed">
                {OCR_FAILED_AR}
              </Notice>
            ) : null}
            {scan.state === 'done' && alerts.length === 0 ? (
              <Notice tone="emerald" icon={ShieldCheck} data-testid="nothing-detected">
                لم نرصد بيانات خاصة تلقائيًا. هذا لا يغني عن مراجعتك للصورة بنفسك.
              </Notice>
            ) : null}
            {alerts.map(({ category, count }) => (
              <Notice key={category} tone="rose" icon={ScanSearch} role="alert" data-testid={`alert-${category}`}>
                {IMAGE_ALERT_AR[category]}
                {count > 1 ? ` (${count} مواضع)` : ''}
              </Notice>
            ))}
          </div>

          {gate.unreadable ? (
            <Notice tone="rose" icon={TriangleAlert} role="alert">
              تعذّرت قراءة هذه الصورة. اختر صورة أخرى أو اختر تحسين النص فقط.
            </Notice>
          ) : (
            <div className={cn(CARD, 'space-y-3')}>
              <SectionHeading icon={EyeOff}>معاينة الصورة وطمس البيانات الخاصة</SectionHeading>
              {size && gate.originalUrl ? (
                <div className="rounded-xl bg-slate-100 p-2">
                  <RedactionCanvas src={gate.originalUrl} width={size.width} height={size.height} findings={findings} rects={rects} onChange={gate.setRects} disabled={disabled} />
                </div>
              ) : (
                <div className="flex h-40 items-center justify-center gap-2 rounded-xl bg-slate-100 text-xs font-bold text-slate-600" aria-hidden="true">
                  <Loader2 size={16} className="animate-spin motion-reduce:animate-none" />
                </div>
              )}
              <p className="text-[11px] font-medium leading-relaxed text-slate-600">اسحب فوق الصورة لرسم مربع أسود يخفي أي بيانات خاصة.</p>

              {uncovered.length > 0 ? (
                <Notice tone="rose" icon={TriangleAlert} role="status" data-testid="uncovered-notice">
                  بقيت {uncovered.length} {uncovered.length === 1 ? 'منطقة مرصودة غير مغطّاة' : 'مناطق مرصودة غير مغطّاة'}. غطِّها بمربع أسود قبل الإرسال.
                </Notice>
              ) : null}

              <div className="flex flex-wrap gap-2">
                {uncovered.length > 0 ? (
                  <button type="button" disabled={disabled} onClick={gate.coverFlagged} className={cn(BTN_SECONDARY, 'border-rose-300 text-rose-700 hover:border-rose-400 hover:bg-rose-50')}>
                    <EyeOff size={14} aria-hidden="true" />
                    طمس المناطق المرصودة
                  </button>
                ) : null}
                {rects.length > 0 ? (
                  <button type="button" disabled={disabled} onClick={gate.clearRects} className={BTN_SECONDARY}>
                    <Eraser size={14} aria-hidden="true" />
                    مسح كل المربعات
                  </button>
                ) : null}
                <button type="button" disabled={disabled} onClick={() => gate.choose(null)} className={BTN_SECONDARY}>
                  <RefreshCw size={14} aria-hidden="true" />
                  اختيار صورة أخرى
                </button>
                <button type="button" disabled={disabled} onClick={onTextOnly} className={BTN_SECONDARY}>
                  <FileText size={14} aria-hidden="true" />
                  تحسين النص فقط
                </button>
              </div>
            </div>
          )}

          {gate.unreadable ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={disabled} onClick={() => gate.choose(null)} className={BTN_SECONDARY}>
                <RefreshCw size={14} aria-hidden="true" />
                اختيار صورة أخرى
              </button>
              <button type="button" disabled={disabled} onClick={onTextOnly} className={BTN_SECONDARY}>
                <FileText size={14} aria-hidden="true" />
                تحسين النص فقط
              </button>
            </div>
          ) : (
            <div className={cn(CARD, 'space-y-3')}>
              <SectionHeading icon={ShieldCheck}>النسخة النهائية قبل الإرسال</SectionHeading>
              <button
                type="button"
                disabled={!canPrepare}
                onClick={() => void gate.prepare()}
                className={cn(
                  'inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-customBlue px-4 text-xs font-black text-white transition-colors hover:bg-customBlue/90 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none sm:w-auto',
                  FOCUS_RING,
                )}
              >
                {gate.preparing ? <Loader2 size={15} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <ShieldCheck size={15} aria-hidden="true" />}
                {gate.copy ? 'تحديث النسخة النهائية' : 'تجهيز النسخة النهائية ومعاينتها'}
              </button>
              {gate.prepareError ? (
                <Notice tone="rose" icon={TriangleAlert} role="alert">
                  {gate.prepareError}
                </Notice>
              ) : null}

              {gate.copy ? (
                <div className="space-y-3" data-testid="final-copy">
                  <p className="text-xs font-black text-deepBlue">النسخة التي ستُرسل (بعد الطمس)</p>
                  {gate.copy.url ? (
                    <div className="rounded-xl bg-slate-100 p-2">
                      <img src={gate.copy.url} alt="النسخة النهائية من الصورة بعد الطمس" className="mx-auto block h-auto max-h-[32vh] w-auto max-w-full rounded-lg border border-slate-200 bg-white object-contain" />
                    </div>
                  ) : null}
                  <ToggleRow checked={gate.confirmed} disabled={disabled} onChange={gate.setConfirmed}>
                    راجعت النسخة أعلاه وأوافق على إرسالها مع الوصف للذكاء الاصطناعي
                  </ToggleRow>
                </div>
              ) : (
                <p className="text-[11px] font-medium text-slate-600">لن يُرسل شيء قبل أن تعاين النسخة النهائية وتؤكّد.</p>
              )}
            </div>
          )}
        </>
      )}

      {/* Also reachable from the picker, where the other options are not shown. */}
      {gate.selectedId === null ? (
        <div>
          <button type="button" disabled={disabled} onClick={onTextOnly} className={BTN_SECONDARY}>
            <FileText size={14} aria-hidden="true" />
            تحسين النص فقط
          </button>
        </div>
      ) : null}
    </section>
  )
}
