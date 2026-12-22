import { useId, useState } from 'react'
import { Languages } from 'lucide-react'
import { getApiErrorMessage } from '@/api/apiErrors'
import { fetchAdminInstructorRow, updateInstructorEnglishOverride, type AdminInstructorDirectoryRow } from '@/api/adminInstructorsApi'

type Choice = 'auto' | 'english' | 'general'

const OPTIONS: { value: Choice; label: string; hint: string }[] = [
  { value: 'auto', label: 'تلقائي (من الدورات)', hint: 'مدرب إنجليزي إذا كان له برنامج باختبار تحديد مستوى.' },
  { value: 'english', label: 'مدرب إنجليزي', hint: 'يظهر ضمن مدربي المعهد الإنجليزي مهما كانت دوراته.' },
  { value: 'general', label: 'مدرب عام', hint: 'يظهر ضمن باقي المدربين مهما كانت دوراته.' },
]

const choiceOf = (override: boolean | null): Choice => (override === true ? 'english' : override === false ? 'general' : 'auto')
const overrideOf = (c: Choice): boolean | null => (c === 'english' ? true : c === 'general' ? false : null)

/** The saved message: names the track only when it is known. */
function savedMessage(english: boolean | null): string {
  if (english === true) return 'تم الحفظ: يظهر الآن ضمن مدربي المعهد الإنجليزي.'
  if (english === false) return 'تم الحفظ: يظهر الآن ضمن باقي المدربين.'
  return 'تم الحفظ: يُحدَّد المسار تلقائياً من الدورات. حدّث الصفحة لرؤية النتيجة.'
}

/**
 * The row after a successful save. The server's updated row when it can be read; otherwise a manual choice IS the track, and for
 * «تلقائي» the row is read again (the courses decide); if that fails too the track stays unknown (null) instead of being guessed.
 */
async function rowAfterSave(row: AdminInstructorDirectoryRow, userId: number, value: boolean | null): Promise<AdminInstructorDirectoryRow> {
  const updated = await updateInstructorEnglishOverride(userId, value)
  if (updated) return updated
  if (value !== null) return { ...row, english_override: value, english_source: 'manual', is_english_instructor: value }
  const again = await fetchAdminInstructorRow(userId).catch(() => null)

  return again ?? { ...row, english_override: null, english_source: 'courses', is_english_instructor: null }
}

/**
 * «مسار المدرب» in the instructor drawer: automatic (from the courses), English or general, saved with
 * PATCH /api/admin/instructors/{user_id}. Says which source decided the current track. Rendered only for the roles that may set it.
 */
export default function InstructorTrackControl({
  row,
  onSaved,
}: {
  row: AdminInstructorDirectoryRow
  onSaved: (updated: AdminInstructorDirectoryRow) => void
}) {
  const name = useId()
  const [choice, setChoice] = useState<Choice>(choiceOf(row.english_override))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const current = choiceOf(row.english_override)
  const userId = row.user_id

  async function save() {
    if (!userId || choice === current) return
    setSaving(true)
    setError('')
    setSaved('')
    try {
      const next = await rowAfterSave(row, userId, overrideOf(choice))
      // announced once, like an error: the inline role="status" only (a toast as well would be read twice)
      setSaved(savedMessage(next.is_english_instructor))
      onSaved(next)
    } catch (e) {
      // announced once: the inline role="alert" (a toast as well would make screen readers read it twice)
      setError(getApiErrorMessage(e) || 'تعذّر حفظ مسار المدرب.')
    } finally {
      setSaving(false)
    }
  }

  const sourceText =
    row.english_source === 'manual'
      ? 'حدّده مسؤول يدوياً.'
      : 'تلقائي من الدورات المسندة إليه.'

  return (
    <div className="space-y-3 text-right" data-testid="instructor-track-control">
      <p className="text-[12px] font-bold text-slate-600" data-testid="instructor-track-current">
        المسار الحالي:{' '}
        <strong className="text-deepBlue">
          {row.is_english_instructor == null ? '—' : row.is_english_instructor ? 'مدرب المعهد الإنجليزي' : 'مدرب عام'}
        </strong>{' '}
        — {sourceText}
      </p>
      <fieldset disabled={saving || !userId}>
        <legend className="sr-only">مسار المدرب</legend>
        <div className="grid gap-2">
          {OPTIONS.map((o) => (
            <label
              key={o.value}
              className={`flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition ${
                choice === o.value ? 'border-customBlue bg-customBlue/[0.06]' : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <input
                type="radio"
                name={name}
                value={o.value}
                checked={choice === o.value}
                onChange={() => {
                  setChoice(o.value)
                  setSaved('')
                  setError('')
                }}
                aria-labelledby={`${name}-${o.value}-label`}
                aria-describedby={`${name}-${o.value}-hint`}
                className="mt-1 h-4 w-4 accent-customBlue"
              />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-[13px] font-black text-deepBlue">
                  {o.value === 'english' && <Languages className="h-3.5 w-3.5" aria-hidden />}
                  <span id={`${name}-${o.value}-label`}>{o.label}</span>
                  {current === o.value && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black text-slate-600">الحالي</span>}
                </span>
                <span id={`${name}-${o.value}-hint`} className="mt-0.5 block text-[11px] font-semibold text-slate-500">{o.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || !userId || choice === current}
          data-testid="instructor-track-save"
          className="min-h-[44px] rounded-xl bg-customBlue px-5 text-[12px] font-black text-white shadow-sm transition disabled:opacity-50"
        >
          {saving ? 'جارٍ الحفظ…' : 'حفظ المسار'}
        </button>
      </div>
      {saved && (
        <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-[12px] font-bold text-emerald-900 ring-1 ring-emerald-200">
          {saved}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[12px] font-bold text-red-900 ring-1 ring-red-200">
          {error}
        </p>
      )}
    </div>
  )
}
