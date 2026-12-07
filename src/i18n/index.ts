
/**
 * i18n foundation.
 * Arabic is the default language.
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
  label: string
}

/** Supported website languages. */
export const LANGS: readonly LangDefinition[] = [
  { code: 'ar', dir: 'rtl', label: 'العربية' },
  { code: 'en', dir: 'ltr', label: 'English' },
  { code: 'nl', dir: 'ltr', label: 'Nederlands' },
]

export const DEFAULT_LANG: LangDefinition = LANGS[0]

/** Map a language tag such as en-US to a supported language. */
export function resolveLang(
  code: string | undefined | null,
): LangDefinition {
  if (!code) return DEFAULT_LANG

  const base = code.toLowerCase().split('-')[0]
  return LANGS.find((lang) => lang.code === base) ?? DEFAULT_LANG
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
    supportedLngs: LANGS.map((lang) => lang.code),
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
