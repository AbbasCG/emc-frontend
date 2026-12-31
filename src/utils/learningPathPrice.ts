import type { LearningPath } from '@/api/learningPathsApi'

/**
 * What a learning path really costs: the server's rule (LearningPathCheckoutController::effectivePrice). The discount applies only when it is
 * above 0 and below the price; whether the path is free or paid follows `price` alone (sent as `is_free`), so a path without a price is
 * free whatever its discount says. Null only when the path carries neither value.
 */
export function learningPathEffectivePrice(path: Pick<LearningPath, 'price' | 'discount_price'>): number | null {
  if (path.price == null && path.discount_price == null) return null
  const price = Number(path.price ?? 0)
  const discount = Number(path.discount_price ?? 0)
  return discount > 0 && discount < price ? discount : price
}
