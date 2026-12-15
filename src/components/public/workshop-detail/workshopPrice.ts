import type { TFunction } from 'i18next'
import type { PublicWorkshop } from '@/api/workshopsApi.public'
import { toLatinDigits } from '@/utils/publicDetailFormat'
import { formatEuroInteger } from '@/utils/currency'

/** «مجاني» or the euro price with Latin digits (the workshop sidebar and mobile bar, public page and marketing preview alike). */
export function workshopPriceLabel(workshop: PublicWorkshop, t: TFunction, lang: string): string {
  return workshop.is_free ? t('workshopDetailsPage.free') : toLatinDigits(formatEuroInteger(workshop.price ?? 0, lang === 'ar' ? 'ar' : 'nl-NL'))
}
