
/**
 * Site index data — public destinations grouped into main sections.
 * Translation text is stored in the locale JSON files.
 */

export type IndexLink = {
  href: string
  translationKey: string
}

export type IndexGroup = {
  translationKey: string
  links: readonly IndexLink[]
}

export const SITE_INDEX: readonly IndexGroup[] = [
  {
    translationKey: 'learning',
    links: [
      { href: '/learn', translationKey: 'learningJourney' },
      { href: '/ai-level', translationKey: 'testAiLevel' },
      { href: '/courses', translationKey: 'courses' },
      { href: '/learning-paths', translationKey: 'learningPaths' },
      { href: '/workshops', translationKey: 'freeWorkshops' },
      { href: '/fellowship', translationKey: 'fellowship' },
      { href: '/tracks', translationKey: 'fields' },
    ],
  },
  {
    translationKey: 'center',
    links: [
      { href: '/about', translationKey: 'aboutCenter' },
      { href: '/impact', translationKey: 'impact' },
      { href: '/ar/team', translationKey: 'emcTeam' },
      { href: '/instructors', translationKey: 'instructors' },
      { href: '/departments', translationKey: 'departments' },
      { href: '/platform', translationKey: 'platform' },
    ],
  },
  {
    translationKey: 'joinUs',
    links: [
      { href: '/join-expert', translationKey: 'joinAsTrainer' },
      { href: '/partnerships', translationKey: 'partnerships' },
      { href: '/business', translationKey: 'institutions' },
      { href: '/consultants', translationKey: 'applyAsConsultant' },
      { href: '/volunteer', translationKey: 'volunteering' },
      { href: '/ambassador', translationKey: 'emcAmbassadors' },
      { href: '/submit-workshop', translationKey: 'submitWorkshop' },
    ],
  },
  {
    translationKey: 'services',
    links: [
      { href: '/verify', translationKey: 'verifyCertificates' },
      { href: '/support', translationKey: 'support' },
      { href: '/knowledge', translationKey: 'knowledgeBase' },
      { href: '/contact', translationKey: 'contactUs' },
    ],
  },
]
