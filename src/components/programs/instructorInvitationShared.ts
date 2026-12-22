import toast from '@/lib/toast'
import {
  InstructorInvitationError,
  type InvitationMailState,
  type InvitationPage,
  type InvitationState,
  type MailOutcome,
} from '@/api/instructorInvitationApi'

/**
 * The pieces every instructor invitation surface shares (the course form's section, the instructors page's dialog and its
 * «الدعوات المرسلة» list): the state / mail wording, the server-error text, the one toast for what happened to the message, and the
 * state tones (the card itself is InstructorInvitationPanelCard.tsx).
 */

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const STATE_TONE: Record<InvitationState, string> = {
  pending: 'bg-amber-50 text-amber-800 ring-amber-200',
  completed: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  expired: 'bg-rose-50 text-rose-800 ring-rose-200',
  cancelled: 'bg-slate-100 text-slate-700 ring-slate-200',
  needs_review: 'bg-orange-50 text-orange-800 ring-orange-200',
}

export const MAIL_TEXT: Record<InvitationMailState, { text: string; tone: string }> = {
  none: { text: 'لم تُرسل رسالة', tone: 'text-slate-600' },
  queued: { text: 'في طابور الإرسال', tone: 'text-amber-700' },
  sent: { text: 'أُرسلت الرسالة', tone: 'text-emerald-700' },
  failed: { text: 'فشل إرسال الرسالة', tone: 'text-rose-700' },
  skipped: { text: 'لم تُرسل (الإرسال موقوف من إعدادات البريد)', tone: 'text-slate-600' },
}

/** What each state means for an invitation made from a course form. */
export const COURSE_STATE_NOTE: Partial<Record<InvitationState, string>> = {
  pending: 'الرابط صالح لمدة 72 ساعة ويعمل مرة واحدة. الدورة تبقى مسودة حتى تنشرها أنت.',
  completed: 'أكمل المدرب بياناته وعُيّن على الدورة. تبقى الدورة مسودة حتى يعتمد نشرها مسؤول مخوَّل.',
  expired: 'انتهت صلاحية الرابط. أعد إرسال الدعوة ليصل المدرب رابط جديد.',
  cancelled: 'أُلغيت الدعوة، ولا يغيّر رابطها القديم أي تعيين.',
  needs_review: 'البريد يخص حسابًا قائمًا ويحتاج مراجعة مسؤول مخوَّل. لم تُرسل رسالة، ولم يتغيّر دور الحساب ولا صلاحياته ولا أي شيء فيه.',
}

/** The same, for an invitation with no course (sent from the instructors page). */
export const STANDALONE_STATE_NOTE: Partial<Record<InvitationState, string>> = {
  pending: 'الرابط صالح لمدة 72 ساعة ويعمل مرة واحدة. يكمل المدرب اسمه وتخصصه ونبذته وصورته وكلمة مروره بنفسه.',
  completed: 'أكمل المدرب بياناته وأصبح ضمن قائمة المدربين، ويمكن اختياره عند إنشاء البرامج.',
  expired: 'انتهت صلاحية الرابط. أعد إرسال الدعوة ليصل المدرب رابط جديد.',
  cancelled: 'أُلغيت الدعوة، ولا يُنشئ رابطها القديم أي حساب.',
  needs_review: 'البريد يخص حسابًا قائمًا ويحتاج مراجعة مسؤول مخوَّل. لم تُرسل رسالة، ولم يتغيّر دور الحساب ولا صلاحياته ولا أي شيء فيه.',
}

export const REVIEW_TOAST = 'أُحيل البريد للمراجعة: لم تُرسل رسالة ولم يتغيّر دور الحساب ولا صلاحياته.'
const MAIL_HELD_TOAST = 'حُفظت الدعوة لكن الإرسال موقوف من إعدادات البريد'
const MAIL_FAILED_TOAST = 'حُفظت الدعوة لكن فشل إرسال رسالتها. استخدم «إعادة إرسال الدعوة» من لوحة الدعوة.'

/**
 * One toast for what really happened to the message: paused (skipped), failed to queue, or on its way. A created:false answer is
 * either the same open invitation (nothing sent) or an expired one re-armed (the server says `queued`). `createdText` is what a
 * NEW invitation whose message is on its way says.
 */
export type ToastPlacement = { position: 'bottom-center' } | undefined

/** Shows a toast, passing a placement only when there is one (so the default call stays a one-argument call). */
export function toastAt(kind: 'success' | 'error' | 'warning' | 'message', text: string, placement?: ToastPlacement) {
  if (placement) toast[kind](text, placement)
  else toast[kind](text)
}

/** Inside a window on a narrow screen a top toast covers the window's header: it goes to the bottom there. */
export function dialogToastPlacement(): ToastPlacement {
  return typeof window !== 'undefined' && window.matchMedia?.('(max-width: 639px)').matches ? { position: 'bottom-center' } : undefined
}

export function announceMail(
  result: { created: boolean; renewed?: boolean; mailState: MailOutcome | null; mailQueued: boolean | null; mailPanelState: InvitationMailState },
  createdText: string,
  resend = false,
  placement?: ToastPlacement,
) {
  const { created, renewed = false, mailState, mailQueued, mailPanelState } = result
  if (mailState === 'skipped' || (mailState == null && (mailPanelState === 'skipped' || (mailQueued === false && mailPanelState !== 'failed')))) {
    toastAt('warning', MAIL_HELD_TOAST, placement)
  } else if (mailState === 'failed' || (mailState == null && mailPanelState === 'failed')) {
    toastAt('error', MAIL_FAILED_TOAST, placement)
  } else if (resend) {
    toastAt('success', 'أُعيد إرسال الدعوة برابط جديد؛ الرابط السابق لم يعد يعمل.', placement)
  } else if (created) {
    toastAt('success', createdText, placement)
  } else if (renewed || mailState === 'queued') {
    toastAt('success', 'جُدِّد الرابط وأُعيد الإرسال.', placement)
  } else {
    toastAt('message', 'توجد دعوة مفتوحة لهذا البريد؛ لم تُرسل رسالة جديدة.', placement)
  }
}

/** The server's Arabic message, plus a retry hint when it throttled the call (`throttled`). */
export function describeError(e: unknown, fallback: string): string {
  // an expired link that could not be renewed because of the throttle is told the same way as a plain throttle
  if (e instanceof InstructorInvitationError && (e.code === 'throttled' || (e.code === 'invitation_expired' && e.reason === 'throttled'))) {
    return `${e.message} ${e.retryAfter ? `حاول مرة أخرى بعد ${e.retryAfter} ثانية.` : 'حاول مرة أخرى بعد قليل.'}`
  }

  return e instanceof Error && e.message ? e.message : fallback
}

/** What the instructors page remembers about the «الدعوات المرسلة» answers it has seen (kept by the PAGE, so a tab switch keeps it). */
export type CompletionTracker = { seenOpen: Set<number>; completed: number | null }

export function newCompletionTracker(): CompletionTracker {
  return { seenOpen: new Set(), completed: null }
}

/** States from which an invitation can still turn into a completed one. */
const OPEN_STATES = new Set<InvitationState>(['pending', 'needs_review', 'expired'])

/**
 * Records one loaded page and says whether an invitation completed since the last look: one seen open is now completed, or the
 * server's `completed` count grew (which also catches one that left a filtered list, e.g. «بانتظار إكمال البيانات»).
 */
export function noteInvitationPage(tracker: CompletionTracker, page: InvitationPage): boolean {
  let completed = false
  for (const item of page.items) {
    if (item.state === 'completed' && tracker.seenOpen.has(item.id)) completed = true
    if (OPEN_STATES.has(item.state)) tracker.seenOpen.add(item.id)
    else tracker.seenOpen.delete(item.id)
  }
  const count = page.counts.completed
  if (count != null) {
    if (tracker.completed != null && count > tracker.completed) completed = true
    tracker.completed = count
  }

  return completed
}
