import { useSyncExternalStore } from 'react'
import { isAssistOff, subscribeAssistOff } from '@/api/marketingAssistApi'

/** True once the server said the assistant is off (404 feature_disabled): every assistant button goes quiet. */
export function useAssistOff(): boolean {
  return useSyncExternalStore(subscribeAssistOff, isAssistOff, isAssistOff)
}
