import { useId } from 'react'
import { Link } from 'react-router'
import { AlertCircle, ExternalLink, Loader2, ListChecks, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import { BTN_SECONDARY, CARD, FOCUS_RING } from '@/components/aiDraft/styles'
import type { PrefillNeedsDecision } from '@/api/workshopRequestsApi'
import { AiSuggestionBadge } from './ProgramFieldAssist'
import type { ProgramAiAssist } from './useProgramAiAssist'

const ORDINAL = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس']

function formatDate(raw: string | null): string {
  if (!raw) return ''
  const day = raw.slice(0, 10)
  const d = new Date(`${day}T12:00:00`)
  if (Number.isNaN(d.getTime())) return day
  return new Intl.DateTimeFormat('ar', { year: 'numeric', month: 'long', day: 'numeric', numberingSystem: 'latn' }).format(d)
}

function DecisionItem({ item }: { item: PrefillNeedsDecision }) {
  if (item.field === 'schedule') {
    return (
      <li data-testid="needs-decision-schedule">
        <p className="font-black text-amber-900">{item.labelAr}</p>
        <ul className="mt-1 space-y-0.5">
          {item.options.map((o) => (
            <li key={o.option} className="flex flex-wrap items-center gap-x-2">
              <span>الخيار {ORDINAL[o.option - 1] ?? o.option}:</span>
              <span className="tabular-nums" dir="auto">{[formatDate(o.date), o.time].filter(Boolean).join(' · ')}</span>
              {item.selectedOption === o.option ? <span className="rounded-full bg-amber-100 px-1.5 text-[10px] font-black text-amber-900">المختار في الطلب</span> : null}
            </li>
          ))}
        </ul>
      </li>
    )
  }
  if (item.field === 'price') {
    return (
      <li data-testid="needs-decision-price">
        <span className="font-black text-amber-900">{item.labelAr}: </span>
        {item.type === 'free' ? 'مجاني' : `مدفوع${item.amount != null ? ` — ${item.amount} ريال` : ''}`}
      </li>
    )
  }
  return (
    <li data-testid="needs-decision-instructor">
      <span className="font-black text-amber-900">{item.labelAr}: </span>
      {item.name}
      {item.jobTitle ? ` — ${item.jobTitle}` : ''}
    </li>
  )
}

/** «يحتاج تحديدًا»: values to confirm through the form's own steps — never written into the date / price / trainer fields. */
export function NeedsDecisionPanel({ items, notes }: { items: PrefillNeedsDecision[]; notes: string[] }) {
  if (items.length === 0 && notes.length === 0) return null
  return (
    <section aria-label="يحتاج تحديدًا" data-testid="needs-decision" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold leading-relaxed text-amber-950">
      <p className="flex items-center gap-2 text-xs font-black text-amber-900">
        <ListChecks size={15} aria-hidden="true" />
        يحتاج تحديدًا
      </p>
      {items.length > 0 ?
        <>
          <p className="mt-1 text-[11px] font-bold text-amber-900/80">
            قيم مقترحة في الطلب للتأكيد، لا تُكتب في الحقول تلقائيًا: اعتمد الموعد والسعر من خطواتهما، وعيّن المدرب أو ادعُه من خطوة «المدرب والجدولة».
          </p>
          <ul className="mt-2 space-y-2">
            {items.map((item) => (
              <DecisionItem key={item.field} item={item} />
            ))}
          </ul>
        </>
      : null}
      {notes.length > 0 ?
        <div className="mt-3">
          <p className="flex items-center gap-2 font-black text-amber-900">
            ملاحظات للتأكد منها <AiSuggestionBadge />
          </p>
          <ul className="mt-1 list-disc space-y-0.5 ps-5" data-testid="needs-decision-notes">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      : null}
    </section>
  )
}

/**
 * Step 1 of the program form: where the draft came from (the request, with a link to it), what still needs a decision,
 * and «اقتراح تعبئة الحقول». Renders nothing when neither a request nor the AI helper is available.
 */
export function ProgramAiAssistPanel({ assist }: { assist: ProgramAiAssist }) {
  const ideaId = useId()
  const ideaHintId = useId()
  const { source, canUseAi } = assist
  if (source.status === 'none' && !canUseAi) return null

  const requestLink = source.status === 'ready' ? `/dashboard/admin/workshop-requests/${source.requestId}` : null

  return (
    <div className="space-y-3" data-testid="program-ai-assist">
      {source.status !== 'none' ?
        <div className={cn(CARD, 'flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-700')}>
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
                'لا تملك صلاحية الاطلاع على طلب الورشة، فلم تُعبّأ الحقول منه. يمكنك إكمال النموذج يدويًا.'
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

      <NeedsDecisionPanel items={assist.needsDecision} notes={assist.notes} />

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
            تظهر الاقتراحات بجانب كل حقل لتراجعها؛ لا يتغيّر نصّك ولا يُحفظ البرنامج إلا بقرارك.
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
