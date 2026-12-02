import { Navigate, useLocation } from 'react-router'
import { ASSIGNEE_WORKSPACE_PATH } from '@/utils/assigneeWorkspace'

/** The old tickets-only address of the assignee workspace: same page, same query string, hash and state. */
export default function LegacyWorkspaceRedirect() {
  const location = useLocation()

  return <Navigate to={{ pathname: ASSIGNEE_WORKSPACE_PATH, search: location.search, hash: location.hash }} state={location.state} replace />
}
