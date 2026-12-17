import CoverImage from '@/components/ui/CoverImage'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertCircle,
  Award,
  Banknote,
  Briefcase,
  Building2,
  CalendarCheck2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Clock,
  Copy,
  Info,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Tag,
  User,
  Users,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import axios from 'axios'
import { Link, useNavigate, useParams } from 'react-router'
import {
  fetchAdminWorkshopRequestDetail,
  fetchWorkshopWorkflowHistory,
  STEP_ALREADY_PROCESSED_MESSAGE,
  WorkshopFlowError,
  type FlowActionResult,
  type WorkflowHistoryResponse,
  type WorkshopRequestDetail,
  type WorkshopRequestFlow,
} from '../api/workshopRequestsApi'
import { getApiErrorMessage } from '@/api/apiErrors'
import { useAuth } from '../contexts/AuthContext'
import type { User as UserType } from '../types'
import { cn } from '@/lib/utils'
import { CreateWorkshopFromRequestButton } from '@/components/programs/aiAssist/CreateWorkshopFromRequestButton'
import { WorkshopFlowTimeline } from '@/components/workshopRequests/WorkshopFlowTimeline'
import { CurrentStepPanel } from '@/components/workshopRequests/CurrentStepPanel'
import { RejectionPanel } from '@/components/workshopRequests/RejectionPanel'
import { SavedSchedule } from '@/components/workshopRequests/ScheduleChooser'
import { MarketingAcknowledgement } from '@/components/workshopRequests/MarketingStepPanel'
import { LinkedProgramCard } from '@/components/workshopRequests/ProgramLinkPanel'
import { OperationsSetupSummary } from '@/components/workshopRequests/OperationsSetupPanel'
import { MARKETING_STEP, OPERATIONS_STEP, OPTION_ORDINAL, PROGRAMS_STEP, WORKSHOP_REQUESTS_PATH, formatFlowDate } from '@/components/workshopRequests/flowFormat'
import type { RunFlowAction } from '@/components/workshopRequests/flowUi'

const ROLE_TO_DEPT: Record<string, string> = {
  quality_manager:    'quality_governance',
  finance_manager:    'finance',
  marketing_manager:  'media_marketing',
  executive_admin:    'executive_admin',
  programs_manager:   'programs_tracks',
  operations_manager: 'operations',
}

function getEffectiveDept(user: UserType | null): string | null {
  if (!user) return null
  const role = user.role ?? ''
  if (ROLE_TO_DEPT[role]) return ROLE_TO_DEPT[role]
  return user.department ?? null
}

const WORKFLOW_STATUS_COLORS: Record<string, string> = {
  pending:        'bg-amber-50 text-amber-800 ring-amber-200',
  in_review:      'bg-brand-50 text-brand-700 ring-brand-200',
  final_approval: 'bg-brand-100 text-brand-800 ring-brand-200',
  final_approved: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  rejected:       'bg-red-50 text-red-800 ring-red-200',
}

const WORKFLOW_STATUS_LABELS: Record<string, string> = {
  pending:        'قيد الانتظار',
  in_review:      'قيد المراجعة',
  final_approval: 'موافقة نهائية',
  final_approved: 'معتمد نهائيًا',
  rejected:       'مرفوض',
}

/** Conflicts that mean «the request changed under you»: refetch, say so, and close the panel that asked. */
const REFRESH_CODES = new Set(['EXPECTED_STEP_REQUIRED', 'WORKSHOP_REQUEST_ALREADY_LINKED', 'REJECTION_ALREADY_SENT', 'REJECTION_NOTICE_IN_PROGRESS', 'REQUEST_CLOSED', 'NOT_AT_MARKETING_STEP', 'NOT_PENDING_REJECTION_NOTICE'])

const sectionCard = 'rounded-3xl border border-white/70 bg-white/90 p-5 shadow-sm ring-1 ring-slate-200/60 sm:p-6'

// ── Info row ──────────────────────────────────────────────────────────────────

function InfoRow({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  if (!value || value === '—') return null
  return (
    <div className="flex items-start gap-3 border-b border-slate-100 pb-3 last:border-0">
      <div className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-xl bg-customBlue/10 text-customBlue">
        <Icon className="h-3.5 w-3.5" aria-hidden />
      </div>
      <div className="min-w-0 flex-1 text-right">
        <p className="text-[11px] font-black text-slate-500">{label}</p>
        <p className="mt-0.5 break-words text-[13px] font-semibold text-deepBlue">{value}</p>
      </div>
    </div>
  )
}

// ── Announcement card ─────────────────────────────────────────────────────────

function AnnouncementCard({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false)
  const [copied, setCopied] = useState(false)
  const THRESHOLD = 400
  const isLong = text.length > THRESHOLD
  const displayText = !expanded && isLong ? text.slice(0, THRESHOLD) + '…' : text

  function copy() {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2200)
    })
  }

  return (
    <div className={sectionCard}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-black text-deepBlue">نص الإعلان المقترح</h2>
        <button
          type="button"
          onClick={copy}
          className={cn(
            'inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-black transition',
            copied
              ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
              : 'border-slate-200 bg-white text-deepBlue hover:border-customBlue/30 hover:text-customBlue',
          )}
        >
          {copied
            ? <><Check className="h-3.5 w-3.5" aria-hidden /> تم النسخ</>
            : <><Copy className="h-3.5 w-3.5" aria-hidden /> نسخ النص</>
          }
        </button>
      </div>

      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-50 to-white p-5 shadow-inner ring-1 ring-slate-200/70">
        <p className="relative whitespace-pre-wrap break-words text-[14px] font-medium leading-[1.9] text-deepBlue/90">
          {displayText}
        </p>
      </div>

      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded(v => !v)}
          className="mt-3 inline-flex items-center gap-1 text-[12px] font-black text-customBlue transition hover:opacity-80"
        >
          {expanded
            ? <><ChevronUp className="h-3.5 w-3.5" aria-hidden /> عرض مختصر</>
            : <><ChevronDown className="h-3.5 w-3.5" aria-hidden /> عرض كامل</>
          }
        </button>
      )}
    </div>
  )
}

// ── Legacy history → a read-only path (only when the server sent no `flow`) ───────────────────────────────

function flowFromHistory(detail: WorkshopRequestDetail, history: WorkflowHistoryResponse | null): WorkshopRequestFlow | null {
  const steps = history?.all_steps ?? detail.workflow_steps ?? []
  if (steps.length === 0) return null
  const closed = ['final_approved', 'rejected'].includes(detail.workflow_status)
  return {
    current_step: detail.current_step,
    current_department: detail.current_department,
    workflow_status: detail.workflow_status,
    status_label: detail.status_label ?? null,
    is_closed: closed,
    is_paid: detail.price_type === 'paid',
    steps: steps.map((s) => ({
      number: s.step_number,
      key: s.department_key,
      label: s.department_label,
      status: s.status === 'pending' && s.step_number > detail.current_step ? 'upcoming' : s.status,
      status_label: null,
      actor: null,
      actor_name: s.actor_name,
      acted_at: s.acted_at,
      notes: s.notes,
      is_current: s.is_current ?? (s.step_number === detail.current_step && !closed),
    })),
    schedule: {
      approved_date: detail.approved_date ?? null,
      approved_time: detail.approved_time ?? null,
      approved_date_option: detail.approved_date_option ?? null,
      is_custom: false,
      set_by: null,
      set_at: null,
      options: [1, 2, 3].map((n) => ({
        option: n,
        date: (detail[`proposed_date_${n}` as keyof WorkshopRequestDetail] as string | null) ?? null,
        time: (detail[`proposed_time_${n}` as keyof WorkshopRequestDetail] as string | null) ?? null,
      })),
    },
    operations_setup: null,
    linked_program: null,
    marketing_task: null,
    marketing_acknowledged_by: null,
    marketing_acknowledged_at: null,
    rejection: null,
    images: { workshop_image_url: detail.workshop_image_url ?? null, speaker_photo_url: detail.speaker_photo_url },
    actions: {
      can_approve: false,
      can_reject: false,
      can_link_program: false,
      can_set_schedule: false,
      can_marketing_acknowledge: false,
      can_send_rejection: false,
      can_open_marketing_task: false,
      can_edit_operations_setup: false,
    },
  }
}

// ── Main page ──────────────────────────────────────────────────────────────────

/** Pure I/O — no state plumbing, so the mount effect and the imperative reloads can share it. */
type RequestLoad =
  | { ok: true; detail: WorkshopRequestDetail; history: WorkflowHistoryResponse | null }
  | { ok: false; forbidden: boolean; message: string }

async function loadWorkshopRequest(numId: number): Promise<RequestLoad> {
  try {
    const detail = await fetchAdminWorkshopRequestDetail(numId)
    // the detail carries the whole path (`flow`); the history endpoint is read only for a server that does not send it
    let history: WorkflowHistoryResponse | null = null
    if (!detail.flow) {
      try {
        history = await fetchWorkshopWorkflowHistory(numId)
      } catch {
        history = null
      }
    }
    return { ok: true, detail, history }
  } catch (e) {
    const status = axios.isAxiosError(e) ? e.response?.status : undefined
    if (status === 403) {
      return {
        ok: false,
        forbidden: true,
        message: getApiErrorMessage(e) || 'غير مصرح لك بالوصول لهذا الطلب.',
      }
    }
    if (status === 404) {
      return { ok: false, forbidden: false, message: 'الطلب غير موجود.' }
    }
    return {
      ok: false,
      forbidden: false,
      message: getApiErrorMessage(e) || 'تعذّر تحميل بيانات الطلب.',
    }
  }
}

type Feedback = { type: 'success' | 'info' | 'error'; message: string }

export default function WorkshopRequestDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const navigate = useNavigate()

  const [detail, setDetail] = useState<WorkshopRequestDetail | null>(null)
  const [history, setHistory] = useState<WorkflowHistoryResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [forbidden, setForbidden] = useState(false)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)

  const numId = Number(id)

  /** Imperative full reload (retry button) — outside any effect, so flipping to the loading state is fine here. */
  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    setForbidden(false)
    const res = await loadWorkshopRequest(numId)
    if (res.ok) {
      setDetail(res.detail)
      setHistory(res.history)
    } else {
      setForbidden(res.forbidden)
      setError(res.message)
    }
    setLoading(false)
  }, [numId])

  /** Re-read the request in place after an action, keeping the page on screen. */
  const refresh = useCallback(async () => {
    const res = await loadWorkshopRequest(numId)
    if (res.ok) {
      setDetail(res.detail)
      setHistory(res.history)
    }
  }, [numId])

  // Re-arm the load state during render when the route id changes (react.dev
  // "adjusting state when a prop changes"); the effect below then only does I/O.
  // `Object.is` (not `!==`) because `numId` is `NaN` for a non-numeric route id.
  const [seenId, setSeenId] = useState(numId)
  if (!Object.is(seenId, numId)) {
    setSeenId(numId)
    if (numId > 0) {
      setLoading(true)
      setError('')
      setForbidden(false)
      setFeedback(null)
    }
  }

  useEffect(() => {
    if (!(numId > 0)) return
    let alive = true
    void (async () => {
      const res = await loadWorkshopRequest(numId)
      if (!alive) return
      if (res.ok) {
        setDetail(res.detail)
        setHistory(res.history)
      } else {
        setForbidden(res.forbidden)
        setError(res.message)
      }
      setLoading(false)
    })()
    return () => { alive = false }
  }, [numId])

  const run: RunFlowAction = useCallback(
    async (call: () => Promise<FlowActionResult>) => {
      // one action at a time, whatever the buttons' state says (a double click lands before React re-renders)
      if (inFlight.current) return null
      inFlight.current = true
      setBusy(true)
      setFeedback(null)
      try {
        const res = await call()
        if (res.detail) setDetail(res.detail)
        else await refresh()
        setFeedback({ type: 'success', message: res.message || 'تم تنفيذ الإجراء.' })
        return null
      } catch (e) {
        const err = e instanceof WorkshopFlowError ? e : new WorkshopFlowError('حدث خطأ. يرجى المحاولة مرة أخرى.', null, null, {}, null)
        if (err.alreadyProcessed || (err.code !== null && REFRESH_CODES.has(err.code))) {
          await refresh()
          setFeedback({ type: 'info', message: err.alreadyProcessed ? STEP_ALREADY_PROCESSED_MESSAGE : `${err.message} تم تحديث الطلب.` })
          return null
        }
        if (err.detail) setDetail(err.detail)
        return err
      } finally {
        inFlight.current = false
        setBusy(false)
      }
    },
    [refresh],
  )

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center" role="status" aria-label="جارٍ تحميل الطلب">
        <Loader2 className="h-10 w-10 animate-spin text-customBlue" aria-hidden="true" />
      </div>
    )
  }

  const isDeptManager = user?.role === 'department_manager' || user?.role === 'dept_manager'
  const hasDeptLinked = Boolean(getEffectiveDept(user))

  if (error || !detail) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center" dir="rtl">
        <AlertCircle className={cn('h-10 w-10', forbidden ? 'text-amber-500' : 'text-red-500')} aria-hidden="true" />
        <p className="text-[15px] font-bold text-slate-600">{error || 'الطلب غير موجود'}</p>
        {forbidden && isDeptManager && !hasDeptLinked && (
          <div className="max-w-md rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-right">
            <p className="text-[13px] font-black text-amber-800">لم يتم ربط حسابك بإدارة</p>
            <p className="mt-1 text-[12px] font-semibold text-amber-700">
              حسابك يحمل دور "مدير الإدارة" ولكن لم يتم تعيينك كمسؤول عن أي إدارة بعد.
            </p>
          </div>
        )}
        <div className="mt-2 flex items-center gap-3">
          {!forbidden && (
            <button type="button" onClick={() => void load()}
              className="rounded-2xl border-2 border-slate-200 bg-white px-6 py-2.5 text-[13px] font-black text-slate-600 transition hover:border-slate-300">
              إعادة المحاولة
            </button>
          )}
          <button type="button" onClick={() => navigate(-1)}
            className="rounded-2xl bg-customBlue px-6 py-2.5 text-[13px] font-black text-white">
            رجوع
          </button>
        </div>
      </div>
    )
  }

  const flow = detail.flow ?? flowFromHistory(detail, history)
  const isFinal = ['final_approved', 'rejected'].includes(detail.workflow_status)
  const canAct = detail.can_act ?? history?.can_act ?? false
  const isHistoryViewer = !canAct && !isFinal &&
    (detail.is_history_viewer === true || history?.is_history_viewer === true)

  const wfBadgeColor = WORKFLOW_STATUS_COLORS[detail.workflow_status] ?? 'bg-slate-100 text-slate-600 ring-slate-200'
  const wfLabel = flow?.status_label ?? detail.status_label ?? WORKFLOW_STATUS_LABELS[detail.workflow_status] ?? detail.workflow_status
  const workshopImage = flow?.images.workshop_image_url ?? detail.workshop_image_url ?? null
  const speakerPhoto = flow?.images.speaker_photo_url ?? detail.speaker_photo_url
  const approvedOption = flow?.schedule.approved_date_option ?? detail.approved_date_option ?? detail.selected_date_option ?? null
  const customApproved = Boolean(flow?.schedule.approved_date) && !flow?.schedule.approved_date_option
  const editsSetupHere = Boolean(flow && !flow.is_closed && flow.current_step === OPERATIONS_STEP && flow.actions.can_edit_operations_setup)

  return (
    <main dir="rtl" className="min-h-screen bg-gradient-to-br from-slate-100 via-white to-customBlue/[0.05] pb-24 pt-[5.25rem]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">

        {/* Action feedback */}
        <div aria-live="polite">
          <AnimatePresence>
            {feedback && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                data-testid="flow-feedback"
                className={cn(
                  'mb-5 flex items-start gap-2 rounded-2xl px-5 py-3 text-[13px] font-bold ring-1',
                  feedback.type === 'success' && 'bg-emerald-50 text-emerald-800 ring-emerald-200',
                  feedback.type === 'info' && 'bg-brand-50 text-brand-800 ring-brand-200',
                  feedback.type === 'error' && 'bg-red-50 text-red-800 ring-red-200',
                )}
              >
                {feedback.type === 'info' ? <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : null}
                <span className="min-w-0 break-words">{feedback.message}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* ── Header ─────────────────────────────────────────────────────── */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative overflow-hidden rounded-3xl border border-white/80 bg-gradient-to-l from-deepBlue via-brand-900 to-detail-ink px-5 py-7 text-white shadow-xl sm:px-8 sm:py-8"
        >
          <div className="pointer-events-none absolute -left-24 top-0 h-48 w-48 rounded-full bg-customBlue/25 blur-3xl" aria-hidden="true" />
          <div className="relative">
            <nav aria-label="مسار الصفحة" className="flex flex-wrap items-center gap-2 text-[13px] font-bold text-white/80">
              <Link to={WORKSHOP_REQUESTS_PATH} className="transition hover:text-white">
                طلبات البرامج
              </Link>
              <ChevronLeft className="h-4 w-4 shrink-0 rotate-180 text-customOrange" aria-hidden="true" />
              <span className="text-white">#{detail.id}</span>
            </nav>
            <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <h1 className="break-words text-2xl font-black sm:text-3xl">{detail.program_name}</h1>
                <p className="mt-2 break-words text-[14px] font-semibold text-white/75">
                  {detail.requester_name}
                  {detail.requester_email ? ` · ${detail.requester_email}` : ''}
                </p>
              </div>
              <span className={cn('mt-1 max-w-full shrink-0 rounded-2xl px-3.5 py-1.5 text-[12px] font-black ring-1', wfBadgeColor)} data-testid="request-status-badge">
                {wfLabel}
              </span>
            </div>

            {isHistoryViewer && (
              <div className="mt-5">
                <span className="inline-flex items-center gap-2 rounded-2xl bg-white/15 px-4 py-2 text-[13px] font-black text-white/90 ring-1 ring-white/25">
                  <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  تمت مراجعتك لهذا الطلب — عرض للاطلاع فقط
                </span>
              </div>
            )}
            <CreateWorkshopFromRequestButton
              requestId={detail.id}
              currentStep={detail.current_step}
              rejected={detail.workflow_status === 'rejected' || detail.status === 'rejected'}
              linkedProgramId={flow?.linked_program?.id ?? null}
              className="mt-5"
            />
          </div>
        </motion.div>

        {/* ── Body grid ───────────────────────────────────────────────────── */}
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">

          {/* The request's path */}
          <div className="min-w-0 lg:col-span-5">
            <div className={cn(sectionCard, 'lg:sticky lg:top-28')}>
              {flow ?
                <WorkshopFlowTimeline flow={flow} />
              : <p className="text-[13px] font-semibold text-slate-500">لا يتوفر تسلسل هذا الطلب حاليًا.</p>}
            </div>
          </div>

          {/* Actions + request data */}
          <div className="min-w-0 space-y-5 lg:col-span-7">

            {flow?.rejection ?
              <RejectionPanel
                requestId={detail.id}
                rejection={flow.rejection}
                canSend={flow.actions.can_send_rejection}
                busy={busy}
                run={run}
              />
            : null}

            {flow && detail.flow ?
              <CurrentStepPanel key={`step-${flow.current_step}-${flow.workflow_status}`} requestId={detail.id} flow={flow} busy={busy} run={run} />
            : null}

            {/* Linked program and marketing confirmation stay visible after their step */}
            {flow?.linked_program && flow.current_step !== PROGRAMS_STEP ?
              <LinkedProgramCard program={flow.linked_program} />
            : null}
            {flow && flow.current_step !== MARKETING_STEP ? <MarketingAcknowledgement flow={flow} /> : null}

            {/* «متطلبات التجهيز» read-only: every stage after it, and any viewer who may not edit it at step 3 (the editor is in the panel) */}
            {flow && detail.flow && !editsSetupHere && (flow.current_step >= OPERATIONS_STEP || (flow.operations_setup && flow.operations_setup.status !== 'empty')) ?
              <OperationsSetupSummary setup={flow.operations_setup} schedule={flow.schedule} />
            : null}

            {/* 1. بيانات مقدم الطلب */}
            <section className={sectionCard} aria-labelledby="requester-title">
              <h2 id="requester-title" className="mb-4 text-[15px] font-black text-deepBlue">بيانات مقدم الطلب</h2>
              <div className="space-y-3">
                <InfoRow icon={User} label="الاسم الكامل" value={detail.requester_name ?? '—'} />
                <InfoRow icon={Mail} label="البريد الإلكتروني" value={detail.requester_email ?? '—'} />
                {detail.requester_phone && (
                  <InfoRow icon={Phone} label="رقم الجوال" value={detail.requester_phone} />
                )}
                {detail.requester_department && (
                  <InfoRow icon={Building2} label="القسم أو الجهة" value={detail.requester_department} />
                )}
              </div>
            </section>

            {/* 2. بيانات البرنامج */}
            <section className={sectionCard} aria-labelledby="program-title">
              <h2 id="program-title" className="mb-4 text-[15px] font-black text-deepBlue">بيانات البرنامج</h2>

              {workshopImage ?
                <figure className="mb-4">
                  <CoverImage
                    src={workshopImage}
                    variant="detail"
                    alt={`صورة الورشة: ${detail.program_name}`}
                    className="rounded-2xl ring-1 ring-slate-200"
                    imgTestId="workshop-image"
                  />
                  <figcaption className="mt-1.5 text-[11px] font-semibold text-slate-500">صورة الورشة المرفقة مع الطلب</figcaption>
                </figure>
              : null}

              <div className="mb-4 flex items-start gap-4">
                {speakerPhoto && (
                  <img
                    src={speakerPhoto}
                    alt={detail.speaker_name}
                    className="h-16 w-16 shrink-0 rounded-2xl object-cover shadow-md ring-2 ring-white"
                    loading="lazy"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="break-words text-[15px] font-black text-deepBlue">{detail.speaker_name}</p>
                  {detail.speaker_job_title && (
                    <div className="mt-1 inline-flex max-w-full items-center gap-1.5 rounded-xl bg-customBlue/10 px-2.5 py-0.5">
                      <Briefcase className="h-3 w-3 shrink-0 text-customBlue" aria-hidden />
                      <span className="break-words text-[12px] font-black text-customBlue">{detail.speaker_job_title}</span>
                    </div>
                  )}
                </div>
              </div>

              {detail.categories && detail.categories.length > 0 && (
                <div className="border-t border-slate-100 pt-4">
                  <div className="flex items-start gap-2.5">
                    <Tag className="mt-0.5 h-4 w-4 shrink-0 text-customBlue" aria-hidden />
                    <div className="min-w-0 flex-1 text-right">
                      <p className="mb-1.5 text-[11px] font-black text-slate-500">الفئات</p>
                      <div className="flex flex-wrap gap-1.5">
                        {detail.categories.map(cat => (
                          <span key={cat} className="rounded-xl border border-customBlue/20 bg-customBlue/[0.06] px-2.5 py-0.5 text-[11px] font-bold text-deepBlue">
                            {cat}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* 3. تفاصيل التنفيذ */}
            <section className={sectionCard} aria-labelledby="execution-title">
              <h2 id="execution-title" className="mb-4 text-[15px] font-black text-deepBlue">تفاصيل التنفيذ</h2>
              <div className="space-y-3">
                {detail.topics && (
                  <div className="border-b border-slate-100 pb-3 last:border-0">
                    <p className="text-[11px] font-black text-slate-500">المواضيع والمحاور</p>
                    <p className="mt-1.5 whitespace-pre-wrap break-words text-[13px] font-semibold leading-relaxed text-deepBlue">
                      {detail.topics}
                    </p>
                  </div>
                )}
                {detail.target_audience && (
                  <InfoRow icon={Users} label="الجمهور المستهدف" value={detail.target_audience} />
                )}
                {detail.location_types && detail.location_types.length > 0 && (
                  <InfoRow icon={MapPin} label="طريقة أو مكان التنفيذ" value={detail.location_types.join(' / ')} />
                )}
                <InfoRow
                  icon={Banknote}
                  label="رسوم الحضور"
                  value={detail.price_type === 'free' ? 'مجاني' : `مدفوع ${detail.price_amount ?? ''} ريال`}
                />
              </div>
            </section>

            {/* 4. المواعيد المقترحة (the requester's originals never change; the approved one is marked) */}
            <section className={sectionCard} aria-labelledby="dates-title">
              <h2 id="dates-title" className="mb-4 text-[15px] font-black text-deepBlue">المواعيد المقترحة</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {([1, 2, 3] as const).map((n) => {
                  const d = detail[`proposed_date_${n}` as keyof WorkshopRequestDetail] as string | null
                  const t = detail[`proposed_time_${n}` as keyof WorkshopRequestDetail] as string | null
                  const hasDate = Boolean(d)
                  const isSelected = approvedOption === n
                  return (
                    <div
                      key={n}
                      className={cn(
                        'rounded-2xl border p-4 text-center',
                        isSelected
                          ? 'border-emerald-400/70 bg-emerald-50/80 ring-1 ring-emerald-300/60'
                          : hasDate
                            ? 'border-customBlue/20 bg-customBlue/[0.04]'
                            : 'border-slate-200/80 bg-slate-50/60 opacity-60',
                      )}
                    >
                      <p className={cn('text-[11px] font-black', isSelected ? 'text-emerald-700' : 'text-customBlue')}>
                        الخيار {OPTION_ORDINAL[n - 1]}
                      </p>
                      <p className="mt-2 text-[13px] font-black text-deepBlue">{formatFlowDate(d)}</p>
                      {t && <p className="mt-1 text-[12px] font-semibold tabular-nums text-slate-500">{t.trim()}</p>}
                      {isSelected && (
                        <p className="mt-2 flex items-center justify-center gap-1 text-[11px] font-black text-emerald-700">
                          <Award className="h-3 w-3" aria-hidden="true" />
                          الموعد المعتمد
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
              {flow && (customApproved || (flow.schedule.approved_date && flow.schedule.set_by)) ?
                <div className="mt-3">
                  <SavedSchedule schedule={flow.schedule} />
                </div>
              : null}
              {!flow?.schedule.approved_date && !approvedOption ?
                <p className="mt-3 flex items-center gap-1.5 text-[12px] font-semibold text-slate-500">
                  <CalendarCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                  يُعتمد الموعد في مرحلة إدارة العمليات والتشغيل.
                </p>
              : null}
            </section>

            {/* 5. نص الإعلان المقترح */}
            {detail.generated_announcement_text && (
              <AnnouncementCard text={detail.generated_announcement_text} />
            )}
          </div>
        </div>
      </div>
    </main>
  )
}
