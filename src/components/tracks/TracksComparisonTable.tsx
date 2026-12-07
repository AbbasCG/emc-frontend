
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { PROFESSIONAL_TRACKS } from '@/data/officialTracks'

const COLUMNS = [
  { key: 'focus', labelKey: 'tracksComparison.columns.focus' },
  { key: 'duration', labelKey: 'tracksComparison.columns.duration' },
  { key: 'certificate', labelKey: 'tracksComparison.columns.certificate' },
] as const

export default function TracksComparisonTable() {
  const { t, i18n } = useTranslation()
  const isArabic = i18n.language.startsWith('ar')

  const trackText = (id: string, field: string, fallback: string) =>
    t(`professionalTracks.${id}.${field}`, { defaultValue: fallback })

  return (
    <section
      dir={isArabic ? 'rtl' : 'ltr'}
      aria-labelledby="tracks-comparison-title"
      className="bg-paper"
    >
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        <h2
          id="tracks-comparison-title"
          className="emc-title-arc font-display text-2xl font-black tracking-tight text-deepBlue sm:text-3xl"
        >
          {t('tracksComparison.title')}
        </h2>

        <p className="mt-5 max-w-2xl text-sm leading-7 text-ink-400">
          {t('tracksComparison.description')}
        </p>

        {/* Desktop table */}
        <div className="mt-9 hidden overflow-x-auto md:block">
          <table className="w-full min-w-[46rem] border-collapse">
            <caption className="sr-only">
              {t('tracksComparison.caption')}
            </caption>

            <thead>
              <tr className="border-b border-line">
                <th
                  scope="col"
                  className="w-[26%] py-3 pe-5 text-start text-[11px] font-black tracking-[0.14em] text-ink-500"
                >
                  {t('tracksComparison.columns.track')}
                </th>

                {COLUMNS.map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    className="py-3 pe-5 text-start text-[11px] font-black tracking-[0.14em] text-ink-500 last:pe-0"
                  >
                    {t(column.labelKey)}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {PROFESSIONAL_TRACKS.map((track) => {
                const Icon = track.icon

                return (
                  <tr key={track.id} className="border-b border-line align-top">
                    <th scope="row" className="py-5 pe-5 text-start">
                      <span className="flex items-start gap-2.5">
                        <Icon
                          size={17}
                          className="mt-1 shrink-0 text-customBlue"
                          aria-hidden
                        />

                        <span>
                          <span className="block font-display text-base font-black leading-snug text-deepBlue">
                            {trackText(track.id, 'title', track.title)}
                          </span>

                          <span className="font-latin mt-0.5 block text-[11px] font-bold text-ink-400">
                            {track.titleEn}
                          </span>
                        </span>
                      </span>
                    </th>

                    <td className="py-5 pe-5 text-sm leading-7 text-ink-500">
                      {trackText(track.id, 'focus', track.focus)}
                    </td>

                   <td className="py-5 pe-5 text-sm font-black leading-7 tabular-nums text-ink-600">
  {trackText(track.id, 'duration', track.duration)}
</td>

                    <td className="font-latin py-5 text-[13px] font-bold leading-7 text-ink-500">
                      {trackText(track.id, 'certificate', track.certificate)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile layout */}
        <div className="mt-8 md:hidden">
          {PROFESSIONAL_TRACKS.map((track) => (
            <div
              key={track.id}
              className="border-b border-line py-6 first:border-t first:border-line"
            >
              <p className="font-display text-lg font-black leading-snug text-deepBlue">
                {trackText(track.id, 'title', track.title)}
              </p>

              <p className="font-latin mt-0.5 text-[11px] font-bold text-ink-400">
                {track.titleEn}
              </p>

              <dl className="mt-4 space-y-2.5">
                <div className="flex items-baseline gap-4">
                  <dt className="w-28 shrink-0 text-[11px] font-black tracking-[0.12em] text-ink-400">
                    {t('tracksComparison.columns.focus')}
                  </dt>
                  <dd className="min-w-0 flex-1 text-sm leading-7 text-ink-500">
                    {trackText(track.id, 'focus', track.focus)}
                  </dd>
                </div>

                <div className="flex items-baseline gap-4">
                  <dt className="w-28 shrink-0 text-[11px] font-black tracking-[0.12em] text-ink-400">
                    {t('tracksComparison.columns.duration')}
                  </dt>
                  <dd className="min-w-0 flex-1 text-sm font-black leading-7 tabular-nums text-ink-600">
                   {trackText(track.id, 'duration', track.duration)}
                  </dd>
                </div>

                <div className="flex items-baseline gap-4">
                  <dt className="w-28 shrink-0 text-[11px] font-black tracking-[0.12em] text-ink-400">
                    {t('tracksComparison.columns.certificate')}
                  </dt>
                  <dd className="font-latin min-w-0 flex-1 text-[13px] font-bold leading-7 text-ink-500">
                    {trackText(track.id, 'certificate', track.certificate)}
                  </dd>
                </div>
              </dl>
            </div>
          ))}
        </div>

        <Link to="/courses" className="emc-cta-line mt-8 inline-flex text-sm">
          {t('tracksComparison.explore')}
          <ArrowLeftIcon size={15} />
        </Link>
      </div>
    </section>
  )
}
