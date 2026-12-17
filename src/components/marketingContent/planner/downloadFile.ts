/** How long the object URL lives: some browsers (Safari, Firefox) start reading it only after click() returns. */
export const REVOKE_AFTER_MS = 10_000

/** Saves a downloaded Blob under its file name (an object URL on a temporary link, revoked after REVOKE_AFTER_MS). */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS)
}
