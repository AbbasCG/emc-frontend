import { useEffect, useState } from 'react'
import apiClient from './axios'
import {
  normalizeImageUploadSpecs,
  STATIC_IMAGE_UPLOAD_SPECS,
  type ImageUploadKind,
  type ImageUploadSpec,
} from '@/utils/imageUploadSpecs'

type SpecTable = Record<ImageUploadKind, ImageUploadSpec>

/**
 * `GET /api/image-upload-specs` (public, no auth) — fetched once per page load and shared by every upload field. Any failure (older
 * server without the route, offline, 5xx) settles on the static table, which carries the same numbers.
 */
let cache: SpecTable | null = null
let inflight: Promise<SpecTable> | null = null

export function fetchImageUploadSpecs(): Promise<SpecTable> {
  if (cache) return Promise.resolve(cache)
  if (!inflight) {
    // wrapped so a client that throws (or a stubbed one that returns nothing) still settles on the static table
    inflight = Promise.resolve()
      .then(() => apiClient.get('/image-upload-specs', { skipErrorToast: true, skipAuthRedirect: true }))
      .then((res) => normalizeImageUploadSpecs(res?.data))
      .catch(() => ({ ...STATIC_IMAGE_UPLOAD_SPECS }))
      .then((table) => {
        cache = table
        return table
      })
  }
  return inflight
}

/** Test hook: forget the cached answer. */
export function resetImageUploadSpecsCache(): void {
  cache = null
  inflight = null
}

/** The spec of one kind: the static numbers at once, the server's as soon as they arrive. */
export function useImageUploadSpec(kind: ImageUploadKind): ImageUploadSpec {
  const [table, setTable] = useState<SpecTable>(() => cache ?? STATIC_IMAGE_UPLOAD_SPECS)
  useEffect(() => {
    if (cache) return
    let alive = true
    void fetchImageUploadSpecs().then((t) => {
      if (alive) setTable(t)
    })
    return () => {
      alive = false
    }
  }, [])
  return table[kind] ?? STATIC_IMAGE_UPLOAD_SPECS[kind]
}
