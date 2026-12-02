import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HelmetProvider } from 'react-helmet-async'
import { MotionConfig } from 'framer-motion'
import './index.css'
// IBM Plex (SIL OFL 1.1) is self-hosted: no request to Google Fonts, so a visitor's IP address is never sent to a third party for a font.
// Only the subsets the site uses: Arabic for the Arabic family, Latin for the Latin family (the browser fetches a face when text needs it).
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css'
import '@fontsource/ibm-plex-sans-arabic/arabic-500.css'
import '@fontsource/ibm-plex-sans-arabic/arabic-700.css'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-500.css'
import '@fontsource/ibm-plex-sans/latin-700.css'
// M3: initialize i18next (side effect) BEFORE the React tree renders.
import './i18n'
import { LanguageProvider } from './i18n/LanguageProvider'
import App from './App.tsx'
import { validateEnv } from './utils/validateEnv'
import { initSentry } from './utils/sentry'
import { registerPwaServiceWorker } from './lib/pwa'

validateEnv()
initSentry()
registerPwaServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HelmetProvider>
      {/* UX-0: respect the OS "reduce motion" setting globally for all framer-motion animations. */}
      <MotionConfig reducedMotion="user">
        <LanguageProvider>
          <App />
        </LanguageProvider>
      </MotionConfig>
    </HelmetProvider>
  </StrictMode>,
)
