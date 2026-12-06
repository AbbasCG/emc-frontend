import { normalizeRole } from '@/utils/dashboardAccess'

/** The roles the save of a new program (`POST admin/courses`) accepts on the server. */
export const PROGRAM_CREATE_ROLES: readonly string[] = ['admin', 'super_admin', 'tech_admin', 'department_manager', 'programs_manager']

/**
 * «إنشاء برنامج» on the dashboard: only when the backend lets the user open the programs console (where the create form lives) AND the
 * user's role is one the create endpoint accepts — so the button never leads to a form whose save is refused. Display only: the
 * endpoint enforces its own gate.
 */
export function mayCreateProgram(role: string | null | undefined, consoleAllowed: boolean | null): boolean {
  const r = normalizeRole(role)

  return consoleAllowed === true && r !== null && PROGRAM_CREATE_ROLES.includes(r)
}
