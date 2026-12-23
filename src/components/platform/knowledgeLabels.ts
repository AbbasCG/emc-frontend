import type { KnowledgeArticleType, KnowledgeStatus, KnowledgeVisibility } from '@/types/platform'

/**
 * Who reads an article of each audience: KnowledgeArticleAccess on the server is the rule, these words only describe it.
 * Drafts and archived articles are not shown outside the admin pages whatever the audience.
 */
export const VISIBILITY_OPTIONS: { value: KnowledgeVisibility; label: string; hint: string }[] = [
  { value: 'public', label: 'عام', hint: 'يراه الجميع، ومنهم الزوّار غير المسجّلين.' },
  { value: 'internal', label: 'داخلي — فريق EMC', hint: 'يراه حسابات فريق EMC فقط؛ لا يراه الطالب أو الشريك أو السفير.' },
  { value: 'department', label: 'قسم محدد', hint: 'يراه قائد القسم المختار وأعضاؤه النشطون، والإدارة.' },
]

/**
 * `role_based` is accepted by the API but the platform stores no list of roles: only the admin tier reads such an article.
 * It is not offered for a new choice; an article already saved with it keeps it and the editor says what it means.
 */
export const ROLE_BASED_OPTION = {
  value: 'role_based' as const,
  label: 'حسب الدور — الإدارة فقط',
  hint: 'لا يمكن حاليًا تحديد أدوار بعينها لمقال؛ هذا الخيار يجعل المقال مرئيًا للإدارة فقط. اختر جمهورًا آخر لتوسيعه.',
}

/** The short words of the audience badge (VisibilityBadge reads them from here: one owner for the knowledge labels). */
export const VISIBILITY_LABELS: Record<KnowledgeVisibility, string> = {
  public: 'عام',
  internal: 'داخلي',
  department: 'قسم محدد',
  role_based: 'الإدارة فقط',
}

export const STATUS_OPTIONS: { value: KnowledgeStatus; label: string }[] = [
  { value: 'draft', label: 'مسودة' },
  { value: 'published', label: 'منشور' },
  { value: 'archived', label: 'مؤرشف' },
]

export const TYPE_OPTIONS: { value: KnowledgeArticleType; label: string }[] = [
  { value: 'guide', label: 'دليل' },
  { value: 'policy', label: 'سياسة' },
  { value: 'sop', label: 'إجراء تشغيل معياري' },
  { value: 'template', label: 'نموذج' },
  { value: 'report', label: 'تقرير' },
  { value: 'lesson_learned', label: 'درس مستفاد' },
  { value: 'training_material', label: 'مادة تدريبية' },
  { value: 'internal_note', label: 'ملاحظة داخلية' },
]

export const STATUS_LABELS: Record<KnowledgeStatus, string> = Object.fromEntries(
  STATUS_OPTIONS.map((o) => [o.value, o.label]),
) as Record<KnowledgeStatus, string>
