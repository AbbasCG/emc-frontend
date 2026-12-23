import { useEffect, type ReactNode } from 'react'
import type { KnowledgeOption } from '@/api/knowledgeApi'
import type { KnowledgeArticleForm, KnowledgeArticleType, KnowledgeStatus, KnowledgeVisibility } from '@/types/platform'
import { ROLE_BASED_OPTION, STATUS_OPTIONS, TYPE_OPTIONS, VISIBILITY_OPTIONS } from './knowledgeLabels'
import type { OptionsState } from './useArticleEditorOptions'

type Props = {
  value: KnowledgeArticleForm
  onChange: (next: KnowledgeArticleForm) => void
  categories: KnowledgeOption[]
  departments: KnowledgeOption[]
  categoriesState?: OptionsState
  departmentsState?: OptionsState
  /** create: the server makes the slug when it is empty; edit: the saved slug is the article's current link. */
  mode?: 'create' | 'edit'
  /** Arabic message per field (keys of KnowledgeArticleForm; the API's `content` is `body`). */
  errors?: Record<string, string>
  /** On an edit: the audience the article was saved with (a saved department is not returned by the API). */
  savedVisibility?: KnowledgeVisibility
}

const NO_ERRORS: Record<string, string> = {}

/** Field order on screen, to focus the first one a failed save points at. */
const FIELD_IDS: [keyof KnowledgeArticleForm, string][] = [
  ['title', 'ka-title'],
  ['slug', 'ka-slug'],
  ['excerpt', 'ka-excerpt'],
  ['body', 'ka-body'],
  ['category_id', 'ka-category'],
  ['type', 'ka-type'],
  ['status', 'ka-status'],
  ['visibility', 'ka-visibility'],
  ['department_id', 'ka-department'],
  ['tags_text', 'ka-tags'],
]

const INPUT =
  'w-full rounded-xl border px-3 py-2.5 text-sm font-bold text-deepBlue outline-none ring-customBlue/30 focus:ring-2'

function inputClass(error?: string) {
  return `${INPUT} ${error ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200'}`
}

function Field({ id, label, error, hint, children, className }: {
  id: string
  label: string
  error?: string
  hint?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-xs font-black text-slate-500">
        {label}
      </label>
      {children}
      {hint && !error && <p id={`${id}-hint`} className="mt-1 text-[11px] font-bold leading-5 text-slate-400">{hint}</p>}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-[11px] font-black leading-5 text-rose-700">
          {error}
        </p>
      )}
    </div>
  )
}

function described(id: string, error?: string, hint?: unknown) {
  if (error) return `${id}-error`
  return hint ? `${id}-hint` : undefined
}

export default function ArticleEditor({
  value,
  onChange,
  categories,
  departments,
  categoriesState = 'ready',
  departmentsState = 'ready',
  mode = 'create',
  errors = NO_ERRORS,
  savedVisibility,
}: Props) {
  // A failed save sets a fresh errors object: move the focus to the first field it points at.
  useEffect(() => {
    const first = FIELD_IDS.find(([key]) => errors[key === 'tags_text' ? 'tags' : key])
    if (first) document.getElementById(first[1])?.focus()
  }, [errors])

  const set = <K extends keyof KnowledgeArticleForm>(key: K, v: KnowledgeArticleForm[K]) => onChange({ ...value, [key]: v })

  const visibilityOptions =
    value.visibility === 'role_based' || savedVisibility === 'role_based'
      ? [...VISIBILITY_OPTIONS, ROLE_BASED_OPTION]
      : VISIBILITY_OPTIONS
  const visibilityHint = visibilityOptions.find((o) => o.value === value.visibility)?.hint
  // An article saved for a department keeps that department when none is picked (the API does not say which one it is).
  const canKeepSavedDepartment = savedVisibility === 'department'
  const departmentUnknown = canKeepSavedDepartment && value.department_id === undefined

  // A saved category the list does not (yet) show stays selected under its own entry, so the select never says «بدون فئة»
  // while the article is about to be saved with a category.
  const categoryOptions =
    value.category_id != null && !categories.some((c) => c.id === value.category_id)
      ? [
          ...categories,
          {
            id: value.category_id,
            name: categoriesState === 'loading' ? 'جارٍ تحميل الفئات…' : `الفئة المحفوظة (رقم ${value.category_id})`,
          },
        ]
      : categories
  const categoryHint =
    categoriesState === 'failed'
      ? value.category_id != null
        ? 'تعذر تحميل الفئات؛ الفئة المحفوظة تبقى كما هي. أعد تحميل الصفحة لتغييرها.'
        : 'تعذر تحميل الفئات. أعد تحميل الصفحة لاختيار فئة.'
      : undefined
  const departmentHint = departmentUnknown
    ? 'القسم المحفوظ للمقال يبقى كما هو ما لم تختر قسمًا آخر (الخادم لا يعرض القسم المحفوظ).'
    : departmentsState === 'failed'
      ? 'تعذر تحميل الأقسام. أعد تحميل الصفحة.'
      : departmentsState === 'loading'
        ? 'جارٍ تحميل الأقسام…'
        : undefined
  const slugHint =
    mode === 'edit'
      ? 'هذا جزء رابط المقال؛ تغييره يغيّر الرابط ويُبطل الروابط القديمة. اتركه كما هو للإبقاء على الرابط الحالي.'
      : 'اتركه فارغًا ليُنشئه الخادم من العنوان. أحرف إنجليزية صغيرة وأرقام وشَرطات فقط.'

  return (
    <div className="space-y-5 rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
      <div className="grid gap-4 md:grid-cols-2">
        <Field id="ka-title" label="العنوان *" error={errors.title}>
          <input
            id="ka-title"
            className={inputClass(errors.title)}
            value={value.title}
            maxLength={255}
            required
            aria-required="true"
            aria-invalid={Boolean(errors.title)}
            aria-describedby={described('ka-title', errors.title)}
            onChange={(e) => set('title', e.target.value)}
          />
        </Field>
        <Field id="ka-slug" label="المعرّف في الرابط (slug)" error={errors.slug} hint={slugHint}>
          <input
            id="ka-slug"
            className={inputClass(errors.slug)}
            dir="ltr"
            value={value.slug}
            aria-invalid={Boolean(errors.slug)}
            aria-describedby={described('ka-slug', errors.slug, true)}
            onChange={(e) => set('slug', e.target.value)}
          />
        </Field>
      </div>

      <Field id="ka-excerpt" label="الملخص" error={errors.excerpt}>
        <textarea
          id="ka-excerpt"
          rows={3}
          className={`${inputClass(errors.excerpt)} font-medium`}
          value={value.excerpt}
          aria-invalid={Boolean(errors.excerpt)}
          aria-describedby={described('ka-excerpt', errors.excerpt)}
          onChange={(e) => set('excerpt', e.target.value)}
        />
      </Field>

      <Field id="ka-body" label="المحتوى (HTML) *" error={errors.body}>
        <textarea
          id="ka-body"
          rows={10}
          className={`${inputClass(errors.body)} font-mono text-xs font-medium leading-6`}
          dir="ltr"
          value={value.body}
          required
          aria-required="true"
          aria-invalid={Boolean(errors.body)}
          aria-describedby={described('ka-body', errors.body)}
          onChange={(e) => set('body', e.target.value)}
        />
      </Field>

      <div className="grid gap-4 md:grid-cols-3">
        <Field id="ka-category" label="الفئة" error={errors.category_id} hint={categoryHint}>
          <select
            id="ka-category"
            className={inputClass(errors.category_id)}
            value={value.category_id ?? ''}
            disabled={categoriesState === 'loading'}
            aria-busy={categoriesState === 'loading'}
            aria-invalid={Boolean(errors.category_id)}
            aria-describedby={described('ka-category', errors.category_id, categoryHint)}
            onChange={(e) => set('category_id', e.target.value === '' ? null : Number(e.target.value))}
          >
            <option value="">بدون فئة</option>
            {categoryOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="ka-type" label="نوع المقال" error={errors.type}>
          <select
            id="ka-type"
            className={inputClass(errors.type)}
            value={value.type}
            aria-invalid={Boolean(errors.type)}
            aria-describedby={described('ka-type', errors.type)}
            onChange={(e) => set('type', e.target.value as KnowledgeArticleType)}
          >
            {TYPE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          id="ka-status"
          label="الحالة"
          error={errors.status}
          hint="المسودة والمؤرشف لا يظهران في قاعدة المعرفة ولا في البحث."
        >
          <select
            id="ka-status"
            className={inputClass(errors.status)}
            value={value.status}
            aria-invalid={Boolean(errors.status)}
            aria-describedby={described('ka-status', errors.status, true)}
            onChange={(e) => set('status', e.target.value as KnowledgeStatus)}
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Field id="ka-visibility" label="الجمهور (من يرى المقال)" error={errors.visibility} hint={visibilityHint}>
          <select
            id="ka-visibility"
            className={inputClass(errors.visibility)}
            value={value.visibility}
            aria-invalid={Boolean(errors.visibility)}
            aria-describedby={described('ka-visibility', errors.visibility, visibilityHint)}
            onChange={(e) => set('visibility', e.target.value as KnowledgeVisibility)}
          >
            {visibilityOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        {value.visibility === 'department' && (
          <Field
            id="ka-department"
            label="القسم *"
            error={errors.department_id}
            hint={departmentHint}
          >
            <select
              id="ka-department"
              className={inputClass(errors.department_id)}
              value={value.department_id ?? ''}
              disabled={departmentsState === 'loading'}
              aria-busy={departmentsState === 'loading'}
              aria-required="true"
              aria-invalid={Boolean(errors.department_id)}
              aria-describedby={described('ka-department', errors.department_id, departmentHint)}
              onChange={(e) =>
                set('department_id', e.target.value === '' ? (canKeepSavedDepartment ? undefined : null) : Number(e.target.value))
              }
            >
              <option value="">{canKeepSavedDepartment ? 'القسم المحفوظ (بدون تغيير)' : 'اختر القسم'}</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>

      <Field id="ka-tags" label="الوسوم" error={errors.tags} hint="افصل بين الوسوم بفاصلة.">
        <input
          id="ka-tags"
          className={inputClass(errors.tags)}
          value={value.tags_text}
          aria-invalid={Boolean(errors.tags)}
          aria-describedby={described('ka-tags', errors.tags, true)}
          onChange={(e) => set('tags_text', e.target.value)}
        />
      </Field>
    </div>
  )
}
