import 'axios'

declare module 'axios' {
  export interface AxiosRequestConfig {
    /** Skip global toast for this request (forms handle errors locally). */
    skipErrorToast?: boolean
    /** Set by the 419 handler in `src/api/axios.ts`: this request was already re-primed and resent once. */
    _csrfRetried?: boolean
    /** Set by the request interceptor in `src/api/axios.ts`: no stored token and no stored user when this request was sent. */
    _anonymousAtSend?: boolean
  }

  export interface AxiosError {
    /** Normalized Arabic-friendly message (set by interceptor). */
    apiMessage?: string
  }
}
