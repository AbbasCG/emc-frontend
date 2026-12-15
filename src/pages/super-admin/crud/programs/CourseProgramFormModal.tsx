import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BookOpen,
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Eye,
  GraduationCap,
  ImagePlus,
  Plus,
  Search,
  Trash2,
  UserCircle2,
} from 'lucide-react'
import toast from '@/lib/toast'
import { fetchAdminInstructors, type AdminInstructorOption } from '@/api/adminInstructorsApi'
import type { CatalogTrackRow } from '@/api/superAdminCatalogApi'
import { upsertCourse, type CourseUpsertPayload, type OpsDepartmentOption } from '@/api/adminCoursesApi'
import { canManageInstructorInvitations } from '@/api/instructorInvitationApi'
import InstructorInvitationSection, { type ExistingInstructor } from '@/components/programs/InstructorInvitationSection'
import { getApiErrorMessage, getLaravelFieldErrors, withArabicValidationMessages } from '@/api/apiErrors'
import { useAuth } from '@/contexts/AuthContext'
import {
  FormActions,
  FormChecklist,
  FormHelpCard,
  FormSectionCard,
  FormSuccessState,
  FormSummaryPanel,
  FormWizardShell,
  emcWizardStepAnimation,
  type WizardStepMeta,
} from '@/components/emc-form-wizard'
import { FormStepper } from '@/components/emc-form-wizard/FormStepper'
import { EMC_WIZARD_INPUT_BASE } from '@/components/emc-form-wizard/emcWizardTokens'
import { useProgramAiAssist, type AssistBindings, type AssistField } from '@/components/programs/aiAssist/useProgramAiAssist'
import { ProgramFieldAssist } from '@/components/programs/aiAssist/ProgramFieldAssist'
import { ProgramAiAssistPanel } from '@/components/programs/aiAssist/ProgramAiAssistPanel'
import { ProposedInstructor, ProposedPrice, ProposedSchedule, type ProposedScheduleChoice } from '@/components/programs/aiAssist/RequestProposals'
import type { Course, ProgramLearningFormat } from '@/types'
import { getCourseInstructor } from '@/utils/courseInstructor'
import { inferProgramKind, programSlugInputPreview, programSlugPreview, type ProgramKind } from '@/pages/super-admin/crud/programs/programConsoleUtils'
import { programPublicPath, publicProgramPath, sectionOfProgram } from '@/utils/programLinks'
import {
  apiListToText,
  COURSE_BULLET_MAX_CHARS,
  getBulletListStats,
  loadBulletFieldFromApi,
  normalizeBulletListText,
  normalizeCourseStatus,
  parseBulletField,
  splitKeywords,
  validateBulletField,
  type CourseBulletFieldKey,
} from '@/utils/coursePayload'
import {
  ONE_SESSION_WORKSHOP_DURATION_AR,
  ONE_SESSION_WORKSHOP_UI,
  programTypeForPayload,
  sessionFormatFromApi,
  sessionFormatToApi,
} from '@/utils/courseDuration'
import {
  WORKSHOP_SAME_DAY_HINT,
  addMinutesToTime,
  durationBetween,
  joinDuration,
  splitDuration,
  workshopEndTimeError,
} from '@/utils/workshopSchedule'

const KINDS: ProgramKind[] = ['course', 'workshop', 'program', 'track']

const LOC_TYPES = [
  { v: 'online', label: 'عن بُعد' },
  { v: 'offline', label: 'حضوري' },
  { v: 'hybrid', label: 'هجين' },
]

/** How the program is taught (the public page speaks of it). A workshop / one-session program is always live. */
const LEARNING_FORMATS: { v: ProgramLearningFormat; label: string }[] = [
  { v: 'live', label: 'مباشر' },
  { v: 'self_paced', label: 'مسجّل ذاتي الوتيرة' },
  { v: 'blended', label: 'مسجّل مع لقاءات مباشرة' },
]

function learningFormatOf(v: unknown): ProgramLearningFormat {
  return v === 'self_paced' || v === 'blended' ? v : 'live'
}

const SESSION_FORMAT_OPTIONS = [
  { v: 'دورة متعددة الأيام', label: 'دورة متعددة الأيام' },
  { v: 'ورشة / لقاء واحد', label: 'ورشة / لقاء واحد' },
  { v: 'برنامج كامل', label: 'برنامج كامل' },
  { v: 'دورة قصيرة', label: 'دورة قصيرة' },
]

const STATUS_OPTIONS = [
  { v: 'draft', label: 'مسودة' },
  { v: 'published', label: 'منشور' },
  { v: 'archived', label: 'مؤرشف' },
]

const STEP_META: readonly WizardStepMeta[] = [
  { id: 1, title: 'البيانات الأساسية', hint: 'عنوان، صورة، وصف، نوع البرنامج' },
  { id: 2, title: 'المدرب والجدولة', hint: 'اختيار مدرب ومواعيد اختيارية' },
  { id: 3, title: 'التفاصيل التعليمية', hint: 'مدة، مستوى، ماذا ستتعلم' },
  { id: 4, title: 'السعر والتسجيل', hint: 'تسعير، مقاعد، حالة النشر' },
  { id: 5, title: 'المراجعة والنشر', hint: 'تأكيد ثم الحفظ' },
]

/** The step that shows each AI-assisted field (the suggestion is shown inside the field, in that step). */
const ASSIST_FIELD_STEP: Record<AssistField, number> = {
  title: 1,
  short_description: 1,
  description: 1,
  location_type: 2,
  target_audience: 3,
  learning_outcomes: 3,
  requirements: 3,
}

/** Focus targets by id (the step renders behind an exit animation, so the element may appear a moment later). */
const FIELD_ID = {
  title: 'program-field-title',
  short_description: 'program-field-short-description',
  description: 'program-field-description',
  target_audience: 'program-field-target-audience',
  learning_outcomes: 'program-field-learning-outcomes',
  requirements: 'program-field-requirements',
  idea: 'program-ai-idea',
} as const

function focusWhenReady(id: string, tries = 30) {
  const el = document.getElementById(id)
  if (el) {
    el.focus()
    return
  }
  if (tries > 0) window.setTimeout(() => focusWhenReady(id, tries - 1), 50)
}

function draftKey(editing: boolean, id?: number | string) {
  return `emc-wizard-course-draft-v2-${editing ? String(id) : 'new'}`
}

type DraftOffer = 'plain' | 'same-request' | 'other' | null

/**
 * Which banner a stored local draft gets when a NEW program form opens. From a workshop request: the draft of that same
 * request is offered for restore; any other stored draft is announced as the one that will be replaced. Nothing stored:
 * no banner.
 */
function draftOfferFor(raw: string | null, fromRequestId: number | null): DraftOffer {
  if (!raw) return null
  if (!fromRequestId) return 'plain'
  try {
    const stored = (JSON.parse(raw) as Record<string, unknown> | null)?.sourceWorkshopRequestId
    return stored === fromRequestId ? 'same-request' : 'other'
  } catch {
    return 'other'
  }
}

/** Normalize native <input type="time"> or manual entry to HH:mm (24h). */
function toHHmm(raw: string): string {
  const t = raw.trim()
  if (!t) return ''
  const p = t.split(':')
  if (p.length < 2) return t
  const h = Math.min(23, Math.max(0, parseInt(p[0] ?? '0', 10) || 0))
  const m = Math.min(59, Math.max(0, parseInt(p[1]?.slice(0, 2) ?? '0', 10) || 0))
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

function pickCourseImageUrl(course: Course | null): string {
  if (!course) return ''
  const media = course as Course & {
    course_image?: string | null
    image_url?: string | null
    image?: string | null
    thumbnail?: string | null
  }
  return String(media.image_url || media.course_image || media.image || media.thumbnail || '').trim()
}

function normalizeListText(value: unknown): string {
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'string') return item
        if (item && typeof item === 'object' && 'title' in item) return String((item as { title?: unknown }).title ?? '')
        return String(item ?? '')
      })
      .map((item) => item.trim())
      .filter(Boolean)
      .join('\n')
  }
  return apiListToText(value)
}

function isDuplicateCourseValue(courses: Course[], currentId: number | undefined, key: 'title' | 'slug', value: string) {
  const v = value.trim().toLowerCase()
  if (!v) return false
  return courses.some((course) => Number(course.id) !== Number(currentId) && String(course[key] ?? '').trim().toLowerCase() === v)
}

const EMC_PLACEHOLDER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675"><defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="1"><stop stop-color="#0C2A4B"/><stop offset=".55" stop-color="#0077B6"/><stop offset="1" stop-color="#F28C00"/></linearGradient></defs><rect width="1200" height="675" fill="url(#g)"/><circle cx="1040" cy="90" r="210" fill="rgba(255,255,255,.16)"/><circle cx="140" cy="620" r="260" fill="rgba(255,255,255,.12)"/><text x="600" y="330" fill="white" font-family="Arial, sans-serif" font-size="96" font-weight="900" text-anchor="middle">EMC</text><text x="600" y="398" fill="rgba(255,255,255,.82)" font-family="Arial, sans-serif" font-size="34" font-weight="700" text-anchor="middle">Premium Learning Program</text></svg>',
  )

type DatePickerProps = {
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
  /** Locked display (the value is derived elsewhere): no calendar, no clearing. */
  disabled?: boolean
  hint?: string
  testId?: string
}

function ModernDatePicker({ label, value, onChange, error, disabled = false, hint, testId }: DatePickerProps) {
  const [open, setOpen] = useState(false)
  const baseDate = value ? new Date(`${value}T12:00:00`) : new Date()
  const [cursor, setCursor] = useState(() => new Date(baseDate.getFullYear(), baseDate.getMonth(), 1))
  const days = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
    const startOffset = (first.getDay() + 1) % 7
    const start = new Date(first)
    start.setDate(first.getDate() - startOffset)
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start)
      d.setDate(start.getDate() + i)
      return d
    })
  }, [cursor])
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const labelText = value || 'اختر التاريخ'
  return (
    <div className="relative text-[11px] font-black text-[#0C2A4B]">
      <span className="mb-1 block">{label}</span>
      <button
        type="button"
        data-testid={testId}
        disabled={disabled}
        onClick={() => setOpen((x) => !x)}
        className={`${EMC_WIZARD_INPUT_BASE} flex min-h-[46px] items-center justify-between gap-3 text-right ${disabled ? 'cursor-not-allowed bg-slate-50 opacity-80' : 'bg-white'}`}
      >
        <span className={value ? 'font-mono tabular-nums text-[#0C2A4B]' : 'text-slate-400'}>{labelText}</span>
        <Calendar className="h-4 w-4 text-[#0077B6]" aria-hidden />
      </button>
      {hint ? <span className="mt-1 block text-[11px] font-semibold text-slate-600">{hint}</span> : null}
      {open && !disabled ? (
        <div className="absolute inset-x-0 top-full z-30 mt-2 rounded-3xl border border-white/80 bg-white/95 p-3 shadow-[0_24px_70px_-18px_rgba(15,23,42,.35)] backdrop-blur-xl">
          <div className="mb-3 flex items-center justify-between">
            <button type="button" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} className="grid h-9 w-9 place-items-center rounded-xl bg-slate-50 text-[#0C2A4B]">
              <ChevronRight className="h-4 w-4" />
            </button>
            <span className="text-sm font-black text-[#0C2A4B]">
              {(['يناير','فبراير','مارس','إبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'][cursor.getMonth()])} {cursor.getFullYear()}
            </span>
            <button type="button" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} className="grid h-9 w-9 place-items-center rounded-xl bg-slate-50 text-[#0C2A4B]">
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-black text-slate-400">
            {['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج'].map((d) => <span key={d}>{d}</span>)}
          </div>
          <div className="mt-2 grid grid-cols-7 gap-1">
            {days.map((d) => {
              const iso = fmt(d)
              const selected = iso === value
              const muted = d.getMonth() !== cursor.getMonth()
              return (
                <button
                  type="button"
                  key={iso}
                  onClick={() => {
                    onChange(iso)
                    setOpen(false)
                  }}
                  className={`aspect-square rounded-xl text-[12px] font-black transition ${
                    selected ? 'bg-gradient-to-l from-[#0077B6] to-[#0C2A4B] text-white shadow-md' : muted ? 'text-slate-300 hover:bg-slate-50' : 'text-[#0C2A4B] hover:bg-[#0077B6]/10'
                  }`}
                >
                  {d.getDate()}
                </button>
              )
            })}
          </div>
          {value ? (
            <button type="button" onClick={() => { onChange(''); setOpen(false) }} className="mt-3 w-full rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-black text-slate-600">
              مسح التاريخ
            </button>
          ) : null}
        </div>
      ) : null}
      {error ? <span className="mt-1 block text-[11px] font-bold text-rose-600">{error}</span> : null}
    </div>
  )
}

type TimePickerProps = {
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
  testId?: string
}

function ModernTimePicker({ label, value, onChange, error, testId }: TimePickerProps) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value || '')
  const containerRef = useRef<HTMLDivElement>(null)
  const hourRef = useRef<HTMLDivElement>(null)
  const minRef = useRef<HTMLDivElement>(null)

  const hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
  const minutes = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55']

  const [selHour, selMin] = (draft || value || '09:00').split(':')

  // Sync draft when value changes externally — adjusted during render (react.dev
  // "adjusting state when a prop changes"); the initial state already mirrors `value`.
  const [seenValue, setSeenValue] = useState(value)
  if (seenValue !== value) {
    setSeenValue(value)
    setDraft(value || '')
  }

  // Close on outside click
  useEffect(() => {
    if (!open) return
    function handler(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
        setDraft(value || '')
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open, value])

  // Scroll selected items into view
  useEffect(() => {
    if (!open) return
    const scrollTo = (ref: React.RefObject<HTMLDivElement | null>, sel: string) => {
      const el = ref.current?.querySelector(`[data-val="${sel}"]`)
      el?.scrollIntoView({ block: 'nearest' })
    }
    setTimeout(() => {
      scrollTo(hourRef, selHour ?? '09')
      scrollTo(minRef, selMin ?? '00')
    }, 30)
  }, [open, selHour, selMin])

  function pickHour(h: string) {
    setDraft(`${h}:${selMin ?? '00'}`)
  }
  function pickMin(m: string) {
    setDraft(`${selHour ?? '09'}:${m}`)
  }
  function apply() {
    const [h, m] = draft.split(':')
    const hh = String(Math.min(23, Math.max(0, Number(h) || 0))).padStart(2, '0')
    const mm = String(Math.min(59, Math.max(0, Number(m) || 0))).padStart(2, '0')
    onChange(`${hh}:${mm}`)
    setOpen(false)
  }
  function cancel() {
    setDraft(value || '')
    setOpen(false)
  }

  return (
    <div ref={containerRef} className="relative text-[11px] font-black text-[#0C2A4B]">
      <span className="mb-1 block">{label}</span>
      <button
        type="button"
        data-testid={testId}
        onClick={() => { setDraft(value || ''); setOpen((x) => !x) }}
        className={`${EMC_WIZARD_INPUT_BASE} flex min-h-[46px] items-center justify-between gap-3 bg-white text-right`}
      >
        <span className={value ? 'font-mono tabular-nums text-[#0C2A4B]' : 'text-slate-400'}>{value || 'اختر الوقت'}</span>
        <Clock className="h-4 w-4 text-[#0077B6]" aria-hidden />
      </button>

      {open ? (
        <div className="absolute inset-x-0 top-full z-[9999] mt-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_20px_60px_-15px_rgba(15,23,42,0.28)]">
          {/* Keyboard input row */}
          <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => {
                if (/^\d{1,2}:\d{2}$/.test(draft.trim())) {
                  const [h, m] = draft.split(':')
                  const hh = String(Math.min(23, Math.max(0, Number(h)))).padStart(2, '0')
                  const mm = String(Math.min(59, Math.max(0, Number(m)))).padStart(2, '0')
                  setDraft(`${hh}:${mm}`)
                }
              }}
              dir="ltr"
              placeholder="HH:MM"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[13px] font-black text-[#0C2A4B] outline-none focus:border-[#0077B6]/50 focus:ring-2 focus:ring-[#0077B6]/20"
            />
          </div>

          {/* Hour + Minute columns */}
          <div className="flex divide-x divide-x-reverse divide-slate-100">
            {/* Hours */}
            <div ref={hourRef} className="flex max-h-[220px] flex-1 flex-col overflow-y-auto py-1 scrollbar-thin">
              {hours.map((h) => (
                <button
                  key={h}
                  type="button"
                  data-val={h}
                  onClick={() => pickHour(h)}
                  className={`flex-none px-4 py-2 text-center font-mono text-[13px] font-black transition ${
                    h === selHour
                      ? 'bg-[#0C2A4B] text-white'
                      : 'text-[#0C2A4B] hover:bg-slate-50'
                  }`}
                >
                  {h}
                </button>
              ))}
            </div>

            {/* Minutes */}
            <div ref={minRef} className="flex max-h-[220px] flex-1 flex-col overflow-y-auto py-1 scrollbar-thin">
              {minutes.map((m) => (
                <button
                  key={m}
                  type="button"
                  data-val={m}
                  onClick={() => pickMin(m)}
                  className={`flex-none px-4 py-2 text-center font-mono text-[13px] font-black transition ${
                    m === selMin
                      ? 'bg-[#0077B6] text-white'
                      : 'text-[#0C2A4B] hover:bg-slate-50'
                  }`}
                >
                  :{m}
                </button>
              ))}
            </div>
          </div>

          {/* Action row */}
          <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2">
            <button
              type="button"
              onClick={() => { onChange(''); setDraft(''); setOpen(false) }}
              className="rounded-lg px-3 py-1.5 text-[11px] font-black text-slate-400 transition hover:bg-slate-50 hover:text-slate-600"
            >
              مسح
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={cancel}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-[12px] font-black text-slate-500 transition hover:bg-slate-50"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={apply}
                className="rounded-lg bg-[#0077B6] px-4 py-1.5 text-[12px] font-black text-white transition hover:bg-[#1a7aab]"
              >
                تطبيق
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {error ? <span className="mt-1 block text-[11px] font-bold text-rose-600">{error}</span> : null}
    </div>
  )
}

const FIELD_LABEL_AR: Record<string, string> = {
  title: 'العنوان',
  slug: 'المختصر',
  course_image: 'صورة الدورة',
  short_description: 'الوصف المختصر',
  description: 'الوصف',
  location: 'الموقع',
  location_type: 'نوع التقديم',
  delivery_type: 'نوع التقديم',
  instructor_id: 'المدرب',
  start_date: 'تاريخ البداية',
  end_date: 'تاريخ النهاية',
  start_time: 'وقت البداية',
  end_time: 'وقت الانتهاء',
  study_time: 'وقت البداية',
  price: 'السعر',
  type: 'نوع التسعير',
  status: 'الحالة',
  features: 'ماذا ستتعلم',
  learning_outcomes: 'المخرجات التعليمية',
  requirements: 'المتطلبات المسبقة',
  keywords: 'الكلمات المفتاحية',
  notes: 'الملاحظات الداخلية',
  curriculum_topics: 'محاور الدورة',
  program_type: 'نوع البرنامج',
  whatsapp_community_url: 'رابط مجتمع الواتساب',
}

/** Laravel errors like `features.0` resolve to the base field label */
function fieldErrorFor(errors: Record<string, string>, base: string): string | undefined {
  if (errors[base]) return errors[base]
  const prefix = `${base}.`
  for (const [k, v] of Object.entries(errors)) {
    if (k.startsWith(prefix)) return v
  }
  return undefined
}

function BulletListCounter({ text, field }: { text: string; field: CourseBulletFieldKey }) {
  const stats = getBulletListStats(text, field)
  const max = COURSE_BULLET_MAX_CHARS[field]
  return (
    <p className={`mt-1 text-[10px] font-semibold ${stats.invalid ? 'text-rose-600' : 'text-[#5a6b7d]'}`}>
      {stats.count > 0 ? `${stats.count} نقطة · ` : 'لا توجد نقاط بعد · '}
      أطول نقطة: {stats.maxItemLength}/{max} حرف
 {stats.invalid && stats.message ? ` ${stats.message}`: null}
    </p>
  )
}

type LearningPathOption = { id: number; title: string; status: string }

type Props = {
  open: boolean
  initial: Course | null
  tracks: CatalogTrackRow[]
  departments: OpsDepartmentOption[]
  learningPaths?: LearningPathOption[]
  existingCourses?: Course[]
  onClose: () => void
  onSaved: () => void
  /** يُعاد تعيين النموذج لإنشاء دورة جديدة دون إغلاق النافذة */
  onCreateAnother?: () => void
  /** رابط صفحة قائمة البرامج في لوحة التحكم (زر العودة) */
  programsListPath?: string
  /** overlay = modal فوق الصفحة؛ drawer = داخل لوحة التفاصيل (بدون تراكب) */
  presentation?: 'overlay' | 'drawer'
  /** في وضع drawer: العودة لعرض التفاصيل دون إغلاق اللوحة */
  onCancelDrawer?: () => void
  /** حُفظت مسودة الدورة لإرسال دعوة مدرب جديد؛ النموذج يتحول إلى وضع التعديل لهذه الدورة (لتحديث القائمة). */
  onDraftCreated?: (course: Course) => void
  /** حُفظت بيانات دورة قائمة قبل إرسال دعوة مدرب (دون تغيير حالتها)؛ لتحديث القائمة دون إغلاق النموذج. */
  onCourseSavedForInvitation?: (course: Course) => void
  /** «إنشاء مسودة ورشة من الطلب»: a NEW workshop filled from this workshop request (sent as `source_workshop_request_id` on create). */
  sourceWorkshopRequestId?: number | null
}

const DRAFT_ACTION_BTN = 'rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-[12px] font-black text-slate-700 shadow-sm'

/**
 * «حفظ مسودة», or (while an older local draft is offered for restore) the inline question «استبدال المسودة المحفوظة
 * سابقًا؟»: «نعم، استبدلها» saves over it, «لا» changes nothing. Focus moves to the question and back to the button.
 */
function SaveDraftControl({ asking, onSave, onConfirm, onCancel }: { asking: boolean; onSave: () => void; onConfirm: () => void; onCancel: () => void }) {
  const confirmRef = useRef<HTMLButtonElement>(null)
  const saveRef = useRef<HTMLButtonElement>(null)
  const wasAsking = useRef(false)
  useEffect(() => {
    if (asking) confirmRef.current?.focus()
    else if (wasAsking.current) saveRef.current?.focus()
    wasAsking.current = asking
  }, [asking])

  if (!asking) {
    return (
      <button ref={saveRef} type="button" onClick={onSave} className={DRAFT_ACTION_BTN}>
        حفظ مسودة
      </button>
    )
  }
  return (
    <div
      role="group"
      aria-labelledby="program-replace-draft-q"
      data-testid="program-replace-draft"
      className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2"
    >
      <span id="program-replace-draft-q" className="text-[12px] font-black text-amber-900">
        استبدال المسودة المحفوظة سابقًا؟
      </span>
      <button ref={confirmRef} type="button" onClick={onConfirm} className="rounded-xl bg-white px-3 py-1.5 text-[11px] font-black text-amber-900 shadow-sm ring-1 ring-amber-400">
        نعم، استبدلها
      </button>
      <button type="button" onClick={onCancel} className="rounded-xl px-3 py-1.5 text-[11px] font-black text-slate-700">
        لا
      </button>
    </div>
  )
}

const DRAFT_OFFER_TEXT: Record<Exclude<DraftOffer, null>, string> = {
  plain: 'يوجد مسودة محفوظة محليًا لهذا النموذج.',
  'same-request': 'توجد مسودة محفوظة لهذا الطلب.',
  other: 'توجد مسودة أخرى محفوظة محليًا؛ ستُستبدل إذا تابعت.',
}

export function CourseProgramFormModal({
  open,
  initial,
  tracks,
  departments,
  learningPaths = [],
  existingCourses = [],
  onClose,
  onSaved,
  onCreateAnother,
  programsListPath,
  presentation = 'overlay',
  onCancelDrawer,
  onDraftCreated,
  onCourseSavedForInvitation,
  sourceWorkshopRequestId = null,
}: Props) {
  /** The form was opened on an existing course (as opposed to a draft this form saved itself for an instructor invitation). */
  const persistedEditing = initial != null
  // A draft saved from «دعوة مدرب جديد» turns this create form into the edit form of that course, without re-seeding what was typed.
  const [createdDraft, setCreatedDraft] = useState<Course | null>(null)
  // Set synchronously when the server draft exists, before React commits createdDraft: a debounced local save already queued must not write the cleared local copy back.
  const serverDraftCreatedRef = useRef(false)
  useEffect(() => {
    if (!createdDraft) serverDraftCreatedRef.current = false
  }, [createdDraft])
  const activeCourse = initial ?? createdDraft
  const editing = activeCourse != null
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const listHref = programsListPath ?? (location.pathname || '/dashboard/super-admin/crud/programs')

  const [currentStep, setCurrentStep] = useState(1)
  /**
   * The workshop request this NEW program is drafted from: the prop (the request page's «إنشاء مسودة ورشة من الطلب»), or
   * the id kept in the local draft when that draft is restored. A restore re-fetches the request (`sourceCheck`), which is
   * where the server checks access again; a refused / deleted request drops the link (never sent on save).
   */
  const [sourceRequestId, setSourceRequestId] = useState<number | null>(null)
  const [sourceCheck, setSourceCheck] = useState(0)
  const [busy, setBusy] = useState(false)
  const [successOpen, setSuccessOpen] = useState(false)
  const [savedCourse, setSavedCourse] = useState<Course | null>(null)
  const [lastSavedAsPublished, setLastSavedAsPublished] = useState(false)
  const [localDraftSavedAt, setLocalDraftSavedAt] = useState<string | null>(null)
  /**
   * A local draft offered for restore. While it is offered the autosave is paused (an offered draft is never overwritten
   * silently) and the banner says so: 'plain' (a new form), 'same-request' (opened from the request that draft came from),
   * 'other' (opened from a request; the stored draft belongs to another request or to none).
   */
  const [draftOffer, setDraftOffer] = useState<DraftOffer>(null)
  const draftHint = draftOffer !== null
  /** «حفظ مسودة» was pressed while a draft is offered: asks inline whether to replace it. */
  const [replaceAsk, setReplaceAsk] = useState(false)

  const [instructorRows, setInstructorRows] = useState<AdminInstructorOption[]>([])
  const [instructorQuery, setInstructorQuery] = useState('')

  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null)
  const [imageRemoved, setImageRemoved] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const [title, setTitle] = useState('')
  const [slug, setSlug] = useState('')
  const [description, setDescription] = useState('')
  const [shortDescription, setShortDescription] = useState('')
  const [courseImage, setCourseImage] = useState('')
  const [kind, setKind] = useState<ProgramKind>('course')
  const [trackId, setTrackId] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [instructorId, setInstructorId] = useState('')
  const [priceFree, setPriceFree] = useState(true)
  const [price, setPrice] = useState('0')
  const [capacity, setCapacity] = useState('')
  const [status, setStatus] = useState('draft')
  const [registrationOpen, setRegistrationOpen] = useState(true)
  const [requiresRegistrationCode, setRequiresRegistrationCode] = useState(false)
  const [registrationCode, setRegistrationCode] = useState('')
  const [isOnline, setIsOnline] = useState(true)
  const [locationType, setLocationType] = useState('online')
  const [locationText, setLocationText] = useState('')
  const [learningFormat, setLearningFormat] = useState<ProgramLearningFormat>('live')
  const [startDate, setStartDate] = useState('')
  const [startTime, setStartTime] = useState('')
  const [endDate, setEndDate] = useState('')
  const [endTime, setEndTime] = useState('')
  /** One-session programs only: the workshop length in minutes (local, never sent — the server forces `duration` to '1 يوم'). */
  const [durationMinutes, setDurationMinutes] = useState<number | null>(null)
  const [meetingLink, setMeetingLink] = useState('')
  const [durationText, setDurationText] = useState('')
  const [trainingHours, setTrainingHours] = useState('')
  const [language, setLanguage] = useState('')
  const [level, setLevel] = useState('')
  const [targetAudience, setTargetAudience] = useState('')
  const [certificate, setCertificate] = useState('')
  const [sessionFormat, setSessionFormat] = useState(SESSION_FORMAT_OPTIONS[0].v)
  const [learnText, setLearnText] = useState('')
  const [prerequisites, setPrerequisites] = useState('')
  const [learningOutcomes, setLearningOutcomes] = useState('')
  const [outline, setOutline] = useState('')
  const [keywords, setKeywords] = useState('')
  const [adminNotes, setAdminNotes] = useState('')
  const [requiresPlacementTest, setRequiresPlacementTest] = useState(false)
  const [learningPathId, setLearningPathId] = useState('')
  const [whatsappCommunityUrl, setWhatsappCommunityUrl] = useState('')

  // Re-seed the whole form during render when the modal opens or its target changes —
  // react.dev "adjusting state when a prop changes". This used to be a `resetFromInitial`
  // callback invoked from an effect; inlining it keeps every setter a direct, guarded
  // render-phase call, and the form no longer paints one frame of the previous program.
  // `seenTarget` starts as `null` so an instance mounted already open still resets, which
  // is what the effect did on mount.
  const [seenTarget, setSeenTarget] = useState<{
    open: boolean
    initial: Course | null
    editing: boolean
    source: number | null
  } | null>(null)
  const resetTarget =
    seenTarget === null ||
    seenTarget.open !== open ||
    seenTarget.initial !== initial ||
    seenTarget.editing !== persistedEditing ||
    seenTarget.source !== sourceWorkshopRequestId
  if (resetTarget) {
    setSeenTarget({ open, initial, editing: persistedEditing, source: sourceWorkshopRequestId })
  }
  if (resetTarget && open) {
    // from a workshop request the form opens on «المدرب والجدولة»: the request's date / trainer are decided there
    setCurrentStep(!initial && sourceWorkshopRequestId ? 2 : 1)
    setSourceRequestId(!initial && sourceWorkshopRequestId ? sourceWorkshopRequestId : null)
    setSuccessOpen(false)
    setSavedCourse(null)
    setCreatedDraft(null)
    setLastSavedAsPublished(false)
    setLocalDraftSavedAt(null)
  }
  if (resetTarget && open && !initial) {
    setTitle('')
    setSlug('')
    setDescription('')
    setShortDescription('')
    setCourseImage('')
    // a draft from a workshop request is always a workshop
    setKind(sourceWorkshopRequestId ? 'workshop' : 'course')
    setTrackId('')
    setDepartmentId('')
    setInstructorId('')
    setPriceFree(true)
    setPrice('0')
    setCapacity('')
    setStatus('draft')
    setRegistrationOpen(true)
    setRequiresRegistrationCode(false)
    setRegistrationCode('')
    setIsOnline(true)
    setLocationType('online')
    setLocationText('')
    setLearningFormat('live')
    setStartDate('')
    setStartTime('')
    setEndDate('')
    setEndTime('')
    setDurationMinutes(null)
    setMeetingLink('')
    setDurationText('')
    setTrainingHours('')
    setLanguage('عربي')
    setLevel('')
    setTargetAudience('')
    setCertificate('شهادة حضور')
    setSessionFormat(SESSION_FORMAT_OPTIONS[0].v)
    setLearnText('')
    setPrerequisites('')
    setLearningOutcomes('')
    setOutline('')
    setKeywords('')
    setAdminNotes('')
    setRequiresPlacementTest(false)
    setLearningPathId('')
    setWhatsappCommunityUrl('')
    setInstructorQuery('')
    setImageFile(null)
    setImagePreviewUrl((u) => {
      if (u?.startsWith('blob:')) URL.revokeObjectURL(u)
      return null
    })
    setImageRemoved(false)
    setFieldErrors({})
  }
  if (resetTarget && open && initial) {
    setTitle(initial.title ?? '')
    setSlug(initial.slug ?? '')
    setDescription(initial.description ?? '')
    setShortDescription(initial.short_description ?? '')
    setCourseImage(pickCourseImageUrl(initial))
    setKind(inferProgramKind(initial))
    setTrackId(initial.track_id != null ? String(initial.track_id) : '')
    setDepartmentId(initial.department_id != null ? String(initial.department_id) : '')
    setInstructorId(initial.instructor_id != null ? String(initial.instructor_id) : '')
    const free =
      initial.is_free != null ?
        initial.is_free === true || initial.is_free === 1
      : String(initial.type) !== 'paid'
    setPriceFree(free)
    setPrice(String(initial.price ?? '0'))
    setCapacity(initial.capacity != null ? String(initial.capacity) : '')
    setStatus(normalizeCourseStatus(String(initial.status ?? 'draft')))
    setRegistrationOpen(
      typeof initial.registration_open === 'boolean' ?
        initial.registration_open
      : typeof initial.registration_open === 'number' ?
        initial.registration_open === 1
      : true,
    )
    setRequiresRegistrationCode(Boolean((initial as Record<string, unknown>).requires_registration_code))
    setRegistrationCode(String((initial as Record<string, unknown>).registration_code ?? ''))
    setIsOnline(Boolean(initial.is_online))
    setLocationType((initial.location_type as string) || (initial.delivery_type as string) || (initial.is_online ? 'online' : 'offline'))
    setLocationText(initial.location ?? '')
    setLearningFormat(learningFormatOf(initial.learning_format))
    setStartDate(initial.start_date ? String(initial.start_date).slice(0, 10) : '')
    setStartTime(initial.start_time ? String(initial.start_time).slice(0, 5) : initial.study_time ? String(initial.study_time).slice(0, 5) : '')
    setEndDate(initial.end_date ? String(initial.end_date).slice(0, 10) : '')
    setEndTime(initial.end_time ? String(initial.end_time).slice(0, 5) : '')
    // the saved end time is kept as-is; the workshop length is only DERIVED from the two saved times (never the other way round)
    setDurationMinutes(
      durationBetween(
        initial.start_time ? String(initial.start_time).slice(0, 5) : initial.study_time ? String(initial.study_time).slice(0, 5) : '',
        initial.end_time ? String(initial.end_time).slice(0, 5) : '',
      ),
    )
    setMeetingLink(initial.meeting_link ?? '')
    setTrainingHours(initial.training_hours != null ? String(initial.training_hours) : '')
    setLanguage(initial.language ?? '')
    setLevel(initial.level ?? '')
    setTargetAudience(initial.target_audience ?? (initial as { audience?: string | null }).audience ?? '')
    setCertificate(initial.certificate ?? '')
    const resolvedSessionFormat =
      sessionFormatFromApi(initial.session_format, initial.program_type) || SESSION_FORMAT_OPTIONS[0].v
    setSessionFormat(resolvedSessionFormat)
    const loadOneSession =
      resolvedSessionFormat === ONE_SESSION_WORKSHOP_UI ||
      String(initial.program_type ?? '').toLowerCase() === 'one_session'
    setDurationText(loadOneSession ? ONE_SESSION_WORKSHOP_DURATION_AR : (initial.duration ?? ''))
    setPrerequisites(loadBulletFieldFromApi((initial as { requirements?: unknown }).requirements ?? initial.prerequisites))
    setLearningOutcomes(
      loadBulletFieldFromApi(
        (initial as { learning_outcomes?: unknown; outcomes?: unknown }).learning_outcomes
          ?? (initial as { outcomes?: unknown }).outcomes,
      ),
    )
    setOutline(
      loadBulletFieldFromApi((initial as { curriculum_topics?: unknown }).curriculum_topics)
        || loadBulletFieldFromApi(initial.study_days ?? ''),
    )
    setKeywords(normalizeListText((initial as { keywords?: unknown; tags?: unknown }).keywords ?? (initial as { tags?: unknown }).tags))
    setAdminNotes((initial as { notes?: string | null }).notes ?? initial.admin_notes ?? '')
    setRequiresPlacementTest(Boolean((initial as Record<string, unknown>).requires_placement_test))
    setLearningPathId(initial.learning_path?.id != null ? String(initial.learning_path.id) : '')
    setWhatsappCommunityUrl((initial as { whatsapp_community_url?: string | null }).whatsapp_community_url ?? '')
    setLearnText(loadBulletFieldFromApi(initial.features))
    setFieldErrors({})
    setImageFile(null)
    setImagePreviewUrl((u) => {
      if (u?.startsWith('blob:')) URL.revokeObjectURL(u)
      return null
    })
    setImageRemoved(false)
    setInstructorQuery('')
  }
  if (resetTarget && open) {
    const k = draftKey(persistedEditing, initial?.id)
    setReplaceAsk(false)
    try {
      setDraftOffer(persistedEditing ? null : draftOfferFor(localStorage.getItem(k), !initial && sourceWorkshopRequestId ? sourceWorkshopRequestId : null))
    } catch {
      setDraftOffer(null)
    }
  }

  useEffect(() => {
    if (!open) return
    let cancelled = false
    void (async () => {
      try {
        const rows = await fetchAdminInstructors()
        if (!cancelled) setInstructorRows(rows)
      } catch {
        if (!cancelled) setInstructorRows([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [open])

  /** After successful publish: brief success overlay then open the public course page (user is not left in the modal). */
  useEffect(() => {
    if (!successOpen || !savedCourse?.slug || !lastSavedAsPublished) return
    const id = window.setTimeout(() => {
      navigate(programPublicPath({ slug: savedCourse.slug, public_section: savedCourse.public_section, program_type: savedCourse.program_type, session_format: savedCourse.session_format }))
      setSuccessOpen(false)
      onSaved()
      onClose()
    }, 3200)
    return () => window.clearTimeout(id)
  }, [successOpen, savedCourse?.slug, savedCourse?.public_section, savedCourse?.program_type, savedCourse?.session_format, lastSavedAsPublished, navigate, onSaved, onClose])

  /** The source request id the local draft keeps (kept current from the assist hook below). */
  const draftSourceRef = useRef<number | null>(null)
  const persistDraft = useCallback((opts?: { replaceOffered?: boolean }) => {
    if (!open || createdDraft || serverDraftCreatedRef.current) return
    // never overwrite a saved draft that is still offered for restore (the fresh form used to replace it after 500 ms):
    // only an explicit «استبدال» (opts.replaceOffered) writes over it
    if (draftHint && opts?.replaceOffered !== true) return
    const k = draftKey(persistedEditing, initial?.id)
    // the slug is kept in a draft only as something the admin TYPED, with the saved slug it was typed against
    const slugBase = String(initial?.slug ?? '').trim()
    const pack = {
      title,
      slug,
      slugTyped: slug.trim() !== '' && slug.trim() !== slugBase,
      slugBase,
      description,
      shortDescription,
      courseImage,
      kind,
      trackId,
      departmentId,
      instructorId,
      priceFree,
      price,
      capacity,
      status,
      registrationOpen,
      requiresRegistrationCode,
      registrationCode,
      isOnline,
      locationType,
      locationText,
      learningFormat,
      startDate,
      startTime,
      endDate,
      endTime,
      durationMinutes,
      meetingLink,
      durationText,
      trainingHours,
      language,
      level,
      targetAudience,
      certificate,
      sessionFormat,
      learnText,
      prerequisites,
      learningOutcomes,
      outline,
      keywords,
      adminNotes,
      requiresPlacementTest,
      // the request this draft came from (only while the server has not refused it); re-checked when restored
      ...(draftSourceRef.current ? { sourceWorkshopRequestId: draftSourceRef.current } : {}),
    }
    try {
      localStorage.setItem(k, JSON.stringify(pack))
      const _t = new Date()
      setLocalDraftSavedAt(
        `${String(_t.getHours()).padStart(2, '0')}:${String(_t.getMinutes()).padStart(2, '0')}:${String(_t.getSeconds()).padStart(2, '0')}`,
      )
    } catch {
      /* quota */
    }
  }, [
    open,
    draftHint,
    persistedEditing,
    createdDraft,
    initial?.id,
    initial?.slug,
    title,
    slug,
    description,
    shortDescription,
    courseImage,
    kind,
    trackId,
    departmentId,
    instructorId,
    priceFree,
    price,
    capacity,
    status,
    registrationOpen,
    isOnline,
    locationType,
    locationText,
    learningFormat,
    startDate,
    startTime,
    endDate,
    endTime,
    durationMinutes,
    meetingLink,
    durationText,
    trainingHours,
    language,
    level,
    targetAudience,
    certificate,
    sessionFormat,
    learnText,
    prerequisites,
    learningOutcomes,
    outline,
    keywords,
    adminNotes,
    requiresPlacementTest,
  ])

  useEffect(() => {
    if (!open) return
    const t = window.setTimeout(() => persistDraft(), 500)
    return () => window.clearTimeout(t)
  }, [open, persistDraft])

  function restoreDraft() {
    const k = draftKey(persistedEditing, initial?.id)
    try {
      const raw = localStorage.getItem(k)
      if (!raw) return
      const p = JSON.parse(raw) as Record<string, unknown>
      const str = (x: unknown) => (typeof x === 'string' ? x : '')
      const bool = (x: unknown) => (typeof x === 'boolean' ? x : undefined)
      if (str(p.title)) setTitle(str(p.title))
      // a draft never moves the program back to an older slug: only a slug the admin typed against the slug saved at that time is restored
      const draftSlug = str(p.slug).trim()
      if (p.slugTyped === true && draftSlug !== '' && draftSlug !== str(p.slugBase).trim()) setSlug(draftSlug)
      if (str(p.description)) setDescription(str(p.description))
      if (str(p.shortDescription)) setShortDescription(str(p.shortDescription))
      if (str(p.courseImage)) setCourseImage(str(p.courseImage))
      if (str(p.kind)) setKind(p.kind as ProgramKind)
      if (str(p.trackId)) setTrackId(str(p.trackId))
      if (str(p.departmentId)) setDepartmentId(str(p.departmentId))
      if (str(p.instructorId)) setInstructorId(str(p.instructorId))
      if (bool(p.priceFree) !== undefined) setPriceFree(bool(p.priceFree)!)
      if (str(p.price)) setPrice(str(p.price))
      if (str(p.capacity)) setCapacity(str(p.capacity))
      if (str(p.status)) setStatus(normalizeCourseStatus(str(p.status)))
      if (bool(p.registrationOpen) !== undefined) setRegistrationOpen(bool(p.registrationOpen)!)
      if (bool(p.requiresRegistrationCode) !== undefined) setRequiresRegistrationCode(bool(p.requiresRegistrationCode)!)
      if (typeof p.registrationCode === 'string') setRegistrationCode(p.registrationCode)
      if (bool(p.isOnline) !== undefined) setIsOnline(bool(p.isOnline)!)
      if (str(p.locationType)) setLocationType(str(p.locationType))
      if (str(p.locationText)) setLocationText(str(p.locationText))
      if (str(p.learningFormat)) setLearningFormat(learningFormatOf(str(p.learningFormat)))
      if (str(p.startDate)) setStartDate(str(p.startDate))
      if (str(p.startTime)) setStartTime(str(p.startTime))
      if (str(p.endDate)) setEndDate(str(p.endDate))
      if (str(p.endTime)) setEndTime(str(p.endTime))
      // restoring never runs the auto-calc: the stored end time stays; the length is the stored one, else derived from the stored times
      if (typeof p.durationMinutes === 'number' && p.durationMinutes > 0) setDurationMinutes(Math.floor(p.durationMinutes))
      else if (str(p.startTime) && str(p.endTime)) setDurationMinutes(durationBetween(str(p.startTime), str(p.endTime)))
      if (str(p.meetingLink)) setMeetingLink(str(p.meetingLink))
      if (str(p.durationText)) setDurationText(str(p.durationText))
      if (str(p.trainingHours)) setTrainingHours(str(p.trainingHours))
      if (str(p.language)) setLanguage(str(p.language))
      if (str(p.level)) setLevel(str(p.level))
      if (str(p.targetAudience)) setTargetAudience(str(p.targetAudience))
      if (str(p.certificate)) setCertificate(str(p.certificate))
      if (str(p.sessionFormat)) setSessionFormat(str(p.sessionFormat))
      if (str(p.learnText)) setLearnText(str(p.learnText))
      if (str(p.prerequisites)) setPrerequisites(str(p.prerequisites))
      if (str(p.learningOutcomes)) setLearningOutcomes(str(p.learningOutcomes))
      if (str(p.outline)) setOutline(str(p.outline))
      if (str(p.keywords)) setKeywords(str(p.keywords))
      if (str(p.adminNotes)) setAdminNotes(str(p.adminNotes))
      if (bool(p.requiresPlacementTest) !== undefined) setRequiresPlacementTest(bool(p.requiresPlacementTest)!)
      // the source request comes back with the draft, and is fetched again (the server re-checks access to it)
      const draftSource = typeof p.sourceWorkshopRequestId === 'number' && Number.isInteger(p.sourceWorkshopRequestId) && p.sourceWorkshopRequestId > 0 ? p.sourceWorkshopRequestId : null
      if (!persistedEditing && draftSource) {
        setSourceRequestId(draftSource)
        setSourceCheck((n) => n + 1)
      }
      setDraftOffer(null)
      setReplaceAsk(false)
      toast.success('تمت استعادة المسودة')
    } catch {
      toast.error('تعذّر قراءة المسودة')
    }
  }

  function clearDraft() {
    const k = draftKey(persistedEditing, initial?.id)
    try {
      localStorage.removeItem(k)
      setDraftOffer(null)
      setReplaceAsk(false)
      toast.message('تم مسح المسودة المحلية')
    } catch {
      /* ignore */
    }
  }

  const kindLabel = useMemo(() => {
    if (kind === 'course') return 'دورة'
    if (kind === 'workshop') return 'ورشة'
    if (kind === 'program') return 'برنامج'
    return 'مسار'
  }, [kind])

  const deptLabel = useMemo(() => {
    const d = departments.find((x) => String(x.id) === departmentId)
    return d?.name ?? '—'
  }, [departments, departmentId])

  const trackLabel = useMemo(() => {
    const t = tracks.find((x) => String(x.id) === trackId)
    return t?.title ?? '—'
  }, [tracks, trackId])

  const locLabel = useMemo(() => LOC_TYPES.find((x) => x.v === locationType)?.label ?? locationType, [locationType])

  const selectedInstructor = useMemo(() => {
    if (!instructorId) return null
    const id = Number(instructorId)
    return instructorRows.find((u) => u.id === id) ?? null
  }, [instructorRows, instructorId])

  /** Review/summary label — never surfaces raw numeric instructor ids to learners/admins here. */
  const wizardInstructorSummary = useMemo(() => {
    if (selectedInstructor?.name) return selectedInstructor.name
    const raw = instructorId.trim()
    if (!raw) return 'بدون مدرب'
    const id = Number(raw)
    if (!Number.isFinite(id) || id <= 0) return 'بدون مدرب'
    if (initial && Number(initial.instructor_id) === id) {
      const lab = getCourseInstructor(initial).displayName
      if (lab !== 'بدون مدرب') return lab
    }
    return 'مدرب مسند'
  }, [selectedInstructor, instructorId, initial])

  const filteredInstructors = useMemo(() => {
    const q = instructorQuery.trim().toLowerCase()
    let list = instructorRows
    if (q) {
      list = list.filter(
        (u) =>
          u.name.toLowerCase().includes(q) ||
          (u.email && u.email.toLowerCase().includes(q)) ||
          String(u.id).includes(q),
      )
    }
    return list.slice(0, 10)
  }, [instructorRows, instructorQuery])

  const clearField = useCallback((key: string) => {
    setFieldErrors((prev) => {
      const n = { ...prev }
      delete n[key]
      return n
    })
  }, [])

  const pickImageFile = useCallback(
    (file: File | null) => {
      setImagePreviewUrl((prev) => {
        if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev)
        return file && file.type.startsWith('image/') ? URL.createObjectURL(file) : null
      })
      setImageFile(file && file.type.startsWith('image/') ? file : null)
      if (file) setImageRemoved(false)
      clearField('course_image')
    },
    [clearField],
  )

  const isWorkshop = kind === 'workshop'
  const isOneSession = isWorkshop || sessionFormat === ONE_SESSION_WORKSHOP_UI

  // «من طلب الورشة» + «اقتراح الذكاء الاصطناعي»: both only fill these fields; saving stays with the form's own buttons.
  // A workshop shows «ماذا ستتعلم؟» (features) instead of the course-only outcomes / requirements fields.
  const assistBindings: AssistBindings = {
    title: { value: title, set: setTitle },
    short_description: { value: shortDescription, set: setShortDescription },
    description: { value: description, set: setDescription },
    target_audience: { value: targetAudience, set: setTargetAudience },
    learning_outcomes: isWorkshop ?
      { value: learnText, set: (v) => setLearnText(normalizeBulletListText(v)) }
    : { value: learningOutcomes, set: (v) => setLearningOutcomes(normalizeBulletListText(v)) },
    requirements: { value: prerequisites, set: (v) => setPrerequisites(normalizeBulletListText(v)), available: !isWorkshop },
    location_type: {
      value: locationType,
      set: (v) => {
        setLocationType(v)
        setIsOnline(v === 'online' || v === 'hybrid')
      },
    },
  }
  const ai = useProgramAiAssist({ open, creating: !editing, sourceWorkshopRequestId: sourceRequestId, sourceCheck, bindings: assistBindings })
  useLayoutEffect(() => {
    draftSourceRef.current = ai.saveSourceRequestId
  })
  /** Where the public page of this program will live (/workshops or /courses), by the same rule as the server. */
  const publicSection = sectionOfProgram({ program_type: programTypeForPayload(kind, sessionFormat), session_format: sessionFormatToApi(sessionFormat) })

  // Keep the session format in step with the program kind, and force the one-session
  // duration, during render (react.dev "adjusting state when a prop changes"). Both
  // `seen…` values start as `null` so the first pass still runs, exactly as the mount
  // run of the effects they replace did.
  const [seenKind, setSeenKind] = useState<ProgramKind | null>(null)
  if (seenKind !== kind) {
    setSeenKind(kind)
    if (kind === 'workshop') {
      setSessionFormat(ONE_SESSION_WORKSHOP_UI)
    } else if (sessionFormat === ONE_SESSION_WORKSHOP_UI) {
      setSessionFormat(SESSION_FORMAT_OPTIONS[0].v)
    }
  }

  const [seenOneSession, setSeenOneSession] = useState<boolean | null>(null)
  if (seenOneSession !== isOneSession) {
    setSeenOneSession(isOneSession)
    if (isOneSession) {
      setDurationText(ONE_SESSION_WORKSHOP_DURATION_AR)
      // a workshop has no separate end date: a «required» error left from the multi-day form no longer applies
      if (fieldErrors.end_date) {
        setFieldErrors((prev) => {
          const n = { ...prev }
          delete n.end_date
          return n
        })
      }
    }
  }

  // One-session programs end the day they start: the end date is DERIVED from the start date (never asked, never stale),
  // and the end time follows start time + length. Multi-day courses keep their own end date and times untouched.
  const effectiveEndDate = isOneSession ? startDate : endDate
  const workshopTimeError = isOneSession ? workshopEndTimeError(startTime, endTime, durationMinutes) : null

  /** start + length → end time (24h, same day). Overflow never writes a next-day time; the field shows the message instead. */
  const autoEndTime = useCallback(
    (nextStart: string, nextLength: number | null) => {
      if (!isOneSession || !nextStart || nextLength == null) return
      const r = addMinutesToTime(nextStart, nextLength)
      if (!r) return
      setEndTime(r.overflow ? '' : r.time)
      clearField('end_time')
    },
    [isOneSession, clearField],
  )

  const changeStartDate = useCallback(
    (v: string) => {
      setStartDate(v)
      clearField('start_date')
      if (isOneSession) {
        setEndDate(v)
        clearField('end_date')
      }
    },
    [isOneSession, clearField],
  )

  const changeStartTime = useCallback(
    (raw: string) => {
      const v = toHHmm(raw)
      setStartTime(v)
      clearField('start_time')
      clearField('study_time')
      if (!isOneSession || !v) return
      if (durationMinutes != null) autoEndTime(v, durationMinutes)
      else if (endTime) setDurationMinutes(durationBetween(v, endTime))
    },
    [isOneSession, durationMinutes, endTime, autoEndTime, clearField],
  )

  const changeWorkshopLength = useCallback(
    (next: number | null) => {
      setDurationMinutes(next)
      if (next != null) autoEndTime(startTime, next)
    },
    [startTime, autoEndTime],
  )

  const changeEndTime = useCallback(
    (raw: string) => {
      const v = toHHmm(raw)
      setEndTime(v)
      clearField('end_time')
      // typed by hand: the length is whatever the two times say (null while the end is not after the start)
      if (isOneSession && v) setDurationMinutes(durationBetween(startTime, v))
    },
    [isOneSession, startTime, clearField],
  )

  /**
   * «استخدام الموعد المقترح»: the request's date (and times, when it gives them) through the same rules as typing them —
   * a workshop's end date follows its start date, its end time comes from the request's end, or start + length. A date-only
   * proposal leaves the times as they are (for the manager). Nothing is saved; the schedule is confirmed as before.
   */
  const applyProposedSchedule = useCallback(
    ({ date, start, end }: ProposedScheduleChoice) => {
      changeStartDate(date)
      if (!start) return
      const s = toHHmm(start)
      setStartTime(s)
      clearField('start_time')
      clearField('study_time')
      if (end) {
        const e = toHHmm(end)
        setEndTime(e)
        clearField('end_time')
        if (isOneSession) setDurationMinutes(durationBetween(s, e))
      } else if (isOneSession) {
        if (durationMinutes != null) autoEndTime(s, durationMinutes)
        else if (endTime) setDurationMinutes(durationBetween(s, endTime))
      }
    },
    [changeStartDate, clearField, isOneSession, durationMinutes, endTime, autoEndTime],
  )

  const showLocationField = locationType === 'offline' || locationType === 'hybrid'

  // The program's address (`/programs/{slug}`). The server makes the slug from the name when the program is created; the admin may type
  // one, sent as typed (the server normalizes it with the same rule). An unchanged saved slug is never re-sent. The preview shows a slug
  // only when this screen knows it exactly (`programSlugPreview`); otherwise «سيُولَّد عند الحفظ».
  const savedSlug = String(activeCourse?.slug ?? '').trim()
  const rawSlug = slug.trim()
  const slugTypedNow = rawSlug !== '' && rawSlug !== savedSlug
  const typedPreview = slugTypedNow ? programSlugInputPreview(rawSlug) : null
  /** The typed slug as the server will read it; '' when nothing was typed or the screen cannot know it exactly. */
  const typedSlug = typedPreview?.exact ? typedPreview.slug : ''
  /** A typed slug with nothing usable for an address (only symbols): an error, never silently dropped. */
  const typedSlugUnusable = typedPreview !== null && typedPreview.exact && typedPreview.slug === ''
  const autoPreview = programSlugPreview(title)
  const autoSlug = autoPreview.exact ? autoPreview.slug : ''
  const expectedSlug: string = typedPreview ? typedSlug : savedSlug || autoSlug
  const slugChangedOnEdit = savedSlug !== '' && slugTypedNow && typedSlug !== savedSlug

  function validateStep(step: number): boolean {
    if (step === 1) {
      if (!title.trim()) {
        setFieldErrors((prev) => ({ ...prev, title: 'عنوان البرنامج مطلوب' }))
        toast.warning('عنوان البرنامج مطلوب')
        return false
      }
      // only a slug the admin TYPED can clash here: an automatic one is made unique by the server (`-2`, `-3`...)
      const nextErrors: Record<string, string> = {}
      if (isDuplicateCourseValue(existingCourses, activeCourse?.id, 'title', title)) {
        nextErrors.title = 'يوجد برنامج بنفس العنوان. يرجى اختيار عنوان مختلف.'
      }
      if (typedSlugUnusable) {
        nextErrors.slug = 'هذا المختصر لا يصلح رابطًا: اكتب حروفًا عربية أو لاتينية أو أرقامًا، أو اتركه فارغًا ليُولَّد من الاسم.'
      } else if (typedSlug && isDuplicateCourseValue(existingCourses, activeCourse?.id, 'slug', typedSlug)) {
        nextErrors.slug = 'هذا المختصر مستخدم بالفعل. يرجى اختيار مختصر مختلف.'
      }
      if (Object.keys(nextErrors).length > 0) {
        setFieldErrors((prev) => ({ ...prev, ...nextErrors }))
        toast.warning(typedSlugUnusable ? 'المختصر المكتوب لا يصلح رابطًا.' : 'لا يمكن حفظ برنامج بعنوان أو مختصر مكرر.')
        return false
      }
      return true
    }
    if (step === 2) {
      if (showLocationField && !locationText.trim()) {
        toast.warning('حقل الموقع مطلوب للحضوري أو الهجين')
        return false
      }
      if (!startDate.trim()) {
        setFieldErrors((prev) => ({ ...prev, start_date: 'تاريخ البداية مطلوب' }))
        toast.warning('تاريخ البداية مطلوب')
        return false
      }
      if (isOneSession) {
        // a workshop ends the day it starts: the end date is derived, only the time-of-day rules apply
        if (workshopTimeError) {
          toast.warning(workshopTimeError)
          return false
        }
        return true
      }
      if (!endDate.trim()) {
        setFieldErrors((prev) => ({ ...prev, end_date: 'تاريخ الانتهاء مطلوب' }))
        toast.warning('تاريخ الانتهاء مطلوب')
        return false
      }
      if (startDate.trim() && endDate.trim() && endDate < startDate) {
        setFieldErrors((prev) => ({ ...prev, end_date: 'يجب أن يكون تاريخ الانتهاء بعد تاريخ البداية' }))
        toast.warning('يجب أن يكون تاريخ الانتهاء بعد تاريخ البداية')
        return false
      }
      return true
    }
    if (step === 3) {
      const checks: Array<{ field: CourseBulletFieldKey; text: string }> = [
        { field: 'features', text: learnText },
      ]
      if (!isWorkshop) {
        checks.push(
          { field: 'learning_outcomes', text: learningOutcomes },
          { field: 'requirements', text: prerequisites },
          { field: 'curriculum_topics', text: outline },
        )
      }
      const nextErrors: Record<string, string> = {}
      for (const { field, text } of checks) {
        const result = validateBulletField(text, field)
        if (!result.valid && result.message) nextErrors[field] = result.message
      }
      if (Object.keys(nextErrors).length > 0) {
        setFieldErrors((prev) => ({ ...prev, ...nextErrors }))
        toast.warning(Object.values(nextErrors)[0])
        return false
      }
      return true
    }
    if (step === 4) {
      if (!priceFree) {
        const n = Number(price)
        if (!Number.isFinite(n) || n <= 0) {
          toast.warning('أدخل سعرًا صالحًا للبرامج المدفوعة')
          return false
        }
      }
      const wa = whatsappCommunityUrl.trim()
      if (wa && !wa.startsWith('https://chat.whatsapp.com/')) {
        setFieldErrors((prev) => ({
          ...prev,
          whatsapp_community_url: 'يجب أن يبدأ الرابط بـ https://chat.whatsapp.com/',
        }))
        toast.warning('يجب أن يبدأ الرابط بـ https://chat.whatsapp.com/')
        return false
      }
      if (requiresRegistrationCode && !registrationCode.trim()) {
        setFieldErrors((prev) => ({
          ...prev,
          registration_code: 'رمز التسجيل مطلوب عند تفعيل القيد.',
        }))
        toast.warning('أدخل رمز التسجيل أو عطّل خيار «يتطلب رمز تسجيل».')
        return false
      }
      return true
    }
    return true
  }

  function goNext() {
    if (!validateStep(currentStep)) return
    setCurrentStep((s) => Math.min(STEP_META.length, s + 1))
  }

  /**
   * Save-time validation covers every step (the form may have been opened on step 2): the first invalid step is shown and,
   * for a missing title, the title field gets the focus.
   */
  function validateForSave(steps: readonly number[]): boolean {
    for (const s of steps) {
      if (validateStep(s)) continue
      if (s !== currentStep) setCurrentStep(s)
      if (s === 1) focusWhenReady(FIELD_ID.title)
      return false
    }
    return true
  }

  /** «تنقيح النص» of the AI contact alert: take the manager to the first text that holds the contact data. */
  const editContactSource = useCallback(() => {
    const first = ai.contactSources[0]
    if (!first || first === 'idea' || first === 'request') {
      focusWhenReady(first === 'request' ? FIELD_ID.description : FIELD_ID.idea)
      return
    }
    if (first === 'location_type') return
    const step = ASSIST_FIELD_STEP[first]
    if (step !== currentStep) setCurrentStep(step)
    focusWhenReady(FIELD_ID[first])
  }, [ai.contactSources, currentStep])

  function goBack() {
    setCurrentStep((s) => Math.max(1, s - 1))
  }

  function buildPayload(): CourseUpsertPayload {
    function optionalFkId(raw: string): number | undefined {
      const s = raw.trim()
      if (!s) return undefined
      const n = Number(s)
      return Number.isFinite(n) && n > 0 ? Math.trunc(n) : undefined
    }

    const featuresLines = parseBulletField(learnText)
    const outcomesLines = parseBulletField(learningOutcomes)
    const requirementsLines = parseBulletField(prerequisites)
    const topicLines = parseBulletField(outline)
    const keywordLines = splitKeywords(keywords)

    const hoursParsed = trainingHours.trim() ? Number(trainingHours) : undefined
    const hoursOk =
      hoursParsed !== undefined && Number.isFinite(hoursParsed) && hoursParsed >= 0 ?
        Math.round(hoursParsed)
      : undefined

    const capParsed = capacity.trim() ? Number(capacity) : undefined
    const capacityOk =
      capParsed !== undefined && Number.isFinite(capParsed) && capParsed >= 1 ? Math.floor(capParsed) : undefined

    const tStart = toHHmm(startTime)
    const tEnd = toHHmm(endTime)
    const onlineOnly = locationType === 'online'
    /** API contract: strictly `draft` | `published` | `archived` (Arabic labels only in STATUS_OPTIONS UI, values are EN) */
    const lifecycle = normalizeCourseStatus(status)
    const apiSessionFormat = sessionFormatToApi(sessionFormat)
    const resolvedDuration =
      isOneSession ? ONE_SESSION_WORKSHOP_DURATION_AR : durationText.trim() || undefined

    return {
      title: title.trim(),
      // sent only when the admin typed one: otherwise the server makes it from the name (unique), and an edit keeps the saved one
      ...(slugTypedNow ? { slug: rawSlug } : {}),
      description: description.trim() || undefined,
      short_description: shortDescription.trim() || undefined,
      ...(imageFile ?
        {}
      : courseImage.trim()
        ? { course_image: courseImage.trim() }
        : imageRemoved
          ? { course_image: null }
          : {}),
      program_type: programTypeForPayload(kind, sessionFormat),
      ...(apiSessionFormat ? { session_format: apiSessionFormat } : {}),
      // Editing a course whose record came without learning_format (e.g. the learning-path stub) must not reset the saved value
      // to live: send it when the form did not open on an existing record (create, incl. the invitation draft), for workshops
      // (always live), or when the loaded record carries the field.
      ...(initial == null || isOneSession || 'learning_format' in initial ?
        { learning_format: isOneSession ? 'live' : learningFormat }
      : {}),
      type: priceFree ? 'free' : 'paid',
      is_free: priceFree,
      price: priceFree ? 0 : Number(price) || 0,
      is_online: locationType === 'online' || locationType === 'hybrid',
      delivery_type: locationType,
      location_type: locationType,
      location: onlineOnly ? null : locationText.trim() || null,
      capacity: capacityOk,
      status: lifecycle,
      registration_open: registrationOpen,
      requires_registration_code: requiresRegistrationCode,
      registration_code: requiresRegistrationCode ? registrationCode.trim() || undefined : null,
      start_date: startDate.trim() || undefined,
      end_date: effectiveEndDate.trim() || null,
      start_time: tStart || undefined,
      // one-session: an empty end time is sent as null so the server clears a previously saved one
      end_time: tEnd || (isOneSession ? null : undefined),
      study_time: tStart || undefined,
      meeting_link: meetingLink.trim() || undefined,
      track_id: optionalFkId(trackId),
      department_id: optionalFkId(departmentId),
      instructor_id: optionalFkId(instructorId),
      duration: resolvedDuration,
      training_hours: hoursOk,
      target_audience: targetAudience.trim() || undefined,
      language: language.trim() || undefined,
      level: level.trim() || undefined,
      certificate: certificate.trim() || undefined,
      study_days: outline.trim() || undefined,
      notes: adminNotes.trim() || undefined,
      requires_placement_test: requiresPlacementTest,
      features: featuresLines,
      learning_outcomes: outcomesLines,
      requirements: requirementsLines,
      curriculum_topics: topicLines,
      keywords: keywordLines,
      learning_path_id: learningPathId ? Number(learningPathId) : null,
      whatsapp_community_url: whatsappCommunityUrl.trim() || undefined,
      // create only: the request this workshop was drafted from (never on an update)
      ...(!activeCourse && ai.saveSourceRequestId ? { source_workshop_request_id: ai.saveSourceRequestId } : {}),
    }
  }

  /**
   * «حفظ المسودة وإرسال الدعوة»: what was typed is saved BEFORE the invitation is sent, in both modes.
   *  - a course that does not exist yet is created as a DRAFT (step 1 must be valid) and this form becomes the edit form of that course;
   *  - an existing course goes through the normal update (PUT) with the current form values. An invitation exists only for a draft, and a
   *    draft needs just its first step (the same relaxed rule as the first press), so «invite again» after a cancel behaves like the first time.
   *    A course that is not a draft (only reachable by «حفظ مسودة», never by an invitation) keeps the full rules.
   * The course's status is never changed by this path (no publishing, no unpublishing). Returns the id, or null when it could not be
   * saved (the form already shows why, and no invitation is created).
   */
  async function ensureCourseForInvitation(): Promise<number | null> {
    setFieldErrors({})
    const keptStatus = activeCourse ? normalizeCourseStatus(String(activeCourse.status ?? 'draft')) : 'draft'
    const valid = validateForSave(keptStatus === 'draft' ? [1] : [1, 2, 3, 4])
    if (!valid) return null
    // a workshop's time rules also guard the draft: a blanked (overflow) or misordered end time must never be saved over the old server value
    if (isOneSession && workshopTimeError) {
      toast.warning(workshopTimeError)
      return null
    }
    try {
      const course = await upsertCourse({ ...buildPayload(), status: keptStatus }, activeCourse?.id, { imageFile: imageFile ?? undefined })
      const id = Number(course.id ?? activeCourse?.id)
      if (!Number.isFinite(id) || id <= 0) throw new Error('تعذّر قراءة رقم الدورة بعد الحفظ.')
      if (!activeCourse) {
        serverDraftCreatedRef.current = true
        try {
          localStorage.removeItem(draftKey(false))
          setLocalDraftSavedAt(null)
          setDraftOffer(null)
          setReplaceAsk(false)
        } catch {
          /* ignore */
        }
      }
      if (imageFile) {
        const url = pickCourseImageUrl(course)
        if (url) setCourseImage(url)
        pickImageFile(null)
      }
      if (activeCourse) {
        // the status stays what the course already has; the form shows it too
        setStatus(keptStatus)
        if (createdDraft) setCreatedDraft({ ...createdDraft, ...course, id })
        onCourseSavedForInvitation?.(course)
      } else {
        setCreatedDraft(course)
        // the form now describes a saved draft: a «منشور» typed in step 4 is chosen again at the end, never by an invitation
        setStatus('draft')
        onDraftCreated?.(course)
      }

      return id
    } catch (e) {
      setFieldErrors(withArabicValidationMessages(getLaravelFieldErrors(e)))
      toast.error(getApiErrorMessage(e))

      return null
    }
  }
  const ensureCourseRef = useRef(ensureCourseForInvitation)
  useLayoutEffect(() => {
    ensureCourseRef.current = ensureCourseForInvitation
  })
  // one draft save at a time: a second call while the first is running gets the same answer, never a second course
  const draftInFlight = useRef<Promise<number | null> | null>(null)
  const ensureCourse = useCallback(() => {
    if (!draftInFlight.current) {
      draftInFlight.current = ensureCourseRef.current().finally(() => {
        draftInFlight.current = null
      })
    }

    return draftInFlight.current
  }, [])

  const canInvite = canManageInstructorInvitations(user)

  /**
   * «حفظ مسودة»: on a draft this form already saved, it is the normal update (PUT) of that draft; otherwise the local draft.
   * Never a silent no-op: while an older local draft is offered for restore it first asks whether to replace it.
   */
  const saveDraftClick = useCallback(() => {
    if (createdDraft) {
      void ensureCourse().then((id) => {
        if (id != null) toast.success('حُفظت المسودة.')
      })

      return
    }
    if (draftHint) {
      setReplaceAsk(true)
      return
    }
    persistDraft()
  }, [createdDraft, ensureCourse, persistDraft, draftHint])

  /** «استبدال» of the inline question: the offered draft is replaced by what is on screen, and the autosave resumes. */
  const confirmReplaceDraft = useCallback(() => {
    persistDraft({ replaceOffered: true })
    setDraftOffer(null)
    setReplaceAsk(false)
  }, [persistDraft])

  /** An existing instructor found by email: chosen exactly as if picked from the list. */
  const selectExistingInstructor = useCallback((found: ExistingInstructor) => {
    setInstructorRows((rows) => (rows.some((r) => r.id === found.id) ? rows : [...rows, { id: found.id, name: found.name, email: found.email }]))
    setInstructorId(String(found.id))
    setInstructorQuery('')
    clearField('instructor_id')
  }, [clearField])

  async function submit() {
    setFieldErrors({})
    if (!validateForSave([1, 2, 3, 4])) return
    setBusy(true)
    try {
      const payload = buildPayload()
      const course = await upsertCourse(payload, editing ? activeCourse?.id : undefined, {
        imageFile: imageFile ?? undefined,
      })
      try {
        localStorage.removeItem(draftKey(persistedEditing, initial?.id))
        setLocalDraftSavedAt(null)
      } catch {
        /* ignore */
      }
      setSavedCourse(course)
      setLastSavedAsPublished(String((course as Record<string, unknown>).status).toLowerCase() === 'published')
      setSuccessOpen(true)
      onSaved()
    } catch (e) {
      const fieldErrors = withArabicValidationMessages(getLaravelFieldErrors(e))
      setFieldErrors(fieldErrors)
      if (import.meta.env.DEV) {
        console.error('[course.program.save]', fieldErrors, e)
      }
      toast.error(getApiErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const progressPercent = Math.round(((currentStep - 1) / (STEP_META.length - 1)) * 100)

  const summaryRows = useMemo(
    () => [
      { label: 'العنوان', value: title.trim() || '—' },
      { label: 'النوع', value: kindLabel },
      { label: 'صورة', value: courseImage.trim() ? 'رابط مضاف' : '—' },
      { label: 'رابط البرنامج', value: expectedSlug ? publicProgramPath(publicSection, expectedSlug) : '—' },
      { label: 'تنسيق الجلسة', value: sessionFormat },
      { label: 'الإدارة', value: deptLabel },
      { label: 'المسار', value: trackLabel },
      { label: 'المدرب', value: wizardInstructorSummary },
      { label: 'نوع الحضور', value: locLabel },
      { label: 'التسعير', value: priceFree ? 'مجاني' : `${price} (مدفوع)` },
      { label: 'المقاعد', value: capacity.trim() || '—' },
      { label: 'حالة النشر', value: STATUS_OPTIONS.find((s) => s.v === status)?.label ?? status },
      { label: 'التسجيل', value: registrationOpen ? 'مفتوح' : 'مغلق' },
      { label: 'رمز التسجيل', value: requiresRegistrationCode ? 'مطلوب' : 'غير مطلوب' },
      { label: 'جدولة', value: `${startDate || '—'} · ${effectiveEndDate || '—'}` },
      { label: 'اختبار تحديد المستوى', value: requiresPlacementTest ? 'نعم' : 'لا' },
    ],
    [
      title,
      kindLabel,
      courseImage,
      expectedSlug,
      publicSection,
      sessionFormat,
      deptLabel,
      trackLabel,
      wizardInstructorSummary,
      locLabel,
      priceFree,
      price,
      capacity,
      status,
      registrationOpen,
      requiresRegistrationCode,
      registrationCode,
      startDate,
      effectiveEndDate,
      requiresPlacementTest,
    ],
  )

  const checklistItems = useMemo(
    () => [
      { id: 't', label: 'عنوان واضح', done: Boolean(title.trim()) },
      { id: 'i', label: 'صورة غلاف أو وصف للعرض العام', done: Boolean(imageFile || courseImage.trim() || shortDescription.trim()) },
      { id: 'p', label: priceFree ? 'مجاني' : 'سعر صالح', done: priceFree || (Number(price) > 0 && Number.isFinite(Number(price))) },
      { id: 'r', label: 'حالة النشر محددة', done: Boolean(status) },
    ],
    [title, courseImage, shortDescription, priceFree, price, status, imageFile],
  )

  const coverPreviewSrc = imagePreviewUrl || courseImage || EMC_PLACEHOLDER

  const helpByStep = useMemo((): ReactNode => {
    if (currentStep === 1) {
      return (
        <>
          <p>أضف عنوانًا ووصفًا قصيرًا يظهران في صفحة الزائر؛ رابط الصورة يمكن أن يكون مطلقًا من مكتبة الوسائط.</p>
          <p>حقل «نوع البرنامج» يحدّد التصنيف في كتالوج الإدارة؛ «تنسيق الجلسة» يظهر للزائر إن كان الخادم يخزّنه.</p>
        </>
      )
    }
    if (currentStep === 2) {
      return (
        <>
          <p>ابحث عن المدرب بالاسم أو البريد لا حاجة لمعرّف رقمي. اتركه فارغًا إن لم يُحدد بعد.</p>
          <p>المواعيد كلها اختيارية؛ الفراغ يدعم عبارة «انضم إلى الدورة القادمة» في الموقع العام عند عدم وجود جدول.</p>
        </>
      )
    }
    if (currentStep === 3) {
      return (
        <>
          <p>«ماذا ستتعلم»: سطر لكل نقطة تُحفظ كقائمة في واجهة البرنامج عند دعم الخادم لها.</p>
          <p>المتطلبات والمخرجات والمحاور تظهر للمتعلم عند توفرها في الاستجابة من API.</p>
        </>
      )
    }
    if (currentStep === 4) {
      return (
        <>
          <p>السعة والتسجيل وربط الإدارة والمسار يساعدون عمليات التشغيل وعرض المقاعد في الصفحة العامة.</p>
        </>
      )
    }
    return (
      <>
        <p>راجع الحقول ثم احفظ. يمكن الرجوع لتعديل أي خطوة قبل الإرسال النهائي.</p>
      </>
    )
  }, [currentStep])

  function handleCreateAnother() {
    setSuccessOpen(false)
    setSavedCourse(null)
    setLastSavedAsPublished(false)
    onCreateAnother?.()
    onSaved()
  }

  const mainFields = useMemo(() => {
    if (currentStep === 1) {
      return (
        <FormSectionCard title="المحتوى الأساسي" eyebrow="الخطوة 1" icon={BookOpen}>
          <ProgramAiAssistPanel assist={ai} stepOf={(f) => ASSIST_FIELD_STEP[f]} ideaInputId={FIELD_ID.idea} onEditContact={editContactSource} />
          <div
            role="presentation"
            onDragOver={(e) => {
              e.preventDefault()
              e.stopPropagation()
            }}
            onDrop={(e) => {
              e.preventDefault()
              pickImageFile(e.dataTransfer.files?.[0] ?? null)
            }}
            className="relative rounded-3xl border-2 border-dashed border-[#0077B6]/35 bg-gradient-to-br from-[#0077B6]/[0.06] to-white px-4 py-6 text-center transition hover:border-[#0077B6]/55"
          >
            <input
              type="file"
              accept="image/*"
              className="hidden"
              id="course-wizard-cover"
              onChange={(e) => pickImageFile(e.target.files?.[0] ?? null)}
            />
            {coverPreviewSrc ?
              <div className="relative mx-auto max-h-56 overflow-hidden rounded-2xl ring-2 ring-white">
                <img
                  src={coverPreviewSrc}
                  alt=""
                  className="max-h-56 w-full object-cover"
                />
                <div className="absolute start-2 top-2 flex gap-2">
                  <label
                    htmlFor="course-wizard-cover"
                    className="cursor-pointer rounded-xl bg-white/95 px-3 py-1.5 text-[11px] font-black text-[#0C2A4B] shadow-md ring-1 ring-slate-200"
                  >
                    تغيير
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      pickImageFile(null)
                      setCourseImage('')
                      setImageRemoved(true)
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-[11px] font-black text-white shadow-md"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    إزالة
                  </button>
                </div>
              </div>
            : (
              <label htmlFor="course-wizard-cover" className="flex cursor-pointer flex-col items-center gap-2">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#0077B6]/15 text-[#0077B6] ring-1 ring-[#0077B6]/25">
                  <ImagePlus className="h-7 w-7" aria-hidden />
                </span>
                <span className="text-sm font-black text-[#0C2A4B]">اسحب صورة الغلاف أو اضغط للرفع</span>
                <span className="text-[11px] font-semibold text-slate-500">PNG أو JPG يُرسل الملف للخادم عند الحفظ</span>
              </label>
            )}
          </div>
          {fieldErrors.course_image ?
            <p className="text-[12px] font-bold text-rose-600">{fieldErrors.course_image}</p>
          : null}

          <label className="block text-[11px] font-black text-[#0C2A4B]">
            أو أدخل رابط الصورة (اختياري)
            <input
              value={courseImage}
              onChange={(e) => {
                setCourseImage(e.target.value)
                if (e.target.value.trim()) setImageRemoved(false)
                clearField('course_image')
              }}
              dir="ltr"
              className={`${EMC_WIZARD_INPUT_BASE} font-mono`}
              placeholder="https://…"
            />
          </label>

          <ProgramFieldAssist assist={ai} field="title" value={title}>
          <label className="block text-[11px] font-black text-[#0C2A4B]">
            العنوان
            <input
              id={FIELD_ID.title}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value)
                clearField('title')
              }}
              className={EMC_WIZARD_INPUT_BASE}
            />
            {fieldErrors.title ?
              <span className="mt-1 block text-[11px] font-bold text-rose-600">{fieldErrors.title}</span>
            : null}
          </label>
          </ProgramFieldAssist>
          <label className="block text-[11px] font-black text-[#0C2A4B]">
            المختصر (slug)
            <input
              value={slug}
              onChange={(e) => {
                setSlug(e.target.value)
                clearField('slug')
              }}
              dir="auto"
              placeholder={autoSlug || undefined}
              aria-describedby="program-slug-preview program-slug-hint"
              className={EMC_WIZARD_INPUT_BASE}
            />
            <span id="program-slug-preview" className="mt-1 block text-[11px] font-bold text-navy/70" data-testid="program-slug-preview">
              رابط البرنامج:{' '}
              {typedSlugUnusable ?
                <span className="text-rose-600">لا يصلح هذا المختصر رابطًا</span>
              : expectedSlug ?
                <bdi dir="ltr">{publicProgramPath(publicSection, expectedSlug)}</bdi>
              : <span>سيُولَّد عند الحفظ</span>}
            </span>
            <span id="program-slug-hint" className="mt-0.5 block text-[11px] font-semibold text-navy/55" data-testid="program-slug-hint">
              {slugChangedOnEdit ?
                'الرابط القديم يبقى يعمل ويحوِّل إلى الجديد'
              : 'يُولَّد تلقائيًا من الاسم؛ تغيير العنوان لاحقًا لا يغيّر الرابط'}
            </span>
            {fieldErrors.slug ?
              <span className="mt-1 block text-[11px] font-bold text-rose-600">{fieldErrors.slug}</span>
            : null}
          </label>
          <ProgramFieldAssist assist={ai} field="short_description" value={shortDescription}>
          <label className="block text-[11px] font-black text-[#0C2A4B]">
            الوصف المختصر
            <textarea
              id={FIELD_ID.short_description}
              value={shortDescription}
              onChange={(e) => {
                setShortDescription(e.target.value)
                clearField('short_description')
              }}
              rows={2}
              className={EMC_WIZARD_INPUT_BASE}
            />
            {fieldErrors.short_description ?
              <span className="mt-1 block text-[11px] font-bold text-rose-600">{fieldErrors.short_description}</span>
            : null}
          </label>
          </ProgramFieldAssist>
          <ProgramFieldAssist assist={ai} field="description" value={description}>
          <label className="block text-[11px] font-black text-[#0C2A4B]">
            الوصف الكامل
            <textarea
              id={FIELD_ID.description}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value)
                clearField('description')
              }}
              rows={4}
              className={EMC_WIZARD_INPUT_BASE}
            />
            {fieldErrors.description ?
              <span className="mt-1 block text-[11px] font-bold text-rose-600">{fieldErrors.description}</span>
            : null}
          </label>
          </ProgramFieldAssist>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-[11px] font-black text-[#0C2A4B]">
              نوع البرنامج
              <select value={kind} onChange={(e) => setKind(e.target.value as ProgramKind)} className={EMC_WIZARD_INPUT_BASE}>
                {KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k === 'course' ? 'دورة' : k === 'workshop' ? 'ورشة' : k === 'program' ? 'برنامج' : 'مسار'}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[11px] font-black text-[#0C2A4B]">
              حالة النشر / العمل
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value)
                  clearField('status')
                }}
                className={EMC_WIZARD_INPUT_BASE}
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s.v} value={s.v}>
                    {s.label}
                  </option>
                ))}
              </select>
              {fieldErrors.status ?
                <span className="mt-1 block text-[11px] font-bold text-rose-600">{fieldErrors.status}</span>
              : null}
            </label>
            <label className="block text-[11px] font-black text-[#0C2A4B]">
              تنسيق الجلسة (للعرض العام)
              <select value={sessionFormat} onChange={(e) => setSessionFormat(e.target.value)} className={EMC_WIZARD_INPUT_BASE}>
                {SESSION_FORMAT_OPTIONS.map((s) => (
                  <option key={s.v} value={s.v}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            {/* a workshop / one-session program is always live: no choice to offer (sent as live) */}
            {!isOneSession && (
              <label className="block text-[11px] font-black text-navy">
                طريقة التعلّم
                <select
                  value={learningFormat}
                  onChange={(e) => {
                    setLearningFormat(learningFormatOf(e.target.value))
                    clearField('learning_format')
                  }}
                  className={EMC_WIZARD_INPUT_BASE}
                >
                  {LEARNING_FORMATS.map((f) => (
                    <option key={f.v} value={f.v}>
                      {f.label}
                    </option>
                  ))}
                </select>
                {fieldErrors.learning_format ?
                  <span className="mt-1 block text-[11px] font-bold text-rose-600">{fieldErrors.learning_format}</span>
                : null}
              </label>
            )}
            <label className="block text-[11px] font-black text-[#0C2A4B]">
              الإدارة
              <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className={EMC_WIZARD_INPUT_BASE}>
                <option value=""> اختياري </option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            {learningPaths.length > 0 && (
              <label className="block text-[11px] font-black sm:col-span-2 text-[#0C2A4B]">
                المسار التعليمي (Learning Path)
                <select
                  value={learningPathId}
                  onChange={(e) => setLearningPathId(e.target.value)}
                  className={EMC_WIZARD_INPUT_BASE}
                >
                  <option value="">دورة مستقلة (غير مرتبطة بمسار)</option>
                  {learningPaths.map((lp) => (
                    <option key={lp.id} value={String(lp.id)}>
                      {lp.title}{lp.status !== 'published' ? ` (${lp.status === 'draft' ? 'مسودة' : 'مؤرشف'})` : ''}
                    </option>
                  ))}
                </select>
                {learningPathId && (
                  <p className="mt-1 text-[10px] font-semibold text-[#0077B6]">
                    ⚠️ الدورة المرتبطة بمسار نشط لا تظهر في صفحة الدورات العامة، وتكون محمية من الحذف والأرشفة.
                  </p>
                )}
              </label>
            )}
          </div>
        </FormSectionCard>
      )
    }
    if (currentStep === 2) {
      return (
        <FormSectionCard title="المدرب والجدولة" eyebrow="الخطوة 2" icon={CalendarDays}>
          <ProgramFieldAssist assist={ai} field="location_type" value={locationType}>
          <label className="block text-[11px] font-black text-[#0C2A4B]">
            نوع التقديم (للزائر)
            <select
              value={locationType}
              onChange={(e) => {
                const v = e.target.value
                setLocationType(v)
                setIsOnline(v === 'online' || v === 'hybrid')
                clearField('location')
                clearField('location_type')
                clearField('delivery_type')
              }}
              className={EMC_WIZARD_INPUT_BASE}
            >
              {LOC_TYPES.map((x) => (
                <option key={x.v} value={x.v}>
                  {x.label}
                </option>
              ))}
            </select>
            {fieldErrors.location_type || fieldErrors.delivery_type ?
              <span className="mt-1 block text-[11px] font-bold text-rose-600">
                {fieldErrors.location_type || fieldErrors.delivery_type}
              </span>
            : null}
          </label>
          </ProgramFieldAssist>

          {showLocationField ?
            <label className="block text-[11px] font-black text-[#0C2A4B]">
              الموقع / العنوان <span className="text-rose-600">*</span>
              <input
                value={locationText}
                onChange={(e) => {
                  setLocationText(e.target.value)
                  clearField('location')
                }}
                className={EMC_WIZARD_INPUT_BASE}
                placeholder="مدينة، قاعة، عنوان…"
              />
              {fieldErrors.location ?
                <span className="mt-1 block text-[11px] font-bold text-rose-600">{fieldErrors.location}</span>
              : null}
            </label>
          : null}

          <div className="space-y-3 border-t border-slate-200/80 pt-4">
            <p className="text-[12px] font-bold text-slate-600">اختيار المدرب قائمة المدربين فقط</p>
            {ai.proposedInstructor && !selectedInstructor ?
              <ProposedInstructor proposal={ai.proposedInstructor} onSearch={setInstructorQuery} />
            : null}
            <div className="relative">
              <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <input
                value={instructorQuery}
                onChange={(e) => setInstructorQuery(e.target.value)}
                className={`${EMC_WIZARD_INPUT_BASE} pe-10`}
                placeholder="ابحث بالاسم أو البريد…"
              />
            </div>
            {fieldErrors.instructor_id ?
              <p className="text-[12px] font-bold text-rose-600">{fieldErrors.instructor_id}</p>
            : null}
            {selectedInstructor ?
              <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#0077B6]/25 bg-[#0077B6]/[0.06] p-4">
                {selectedInstructor.avatar_url ?
                  <img src={selectedInstructor.avatar_url} alt="" className="h-12 w-12 rounded-full object-cover ring-2 ring-white" />
                : <UserCircle2 className="h-12 w-12 text-slate-400" aria-hidden />}
                <div className="min-w-0 flex-1 text-right">
                  <p className="text-sm font-black text-[#0C2A4B]">{selectedInstructor.name}</p>
                  <p className="truncate text-xs font-semibold text-slate-600">{selectedInstructor.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setInstructorId('')
                    clearField('instructor_id')
                  }}
                  className="text-[11px] font-black text-rose-600"
                >
                  إزالة
                </button>
              </div>
            : null}
            {!selectedInstructor ?
              <ul
                className="rounded-2xl border border-slate-200/90 bg-white p-2 shadow-inner"
                role="listbox"
              >
                {filteredInstructors.length === 0 ?
                  <li className="px-3 py-4 text-center text-[12px] font-semibold text-slate-500" data-testid="instructor-picker-empty">
                    {instructorQuery.trim() && canInvite ?
                      'لا يوجد مدرب مطابق لهذا البحث. يمكنك دعوة مدرب جديد.'
                    : 'لا يمكن عرض المدربين بعد التحميل راجع وحدة التحكم (استجابة GET /admin/instructors) أو أضِف صفًا في جدول المدربين.'}
                  </li>
                : filteredInstructors.map((u) => (
                    <li key={u.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setInstructorId(String(u.id))
                          clearField('instructor_id')
                        }}
                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-right transition hover:bg-slate-50"
                      >
                        {u.avatar_url ?
                          <img src={u.avatar_url} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
                        : <UserCircle2 className="h-9 w-9 shrink-0 text-slate-400" />}
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-black text-[#0C2A4B]">{u.name}</p>
                          <p className="truncate text-[11px] font-semibold text-slate-500">{u.email}</p>
                        </div>
                      </button>
                    </li>
                  ))
                }
              </ul>
            : null}
            <InstructorInvitationSection
              courseId={activeCourse ? Number(activeCourse.id) : null}
              courseTitle={title}
              courseIsDraft={!activeCourse || normalizeCourseStatus(String(activeCourse.status ?? 'draft')) === 'draft'}
              canInvite={canInvite}
              showEntry={!selectedInstructor && filteredInstructors.length === 0}
              searchText={instructorQuery}
              hasChosenInstructor={instructorId.trim() !== ''}
              ensureCourse={ensureCourse}
              onSelectExisting={selectExistingInstructor}
            />
            <Link
              to="/dashboard/super-admin/crud/instructors"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 text-[12px] font-black text-[#0077B6] hover:underline"
            >
              <Plus className="h-4 w-4" aria-hidden />
              إدارة المدربين
            </Link>
          </div>

          <p
            className="mt-4 flex flex-wrap items-center gap-x-2 rounded-xl bg-sky-50 px-3 py-2 text-[12px] font-black text-navy ring-1 ring-sky-100"
            data-testid="program-schedule-timezone-hint"
          >
            <Clock className="h-4 w-4 shrink-0 text-customBlue" aria-hidden />
            <span>الأوقات بتوقيت هولندا (Europe/Amsterdam)</span>
            <span className="text-[11px] font-semibold text-slate-600">يرى كل مشارك الموعد بمنطقته الزمنية بعد أن يؤكدها.</span>
          </p>
          {fieldErrors.schedule || fieldErrors.starts_at || fieldErrors.ends_at ?
            <p role="alert" className="mt-2 text-[12px] font-bold text-rose-600" data-testid="program-schedule-error">
              {fieldErrors.schedule || fieldErrors.starts_at || fieldErrors.ends_at}
            </p>
          : null}
          {ai.proposedSchedule ?
            <ProposedSchedule proposal={ai.proposedSchedule} currentDate={startDate} currentStart={startTime} onUse={applyProposedSchedule} />
          : null}

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <ModernDatePicker
              label="تاريخ البداية *"
              value={startDate}
              onChange={changeStartDate}
              error={fieldErrors.start_date}
              testId="program-start-date"
            />
            <ModernTimePicker
              label="وقت البداية (24 ساعة، اختياري)"
              value={startTime}
              onChange={changeStartTime}
              error={fieldErrors.start_time || fieldErrors.study_time}
              testId="program-start-time"
            />
            <ModernDatePicker
              label={isOneSession ? 'تاريخ الانتهاء' : 'تاريخ الانتهاء *'}
              value={effectiveEndDate}
              onChange={(v) => {
                setEndDate(v)
                clearField('end_date')
              }}
              error={fieldErrors.end_date}
              disabled={isOneSession}
              hint={isOneSession ? WORKSHOP_SAME_DAY_HINT : undefined}
              testId="program-end-date"
            />
            {isOneSession ?
              <fieldset className="min-w-0 text-[11px] font-black text-navy" data-testid="workshop-duration">
                <legend className="mb-1 block">مدة الورشة</legend>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="مدة الورشة: ساعات"
                    data-testid="workshop-duration-hours"
                    value={durationMinutes == null ? '' : String(splitDuration(durationMinutes).hours)}
                    onChange={(e) => {
                      const h = e.target.value === '' ? 0 : Number(e.target.value)
                      changeWorkshopLength(joinDuration(h, splitDuration(durationMinutes).minutes))
                    }}
                    className={`${EMC_WIZARD_INPUT_BASE} min-h-[46px] bg-white`}
                  >
                    <option value="">ساعات</option>
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={String(h)}>{`${h} ساعة`}</option>
                    ))}
                  </select>
                  <select
                    aria-label="مدة الورشة: دقائق"
                    data-testid="workshop-duration-minutes"
                    value={durationMinutes == null ? '' : String(splitDuration(durationMinutes).minutes)}
                    onChange={(e) => {
                      const m = e.target.value === '' ? 0 : Number(e.target.value)
                      changeWorkshopLength(joinDuration(splitDuration(durationMinutes).hours, m))
                    }}
                    className={`${EMC_WIZARD_INPUT_BASE} min-h-[46px] bg-white`}
                  >
                    <option value="">دقائق</option>
                    {Array.from(
                      new Set([
                        ...Array.from({ length: 12 }, (_, i) => i * 5),
                        // a length derived from saved times may not be a multiple of 5
                        splitDuration(durationMinutes).minutes,
                      ]),
                    )
                      .sort((a, b) => a - b)
                      .map((m) => (
                        <option key={m} value={String(m)}>{`${m} دقيقة`}</option>
                      ))}
                  </select>
                </div>
                <span className="mt-1 block text-[11px] font-semibold text-slate-600">
                  يُحسب وقت الانتهاء تلقائيًا من وقت البداية والمدة.
                </span>
              </fieldset>
            : null}
            <ModernTimePicker
              label="وقت الانتهاء (24 ساعة، اختياري)"
              value={endTime}
              onChange={changeEndTime}
              error={fieldErrors.end_time || workshopTimeError || undefined}
              testId="program-end-time"
            />
            <div className="hidden text-[11px] font-black text-[#0C2A4B]">
              <span className="mb-1 block">تاريخ البداية (اختياري)</span>
              <div className="relative mt-1">
                <Calendar className="pointer-events-none absolute end-3 top-1/2 z-[1] h-4 w-4 -translate-y-1/2 text-[#0077B6]" aria-hidden />
                <input
                  type="text"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value)
                    clearField('start_date')
                  }}
                  className={`${EMC_WIZARD_INPUT_BASE} min-h-[44px] cursor-pointer pe-10 [color-scheme:light] shadow-inner`}
                />
              </div>
              {fieldErrors.start_date ?
                <span className="mt-1 block text-[11px] font-bold text-rose-600">{fieldErrors.start_date}</span>
              : null}
            </div>
            <div className="hidden text-[11px] font-black text-[#0C2A4B]">
              <span className="mb-1 block">وقت البداية (24 ساعة، اختياري)</span>
              <div className="relative mt-1">
                <Clock className="pointer-events-none absolute end-3 top-1/2 z-[1] h-4 w-4 -translate-y-1/2 text-[#0077B6]" aria-hidden />
                <input
                  type="text"
                  step={60}
                  value={startTime}
                  onChange={(e) => {
                    setStartTime(toHHmm(e.target.value))
                    clearField('start_time')
                    clearField('study_time')
                  }}
                  className={`${EMC_WIZARD_INPUT_BASE} min-h-[44px] pe-10 font-mono tabular-nums [color-scheme:light]`}
                  placeholder="20:00"
                />
              </div>
              {fieldErrors.start_time || fieldErrors.study_time ?
                <span className="mt-1 block text-[11px] font-bold text-rose-600">
                  {fieldErrors.start_time || fieldErrors.study_time}
                </span>
              : null}
            </div>
            <div className="hidden text-[11px] font-black text-[#0C2A4B]">
              <span className="mb-1 block">تاريخ الانتهاء (اختياري)</span>
              <div className="relative mt-1">
                <Calendar className="pointer-events-none absolute end-3 top-1/2 z-[1] h-4 w-4 -translate-y-1/2 text-[#0077B6]" aria-hidden />
                <input
                  type="text"
                  value={endDate}
                  onChange={(e) => {
                    setEndDate(e.target.value)
                    clearField('end_date')
                  }}
                  className={`${EMC_WIZARD_INPUT_BASE} min-h-[44px] pe-10 [color-scheme:light]`}
                />
              </div>
              {fieldErrors.end_date ?
                <span className="mt-1 block text-[11px] font-bold text-rose-600">{fieldErrors.end_date}</span>
              : null}
            </div>
            <div className="hidden text-[11px] font-black text-[#0C2A4B]">
              <span className="mb-1 block">وقت الانتهاء (24 ساعة، اختياري)</span>
              <div className="relative mt-1">
                <Clock className="pointer-events-none absolute end-3 top-1/2 z-[1] h-4 w-4 -translate-y-1/2 text-[#0077B6]" aria-hidden />
                <input
                  type="text"
                  step={60}
                  value={endTime}
                  onChange={(e) => {
                    setEndTime(toHHmm(e.target.value))
                    clearField('end_time')
                  }}
                  className={`${EMC_WIZARD_INPUT_BASE} min-h-[44px] pe-10 font-mono tabular-nums [color-scheme:light]`}
                />
              </div>
              {fieldErrors.end_time ?
                <span className="mt-1 block text-[11px] font-bold text-rose-600">{fieldErrors.end_time}</span>
              : null}
            </div>
            <label className="block text-[11px] font-black sm:col-span-2 text-[#0C2A4B]">
              رابط الاجتماع (اختياري)
              <input
                value={meetingLink}
                onChange={(e) => setMeetingLink(e.target.value)}
                dir="ltr"
                className={`${EMC_WIZARD_INPUT_BASE} font-mono`}
              />
            </label>
          </div>
        </FormSectionCard>
      )
    }
    if (currentStep === 3) {
      return (
        <FormSectionCard title="التفاصيل التعليمية" eyebrow="الخطوة 3" icon={GraduationCap}>
          <div className="grid gap-4 sm:grid-cols-2">
            {isOneSession && (
              <div className="sm:col-span-2 rounded-xl border border-[#0077B6]/25 bg-[#0077B6]/8 px-4 py-3">
                <p className="text-sm font-black text-[#0C2A4B]">مدة الورشة: {ONE_SESSION_WORKSHOP_DURATION_AR}</p>
                <p className="mt-1 text-[11px] font-semibold text-[#4a6278]">
                  سيتم عرض مدة الورشة كيوم واحد تلقائياً
                </p>
              </div>
            )}

            {/* Duration & training hours hidden for one-session workshops */}
            {!isOneSession && (
              <label className="block text-[11px] font-black text-[#0C2A4B]">
                المدة (نص للزائر)
                <input value={durationText} onChange={(e) => setDurationText(e.target.value)} className={EMC_WIZARD_INPUT_BASE} placeholder="مثال: 4 أسابيع" />
              </label>
            )}

            {!isOneSession && (
              <label className="block text-[11px] font-black text-[#0C2A4B]">
                عدد الساعات التدريبية
                <input value={trainingHours} onChange={(e) => setTrainingHours(e.target.value)} inputMode="decimal" className={EMC_WIZARD_INPUT_BASE} />
              </label>
            )}

            {/* Language dropdown */}
            <label className="block text-[11px] font-black text-[#0C2A4B]">
              لغة الدورة
              <select value={language} onChange={(e) => setLanguage(e.target.value)} className={EMC_WIZARD_INPUT_BASE}>
                <option value=""> اختياري </option>
                <option value="عربي">عربي</option>
                <option value="إنجليزي">إنجليزي</option>
              </select>
            </label>

            {/* Level dropdown, hidden for workshops */}
            {!isWorkshop && (
              <label className="block text-[11px] font-black text-[#0C2A4B]">
                المستوى
                <select value={level} onChange={(e) => setLevel(e.target.value)} className={EMC_WIZARD_INPUT_BASE}>
                <option value=""> اختياري </option>
                  <option value="مبتدئ">مبتدئ</option>
                  <option value="متوسط">متوسط</option>
                  <option value="متقدم">متقدم</option>
                </select>
              </label>
            )}

            {/* Target audience */}
            <ProgramFieldAssist assist={ai} field="target_audience" value={targetAudience}>
            <label className="block text-[11px] font-black text-[#0C2A4B]">
              الفئة المستهدفة
              <input id={FIELD_ID.target_audience} value={targetAudience} onChange={(e) => setTargetAudience(e.target.value)} className={EMC_WIZARD_INPUT_BASE} />
            </label>
            </ProgramFieldAssist>

            {/* Certificate dropdown */}
            <label className="block text-[11px] font-black text-[#0C2A4B]">
              الشهادة المتاحة
              <select value={certificate} onChange={(e) => setCertificate(e.target.value)} className={EMC_WIZARD_INPUT_BASE}>
                <option value=""> اختياري </option>
                <option value="لا توجد شهادة">لا توجد شهادة</option>
                <option value="شهادة حضور">شهادة حضور</option>
                <option value="شهادة إتمام">شهادة إتمام</option>
                <option value="شهادة مشاركة">شهادة مشاركة</option>
              </select>
            </label>

            {/* Placement test toggle */}
            <div className="sm:col-span-2">
              <p className="mb-2 text-[11px] font-black text-[#0C2A4B]">هل يتطلب اختبار تحديد مستوى؟</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRequiresPlacementTest(false)}
                  className={`rounded-xl border py-2.5 text-[12px] font-black transition ${
                    !requiresPlacementTest
                      ? 'border-[#0C2A4B] bg-[#0C2A4B] text-white shadow-md'
                      : 'border-slate-200 bg-white text-[#0C2A4B]/50 hover:bg-slate-50'
                  }`}
                >
                  لا
                </button>
                <button
                  type="button"
                  onClick={() => setRequiresPlacementTest(true)}
                  className={`rounded-xl border py-2.5 text-[12px] font-black transition ${
                    requiresPlacementTest
                      ? 'border-[#0077B6] bg-[#0077B6] text-white shadow-md'
                      : 'border-slate-200 bg-white text-[#0C2A4B]/50 hover:bg-slate-50'
                  }`}
                >
                  نعم
                </button>
              </div>
            </div>
          </div>

          {/* What you'll learn always shown */}
          <ProgramFieldAssist assist={ai} field={isWorkshop ? 'learning_outcomes' : null} value={learnText}>
          <label className="block text-[11px] font-black text-[#0C2A4B]">
            ماذا ستتعلم؟ (نقطة قصيرة لكل سطر)
            <textarea
              id={isWorkshop ? FIELD_ID.learning_outcomes : undefined}
              value={learnText}
              onChange={(e) => {
                setLearnText(normalizeBulletListText(e.target.value))
                clearField('features')
              }}
              rows={4}
              className={EMC_WIZARD_INPUT_BASE}
              placeholder={'سطر 1\nسطر 2'}
            />
            <BulletListCounter text={learnText} field="features" />
            {fieldErrorFor(fieldErrors, 'features') ?
              <span className="mt-1 block text-[11px] font-bold text-rose-600">{fieldErrorFor(fieldErrors, 'features')}</span>
            : null}
          </label>
          </ProgramFieldAssist>

          {/* Course-only fields: hide for workshops */}
          {!isWorkshop && (
            <>
              <ProgramFieldAssist assist={ai} field="requirements" value={prerequisites}>
              <label className="block text-[11px] font-black text-[#0C2A4B]">
                المتطلبات المسبقة (نقطة قصيرة لكل سطر)
                <textarea
                  id={FIELD_ID.requirements}
                  value={prerequisites}
                  onChange={(e) => {
                    setPrerequisites(normalizeBulletListText(e.target.value))
                    clearField('requirements')
                  }}
                  rows={3}
                  className={EMC_WIZARD_INPUT_BASE}
                  placeholder={'سطر 1\nسطر 2'}
                />
                <BulletListCounter text={prerequisites} field="requirements" />
                {fieldErrorFor(fieldErrors, 'requirements') ?
                  <span className="mt-1 block text-[11px] font-bold text-rose-600">{fieldErrorFor(fieldErrors, 'requirements')}</span>
                : null}
              </label>
              </ProgramFieldAssist>
              <ProgramFieldAssist assist={ai} field="learning_outcomes" value={learningOutcomes}>
              <label className="block text-[11px] font-black text-[#0C2A4B]">
                المخرجات التعليمية (نقطة قصيرة لكل سطر)
                <textarea
                  id={FIELD_ID.learning_outcomes}
                  value={learningOutcomes}
                  onChange={(e) => {
                    setLearningOutcomes(normalizeBulletListText(e.target.value))
                    clearField('learning_outcomes')
                  }}
                  rows={3}
                  className={EMC_WIZARD_INPUT_BASE}
                  placeholder={'سطر 1\nسطر 2'}
                />
                <BulletListCounter text={learningOutcomes} field="learning_outcomes" />
                <p className="mt-1 text-[10px] font-medium text-[#5a6b7d]">
                  للفقرات الطويلة استخدم «الوصف الكامل» في الخطوة 1 لا تضعها هنا.
                </p>
                {fieldErrorFor(fieldErrors, 'learning_outcomes') ?
                  <span className="mt-1 block text-[11px] font-bold text-rose-600">{fieldErrorFor(fieldErrors, 'learning_outcomes')}</span>
                : null}
              </label>
              </ProgramFieldAssist>
              <label className="block text-[11px] font-black text-[#0C2A4B]">
                محاور الدورة (نقطة قصيرة لكل سطر)
                <textarea
                  value={outline}
                  onChange={(e) => {
                    setOutline(normalizeBulletListText(e.target.value))
                    clearField('curriculum_topics')
                  }}
                  rows={3}
                  className={EMC_WIZARD_INPUT_BASE}
                  placeholder={'سطر 1\nسطر 2'}
                />
                <BulletListCounter text={outline} field="curriculum_topics" />
                {fieldErrorFor(fieldErrors, 'curriculum_topics') ?
                  <span className="mt-1 block text-[11px] font-bold text-rose-600">{fieldErrorFor(fieldErrors, 'curriculum_topics')}</span>
                : null}
              </label>
            </>
          )}

          <label className="block text-[11px] font-black text-[#0C2A4B]">
            الكلمات المفتاحية (مفصولة بفواصل)
            <input
              value={keywords}
              onChange={(e) => { setKeywords(e.target.value); clearField('keywords') }}
              className={EMC_WIZARD_INPUT_BASE}
              placeholder="كلمات، مفتاحية"
            />
            {fieldErrorFor(fieldErrors, 'keywords') ?
              <span className="mt-1 block text-[11px] font-bold text-rose-600">{fieldErrorFor(fieldErrors, 'keywords')}</span>
            : null}
          </label>
        </FormSectionCard>
      )
    }
    if (currentStep === 4) {
      return (
        <FormSectionCard title="السعر والتسجيل والإدارة الداخلية" eyebrow="الخطوة 4" icon={CreditCard}>
          <label className="flex items-center gap-3 rounded-2xl border border-slate-200/90 bg-slate-50/80 px-4 py-3 text-[13px] font-black text-[#0C2A4B]">
            <input type="checkbox" checked={priceFree} onChange={(e) => setPriceFree(e.target.checked)} className="size-4 rounded border-slate-300" />
            البرنامج مجاني
          </label>
          {ai.proposedPrice ?
            <ProposedPrice
              proposal={ai.proposedPrice}
              current={{ free: priceFree, price }}
              onUse={(free, amount) => {
                setPriceFree(free)
                if (!free) setPrice(amount)
              }}
            />
          : null}
          {!priceFree ?
            <label className="block text-[11px] font-black text-[#0C2A4B]">
              السعر
              <input value={price} onChange={(e) => setPrice(e.target.value)} className={`${EMC_WIZARD_INPUT_BASE} font-mono`} />
            </label>
          : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-[11px] font-black text-[#0C2A4B]">
              عدد المقاعد
              <input value={capacity} onChange={(e) => setCapacity(e.target.value)} className={EMC_WIZARD_INPUT_BASE} />
            </label>
            <label className="flex items-center gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 text-[13px] font-black text-[#0C2A4B] sm:mt-6">
              <input
                type="checkbox"
                checked={registrationOpen}
                onChange={(e) => setRegistrationOpen(e.target.checked)}
                className="size-4 rounded border-slate-300"
              />
              التسجيل مفتوح
            </label>
          </div>
          <div className="rounded-2xl border border-[#0077B6]/15 bg-[#0077B6]/[0.04] p-4">
            <p className="text-[12px] font-black text-[#0C2A4B]">قيود التسجيل</p>
            <label className="mt-3 flex items-center gap-3 text-[13px] font-black text-[#0C2A4B]">
              <input
                type="checkbox"
                checked={requiresRegistrationCode}
                onChange={(e) => {
                  setRequiresRegistrationCode(e.target.checked)
                  if (!e.target.checked) setRegistrationCode('')
                  clearField('registration_code')
                }}
                className="size-4 rounded border-slate-300"
              />
              يتطلب رمز تسجيل
            </label>
            {requiresRegistrationCode ?
              <label className="mt-3 block text-[11px] font-black text-[#0C2A4B]">
                رمز التسجيل
                <input
                  value={registrationCode}
                  onChange={(e) => {
                    setRegistrationCode(e.target.value)
                    clearField('registration_code')
                  }}
                  className={`${EMC_WIZARD_INPUT_BASE} mt-1 font-mono`}
                  placeholder="أدخل الرمز الذي سيستخدمه الطلاب"
                  maxLength={100}
                />
                {fieldErrorFor(fieldErrors, 'registration_code') ?
                  <span className="mt-1 block text-[11px] font-bold text-rose-600">
                    {fieldErrorFor(fieldErrors, 'registration_code')}
                  </span>
                : null}
              </label>
            : null}
          </div>
          <label className="block text-[11px] font-black text-[#0C2A4B]">
            ملاحظات داخلية (لا تُعرض للزائر عادةً)
            <textarea
              value={adminNotes}
              onChange={(e) => {
                setAdminNotes(e.target.value)
                clearField('notes')
              }}
              rows={3}
              className={EMC_WIZARD_INPUT_BASE}
            />
            {fieldErrorFor(fieldErrors, 'notes') ?
              <span className="mt-1 block text-[11px] font-bold text-rose-600">{fieldErrorFor(fieldErrors, 'notes')}</span>
            : null}
          </label>
          <label className="block text-[11px] font-black text-[#0C2A4B]">
            رابط مجتمع الواتساب (اختياري)
            <input
              value={whatsappCommunityUrl}
              onChange={(e) => {
                setWhatsappCommunityUrl(e.target.value)
                clearField('whatsapp_community_url')
              }}
              dir="ltr"
              className={`${EMC_WIZARD_INPUT_BASE} font-mono`}
              placeholder="https://chat.whatsapp.com/JHpRw1TryB89mUpqSReKh1"
            />
            {fieldErrorFor(fieldErrors, 'whatsapp_community_url') ?
              <span className="mt-1 block text-[11px] font-bold text-rose-600">
                {fieldErrorFor(fieldErrors, 'whatsapp_community_url')}
              </span>
            : null}
          </label>
          <p className="rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-3 text-[11px] font-semibold text-slate-600">
            تم إنشاء السجل بواسطة: {user?.name ? `${user.name} (#${user.id})` : `#${user?.id ?? '—'}`}
          </p>
        </FormSectionCard>
      )
    }
    return (
      <FormSectionCard title="مراجعة نهائية" eyebrow="الخطوة 5" icon={Eye}>
        <p className="text-[13px] font-semibold leading-relaxed text-slate-700">
          سيتم الإرسال إلى واجهة البرامج ({editing ? 'PUT' : 'POST'}) مع كل الحقول المدعومة في الطلب.
        </p>
        <ul className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 text-[12px] font-bold text-slate-700">
          <li>العنوان: {title.trim() || '—'}</li>
          <li>المدرب: {wizardInstructorSummary}</li>
          <li>التسعير: {priceFree ? 'مجاني' : `${price}`}</li>
          <li>الحالة: {status}</li>
        </ul>
      </FormSectionCard>
    )
  }, [
    ai,
    editContactSource,
    applyProposedSchedule,
    currentStep,
    title,
    slug,
    autoSlug,
    expectedSlug,
    publicSection,
    slugChangedOnEdit,
    typedSlugUnusable,
    shortDescription,
    description,
    courseImage,
    kind,
    status,
    sessionFormat,
    departmentId,
    departments,
    trackId,
    tracks,
    instructorQuery,
    instructorId,
    selectedInstructor,
    filteredInstructors,
    wizardInstructorSummary,
    activeCourse,
    canInvite,
    ensureCourse,
    selectExistingInstructor,
    locationText,
    locationType,
    learningFormat,
    startDate,
    startTime,
    endDate,
    effectiveEndDate,
    endTime,
    durationMinutes,
    isOneSession,
    workshopTimeError,
    changeStartDate,
    changeStartTime,
    changeEndTime,
    changeWorkshopLength,
    meetingLink,
    durationText,
    trainingHours,
    language,
    level,
    targetAudience,
    certificate,
    learnText,
    prerequisites,
    learningOutcomes,
    outline,
    keywords,
    priceFree,
    price,
    capacity,
    registrationOpen,
    adminNotes,
    whatsappCommunityUrl,
    editing,
    showLocationField,
    isWorkshop,
    requiresPlacementTest,
    learningPathId,
    learningPaths,
    clearField,
    pickImageFile,
    fieldErrors,
    imagePreviewUrl,
    coverPreviewSrc,
    imageFile,
    imageRemoved,
  ])

  const successSlug = savedCourse?.slug
  const _awaitingFinance = savedCourse
    ? (String((savedCourse as Record<string, unknown>).finance_approval_status) === 'pending')
    : false
  // The finance check comes BEFORE the `editing` branch on purpose: editing a
  // financially relevant field on an approved course sends it back for review,
  // and telling the editor "تم تحديث الدورة بنجاح" would imply the new price
  // is already live when it is not.
  const successTitle = _awaitingFinance
    ? (editing
        ? 'تم حفظ التعديلات وإرسالها إلى الإدارة المالية للمراجعة'
        : 'تم إنشاء البرنامج وإرساله للمراجعة المالية')
    : editing
      ? 'تم تحديث الدورة بنجاح'
      : lastSavedAsPublished
        ? 'تم إنشاء الدورة ونشرها بنجاح'
        : 'تم إنشاء الدورة بنجاح'

  const successDescription = _awaitingFinance
    ? 'لن تظهر القيم الجديدة للطلاب ولن تُستخدم في الدفع قبل اعتمادها من الإدارة المالية.'
    : 'تم حفظ بيانات الدورة.'

  const validationSummary =
    Object.keys(fieldErrors).length > 0 ?
      <div className="mb-2 rounded-2xl border border-rose-200/90 bg-rose-50/90 px-4 py-3 text-right">
        <p className="text-[11px] font-black text-rose-800">تأكّد من الحقول التالية:</p>
        <ul className="mt-2 space-y-1 text-[12px] font-bold text-rose-700">
          {Object.entries(fieldErrors).map(([k, msg]) => {
            const base = k.split('.')[0] ?? k
            return (
              <li key={k}>
                <span className="text-rose-900">{FIELD_LABEL_AR[base] ?? base}:</span> {msg}
              </li>
            )
          })}
        </ul>
      </div>
    : null

  const stepFields = (
    <AnimatePresence mode="wait">
      <motion.div
        key={currentStep}
        initial={emcWizardStepAnimation.initial}
        animate={emcWizardStepAnimation.animate}
        exit={emcWizardStepAnimation.exit}
        transition={emcWizardStepAnimation.transition}
        className="min-h-[240px]"
      >
        {mainFields}
      </motion.div>
    </AnimatePresence>
  )

  const saveDraftControl = (
    <SaveDraftControl asking={replaceAsk} onSave={saveDraftClick} onConfirm={confirmReplaceDraft} onCancel={() => setReplaceAsk(false)} />
  )

  const draftBanner =
    draftOffer && !editing ?
      <div
        className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-customBlue/30 bg-customBlue/[0.07] px-4 py-3 text-[12px] font-bold text-navy"
        data-testid="program-draft-offer"
      >
        <div className="space-y-1">
          <p>{DRAFT_OFFER_TEXT[draftOffer]}</p>
          <p className="text-[11px] text-navy/75">
            {draftOffer === 'other' ?
              'لن تُحفظ تعديلاتك محليًا حتى تختار المتابعة واستبدالها.'
            : 'لن تُحفظ تعديلاتك محليًا حتى تختار استعادة المسودة السابقة أو تجاهلها.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {draftOffer === 'other' ?
            <button
              type="button"
              onClick={clearDraft}
              className="rounded-xl bg-white px-3 py-1.5 text-[11px] font-black text-customBlue shadow-sm ring-1 ring-customBlue/25"
            >
              متابعة واستبدالها
            </button>
          : <>
              <button
                type="button"
                onClick={restoreDraft}
                className="rounded-xl bg-white px-3 py-1.5 text-[11px] font-black text-customBlue shadow-sm ring-1 ring-customBlue/25"
              >
                استعادة
              </button>
              <button type="button" onClick={clearDraft} className="rounded-xl px-3 py-1.5 text-[11px] font-black text-slate-600">
                {draftOffer === 'same-request' ? 'بدء مسودة جديدة' : 'تجاهل'}
              </button>
            </>
          }
        </div>
      </div>
    : null

  const formActions = (
    <FormActions
      showBack={currentStep > 1}
      onBack={goBack}
      showNext={currentStep < STEP_META.length}
      onNext={goNext}
      showSubmit={presentation === 'drawer' ? Boolean(editing) : currentStep === STEP_META.length}
      onSubmit={() => void submit()}
      busy={busy}
      disableNext={busy}
      disableSubmit={busy}
      submitLabel={editing ? 'حفظ التغييرات' : 'حفظ ونشر في النظام'}
      extras={
        <>
          <button
            type="button"
            onClick={() => (onCancelDrawer ?? onClose)()}
            className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-[12px] font-black text-slate-700 shadow-sm"
          >
            إلغاء
          </button>
          {!editing || createdDraft ? saveDraftControl : null}
        </>
      }
    />
  )

  if (presentation === 'drawer') {
    if (!open && !successOpen) return null
    return (
      <>
        {successOpen ?
          <FormSuccessState
            open
            title={successTitle}
            description={successDescription}
            actions={
              <button type="button" onClick={() => { setSuccessOpen(false); onSaved() }} className="rounded-xl bg-[#0C2A4B] px-4 py-2 text-sm font-black text-white">
                العودة للتفاصيل
              </button>
            }
          />
        : (
          <div className="flex min-h-[65vh] flex-col">
            <div className="shrink-0 space-y-3 border-b border-slate-100 pb-4">
              <FormStepper
                steps={STEP_META}
                currentStep={currentStep}
                onStepSelect={(id) => { if (id < currentStep) setCurrentStep(id) }}
                compact
              />
              <div className="h-1 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-gradient-to-l from-[#0077B6] to-[#F28C00]" style={{ width: `${progressPercent}%` }} />
              </div>
              {validationSummary}
            </div>
            <div className="flex-1 overflow-y-auto py-4">
              {draftBanner}
              {stepFields}
            </div>
            <div className="sticky bottom-0 shrink-0 border-t border-slate-200 bg-white/95 py-3 backdrop-blur-sm">
              {formActions}
            </div>
          </div>
        )}
      </>
    )
  }

  return (
    <>
      <FormWizardShell
        open={open && !successOpen}
        onClose={onClose}
        title={editing ? 'تعديل برنامج / دورة' : 'إنشاء برنامج / دورة'}
        eyebrow={`Programs · LMS${isWorkshop ? ' · ورشة' : ''}`}
        stepsMeta={STEP_META}
        currentStep={currentStep}
        onStepSelect={(id) => {
          if (id < currentStep) setCurrentStep(id)
        }}
        progressPercent={progressPercent}
        progressLabel="اكتمال المعالج"
        mainColumn={
          <div className="space-y-2">
            {Object.keys(fieldErrors).length > 0 ?
              <div className="mb-2 rounded-2xl border border-rose-200/90 bg-rose-50/90 px-4 py-3 text-right">
                <p className="text-[11px] font-black text-rose-800">تأكّد من الحقول التالية (ردًّا من الخادم):</p>
                <ul className="mt-2 space-y-1 text-[12px] font-bold text-rose-700">
                  {Object.entries(fieldErrors).map(([k, msg]) => {
                    const base = k.split('.')[0] ?? k
                    return (
                      <li key={k}>
                        <span className="text-rose-900">{FIELD_LABEL_AR[base] ?? base}:</span> {msg}
                      </li>
                    )
                  })}
                </ul>
              </div>
            : null}
            {localDraftSavedAt ?
              <div className="mb-2 flex items-center justify-end rounded-2xl border border-emerald-200/90 bg-emerald-50/90 px-4 py-2 text-[11px] font-black text-emerald-900">
                تم حفظ المسودة {localDraftSavedAt}
              </div>
            : null}
            {draftBanner}
            <AnimatePresence mode="wait">
              <motion.div
                key={currentStep}
                initial={emcWizardStepAnimation.initial}
                animate={emcWizardStepAnimation.animate}
                exit={emcWizardStepAnimation.exit}
                transition={emcWizardStepAnimation.transition}
                className="min-h-[240px]"
              >
                {mainFields}
              </motion.div>
            </AnimatePresence>
            <FormActions
              showBack={currentStep > 1}
              onBack={goBack}
              showNext={currentStep < STEP_META.length}
              onNext={goNext}
              showSubmit={currentStep === STEP_META.length}
              onSubmit={() => void submit()}
              busy={busy}
              disableNext={busy}
              disableSubmit={busy}
              submitLabel={editing ? 'حفظ التعديلات' : 'حفظ ونشر في النظام'}
              extras={saveDraftControl}
            />
          </div>
        }
        sidebar={
          <>
            <FormSummaryPanel rows={summaryRows} />
            <FormHelpCard title="إرشادات الخطوة">{helpByStep}</FormHelpCard>
            <FormChecklist items={checklistItems} />
          </>
        }
      />
      <FormSuccessState
        open={successOpen}
        title={successTitle}
        description={_awaitingFinance ? successDescription : "تم حفظ بيانات الدورة وإتاحتها حسب حالة النشر والتسجيل."}
        actions={
          <div className="flex w-full flex-col gap-3 text-right">
            {successSlug ?
              <a
                href={programPublicPath(savedCourse ?? { slug: successSlug })}
                target="_blank"
                rel="noreferrer"
                onClick={() => {
                  setSuccessOpen(false)
                  onSaved()
                  onClose()
                }}
                className="inline-flex w-full items-center justify-center rounded-2xl bg-gradient-to-l from-[#0077B6] to-[#0C2A4B] px-5 py-3 text-sm font-black text-white shadow-lg"
              >
                عرض الدورة
              </a>
            : null}
            {!editing ?
              <button
                type="button"
                onClick={handleCreateAnother}
                className="inline-flex w-full items-center justify-center rounded-2xl border-2 border-[#0077B6]/40 bg-white px-5 py-3 text-sm font-black text-[#0C2A4B] transition hover:bg-slate-50"
              >
                إنشاء دورة جديدة
              </button>
            : null}
            <Link
              to={listHref}
              onClick={() => {
                setSuccessOpen(false)
                setLastSavedAsPublished(false)
                onSaved()
                onClose()
              }}
              className="inline-flex w-full items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 px-5 py-3 text-sm font-black text-slate-800"
            >
              العودة للقائمة
            </Link>
          </div>
        }
      />
    </>
  )
}
