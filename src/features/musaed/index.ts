/** «مساعد» — internal staff assistant (phase 1: UI + local mock adapter only; no network, no real AI provider). */
export { MusaedAssistant } from './MusaedAssistant'
export { MusaedAdapterProvider } from './MusaedAdapterContext'
export { useMusaedEligibility } from './useMusaedEligibility'
export { canUseMusaed, isMusaedDevPreviewEnabled } from './eligibility'
export { createMockAdapter } from './mockAdapter'
export { MUSAED_CONFIG, MUSAED_REFUSAL_TEXT, MUSAED_PERMISSION } from './musaedConfig'
export { sectionForPath } from './sections'
export * from './types'
