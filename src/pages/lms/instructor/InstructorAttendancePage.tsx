import axios from 'axios'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import {
  BookOpen,
  CheckCircle2,
  GraduationCap,
  Lock,
  RefreshCw,
  Save,
  ShieldAlert,
  UserCheck,
  Users,
} from 'lucide-react'
import DashboardBreadcrumbs from '@/components/ui/DashboardBreadcrumbs'
import {
  type AttendanceProgramSheet,
  type AttendanceSessionResult,
  allowedAttendanceStatuses,
  attendanceProgramSheetHref,
  fetchInstructorAttendanceSession,
  fetchInstructorCourses,
  fetchInstructorSessions,
  mergeAttendanceRows,
  putInstructorAttendance,
} from '@/api/instructorApi'
import type { AttendanceRow, LmsSession, TeachingCourseLms } from '@/types/lms'
import { AttendanceTable } from '@/components/lms'
import { InstructorHero } from '@/components/instructor'
import { formatSessionPickerLabel } from '@/utils/lmsSession'
import toast from '@/lib/toast'
import { indexCoursesById, isAttendanceRestricted, isSessionAttendanceRestricted } from '@/utils/instructorProgramKind'
import { INCOMPLETE_SHEET_AR, INVALID_STATUS_AR, SHEET_LOCKED_AR, WORKSHOP_RESTRICTED_AR, errorCodeOf, isWorkshopAttendanceRestricted } from '@/api/programAdminApi'

/** Rows that still hold a status this meeting no longer accepts (legacy «متأخر» / «معذور» on a journey course meeting). */
const HIDDEN_STATUS_AR = 'بعض الطلاب محفوظون بحالة لم تعد متاحة («متأخر» أو «معذور»): غيّرها إلى «حاضر» أو «غائب» قبل الحفظ.'

const fmt = (n: number) => new Intl.NumberFormat('en-US').format(n)

const fmtDate = (iso: string | null | undefined): string => {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat('ar', {
      timeZone: 'Europe/Amsterdam',
      numberingSystem: 'latn',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso))
  } catch {
    return iso.slice(0, 10)
  }
}

const STAT_COLORS = {
  present: { bg: 'bg-emerald-500', text: 'text-emerald-700', light: 'bg-emerald-50', border: 'border-emerald-200', label: 'حاضر' },
  absent:  { bg: 'bg-rose-500',    text: 'text-rose-700',    light: 'bg-rose-50',    border: 'border-rose-200',    label: 'غائب'   },
  late:    { bg: 'bg-amber-500',   text: 'text-amber-700',   light: 'bg-amber-50',   border: 'border-amber-200',   label: 'متأخر'  },
  excused: { bg: 'bg-sky-500',     text: 'text-sky-700',     light: 'bg-sky-50',     border: 'border-sky-200',     label: 'معذور'  },
}

function cloneRows(rows: AttendanceRow[]): AttendanceRow[] {
  return rows.map((r) => ({ ...r }))
}

type AttendanceSessionState = {
  lock: Pick<AttendanceSessionResult, 'is_locked' | 'locked_at' | 'locked_by'>
  rows: AttendanceRow[]
  programSheet: AttendanceProgramSheet | null
}

/** Inside the lock banner: where the still-unapproved program sheet of this meeting is approved (on that meeting), or who approves it. */
function ProgramSheetHint({ sheet }: { sheet: AttendanceProgramSheet | null }) {
  if (!sheet || sheet.status !== 'draft') return null
  const href = attendanceProgramSheetHref(sheet)

  return href !== null ? (
    <Link
      to={href}
      data-testid="program-sheet-approve-link"
      className="inline-flex items-center gap-1.5 rounded-lg bg-deepBlue px-3 py-1 text-[11px] font-black text-white transition hover:bg-customBlue focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue"
    >
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
      مراجعة الكشف واعتماده
    </Link>
  ) : (
    <span className="text-[11px] font-bold text-amber-800" data-testid="program-sheet-approver-note">
      يعتمد هذا الكشف فريق البرامج.
    </span>
  )
}

/** Pure I/O — kept outside the component so the load effect and the post-save refresh
 *  share it without either having to call a state-mutating callback. */
async function fetchAttendanceSessionState(sid: number): Promise<AttendanceSessionState> {
  const sessionResult = await fetchInstructorAttendanceSession(sid)

  // Backend show() returns ALL enrolled students with attendance merged.
  // If rows came back (even with null status), use them as the authoritative roster.
  // Only fall back to mergeAttendanceRows if rows is completely empty (no enrollment data).
  const merged = sessionResult.rows.length > 0
    ? sessionResult.rows
    : mergeAttendanceRows([], [])

  return {
    lock: {
      is_locked: sessionResult.is_locked,
      locked_at: sessionResult.locked_at,
      locked_by: sessionResult.locked_by,
    },
    rows: merged,
    programSheet: sessionResult.program_sheet ?? null,
  }
}


export default function InstructorAttendancePage() {
  const [searchParams] = useSearchParams()
  const paramCourseId  = searchParams.get('course_id')  ? Number(searchParams.get('course_id'))  : null
  const paramSessionId = searchParams.get('session_id') ? Number(searchParams.get('session_id')) : null

  const [allSessions, setAllSessions] = useState<LmsSession[]>([])
  const [teachingCourses, setTeachingCourses] = useState<TeachingCourseLms[]>([])
  /** The server refused the sessions list itself with WORKSHOP_ATTENDANCE_RESTRICTED (a stale link to a workshop). */
  const [sessionsRefused, setSessionsRefused] = useState(false)
  /** Clock read once, when the session list lands — lets the auto-select below stay a
   *  pure render adjustment instead of calling `Date.now()` during render. */
  const [sessionsLoadedAt, setSessionsLoadedAt] = useState(0)
  const [courseId,    setCourseId]    = useState<number | ''>('')
  const [sessionId,   setSessionId]   = useState<number | ''>('')
  const [rows,        setRows]        = useState<AttendanceRow[]>([])
  const [baseline,    setBaseline]    = useState<AttendanceRow[]>([])
  const [lockInfo,    setLockInfo]    = useState<Pick<AttendanceSessionResult, 'is_locked' | 'locked_at' | 'locked_by'>>({
    is_locked: false, locked_at: null, locked_by: null,
  })
  /** The program-journey sheet of the selected meeting (sent with the roster), or null. */
  const [programSheet, setProgramSheet] = useState<AttendanceProgramSheet | null>(null)
  const [loading,     setLoading]     = useState(true)
  const [loadingRows, setLoadingRows] = useState(false)
  const [saving,      setSaving]      = useState(false)
  /** The server refused the roster because this is a one-session workshop (its attendance is the programs team's). */
  const [restricted,  setRestricted]  = useState(false)

  // Load all sessions on mount (or for specific course if URL param present).
  // `loading` already starts as `true`, so the effect only has to settle it.
  useEffect(() => {
    let alive = true
    // The courses list is only used to judge sessions whose payload carries no `attendance_allowed` yet; it must never block the page.
    const coursesLoad = Promise.resolve(fetchInstructorCourses()).then((list) => (Array.isArray(list) ? list : [])).catch(() => [] as TeachingCourseLms[])
    Promise.all([fetchInstructorSessions(paramCourseId ? { course_id: paramCourseId } : undefined), coursesLoad])
      .then(([sess, crs]) => {
        if (!alive) return
        setTeachingCourses(crs)
        setAllSessions(sess)
        setSessionsLoadedAt(Date.now())
        const byId = indexCoursesById(crs)
        // A stale deep link to a workshop selects nothing: the restricted panel is shown instead of a roster.
        const picked = paramSessionId ? sess.find((s) => s.id === paramSessionId) : undefined
        if (paramSessionId) {
          if (!(picked && isSessionAttendanceRestricted(picked, byId))) setSessionId(paramSessionId)
        } else if (paramCourseId) {
          const course = byId.get(paramCourseId)
          if (!(course && isAttendanceRestricted(course))) setCourseId(paramCourseId)
        }
      })
      .catch((err) => {
        if (!alive || axios.isCancel(err)) return
        if (isWorkshopAttendanceRestricted(err)) setSessionsRefused(true)
      })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  // Only run once on mount — URL params are read once
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const coursesById = useMemo(() => indexCoursesById(teachingCourses), [teachingCourses])

  // A workshop's sheet is not the instructor's: its meetings are never offered in the pickers.
  const sessions = useMemo(() => allSessions.filter((s) => !isSessionAttendanceRestricted(s, coursesById)), [allSessions, coursesById])

  /** The URL points at a workshop (a bookmark or an old link): show the restricted panel, never a blank page. */
  const staleWorkshopLink = useMemo(() => {
    if (sessionsRefused) return true
    if (paramSessionId) {
      const s = allSessions.find((x) => x.id === paramSessionId)
      if (s && isSessionAttendanceRestricted(s, coursesById)) return true
    }
    if (paramCourseId) {
      const c = coursesById.get(paramCourseId)
      if (c && isAttendanceRestricted(c)) return true
      if (allSessions.some((x) => x.course_id === paramCourseId && isSessionAttendanceRestricted(x, coursesById))) return true
    }

    return false
  }, [sessionsRefused, allSessions, coursesById, paramSessionId, paramCourseId])

  // Unique courses derived from loaded sessions
  const courses = useMemo(() => {
    const seen = new Set<number>()
    const list: { id: number; title: string }[] = []
    sessions.forEach((s) => {
      if (s.course_id && !seen.has(s.course_id)) {
        seen.add(s.course_id)
        list.push({ id: s.course_id, title: s.course_name || `دورة #${s.course_id}` })
      }
    })
    return list.sort((a, b) => a.title.localeCompare(b.title, 'ar'))
  }, [sessions])

  // Sessions filtered by selected course
  const filteredSessions = useMemo(() => {
    if (courseId === '') return sessions
    return sessions.filter((s) => s.course_id === courseId)
  }, [sessions, courseId])

  const selectedSession = useMemo(
    () => (sessionId !== '' ? sessions.find((s) => s.id === Number(sessionId)) ?? null : null),
    [sessions, sessionId],
  )

  // Auto-select nearest upcoming session when course changes — adjusted during render
  // (react.dev "adjusting state when a prop changes") instead of from an effect, so the
  // picker never paints one frame with no session selected.
  const [seenPick, setSeenPick] = useState({ courseId, filteredSessions })
  if (seenPick.courseId !== courseId || seenPick.filteredSessions !== filteredSessions) {
    setSeenPick({ courseId, filteredSessions })
    // Don't auto-select if a session from URL param is already selected for this course
    const alreadySelected =
      sessionId !== '' && filteredSessions.some((s) => s.id === Number(sessionId))
    if (courseId !== '' && filteredSessions.length > 0 && !alreadySelected) {
      const upcoming = filteredSessions
        .filter((s) => s.starts_at && Date.parse(s.starts_at) > sessionsLoadedAt)
        .sort((a, b) => Date.parse(a.starts_at!) - Date.parse(b.starts_at!))
      const nearest = upcoming[0] ?? filteredSessions[filteredSessions.length - 1]
      if (nearest) setSessionId(nearest.id)
    }
  }

  /** The meeting shown right now, for async answers that must not land on another meeting (kept in step after each commit). */
  const selectedSessionRef = useRef<number | null>(null)
  useEffect(() => {
    selectedSessionRef.current = sessionId === '' ? null : Number(sessionId)
  }, [sessionId])

  /** Imperative reload from an event handler (post-save refresh) — outside any effect,
   *  so it may flip to the loading state synchronously. */
  const loadAttendanceRows = useCallback(async (sid: number) => {
    setLoadingRows(true)
    // another meeting was picked while this answer was on its way: that meeting's own load owns the roster, so this answer is dropped
    const stale = () => selectedSessionRef.current !== sid
    try {
      const { lock, rows: merged, programSheet: sheet } = await fetchAttendanceSessionState(sid)
      if (stale()) return
      setLockInfo(lock)
      setProgramSheet(sheet)
      setRows(cloneRows(merged))
      setBaseline(cloneRows(merged))
    } catch (err) {
      if (stale()) return
      if (isWorkshopAttendanceRestricted(err)) setRestricted(true)
      setProgramSheet(null)
      if (import.meta.env.DEV) console.error('[attendance] rows load failed:', err)
      setRows([])
      setBaseline([])
    } finally {
      if (!stale()) setLoadingRows(false)
    }
  }, [])

  // Re-arm (or clear) the roster during render when the session changes, so the new
  // session never paints the previous session's rows as if they were settled.
  const [seenSessionId, setSeenSessionId] = useState(sessionId)
  if (seenSessionId !== sessionId) {
    setSeenSessionId(sessionId)
    setRestricted(false)
    setProgramSheet(null)
    if (sessionId === '') {
      setRows([])
      setBaseline([])
      setLoadingRows(false)
    } else {
      setLoadingRows(true)
    }
  }

  // Load attendance rows when session changes
  useEffect(() => {
    if (sessionId === '') return
    const sid = Number(sessionId)
    let alive = true
    void (async () => {
      try {
        const { lock, rows: merged, programSheet: sheet } = await fetchAttendanceSessionState(sid)
        if (!alive) return
        setLockInfo(lock)
        setProgramSheet(sheet)
        setRows(cloneRows(merged))
        setBaseline(cloneRows(merged))
      } catch (err) {
        if (!alive) return
        setRestricted(isWorkshopAttendanceRestricted(err))
        setProgramSheet(null)
        if (import.meta.env.DEV) console.error('[attendance] rows load failed:', err)
        setRows([])
        setBaseline([])
      } finally {
        if (alive) setLoadingRows(false)
      }
    })()
    return () => { alive = false }
  }, [sessionId])

  function updateRow(studentId: number, patch: { status?: AttendanceRow['status']; notes?: string | null }) {
    setRows((prev) => prev.map((r) => (r.student_id === studentId ? { ...r, ...patch } : r)))
  }

  function markAllPresent() {
    setRows((prev) => prev.map((r) => ({ ...r, status: 'present' as const })))
  }

  function clearAll() {
    setRows((prev) => prev.map((r) => ({ ...r, status: null, notes: null })))
  }

  // a journey meeting offers only the statuses the server accepts (present / absent); null = every status
  const allowedStatuses = allowedAttendanceStatuses(programSheet)
  const hiddenStatusCount = allowedStatuses ? rows.filter((r) => r.status && !allowedStatuses.includes(r.status)).length : 0

  const hasUnsavedChanges = useMemo(() => {
    if (rows.length !== baseline.length) return true
    const base = new Map(baseline.map((r) => [r.student_id, r]))
    return rows.some((r) => {
      const saved = base.get(r.student_id)
      if (!saved) return true
      return (r.status ?? '') !== (saved.status ?? '') || (r.notes ?? '') !== (saved.notes ?? '')
    })
  }, [rows, baseline])

  async function save() {
    if (sessionId === '') return
    if (lockInfo.is_locked) {
      toast.error('تم حفظ الحضور مسبقاً ولا يمكن تعديله.')
      return
    }
    if (rows.some((r) => !r.status)) {
      toast.error('يرجى تحديد حالة الحضور لكل طالب قبل الحفظ.')
      return
    }
    if (hiddenStatusCount > 0) {
      toast.error(HIDDEN_STATUS_AR)
      return
    }
    setSaving(true)
    try {
      const { locked } = await putInstructorAttendance(
        Number(sessionId),
        rows.map((r) => ({ student_id: r.student_id, status: r.status!, notes: r.notes?.trim() || null })),
      )
      toast.success(locked ? 'تم حفظ الحضور بنجاح وتم قفله.' : 'تم حفظ الحضور كمسودة. بعد بدء اللقاء احفظ الكشف مرة أخرى لاعتماده.')
      await loadAttendanceRows(Number(sessionId))
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (isWorkshopAttendanceRestricted(err)) {
        setRestricted(true)
        toast.error(WORKSHOP_RESTRICTED_AR)
      } else if (status === 423) {
        toast.error(errorCodeOf(err) === 'ATTENDANCE_SHEET_APPROVED' ? SHEET_LOCKED_AR : 'تم حفظ الحضور مسبقاً ولا يمكن تعديله.')
        setLockInfo({ is_locked: true, locked_at: null, locked_by: null })
        // locked behind this screen's back: read the meeting again so the rows, the lock details and the program-sheet hint are the server's
        await loadAttendanceRows(Number(sessionId))
      } else if (errorCodeOf(err) === 'INVALID_STATUS') {
        toast.error(INVALID_STATUS_AR)
      } else if (errorCodeOf(err) === 'INCOMPLETE_SHEET') {
        toast.error(INCOMPLETE_SHEET_AR)
      } else {
        if (import.meta.env.DEV) console.error('[attendance] save failed:', err)
        toast.error('تعذّر الحفظ تحقق من صلاحياتك أو نقطة النهاية على الخادم.')
      }
    } finally {
      setSaving(false)
    }
  }

  const attendanceSummary = useMemo(() => {
    const counts = { present: 0, absent: 0, late: 0, excused: 0 }
    rows.forEach((r) => { if (r.status && r.status in counts) counts[r.status as keyof typeof counts]++ })
    return counts
  }, [rows])
  // the legend shows only the statuses this meeting offers; rows still holding a hidden one get their own warning chip
  const visibleSummary = Object.entries(attendanceSummary).filter(([status]) => !allowedStatuses || (allowedStatuses as readonly string[]).includes(status))

  const markedCount = rows.filter((r) => r.status).length
  const showRoster  = sessionId !== '' && !loadingRows && rows.length > 0

  return (
    <div className="space-y-4 pb-24" dir="rtl">
      <DashboardBreadcrumbs items={[
        { label: 'دوراتي', href: '/dashboard/instructor/courses' },
        { label: 'الحضور' },
      ]} />
      <InstructorHero
        title="تسجيل الحضور"
        subtitle="اختر الدورة والجلسة، حدّد حالات الطلاب، ثم احفظ"
        backTo="/dashboard/instructor/courses"
        backLabel="الدورات"
        refreshing={loading}
        pills={loading ? [] : [
          { label: 'دورة',  value: fmt(courses.length)  },
          { label: 'جلسة', value: fmt(sessions.length) },
        ]}
        actions={
          <Link
            to="/dashboard/instructor/attendance/dashboard"
            className="inline-flex items-center gap-1.5 rounded-xl border border-deepBlue/10 bg-white px-4 py-2 text-[12px] font-bold text-deepBlue/70 transition hover:border-[#0077B6]/30"
          >
            لوحة الحضور
          </Link>
        }
      />

      {/* Filters toolbar */}
      <div className="sticky top-16 z-20 rounded-2xl border border-slate-200/80 bg-white/95 p-4 shadow-sm backdrop-blur-sm">
        <div className="flex flex-wrap items-end gap-3">

          {/* Course filter */}
          <label className="grid min-w-0 gap-1" style={{ width: 'min(100%, 300px)' }}>
            <span className="flex items-center gap-1.5 text-[10px] font-black text-[#0C2A4B]/70">
              <GraduationCap className="h-3.5 w-3.5 text-[#0077B6]" />
              الدورة
            </span>
            <select
              value={courseId}
              onChange={(e) => {
                setCourseId(e.target.value === '' ? '' : Number(e.target.value))
                setSessionId('')
              }}
              disabled={loading}
              dir="rtl"
              className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3 text-[12px] font-semibold text-[#0C2A4B] outline-none focus:border-[#0077B6] focus:ring-4 focus:ring-[#0077B6]/10 disabled:opacity-50"
            >
              <option value=""> اختر دورة </option>
              {courses.map((c) => {
                const sessCount = sessions.filter((s) => s.course_id === c.id).length
                return (
                  <option key={c.id} value={c.id}>
                    {c.title}{sessCount > 0 ? ` (${sessCount} جلسة)` : ''}
                  </option>
                )
              })}
            </select>
          </label>

          {/* Session filter only active when course is selected */}
          <label className={`grid min-w-0 gap-1 transition-opacity ${courseId === '' ? 'pointer-events-none opacity-40' : ''}`} style={{ width: 'min(100%, 300px)' }}>
            <span className="flex items-center gap-1.5 text-[10px] font-black text-[#0C2A4B]/70">
              <BookOpen className="h-3.5 w-3.5 text-[#0077B6]" />
              الجلسة
            </span>
            <select
              value={sessionId}
              onChange={(e) => setSessionId(e.target.value === '' ? '' : Number(e.target.value))}
              disabled={loading || courseId === '' || filteredSessions.length === 0}
              dir="rtl"
              className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3 text-[12px] font-semibold text-[#0C2A4B] outline-none focus:border-[#0077B6] focus:ring-4 focus:ring-[#0077B6]/10 disabled:opacity-50"
            >
 <option value="">{courseId === '' ? ' اختر دورة أولاً ': ' اختر جلسة '}</option>
              {filteredSessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {formatSessionPickerLabel(s)}
                </option>
              ))}
            </select>
          </label>

          {lockInfo.is_locked ? (
            <div className="flex h-10 items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 text-[12px] font-black text-amber-700">
              <Lock className="h-4 w-4" />
              تم الحفظ مقفل
            </div>
          ) : (
            <button
              type="button"
              disabled={sessionId === '' || saving || loadingRows || rows.length === 0}
              onClick={() => void save()}
              className="flex h-10 items-center justify-center gap-2 rounded-xl bg-[#F28C00] px-5 text-[12px] font-black text-white shadow-sm transition hover:brightness-105 disabled:opacity-50"
            >
              {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {saving ? 'جارٍ الحفظ…' : 'حفظ الحضور'}
            </button>
          )}
        </div>

        {/* Session context info */}
        {selectedSession && (
          <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
              {selectedSession.course_name && (
                <span className="flex items-center gap-1 font-semibold text-[#0077B6]">
                  <BookOpen className="h-3 w-3" />
                  {selectedSession.course_name}
                </span>
              )}
              {selectedSession.title && selectedSession.title !== selectedSession.course_name && (
                <span className="font-black text-[#0C2A4B]">{selectedSession.title}</span>
              )}
              {selectedSession.starts_at && (
                <span className="text-slate-400">{fmtDate(selectedSession.starts_at)}</span>
              )}
            </div>
          </div>
        )}

        {/* Attendance stats bar */}
        {sessionId !== '' && rows.length > 0 && !loadingRows && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-[#0C2A4B]/70">
              <Users className="h-3.5 w-3.5" />
              {fmt(rows.length)} طالب
            </span>
            <span className="rounded-lg bg-[#0077B6]/10 px-2.5 py-1 text-[11px] font-semibold text-[#0077B6]">
              {fmt(markedCount)} محدّد
            </span>
            {lockInfo.is_locked ? (
              <span data-testid="legacy-lock-banner" className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-black text-amber-700 ring-1 ring-amber-200">
                <span className="inline-flex items-center gap-1">
                  <Lock className="h-3 w-3" aria-hidden />
                  تم حفظ الحضور ولا يمكن تعديله
                </span>
                <ProgramSheetHint sheet={programSheet} />
              </span>
            ) : hasUnsavedChanges ? (
              <span className="rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-black text-amber-700 ring-1 ring-amber-200">
                تغييرات غير محفوظة
              </span>
            ) : null}
            {hiddenStatusCount > 0 ? (
              <span data-testid="hidden-status-chip" className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-black text-amber-800">
                تحتاج تعديل الحالة: {fmt(hiddenStatusCount)}
              </span>
            ) : null}
            {visibleSummary.map(([status, count]) => {
              if (count === 0) return null
              const cfg = STAT_COLORS[status as keyof typeof STAT_COLORS]
              return (
                <span
                  key={status}
                  className={`inline-flex items-center gap-1 rounded-lg border ${cfg.border} ${cfg.light} px-2 py-1 text-[10px] font-black ${cfg.text}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${cfg.bg}`} />
                  {cfg.label}: {fmt(count)}
                </span>
              )
            })}
          </div>
        )}
      </div>

      {/* Main content area */}
      {restricted || staleWorkshopLink ? (
        <div role="alert" className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-5" data-testid="workshop-attendance-restricted">
          <p className="flex items-center gap-2 text-[14px] font-black text-amber-900">
            <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden />
            حضور الورش لا يُدار من حساب المدرّب
          </p>
          <p className="text-[13px] font-semibold leading-relaxed text-amber-900/90">{WORKSHOP_RESTRICTED_AR}</p>
          <Link to="/dashboard/instructor/courses" className="inline-flex items-center rounded-xl bg-navy px-4 py-2 text-[12px] font-black text-white transition hover:bg-customBlue">
            العودة إلى دوراتي
          </Link>
        </div>
      ) : sessionId === '' ? (
        courseId === '' && sessions.length === 0 && !loading ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white py-16 text-center">
            <UserCheck className="mb-3 h-10 w-10 text-slate-300" />
            <p className="text-base font-black text-[#0C2A4B]">لا توجد جلسات</p>
            <p className="mx-auto mt-2 max-w-xs text-[13px] text-slate-400">
              لم يتم إنشاء جلسات لدوراتك بعد
            </p>
          </div>
        ) : courseId !== '' && filteredSessions.length === 0 && !loading ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white py-16 text-center">
            <BookOpen className="mb-3 h-10 w-10 text-slate-300" />
            <p className="text-base font-black text-[#0C2A4B]">لا توجد جلسات لهذه الدورة</p>
            <p className="mx-auto mt-2 max-w-xs text-[13px] text-slate-400">
              أنشئ جلسة للدورة أولاً
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white py-16 text-center">
            <UserCheck className="mb-3 h-10 w-10 text-slate-300" />
            <p className="text-base font-black text-[#0C2A4B]">اختر جلسة للبدء</p>
            <p className="mx-auto mt-2 max-w-xs text-[13px] text-slate-400">
              يمكنك تصفية الجلسات حسب الدورة أولاً، ثم اختيار الجلسة
            </p>
          </div>
        )
      ) : loadingRows ? (
        <div className="space-y-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-100" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white py-14 text-center">
          <Users className="mb-3 h-10 w-10 text-slate-200" />
          <p className="font-black text-[#0C2A4B]">لا يوجد طلاب مسجّلون في هذه الدورة</p>
        </div>
      ) : (
        <AttendanceTable
          rows={rows}
          baseline={baseline}
          onChange={updateRow}
          disabled={saving || lockInfo.is_locked}
          onMarkAllPresent={lockInfo.is_locked ? undefined : markAllPresent}
          onClearAll={lockInfo.is_locked ? undefined : clearAll}
          allowedStatuses={allowedStatuses}
        />
      )}

      {/* Mobile fixed save bar */}
      {showRoster && !lockInfo.is_locked && (
        <div className="fixed inset-x-0 bottom-[var(--emc-fab-dock,0px)] z-30 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-[0_-8px_30px_-12px_rgba(15,23,42,0.15)] backdrop-blur-sm lg:hidden">
          <button
            type="button"
            disabled={saving}
            onClick={() => void save()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#F28C00] py-3 text-[13px] font-black text-white disabled:opacity-50"
          >
            {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {hasUnsavedChanges ? 'حفظ التغييرات' : 'حفظ الحضور'}
          </button>
        </div>
      )}

      {/* Desktop fixed save bar (only when unsaved changes) */}
      {showRoster && !lockInfo.is_locked && hasUnsavedChanges && (
        <div className="fixed inset-x-0 bottom-0 z-30 hidden border-t border-slate-200 bg-white/95 px-6 py-3 shadow-[0_-8px_30px_-12px_rgba(15,23,42,0.15)] backdrop-blur-sm lg:block">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
            <p className="text-[13px] font-bold text-amber-700">لديك تغييرات غير محفوظة</p>
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0077B6] px-5 py-2.5 text-[12px] font-black text-white disabled:opacity-50"
            >
              {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              حفظ الحضور
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
