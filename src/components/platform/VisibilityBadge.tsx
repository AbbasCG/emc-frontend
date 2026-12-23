import type { DocumentVisibility, KnowledgeStatus, KnowledgeVisibility } from '@/types/platform'
import { STATUS_LABELS, VISIBILITY_LABELS } from './knowledgeLabels'

type Props =
  | { variant: 'knowledge_visibility'; value: KnowledgeVisibility }
  | { variant: 'knowledge_status'; value: KnowledgeStatus }
  | { variant: 'document_visibility'; value: DocumentVisibility }

const styles: Record<string, string> = {
  public: 'bg-emerald-50 text-emerald-800 ring-emerald-100',
  internal: 'bg-sky-50 text-sky-900 ring-sky-100',
  department: 'bg-indigo-50 text-indigo-900 ring-indigo-100',
  role_based: 'bg-slate-100 text-slate-700 ring-slate-200',
  archived: 'bg-slate-100 text-slate-600 ring-slate-200',
  published: 'bg-emerald-50 text-emerald-800 ring-emerald-100',
  draft: 'bg-amber-50 text-amber-900 ring-amber-100',
  management: 'bg-violet-50 text-violet-900 ring-violet-100',
  partner: 'bg-orange-50 text-deepBlue ring-orange-100',
}

/** Knowledge labels come from knowledgeLabels.ts (their only owner); the document ones live here. */
const DOCUMENT_LABELS: Record<DocumentVisibility, string> = {
  internal: 'داخلي',
  management: 'ملفات الإدارة',
  partner: 'شركاء',
}

function labelOf(props: Props): string {
  if (props.variant === 'knowledge_visibility') return VISIBILITY_LABELS[props.value] ?? props.value
  if (props.variant === 'knowledge_status') return STATUS_LABELS[props.value] ?? props.value
  return DOCUMENT_LABELS[props.value] ?? props.value
}

export default function VisibilityBadge(props: Props) {
  const key = props.value
  return (
    <span
      className={[
        'inline-flex items-center rounded-lg px-2.5 py-0.5 text-[11px] font-black ring-1 ring-inset',
        styles[key] ?? 'bg-slate-50 text-slate-700 ring-slate-100',
      ].join(' ')}
    >
      {labelOf(props)}
    </span>
  )
}
