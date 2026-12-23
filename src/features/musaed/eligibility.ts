import type { User } from '@/types'
import { EMC_DASHBOARD_ROLES, normalizeRole } from '@/utils/dashboardAccess'
import { isMusaedDevPreviewEnabled } from './devPreview'
import { MUSAED_PERMISSION } from './musaedConfig'

export { isMusaedDevPreviewEnabled }

/** Roles the dev preview flag never applies to: they are not internal staff. */
const DEV_PREVIEW_EXCLUDED_ROLES: ReadonlySet<string> = new Set(['student', 'instructor', 'partner', 'ambassador'])

export interface MusaedEligibilityInput {
  user: Pick<User, 'role' | 'permissions' | 'is_impersonating'> | null | undefined
  isImpersonating: boolean
}

/**
 * Who sees «مساعد». Fail-closed:
 *  - signed in, with a role, and NOT impersonating — neither the client session marker nor the server's
 *    `is_impersonating` (an impersonated session never gets an assistant);
 *  - never a student, whatever permission or flag they carry;
 *  - AND the server granted `assistant.use` (not built yet: nobody qualifies in production until the backend grants it),
 *    OR the dev-only preview flag is on and the role is internal staff (not student / instructor / partner / ambassador).
 */
export function canUseMusaed({ user, isImpersonating }: MusaedEligibilityInput): boolean {
  // the server's own flag (/auth/me `is_impersonating`) counts too, not only the client-side session marker
  if (!user || isImpersonating || user.is_impersonating === true) return false
  const role = normalizeRole(user.role ?? null)
  if (!role || role === 'student') return false

  const permissions = Array.isArray(user.permissions) ? user.permissions : []
  if (permissions.includes(MUSAED_PERMISSION)) return true

  return (
    isMusaedDevPreviewEnabled() &&
    (EMC_DASHBOARD_ROLES as readonly string[]).includes(role) &&
    !DEV_PREVIEW_EXCLUDED_ROLES.has(role)
  )
}
