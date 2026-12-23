/** Shared dashboard shell tokens — keep header height in sync with Topbar `h-16`. */
export const DASHBOARD_HEADER_HEIGHT_CLASS = 'h-16'
export const DASHBOARD_MAIN_PADDING_TOP = 'pt-16'
export const DASHBOARD_STICKY_BELOW_HEADER = 'top-16'

/**
 * Top-level route roots rendered inside DashboardLayout (App.tsx), i.e. where the shell's floating corner buttons live: the
 * assistant launcher (or the /ai button) bottom-left and «نقاط الأثر» bottom-right. Keep in sync with the routes nested
 * under <DashboardLayout /> there.
 */
const DASHBOARD_SHELL_ROOTS = ['/dashboard', '/ai', '/calendar', '/documents'] as const

/** Is this path rendered inside the dashboard shell (whole segments: `/dashboard-x` and `/aim` are not)? */
export function isDashboardShellPath(pathname: string): boolean {
  return DASHBOARD_SHELL_ROOTS.some((root) => pathname === root || pathname.startsWith(`${root}/`))
}
