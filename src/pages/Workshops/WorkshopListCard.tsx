import { motion } from 'framer-motion'
import { BookOpen, Calendar, Clock, GraduationCap, Users } from 'lucide-react'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { Link, useNavigate } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import type { PublicWorkshop } from '@/api/workshopsApi.public'
import { formatEuroInteger } from '@/utils/currency'
import { toLatinDigits, WORKSHOP_TZ_LABEL } from '@/utils/publicDetailFormat'
import { resolvePublicAssetUrl } from '@/utils/mediaUrl'
import { useAuth } from '@/contexts/AuthContext'
import CoverImage from '@/components/ui/CoverImage'
import {
  gatePublicEnrollClick,
} from '@/utils/publicEnrollAuth'
import { rememberFunnelContact, trackFunnelEvent } from '@/lib/funnelEvents'
import { useScheduleNow } from '@/hooks/useScheduleNow'
import {
  formatProgramScheduleDate,
  formatProgramScheduleTime,
  programScheduleLabelKey,
  programScheduleMoment,
  resolveWorkshopSchedule,
  type ProgramScheduleStatus,
} from '@/utils/programSchedule'
import { programRegistrationClosedReason } from '@/utils/programRegistration'
import { workshopDetailPath } from '@/utils/programLinks'

type Props = {
  workshop: PublicWorkshop
  index?: number
  /** The page's clock, so the card's badge agrees with the page's tabs and counts; omitted → the card's own clock. */
  nowMs?: number
}

const STATUS_BADGE: Record<ProgramScheduleStatus, string> = {
  live: 'bg-emerald-600 text-white',
  upcoming: 'bg-sky-50 text-customBlue ring-1 ring-sky-100',
  ended: 'bg-rose-600/90 text-white',
  unscheduled: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200',
}

export default function WorkshopListCard({ workshop, index = 0, nowMs: pageNowMs }: Props) {
  const { t } = useTranslation()
  const { lang } = useLanguage()
  const { isAuthenticated, user } = useAuth()
  const navigate = useNavigate()
  const ownNowMs = useScheduleNow()
  const nowMs = pageNowMs ?? ownNowMs
  const schedule = resolveWorkshopSchedule(workshop, nowMs)
  const isEnded = schedule.status === 'ended'

  const imgSrc =
    workshop.cover_image ?
      (resolvePublicAssetUrl(workshop.cover_image) ?? workshop.cover_image)
    : null
  const cardSrc = workshop.cover_image_card ? (resolvePublicAssetUrl(workshop.cover_image_card) ?? workshop.cover_image_card) : null

  // the start of a coming workshop, the next meeting of a running one; a date without a time when only the date is known (Amsterdam)
  const moment = programScheduleMoment(schedule)
  const dateLabel = moment ? formatProgramScheduleDate(moment.at, lang) : null
  const timeLabel = moment?.showTime ? formatProgramScheduleTime(moment.at) : null

  const deliveryLabel =
    workshop.is_online ? t('workshopsPage.card.online')
    : workshop.location_type === 'offline' ? t('workshopsPage.card.offline')
    : t('workshopsPage.card.hybrid')

  const price = workshop.price ?? 0
  const priceLabel = workshop.is_free ? t('workshopsPage.card.free') : toLatinDigits(formatEuroInteger(price, lang === 'ar' ? 'ar' : 'nl-NL'))

  /**
   * §17 `workshop_register`.
   *
   * `gatePublicEnrollClick` returns true ONLY for a signed-in account — the one
   * case where the registration actually goes through for this browser; guests are
   * diverted and nothing is counted. Restricted to a FREE
   * workshop: a paid one is a purchase, and `purchase` is what measures that.
   *
   * The contact is remembered (as a non-reversible hash) at the same moment, so
   * this free registration and a later purchase resolve to the same person — the
   * join §17 exists for.
   *
   * SEAM — the public surface owns no «register for workshop» endpoint of its own:
   * the flow hands the student over to the workshop's own enrollment panel. The
   * day a public endpoint ships, move this call onto its success callback; the
   * property names do not change.
   */
  function handleRegisterClick() {
    if (!canRegister) return
    const proceeded = gatePublicEnrollClick({
      isAuthenticated,
      redirectPath: `${workshopDetailPath(workshop)}#enroll`,
      navigate,
      onLearner: () => navigate(`${workshopDetailPath(workshop)}#enroll`),
    })
    if (!proceeded || !workshop.is_free) return
    rememberFunnelContact(user?.email)
    trackFunnelEvent('workshop_register', {
      workshop_id: workshop.slug,
      country: user?.country ?? undefined,
    })
  }

  const seatsTotal = workshop.seats_total
  const seatsRemaining = workshop.seats_remaining
  const capacityRatio =
    seatsTotal != null && seatsTotal > 0 && seatsRemaining != null ?
      Math.min(1, Math.max(0, seatsRemaining / seatsTotal))
    : null
  const lowSeats = capacityRatio != null && capacityRatio < 0.2

  // Whether one can register: the one rule (programRegistration) — closed when ended, when the server closed registration, or when no
  // seat is left. A live workshop keeps its button while registration is open.
  const canRegister = programRegistrationClosedReason({
    status: schedule.status,
    registrationOpen: workshop.registration_open,
    seatsFull: seatsRemaining === 0,
  }) == null

  return (
    <motion.article
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.45, delay: (index % 3) * 0.06, ease: [0.25, 0.46, 0.45, 0.94] }}
      className="group flex h-full flex-col overflow-hidden rounded-3xl border border-line bg-white transition-[transform,border-color,background-color] duration-300 hover:-translate-y-1 hover:border-brand-200 hover:bg-sky-50/30"
    >
      {/* Cover — shown whole; its badges sit in the strip under it, never on the image */}
      <CoverImage
        src={imgSrc}
        cardSrc={cardSrc}
        alt={workshop.title}
        className="shrink-0"
        imgClassName="transition duration-700 group-hover:scale-[1.03]"
      />
      <div className="flex flex-wrap items-center gap-1.5 px-5 pt-4">
        <span className="rounded-md bg-navy/80 px-2 py-1 text-[10px] font-black text-white">
          {deliveryLabel}
        </span>
        <span data-testid="workshop-schedule-badge" data-status={schedule.status} className={`rounded-md px-2 py-1 text-[10px] font-black ${STATUS_BADGE[schedule.status]}`}>
          {isEnded ? t('workshopsPage.card.ended') : t(programScheduleLabelKey(schedule.status))}
        </span>
        {workshop.is_free && (
          <span className="rounded-md bg-brand-50 px-2 py-1 text-[10px] font-black text-brand-700 ring-1 ring-brand-100">
            مجاناً
          </span>
        )}
      </div>

      {/* Body */}
      <div className="flex min-w-0 flex-1 flex-col p-5 pt-3 text-start">
        <h3 className="line-clamp-2 font-display text-lg font-black leading-snug tracking-tight text-deepBlue transition-colors duration-200 group-hover:text-customBlue">
          {workshop.title}
        </h3>

        {workshop.instructor_name && (
          <p className="mt-1.5 flex items-center gap-1.5 text-[12px] font-bold text-slate-500">
            <GraduationCap className="h-3.5 w-3.5 shrink-0 text-customBlue" aria-hidden />
            <span className="truncate">{workshop.instructor_name}</span>
          </p>
        )}

        {workshop.short_description && (
          <p className="mt-2 line-clamp-2 text-[13px] leading-6 text-slate-500">
            {workshop.short_description}
          </p>
        )}

        {/* Date+time and duration one clean chip each */}
        <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-bold text-deepBlue">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1 ring-1 ring-slate-100">
            <Calendar className="h-3 w-3 shrink-0 text-customBlue" aria-hidden />
            <span>{dateLabel ?? t('workshopsPage.card.dateTbd')}</span>
            {dateLabel && timeLabel && (
              <>
                <span className="text-slate-300">·</span>
                <span dir="ltr" className="tabular-nums">
                  {timeLabel}
                </span>
                <span className="font-semibold text-slate-500">{WORKSHOP_TZ_LABEL}</span>
              </>
            )}
          </span>
          {workshop.duration_hours != null && workshop.duration_hours > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1 ring-1 ring-slate-100">
              <Clock className="h-3 w-3 shrink-0 text-customBlue" aria-hidden />
              <span dir="ltr" className="tabular-nums">
                {String(workshop.duration_hours)}
              </span>
              {t('workshopsPage.card.hoursUnit')}
            </span>
          )}
        </div>

        {/* Capacity meter */}
        {capacityRatio != null ?
          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold">
              <span className="text-slate-500">{t('workshopsPage.card.remainingSeats')}</span>
              <span
                dir="ltr"
                className={`tabular-nums ${lowSeats ? 'text-ember' : 'text-brand-600'}`}
              >
                {(seatsRemaining ?? 0).toLocaleString('en-US')} / {(seatsTotal ?? 0).toLocaleString('en-US')}
              </span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-[width] duration-300 ${lowSeats ? 'bg-ember' : 'bg-sky-400'}`}
                style={{
                  width: `${String(Math.max(capacityRatio * 100, (seatsRemaining ?? 0) > 0 ? 4 : 0))}%`,
                }}
              />
            </div>
          </div>
        : seatsRemaining != null && seatsRemaining > 0 ?
          <p className="mt-4 flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
            <Users className="h-3 w-3 shrink-0 text-customBlue" aria-hidden />
            <span dir="ltr" className="tabular-nums">
              {seatsRemaining.toLocaleString('en-US')}
            </span>
            {t('workshopsPage.card.seatsAvailable')}
          </p>
        : null}

        {/* Footer pinned CTA row */}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <div className="min-w-0">
            <p className="text-[10px] font-bold text-slate-400">{t('workshopsPage.card.fees')}</p>
            {workshop.is_free ?
              <p className="text-base font-black text-customBlue">{t('workshopsPage.card.free')}</p>
            : <p dir="ltr" className="text-start text-base font-black tabular-nums text-deepBlue">
                {priceLabel}
              </p>
            }
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              to={workshopDetailPath(workshop)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2.5 text-xs font-black text-deepBlue transition-colors duration-200 hover:border-brand-300 hover:bg-brand-50"
            >
              {t('workshopsPage.card.details')}
              <ArrowLeftIcon size={14} />
            </Link>
            {canRegister ? null : isEnded ? (
              <button
                type="button"
                disabled
                aria-disabled="true"
                data-testid="workshop-card-register-closed"
                className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 py-2.5 text-xs font-black text-slate-500"
              >
                {t('programRegistration.endedClosed')}
              </button>
            ) : (
              <span className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 py-2.5 text-xs font-black text-slate-400">
                {t('workshopsPage.card.soldOut')}
              </span>
            )}
            {canRegister && (
              <button
                type="button"
                onClick={handleRegisterClick}
                className="inline-flex items-center gap-1.5 rounded-xl bg-customBlue px-3.5 py-2.5 text-xs font-black text-white transition-colors duration-200 hover:bg-brand-600"
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden />
                {t('workshopsPage.card.register')}
              </button>
            )}
          </div>
        </div>
      </div>
    </motion.article>
  )
}
