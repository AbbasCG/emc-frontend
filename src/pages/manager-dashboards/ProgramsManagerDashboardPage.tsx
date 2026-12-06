import ProgramsManagerDashboardView from '@/components/programs-manager/ProgramsManagerDashboardView'
import { mayCreateProgram } from '@/components/programs-manager/dashboard/createProgramAccess'
import { useAuth } from '@/contexts/AuthContext'
import { usePageAccess } from '@/contexts/PageAccessContext'

/** The programs console, where the existing «إنشاء برنامج» flow lives (opened with `?create=1`). */
const PROGRAMS_CONSOLE_PATH = '/dashboard/admin/programs'

/**
 * `/dashboard/programs-manager`: «لوحة إدارة البرامج». Each section of the view loads, fails and retries on its own, so the page itself
 * never waits for (or blanks on) one request. «إنشاء برنامج» needs both the backend's page-access decision for the programs console
 * and a role the create endpoint accepts.
 */
export default function ProgramsManagerDashboardPage() {
  const { user } = useAuth()
  const { canAccessPath } = usePageAccess()

  return (
    <ProgramsManagerDashboardView
      userTimezone={user?.timezone ?? null}
      canCreateProgram={mayCreateProgram(user?.role ?? null, canAccessPath(PROGRAMS_CONSOLE_PATH))}
    />
  )
}
