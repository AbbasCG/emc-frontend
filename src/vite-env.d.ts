/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string
  readonly VITE_API_BASE_URL?: string
  /** M7.D — optional; Sentry initializes only when present. */
  readonly VITE_SENTRY_DSN?: string
  /**
   * «مساعد» dev preview: 'true' shows the assistant to internal staff roles WITHOUT the `assistant.use` permission, in
   * `vite dev` only. Read behind `import.meta.env.DEV` (src/features/musaed/eligibility.ts), so a production build ignores it.
   */
  readonly VITE_MUSAED_DEV_PREVIEW?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
