import { useId } from 'react'
import { Link } from 'react-router'
import { AlertCircle, ExternalLink, Loader2, ListChecks, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import { BTN_SECONDARY, CARD, FOCUS_RING } from '@/components/aiDraft/styles'
import { ContactDataAlert, ContactRemovedNote } from '@/components/aiDraft/InlineDraftSuggestions'
import { AiSuggestionBadge } from './ProgramFieldAssist'
import { CONTACT_SOURCE_LABEL, type AssistField, type ProgramAiAssist } from './useProgramAiAssist'

/** AI notes to check (needs_confirmation). The request's proposals (date, price, trainer) sit next to their own fields. */
export function AiNotesPanel({ notes }: { notes: string[] }) {
  if (notes.length === 0) return null
  return (
    <section aria-label="ملاحظات للتأكد منها" data-testid="needs-decision" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold leading-relaxed text-amber-950">
      <p className="flex flex-wrap items-center gap-2 font-black text-amber-900">
        <ListChecks size={15} aria-hidden="true" />
        ملاحظات للتأكد منها <AiSuggestionBadge />
      </p>
      <ul className="mt-1 list-disc space-y-0.5 ps-5" data-testid="needs-decision-notes">
        {notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </section>
  )
}

const STEP_NAME: Record<number, string> = { 1: 'الخطوة 1', 2: 'الخطوة 2', 3: 'الخطوة 3', 4: 'الخطوة 4' }

/**
 * Step 1 of the program form: where the draft came from (the request, with a link to it), the AI notes, and «اقتراح تعبئة
 * الحقول» (idea box + button + «تطبيق الاقتراحات على الحقول الفارغة»). The suggestions themselves are shown INSIDE their
 * fields, each in its own step; here only a one-line pointer says which steps hold them. Renders nothing when neither a
 * request nor the AI helper is available.
 */
export function ProgramAiAssistPanel({
  assist,
  stepOf,
  ideaInputId,
  onEditContact,
}: {
  assist: ProgramAiAssist
  /** The form step that shows a field (for the pointer «الاقتراحات داخل حقولها: …»). */
  stepOf?: (field: AssistField) => number
  /** id for the idea textarea (so «تنقيح النص» can focus it). */
  ideaInputId?: string
  /** «تنقيح النص»: take the manager to the text that holds the contact data. */
  onEditContact?: () => void
}) {
  const autoId = useId()
  const ideaId = ideaInputId ?? autoId
  const ideaHintId = useId()
  const { source, canUseAi } = assist
  if (source.status === 'none' && !canUseAi) return null

  const requestLink = source.status === 'ready' ? `/dashboard/admin/workshop-requests/${source.requestId}` : null
  const steps = stepOf ? [...new Set(assist.visibleFields.map(stepOf))].sort((a, b) => a - b) : []

  return (
    <div className="space-y-3" data-testid="program-ai-assist">
      {source.status !== 'none' ?
        <div className={cn(CARD, 'flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-700')} data-testid="program-source">
          {source.status === 'loading' ?
            <span className="inline-flex items-center gap-2" role="status">
              <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
              جارٍ تحميل بيانات طلب الورشة…
            </span>
          : source.status === 'ready' ?
            <span>
              مسودة ورشة جديدة من طلب الورشة #{source.requestId}
              {source.prefill.request.programName ? ` — ${source.prefill.request.programName}` : ''}. لن يُحفظ شيء قبل الضغط على زر الحفظ.
            </span>
          : <span className="inline-flex items-center gap-2 text-amber-800" role="status">
              <AlertCircle size={14} aria-hidden="true" />
              {source.status === 'forbidden' ?
                'لا تملك صلاحية الاطلاع على طلب الورشة، فلن تُربط المسودة به ولم تُعبّأ الحقول منه. يمكنك إكمال النموذج يدويًا.'
              : source.status === 'missing' ?
                'لم يعد طلب الورشة المرتبط متاحًا، فلن تُربط المسودة به. يمكنك إكمال النموذج يدويًا.'
              : 'تعذّر تحميل بيانات طلب الورشة الآن. يمكنك إكمال النموذج يدويًا.'}
            </span>
          }
          {requestLink ?
            <Link to={requestLink} target="_blank" rel="noreferrer" className={cn('inline-flex items-center gap-1 rounded-lg text-xs font-black text-customBlue underline-offset-2 hover:underline', FOCUS_RING)}>
              الطلب الأصلي
              <ExternalLink size={12} aria-hidden="true" />
            </Link>
          : null}
        </div>
      : null}

      <AiNotesPanel notes={assist.notes} />

      {canUseAi ?
        <section aria-labelledby={`${ideaId}-h`} className="rounded-2xl border border-dashed border-deepBlue/30 bg-slate-50 p-4">
          <p id={`${ideaId}-h`} className="flex items-center gap-2 text-xs font-black text-deepBlue">
            <Sparkles size={15} className="text-customBlue" aria-hidden="true" />
            اقتراح تعبئة الحقول
          </p>
          <label htmlFor={ideaId} className="mt-2 block text-[11px] font-black text-deepBlue">
            فكرة مختصرة عن البرنامج {assist.ideaRequired ? '' : '(اختياري)'}
          </label>
          <textarea
            id={ideaId}
            value={assist.idea}
            onChange={(e) => assist.setIdea(e.target.value.slice(0, assist.maxIdeaChars))}
            rows={2}
            maxLength={assist.maxIdeaChars}
            aria-describedby={ideaHintId}
            className={cn('mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800', FOCUS_RING)}
            placeholder="مثال: ورشة عملية لموظفي الموارد البشرية عن كتابة الوصف الوظيفي"
          />
          <p id={ideaHintId} className="mt-1 text-[10px] font-bold text-slate-500">
            يظهر كل اقتراح داخل حقله في خطوته لتراجعه؛ لا يتغيّر نصّك ولا يُحفظ البرنامج إلا بقرارك.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void assist.suggest()}
              disabled={assist.busy || (assist.ideaRequired && !assist.idea.trim())}
              className={cn(BTN_SECONDARY, 'border-deepBlue/30 text-deepBlue')}
            >
              {assist.busy ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Sparkles size={14} aria-hidden="true" />}
              اقتراح تعبئة الحقول
            </button>
            {assist.visibleCount > 0 ?
              <button type="button" onClick={assist.applyToEmpty} disabled={assist.emptyTargets.length === 0} className={BTN_SECONDARY}>
                تطبيق الاقتراحات على الحقول الفارغة
              </button>
            : null}
          </div>
          {steps.length > 0 ?
            <p className="mt-2 text-[11px] font-bold text-slate-600" data-testid="program-ai-steps">
              الاقتراحات معروضة داخل حقولها في: {steps.map((s) => STEP_NAME[s] ?? `الخطوة ${s}`).join('، ')}
            </p>
          : null}
          {assist.requestContact && !assist.contactRemoved ?
            <p className="mt-2 text-[11px] font-bold text-slate-600" data-testid="program-ai-request-contact-note">
              تُزال بيانات التواصل الواردة في الطلب تلقائيًا قبل الإرسال
            </p>
          : null}
          {assist.contactRemoved ? <ContactRemovedNote className="mt-2" /> : null}
          <div aria-live="polite">
            {assist.contactAlert ?
              <div className="mt-3">
                <ContactDataAlert onEditText={onEditContact} onUseCleaned={() => void assist.suggest({ cleaned: true })} />
                <p className="mt-1 text-[10px] font-bold text-slate-500" data-testid="program-ai-contact-where">
                  في: {assist.contactSources.map((s) => CONTACT_SOURCE_LABEL[s]).join('، ')}
                </p>
              </div>
            : null}
          </div>
          {assist.error ?
            <p className="mt-2 flex items-start gap-1.5 text-[11px] font-bold text-amber-800" data-testid="program-ai-error">
              <AlertCircle size={13} className="mt-0.5 flex-none" aria-hidden="true" />
              {assist.error}
            </p>
          : null}
        </section>
      : null}

      <p className="sr-only" aria-live="polite" data-testid="program-ai-announcer">
        {assist.announcement}
      </p>
    </div>
  )
}
