
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { Loader2, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import PublicSeo from '@/components/public/PublicSeo'
import { verifyCertificatePublicAnonymous } from '@/api/certificatesApi'
import { formatEnglishDate } from '@/utils/formatEnglishNumber'
import { formatNumberEn } from '@/utils/publicDetailFormat'
import type { CertificateVerificationResult } from '@/types/intelligence'

type VerifiedCertificate = CertificateVerificationResult & {
  training_hours?: number | string | null
  hours?: number | string | null
  award_criteria?: string | string[] | null
  criteria?: string | string[] | null
}

type LookupStatus = 'idle' | 'checking' | 'found' | 'missing'

type LookupOutcome = {
  status: Exclude<LookupStatus, 'idle' | 'checking'>
  certificate: VerifiedCertificate | null
}

/** Never throws — the caller stays free of try/catch inside effects. */
async function lookupCertificate(code: string): Promise<LookupOutcome> {
  try {
    const result = (await verifyCertificatePublicAnonymous(code)) as VerifiedCertificate
    if (!result || result.valid === false) {
      return { status: 'missing', certificate: null }
    }
    return { status: 'found', certificate: result }
  } catch {
    return { status: 'missing', certificate: null }
  }
}

function resolveHours(
  certificate: VerifiedCertificate,
  t: (key: string, options?: Record<string, unknown>) => string,
): string | null {
  const raw = certificate.training_hours ?? certificate.hours

  if (raw == null || raw === '') return null

  const value = Number(raw)
  if (!Number.isFinite(value) || value <= 0) return null

  return t('verify.hoursValue', {
    count: value,
    value: formatNumberEn(value),
  })
}

function resolveCriteria(certificate: VerifiedCertificate): string[] {
  const raw = certificate.award_criteria ?? certificate.criteria

  if (Array.isArray(raw)) {
    return raw.map((item) => String(item).trim()).filter(Boolean)
  }

  if (typeof raw === 'string' && raw.trim()) {
    return [raw.trim()]
  }

  return []
}

function ResultRow({
  label,
  value,
  notInRecord,
}: {
  label: string
  value: string | null
  notInRecord: string
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-3 last:border-b-0">
      <dt className="shrink-0 text-xs font-black text-muted-500">{label}</dt>

      {value ? (
        <dd className="min-w-0 text-left text-sm font-black text-navy sm:text-base">
          {value}
        </dd>
      ) : (
        <dd className="text-xs font-bold text-muted-400">
          {notInRecord}
        </dd>
      )}
    </div>
  )
}

export default function Verify() {
  const { t, i18n } = useTranslation()
  const isArabic = i18n.language.startsWith('ar')

  const [searchParams] = useSearchParams()
  const queryCode = (searchParams.get('code') ?? '').trim()

  const [code, setCode] = useState(queryCode)
  const [status, setStatus] = useState<LookupStatus>(
    queryCode ? 'checking' : 'idle',
  )
  const [certificate, setCertificate] =
    useState<VerifiedCertificate | null>(null)

  useEffect(() => {
    if (!queryCode) return

    let cancelled = false

    void (async () => {
      const outcome = await lookupCertificate(queryCode)

      if (cancelled) return

      setCertificate(outcome.certificate)
      setStatus(outcome.status)
    })()

    return () => {
      cancelled = true
    }
  }, [queryCode])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmed = code.trim()

    if (!trimmed || status === 'checking') return

    setStatus('checking')
    setCertificate(null)

    const outcome = await lookupCertificate(trimmed)

    setCertificate(outcome.certificate)
    setStatus(outcome.status)
  }

  const programName =
    certificate?.program_name?.trim() ||
    certificate?.course_name?.trim() ||
    certificate?.track_name?.trim() ||
    certificate?.title?.trim() ||
    ''

  const criteria = certificate ? resolveCriteria(certificate) : []

  const notInRecord = t('verify.notInRecord')

  return (
    <main
      dir={isArabic ? 'rtl' : 'ltr'}
      className="bg-white pb-24 pt-24"
    >
      <PublicSeo
        title={t('verify.seoTitle')}
        description={t('verify.seoDescription')}
        path="/verify"
      />

      <div className="mx-auto w-full max-w-2xl px-4 sm:px-6">
        <header className={isArabic ? 'text-right' : 'text-left'}>
          <p className="text-xs font-black text-customBlue">
            {t('verify.eyebrow')}
          </p>

          <h1 className="mt-2 font-display text-2xl font-black leading-snug text-navy sm:text-3xl">
            {t('verify.title')}
          </h1>

          <p className="mt-3 text-sm font-semibold leading-7 text-ink-500">
            {t('verify.description')}
          </p>
        </header>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mt-8"
        >
          <label
            className="block text-sm font-black text-navy"
            htmlFor="verify-code"
          >
            {t('verify.certificateNumber')}
          </label>

          <input
            id="verify-code"
            value={code}
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setCode(e.target.value)}
            className="mt-2 h-14 w-full rounded-xl border border-line bg-paper2 px-4 text-left font-bold tabular-nums text-navy outline-none transition duration-250 ease-emc focus:border-customBlue focus:bg-white"
          />

          <button
            type="submit"
            disabled={!code.trim() || status === 'checking'}
            className="emc-focus-ring mt-4 inline-flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-customOrange text-base font-black text-white transition duration-250 ease-emc hover:brightness-[1.03] disabled:cursor-not-allowed disabled:opacity-70"
          >
            {status === 'checking' ? (
              <Loader2
                size={18}
                className="animate-spin"
                aria-hidden
              />
            ) : (
              <ShieldCheck size={18} aria-hidden />
            )}

            {status === 'checking'
              ? t('verify.buttons.checking')
              : t('verify.buttons.submit')}
          </button>
        </form>

        <div className="mt-8" aria-live="polite">
          {status === 'found' && certificate ? (
            <section
              className={`rounded-2xl border border-line bg-white p-5 sm:p-6 ${
                isArabic ? 'text-right' : 'text-left'
              }`}
            >
              <p className="text-xs font-black text-success">
                {t('verify.result.valid')}
              </p>

              <dl className="mt-4">
                <ResultRow
                  label={t('verify.result.name')}
                  value={certificate.student_name?.trim() || null}
                  notInRecord={notInRecord}
                />

                <ResultRow
                  label={t('verify.result.program')}
                  value={programName || null}
                  notInRecord={notInRecord}
                />

                <ResultRow
                  label={t('verify.result.date')}
                  value={
                    certificate.issued_at
                      ? formatEnglishDate(certificate.issued_at)
                      : null
                  }
                  notInRecord={notInRecord}
                />

                <ResultRow
                  label={t('verify.result.hours')}
                  value={resolveHours(certificate, t)}
                  notInRecord={notInRecord}
                />

                <ResultRow
                  label={t('verify.result.certificateNumber')}
                  value={
                    certificate.verification_code?.trim() ||
                    code.trim() ||
                    null
                  }
                  notInRecord={notInRecord}
                />
              </dl>

              <div className="mt-5 border-t border-line pt-4">
                <h2 className="text-xs font-black text-muted-500">
                  {t('verify.result.criteria')}
                </h2>

                {criteria.length > 0 ? (
                  <ul className="mt-2 grid gap-1.5">
                    {criteria.map((item) => (
                      <li
                        key={item}
                        className="text-sm font-semibold leading-7 text-ink-500"
                      >
                        {item}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs font-bold text-muted-400">
                    {notInRecord}
                  </p>
                )}
              </div>
            </section>
          ) : null}

          {status === 'missing' ? (
            <section
              className={`rounded-2xl border border-line bg-paper2 p-5 sm:p-6 ${
                isArabic ? 'text-right' : 'text-left'
              }`}
            >
              <p className="text-sm font-black text-navy">
                {t('verify.result.notFoundTitle')}
              </p>

              <p className="mt-2 text-sm font-semibold leading-7 text-ink-500">
                {t('verify.result.notFoundDescription')}
              </p>
            </section>
          ) : null}
        </div>
      </div>
    </main>
  )
}
