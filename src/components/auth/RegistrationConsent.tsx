import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router'

export type RegistrationConsentValue = { acceptTerms: boolean; ageConfirmed: boolean }

type Props = {
  value: RegistrationConsentValue
  onChange: (next: RegistrationConsentValue) => void
  /** Server / client messages keyed by the API field names. */
  errors?: { accept_terms?: string; age_confirmed?: string }
  /** Render in this language whatever the app language is (a page that is entirely one language, e.g. the Arabic instructor invitation). */
  lng?: string
}

const BOX = 'mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-line accent-customBlue'

/**
 * The two explicit, unticked-by-default confirmations asked at registration: the terms + privacy policy, and being old enough
 * (16, the Dutch age of digital consent) or a parent / guardian registering. Used by every sign-up form, so none can skip it.
 */
export default function RegistrationConsent({ value, onChange, errors = {}, lng }: Props) {
  const { t } = useTranslation(undefined, lng ? { lng } : undefined)
  const link = 'font-black text-customBlue underline underline-offset-2 hover:text-deepBlue'

  return (
    <fieldset className="space-y-3" data-testid="registration-consent">
      <legend className="sr-only">{t('registrationConsent.legend')}</legend>

      <div>
        <label className="flex cursor-pointer items-start gap-2.5 text-[13px] font-semibold leading-6 text-deepBlue/85">
          <input
            type="checkbox"
            data-testid="consent-accept-terms"
            className={BOX}
            checked={value.acceptTerms}
            aria-required="true"
            aria-invalid={Boolean(errors.accept_terms)}
            aria-describedby={errors.accept_terms ? 'consent-accept-terms-error' : undefined}
            onChange={(e) => onChange({ ...value, acceptTerms: e.target.checked })}
          />
          <span>
            <Trans
              t={t}
              i18nKey="registrationConsent.accept"
              components={{
                terms: <Link to="/terms" target="_blank" rel="noopener noreferrer" className={link} />,
                privacy: <Link to="/privacy" target="_blank" rel="noopener noreferrer" className={link} />,
              }}
            />
          </span>
        </label>
        {errors.accept_terms ?
          <p id="consent-accept-terms-error" role="alert" className="mt-1 ps-6 text-xs font-semibold text-red-600">
            {errors.accept_terms}
          </p>
        : null}
      </div>

      <div>
        <label className="flex cursor-pointer items-start gap-2.5 text-[13px] font-semibold leading-6 text-deepBlue/85">
          <input
            type="checkbox"
            data-testid="consent-age-confirmed"
            className={BOX}
            checked={value.ageConfirmed}
            aria-required="true"
            aria-invalid={Boolean(errors.age_confirmed)}
            aria-describedby={errors.age_confirmed ? 'consent-age-error' : undefined}
            onChange={(e) => onChange({ ...value, ageConfirmed: e.target.checked })}
          />
          <span>{t('registrationConsent.age')}</span>
        </label>
        {errors.age_confirmed ?
          <p id="consent-age-error" role="alert" className="mt-1 ps-6 text-xs font-semibold text-red-600">
            {errors.age_confirmed}
          </p>
        : null}
      </div>
    </fieldset>
  )
}
