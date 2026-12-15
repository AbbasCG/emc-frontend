import { ticketActionLabel } from '@/components/tickets/ops/ticketOpsUi';
import { Link } from 'react-router';
import { TICKET_STAGE_CARD } from '@/lib/myWork';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { ticketService } from '@/services/ticketService';
import { apiErrorCode, apiMessage, httpStatus } from '@/services/ticketOpsService';
import { getLaravelFieldErrors } from '@/api/apiErrors';
import { SUBMIT_DURATION_REQUIRED_MESSAGE, SubmitDurationSection } from '@/components/tickets/modals/SubmitDurationSection';
import { actualDraftToMinutes, actualDurationMessage, emptyActualDuration, type ActualDurationDraft } from '@/lib/taskEstimate';
import { useAuth } from '@/contexts/AuthContext';
import { usePageAccess } from '@/contexts/PageAccessContext';
import { useMyWorkspace } from '@/hooks/useMyWorkspace';
import { useNow } from '@/hooks/useNow';
import { useAutoRefresh } from '@/hooks/useAutoRefresh';
import { acceptMyTask, rejectMyTask } from '@/api/tasksApi';
import { MEMBER_ENDPOINTS } from '@/api/taskEndpoints';
import { taskApiMessage } from '@/api/taskErrors';
import TaskRejectModal from '@/components/operations/TaskRejectModal';
import { buildWorkspaceRows, countWorkspace } from '@/lib/workspaceRows';
import { workspaceFailureText } from '@/lib/workspaceLoadFailure';
import type { OpsTask } from '@/types/operations';
import type { TaskActionResult } from '@/api/taskActionsApi';
import type { Ticket, TicketAttachment } from '@/types/ticket';
import TicketStatusBadge from './TicketStatusBadge';
import SlaCountdownTimer from './SlaCountdownTimer';
import { TicketAttachmentCard } from './TicketAttachmentCard';
import WorkspaceTaskCard from './WorkspaceTaskCard';
import WorkspaceTaskDetail, { WorkspaceTaskSidePanel } from './WorkspaceTaskDetail';
import { InfoRow, SectionTitle, StatCard, WorkspaceKindBadge } from './WorkspaceParts';
import { PRIORITY_META } from './workspacePriority';
import { ASSIGNEE_WORKSPACE_LABEL } from '@/utils/assigneeWorkspace';
import {
  UserCheck,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ThumbsUp,
  ThumbsDown,
  Flag,
  MessageSquare,
  UploadCloud,
  X,
  History,
  ChevronLeft,
  Paperclip,
  User as UserIcon,
  CalendarClock,
  Lock,
  Inbox,
  ListChecks,
  WifiOff,
  Video,
  KanbanSquare,
  ExternalLink,
} from 'lucide-react';
import toast from '@/lib/toast';
import { fetchMeetings } from '@/api/meetingsApi';
import type { OpsMeeting } from '@/types/operations';
import { formatDateTime24 } from '@/utils/time24';

// Brand V2.2 tokens only (raw hex is lint-forbidden):
//   primary brand-500 · secondary accent-500 (solid; accent-600/800 for text on light)
//   tertiary navy · neutral muted-500 · background slate-50

// ── Types ───────────────────────────────────────────────────────────────────
type ActiveModal =
  | { type: 'reject'; ticketId: number; reason: string }
  | { type: 'resolve'; ticketId: number; summary: string; files: File[]; status: 'RESOLVED' | 'UNRESOLVED'; unresolvedReason: string; internalNote: string; actual: ActualDurationDraft; actualError: string | null }
  | null;

type ListTab = 'active' | 'closed';

const BOARD_PATH = '/dashboard/operations/board';

const ACTION_LABEL: Record<string, string> = {
  SUBMITTED:         'إدخال التذكرة',
  APPROVED:          'اعتمدتها الإدارة',
  ACCEPTED:          'قبلت التكليف',
  REJECTED_TASK:     'اعتذرت عن الاستلام',
  RESOLVED:          'تم الحل والإغلاق',
  MARKED_UNRESOLVED: 'تعذر الحل — تصعيد',
  REASSIGNED:        'إعادة توجيه',
  COMMENT:           'تعقيب',
  INTERNAL_NOTE:     'ملاحظة داخلية',
  SUBMITTED_FOR_REVIEW: 'قدّمت الإنجاز للمراجعة',
  APPROVED_COMPLETION:  'اعتُمد الإنجاز نهائيًا',
  RETURNED_FOR_REWORK:  'أُعيدت للتنفيذ',
  APPROVED_FOR_DEPLOY:  'اعتُمدت للنشر',
  DEPLOY_DETAILS:       'تفاصيل النشر',
  DEPLOYMENT_FLAG_CHANGED: 'تغيير شرط النشر على الموقع الحي',
  DEPLOYED_LIVE:        'نُشرت على الموقع الحي',
  VERIFIED_RESOLVED:    'أكّدتَ الحل بعد الاختبار الحي',
  VERIFICATION_FAILED:  'فشل الاختبار الحي',
};

function formatDateTime(str?: string | null): string {
  if (!str) return '';
  const text = formatDateTime24(str, { locale: 'ar-EG' });
  return text === '—' ? '' : text;
}

// ── Small presentational pieces ─────────────────────────────────────────────
function AttachmentGrid({ items }: { items: TicketAttachment[] }) {
  return (
    <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-2 2xl:grid-cols-3">
      {items.map((att) => (
        <TicketAttachmentCard key={att.id} attachment={att} />
      ))}
    </div>
  );
}

// ── Component ────────────────────────────────────────────────────────────────
const AssigneeWorkspacePage: React.FC = () => {
  const { user, isLoading: authLoading } = useAuth();
  const { canAccessPath } = usePageAccess();
  // ONE own-only read carries the tasks, the tickets (technology members only: the server's word) and so every counter.
  const { data: workspace, loading, error: loadError, failure: loadFailure, reload: fetchTasks, refresh, patchTask } = useMyWorkspace();
  const includesTickets = workspace?.includesTickets === true;
  const failureText = workspaceFailureText(loadFailure);
  const now = useNow(60_000);

  const [actionLoading, setActionLoading] = useState(false);
  const [modal, setModal]                 = useState<ActiveModal>(null);
  // The selected ticket is an id: the ticket itself is derived from the rows of the latest read (never a stale snapshot) plus its loaded record.
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);
  const [ticketFull, setTicketFull]       = useState<Ticket | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [internalNote, setInternalNote]   = useState('');
  const [savingNote, setSavingNote]       = useState(false);
  const [tab, setTab]                     = useState<ListTab>('active');
  const [upcomingMeetings, setUpcomingMeetings] = useState<OpsMeeting[]>([]);
  // A task opens in the SAME detail column as a ticket: the row it came from (kept fresh by every read) plus the full record.
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  const [taskFull, setTaskFull]           = useState<OpsTask | null>(null);
  const [taskDetailLoading, setTaskDetailLoading] = useState(false);
  const [taskActing, setTaskActing]       = useState(false);
  const [declining, setDeclining]         = useState<{ id: number; title: string } | null>(null);
  /** What the last task action did, spoken to screen readers (the accept block unmounts, so the result needs a voice). */
  const [liveMessage, setLiveMessage]     = useState('');

  const detailRef = useRef<HTMLDivElement>(null);
  // A response is applied only while its object is still the selected one, and only if it is the latest request for it.
  const selectedTicketRef = useRef<number | null>(null);
  const selectedTaskRef = useRef<number | null>(null);
  const ticketRequests = useRef<Record<number, number>>({});
  const taskRequests = useRef<Record<number, number>>({});

  // Stay current when the tab regains focus (an acceptance or reassignment elsewhere): a quiet read, the list never blanks.
  useAutoRefresh(() => void refresh());

  // Load upcoming meetings where the member is invited
  const fetchMyMeetings = useCallback(async () => {
    if (authLoading || !user) return;
    try {
      const res = await fetchMeetings({ when: 'upcoming', per_page: 5 });
      setUpcomingMeetings(res.rows);
    } catch {
      // Non-critical, ignore
    }
  }, [user, authLoading]);

  useEffect(() => {
    fetchMyMeetings();
  }, [fetchMyMeetings]);

  // The list payload has no activity log; the single-ticket payload does.
  // A failed detail fetch keeps the list data on screen instead of blanking it.
  const loadDetail = useCallback(async (ticketId: number) => {
    if (selectedTicketRef.current !== ticketId) return;
    const request = (ticketRequests.current[ticketId] = (ticketRequests.current[ticketId] ?? 0) + 1);
    const current = () => selectedTicketRef.current === ticketId && ticketRequests.current[ticketId] === request;
    setDetailLoading(true);
    try {
      const res = await ticketService.getTicket(ticketId);
      if (!current()) return;
      if (res.success && res.data) setTicketFull(res.data);
    } catch {
      /* list data stays */
    } finally {
      if (current()) setDetailLoading(false);
    }
  }, []);

  const scrollDetailIntoView = () => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 1023px)').matches) {
      detailRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }
  };

  /** A result message belongs to the action that made it: selecting another item or starting another action clears it. */
  const clearResultMessages = () => {
    toast.dismiss();
    setLiveMessage('');
  };

  const openTicket = (ticket: Ticket) => {
    clearResultMessages();
    selectedTaskRef.current = null;
    selectedTicketRef.current = ticket.id;
    setSelectedTaskId(null);
    setTaskFull(null);
    setSelectedTicketId(ticket.id);
    setTicketFull(null);
    setInternalNote('');
    // the detail record is (re)loaded by the effect below, which also re-runs when the ticket's status changes
    scrollDetailIntoView();
  };

  // ── Tasks: the same column, the member endpoints, in-place updates ─────────
  const loadTaskDetail = useCallback(async (taskId: number) => {
    // Only the open task is ever loaded, and only its newest request is applied: another task's answer can never land here.
    if (selectedTaskRef.current !== taskId) return;
    const request = (taskRequests.current[taskId] = (taskRequests.current[taskId] ?? 0) + 1);
    const current = () => selectedTaskRef.current === taskId && taskRequests.current[taskId] === request;
    setTaskDetailLoading(true);
    try {
      const full = await MEMBER_ENDPOINTS.fetchOne(taskId);
      if (!current()) return;
      setTaskFull(full);
    } catch (e) {
      // The row snapshot stays on screen, and the reason is said (in Arabic), not swallowed.
      if (current()) toast.error(taskApiMessage(e, 'تعذّر تحميل تفاصيل المهمة.'));
    } finally {
      if (current()) setTaskDetailLoading(false);
    }
  }, []);

  const openTask = (task: OpsTask) => {
    clearResultMessages();
    selectedTicketRef.current = null;
    selectedTaskRef.current = task.id;
    setSelectedTicketId(null);
    setTicketFull(null);
    setSelectedTaskId(task.id);
    setTaskFull(null);
    void loadTaskDetail(task.id);
    scrollDetailIntoView();
  };

  /** After an action the accept block (or the control that was pressed) unmounts: focus goes to the detail heading, never to the body. */
  const focusDetailHeading = (taskId: number) => {
    if (selectedTaskRef.current !== taskId) return;
    detailRef.current?.querySelector<HTMLElement>('h2')?.focus();
  };

  /** A change the server just confirmed, shown on the card AND in the detail at once (the next read confirms it). */
  const applyTaskPatch = (taskId: number, patch: Partial<OpsTask>) => {
    patchTask(taskId, patch);
    setTaskFull((cur) => (cur && cur.id === taskId ? { ...cur, ...patch } : cur));
  };

  const handleAcceptTaskItem = async (task: OpsTask) => {
    if (taskActing) return;
    clearResultMessages();
    setTaskActing(true);
    try {
      // the server moves an idea / under-review task to planning when it is accepted; show that at once
      const movesToPlanning = task.status === 'idea' || task.status === 'under_review';
      await acceptMyTask(task.id);
      const done = movesToPlanning ? 'تم قبول المهمة ونُقلت إلى مهامك' : 'تم قبول المهمة';
      toast.success(done);
      setLiveMessage(`${done}: ${task.title}`);
      applyTaskPatch(task.id, { acceptance_status: 'accepted', ...(movesToPlanning ? { status: 'planning' as const } : {}) });
      focusDetailHeading(task.id);
      await Promise.all([refresh(), loadTaskDetail(task.id)]);
    } catch (e) {
      const message = taskApiMessage(e, 'تعذّر قبول المهمة');
      toast.error(message);
      setLiveMessage(message);
      // the server may have changed anyway (someone reassigned it): never keep a stale card
      void refresh();
    } finally {
      setTaskActing(false);
    }
  };

  /**
   * The «الإجراء التالي» card moved the task (it already showed the server's message): the returned stage goes on the card and in the
   * detail at once, the result is announced, focus returns to the heading (the pressed button may be gone), then both are read again.
   */
  const handleTaskActionDone = (task: OpsTask, result: TaskActionResult) => {
    const next = result.detail.task;
    applyTaskPatch(task.id, {
      status: next.status,
      acceptance_status: next.acceptance_status ?? task.acceptance_status,
      ...(next.assignee_id !== undefined ? { assignee_id: next.assignee_id, assignee_name: next.assignee_name } : {}),
    });
    // the card in the list always follows; the announcement and the focus only while THIS task is still the one open
    if (selectedTaskRef.current === task.id) {
      setLiveMessage(result.message);
      focusDetailHeading(task.id);
    }
    void Promise.all([refresh(), loadTaskDetail(task.id)]);
  };

  /** 409: the task changed elsewhere (the card already said so): read the list and the task again. */
  const handleTaskActionStale = (task: OpsTask) => {
    void Promise.all([refresh(), loadTaskDetail(task.id)]);
  };

  const handleTaskChecklist = async (task: OpsTask, itemId: number, done: boolean) => {
    const before = task.checklist ?? [];
    const checklist = before.map((c) => (c.id === itemId ? { ...c, done } : c));
    applyTaskPatch(task.id, { checklist, checklist_done: checklist.filter((c) => c.done).length, checklist_total: checklist.length });
    try {
      await MEMBER_ENDPOINTS.setChecklistItem(task.id, itemId, done, checklist.map((c) => ({ id: c.id, done: c.done })));
      // the card's done/total comes from the list: read it again
      void refresh();
    } catch (e) {
      toast.error(taskApiMessage(e, 'تعذّر تحديث بند القائمة.'));
      applyTaskPatch(task.id, { checklist: before, checklist_done: before.filter((c) => c.done).length, checklist_total: before.length });
      void refresh();
    }
  };

  const handleTaskComment = async (task: OpsTask, text: string) => {
    try {
      await MEMBER_ENDPOINTS.comment(task.id, text);
      const full = await MEMBER_ENDPOINTS.fetchOne(task.id);
      if (selectedTaskRef.current === task.id) setTaskFull(full);
    } catch (e) {
      // Never pretend the comment was saved: say what went wrong and leave the thread as the server has it.
      toast.error(taskApiMessage(e, 'تعذّر إضافة التعليق.'));
    }
  };

  const refreshAfterAction = (ticketId: number) => {
    fetchTasks();
    loadDetail(ticketId);
  };

  // ── Accept task ──────────────────────────────────────────────────────────
  const handleAccept = async (ticketId: number) => {
    clearResultMessages();
    setActionLoading(true);
    try {
      await ticketService.acceptTask(ticketId);
      toast.success('تم قبول التكليف — التذكرة الآن قيد تنفيذك');
      refreshAfterAction(ticketId);
    } catch (e) {
      // The server says exactly why (e.g. an unassigned ticket cannot be accepted); read the list again.
      toast.error(apiMessage(e, 'حدث خطأ أثناء قبول التكليف'));
      fetchTasks();
    } finally {
      setActionLoading(false);
    }
  };

  // ── Reject task ──────────────────────────────────────────────────────────
  const handleRejectTask = async () => {
    if (modal?.type !== 'reject') return;
    if (!modal.reason.trim()) {
      toast.error('مبرر الاعتذار إجباري ولا يمكن تجاوزه');
      return;
    }
    const { ticketId } = modal;
    clearResultMessages();
    setActionLoading(true);
    try {
      await ticketService.rejectTask(ticketId, modal.reason.trim());
      toast.success('تم تسجيل اعتذارك — أُعيدت التذكرة للقيادة لإعادة التوجيه');
      setModal(null);
      refreshAfterAction(ticketId);
    } catch {
      toast.error('حدث خطأ أثناء تسجيل الاعتذار');
    } finally {
      setActionLoading(false);
    }
  };

  // ── Complete task (Resolved / Unresolved) ─────────────────────────────────
  const handleComplete = async () => {
    if (modal?.type !== 'resolve') return;
    const { ticketId, status, summary, unresolvedReason, files, actual } = modal;

    if (status === 'RESOLVED' && !summary.trim()) {
      toast.error('يجب توضيح ما تم بالتفصيل لتقديم التذكرة للمراجعة');
      return;
    }
    if (status === 'UNRESOLVED' && !unresolvedReason.trim()) {
      toast.error('يجب توضيح أسباب تعذر الحل والعوائق الفنية');
      return;
    }

    // The ACTUAL duration is recorded by the assignee before the review (hours + minutes, exact, above 0).
    const minutes = actualDraftToMinutes(actual);
    if (status === 'RESOLVED' && !minutes.ok) {
      setModal({ ...modal, actualError: minutes.reason === 'empty' ? SUBMIT_DURATION_REQUIRED_MESSAGE : actualDurationMessage(minutes.reason) });
      return;
    }

    clearResultMessages();
    setActionLoading(true);
    try {
      const formData = new FormData();
      formData.append('resolution_type', status);
      if (status === 'RESOLVED') {
        formData.append('resolution_summary', summary.trim());
        if (minutes.ok) formData.append('actual_minutes', String(minutes.minutes));
        files.forEach((f) => formData.append('proof_files[]', f));
      } else {
        formData.append('unresolved_reason', unresolvedReason.trim());
      }
      await ticketService.completeTask(ticketId, formData);
      toast.success(status === 'RESOLVED' ? 'تم تقديم التذكرة للمراجعة والاعتماد' : 'تم رفع تقرير تعذر الحل للإدارة العليا');
      setModal(null);
      refreshAfterAction(ticketId);
    } catch (e) {
      if (httpStatus(e) === 422 && (getLaravelFieldErrors(e).actual_minutes || apiErrorCode(e) === 'ACTUAL_DURATION_REQUIRED' || apiErrorCode(e) === 'ACTUAL_DURATION_INVALID')) {
        setModal((cur) => (cur?.type === 'resolve' ? { ...cur, actualError: getLaravelFieldErrors(e).actual_minutes ?? apiMessage(e, SUBMIT_DURATION_REQUIRED_MESSAGE) } : cur));
      } else {
        toast.error(apiMessage(e, 'حدث خطأ أثناء حفظ نتيجة المهمة'));
      }
    } finally {
      setActionLoading(false);
    }
  };

  // ── Internal note ─────────────────────────────────────────────────────────
  const handleSaveNote = async (ticketId: number) => {
    if (!internalNote.trim()) return;
    setSavingNote(true);
    try {
      await ticketService.addComment(ticketId, internalNote.trim(), true);
      toast.success('تم حفظ الملاحظة الداخلية');
      setInternalNote('');
      loadDetail(ticketId);
    } catch {
      toast.error('تعذر حفظ الملاحظة');
    } finally {
      setSavingNote(false);
    }
  };

  // ── Derived data ──────────────────────────────────────────────────────────
  // EVERY counter (tab counts, the four cards, the header total) comes from the rows the member can see, and nothing else.
  const rows = useMemo(() => buildWorkspaceRows(workspace?.tasks ?? [], workspace?.tickets ?? []), [workspace]);
  const counts = useMemo(() => countWorkspace(rows), [rows]);
  const visibleRows = rows.filter((r) => r.closed === (tab === 'closed'));

  const selectedTicketRow = selectedTicketId == null ? undefined : rows.find((r) => r.kind === 'ticket' && r.id === selectedTicketId);
  const rowTicket = selectedTicketRow?.kind === 'ticket' ? selectedTicketRow.ticket : null;
  // A ticket missing from the latest read (or a scope that no longer carries tickets) is simply not selected: no stale ticket UI.
  const ticket: Ticket | null = useMemo(() => {
    if (!rowTicket) return null;
    if (!ticketFull || ticketFull.id !== rowTicket.id) return rowTicket;
    // the record has the activity log and review context; the list read is the freshest word on the state
    return { ...rowTicket, ...ticketFull, status: rowTicket.status, updated_at: rowTicket.updated_at };
  }, [rowTicket, ticketFull]);
  const ticketStatus = rowTicket?.status;
  const ticketUpdatedAt = rowTicket?.updated_at;

  useEffect(() => {
    if (selectedTicketId == null || ticketStatus === undefined) return;
    // the open ticket changed (or was just opened): read its full record
    void loadDetail(selectedTicketId);
  }, [selectedTicketId, ticketStatus, ticketUpdatedAt, loadDetail]);

  const selectedTaskRow = selectedTaskId == null ? undefined : rows.find((r) => r.kind === 'task' && r.id === selectedTaskId);
  const selectedTask: OpsTask | null = useMemo(() => {
    if (!selectedTaskRow || selectedTaskRow.kind !== 'task') return null;
    const row = selectedTaskRow.task;
    if (!taskFull || taskFull.id !== row.id) return row;
    // the full record has the checklist and the thread; the list read is the freshest word on the stage
    return {
      ...taskFull,
      status: row.status,
      acceptance_status: row.acceptance_status,
      accepted_at: row.accepted_at,
      rejected_at: row.rejected_at,
      manager_approved_at: row.manager_approved_at,
      hr_approved_at: row.hr_approved_at,
    };
  }, [selectedTaskRow, taskFull]);

  // More exists than the read carried (the server capped it, or its totals are above what it sent): say so, never pass it off as everything.
  const tasksCut = !!workspace && (workspace.tasksTruncated || workspace.tasksTotal > workspace.tasks.length);
  const ticketsCut = !!workspace && includesTickets && (workspace.ticketsTruncated || workspace.ticketsTotal > workspace.tickets.length);
  // the server only said «cut» without saying which list: name the kind the page shows
  const unspecifiedCut = !!workspace && workspace.truncated && !tasksCut && !ticketsCut;
  const truncated = tasksCut || ticketsCut || unspecifiedCut;
  const truncatedNote = !includesTickets
    ? 'يوجد المزيد من المهام — المعروض أحدث المهام المسندة إليك فقط. باقيها في «مهامي ومسؤولياتي».'
    : tasksCut && !ticketsCut
      ? 'يوجد المزيد من المهام — المعروض أحدث المهام المسندة إليك فقط.'
      : ticketsCut && !tasksCut
        ? 'يوجد المزيد من التذاكر — المعروض أحدث التذاكر المسندة إليك فقط.'
        : 'يوجد المزيد من العناصر — المعروض أحدث العناصر المسندة إليك فقط.';

  const tabLabels = includesTickets
    ? { active: 'العناصر النشطة', closed: 'العناصر المغلقة' }
    : { active: 'المهام النشطة', closed: 'المهام المغلقة' };
  const emptyLabels = includesTickets
    ? { active: 'لا عناصر نشطة حالياً', closed: 'لا عناصر مغلقة' }
    : { active: 'لا مهام نشطة حالياً', closed: 'لا مهام مغلقة' };

  const caps = ticket?.capabilities;
  const canAccept   = !!caps?.accept_task;
  const canReject   = !!caps?.reject_task;
  const canComplete = !!caps?.complete_task;
  const canNote     = !!caps?.add_internal_note;
  // A ticket that requires live deployment (or is already past the assignee's own work: in review, approved for
  // deployment or waiting for the live test) is worked on from its own page. The old resolve dialog and its copy are
  // for regular tickets only.
  const deploymentFlow = !!ticket && (ticket.requires_deployment === true || ticket.status in TICKET_STAGE_CARD);
  const stage = ticket ? TICKET_STAGE_CARD[ticket.status] : undefined;
  const liveUrl = ticket?.deployment?.live_url && /^https:\/\/\S+$/i.test(ticket.deployment.live_url) ? ticket.deployment.live_url : null;

  const attachments    = ticket?.attachments ?? [];
  const originalFiles  = attachments.filter((a) => a.attachment_context !== 'RESOLUTION_PROOF');
  const proofFiles     = attachments.filter((a) => a.attachment_context === 'RESOLUTION_PROOF');
  const activityLogs   = ticket?.activity_logs ?? [];

  // ═══════════════════════════════════════════════════════════════════════════
  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-800" dir="rtl">
      <div className="mx-auto max-w-[1500px] space-y-6 px-4 py-8 sm:px-6">

        {/* ── Header ── */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2.5 text-2xl font-extrabold text-navy">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500/10 text-brand-500">
                <UserCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              {ASSIGNEE_WORKSPACE_LABEL}
            </h1>
            <p className="mt-1.5 text-xs text-muted-500">
              {/* Until the server answers the page does not know which kinds it lists, so the line names neither */}
              {!workspace ? 'ما أُسند إليك في مكان واحد' : includesTickets ? 'مهامك وتذاكرك المسندة إليك في مكان واحد' : 'مهامك المسندة إليك في مكان واحد'}{user?.name ? ` — ${user.name}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* A total is shown only for data the server sent: never a 0 that only means «nothing loaded» */}
            {workspace && (
              <span className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-muted-500" data-testid="workspace-total">
                {includesTickets ? 'إجمالي العناصر' : 'إجمالي المهام'}: <span className="text-navy">{counts.total}</span>
              </span>
            )}
            {canAccessPath(BOARD_PATH) && (
              <Link
                to={BOARD_PATH}
                className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-3 py-2 text-xs font-bold text-white transition hover:opacity-90"
                data-testid="workspace-board-link"
              >
                <KanbanSquare className="h-3.5 w-3.5" aria-hidden="true" />
                لوحة العمليات
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </Link>
            )}
            <button
              type="button"
              onClick={() => void fetchTasks()}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-500 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-brand-600 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              تحديث
            </button>
          </div>
        </header>

        <p role="status" aria-live="polite" className="sr-only" data-testid="workspace-live">{liveMessage}</p>

        {/* ── Status summary ── */}
        {workspace ? (
          <section aria-label="ملخص الحالات" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="تنتظر قبولك" value={counts.pendingAccept} tone="bg-accent-500/15 text-accent-600" icon={<Clock className="h-5 w-5" aria-hidden="true" />} />
            <StatCard label="قيد التنفيذ" value={counts.inProgress} tone="bg-brand-500/10 text-brand-500" icon={<Flag className="h-5 w-5" aria-hidden="true" />} />
            <StatCard label={includesTickets ? 'تم الحل' : 'مكتملة'} value={counts.resolved} tone="bg-emerald-50 text-emerald-600" icon={<CheckCircle2 className="h-5 w-5" aria-hidden="true" />} />
            <StatCard label={includesTickets ? 'تعذر الحل' : 'معتذر عنها'} value={counts.unresolved} tone="bg-orange-50 text-orange-600" icon={<AlertTriangle className="h-5 w-5" aria-hidden="true" />} />
          </section>
        ) : loading && !loadError ? (
          // Still loading: empty placeholders in the cards' place (no number, no label that would guess the scope). After a failure the section is gone.
          <div aria-hidden="true" data-testid="workspace-stats-placeholder" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex animate-pulse items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
                <span className="h-11 w-11 shrink-0 rounded-xl bg-slate-100" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-5 w-8 rounded bg-slate-100" />
                  <div className="h-2.5 w-20 rounded bg-slate-100" />
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {/* ── Upcoming Meetings Section for Assignee ── */}
        {upcomingMeetings.length > 0 && (
          <section className="rounded-3xl border border-brand-100 bg-brand-50/40 p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-black text-navy">
                <Video size={17} className="text-brand-600" />
                اجتماعاتي القادمة المقررة ({upcomingMeetings.length})
              </h3>
              <a
                href="/dashboard/department/meeting-lounge"
                className="text-xs font-black text-brand-600 hover:underline"
              >
                دخول صالة الاجتماعات ←
              </a>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {upcomingMeetings.map((m) => (
                <div
                  key={m.id}
                  className="rounded-2xl border border-line bg-white p-4 shadow-xs flex flex-col justify-between space-y-3"
                >
                  <div>
                    <h4 className="text-sm font-black text-navy line-clamp-1">{m.title}</h4>
                    <p className="mt-1 text-xs font-semibold text-muted-500 flex items-center gap-1.5">
                      <Clock size={12} />
                      {m.meeting_date} {m.start_time ? `الساعة ${m.start_time}` : ''}
                    </p>
                    {m.department && (
                      <span className="mt-1 inline-block text-[11px] font-bold text-accent-700">
                        {m.department.name}
                      </span>
                    )}
                  </div>

                  <a
                    href="/dashboard/department/meeting-lounge"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-500 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-brand-600"
                  >
                    <Video size={13} />
                    حضور في الصالة
                  </a>
                </div>
              ))}
            </div>
          </section>
        )}

        {loadError && !workspace ? (
          // The card stays mounted while a retry runs (busy, button inert but still focused), so focus is never lost and the answer replaces it in place.
          <div role="alert" aria-busy={loading} data-testid="workspace-load-error" className="rounded-3xl border border-rose-200 bg-white p-14 text-center shadow-sm">
            {loadFailure?.kind === 'network' || loadFailure?.kind === 'timeout'
              ? <WifiOff className="mx-auto mb-3 h-10 w-10 text-rose-400" aria-hidden="true" />
              : <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-rose-400" aria-hidden="true" />}
            <p className="font-bold text-navy">تعذر تحميل مساحة العمل</p>
            <p className="mt-1 text-xs text-muted-500" data-testid="workspace-load-error-message">{failureText.message}</p>
            {failureText.detail && (
              <p className="mt-1 text-[11px] text-slate-400" dir="rtl" data-testid="workspace-load-error-detail">
                {failureText.detail.label} <bdi dir="ltr">{failureText.detail.value}</bdi>
              </p>
            )}
            <button
              type="button"
              onClick={() => { if (!loading) void fetchTasks(); }}
              aria-disabled={loading}
              className={`mt-5 inline-flex items-center gap-2 rounded-xl bg-brand-500 px-5 py-2 text-xs font-bold text-white transition hover:bg-brand-600 ${loading ? 'cursor-wait opacity-60' : ''}`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              {loading ? 'جاري المحاولة…' : 'إعادة المحاولة'}
            </button>
          </div>
        ) : loading && !workspace ? (
          <div role="status" className="rounded-3xl border border-slate-200 bg-white p-16 text-center shadow-sm">
            <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-brand-500 border-t-transparent" />
            <p className="text-sm text-muted-500">جاري تحميل مساحة العمل...</p>
          </div>
        ) : workspace ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)] xl:grid-cols-[minmax(280px,340px)_minmax(0,1fr)_300px]">

            {/* ── Work list: tasks and (technology members only) tickets, one list ── */}
            <aside className="space-y-3 lg:max-h-[calc(100vh-4rem)] lg:overflow-y-auto lg:pl-1" aria-label={includesTickets ? 'قائمة العناصر' : 'قائمة المهام'}>
              <div role="tablist" className="flex gap-1 rounded-xl bg-slate-200/60 p-1">
                {([
                  ['active', `${tabLabels.active} (${counts.active})`],
                  ['closed', `${tabLabels.closed} (${counts.closed})`],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    onClick={() => setTab(key)}
                    className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition ${
                      tab === key ? 'bg-white text-navy shadow-sm' : 'text-muted-500 hover:text-navy'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {visibleRows.length === 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-400" data-testid={`workspace-empty-${tab}`}>
                  <Inbox className="mx-auto mb-2 h-10 w-10 text-slate-300" aria-hidden="true" />
                  <p className="text-sm font-semibold">{emptyLabels[tab]}</p>
                </div>
              )}

              {visibleRows.map((row) => {
                if (row.kind === 'task') {
                  return (
                    <WorkspaceTaskCard
                      key={row.key}
                      task={row.task}
                      selected={selectedTaskId === row.id}
                      closedTab={tab === 'closed'}
                      includesTickets={includesTickets}
                      now={now}
                      onOpen={openTask}
                    />
                  );
                }
                const item = row.ticket;
                const isSelected = selectedTicketId === item.id;
                const awaitingAccept = item.status === 'ASSIGNED';
                const isLate = !!item.expected_resolution_time &&
                  new Date() > new Date(item.expected_resolution_time) &&
                  item.status === 'IN_PROGRESS';
                const attachmentCount = item.attachments?.length ?? 0;
                const priority = PRIORITY_META[item.priority];

                return (
                  <button
                    key={row.key}
                    type="button"
                    onClick={() => openTicket(item)}
                    aria-pressed={isSelected}
                    className={`block w-full space-y-2.5 rounded-2xl border p-4 text-right shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                      isSelected
                        ? 'border-brand-500 bg-brand-500/5 ring-1 ring-brand-500/30'
                        : isLate
                        ? 'border-rose-300 bg-rose-50/40 hover:bg-rose-50'
                        : awaitingAccept
                        ? 'border-accent-500/50 bg-accent-500/5 hover:bg-accent-500/10'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    } ${tab === 'closed' ? 'opacity-80' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5">
                        {includesTickets && <WorkspaceKindBadge kind="ticket" />}
                        <span className="font-mono text-[10px] font-bold text-muted-500">{item.ticket_number}</span>
                      </span>
                      <TicketStatusBadge status={item.status} />
                    </div>

                    <p className="line-clamp-2 break-words text-sm font-bold leading-snug text-navy">{item.title}</p>

                    {item.expected_resolution_time && tab === 'active' && (
                      <SlaCountdownTimer
                        expectedTime={item.expected_resolution_time}
                        status={item.status}
                        showIcon={false}
                        className="text-[11px]"
                      />
                    )}

                    <div className="flex flex-wrap items-center gap-1.5">
                      {priority && (
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${priority.className}`}>
                          {priority.label}
                        </span>
                      )}
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        item.ticket_category === 'OLD_ISSUE'
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}>
                        {item.ticket_category === 'OLD_ISSUE' ? 'مشكلة' : 'مقترح'}
                      </span>
                      {attachmentCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-muted-500">
                          <Paperclip className="h-3 w-3" aria-hidden="true" />
                          {attachmentCount}
                        </span>
                      )}
                      <ChevronLeft className="mr-auto h-4 w-4 text-slate-300" aria-hidden="true" />
                    </div>
                  </button>
                );
              })}

              {truncated && (
                <p role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-700" data-testid="workspace-truncated">
                  {truncatedNote}
                </p>
              )}
            </aside>

            {/* ── Detail column: a task or a ticket opens here, never anywhere else ── */}
            <div ref={detailRef} className="min-w-0 scroll-mt-4">
              {selectedTask ? (
                <WorkspaceTaskDetail
                  task={selectedTask}
                  includesTickets={includesTickets}
                  acting={taskActing}
                  detailLoading={taskDetailLoading}
                  now={now}
                  onAccept={() => void handleAcceptTaskItem(selectedTask)}
                  onDecline={() => setDeclining({ id: selectedTask.id, title: selectedTask.title })}
                  onActionDone={(result) => handleTaskActionDone(selectedTask, result)}
                  onActionStale={() => handleTaskActionStale(selectedTask)}
                  onToggleChecklist={(id, done) => handleTaskChecklist(selectedTask, id, done)}
                  onComment={(text) => handleTaskComment(selectedTask, text)}
                />
              ) : !ticket ? (
                <div className="flex h-full min-h-[320px] flex-col items-center justify-center rounded-3xl border border-slate-200 bg-white p-12 text-center text-slate-400 shadow-sm">
                  <ListChecks className="mb-3 h-12 w-12 text-slate-300" aria-hidden="true" />
                  <p className="font-bold text-muted-500">
                    {includesTickets ? 'اختر مهمة أو تذكرة من القائمة لعرض تفاصيلها والإجراءات المتاحة' : 'اختر مهمة من القائمة لعرض تفاصيلها والإجراءات المتاحة'}
                  </p>
                </div>
              ) : (
                <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
                  {/* Panel header */}
                  <div className="bg-navy p-6 text-white">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        {includesTickets && <span className="me-2 align-middle"><WorkspaceKindBadge kind="ticket" onDark /></span>}
                        <span className="font-mono text-[11px] text-white/60">{ticket.ticket_number}</span>
                        <h2 className="mt-1 break-words text-xl font-extrabold leading-snug">{ticket.title}</h2>
                      </div>
                      <TicketStatusBadge status={ticket.status} />
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      {PRIORITY_META[ticket.priority] && (
                        <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white">
                          {PRIORITY_META[ticket.priority].label}
                        </span>
                      )}
                      <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white">
                        {ticket.ticket_category === 'OLD_ISSUE' ? 'مشكلة قائمة' : 'مقترح جديد'}
                      </span>
                      {ticket.expected_resolution_time && (
                        <SlaCountdownTimer
                          expectedTime={ticket.expected_resolution_time}
                          status={ticket.status}
                          showIcon
                        />
                      )}
                    </div>
                  </div>

                  <div className="space-y-7 p-6">

                    {/* Description */}
                    <section>
                      <SectionTitle icon={<MessageSquare className="h-3.5 w-3.5" />}>وصف المشكلة / المقترح</SectionTitle>
                      <p className="whitespace-pre-wrap break-words text-sm leading-7 text-slate-700">{ticket.description}</p>
                    </section>

                    {/* Resolution outcome */}
                    {ticket.status === 'RESOLVED' && ticket.resolution_summary && (
                      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                        <p className="mb-1 text-xs font-bold text-emerald-700">ما تم تنفيذه</p>
                        <p className="break-words text-sm text-emerald-900">{ticket.resolution_summary}</p>
                      </div>
                    )}
                    {ticket.status === 'UNRESOLVED' && ticket.unresolved_reason && (
                      <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4">
                        <p className="mb-1 text-xs font-bold text-orange-700">أسباب تعذر الحل</p>
                        <p className="break-words text-sm text-orange-900">{ticket.unresolved_reason}</p>
                      </div>
                    )}

                    {/* Attachments */}
                    <section>
                      <SectionTitle icon={<Paperclip className="h-3.5 w-3.5" />}>
                        المرفقات ({attachments.length})
                      </SectionTitle>

                      {attachments.length === 0 ? (
                        <p className="rounded-xl bg-slate-50 px-4 py-3 text-xs text-muted-500">
                          لا توجد مرفقات على هذه التذكرة.
                        </p>
                      ) : (
                        <div className="space-y-5">
                          {originalFiles.length > 0 && (
                            <div>
                              {proofFiles.length > 0 && (
                                <p className="mb-2 text-[11px] font-semibold text-muted-500">مرفقات مقدّم الطلب</p>
                              )}
                              <AttachmentGrid items={originalFiles} />
                            </div>
                          )}
                          {proofFiles.length > 0 && (
                            <div>
                              <p className="mb-2 text-[11px] font-semibold text-muted-500">إثباتات الحل</p>
                              <AttachmentGrid items={proofFiles} />
                            </div>
                          )}
                        </div>
                      )}
                    </section>

                    {/* ── Actions (server capabilities) ── */}
                    {(canAccept || canReject) && (
                      <section className="space-y-3 rounded-2xl border border-accent-500/40 bg-accent-500/5 p-5">
                        <p className="text-sm font-bold text-navy">تنتظر قبولك — هل تقبل هذا التكليف؟</p>
                        <div className="flex flex-col gap-3 sm:flex-row">
                          {canAccept && (
                            <button
                              type="button"
                              onClick={() => handleAccept(ticket.id)}
                              disabled={actionLoading}
                              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                            >
                              <ThumbsUp className="h-4 w-4" aria-hidden="true" />
                              قبول التكليف
                            </button>
                          )}
                          {canReject && (
                            <button
                              type="button"
                              onClick={() => setModal({ type: 'reject', ticketId: ticket.id, reason: '' })}
                              disabled={actionLoading}
                              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 py-2.5 text-sm font-bold text-white transition hover:bg-rose-700 disabled:opacity-60"
                            >
                              <ThumbsDown className="h-4 w-4" aria-hidden="true" />
                              اعتذار / رفض التكليف
                            </button>
                          )}
                        </div>
                      </section>
                    )}

                    {canComplete && !deploymentFlow && (
                      <section className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-5">
                        <p className="text-sm font-bold text-navy">المهمة قيد التنفيذ — قدّمها للمراجعة</p>
                        <div className="flex flex-col gap-3 sm:flex-row">
                          <button
                            type="button"
                            onClick={() => setModal({
                              type: 'resolve',
                              ticketId: ticket.id,
                              status: 'RESOLVED',
                              summary: '',
                              unresolvedReason: '',
                              internalNote: '',
                              actual: emptyActualDuration(),
                              actualError: null,
                              files: [],
                            })}
                            disabled={actionLoading}
                            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                          >
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            تقديم للمراجعة
                          </button>
                          <button
                            type="button"
                            onClick={() => setModal({
                              type: 'resolve',
                              ticketId: ticket.id,
                              status: 'UNRESOLVED',
                              summary: '',
                              unresolvedReason: '',
                              internalNote: '',
                              actual: emptyActualDuration(),
                              actualError: null,
                              files: [],
                            })}
                            disabled={actionLoading}
                            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-accent-500 py-2.5 text-sm font-bold text-white transition hover:bg-accent-600 disabled:opacity-60"
                          >
                            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                            تعذر الحل
                          </button>
                        </div>
                      </section>
                    )}

                    {deploymentFlow && !canAccept && !canReject && (
                      <section className="space-y-3 rounded-2xl border border-teal-200 bg-teal-50/50 p-5" data-testid="workspace-deployment-flow">
                        {stage ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-teal-800 ring-1 ring-teal-200" data-testid="workspace-stage-badge">{stage.badge}</span>
                            <span className="text-xs font-bold text-teal-900" data-testid="workspace-next-step">{stage.next}</span>
                          </div>
                        ) : null}
                        <p className="text-sm font-bold text-navy">
                          {ticket.status === 'IN_PROGRESS' || ticket.status === 'ASSIGNED'
                            ? 'هذه التذكرة تتطلب نشرًا على الموقع الحي. أرسلها للمراجعة وتابع مراحلها من صفحة التذكرة.'
                            : 'تُنفَّذ إجراءات هذه المرحلة من صفحة التذكرة.'}
                        </p>
                        {liveUrl ? (
                          <a href={liveUrl} target="_blank" rel="noopener noreferrer" dir="ltr" className="block truncate text-xs font-bold text-brand-500 hover:underline" data-testid="workspace-live-link">
                            {liveUrl}
                          </a>
                        ) : null}
                        <Link
                          to={`/dashboard/tickets/${ticket.id}`}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-500 py-2.5 text-sm font-bold text-white transition hover:bg-brand-600"
                        >
                          فتح التذكرة
                        </Link>
                      </section>
                    )}

                    {!canAccept && !canReject && !canComplete && !deploymentFlow && (
                      <p className="rounded-xl bg-slate-50 px-4 py-3 text-xs text-muted-500">
                        لا توجد إجراءات متاحة لك على هذه التذكرة في حالتها الحالية.
                      </p>
                    )}

                    {/* ── Internal notes ── */}
                    <section className="border-t border-slate-100 pt-6">
                      <SectionTitle icon={<MessageSquare className="h-3.5 w-3.5" />}>
                        ملاحظات داخلية (لا يراها مقدم الطلب)
                      </SectionTitle>

                      {canNote ? (
                        <>
                          <label htmlFor="workspace-internal-note" className="sr-only">ملاحظة داخلية</label>
                          <textarea
                            id="workspace-internal-note"
                            rows={3}
                            value={internalNote}
                            onChange={(e) => setInternalNote(e.target.value)}
                            placeholder="ملاحظات تشغيلية، متطلبات تقنية، أو سياق إضافي..."
                            className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-brand-500"
                          />
                          <div className="mt-2 flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleSaveNote(ticket.id)}
                              disabled={savingNote || !internalNote.trim()}
                              className="rounded-xl bg-navy px-4 py-2 text-xs font-bold text-white transition hover:bg-ink-700 disabled:opacity-50"
                            >
                              {savingNote ? 'جاري الحفظ...' : 'حفظ الملاحظة'}
                            </button>
                          </div>
                        </>
                      ) : (
                        <p className="flex items-center gap-2 rounded-xl bg-slate-50 px-4 py-3 text-xs text-muted-500">
                          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          إضافة الملاحظات الداخلية متاحة لقيادة الإدارة فقط.
                        </p>
                      )}
                    </section>
                  </div>
                </article>
              )}
            </div>

            {/* ── Side panel ── */}
            {selectedTask && (
              <aside className="min-w-0 space-y-4 lg:col-span-2 xl:col-span-1" aria-label="تفاصيل المهمة">
                <WorkspaceTaskSidePanel task={selectedTask} now={now} />
              </aside>
            )}
            {ticket && !selectedTask && (
              <aside className="min-w-0 space-y-4 lg:col-span-2 xl:col-span-1" aria-label="تفاصيل التذكرة">
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <SectionTitle icon={<UserIcon className="h-3.5 w-3.5" />}>بيانات التذكرة</SectionTitle>
                  <dl className="divide-y divide-slate-100">
                    <InfoRow label="مقدّم الطلب" value={ticket.created_by_name || ticket.creator?.name} />
                    <InfoRow label="الإدارة" value={ticket.department?.name_ar || ticket.department?.name} />
                    <InfoRow label="الوحدة" value={ticket.unit?.name_ar} />
                    <InfoRow label="المكلّف" value={ticket.assignee?.name} />
                    <InfoRow label="تاريخ الإنشاء" value={formatDateTime(ticket.created_at)} />
                    <InfoRow label="موعد الحل المتوقع" value={formatDateTime(ticket.expected_resolution_time)} />
                    <InfoRow label="المرفقات" value={String(attachments.length)} />
                  </dl>
                </div>

                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <SectionTitle icon={<History className="h-3.5 w-3.5" />}>سجل الأحداث</SectionTitle>

                  {activityLogs.length === 0 ? (
                    <p className="flex items-center gap-2 text-xs text-muted-500">
                      {detailLoading ? (
                        <>
                          <CalendarClock className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
                          جارٍ تحميل السجل…
                        </>
                      ) : (
                        'لا أحداث مسجّلة بعد.'
                      )}
                    </p>
                  ) : (
                    <ol className="relative space-y-4 border-r border-slate-200 pr-5">
                      {activityLogs.map((log, idx) => (
                        <li key={log.id ?? idx} className="relative">
                          <span className="absolute -right-[27px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-brand-500 bg-white">
                            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
                          </span>
                          <p className="text-xs font-bold text-navy">{ACTION_LABEL[log.action] ?? ticketActionLabel(log.action)}</p>
                          {log.details && <p className="mt-0.5 break-words text-[11px] text-muted-500">{log.details}</p>}
                          <p className="mt-0.5 text-[10px] text-slate-400">
                            {[log.performed_by_name, formatDateTime(log.logged_at)].filter(Boolean).join(' — ')}
                          </p>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </aside>
            )}
          </div>
        ) : null}
      </div>

      {/* ═══════════════ DECLINE A TASK (the member endpoint, with its reason) ═══════════════ */}
      <TaskRejectModal
        task={declining}
        open={declining !== null}
        onClose={() => setDeclining(null)}
        onRejected={() => {
          if (declining) {
            applyTaskPatch(declining.id, { acceptance_status: 'rejected' });
            setLiveMessage(`تم تسجيل اعتذارك عن المهمة: ${declining.title}`);
            focusDetailHeading(declining.id);
            void loadTaskDetail(declining.id);
          }
          void refresh();
        }}
        reject={rejectMyTask}
        onFailed={() => void refresh()}
      />

      {/* ═══════════════ REJECT TASK MODAL (tickets) ═══════════════ */}
      {modal?.type === 'reject' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/50 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="اعتذار عن استلام التكليف"
            className="w-full max-w-md space-y-5 rounded-3xl bg-white p-8 shadow-2xl"
            dir="rtl"
          >
            <h2 className="text-lg font-extrabold text-navy">اعتذار عن استلام التكليف</h2>
            <p className="text-xs leading-relaxed text-muted-500">
              ستُعاد التذكرة لقيادة إدارة التقنية لإعادة التوجيه.
              <strong className="text-rose-600"> مبرر الاعتذار إجباري</strong> ولا يمكن تجاوزه.
            </p>
            <div>
              <label htmlFor="reject-reason" className="mb-1.5 block text-xs font-bold text-slate-700">
                مبررات الاعتذار <span className="text-rose-500">*</span>
              </label>
              <textarea
                id="reject-reason"
                rows={4}
                value={modal.reason}
                onChange={(e) => setModal({ ...modal, reason: e.target.value })}
                placeholder="وضح سبب اعتذارك بشكل مفصل..."
                className={`w-full resize-none rounded-xl border p-3 text-sm outline-none focus:ring-2 ${
                  modal.reason.trim().length === 0 ? 'border-rose-300 focus:ring-rose-400' : 'border-slate-300 focus:ring-brand-500'
                }`}
              />
              {modal.reason.trim().length === 0 && (
                <p className="mt-1 text-[11px] text-rose-500">هذا الحقل إجباري</p>
              )}
            </div>
            <div className="flex gap-3 pt-2">
              <button type="button" onClick={() => setModal(null)} className="flex-1 rounded-xl border py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50">
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleRejectTask}
                disabled={actionLoading || !modal.reason.trim()}
                className="flex-1 rounded-xl bg-rose-600 py-2.5 text-sm font-bold text-white transition hover:bg-rose-700 disabled:opacity-60"
              >
                {actionLoading ? 'جاري التسجيل...' : 'تأكيد الاعتذار'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════ RESOLVE / UNRESOLVED MODAL ═══════════════ */}
      {modal?.type === 'resolve' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/50 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="تقديم المهمة للمراجعة"
            className="max-h-[90vh] w-full max-w-lg space-y-5 overflow-y-auto rounded-3xl bg-white p-8 shadow-2xl"
            dir="rtl"
          >
            {/* Toggle: Resolved vs Unresolved */}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setModal({ ...modal, status: 'RESOLVED' })}
                className={`flex-1 rounded-xl border-2 py-2.5 text-sm font-bold transition ${
                  modal.status === 'RESOLVED'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                }`}
              >
                تقديم للمراجعة
              </button>
              <button
                type="button"
                onClick={() => setModal({ ...modal, status: 'UNRESOLVED' })}
                className={`flex-1 rounded-xl border-2 py-2.5 text-sm font-bold transition ${
                  modal.status === 'UNRESOLVED'
                    ? 'border-accent-500 bg-accent-500/10 text-accent-800'
                    : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                }`}
              >
                تعذر الحل
              </button>
            </div>

            {modal.status === 'RESOLVED' ? (
              <>
                <p className="rounded-xl bg-indigo-50 p-3 text-xs font-bold leading-relaxed text-indigo-800" data-testid="submit-review-note">
                  لن تُضاف النقاط والساعات إلا بعد الاعتماد النهائي، والوقت المُضاف هو المدة الفعلية التي تسجّلها الآن.
                </p>
                <div>
                  <label htmlFor="resolve-summary" className="mb-1.5 block text-xs font-bold text-slate-700">
                    ما الذي تم بالتفصيل لحل المشكلة؟ <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    id="resolve-summary"
                    rows={4}
                    value={modal.summary}
                    onChange={(e) => setModal({ ...modal, summary: e.target.value })}
                    placeholder="اشرح الإجراءات التقنية المتخذة والنتيجة التي تحققت..."
                    className={`w-full resize-none rounded-xl border p-3 text-sm outline-none focus:ring-2 ${
                      modal.summary.trim().length === 0 ? 'border-rose-300 focus:ring-rose-400' : 'border-slate-300 focus:ring-brand-500'
                    }`}
                  />
                  {modal.summary.trim().length === 0 && (
                    <p className="mt-1 text-[11px] text-rose-500">يجب ملء هذا الحقل لتقديم التذكرة للمراجعة</p>
                  )}
                </div>
                <SubmitDurationSection
                  value={modal.actual}
                  onChange={(next) => setModal({ ...modal, actual: next, actualError: null })}
                  error={modal.actualError}
                  idPrefix="resolve-actual"
                  disabled={actionLoading}
                  points={ticket?.task_points}
                  estimatedHours={ticket?.estimated_hours}
                />
                {/* Proof upload */}
                <div>
                  <span className="mb-1.5 block text-xs font-bold text-slate-700">
                    رفع إثبات الحل (صورة / فيديو — اختياري)
                  </span>
                  <label
                    htmlFor="proof-upload-input"
                    className="block cursor-pointer rounded-xl border-2 border-dashed border-slate-300 p-5 text-center transition hover:border-brand-500"
                  >
                    <input
                      type="file"
                      multiple
                      accept="image/*,video/*"
                      className="hidden"
                      id="proof-upload-input"
                      onChange={(e) => {
                        if (e.target.files && modal.type === 'resolve') {
                          setModal({ ...modal, files: [...modal.files, ...Array.from(e.target.files)] });
                        }
                      }}
                    />
                    <UploadCloud className="mx-auto mb-1 h-7 w-7 text-slate-400" aria-hidden="true" />
                    <p className="text-xs text-slate-500">اضغط لرفع صورة أو فيديو إثبات</p>
                  </label>
                  {modal.files.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {modal.files.map((f, i) => (
                        <div key={i} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs">
                          <span className="min-w-0 truncate">{f.name}</span>
                          <button
                            type="button"
                            aria-label={`إزالة ${f.name}`}
                            onClick={() => setModal({ ...modal, files: modal.files.filter((_, fi) => fi !== i) })}
                            className="p-0.5 text-rose-500 hover:text-rose-700"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div>
                <label htmlFor="unresolved-reason" className="mb-1.5 block text-xs font-bold text-slate-700">
                  أسباب تعذر الحل والعوائق الفنية <span className="text-rose-500">*</span>
                </label>
                <textarea
                  id="unresolved-reason"
                  rows={4}
                  value={modal.unresolvedReason}
                  onChange={(e) => setModal({ ...modal, unresolvedReason: e.target.value })}
                  placeholder="وضح العوائق الفنية أو الصلاحيات اللازمة أو الجهة الأعلى التي يجب إحالتها..."
                  className={`w-full resize-none rounded-xl border p-3 text-sm outline-none focus:ring-2 ${
                    modal.unresolvedReason.trim().length === 0 ? 'border-rose-300 focus:ring-rose-400' : 'border-slate-300 focus:ring-brand-500'
                  }`}
                />
                {modal.unresolvedReason.trim().length === 0 && (
                  <p className="mt-1 text-[11px] text-rose-500">يجب توثيق أسباب تعذر الحل قبل التصعيد</p>
                )}
              </div>
            )}

            <div className="flex gap-3 pt-2">
              <button type="button" onClick={() => setModal(null)} className="flex-1 rounded-xl border py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50">
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleComplete}
                disabled={actionLoading}
                className={`flex-1 rounded-xl py-2.5 text-sm font-bold text-white transition disabled:opacity-60 ${
                  modal.status === 'RESOLVED'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-accent-500 hover:bg-accent-600'
                }`}
              >
                {actionLoading ? 'جاري الحفظ...' : modal.status === 'RESOLVED' ? 'تأكيد التقديم للمراجعة' : 'تصعيد تعذر الحل'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AssigneeWorkspacePage;
