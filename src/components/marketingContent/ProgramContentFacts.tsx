import type { ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import type { ProgramContent, ProgramContentKey, ProgramContentSource } from '@/api/marketingContentApi'

/**
 * What the campaign's program says about itself: description, axes and audience, each with where it was read from (the program
 * record first, else the linked workshop request). A field neither record has is marked plainly, so the team knows what to fill.
 * Renders nothing when the server does not send `program.content` yet.
 */

const SOURCE_LABEL: Record<ProgramContentSource, string> = {
  program: 'من سجل البرنامج',
  workshop_request: 'من طلب الورشة',
}

const MISSING = 'غير مسجّل في البرنامج ولا في طلب الورشة'

function Row({ label, source, missing, children }: { label: string; source: ProgramContentSource | null; missing: boolean; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[10.5rem_minmax(0,1fr)] sm:gap-3">
      <dt className="flex flex-wrap items-center gap-1.5 self-start pt-0.5 text-[12px] font-black text-ink-500">
        {label}
        {!missing && source && (
          <span className="rounded-full bg-white px-1.5 py-px text-[10px] font-black text-ink-500 ring-1 ring-ink-200">{SOURCE_LABEL[source]}</span>
        )}
      </dt>
      <dd className="min-w-0 text-[13px] font-semibold leading-relaxed text-navy">
        {missing ?
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-accent-50 px-2 py-0.5 text-[12px] font-bold text-accent-900 ring-1 ring-accent-200">
            <AlertTriangle size={13} aria-hidden="true" />
            {MISSING}
          </span>
        : children}
      </dd>
    </div>
  )
}

export default function ProgramContentFacts({ content }: { content: ProgramContent | null | undefined }) {
  if (!content) return null
  const missing = (k: ProgramContentKey) => content.missing.includes(k)

  return (
    <dl className="space-y-2.5 rounded-xl bg-ink-50 px-3 py-2.5 ring-1 ring-ink-100" data-testid="program-content-facts">
      <Row label="الوصف" source={content.description.source} missing={missing('description')}>
        <p className="whitespace-pre-wrap break-words">{content.description.value}</p>
      </Row>
      <Row label="المحاور" source={content.axes.source} missing={missing('axes')}>
        <ul className="list-disc space-y-0.5 ps-4 marker:text-ink-300">
          {content.axes.value.map((a, i) => <li key={`${i}-${a}`} className="break-words">{a}</li>)}
        </ul>
      </Row>
      <Row label="الفئة المستهدفة" source={content.audience.source} missing={missing('audience')}>
        <p className="whitespace-pre-wrap break-words">{content.audience.value}</p>
      </Row>
    </dl>
  )
}
