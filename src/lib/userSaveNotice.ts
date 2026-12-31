import type { SavedAdminUser } from '@/api/adminUsersApi'
import toast from '@/lib/toast'

/** Long enough to read a full sentence; the toast has its own close button. */
export const USER_SAVE_NOTICE_MS = 20_000

/**
 * What the server chose not to do while it saved a user (the department's current leader was kept), shown beside the success message.
 * Every screen that creates or updates a user calls this with the answer; nothing is shown without a notice.
 */
export function showUserSaveNotice(saved: Pick<SavedAdminUser, 'notice'> | null | undefined): void {
  if (saved?.notice) toast.warning(saved.notice, { duration: USER_SAVE_NOTICE_MS })
}
