/**
 * «مساحة العمل المكلّف بها»: the page where a member works on what is assigned to them, TASKS and TICKETS together.
 * Its address no longer says «tickets» (it is not a tickets-only page); the old address keeps working as a redirect so e-mails,
 * bells and bookmarks sent before the rename still open it.
 */
export const ASSIGNEE_WORKSPACE_PATH = '/dashboard/workspace'
export const LEGACY_ASSIGNEE_WORKSPACE_PATH = '/dashboard/tickets/workspace'
export const ASSIGNEE_WORKSPACE_LABEL = 'مساحة العمل المكلّف بها'

/** Learners (students) and teaching staff (instructors) have their own areas; every other account has assigned work. */
export const ASSIGNEE_WORKSPACE_EXCLUDED_ROLES = ['student', 'instructor'] as const
