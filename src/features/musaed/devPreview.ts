/**
 * Dev-only preview switch for «مساعد». Kept import-free on purpose: musaedEligibility.test.ts builds THIS file with Vite in
 * production mode and runs the output, proving the switch is off there.
 *
 * `import.meta.env.DEV` stays the first operand, followed by the MODE check: Vite replaces both with literals at build time,
 * so a production build (`vite build`, mode "production") compiles this to `return false`, even when
 * VITE_MUSAED_DEV_PREVIEW=true is set in the build environment. The MODE operand also covers a build run with
 * NODE_ENV=development (which makes DEV true).
 */
export function isMusaedDevPreviewEnabled(): boolean {
  return import.meta.env.DEV && import.meta.env.MODE === 'development' && import.meta.env.VITE_MUSAED_DEV_PREVIEW === 'true'
}
