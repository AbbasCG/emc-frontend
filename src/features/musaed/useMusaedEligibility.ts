import { useAuth } from '@/contexts/AuthContext'
import { canUseMusaed } from './eligibility'

/** True when the signed-in session may see «مساعد» (see canUseMusaed). */
export function useMusaedEligibility(): boolean {
  const { user, isImpersonating } = useAuth()
  return canUseMusaed({ user, isImpersonating })
}
