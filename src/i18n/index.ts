/**
 * M3 — i18n foundation (Trilingual: ar / en / nl).
 *
 * Arabic is the SOURCE language and default; English (en) and Dutch (nl)
 * are bundled inline so switching languages updates every UI component and
 * API request header instantaneously without reload or Suspense flash.
 */
import i18n from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'

import ar from './locales/ar.json'
import en from './locales/en.json'
import nl from './locales/nl.json'

/** localStorage key holding the user's explicit language choice. */
export const LANG_STORAGE_KEY = 'emc_lang'

export type LangCode = 'ar' | 'en' | 'nl'
export type LangDir = 'rtl' | 'ltr'

export type LangDefinition = {
  code: LangCode
  dir: LangDir
  /** Native-script name — intentionally NOT translated (each language names itself). */
  label: string
}

/** Supported languages across the entire EMC platform (Public + Dashboards + LMS). */
export const LANGS: readonly LangDefinition[] = [
  { code: 'ar', dir: 'rtl', label: 'العربية' },
  { code: 'en', dir: 'ltr', label: 'English' },
  { code: 'nl', dir: 'ltr', label: 'Nederlands' },
]

export const DEFAULT_LANG: LangDefinition = LANGS[0]

/** Map any i18next language tag (e.g. "en-US", "nl-NL") to a supported LangDefinition. */
export function resolveLang(code: string | undefined | null): LangDefinition {
  if (!code) return DEFAULT_LANG
  const base = code.toLowerCase().split('-')[0]
  return LANGS.find((l) => l.code === base) ?? DEFAULT_LANG
}

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      ar: { translation: ar },
      en: { translation: en },
      nl: { translation: nl },
    },
    fallbackLng: 'ar',
    supportedLngs: LANGS.map((l) => l.code),
    nonExplicitSupportedLngs: true,
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: LANG_STORAGE_KEY,
      caches: ['localStorage'],
    },
    interpolation: {
      escapeValue: false,
    },
    initAsync: false,
    react: {
      useSuspense: false,
    },
  })

export default i18n
