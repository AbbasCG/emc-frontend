import api from './axios'
import { forgetRegistrationSource, forgetViaCode, rememberedRegistrationSource, withViaSourceCode } from '@/utils/registrationSource'

export interface CheckoutResult {
  success: boolean
  checkout_url: string | null
  /** true when a coupon reduced the price to €0 — enrollment is already complete, no Stripe redirect happens. */
  free: boolean
}

/**
 * Callers show their own error toast (usually with the specific backend
 * message via getApiErrorMessage) — skipErrorToast prevents the axios
 * interceptor's global toast from firing a second, generic one alongside it.
 */
export async function initiateCheckout(courseId: number, couponCode?: string | null): Promise<CheckoutResult> {
  const source = rememberedRegistrationSource(courseId)
  // «مصدر رابط التسجيل»: the platform link code remembered for THIS course only (never another item's)
  const body = withViaSourceCode('course', courseId, { ...(couponCode ? { coupon_code: couponCode } : {}), ...(source ? { source } : {}) })
  const res = await api.post(
    `/courses/${courseId}/checkout`,
    Object.keys(body).length > 0 ? body : undefined,
    { skipErrorToast: true },
  )
  forgetRegistrationSource(courseId)
  // a free checkout (coupon to €0) is an active enrolment now; a paid one keeps the code until the payment is done (a retry sends it again)
  if ((res.data as Partial<CheckoutResult> | undefined)?.free === true) forgetViaCode('course', courseId)
  return res.data
}

export interface CouponPricingPreview {
  valid: true
  coupon: { code: string; name: string; discount_type: 'percentage' | 'fixed'; discount_value: number }
  pricing: {
    original_amount: number
    discount_amount: number
    final_amount: number
    currency: string
    formatted_original: string
    formatted_discount: string
    formatted_final: string
  }
}

/** Preview only — never consumes coupon usage. Re-validated again server-side at actual checkout. */
export async function validateCoupon(courseId: number, code: string): Promise<CouponPricingPreview> {
  const res = await api.post(`/courses/${courseId}/coupon/validate`, { code }, { skipErrorToast: true })
  return res.data
}

export async function getStudentOrders() {
  const res = await api.get('/student/orders')
  return res.data.data as Order[]
}

export async function getStudentOrder(orderId: number) {
  const res = await api.get(`/student/orders/${orderId}`)
  return res.data.data as Order
}

export async function getInvoiceDetails(invoiceId: number) {
  const res = await api.get(`/student/invoices/${invoiceId}/download`)
  return res.data
}

export type OrderStatus = 'pending' | 'paid' | 'failed' | 'cancelled' | 'refunded'

export type Order = {
  id: number
  order_number: string
  type: string
  subtotal: number
  tax_amount: number
  total: number
  currency: string
  status: OrderStatus
  payment_provider: string
  provider_payment_intent_id: string | null
  paid_at: string | null
  /** Paid, but the enrollment awaits a financial review (server-authoritative). */
  payment_under_review?: boolean
  created_at: string
  course?: { id: number; title: string; slug: string } | null
  user?: { id: number; name: string; email: string } | null
  invoice?: { id: number; invoice_number: string; issued_at: string } | null
}
