import type { LegalBlock } from './types'

/**
 * Facts about the legal entity that only the owner can supply (registered name, KvK number, address, data-protection officer,
 * court, …). They come from environment variables, so nothing is ever invented in code. When a value is not set, the sentence or
 * block that needs it is simply left out: a public legal page must never show a «[PLACEHOLDER]» to visitors.
 *
 *   VITE_LEGAL_ENTITY_NAME        e.g. «EMC B.V.»               (the registered legal name)
 *   VITE_LEGAL_KVK                the Dutch Chamber of Commerce number
 *   VITE_LEGAL_ADDRESS            the registered address in the Netherlands
 *   VITE_LEGAL_DPO                data-protection officer (name and contact), if one is appointed
 *   VITE_LEGAL_JURISDICTION       court / arbitration clause for disputes, if any
 *   VITE_LEGAL_WITHDRAWAL_NOTE    the statutory cooling-off wording for consumers (B2C), as approved by the owner's adviser
 *   VITE_LEGAL_A11Y_AUDIT         date of the last external accessibility audit, if any
 */
const env = import.meta.env as Record<string, string | undefined>

function clean(value: string | undefined): string | undefined {
  const v = value?.trim()
  return v ? v : undefined
}

export const LEGAL_ENTITY = {
  name: clean(env.VITE_LEGAL_ENTITY_NAME),
  kvk: clean(env.VITE_LEGAL_KVK),
  address: clean(env.VITE_LEGAL_ADDRESS),
  dpo: clean(env.VITE_LEGAL_DPO),
  jurisdiction: clean(env.VITE_LEGAL_JURISDICTION),
  withdrawalNote: clean(env.VITE_LEGAL_WITHDRAWAL_NOTE),
  accessibilityAudit: clean(env.VITE_LEGAL_A11Y_AUDIT),
}

/** One paragraph with the controller's identity, built only from what is known. */
export function controllerIdentityText(email: string): string {
  const { name, address, kvk } = LEGAL_ENTITY
  const parts = ['Educational Mastar Central (EMC)']
  if (name) parts[0] += ` (${name})`
  if (address) parts.push(`مقرّها ${address}`)
  if (kvk) parts.push(`المسجّلة لدى غرفة التجارة الهولندية تحت رقم KvK ${kvk}`)

  return `${parts.join('، ')}. للاستفسارات المتعلقة بالخصوصية: ${email}.`
}

/** A paragraph «label: value» when the owner supplied the value, nothing otherwise. */
export function optionalParagraph(label: string, value: string | undefined): LegalBlock[] {
  return value ? [{ type: 'p', text: `${label}: ${value}` }] : []
}
