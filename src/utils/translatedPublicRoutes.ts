import { matchPath } from 'react-router'

/**
 * The public pages (routes under `Layout`) whose own text is translated (ar / en / nl), so their direction follows the chosen language.
 *
 * Every page that is NOT listed here is treated as Arabic: it stays `dir="rtl" lang="ar"` in every interface language. A new page is
 * therefore safe by default; add its route here once its text goes through i18n.
 *
 * A partly translated page is listed when most of what it shows is translated (its remaining Arabic blocks carry their own
 * `dir="rtl"`), or when the page already sets its own direction from the language. The `/courses` and `/learning-paths` listings,
 * `/departments` and `/learning-paths/:slug` are mostly Arabic and are left out on purpose.
 */
export const TRANSLATED_PUBLIC_ROUTES = [
  '/',
  '/login',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/register',
  '/courses/:slug/register',
  '/workshops/:slug/register',
  '/thank-you',
  '/learn',
  '/courses/:slug',
  '/workshops',
  '/workshops/:slug',
  '/tracks',
  '/tracks/:trackSlug',
  '/ai-level',
  '/about',
  '/contact',
  '/platform',
  '/partnerships',
  '/volunteer',
  '/fellowship',
  '/business',
] as const

export function isTranslatedPublicPath(pathname: string): boolean {
  return TRANSLATED_PUBLIC_ROUTES.some((route) => matchPath(route, pathname) !== null)
}
